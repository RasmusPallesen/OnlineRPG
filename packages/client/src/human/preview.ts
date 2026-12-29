/** Den drejelige figur i karakteroprettelsen: kun udseendet, i lændeklæde. */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { loadHuman, loadRealisticAnimations } from "../engine/assets";
import type { Human } from "./human";
import { fullShape, recipeOf, type Appearance, type Sex } from "./recipe";

export type PreviewView = "krop" | "ansigt";
interface Actor { human: Human; mixer: THREE.AnimationMixer }

export class HumanPreview {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(28, 1, 0.05, 40);
  private readonly orbit: OrbitControls;
  private readonly actors: Partial<Record<Sex, Promise<Actor>>> = {};
  private readonly environment: THREE.Texture;
  private readonly resize: ResizeObserver;
  private shown: Actor | null = null;
  private wanted: Appearance | null = null;
  private busy = false;
  private disposed = false;
  private view: PreviewView = "krop";
  private last = 0;

  /** `onReady` kaldes, når den første figur er tegnet; `onError`, hvis modellerne ikke kan hentes. */
  constructor(private readonly host: HTMLElement, private readonly onReady: () => void, private readonly onError: () => void) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.9;
    host.append(r.domElement);
    const pm = new THREE.PMREMGenerator(r);
    this.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    pm.dispose();
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 0.5;
    const sun = new THREE.DirectionalLight("#fff0da", 2.4), rim = new THREE.DirectionalLight("#a9c4ee", 1.5);
    sun.position.set(2.2, 4.2, 3.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -1.8, right: 1.8, top: 2.4, bottom: -1.2, near: 0.5, far: 11 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.012;
    rim.position.set(-2.5, 2.6, -3);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(0.75, 64), new THREE.MeshStandardMaterial({ color: "#4a3f33", roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(sun, rim, floor);
    const o = (this.orbit = new OrbitControls(this.camera, r.domElement));
    o.enableDamping = true;
    o.enablePan = false;
    o.minDistance = 0.5;
    o.maxDistance = 6;
    o.minPolarAngle = 0.9;
    o.maxPolarAngle = 1.6;
    this.resize = new ResizeObserver(() => this.size());
    this.resize.observe(host);
    this.size();
    r.setAnimationLoop((t) => this.frame(t));
  }

  set(appearance: Appearance) {
    this.wanted = appearance;
    void this.build();
  }

  setView(view: PreviewView) {
    this.view = view;
    this.aim();
  }

  dispose() {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resize.disconnect();
    this.orbit.dispose();
    for (const p of Object.values(this.actors)) void p.then((a) => a.human.dispose(), () => {});
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry instanceof THREE.CircleGeometry) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  /** Bygger det nyeste ønske; ændringer undervejs samles til én ny bygning pr. billede. */
  private async build() {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.wanted && !this.disposed) {
        const look = this.wanted;
        this.wanted = null;
        const actor = await (this.actors[look.sex] ??= this.load(look.sex));
        if (this.disposed) return;
        const first = !this.shown, other = this.shown !== actor;
        actor.human.apply(recipeOf(look));
        if (other) {
          this.shown?.human.root.removeFromParent();
          this.shown = actor;
          this.scene.add(actor.human.root);
          this.aim();
        }
        if (first) this.onReady();
        await new Promise((r) => setTimeout(r, 16));
      }
    } catch (err) {
      console.error(err);
      if (!this.disposed) this.onError();
    } finally {
      this.busy = false;
    }
  }

  private async load(sex: Sex): Promise<Actor> {
    const [human, clips] = await Promise.all([loadHuman(sex), loadRealisticAnimations()]);
    const mixer = new THREE.AnimationMixer(human.rig);
    mixer.clipAction(clips.find((c) => c.name === "Idle_Loop")!).play();
    return { human, mixer };
  }

  private aim() {
    if (!this.shown) return;
    const h = fullShape(this.shown.human.recipe).height!, face = this.view === "ansigt";
    this.orbit.target.set(0, h * 0.5, 0);
    if (face) {
      // Figuren læner sig i hvilestillingen, så hovedet findes, hvor det er.
      const { human, mixer } = this.shown;
      mixer.update(0);
      human.update(0);
      human.root.updateMatrixWorld(true);
      human.bone("Head").getWorldPosition(this.orbit.target);
      this.orbit.target.y += h * 0.045;
    }
    // Smalle vinduer skal have hele figuren med i bredden.
    const d = (face ? 0.95 : h * 2.35) * Math.max(1, 0.62 / this.camera.aspect);
    this.camera.position.set(this.orbit.target.x + d * 0.12, this.orbit.target.y + d * 0.02, this.orbit.target.z + d);
    this.orbit.update();
  }

  private size() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private frame(t: number) {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    if (this.shown) { this.shown.mixer.update(dt); this.shown.human.update(dt); }
    this.orbit.update();
    this.renderer.render(this.scene, this.camera);
  }
}
