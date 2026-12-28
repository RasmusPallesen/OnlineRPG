import type { Prop, ZoneDef } from "@onlinerpg/shared";
import { fromMap, type MapView } from "./mapView";
import { groundColor, hillShade, propShape, type GroundColor, type MapShape } from "./mapPaint";

/** Pixels på hver led i et felt. */
const TILE = 64;
/** Så mange felter huskes (16 kB stykket). */
const MAX_TILES = 360;
/** Små ting og enkelte træer i skoven tegnes kun, når en pixel er højst så mange meter. */
const DETAIL_TEXEL = 1;
/** Skovens træer rager højst så langt ud over deres eget felt (m). */
const CROWN = 6;

interface Job {
  key: string;
  texel: number;
  i: number;
  j: number;
}

/**
 * Minimappets baggrund. Jorden males i felter, som huskes, og kun lidt ad gangen, så kortet også kan
 * vise hele dalen uden at spillet hakker. Mens et felt mangler, ses et grovere felt nedenunder.
 */
export class MapTiles {
  private readonly tiles = new Map<string, HTMLCanvasElement>();
  private readonly color: GroundColor;
  private readonly shapes: MapShape[];
  private work: { key: string; steps: Generator<void, HTMLCanvasElement> } | null = null;

  constructor(
    private readonly zone: ZoneDef,
    paving: (layout: Prop[]) => (x: number, z: number) => number,
  ) {
    const layout = zone.layout();
    this.color = groundColor(zone, layout, paving(layout));
    this.shapes = this.toShapes(layout);
  }

  /**
   * Tegner udsnittet. Bruger højst cirka `budget` ms på nye felter og svarer, om alt er på plads.
   * `ctx` er skaleret, så kortet er `view.px` bredt; `ratio` er skærmens pixels pr. pixel.
   */
  draw(ctx: CanvasRenderingContext2D, view: MapView, ratio: number, budget: number): boolean {
    ctx.fillStyle = "#14110e";
    ctx.fillRect(0, 0, view.px, view.px);
    const texel = 2 ** Math.max(-2, Math.floor(Math.log2(view.span / (view.px * ratio)) + 0.4));
    const wanted = this.visible(view, texel);
    const missing = wanted.filter((t) => !this.tiles.has(t.key));
    if (missing.length > 0) {
      const until = performance.now() + budget;
      while (missing.length > 0 && performance.now() < until) {
        // Skiftes der zoom, opgives det felt, der ikke længere skal bruges.
        if (!this.work || !missing.some((t) => t.key === this.work!.key)) this.work = { key: missing[0]!.key, steps: this.paint(missing[0]!) };
        const step = this.work.steps.next();
        if (!step.done) continue;
        const { key } = this.work;
        this.tiles.set(key, step.value);
        this.work = null;
        missing.splice(missing.findIndex((t) => t.key === key), 1);
      }
      if (missing.length > 0) for (const k of [8, 4, 2]) for (const t of this.visible(view, texel * k)) this.blit(ctx, view, t);
    }
    for (const t of wanted) this.blit(ctx, view, t);
    for (const key of this.tiles.keys()) {
      if (this.tiles.size <= MAX_TILES) break;
      this.tiles.delete(key);
    }
    return missing.length === 0;
  }

  private toShapes = (props: readonly Prop[]) => props.map((p) => propShape(p, this.zone)).filter((s): s is MapShape => s !== null);

  /** Felterne i udsnittet, de midterste først. Feltet (i, j) dækker u = -x og v = -z fra i og j gange feltets side. */
  private visible(view: MapView, texel: number): Job[] {
    const side = TILE * texel;
    const half = Math.min(view.span / 2, this.zone.size / 2);
    const cu = -view.x / side;
    const cv = -view.z / side;
    const r = half / side;
    const out: Job[] = [];
    for (let j = Math.floor(cv - r); j < cv + r; j++) for (let i = Math.floor(cu - r); i < cu + r; i++) out.push({ key: `${texel}:${i}:${j}`, texel, i, j });
    const far = (t: Job) => Math.hypot(t.i + 0.5 - cu, t.j + 0.5 - cv);
    return out.sort((a, b) => far(a) - far(b));
  }

  private blit(ctx: CanvasRenderingContext2D, view: MapView, t: Job) {
    const tile = this.tiles.get(t.key);
    if (!tile) return;
    // Sidst brugt bagest, så de ældste smides ud først.
    this.tiles.delete(t.key);
    this.tiles.set(t.key, tile);
    const k = view.px / view.span;
    const side = TILE * t.texel;
    const left = view.px / 2 + (t.i * side + view.x) * k;
    const top = view.px / 2 + (t.j * side + view.z) * k;
    // En anelse overlap, så der ikke er streger mellem felterne.
    ctx.drawImage(tile, left, top, side * k + 0.5, side * k + 0.5);
  }

  /** Maler et felt række for række, så arbejdet kan deles over flere billeder. */
  private *paint({ texel, i, j }: Job): Generator<void, HTMLCanvasElement> {
    const { zone } = this;
    const half = zone.size / 2;
    const u0 = i * TILE * texel;
    const v0 = j * TILE * texel;
    const image = new ImageData(TILE, TILE);
    const row = (py: number) => Float32Array.from({ length: TILE + 1 }, (_, px) => zone.height(-(u0 + (px + 0.5) * texel), -(v0 + (py + 0.5) * texel)));
    let above = row(0);
    for (let py = 0; py < TILE; py++) {
      const below = row(py + 1);
      for (let px = 0; px < TILE; px++) {
        const x = -(u0 + (px + 0.5) * texel);
        const z = -(v0 + (py + 0.5) * texel);
        if (Math.abs(x) > half || Math.abs(z) > half) continue;
        const h = above[px]!;
        // Mod højre på kortet falder x, og nedad falder z.
        const dx = (h - above[px + 1]!) / texel;
        const dz = (h - below[px]!) / texel;
        const c = this.color(x, z, h, Math.hypot(dx, dz), texel);
        const shade = hillShade(dx, dz);
        const o = (py * TILE + px) * 4;
        image.data[o] = c[0] * shade;
        image.data[o + 1] = c[1] * shade;
        image.data[o + 2] = c[2] * shade;
        image.data[o + 3] = 255;
      }
      above = below;
      yield;
    }
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = TILE;
    const ctx = canvas.getContext("2d")!;
    ctx.putImageData(image, 0, 0);
    ctx.scale(1 / texel, 1 / texel);
    ctx.translate(-u0, -v0);
    const side = TILE * texel;
    const near = (s: MapShape) => {
      const r = s.kind === "circle" ? s.r : Math.hypot(s.sx, s.sz) / 2 + 1;
      return -s.x + r > u0 && -s.x - r < u0 + side && -s.z + r > v0 && -s.z - r < v0 + side;
    };
    // Enkelte træer i de store zoners skov.
    if (zone.tiles && texel <= DETAIL_TEXEL) {
      const { size, props } = zone.tiles;
      const x1 = -u0 + CROWN;
      const z1 = -v0 + CROWN;
      for (let tz = Math.floor((-v0 - side - CROWN) / size); tz * size < z1; tz++)
        for (let tx = Math.floor((-u0 - side - CROWN) / size); tx * size < x1; tx++) {
          for (const s of this.toShapes(props(tx, tz))) if (near(s)) this.drawShape(ctx, s, texel);
          yield;
        }
    }
    for (const s of this.shapes) if ((!s.detail || texel <= DETAIL_TEXEL * 2) && near(s)) this.drawShape(ctx, s, texel);
    return canvas;
  }

  private drawShape(ctx: CanvasRenderingContext2D, s: MapShape, texel: number) {
    ctx.fillStyle = s.color;
    if (s.kind === "circle") {
      ctx.beginPath();
      ctx.arc(-s.x, -s.z, Math.max(s.r, texel * 0.6), 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    // Mure og huse forsvinder ikke, når man zoomer ud.
    const w = Math.max(s.sx, texel);
    const d = Math.max(s.sz, texel);
    ctx.save();
    ctx.translate(-s.x, -s.z);
    ctx.rotate(-s.rotY);
    ctx.fillRect(-w / 2, -d / 2, w, d);
    if (s.outline) {
      ctx.strokeStyle = "rgba(30, 18, 10, 0.75)";
      ctx.lineWidth = Math.max(0.35, texel * 0.5);
      ctx.strokeRect(-w / 2, -d / 2, w, d);
    }
    ctx.restore();
  }
}

/** Verdenspunktet under musen på kortet, i hele meter. */
export function pointAt(view: MapView, left: number, top: number) {
  const p = fromMap(view, left, top);
  return { x: Math.round(p.x), z: Math.round(p.z) };
}
