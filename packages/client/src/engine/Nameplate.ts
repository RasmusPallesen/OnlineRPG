import * as THREE from "three";
import { OVERLAY_LAYER } from "./paintStyles";

const WIDTH = 256;
const HEIGHT = 72;

/**
 * Navneskilt over en figur: "[niveau] navn" og en lille livsbjælke.
 * Tegnes på et canvas, som kun tegnes om, når noget ændrer sig.
 */
export class Nameplate {
  readonly sprite: THREE.Sprite;
  /** Først når skiltet skal ses (show): et lærred fylder. */
  private canvas: HTMLCanvasElement | null = null;
  private texture: THREE.CanvasTexture | null = null;
  private hp = 1;
  private maxHp = 1;
  private dimmed = false;

  constructor(
    private readonly name: string,
    private level: number,
    /** `subtitle` (fx "Smed") vises under navnet i stedet for niveau og livsbjælke. */
    private readonly style: { color: string; showHealth: boolean; subtitle?: string },
  ) {
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false }));
    this.sprite.scale.set(1.8, (1.8 * HEIGHT) / WIDTH, 1);
    this.sprite.renderOrder = 10;
    this.sprite.layers.set(OVERLAY_LAYER);
  }

  show() {
    if (this.canvas) return;
    this.canvas = document.createElement("canvas");
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.sprite.material.map = this.texture;
    this.sprite.material.needsUpdate = true;
    this.draw();
  }

  setHealth(hp: number, maxHp: number) {
    if (hp === this.hp && maxHp === this.maxHp) return;
    this.hp = hp;
    this.maxHp = maxHp;
    this.draw();
  }

  setLevel(level: number) {
    if (level === this.level) return;
    this.level = level;
    this.draw();
  }

  setDimmed(dimmed: boolean) {
    if (dimmed === this.dimmed) return;
    this.dimmed = dimmed;
    this.draw();
  }

  dispose() {
    this.texture?.dispose();
    this.sprite.material.dispose();
  }

  private draw() {
    if (!this.canvas) return;
    const ctx = this.canvas.getContext("2d")!;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.globalAlpha = this.dimmed ? 0.5 : 1;
    ctx.font = "bold 26px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 6;
    ctx.strokeStyle = "rgba(0,0,0,0.75)";
    const text = this.style.subtitle ? this.name : `${this.level} · ${this.name}`;
    ctx.strokeText(text, WIDTH / 2, 22);
    ctx.fillStyle = this.style.color;
    ctx.fillText(text, WIDTH / 2, 22);

    // En vagt viser sin titel, til der er noget at vise på livsbjælken.
    const titled = !!this.style.subtitle && !(this.style.showHealth && this.hp < this.maxHp);
    if (titled) {
      ctx.font = "italic 20px system-ui, sans-serif";
      ctx.lineWidth = 5;
      ctx.strokeText(`<${this.style.subtitle}>`, WIDTH / 2, 50);
      ctx.fillStyle = "#e8e2c8";
      ctx.fillText(`<${this.style.subtitle}>`, WIDTH / 2, 50);
    }
    if (this.style.showHealth && !titled) {
      const w = 150;
      const h = 12;
      const x = (WIDTH - w) / 2;
      const y = 46;
      const frac = this.maxHp > 0 ? Math.max(0, Math.min(1, this.hp / this.maxHp)) : 0;
      ctx.fillStyle = "rgba(0,0,0,0.7)";
      ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
      ctx.fillStyle = frac > 0.5 ? "#5fbf4f" : frac > 0.25 ? "#d9b53c" : "#d9483c";
      ctx.fillRect(x, y, w * frac, h);
    }
    this.texture!.needsUpdate = true;
  }
}
