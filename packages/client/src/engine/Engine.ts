import * as THREE from "three";
import { OVERLAY_LAYER, PaintPipeline, type RenderStyle } from "./paintStyles";
import { RealisticPipeline } from "./realisticPipeline";
import { graphicsSettings, isRealistic } from "../ui/graphicsSettings";
import { perf } from "./perf";
import { QUALITY } from "./quality";
import { figureEye } from "./figureLod";
import { figureQueue } from "./slices";
import { setWarmer, warm, warmSamples } from "./warmup";

/**
 * Ejer renderer, scene, kamera og game loop. Alt i 3D-verdenen
 * registreres via `onUpdate` og tegnes én gang pr. frame.
 */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  /** Hvordan verden tegnes: standard eller en af de malede stile. */
  style: RenderStyle = "standard";
  /** Før man går ind i verden, hviler motoren: intet opdateres eller tegnes, og grafikkortet er frit til startskærmen. */
  active = true;
  private paint: PaintPipeline | null = null;
  private realistic: RealisticPipeline | null = null;
  private readonly timer = new THREE.Timer();
  private readonly updaters = new Set<(dt: number) => void>();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    perf.attach(this.renderer.getContext() as WebGL2RenderingContext);
    if (new URLSearchParams(location.search).get("perf") === "1") perf.setEnabled(true);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Den realistiske prøve lyser også med en HDRI-himmel; lidt lavere eksponering.
    if (isRealistic()) this.renderer.toneMappingExposure = 0.9;
    this.renderer.info.autoReset = false;
    // At spørge efter fejl i en shader tvinger browseren til at vente på den; det gøres kun under udvikling.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    setWarmer((roots) => this.warm(roots));

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
    this.camera.position.set(0, 10, 18);
    this.camera.lookAt(0, 0, 0);
    // Navneskilte og flydende tal ligger på et eget lag (de males ikke).
    this.camera.layers.enable(OVERLAY_LAYER);

    this.resize();
    let quality = graphicsSettings.getQuality();
    graphicsSettings.subscribe(() => {
      if (graphicsSettings.getQuality() === quality) return;
      quality = graphicsSettings.getQuality();
      // Efterbehandlingen bygges igen med den nye kvalitet, næste gang der tegnes.
      this.realistic?.dispose();
      this.realistic = null;
      this.resize();
    });
    window.addEventListener("resize", this.resize);
  }

  /** Registrér en funktion der kaldes hver frame. Returnerer en afmelder. */
  onUpdate(fn: (dt: number) => void): () => void {
    this.updaters.add(fn);
    return () => this.updaters.delete(fn);
  }

  start() {
    this.timer.connect(document);
    this.renderer.setAnimationLoop((timestamp) => {
      this.timer.update(timestamp);
      if (!this.active) return;
      // Begræns dt så en inaktiv fane ikke giver et kæmpe hop.
      const dt = Math.min(this.timer.getDelta(), 0.1);
      const began = performance.now();
      figureQueue.run();
      figureEye.copy(this.camera.position);
      for (const fn of this.updaters) fn(dt);
      // Malede stile tegner i flere omgange; tal draw calls for hele billedet.
      this.renderer.info.reset();
      if (this.style === "standard") perf.time("Scene", () => this.renderer.render(this.scene, this.camera));
      else if (this.style === "realistic") this.pipeline().render(this.renderer, this.scene, this.camera);
      else {
        const { style } = this;
        perf.time("Scene og maling", () => (this.paint ??= new PaintPipeline()).render(this.renderer, this.scene, this.camera, style));
      }
      perf.endFrame(performance.now() - began, this.renderer.info);
    });
  }

  private pipeline(): RealisticPipeline {
    return (this.realistic ??= new RealisticPipeline(QUALITY[graphicsSettings.getQuality()]));
  }

  /** Gør shaderne klar til `roots`, før de ses. De malede stile tegner anderledes og oversætter som hidtil undervejs. */
  async warm(roots: readonly THREE.Object3D[]): Promise<void> {
    // Uden for verden tegner atelieret figuren med sin egen tegner; her ville den kun blive forsinket.
    if (!this.active) return;
    if (this.style !== "standard" && this.style !== "realistic") return;
    const target = this.style === "realistic" ? this.pipeline().sceneTarget(this.renderer, this.scene, this.camera) : null;
    await warm(this.renderer, this.scene, this.camera, target, roots);
  }

  /** Alt i scenen, også det uden for billedet, og det, der først kommer senere (`samples`). */
  warmScene(samples: readonly THREE.Object3D[]): Promise<void> {
    return this.warm([this.scene, ...samples, ...warmSamples()]);
  }

  private resize = () => {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY[graphicsSettings.getQuality()].maxPixelRatio));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };
}
