import * as THREE from "three";
import { FloddalPlan, buildingPlace } from "@onlinerpg/shared";
import { type Mason, vec, type ArchLayer, type Tint, type V3 } from "./architecture";

/**
 * Husene i Floddal og laderne ved markerne. De er ikke færdige modeller: hvert hus tegnes ud fra planen i
 * shared/world/floddal.ts (etager, vægge, tag, karnap, svalegang, tårn), så ingen to er ens. Bindingsværket krager
 * ud over gaden, rygningerne synker lidt på midten, og murene er mørkere ved jorden og under tagskægget.
 */

type Body = FloddalPlan.Body;
type Building = FloddalPlan.TownBuilding;
const { PLINTH, GATE, CHURCH, floorsHeight, ridgeHeight, porchPosts, doorX } = FloddalPlan;

export interface Pane {
  /** Rudens fire hjørner i verden og dens normal. */
  corners: V3[];
  normal: V3;
  /** Hvor meget lys der er i den om aftenen (0-1). */
  lit: number;
  /** Gløder også om dagen (essen). */
  fire?: boolean;
  /** En stearinflamme, der altid brænder, eller en rude set indefra, som dagslyset falder ind ad. */
  shine?: "candle" | "daylight";
}
export interface Hanging {
  kind: NonNullable<Building["sign"]>;
  at: V3;
  rotY: number;
}
/** Det, bygherren skal bruge: murene, ruderne, skiltene og skorstenene (til røgen). */
export interface Town {
  mason: Mason;
  panes: Pane[];
  signs: Hanging[];
  smoke: V3[];
}

export const color = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);
export const OAK = color(0x54402f);
export const DARK = color(0x35281f);
export const STONE = color(0xa39a88);
const SLATE = color(0x59616b);
export const IRON = color(0x2a2826);
const ROOF: Record<FloddalPlan.RoofKind, { layer: ArchLayer; tint: Tint; thick: number; over: number; gable: number }> = {
  tile: { layer: "tile", tint: color(0x9c5a42), thick: 0.16, over: 0.55, gable: 0.32 },
  slate: { layer: "slate", tint: SLATE, thick: 0.13, over: 0.5, gable: 0.28 },
  thatch: { layer: "thatch", tint: color(0xa38a5f), thick: 0.42, over: 0.6, gable: 0.38 },
  boards: { layer: "boards", tint: color(0x7a6a58), thick: 0.12, over: 0.55, gable: 0.35 },
};
const ACCENTS = [0x3f5a4c, 0x7a3428, 0x3a4f66, 0x8a6a34, 0x5b4a62, 0x4f5f3a];

/** Et lodret stykke væg: `u` mod højre set udefra, `v` op og `o` ud fra væggen. */
export class Wall {
  readonly right: V3;
  constructor(
    readonly t: Town,
    readonly origin: V3,
    readonly normal: V3,
  ) {
    this.right = [normal[2], 0, -normal[0]];
  }
  at(u: number, v: number, o = 0): V3 {
    return [this.origin[0] + this.right[0] * u + this.normal[0] * o, this.origin[1] + v, this.origin[2] + this.right[2] * u + this.normal[2] * o];
  }
  /** En plade foran væggen mellem (u0, v0) og (u1, v1). */
  slab(u0: number, u1: number, v0: number, v1: number, o0: number, o1: number, layer: ArchLayer, tint: Tint, grain: 0 | 1 | 2 = 1, shade = 1) {
    const s = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
    this.t.mason.solid(this.at((u0 + u1) / 2, (v0 + v1) / 2, (o0 + o1) / 2), [s(this.right, (u1 - u0) / 2), [0, (v1 - v0) / 2, 0], s(this.normal, (o1 - o0) / 2)], layer, tint, grain, shade);
  }
  /** En skrå bjælke på væggen. */
  strut(u0: number, v0: number, u1: number, v1: number, w: number, o: number, tint: Tint) {
    this.t.mason.beam(this.at(u0, v0, o / 2), this.at(u1, v1, o / 2), o, w, tint, "timber", this.normal);
  }
  /** Fladen, mørkere forneden og foroven. */
  face(u0: number, u1: number, v0: number, v1: number, layer: ArchLayer, tint: Tint, foot = 1, top = 1) {
    const rows = [v0, Math.min(v0 + 0.7, (v0 + v1) / 2), Math.max(v1 - 0.6, (v0 + v1) / 2), v1];
    const dark = [foot, 1, 1, top];
    for (let i = 1; i < 4; i++)
      if (rows[i]! - rows[i - 1]! > 0.01)
        this.t.mason.poly([this.at(u0, rows[i - 1]!), this.at(u1, rows[i - 1]!), this.at(u1, rows[i]!), this.at(u0, rows[i]!)], layer, tint, this.normal, [0, 1, 0], [dark[i - 1]!, dark[i - 1]!, dark[i]!, dark[i]!]);
  }
  pane(u0: number, u1: number, v0: number, v1: number, o: number, lit: number, fire = false, shine?: Pane["shine"]) {
    const { mason } = this.t;
    const o0 = mason.world([0, 0, 0]);
    const n = mason.world(this.normal);
    this.t.panes.push({ corners: [this.at(u0, v0, o), this.at(u1, v0, o), this.at(u1, v1, o), this.at(u0, v1, o)].map((p) => mason.world(p)), normal: [n[0] - o0[0], n[1] - o0[1], n[2] - o0[2]], lit, fire, shine });
  }
}

interface WindowLook {
  shutters?: Tint | null;
  flowers?: boolean;
  frame?: Tint;
  stone?: boolean;
}
/** Et vindue: karm, blyindfattede ruder, sålbænk og måske skodder og en blomsterkasse. */
function window_(w: Wall, u: number, v: number, wide: number, high: number, look: WindowLook = {}) {
  const { rng } = w.t.mason;
  const frame = look.frame ?? DARK;
  const [a, b] = [u - wide / 2, u + wide / 2];
  w.pane(a, b, v, v + high, 0.035, rng() < 0.62 ? 0.55 + 0.45 * rng() : 0.04);
  const [layer, tint, t, o] = look.stone ? (["ashlar", STONE, 0.16, 0.12] as const) : (["timber", frame, 0.1, 0.11] as const);
  w.slab(a - t, a, v - t, v + high + t, -0.02, o, layer, tint);
  w.slab(b, b + t, v - t, v + high + t, -0.02, o, layer, tint);
  w.slab(a, b, v + high, v + high + t, -0.02, o, layer, tint, 0);
  w.slab(a - t - 0.05, b + t + 0.05, v - t - 0.02, v, -0.02, o + 0.1, layer, tint, 0);
  if (wide > 0.7) w.slab(u - 0.035, u + 0.035, v, v + high, 0, 0.075, "timber", frame);
  if (look.shutters)
    for (const s of [-1, 1]) {
      const edge = s < 0 ? a - t : b + t;
      const far = edge + s * (wide / 2 + 0.04);
      w.slab(Math.min(edge, far), Math.max(edge, far), v - 0.04, v + high + 0.04, 0.02, 0.075, "boards", look.shutters);
      for (const y of [0.18, 0.82]) w.slab(Math.min(edge, far) + 0.03, Math.max(edge, far) - 0.03, v + high * y - 0.05, v + high * y + 0.05, 0.075, 0.105, "boards", look.shutters, 0, 0.85);
    }
  if (look.flowers) {
    w.slab(a - 0.05, b + 0.05, v - 0.36, v - 0.12, 0.1, 0.34, "boards", OAK, 0);
    const bloom = [0xb8392f, 0xd8a13a, 0xb0578a, 0xe8e0d0][Math.floor(rng() * 4)]!;
    for (let i = 0; i < 9; i++) {
      const s = 0.09 + rng() * 0.09;
      const p = w.at(a + ((i + 0.5) / 9) * wide, v - 0.1 + rng() * 0.1, 0.18 + rng() * 0.12);
      w.t.mason.box([s, s, s], p, "thatch", rng() < 0.45 ? color(bloom) : color(0x4c6a2c), 1, rng() * 3);
    }
  }
}

/** En dør af planker med karm, hængsler og trappesten. */
function door(w: Wall, u: number, wide: number, high: number, tint: Tint, opts: { stone?: boolean; hood?: boolean; step?: boolean; double?: boolean; lift?: number } = {}) {
  const v0 = opts.lift ?? 0;
  const [a, b] = [u - wide / 2, u + wide / 2];
  const [layer, trim, t, o] = opts.stone ? (["ashlar", STONE, 0.24, 0.16] as const) : (["timber", DARK, 0.15, 0.14] as const);
  w.slab(a, b, v0, v0 + high, -0.02, 0.05, "boards", tint);
  if (opts.double) w.slab(u - 0.03, u + 0.03, v0, v0 + high, 0.05, 0.08, "timber", DARK);
  for (const y of [0.22, 0.78]) w.slab(a + 0.04, b - 0.08, v0 + high * y - 0.04, v0 + high * y + 0.04, 0.05, 0.075, "timber", IRON, 0);
  w.slab(b - 0.2, b - 0.12, v0 + high * 0.46, v0 + high * 0.56, 0.05, 0.12, "timber", IRON);
  w.slab(a - t, a, v0, v0 + high + t, -0.02, o, layer, trim);
  w.slab(b, b + t, v0, v0 + high + t, -0.02, o, layer, trim);
  w.slab(a - t, b + t, v0 + high, v0 + high + t + 0.05, -0.02, o + 0.04, layer, trim, 0);
  if (opts.step !== false) {
    w.slab(a - 0.25, b + 0.25, -PLINTH - 0.2, -0.02, 0, 0.55, "ashlar", STONE, 0, 0.9);
    w.slab(a - 0.4, b + 0.4, -PLINTH - 0.2, -PLINTH / 2, 0.55, 0.95, "ashlar", STONE, 0, 0.85);
  }
  if (opts.hood) {
    for (const s of [-1, 1]) w.t.mason.beam(w.at(u + s * (wide / 2 + 0.2), v0 + high - 0.3, 0.05), w.at(u + s * (wide / 2 + 0.2), v0 + high + 0.35, 0.7), 0.1, 0.1, DARK);
    const [p, q] = [w.at(a - 0.45, v0 + high + 0.75, 0), w.at(b + 0.45, v0 + high + 0.75, 0)];
    const [r, s] = [w.at(b + 0.45, v0 + high + 0.35, 0.95), w.at(a - 0.45, v0 + high + 0.35, 0.95)];
    slope(w.t, [p, q, r, s], w.normal, "boards", ROOF.boards.tint, 0.09);
  }
}

/** Et enkelt skråt tagfag med tykkelse; `down` er vandret ud ad taget. */
function slope(t: Town, [p, q, r, s]: readonly [V3, V3, V3, V3], down: V3, layer: ArchLayer, tint: Tint, thick: number) {
  const fall = vec.unit(vec.sub(p, s));
  const up = (v: V3): V3 => [v[0], v[1] + thick, v[2]];
  const m = t.mason;
  m.poly([up(p), up(q), up(r), up(s)], layer, tint, [down[0], 2, down[2]], fall);
  m.poly([p, q, r, s], "boards", DARK, [0, -1, 0], fall, [0.6, 0.6, 0.6, 0.6]);
  m.poly([s, r, up(r), up(s)], layer, tint, down, [0, 1, 0], [0.7, 0.7, 0.9, 0.9]);
  const side = vec.sub(q, p);
  m.poly([q, r, up(r), up(q)], layer, tint, side, fall, [0.75, 0.75, 0.75, 0.75]);
  m.poly([p, s, up(s), up(p)], layer, tint, vec.sub(p, q), fall, [0.75, 0.75, 0.75, 0.75]);
}

interface RoofShape {
  x: number;
  z: number;
  /** Tagskæggets højde, det halve spænd og længden langs rygningen. */
  y: number;
  half: number;
  long: number;
  ridge: "x" | "z";
  pitch: number;
  hip: number;
  kind: FloddalPlan.RoofKind;
  over?: number;
  gable?: number;
  sag?: number;
}
/** Taget: to flader med svaj i rygningen, et lille opskør ved tagskægget og evt. halvvalm for enderne. */
export function roof(t: Town, r: RoofShape) {
  const m = t.mason;
  const look = ROOF[r.kind];
  const over = r.over ?? look.over;
  const gable = r.gable ?? look.gable;
  const sag = r.sag ?? Math.min(0.24, r.long * 0.014);
  const rise = r.half * r.pitch;
  const L = r.long / 2 + gable;
  const at = (l: number, c: number, y: number): V3 => (r.ridge === "x" ? [r.x + l, y, r.z + c] : [r.x + c, y, r.z + l]);
  const dir = (l: number, c: number, y: number): V3 => (r.ridge === "x" ? [l, y, c] : [c, y, l]);
  const rows = [-over / r.half, 0, 0.35, 0.7, 1];
  const trim = 1 - r.hip;
  if (r.hip > 0 && r.hip < 1) rows.splice(rows.findIndex((f) => f > trim), 0, trim);
  const reach = (f: number) => L - Math.max(0, f - trim) * r.half * 0.95;
  const height = (f: number, k: number) => {
    const flare = f < 0 ? -f * rise * 0.38 : 0;
    return r.y + rise * f + flare - sag * Math.max(0, f) * (1 - k * k);
  };
  const COLS = 6;
  const fall = (side: number) => dir(0, -side * r.half, rise);
  // Farven skifter lidt fra hus til hus.
  const tint = look.tint.clone().multiplyScalar(0.86 + m.rng() * 0.3);
  for (const side of [-1, 1])
    for (let i = 1; i < rows.length; i++) {
      const [f0, f1] = [rows[i - 1]!, rows[i]!];
      const point = (f: number, k: number, lift: number) => at(k * reach(f), side * r.half * (1 - f), height(f, k) + lift);
      for (let j = 0; j < COLS; j++) {
        const [k0, k1] = [(j / COLS) * 2 - 1, ((j + 1) / COLS) * 2 - 1];
        const quad = (lift: number) => [point(f0, k0, lift), point(f0, k1, lift), point(f1, k1, lift), point(f1, k0, lift)];
        m.poly(quad(look.thick), look.layer, tint, dir(0, side, 1), fall(side));
        if (f0 < 0 || j === 0 || j === COLS - 1) m.poly(quad(0), "boards", OAK, [0, -1, 0], fall(side), [0.55, 0.55, 0.5, 0.5]);
        // Tagskæggets kant.
        if (i === 1) m.poly([point(f0, k0, 0), point(f0, k1, 0), point(f0, k1, look.thick), point(f0, k0, look.thick)], look.layer, tint, dir(0, side, 0), [0, 1, 0], [0.62, 0.62, 0.85, 0.85]);
      }
      // Vindskederne langs gavlen.
      for (const k of [-1, 1])
        if (f1 <= trim + 1e-6) {
          m.poly([point(f0, k, 0), point(f1, k, 0), point(f1, k, look.thick), point(f0, k, look.thick)], look.layer, tint, dir(k, 0, 0), fall(side), [0.7, 0.7, 0.85, 0.85]);
          if (r.kind !== "thatch") m.beam(point(f0, k, -0.02), point(f1, k, -0.02), 0.07, 0.24, OAK);
        }
    }
  if (r.hip > 0)
    for (const k of [-1, 1]) {
      const [y0, half] = [height(trim, 1), r.half * r.hip];
      const top = at(k * reach(1), 0, height(1, 1) + look.thick);
      const [p, q] = [at(k * L, -half, y0), at(k * L, half, y0)];
      const up = (v: V3): V3 => [v[0], v[1] + look.thick, v[2]];
      m.poly([up(p), up(q), top], look.layer, tint, dir(k, 0, 1), dir(-k, 0, 1));
      m.poly([p, q, up(q), up(p)], look.layer, tint, dir(k, 0, 0), [0, 1, 0], [0.62, 0.62, 0.85, 0.85]);
      m.poly([p, q, at(k * (L - gable - 0.1), half, y0), at(k * (L - gable - 0.1), -half, y0)], "boards", OAK, [0, -1, 0], dir(1, 0, 0), [0.5, 0.5, 0.5, 0.5]);
    }
  // Rygningen.
  // Over en valm slutter rygningen lidt før spidsen.
  const end = reach(1) - (r.hip > 0 ? 0.3 : 0);
  for (let j = 0; j < COLS; j++) {
    const [k0, k1] = [(j / COLS) * 2 - 1, ((j + 1) / COLS) * 2 - 1];
    const [a, b] = [at(k0 * end, 0, height(1, k0) + look.thick), at(k1 * end, 0, height(1, k1) + look.thick)];
    if (r.kind === "thatch") {
      for (const s of [-1, 1]) {
        const wing = (v: V3, c: number, y: number): V3 => vec.add(vec.add(v, dir(0, s * c, 0)), [0, y, 0]);
        m.poly([wing(a, 0, 0.12), wing(b, 0, 0.12), wing(b, 0.62, -0.62 * r.pitch + 0.1), wing(a, 0.62, -0.62 * r.pitch + 0.1)], "thatch", tint, dir(0, s, 1), fall(s), [0.8, 0.8, 0.72, 0.72]);
        m.poly([wing(a, 0.62, -0.62 * r.pitch + 0.1), wing(b, 0.62, -0.62 * r.pitch + 0.1), wing(b, 0.62, -0.62 * r.pitch - 0.02), wing(a, 0.62, -0.62 * r.pitch - 0.02)], "thatch", tint, dir(0, s, -0.2), [0, 1, 0], [0.5, 0.5, 0.45, 0.45]);
      }
    } else m.beam(vec.add(a, [0, -0.03, 0]), vec.add(b, [0, -0.03, 0]), 0.26, 0.16, tint, r.kind === "tile" ? "tile" : "slate");
  }
  // Spærenderne under tagskægget.
  if (r.kind !== "thatch")
    for (const side of [-1, 1])
      for (let l = -r.long / 2 + 0.3; l < r.long / 2; l += 0.85) m.beam(at(l, side * r.half * (1 + over / r.half - 0.06), height(-over / r.half, 0.5) - 0.02), at(l, side * r.half * 0.98, r.y - 0.06), 0.1, 0.13, OAK);
}

interface Skin {
  paint: Tint;
  beam: Tint;
  accent: Tint;
  boards: Tint;
}
const layerOf = (kind: FloddalPlan.WallKind): ArchLayer => (kind === "frame" ? "plaster" : kind);
const tintOf = (kind: FloddalPlan.WallKind, s: Skin): Tint => (kind === "plaster" || kind === "frame" ? s.paint : kind === "boards" ? s.boards : kind === "rubble" ? color(0xa89c86) : STONE);

interface PanelLook {
  /** Tomme stykker (døre, karnapper, sidefløje) fra-til langs væggen, hvor der ikke skal være vinduer. */
  keep: ReadonlyArray<readonly [number, number]>;
  windows: number;
  foot: number;
  shutters: boolean;
  flowers: boolean;
}
/** Én etage på én side af huset. */
function storey(w: Wall, wide: number, y0: number, y1: number, kind: FloddalPlan.WallKind, skin: Skin, look: PanelLook) {
  const { rng } = w.t.mason;
  const h = y1 - y0;
  w.face(0, wide, y0, y1, layerOf(kind), tintOf(kind, skin), look.foot, 0.62);
  const free = (u: number, half: number) => look.keep.every(([a, b]) => u + half < a || u - half > b);
  const winH = Math.min(1.25, h * 0.45);
  const sill = y0 + Math.min(1, h * 0.36);
  if (kind === "frame") {
    const T = 0.17;
    const n = Math.max(2, Math.round(wide / 1.35));
    const bay = wide / n;
    w.slab(0, wide, y0, y0 + 0.2, -0.02, 0.09, "timber", skin.beam, 0);
    w.slab(0, wide, y1 - 0.2, y1, -0.02, 0.09, "timber", skin.beam, 0);
    const style = Math.floor(rng() * 3);
    for (let i = 0; i <= n; i++) w.slab(Math.max(0, i * bay - T / 2), Math.min(wide, i * bay + T / 2), y0 + 0.2, y1 - 0.2, -0.02, 0.07, "timber", skin.beam);
    for (let i = 0; i < n; i++) {
      const [u0, u1] = [i * bay + T / 2, (i + 1) * bay - T / 2];
      const mid = (u0 + u1) / 2;
      const glass = rng() < look.windows && free(mid, bay / 2);
      if (glass) {
        const ww = Math.min(1.05, bay - T - 0.24);
        window_(w, mid, sill, ww, winH, { shutters: null, flowers: look.flowers && rng() < 0.55, frame: skin.beam });
        // Kryds eller buer under vinduet.
        if (sill - y0 > 0.75 && !look.flowers) {
          w.strut(u0, y0 + 0.2, u1, sill - 0.12, 0.1, 0.06, skin.beam);
          w.strut(u1, y0 + 0.2, u0, sill - 0.12, 0.1, 0.055, skin.beam);
        }
        continue;
      }
      w.slab(u0, u1, y0 + h * 0.5 - 0.07, y0 + h * 0.5 + 0.07, -0.02, 0.065, "timber", skin.beam, 0);
      const corner = i === 0 || i === n - 1;
      if (corner) {
        const s = i === 0;
        w.strut(s ? u0 : u1, y0 + 0.2, s ? u1 : u0, y1 - 0.2, 0.14, 0.06, skin.beam);
      } else if (style === 0) {
        w.strut(u0, y0 + 0.2, u1, y0 + h * 0.5 - 0.07, 0.11, 0.058, skin.beam);
        w.strut(u1, y0 + 0.2, u0, y0 + h * 0.5 - 0.07, 0.11, 0.052, skin.beam);
      } else if (style === 1) w.strut(i % 2 ? u0 : u1, y0 + h * 0.5 + 0.07, i % 2 ? u1 : u0, y1 - 0.2, 0.11, 0.058, skin.beam);
    }
    return;
  }
  if (kind === "boards") {
    for (const y of [y0 + 0.06, y1 - 0.1]) w.slab(0, wide, y - 0.08, y + 0.08, -0.02, 0.05, "timber", skin.beam, 0);
    for (const u of [0.09, wide - 0.09]) w.slab(u - 0.09, u + 0.09, y0, y1, -0.02, 0.07, "timber", skin.beam);
  } else {
    // Hjørnekvadre i forbandt.
    for (let i = 0; i * 0.42 < h - 0.05; i++) {
      const [v0, v1] = [y0 + i * 0.42, Math.min(y1, y0 + (i + 1) * 0.42) - 0.02];
      const q = i % 2 ? 0.58 : 0.34;
      w.slab(-0.03, q, v0, v1, -0.02, 0.035, "ashlar", STONE, 0, 0.95);
      w.slab(wide - q, wide + 0.03, v0, v1, -0.02, 0.035, "ashlar", STONE, 0, 0.95);
    }
  }
  const n = Math.max(1, Math.floor((wide - 1) / 2.3));
  for (let i = 0; i < n; i++) {
    const u = (wide * (i + 0.5)) / n;
    if (rng() < look.windows && free(u, 0.95)) window_(w, u, sill, 0.95, winH, { shutters: look.shutters ? skin.accent : null, flowers: look.flowers && rng() < 0.5, frame: skin.beam, stone: kind !== "boards" && kind !== "plaster" });
  }
}

/** Gavltrekanten over øverste etage; `cut` er, hvor højt den går (1 = helt op, mindre ved halvvalm). */
function gableWall(w: Wall, wide: number, y: number, pitch: number, cut: number, kind: FloddalPlan.WallKind, skin: Skin, window = true) {
  const half = wide / 2;
  const H = half * pitch;
  const top = H * cut;
  const inset = half * cut;
  const m = w.t.mason;
  const pts = cut >= 0.999 ? [w.at(0, y), w.at(wide, y), w.at(half, y + H)] : [w.at(0, y), w.at(wide, y), w.at(wide - inset, y + top), w.at(inset, y + top)];
  m.poly(pts, layerOf(kind), tintOf(kind, skin), w.normal, [0, 1, 0], pts.map((_, i) => (i < 2 ? 0.95 : 0.6)));
  const room = top > 1.6;
  if (kind === "frame" || kind === "boards") {
    w.slab(0, wide, y - 0.08, y + 0.12, -0.02, 0.09, "timber", skin.beam, 0);
    if (kind === "frame") {
      const n = Math.max(2, Math.round(wide / 1.4));
      for (let i = 1; i < n; i++) {
        const u = (i * wide) / n;
        const roofAt = Math.min(top, Math.min(u, wide - u) * pitch);
        if (window && room && Math.abs(u - half) < 0.75) continue;
        if (roofAt > 0.3) w.slab(u - 0.075, u + 0.075, y + 0.1, y + roofAt - 0.02, -0.02, 0.065, "timber", skin.beam);
      }
      if (room) {
        const v = Math.min(1.75, top * 0.72);
        w.slab(v / pitch, wide - v / pitch, y + v - 0.08, y + v + 0.08, -0.02, 0.08, "timber", skin.beam, 0);
      }
    }
  }
  if (window && room) window_(w, half, y + 0.45, 0.72, Math.min(1, top * 0.38), { frame: skin.beam, stone: kind === "ashlar" || kind === "rubble" });
}

interface BodyLook {
  front?: ReadonlyArray<readonly [number, number]>;
  sides?: boolean;
  back?: boolean;
  windows?: number;
  shutters?: boolean;
  flowers?: boolean;
  gableKind?: FloddalPlan.WallKind;
  /** Vinduer i gavltrekanten. */
  loft?: boolean;
}
/** Sokkel, etager, gavle og tag. Giver det øverste gulvs forkant (z) tilbage, så resten kan sættes på. */
function body(t: Town, b: Body, skin: Skin, look: BodyLook = {}): { front(floor: number): number; eaves: number } {
  const m = t.mason;
  const jet = b.jetty ?? 0;
  const front = (i: number) => b.z + b.d / 2 + (i > 0 ? jet * i : 0);
  const back = b.z - b.d / 2;
  const [x0, x1] = [b.x - b.w / 2, b.x + b.w / 2];
  m.box([b.w + 0.16, PLINTH + 0.7, b.d + 0.16], [b.x, (PLINTH - 0.7) / 2, b.z], "rubble", color(0x8d8372), 1, 0, 0.8);
  let y = PLINTH;
  const windows = look.windows ?? 0.8;
  b.floors.forEach(([h, kind], i) => {
    const zf = front(i);
    const depth = zf - back;
    const foot = i === 0 ? 0.62 : 0.85;
    const base: PanelLook = { keep: [], windows, foot, shutters: look.shutters ?? false, flowers: false };
    storey(new Wall(t, [x0, 0, zf], [0, 0, 1]), b.w, y, y + h, kind, skin, { ...base, keep: i === 0 ? (look.front ?? []) : [], flowers: (look.flowers ?? true) && i > 0, windows: Math.min(1, windows + 0.15) });
    storey(new Wall(t, [x1, 0, back], [0, 0, -1]), b.w, y, y + h, kind, skin, { ...base, windows: look.back === false ? 0 : windows * 0.7 });
    storey(new Wall(t, [x1, 0, zf], [1, 0, 0]), depth, y, y + h, kind, skin, { ...base, windows: look.sides === false ? 0 : windows * 0.6 });
    storey(new Wall(t, [x0, 0, back], [-1, 0, 0]), depth, y, y + h, kind, skin, { ...base, windows: look.sides === false ? 0 : windows * 0.6 });
    // Fremspringets bjælkeender og knægte.
    if (i > 0 && jet > 0) {
      m.box([b.w, 0.05, jet + 0.02], [b.x, y + 0.02, zf - jet / 2], "boards", OAK, 0, 0, 0.55);
      for (let x = x0 + 0.2; x <= x1 - 0.1; x += (b.w - 0.4) / Math.round(b.w / 0.75)) m.box([0.16, 0.2, jet + 0.3], [x, y - 0.06, zf - jet / 2 + 0.06], "timber", skin.beam, 2);
      for (const x of [x0 + 0.1, x1 - 0.1, b.x]) m.beam([x, y - 0.75, zf - jet], [x, y - 0.1, zf - 0.04], 0.14, 0.16, skin.beam);
    }
    y += h;
  });
  const top = b.floors.length - 1;
  const zf = front(top);
  const depth = zf - back;
  const cz = (zf + back) / 2;
  const kind = look.gableKind ?? b.floors[top]![1];
  const hip = b.hip ?? 0;
  const cut = 1 - hip;
  if (b.ridge === "x") {
    // Taget spænder over hele dybden, også fremspringet.
    const pitch = ridgeOver(b) / (depth / 2);
    gableWall(new Wall(t, [x1, 0, zf], [1, 0, 0]), depth, y, pitch, cut, kind, skin, look.sides !== false);
    gableWall(new Wall(t, [x0, 0, back], [-1, 0, 0]), depth, y, pitch, cut, kind, skin, look.sides !== false);
    roof(t, { x: b.x, z: cz, y, half: depth / 2, long: b.w, ridge: "x", pitch, hip, kind: b.roof });
  } else {
    gableWall(new Wall(t, [x0, 0, zf], [0, 0, 1]), b.w, y, b.pitch, cut, kind, skin, look.loft !== false);
    gableWall(new Wall(t, [x1, 0, back], [0, 0, -1]), b.w, y, b.pitch, cut, kind, skin, look.back !== false && look.loft !== false);
    roof(t, { x: b.x, z: cz, y, half: b.w / 2, long: depth, ridge: "z", pitch: b.pitch, hip, kind: b.roof });
  }
  return { front, eaves: y };
}
const ridgeOver = (b: Body) => ridgeHeight(b) - floorsHeight(b);

/** Skorsten fra loftet og op over rygningen, med krave og to piber. */
function chimney(t: Town, x: number, z: number, from: number, to: number, smoke: boolean, size = 0.85) {
  const m = t.mason;
  const brick = color(0x9a7562);
  m.box([size, to - from, size * 0.8], [x, (from + to) / 2, z], "rubble", brick);
  m.box([size + 0.16, 0.16, size * 0.8 + 0.16], [x, to - 0.2, z], "ashlar", STONE, 0);
  m.box([size + 0.08, 0.12, size * 0.8 + 0.08], [x, to + 0.02, z], "ashlar", STONE, 0, 0, 0.8);
  for (const s of [-1, 1]) m.lathe(x + s * size * 0.22, z, [[0.14, to], [0.12, to + 0.42], [0.15, to + 0.46], [0.09, to + 0.46]], 7, "tile", color(0x8f5b45));
  if (smoke) t.smoke.push(m.world([x, to + 0.5, z]));
}

/** Kvist på forsiden af taget. */
function dormer(t: Town, x: number, z: number, y: number, deep: number, skin: Skin, kind: FloddalPlan.RoofKind) {
  const w = 1.35;
  const h = 1.15;
  const wall = new Wall(t, [x - w / 2, 0, z], [0, 0, 1]);
  wall.face(0, w, y, y + h, "plaster", skin.paint, 0.8, 0.7);
  for (const s of [-1, 1]) {
    const side = new Wall(t, s > 0 ? [x + w / 2, 0, z] : [x - w / 2, 0, z - deep], [s, 0, 0]);
    side.face(0, deep, y, y + h, "boards", skin.boards, 0.8, 0.7);
    wall.slab(s < 0 ? 0 : w - 0.13, s < 0 ? 0.13 : w, y, y + h, -0.02, 0.07, "timber", skin.beam);
  }
  wall.slab(0, w, y + h - 0.12, y + h + 0.02, -0.02, 0.08, "timber", skin.beam, 0);
  window_(wall, w / 2, y + 0.28, 0.7, 0.68, { frame: skin.beam });
  gableWall(wall, w, y + h, 0.95, 1, "plaster", skin, false);
  roof(t, { x, z: z - deep / 2, y: y + h, half: w / 2, long: deep, ridge: "z", pitch: 0.95, hip: 0, kind: kind === "thatch" ? "thatch" : kind, over: 0.2, gable: 0.22, sag: 0 });
}

/** Rundt tårn med smalle vinduer og spidst, svajet tag. */
function turret(t: Town, x: number, z: number, r: number, h: number, lift = 0) {
  const m = t.mason;
  const n = 14;
  m.lathe(x, z, [[r + 0.12, -0.5], [r + 0.1, 0.5], [r, 0.62], [r, h - 0.7], [r + 0.18, h - 0.4], [r + 0.18, h]], n, "ashlar", STONE, 0, [0.6, 0.7, 0.85, 0.95, 0.75, 0.6]);
  const spire = r * 2.5;
  m.lathe(x, z, [[r + 0.02, h - 0.12], [r + 0.5, h - 0.12], [r + 0.1, h + spire * 0.28], [r * 0.5, h + spire * 0.65], [0, h + spire]], n, "slate", SLATE, 0, [0.5, 0.7, 1, 1, 1]);
  vane(t, x, h + spire, z);
  // Vinduerne følger vindeltrappen op.
  for (let i = 0; i < Math.floor((h - lift - 1.4) / 1.9); i++) {
    const a = 0.7 + i * 0.85;
    const n3: V3 = [Math.sin(a), 0, Math.cos(a)];
    const w = new Wall(t, [x + n3[0] * r, 0, z + n3[2] * r], n3);
    window_(w, 0, lift + 1.3 + i * 1.9, 0.36, 0.85, { stone: true });
  }
}
function vane(t: Town, x: number, y: number, z: number) {
  const m = t.mason;
  const gold = color(0x9c7a35);
  m.beam([x, y - 0.3, z], [x, y + 1.3, z], 0.05, 0.05, IRON);
  m.lathe(x, z, [[0, y], [0.12, y + 0.12], [0, y + 0.24]], 7, "timber", gold);
  m.box([0.75, 0.05, 0.04], [x + 0.1, y + 0.95, z], "timber", gold, 0);
  m.box([0.26, 0.24, 0.035], [x - 0.35, y + 0.95, z], "timber", gold, 0);
}

function porch(t: Town, b: Building, zf: number, top: number, skin: Skin, kind: FloddalPlan.RoofKind) {
  const m = t.mason;
  const deep = b.porch!;
  const zPost = b.d / 2 + deep - 0.2;
  const low = top - 0.42 * deep;
  const [x0, x1] = [b.x - b.w / 2 - 0.1, b.x + b.w / 2 + 0.1];
  for (const x of porchPosts(b)) {
    m.box([0.34, 0.3, 0.34], [x, 0.05, zPost], "ashlar", STONE);
    m.box([0.2, low - 0.1, 0.2], [x, low / 2 + 0.05, zPost], "timber", skin.beam);
    for (const s of [-1, 1]) if (x + s > x0 && x + s < x1) m.beam([x, low - 0.75, zPost], [x + s * 0.65, low - 0.1, zPost], 0.1, 0.12, skin.beam);
  }
  m.box([x1 - x0, 0.2, 0.2], [b.x, low, zPost], "timber", skin.beam, 0);
  const COLS = 4;
  for (let i = 0; i < COLS; i++) {
    const [a, c] = [x0 + ((x1 - x0) * i) / COLS, x0 + ((x1 - x0) * (i + 1)) / COLS];
    slope(t, [[a, top + 0.12, zf], [c, top + 0.12, zf], [c, low - 0.05, zPost + 0.45], [a, low - 0.05, zPost + 0.45]], [0, 0, 1], ROOF[kind].layer, ROOF[kind].tint, kind === "thatch" ? 0.3 : 0.12);
  }
  // Gulvet under udhænget.
  m.box([b.w, 0.3, deep + 0.1], [b.x, -0.09, b.d / 2 + deep / 2], "ashlar", STONE, 0, 0, 0.85);
}

function balcony(t: Town, b: Building, zf: number, floor: number, skin: Skin) {
  const m = t.mason;
  const out = b.d / 2 + 1.15;
  const [x0, x1] = [-b.w / 2 + 0.1, b.w / 2 - 0.1];
  const deep = out + 0.15 - b.d / 2;
  m.box([x1 - x0, 0.09, deep], [0, floor, b.d / 2 + deep / 2], "boards", OAK, 2);
  m.box([x1 - x0, 0.2, 0.16], [0, floor - 0.12, out], "timber", skin.beam, 0);
  for (const x of [-b.w / 2 + 0.3, b.w / 2 - 0.3]) {
    m.box([0.18, floor + 2.4, 0.18], [x, (floor + 2.4) / 2 - 0.05, out], "timber", skin.beam);
    m.beam([x, floor - 0.7, out], [x + (x < 0 ? 0.6 : -0.6), floor - 0.18, out], 0.1, 0.12, skin.beam);
  }
  m.box([x1 - x0, 0.1, 0.12], [0, floor + 0.98, out], "timber", skin.beam, 0);
  const n = Math.round((x1 - x0) / 0.24);
  for (let i = 1; i < n; i++) m.box([0.06, 0.92, 0.035], [x0 + ((x1 - x0) * i) / n, floor + 0.5, out], "boards", skin.accent);
  for (const x of [x0, x1]) m.box([0.05, 0.1, out - zf], [x, floor + 0.98, (out + zf) / 2], "timber", skin.beam, 2);
  slope(t, [[x0 - 0.3, floor + 3, zf - 0.4], [x1 + 0.3, floor + 3, zf - 0.4], [x1 + 0.3, floor + 2.35, out + 0.4], [x0 - 0.3, floor + 2.35, out + 0.4]], [0, 0, 1], ROOF[b.roof].layer, ROOF[b.roof].tint, 0.12);
}

function outsideStair(t: Town, b: Building, skin: Skin) {
  const m = t.mason;
  const x = b.w / 2 + 0.55;
  const long = b.d * 0.72;
  const top = PLINTH + b.floors[0]![0];
  const n = Math.round(top / 0.24);
  const [z0, z1] = [-0.4 + long / 2, -0.4 - long / 2 + 1.1];
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    const z = z0 + (z1 - z0) * k;
    m.box([1, 0.07, (z0 - z1) / n + 0.05], [x, (top * (i + 1)) / n - 0.04, z], "boards", OAK, 0);
  }
  for (const s of [-0.46, 0.46]) m.beam([x + s, -0.05, z0], [x + s, top - 0.1, z1], 0.07, 0.24, skin.beam);
  m.box([1.1, 0.09, 1.15], [x, top - 0.04, z1 - 0.55], "boards", OAK, 0);
  for (const z of [z1 - 1, z1 - 0.1]) m.box([0.13, top + 0.95, 0.13], [x + 0.46, (top + 0.95) / 2 - 0.05, z], "timber", skin.beam);
  m.beam([x + 0.46, 0.9, z0], [x + 0.46, top + 0.9, z1], 0.07, 0.09, skin.beam);
  m.beam([x + 0.46, top + 0.9, z1], [x + 0.46, top + 0.9, z1 - 1.05], 0.07, 0.09, skin.beam);
  m.box([0.13, 1.0, 0.13], [x + 0.46, 0.45, z0], "timber", skin.beam);
  door(new Wall(t, [b.w / 2, 0, z1 - 0.55], [1, 0, 0]), 0, 0.85, 1.95, skin.accent, { step: false, lift: top });
}

/** Karnap: en smal udbygning med vinduer hele vejen rundt og sit eget lille tag. */
function bay(t: Town, x: number, z: number, skin: Skin, kind: FloddalPlan.RoofKind) {
  const m = t.mason;
  const [w, deep, y0, y1] = [2, 0.6, 0.85, 2.72];
  m.box([w, 0.85, deep], [x, y0 - 0.35, z + deep / 2], "timber", skin.beam, 0, 0, 0.9);
  for (const s of [-1, 1]) m.beam([x + s * 0.8, 0.2, z], [x + s * 0.8, y0 - 0.65, z + deep - 0.08], 0.14, 0.16, skin.beam);
  const front = new Wall(t, [x - w / 2, 0, z + deep], [0, 0, 1]);
  front.pane(0.08, w - 0.08, y0 + 0.05, y1, 0, 0.95);
  for (let i = 0; i <= 3; i++) front.slab(Math.max(0, (i * w) / 3 - 0.05), Math.min(w, (i * w) / 3 + 0.05), y0, y1, -0.05, 0.05, "timber", skin.beam);
  front.slab(0, w, y0 + 1.15, y0 + 1.23, -0.02, 0.04, "timber", skin.beam, 0);
  for (const s of [-1, 1]) {
    const side = new Wall(t, s > 0 ? [x + w / 2, 0, z + deep] : [x - w / 2, 0, z], [s, 0, 0]);
    side.pane(0.06, deep - 0.04, y0 + 0.05, y1, 0, 0.95);
  }
  m.box([w + 0.1, 0.14, deep + 0.08], [x, y1 + 0.05, z + deep / 2], "timber", skin.beam, 0);
  slope(t, [[x - w / 2 - 0.05, y1 + 0.6, z - 0.02], [x + w / 2 + 0.05, y1 + 0.6, z - 0.02], [x + w / 2 + 0.16, y1 + 0.1, z + deep + 0.2], [x - w / 2 - 0.16, y1 + 0.1, z + deep + 0.2]], [0, 0, 1], ROOF[kind].layer, ROOF[kind].tint, 0.1);
}

function sign(t: Town, b: Building, x: number, y: number, z: number, skin: Skin) {
  const m = t.mason;
  m.beam([x, y, z - 0.05], [x, y, z + 1.15], 0.06, 0.07, IRON);
  m.beam([x, y - 0.5, z], [x, y - 0.04, z + 0.6], 0.04, 0.05, IRON);
  for (const s of [0.32, 0.95]) m.box([0.02, 0.16, 0.02], [x, y - 0.1, z + s], "timber", IRON);
  m.box([0.07, 0.62, 0.86], [x, y - 0.47, z + 0.63], "boards", skin.beam, 2);
  const o = m.world([0, 0, 0]);
  const n = m.world([1, 0, 0]);
  t.signs.push({ kind: b.sign!, at: m.world([x, y - 0.47, z + 0.63]), rotY: Math.atan2(n[0] - o[0], n[2] - o[2]) });
}

function skinOf(t: Town, b: Building): Skin {
  const { rng } = t.mason;
  const accent = color(ACCENTS[Math.floor(rng() * ACCENTS.length)]!);
  const beam = [color(0x4a3728), color(0x33281f), color(0x5d4a38), color(0x3d3a33)][Math.floor(rng() * 4)]!;
  return { paint: color(b.paint), beam, accent, boards: b.trim ? color(b.trim) : color([0x7d6a55, 0x6b5a48, 0x86796a][Math.floor(rng() * 3)]!) };
}

/** Almindelige huse, kroen, bageriet, smedjen, laugshuset, møllen og bådehuset deler det meste. */
function houseOf(t: Town, b: Building) {
  const m = t.mason;
  const skin = skinOf(t, b);
  const u0 = b.w / 2;
  const dx = doorX(b);
  const bx = b.w * 0.24;
  const keep: Array<readonly [number, number]> = [[u0 + dx - 0.85, u0 + dx + 0.85]];
  if (b.bay) keep.push([u0 + bx - 1.15, u0 + bx + 1.15]);
  const forge = b.kind === "smithy";
  if (forge) keep.push([0, b.w]);
  for (const w of b.wings ?? []) if (w.z + w.d / 2 > b.d / 2) keep.push([u0 + w.x - w.w / 2, u0 + w.x + w.w / 2]);
  const { front, eaves } = body(t, b, skin, { front: keep, shutters: m.rng() < 0.65, windows: b.kind === "boathouse" ? 0.3 : 0.8 });
  const zDoor = b.d / 2;
  const facade = new Wall(t, [0, PLINTH, zDoor], [0, 0, 1]);
  const big = b.kind === "guildhall" || b.kind === "inn";
  if (b.kind === "boathouse") {
    door(facade, dx, 2.9, 2.5, skin.boards, { double: true });
    door(new Wall(t, [0, PLINTH, -b.d / 2], [0, 0, -1]), 0, 3.2, 2.6, skin.boards, { double: true, step: false });
  } else door(facade, dx, big ? 1.5 : 1.05, big ? 2.35 : 2.05, skin.accent, { stone: big || b.floors[0]![1] === "ashlar", double: big, hood: !b.porch && !b.balcony && !(b.jetty ?? 0) });
  for (const [i, w] of (b.wings ?? []).entries()) {
    body(t, w, skin, { windows: b.kind === "bakery" ? 0 : 0.85, shutters: i % 2 === 1 });
  }
  const last = b.floors.length - 1;
  const depth = front(last) + b.d / 2;
  const pitch = ridgeOver(b) / (depth / 2);
  if (b.dormers && b.ridge === "x") {
    // Kvisten står, hvor taget når en halv meter over loftet; den sidste del af kvisten er inde i taget.
    const rise = 0.55;
    const z = front(last) - rise / pitch;
    const step = b.w / b.dormers;
    for (let i = 0; i < b.dormers; i++) {
      const x = -b.w / 2 + step * (i + 0.5);
      if ((b.wings ?? []).some((w) => w.z + w.d / 2 > 0 && Math.abs(w.x - x) < w.w / 2 + 0.9)) continue;
      dormer(t, x, z, eaves + rise - 0.1, Math.min(2.2 / pitch, depth / 2 - 0.4), skin, b.roof);
    }
  }
  for (const [i, [x, z]] of (b.chimneys ?? []).entries()) {
    const far = b.ridge === "x" ? Math.abs(z - (front(last) - depth / 2)) * pitch : Math.abs(x) * b.pitch;
    const outside = Math.abs(x) > b.w / 2;
    const ridge = PLINTH + ridgeHeight(b);
    chimney(t, x, z, outside ? -0.3 : eaves - 0.4, Math.max(ridge + 0.75, ridge - far + 1.6), i === 0 || big);
  }
  if (b.turret) turret(t, b.turret.x, b.turret.z, b.turret.r, b.turret.h);
  if (b.porch) porch(t, b, b.d / 2, PLINTH + b.floors[0]![0] - 0.05, skin, b.roof);
  if (b.balcony) {
    balcony(t, b, front(Math.min(1, last)), PLINTH + b.floors[0]![0] + 0.05, skin);
    door(new Wall(t, [0, 0, front(Math.min(1, last))], [0, 0, 1]), -b.w * 0.18, 0.85, 1.95, skin.accent, { step: false, lift: PLINTH + b.floors[0]![0] + 0.1 });
  }
  if (b.stair) outsideStair(t, b, skin);
  if (b.bay) bay(t, bx, b.d / 2, skin, b.roof);
  if (b.sign) sign(t, b, forge || b.kind === "inn" ? b.w / 2 - 0.5 : dx + 1.25, PLINTH + b.floors[0]![0] - (b.porch ? 0.75 : 0.35), b.d / 2 + (b.porch ? b.porch - 0.1 : 0) + (b.jetty && !b.porch ? 0.3 : 0), skin);
  if (forge) smithy(t, b, skin);
  if (b.kind === "mill") millLoft(t, b, skin, eaves);
}

/** Essen under smedjens udhæng: en stenkasse med gløder og en hætte. */
function smithy(t: Town, b: Building, skin: Skin) {
  const m = t.mason;
  const z = b.d / 2;
  const x = -3.4;
  m.box([2, 0.95, 1.2], [x, 0.45, z + 0.62], "rubble", color(0x8a7f70));
  m.poly([[x - 1, 2.2, z + 1.2], [x + 1, 2.2, z + 1.2], [x + 0.45, 3.4, z], [x - 0.45, 3.4, z]], "rubble", color(0x6d6458), [0, 0.6, 1]);
  for (const s of [-1, 1]) m.poly([[x + s, 2.2, z + 1.2], [x + s, 2.2, z], [x + s * 0.45, 3.4, z]], "rubble", color(0x6d6458), [s, 0.5, 0]);
  const [w, d] = [0.8, 0.42];
  t.panes.push({ corners: ([[-w, -d], [-w, d], [w, d], [w, -d]] as const).map(([i, k]) => m.world([x + i, 0.96, z + 0.62 + k])), normal: [0, 1, 0], lit: 1, fire: true });
  const front = new Wall(t, [x, 0, z + 1.23], [0, 0, 1]);
  front.pane(-0.45, 0.45, 0.25, 0.7, 0.01, 1, true);
  for (const s of [-1, 1]) m.box([0.12, 1.4, 0.12], [x + s * 0.95, 1.6, z + 1.15], "timber", skin.beam);
}

/** Møllens hejsebom over døren og lugerne på hver etage. */
function millLoft(t: Town, b: Building, skin: Skin, eaves: number) {
  const m = t.mason;
  const z = b.d / 2;
  const w = new Wall(t, [0, 0, z], [0, 0, 1]);
  door(w, 0, 1.15, 1.7, skin.boards, { step: false, lift: PLINTH + b.floors[0]![0] + 0.25, double: true });
  door(w, 0, 1.15, 1.5, skin.boards, { step: false, lift: eaves + 0.25, double: true });
  m.beam([0, eaves + 2.5, z - 1], [0, eaves + 2.5, z + 1.5], 0.18, 0.22, skin.beam);
  slope(t, [[-0.9, eaves + 3.1, z - 0.3], [0, eaves + 3.5, z - 0.3], [0, eaves + 3.3, z + 1.8], [-0.9, eaves + 2.7, z + 1.8]], [0, 0, 1], "slate", SLATE, 0.09);
  slope(t, [[0, eaves + 3.5, z - 0.3], [0.9, eaves + 3.1, z - 0.3], [0.9, eaves + 2.7, z + 1.8], [0, eaves + 3.3, z + 1.8]], [0, 0, 1], "slate", SLATE, 0.09);
  m.box([0.04, 3.1, 0.04], [0, eaves + 0.9, z + 1.3], "timber", color(0x9a8a6a));
  m.box([0.5, 0.62, 0.36], [0, eaves - 0.85, z + 1.3], "plaster", color(0xb9a888));
}

/** Markedshallen: en åben søjlehal med rum ovenpå og et lille klokketårn. */
function market(t: Town, b: Building) {
  const m = t.mason;
  const skin = skinOf(t, b);
  const h = b.floors[0]![0];
  m.box([b.w + 0.5, 0.4, b.d + 0.5], [0, -0.08, 0], "ashlar", STONE, 0, 0, 0.85);
  for (const x of [-b.w / 2 + 0.3, -b.w / 6, b.w / 6, b.w / 2 - 0.3])
    for (const z of [-b.d / 2 + 0.3, b.d / 2 - 0.3]) {
      m.box([0.5, 0.45, 0.5], [x, 0.3, z], "ashlar", STONE);
      m.box([0.3, h, 0.3], [x, h / 2, z], "timber", skin.beam);
      for (const s of [-1, 1]) {
        if (Math.abs(x + s * 0.9) < b.w / 2) m.beam([x, h - 1.15, z], [x + s * 0.95, h - 0.15, z], 0.15, 0.17, skin.beam);
      }
      m.beam([x, h - 1.15, z], [x, h - 0.15, z - Math.sign(z) * 0.95], 0.15, 0.17, skin.beam);
    }
  m.box([b.w, 0.12, b.d], [0, h - 0.05, 0], "boards", OAK, 2, 0, 0.5);
  for (let x = -b.w / 2 + 0.4; x < b.w / 2; x += 0.95) m.box([0.16, 0.2, b.d + 0.5], [x, h - 0.18, 0], "timber", skin.beam, 2);
  const [up, kind] = b.floors[1]!;
  const [hw, hd] = [b.w / 2 + 0.2, b.d / 2 + 0.2];
  const walls: Array<readonly [Wall, number]> = [[new Wall(t, [-hw, 0, hd], [0, 0, 1]), hw * 2], [new Wall(t, [hw, 0, -hd], [0, 0, -1]), hw * 2], [new Wall(t, [hw, 0, hd], [1, 0, 0]), hd * 2], [new Wall(t, [-hw, 0, -hd], [-1, 0, 0]), hd * 2]];
  walls.forEach(([w, wide], i) => {
    storey(w, wide, h, h + up, kind, skin, { keep: [], windows: 0.85, foot: 0.8, shutters: false, flowers: i === 0 });
    if (i > 1) gableWall(w, wide, h + up, b.pitch, 1 - b.hip!, kind, skin, false);
  });
  roof(t, { x: 0, z: 0, y: h + up, half: hd, long: hw * 2, ridge: "x", pitch: b.pitch, hip: b.hip!, kind: b.roof });
  // Klokketårnet midt på rygningen.
  const top = h + up + hd * b.pitch;
  m.box([1.7, 1, 1.7], [0, top + 0.1, 0], "boards", skin.boards);
  for (const x of [-0.7, 0.7]) for (const z of [-0.7, 0.7]) m.box([0.14, 1.3, 0.14], [x, top + 1.2, z], "timber", skin.beam);
  m.lathe(0, 0, [[0.05, top + 1.62], [0.2, top + 1.5], [0.27, top + 1.1], [0.36, top + 0.98]], 9, "timber", color(0x8a6c30));
  m.lathe(0, 0, [[0, top + 1.8], [1.45, top + 1.8], [0.75, top + 2.35], [0, top + 3.5]], 4, "slate", SLATE, Math.PI / 4, [0.5, 0.7, 1, 1]);
  vane(t, 0, top + 3.5, 0);
}

/** Spidsbuet vindue af blyindfattet glas i en ramme af sten. */
function lancet(w: Wall, u: number, v: number, wide: number, high: number) {
  const m = w.t.mason;
  const half = wide / 2;
  w.pane(u - half, u + half, v, v + high, 0.03, 0.8);
  const arch: Array<readonly [number, number]> = [[half, 0], [half * 0.86, wide * 0.38], [half * 0.5, wide * 0.72], [0, wide]];
  for (let i = 1; i < arch.length; i++)
    for (const s of [-1, 1]) {
      const [a, b] = [arch[i - 1]!, arch[i]!];
      m.beam(w.at(u + s * a[0], v + high + a[1], 0.05), w.at(u + s * b[0], v + high + b[1], 0.05), 0.2, 0.2, STONE, "ashlar", w.normal);
    }
  // Buens spids er mørkt glas.
  const p = m.world(w.normal);
  const o = m.world([0, 0, 0]);
  w.t.panes.push({ corners: [w.at(u - half, v + high, 0.03), w.at(u + half, v + high, 0.03), w.at(u + half * 0.5, v + high + wide * 0.72, 0.03), w.at(u - half * 0.5, v + high + wide * 0.72, 0.03)].map((q) => m.world(q)), normal: [p[0] - o[0], 0, p[2] - o[2]], lit: 0.8 });
  for (const s of [-1, 1]) w.slab(Math.min(u + s * half, u + s * (half + 0.2)), Math.max(u + s * half, u + s * (half + 0.2)), v, v + high, -0.02, 0.15, "ashlar", STONE);
  w.slab(u - half - 0.3, u + half + 0.3, v - 0.2, v, -0.02, 0.26, "ashlar", STONE, 0);
  w.slab(u - 0.05, u + 0.05, v, v + high + wide * 0.7, 0, 0.09, "ashlar", STONE);
}

function buttress(w: Wall, u: number, high: number, deep: number) {
  const m = w.t.mason;
  w.slab(u - 0.42, u + 0.42, -0.5, high * 0.55, 0, deep, "ashlar", STONE, 1, 0.92);
  w.slab(u - 0.36, u + 0.36, high * 0.55, high * 0.86, 0, deep * 0.6, "ashlar", STONE);
  for (const [v, d, d1] of [[high * 0.55, deep, deep * 0.6], [high * 0.86, deep * 0.6, 0]] as const) {
    m.poly([w.at(u - 0.44, v, d + 0.05), w.at(u + 0.44, v, d + 0.05), w.at(u + 0.44, v + 0.7, d1), w.at(u - 0.44, v + 0.7, d1)], "slate", SLATE, [w.normal[0], 1, w.normal[2]]);
    for (const s of [-1, 1]) m.poly([w.at(u + s * 0.42, v, d), w.at(u + s * 0.42, v + 0.7, d1), w.at(u + s * 0.42, v, d1)], "ashlar", STONE, [w.right[0] * s, 0, w.right[2] * s]);
  }
}

function church(t: Town, b: Building) {
  const m = t.mason;
  const { tower, nave, choir } = CHURCH;
  const skin: Skin = { paint: color(0xe4dcc8), beam: OAK, accent: color(0x5d2f26), boards: OAK };
  const h = b.floors[0]![0];
  // Skibet.
  const [x1, z0, z1] = [b.w / 2, nave.z - nave.d / 2, nave.z + nave.d / 2];
  m.box([b.w + 0.4, 1.1, nave.d + 0.4], [0, 0.05, nave.z], "ashlar", STONE, 0, 0, 0.75);
  const sides = [new Wall(t, [x1, 0, z1], [1, 0, 0]), new Wall(t, [-x1, 0, z0], [-1, 0, 0])];
  for (const w of sides) {
    w.face(0, nave.d, 0, h, "rubble", color(0xb5aa95), 0.6, 0.65);
    w.slab(0, nave.d, h - 0.3, h, -0.02, 0.18, "ashlar", STONE, 0);
    const n = 4;
    for (let i = 0; i < n; i++) lancet(w, ((i + 0.5) * nave.d) / n, 1.9, 1.15, 2.6);
    for (let i = 0; i <= n; i++) buttress(w, Math.min(nave.d - 0.45, Math.max(0.45, (i * nave.d) / n)), h, CHURCH.buttress);
  }
  for (const [w, wide] of [[new Wall(t, [-x1, 0, z1], [0, 0, 1]), b.w], [new Wall(t, [x1, 0, z0], [0, 0, -1]), b.w]] as const) {
    w.face(0, wide, 0, h, "rubble", color(0xb5aa95), 0.6, 0.9);
    gableWall(w, wide, h, b.pitch, 1, "rubble", skin, false);
  }
  roof(t, { x: 0, z: nave.z, y: h, half: b.w / 2, long: nave.d, ridge: "z", pitch: b.pitch, hip: 0, kind: "slate", sag: 0.12 });
  // Koret.
  const [cx, c0, c1] = [choir.w / 2, choir.z - choir.d / 2, choir.z + choir.d / 2];
  for (const [w, wide] of [[new Wall(t, [cx, 0, c1], [1, 0, 0]), choir.d], [new Wall(t, [-cx, 0, c0], [-1, 0, 0]), choir.d], [new Wall(t, [cx, 0, c0], [0, 0, -1]), choir.w]] as const) {
    w.face(0, wide, -0.4, choir.h, "ashlar", STONE, 0.6, 0.7);
    lancet(w, wide / 2, 1.6, wide > 5 ? 1.7 : 1, wide > 5 ? 1.9 : 1.7);
  }
  roof(t, { x: 0, z: choir.z, y: choir.h, half: choir.w / 2, long: choir.d, ridge: "z", pitch: 1.2, hip: 0.95, kind: "slate", sag: 0 });
  // Tårnet i tre afsatser med hjørnepiller, klokkeloft og spir.
  const half = tower.w / 2;
  const tz = tower.z;
  const faces: V3[] = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]];
  const corner = (n: V3): V3 => [n[0] * half - n[2] * half, 0, tz + n[2] * half + n[0] * half];
  m.box([tower.w + 0.7, 1.3, tower.w + 0.7], [0, 0.1, tz], "ashlar", STONE, 0, 0, 0.7);
  faces.forEach((n, i) => {
    const w = new Wall(t, corner(n), n);
    w.face(0, tower.w, 0, 7.4, "ashlar", STONE, 0.62, 0.95);
    w.face(0, tower.w, 7.4, tower.h, "ashlar", STONE, 0.9, 0.7);
    for (const v of [7.4, 12.6]) w.slab(-0.12, tower.w + 0.12, v, v + 0.28, -0.02, 0.16, "ashlar", STONE, 0);
    for (const u of [0.5, tower.w - 0.5]) {
      w.slab(u - 0.5, u + 0.5, -0.4, 7.4, 0, 0.45, "ashlar", STONE, 1, 0.93);
      w.slab(u - 0.42, u + 0.42, 7.6, 12.6, 0, 0.28, "ashlar", STONE);
      w.slab(u - 0.36, u + 0.36, 12.8, tower.h, 0, 0.18, "ashlar", STONE);
    }
    // Klokkeloftets lydluger.
    for (const u of [half - 0.95, half + 0.95]) {
      w.slab(u - 0.55, u + 0.55, 13.3, 15.6, -0.1, 0.02, "timber", color(0x15120f));
      for (let k = 0; k < 6; k++) m.beam(w.at(u - 0.55, 13.5 + k * 0.38, 0.06), w.at(u + 0.55, 13.5 + k * 0.38, 0.06), 0.24, 0.05, OAK, "boards", vec.add([0, 1, 0], w.normal, 0.8));
      for (const s of [-1, 1]) m.beam(w.at(u + s * 0.6, 15.5, 0.06), w.at(u, 16.35, 0.06), 0.18, 0.2, STONE, "ashlar", w.normal);
    }
    if (i !== 2) lancet(w, half, 8.4, 0.9, 1.9);
    // Brystværnet.
    for (let k = 0; k < 6; k++) w.slab(k * 1.22, k * 1.22 + 0.72, tower.h, tower.h + 0.9, -0.2, 0.22, "ashlar", STONE);
    w.slab(-0.2, tower.w + 0.2, tower.h - 0.25, tower.h + 0.1, -0.1, 0.32, "ashlar", STONE, 0);
  });
  const top = tower.h + 0.1;
  m.lathe(0, tz, [[half * 1.3, top], [half * 1.18, top + 0.5], [half * 0.86, top + 2.6], [half * 0.45, top + 7.4], [0, top + tower.spire]], 8, "slate", SLATE, Math.PI / 8, [0.6, 0.8, 1, 1, 1]);
  vane(t, 0, top + tower.spire, tz);
  // Portalen: flere trin i en spidsbue, dobbeltdør og trappe.
  const w = new Wall(t, [0, 0, tz + half], [0, 0, 1]);
  for (let k = 0; k < 3; k++) {
    const r = 1.15 + k * 0.32;
    for (const s of [-1, 1]) {
      w.slab(s < 0 ? -r - 0.3 : r, s < 0 ? -r : r + 0.3, -0.2, 2.9, 0, 0.25 + k * 0.2, "ashlar", STONE);
      m.beam(w.at(s * (r + 0.15), 2.85, 0.12 + k * 0.1), w.at(s * r * 0.62, 4 + k * 0.22, 0.12 + k * 0.1), 0.34 + k * 0.16, 0.34, STONE, "ashlar", [0, 0, 1]);
      m.beam(w.at(s * r * 0.64, 3.95 + k * 0.22, 0.12 + k * 0.1), w.at(0, 4.75 + k * 0.34, 0.12 + k * 0.1), 0.34 + k * 0.16, 0.34, STONE, "ashlar", [0, 0, 1]);
    }
  }
  door(w, 0, 2.3, 2.8, skin.accent, { step: false, double: true, lift: 0.1, stone: true });
  m.poly([w.at(-1.15, 2.95, 0.05), w.at(1.15, 2.95, 0.05), w.at(0.7, 3.95, 0.05), w.at(0, 4.7, 0.05), w.at(-0.7, 3.95, 0.05)], "plaster", color(0x6a7f96), [0, 0, 1]);
  for (let k = 0; k < 3; k++) w.slab(-2.4 - k * 0.35, 2.4 + k * 0.35, -0.4, 0.14 - k * 0.11, 0.4 + k * 0.4, 0.8 + k * 0.4, "ashlar", STONE, 0, 0.9);
}

/** Byporten: to tårne, en hvælvet gennemkørsel og vægternes stue ovenpå. */
function gatehouse(t: Town, b: Building) {
  const m = t.mason;
  const skin = skinOf(t, b);
  const [h, kind] = [b.floors[0]![0], b.floors[1]![1]];
  const up = b.floors[1]![0];
  const hd = b.d / 2;
  const { half, tower, clear } = GATE;
  for (const s of [-1, 1]) {
    const cx = s * (half + tower / 2);
    m.box([tower + 0.3, 1.2, b.d + 0.3], [cx, 0, 0], "ashlar", STONE, 0, 0, 0.75);
    for (const [w, wide] of [[new Wall(t, [cx - tower / 2, 0, hd], [0, 0, 1]), tower], [new Wall(t, [cx + tower / 2, 0, -hd], [0, 0, -1]), tower], [new Wall(t, [cx + tower / 2, 0, hd], [1, 0, 0]), b.d], [new Wall(t, [cx - tower / 2, 0, -hd], [-1, 0, 0]), b.d]] as const) {
      w.face(0, wide, 0, h, "ashlar", STONE, 0.6, 0.75);
      if (wide === tower) window_(w, tower / 2, 2, 0.4, 1, { stone: true });
    }
  }
  // Buen: kilesten i en halvcirkel, og muren over den.
  const n = 11;
  const spring = clear - 1.7;
  const arc = (k: number): readonly [number, number] => [Math.cos((k / n) * Math.PI) * half, spring + Math.sin((k / n) * Math.PI) * 1.7];
  for (const z of [hd, -hd]) {
    const w = new Wall(t, [0, 0, z], [0, 0, Math.sign(z)]);
    for (let k = 0; k < n; k++) {
      const [a, c] = [arc(k), arc(k + 1)];
      m.poly([w.at(a[0], a[1]), w.at(c[0], c[1]), w.at(c[0], h), w.at(a[0], h)], "ashlar", STONE, w.normal);
      m.beam(w.at(a[0] * 1.03, a[1] + 0.1, 0.02), w.at(c[0] * 1.03, c[1] + 0.1, 0.02), 0.24, 0.42, color(0xb8ae9a), "ashlar", w.normal);
    }
  }
  for (let k = 0; k < n; k++) {
    const [a, c] = [arc(k), arc(k + 1)];
    m.poly([[a[0], a[1], hd], [c[0], c[1], hd], [c[0], c[1], -hd], [a[0], a[1], -hd]], "ashlar", STONE, [-(a[0] + c[0]), -6, 0], [0, 0, 1], [0.55, 0.55, 0.55, 0.55]);
  }
  // Åbne portfløje ind mod tårnene.
  for (const s of [-1, 1]) m.box([0.14, 3.1, 2.6], [s * (half - 0.12), 1.6, -hd - 1.1], "boards", OAK);
  // Stuen over porten krager ud.
  const o = 0.35;
  const [hw, hz] = [b.w / 2 + o * 0.4, hd + o];
  for (const z of [-1, 1]) for (let x = -b.w / 2 + 0.3; x < b.w / 2; x += 0.9) m.beam([x, h - 0.7, z * hd], [x, h - 0.05, z * (hz + 0.05)], 0.16, 0.18, skin.beam);
  m.box([hw * 2, 0.16, hz * 2], [0, h - 0.02, 0], "boards", OAK, 0, 0, 0.6);
  ([[new Wall(t, [-hw, 0, hz], [0, 0, 1]), hw * 2], [new Wall(t, [hw, 0, -hz], [0, 0, -1]), hw * 2], [new Wall(t, [hw, 0, hz], [1, 0, 0]), hz * 2], [new Wall(t, [-hw, 0, -hz], [-1, 0, 0]), hz * 2]] as const).forEach(([w, wide], i) => {
    storey(w, wide, h, h + up, kind, skin, { keep: [], windows: 0.7, foot: 0.85, shutters: false, flowers: false });
    if (i > 1) gableWall(w, wide, h + up, b.pitch, 1, kind, skin, true);
  });
  roof(t, { x: 0, z: 0, y: h + up, half: hz, long: hw * 2, ridge: "x", pitch: b.pitch, hip: 0, kind: b.roof });
  for (const x of [-4, 4]) dormer(t, x, hz - 0.5, h + up + 0.4, 1.6, skin, b.roof);
  chimney(t, 5.6, 0, h + up, h + up + hz * b.pitch + 1, true);
}

/** Laden: bræddevægge på en stenfod, store porte med krydsbånd, høluge i gavlen og hejsebom. */
function barn(t: Town, b: Building) {
  const m = t.mason;
  const skin: Skin = { paint: color(b.paint), beam: color(0x4b3c2e), accent: color(0x5e4a36), boards: color(b.trim ?? 0x6d5a45) };
  const { eaves } = body(t, b, skin, { windows: 0.12, front: [[0, b.w]], flowers: false, gableKind: "boards", loft: false });
  const big = (w: Wall, u: number, wide: number, high: number) => {
    const y0 = -0.15;
    for (const s of [-1, 1]) {
      const [a, c] = s < 0 ? [u - wide / 2, u - 0.02] : [u + 0.02, u + wide / 2];
      w.slab(a, c, y0, y0 + high, 0.05, 0.14, "boards", skin.accent);
      for (const v of [0.12, high / 2, high - 0.14]) w.slab(a, c, y0 + v - 0.09, y0 + v + 0.09, 0.14, 0.2, "timber", color(0xb7a98f), 0);
      for (const [v0, v1] of [[0.2, high / 2 - 0.08], [high / 2 + 0.08, high - 0.22]] as const) {
        // Et kryds i hvert felt.
        w.strut(a + 0.1, y0 + v0, c - 0.1, y0 + v1, 0.13, 0.38, color(0xb7a98f));
        w.strut(a + 0.1, y0 + v1, c - 0.1, y0 + v0, 0.13, 0.37, color(0xb7a98f));
      }
      w.slab(s < 0 ? a - 0.18 : c, s < 0 ? a : c + 0.18, y0, y0 + high + 0.18, -0.02, 0.22, "timber", skin.beam);
    }
    w.slab(u - wide / 2 - 0.3, u + wide / 2 + 0.3, y0 + high, y0 + high + 0.24, -0.02, 0.28, "timber", skin.beam, 0);
  };
  const h = floorsHeight(b);
  big(new Wall(t, [0, PLINTH, b.d / 2], [0, 0, 1]), 0, 3.8, Math.min(3.5, h - 0.35));
  big(new Wall(t, [0, PLINTH, -b.d / 2], [0, 0, -1]), 0, 3.4, Math.min(3.2, h - 0.5));
  const w = new Wall(t, [0, 0, b.d / 2], [0, 0, 1]);
  // Hølugen med hø, der stikker ud, og hejsebommen over den.
  w.slab(-0.75, 0.75, eaves + 0.55, eaves + 2, 0.02, 0.05, "timber", color(0x14100c));
  w.slab(-0.7, 0.7, eaves + 0.55, eaves + 1.15, 0, 0.3, "thatch", color(0xb99a55), 0);
  for (const s of [-1, 1]) w.slab(s < 0 ? -1.55 : 0.8, s < 0 ? -0.8 : 1.55, eaves + 0.5, eaves + 2.05, 0.05, 0.12, "boards", skin.accent);
  m.beam([0, eaves + 2.45, b.d / 2 - 0.6], [0, eaves + 2.45, b.d / 2 + 1.2], 0.16, 0.2, skin.beam);
  // Stolper langs siderne.
  for (const s of [-1, 1]) for (let z = -b.d / 2 + 0.1; z <= b.d / 2; z += (b.d - 0.2) / Math.round(b.d / 3)) m.box([0.18, h, 0.2], [s * (b.w / 2 + 0.06), PLINTH + h / 2, z], "timber", skin.beam);
}

export function buildHouse(t: Town, b: Building) {
  const p = buildingPlace(b);
  t.mason.place(p.x, p.y, p.z, p.rotY);
  if (b.kind === "church") church(t, b);
  else if (b.kind === "gate") gatehouse(t, b);
  else if (b.kind === "market") market(t, b);
  else if (b.kind === "barn") barn(t, b);
  else houseOf(t, b);
}

/** Et tal ud fra navnet, så hvert hus altid ser ens ud. */
export const seedOf = (id: string) => [...id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
