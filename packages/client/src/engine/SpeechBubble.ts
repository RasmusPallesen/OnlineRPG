import * as THREE from "three";
import { OVERLAY_LAYER } from "./paintStyles";

const WIDTH = 512;
const LINE = 34;

/** En taleboble over hovedet: et par linjer, der toner ud igen. */
export class SpeechBubble {
  readonly sprite: THREE.Sprite;
  private readonly texture: THREE.CanvasTexture;
  private left: number;

  constructor(text: string) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    const font = "24px system-ui, sans-serif";
    ctx.font = font;
    const rows: string[] = [];
    let row = "";
    for (const word of text.split(" ")) {
      const next = row ? `${row} ${word}` : word;
      if (ctx.measureText(next).width > WIDTH - 48 && row) rows.push(row), (row = word);
      else row = next;
    }
    rows.push(row);
    canvas.width = WIDTH;
    canvas.height = rows.length * LINE + 28;
    ctx.fillStyle = "rgba(24,20,15,0.8)";
    ctx.beginPath();
    ctx.roundRect(4, 4, WIDTH - 8, canvas.height - 8, 14);
    ctx.fill();
    ctx.font = font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f1e8d2";
    rows.forEach((r, i) => ctx.fillText(r, WIDTH / 2, 14 + LINE * (i + 0.5)));
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, depthWrite: false, transparent: true }));
    const width = 3;
    const height = (width * canvas.height) / WIDTH;
    this.sprite.scale.set(width, height, 1);
    this.sprite.center.set(0.5, 0);
    this.sprite.renderOrder = 12;
    this.sprite.layers.set(OVERLAY_LAYER);
    // Tid til at læse: cirka 14 tegn i sekundet.
    this.left = 2.2 + text.length / 14;
  }

  /** Falsk, når boblen er færdig. */
  update(dt: number): boolean {
    this.left -= dt;
    this.sprite.material.opacity = Math.min(1, Math.max(0, this.left / 0.5));
    return this.left > 0;
  }

  dispose() {
    this.sprite.removeFromParent();
    this.texture.dispose();
    this.sprite.material.dispose();
  }
}
