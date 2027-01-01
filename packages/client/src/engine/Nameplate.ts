import * as THREE from "three";
import { OVERLAY_LAYER } from "./paintStyles";

const WIDTH = 384;
const HEIGHT = 108;
/** Samme skrift som overskrifterne i brugerfladen (--display i styles.css). */
const FONT = '"Palatino Linotype", Palatino, "Book Antiqua", "URW Palladio L", Georgia, serif';
const NAME_Y = 38;
const TITLE_Y = 70;
const BAR = { width: 196, height: 11, y: 70, tip: 9 };

/** Livsbjælkens underkant i skiltet (0 = bunden): holdes den fast, bliver skiltet ved hovedet, uanset hvor stort det er. */
export const PLATE_FOOT = 1 - (BAR.y + BAR.height / 2 + 4) / HEIGHT;

/** Skiltets bredde i verden ved afstanden `NEAR` (m). */
const WORLD_WIDTH = 1.75;
const NEAR = 8;
const FADE_FROM = 14;
const FADE_TO = 45;

/**
 * Bredden i verden, så skiltet aldrig fylder mere på skærmen end ved 8 m: tættere på er det lige stort på skærmen,
 * og længere væk bliver det mindre, men langsommere end figuren, så navnet stadig kan læses.
 */
export function plateWidth(distance: number): number {
  const d = Math.max(0.1, distance) / NEAR;
  return WORLD_WIDTH * (d < 1 ? d : Math.sqrt(Math.min(d, 6)));
}

/** Navne træder tilbage med afstanden; det valgte mål står altid klart. */
export function plateOpacity(distance: number, targeted: boolean): number {
  if (targeted) return 1;
  const t = Math.min(1, Math.max(0, (distance - FADE_FROM) / (FADE_TO - FADE_FROM)));
  return 0.85 - 0.5 * t;
}

/** "targeted": kun på det valgte mål (monstre). "wounded": også når figuren mangler liv (spillere og vagter). */
export type HealthRule = "targeted" | "wounded" | "never";

export function showsHealth(rule: HealthRule, s: { targeted: boolean; dead: boolean; hp: number; maxHp: number }): boolean {
  if (rule === "never" || s.dead) return false;
  return s.targeted || (rule === "wounded" && s.hp < s.maxHp);
}

export interface PlateStyle {
  color: string;
  health: HealthRule;
  /** Fjender har en rød bjælke, alle andre en grøn. */
  foe?: boolean;
  /** Eliter og sjældne: en lille rombe i navnets farve for hver ende af bjælken. */
  ornate?: boolean;
  /** Fx "Smed"; vises under navnet i stedet for niveauet. */
  subtitle?: string;
  /** Et sted i verden og ikke en figur: fast bredde (m) og ingen udtoning. */
  fixedWidth?: number;
}

/**
 * Navneskilt over en figur: niveau og navn og, når den skal ses, en smal livsbjælke.
 * Tegnes på et canvas, som kun tegnes om, når noget ændrer sig.
 */
export class Nameplate {
  readonly sprite: THREE.Sprite;
  /** Først når skiltet skal ses (show): et lærred fylder. */
  private canvas: HTMLCanvasElement | null = null;
  private texture: THREE.CanvasTexture | null = null;
  private hp = 1;
  private maxHp = 1;
  private dead = false;
  private targeted = false;
  /** Hvor tydelig bjælken er lige nu (0-1), og den del af livet, der netop er mistet og løber ud. */
  private bar = 0;
  private trail = 1;
  private trailWait = 0;
  private last = 0;
  private readonly at = new THREE.Vector3();

  constructor(
    private readonly name: string,
    private level: number,
    private readonly style: PlateStyle,
  ) {
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false }));
    this.resize(style.fixedWidth ?? WORLD_WIDTH);
    this.sprite.renderOrder = 10;
    this.sprite.layers.set(OVERLAY_LAYER);
    this.sprite.onBeforeRender = (_r, _s, camera) => this.beforeRender(camera);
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
    const before = this.fraction;
    this.hp = hp;
    this.maxHp = maxHp;
    if (this.bar === 0 || this.fraction >= this.trail) this.trail = this.fraction;
    else if (this.fraction < before) this.trailWait = 0.25;
    if (this.bar > 0) this.draw();
  }

  setLevel(level: number) {
    if (level === this.level) return;
    this.level = level;
    this.draw();
  }

  setDead(dead: boolean) {
    if (dead === this.dead) return;
    this.dead = dead;
    this.draw();
  }

  /** Spillerens valgte mål: navnet står klart, og bjælken toner frem. */
  setTargeted(targeted: boolean) {
    if (targeted === this.targeted) return;
    this.targeted = targeted;
    this.draw();
  }

  dispose() {
    this.texture?.dispose();
    this.sprite.material.dispose();
  }

  private get fraction(): number {
    return this.maxHp > 0 ? Math.max(0, Math.min(1, this.hp / this.maxHp)) : 0;
  }

  private resize(width: number) {
    this.sprite.scale.set(width, (width * HEIGHT) / WIDTH, 1);
  }

  /** Kaldes kun for skilte, der er på skærmen: størrelse og udtoning efter afstand, og bjælkens bevægelser. */
  private beforeRender(camera: THREE.Camera) {
    if (!this.style.fixedWidth) {
      const distance = this.at.setFromMatrixPosition(this.sprite.matrixWorld).distanceTo(camera.position);
      this.resize(plateWidth(distance));
      this.sprite.material.opacity = plateOpacity(distance, this.targeted);
    }
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, now - this.last);
    this.last = now;
    // Et drabs sidste tab løber ud, før bjælken forsvinder.
    const draining = this.dead && this.targeted && this.trail > this.fraction;
    const goal = draining || showsHealth(this.style.health, { targeted: this.targeted, dead: this.dead, hp: this.hp, maxHp: this.maxHp }) ? 1 : 0;
    const before = this.bar + this.trail;
    if (this.bar !== goal) this.bar = goal > this.bar ? Math.min(1, this.bar + dt / 0.15) : Math.max(0, this.bar - dt / 0.3);
    if (this.bar === 0) this.trail = this.fraction;
    else if (this.trailWait > 0) this.trailWait -= dt;
    else if (this.trail > this.fraction) this.trail = Math.max(this.fraction, this.trail - dt * 0.9);
    if (this.bar + this.trail !== before) this.draw();
  }

  private draw() {
    if (!this.canvas) return;
    const ctx = this.canvas.getContext("2d")!;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    const alpha = this.dead ? 0.5 : 1;
    ctx.globalAlpha = alpha;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    this.drawName(ctx);
    // En vagt viser sin titel, til der er noget at vise på livsbjælken.
    if (this.style.subtitle && this.bar < 1) {
      ctx.globalAlpha = alpha * (1 - this.bar);
      ctx.font = `italic 22px ${FONT}`;
      const w = Math.min(WIDTH - 16, ctx.measureText(this.style.subtitle).width);
      this.text(ctx, this.style.subtitle, (WIDTH - w) / 2, TITLE_Y, "#cfc8b4", w);
    }
    if (this.bar > 0) {
      ctx.globalAlpha = this.bar;
      this.drawBar(ctx);
    }
    this.texture!.needsUpdate = true;
  }

  private drawName(ctx: CanvasRenderingContext2D) {
    const nameFont = `${this.targeted ? "bold " : ""}30px ${FONT}`;
    const level = this.style.subtitle ? "" : String(this.level);
    ctx.font = `22px ${FONT}`;
    const levelWidth = level ? ctx.measureText(level).width + 10 : 0;
    ctx.font = nameFont;
    // Et langt navn presses sammen i stedet for at blive skåret af.
    const nameWidth = Math.min(WIDTH - 16 - levelWidth, ctx.measureText(this.name).width);
    const x = (WIDTH - levelWidth - nameWidth) / 2;
    this.text(ctx, this.name, x + levelWidth, NAME_Y, this.style.color, nameWidth);
    if (level) {
      ctx.font = `22px ${FONT}`;
      this.text(ctx, level, x, NAME_Y + 2, "#d0c8b4", levelWidth);
    }
  }

  /** Skrift med en blød skygge i stedet for en tyk kant. */
  private text(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, maxWidth: number) {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.9)";
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 1;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(12,9,6,0.6)";
    ctx.strokeText(text, x, y, maxWidth);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y, maxWidth);
    ctx.restore();
  }

  /** En smal klinge med spidse ender: mørk bund, tabet som et lyst spor og livet med glans og en lys kant. */
  private drawBar(ctx: CanvasRenderingContext2D) {
    const { width: w, height: h, y, tip } = BAR;
    const x = (WIDTH - w) / 2;
    const blade = (grow: number) => {
      ctx.beginPath();
      ctx.moveTo(x - grow * 1.6, y);
      ctx.lineTo(x + tip, y - h / 2 - grow);
      ctx.lineTo(x + w - tip, y - h / 2 - grow);
      ctx.lineTo(x + w + grow * 1.6, y);
      ctx.lineTo(x + w - tip, y + h / 2 + grow);
      ctx.lineTo(x + tip, y + h / 2 + grow);
      ctx.closePath();
    };
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.7)";
    ctx.shadowBlur = 6;
    blade(2);
    ctx.fillStyle = "rgba(14,11,9,0.72)";
    ctx.fill();
    ctx.restore();

    const frac = this.fraction;
    const edge = x + w * frac;
    ctx.save();
    blade(0);
    ctx.clip();
    if (this.trail > frac) {
      ctx.fillStyle = "rgba(244,222,176,0.75)";
      ctx.fillRect(edge, y - h, w * (this.trail - frac), h * 2);
    }
    const [light, mid, deep] = this.style.foe ? ["#d9705c", "#a93a2f", "#6b1f1b"] : frac > 0.35 ? ["#a9cf86", "#6b9c50", "#3f6632"] : ["#ecc27a", "#c08a3a", "#7c5320"];
    const fill = ctx.createLinearGradient(0, y - h / 2, 0, y + h / 2);
    fill.addColorStop(0, light!);
    fill.addColorStop(0.45, mid!);
    fill.addColorStop(1, deep!);
    ctx.fillStyle = fill;
    ctx.fillRect(x, y - h / 2, w * frac, h);
    if (frac > 0 && frac < 1) {
      ctx.fillStyle = "rgba(255,240,214,0.85)";
      ctx.fillRect(edge - 2, y - h / 2, 2, h);
    }
    ctx.restore();

    blade(2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = this.targeted ? "rgba(214,186,128,0.9)" : "rgba(214,186,128,0.4)";
    ctx.stroke();
    if (this.style.ornate) {
      ctx.fillStyle = this.style.color;
      for (const cx of [x - 13, x + w + 13]) {
        ctx.beginPath();
        ctx.moveTo(cx - 5, y);
        ctx.lineTo(cx, y - 5);
        ctx.lineTo(cx + 5, y);
        ctx.lineTo(cx, y + 5);
        ctx.fill();
      }
    }
  }
}
