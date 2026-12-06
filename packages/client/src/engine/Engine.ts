import * as THREE from "three";

/**
 * Ejer renderer, scene, kamera og game loop. Alt i 3D-verdenen
 * registreres via `onUpdate` og tegnes én gang pr. frame.
 */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private readonly timer = new THREE.Timer();
  private readonly updaters = new Set<(dt: number) => void>();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
    this.camera.position.set(0, 10, 18);
    this.camera.lookAt(0, 0, 0);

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
      this.renderer.render(this.scene, this.camera);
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
