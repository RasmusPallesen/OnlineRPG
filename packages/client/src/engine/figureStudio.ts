import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { figureEye } from "./figureLod";
import { withoutLand } from "./landShadow";
import { figureQueue } from "./slices";

/** Et lille atelier med lys, kamera og sin egen tegner, hvor én figur vises uden for verden (startskærmen og karakteroprettelsen). */
export class FigureStudio {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(28, 1, 0.05, 40);
  readonly orbit: OrbitControls;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly environment: THREE.Texture;
  private readonly resize: ResizeObserver;
  private readonly floor: THREE.Mesh<THREE.CircleGeometry, THREE.Material>;
  private last = 0;

  /** `ground`: en rund skive jord, eller kun figurens skygge (oven på et billede). */
  constructor(private readonly host: HTMLElement, ground: "disc" | "shadow", private readonly update: (dt: number) => void) {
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
    this.floor = new THREE.Mesh(
      new THREE.CircleGeometry(ground === "disc" ? 0.75 : 1.6, 64),
      ground === "disc" ? new THREE.MeshStandardMaterial({ color: "#4a3f33", roughness: 1 }) : new THREE.ShadowMaterial({ opacity: 0.55 }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(sun, rim, this.floor);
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

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.resize.disconnect();
    this.orbit.dispose();
    this.floor.geometry.dispose();
    this.floor.material.dispose();
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  /** Stiller kameraet foran `target` i afstanden `d`; smalle vinduer skal have hele figuren med i bredden. */
  aim(target: THREE.Vector3, d: number) {
    const far = d * Math.max(1, 0.62 / this.camera.aspect);
    this.orbit.target.copy(target);
    this.camera.position.set(target.x + far * 0.12, target.y + far * 0.02, target.z + far);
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
    // Spillets motor hviler, mens atelieret vises, så påklædningen og figurernes øje skal passes her (6.168).
    figureQueue.run();
    figureEye.copy(this.camera.position);
    this.update(dt);
    this.orbit.update();
    // Landets skygger hører til spillets egen tegner.
    withoutLand(() => this.renderer.render(this.scene, this.camera));
  }
}
