import * as THREE from "three";
import { OVERLAY_LAYER, PaintPipeline, type RenderStyle } from "./paintStyles";
import { RealisticPipeline } from "./realisticPipeline";
import { isRealistic } from "../ui/graphicsSettings";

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
  private paint: PaintPipeline | null = null;
  private realistic: RealisticPipeline | null = null;
  private readonly timer = new THREE.Timer();
  private readonly updaters = new Set<(dt: number) => void>();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Den realistiske prøve lyser også med en HDRI-himmel; lidt lavere eksponering.
    if (isRealistic()) this.renderer.toneMappingExposure = 0.9;
    this.renderer.info.autoReset = false;

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
    this.camera.position.set(0, 10, 18);
    this.camera.lookAt(0, 0, 0);
    // Navneskilte og flydende tal ligger på et eget lag (de males ikke).
    this.camera.layers.enable(OVERLAY_LAYER);

    this.resize();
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
      // Begræns dt så en inaktiv fane ikke giver et kæmpe hop.
      const dt = Math.min(this.timer.getDelta(), 0.1);
      for (const fn of this.updaters) fn(dt);
      // Malede stile tegner i flere omgange; tal draw calls for hele billedet.
      this.renderer.info.reset();
      if (this.style === "standard") this.renderer.render(this.scene, this.camera);
      else if (this.style === "realistic") (this.realistic ??= new RealisticPipeline()).render(this.renderer, this.scene, this.camera);
      else (this.paint ??= new PaintPipeline()).render(this.renderer, this.scene, this.camera, this.style);
    });
  }

  private resize = () => {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };
}
