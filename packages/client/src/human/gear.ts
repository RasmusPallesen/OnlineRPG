/**
 * Udstyr som opskrifter. Hver plads har flere modeller, og hver model bygges
 * uden på netop denne krop, så den passer til alle højder og bygninger.
 * Lagene lægges indefra og ud (LAYER_ORDER), så intet stikker igennem.
 */
import { smooth, type Shaped } from "./body";
import { Layers, box, grid, join, mirror, trimmed, tube, type Fn, type Mesh, type Weights } from "./mesh";
import type { Slot, Worn } from "./recipe";

export type Stuff = "stof" | "laeder" | "ringe" | "plade" | "pels" | "horn";
export interface Piece {
  stuff: Stuff;
  mesh: Mesh;
  color: string;
  trim: string;
}
interface Ctx {
  s: Shaped;
  l: Layers;
  color: string;
  trim: string;
  /** Oprindelige led (formlerne) og formede led. */
  B: (n: string) => { x: number; y: number; z: number };
  J: (n: string) => { x: number; y: number; z: number };
  id: (n: string) => number;
  swap: (j: number) => number;
  skull: Skull;
}
export interface Style {
  label: string;
  color: string;
  trim: string;
  build: (c: Ctx) => Array<{ stuff: Stuff; mesh: Mesh; color?: string; trim?: string }>;
}
export const LAYER_ORDER: Slot[] = ["legs", "feet", "hands", "chest", "arms", "waist", "shoulders", "back", "head"];
export type GearSlot = Exclude<Slot, "mainHand" | "offHand">;

const min = Math.min, abs = Math.abs, hypot = Math.hypot;

/** Hovedets mål i den formede krop. */
export interface Skull { c: [number, number, number]; a: number; b: number; front: number; back: number; nose: number; noseY: number; chin: number; eye: number }
function measureSkull(s: Shaped): Skull {
  const m = s.base.mark;
  let a = 0, top = 0, front = 0, back = 1, nose = 0, chin = 9;
  const eye = s.head(m.eye.clone(), true), noseY = s.head(m.noseTip.clone(), true).y;
  for (let i = 0; i < s.o.length; i += 3) {
    const oy = s.o[i + 1]!, ox = s.o[i]!, oz = s.o[i + 2]!;
    if (oy < m.chin.y - 0.012 || abs(ox) > 0.13) continue;
    a = Math.max(a, abs(s.p[i]!));
    top = Math.max(top, s.p[i + 1]!);
    if (oy > m.eye.y + 0.015) { front = Math.max(front, s.p[i + 2]!); back = Math.min(back, s.p[i + 2]!); }
    if (oz > 0) { nose = Math.max(nose, s.p[i + 2]!); chin = min(chin, s.p[i + 1]!); }
  }
  const cz = (front + back) / 2, cy = eye.y + 0.012;
  return { c: [0, cy, cz], a, b: top - cy, front: front - cz, back: cz - back, nose: nose - cz, noseY, chin, eye: eye.y };
}

/** Hjelmskal: kuppel over midten og lige sider ned til `drop`. o = plads i forhold til hovedets midte. */
function helm(c: Ctx, o: { gap: number; drop: number; point?: number; keel?: number; front?: number; flare?: number; w?: (y: number) => Weights; top?: number }): Mesh {
  const k = c.skull, head: Weights = [[c.id("Head"), 1]];
  return grid(52, 34, (u, v) => {
    const ang = u * Math.PI * 2, sin = Math.sin(ang), cos = Math.cos(ang);
    const t = v / 0.6, dome = min(1, t), r = Math.sin((dome * Math.PI) / 2) ** (o.point ? 1 + o.point * 0.5 : 0.92);
    const below = Math.max(0, (v - 0.6) / 0.4);
    const y = Math.cos((dome * Math.PI) / 2) * (k.b + o.gap + (o.point ?? 0) * 0.05 + (o.top ?? 0)) - below * o.drop;
    const f = cos > 0 ? (o.front ?? k.front) + o.gap : k.back + o.gap;
    const wide = 1 + (o.flare ?? 0) * below * below;
    const x = sin * r * (k.a * 0.985 + o.gap) * wide;
    let z = cos * r * f * wide;
    if (o.keel && cos > 0) z += o.keel * Math.max(0, 1 - abs(sin) * 2.2) * smooth(0.25, 0.7, v);
    return { o: [x, y, z], p: [k.c[0] + x, k.c[1] + y, k.c[2] + z], w: o.w ? o.w(k.c[1] + y) : head };
  }, true);
}
const rivets = (pts: Array<[number, number, number]>, w: Weights, r = 0.0035) => join(...pts.map((p) => box(p, [r, r, r], w, 1, 2)));

/** Skulderplade: kuppel over skulderen og lameller ned ad armen. Bygges i venstre side og spejles. */
function pauldron(c: Ctx, o: { size: number; lames: number; edge: number; spike?: number; thick: number }): Mesh {
  const j = c.J("upperarm_l"), s = c.s;
  let top = 0, front = 0, back = 1;
  for (let i = 0; i < c.l.h.length; i++) {
    const x = s.p[i * 3]!, y = s.p[i * 3 + 1]!;
    if (abs(x - j.x - 0.02) > 0.045 || y < j.y - 0.14) continue;
    const h = c.l.h[i]!;
    top = Math.max(top, y + h);
    front = Math.max(front, s.p[i * 3 + 2]! + h);
    back = min(back, s.p[i * 3 + 2]! - h);
  }
  const cz = (front + back) / 2, rz = (front - back) / 2 + 0.012, ry = (top - j.y + 0.012) * 1.04, bone = c.id("pauldron_l"), arm = c.id("upperarm_l");
  const parts: Mesh[] = [];
  for (let k = o.lames; k >= 0; k--) {
    const shift = k * 0.036 * o.size, sh = 1 - k * 0.045, w: Weights = k === 0 ? [[bone, 1]] : [[bone, 1 - k / (o.lames + 1)], [arm, k / (o.lames + 1)]];
    const cx = j.x + 0.012 + shift, len = (0.088 * o.size + 0.006) * Math.sqrt(j.x / 0.2) * (k ? 0.8 : 1);
    const m = grid(30, 14, (u, v) => {
      // u: foran til bagved over armen, v: fra halsen og ud.
      const a = (u - 0.5) * Math.PI * 1.12, b = (v - 0.42) * Math.PI * 0.86;
      const r = Math.cos(b) ** 0.75;
      const x = cx + Math.sin(b) * len * 1.05, y = j.y - 0.012 + Math.cos(a) * ry * sh * (0.42 + 0.58 * r), z = cz + Math.sin(a) * rz * sh * (0.5 + 0.5 * r);
      return { o: [u, v, 0], p: [x, y, z], w };
    });
    const flip = { v: m.v.map((q) => ({ ...q, n: [-q.n[0], -q.n[1], -q.n[2]] as [number, number, number] })), t: m.t.flatMap((_, i, t) => (i % 3 ? [] : [t[i]!, t[i + 2]!, t[i + 1]!])) };
    // Kanten måles i gitterets egne koordinater.
    parts.push(trimmed(flip, [(u) => u * 0.3 + 1e-5, (u) => (1 - u) * 0.3 + 1e-5, (_u, v) => v * 0.2 + 1e-5, (_u, v) => (1 - v) * 0.2 + 1e-5], o.edge, 0.0018, o.thick));
  }
  if (o.spike) for (const d of [-0.45, 0.35]) {
    const x = j.x + 0.02, y0 = j.y - 0.012 + Math.cos(d) * ry, z = cz + Math.sin(d) * rz;
    parts.push(tube([0, 0.25, 0.5, 0.75, 1].map((k): [number, number, number] => [x + k * 0.03 + k * k * 0.02, y0 - 0.006 + k * o.spike!, z + Math.sin(d) * k * 0.05]), (k) => 0.014 * (1 - k) + 0.0008, () => [[bone, 1]], 10, 1));
  }
  const left = join(...parts);
  return join(left, mirror(left, c.swap));
}

/** Støvle: et rør langs skinneben og fod, bygget af fodens omrids, så tæerne ikke ses. */
function boots(c: Ctx, o: { top: number; thick: number; sole: number; cuff?: number; toe?: number; edge?: number }): { shoe: Mesh; sole: Mesh } {
  const { s, l } = c, ankle = c.J("foot_l"), ball = c.J("ball_l"), knee = c.J("calf_l"), sides = 30;
  const pts: Array<[number, number, number, number]> = [];
  for (let i = 0; i < l.h.length; i++) {
    const x = s.p[i * 3]!, y = s.p[i * 3 + 1]!;
    if (x <= 0 || y > knee.y + 0.02 || abs(s.o[i * 3]!) > 0.3) continue;
    pts.push([x + s.n[i * 3]! * l.h[i]!, y + s.n[i * 3 + 1]! * l.h[i]!, s.p[i * 3 + 2]! + s.n[i * 3 + 2]! * l.h[i]!, y]);
  }
  const toe = Math.max(...pts.map((p) => p[2]));
  type Ring = { c: [number, number, number]; r: number[]; tilt: number; w: Weights };
  const rings: Ring[] = [];
  const calf = c.id("calf_l"), foot = c.id("foot_l"), ballId = c.id("ball_l");
  const yTop = ankle.y + (knee.y - ankle.y) * o.top;
  const bend = ankle.y + 0.035;
  const ring = (cx: number, cy: number, cz: number, tilt: number, near: (p: (typeof pts)[number]) => boolean, w: Weights) => {
    const flat = pts.filter(near).map((p): [number, number] => {
      const dz = p[2] - cz, dy = p[1] - cy;
      return [p[0], dz * Math.cos(tilt) + dy * Math.sin(tilt)];
    });
    rings.push({ c: [cx, cy, cz], tilt, r: l.hull(flat, sides, cx, 0), w });
  };
  // Skaftet: vandrette snit.
  for (let k = 0; k <= 9; k++) {
    const y = yTop + (bend - yTop) * (k / 9);
    ring(ankle.x, y, ankle.z + 0.012, 0, (p) => abs(p[1] - y) < 0.022 && p[2] < ankle.z + 0.1, [[calf, 1 - smooth(bend + 0.06, bend, y) * 0.5], [foot, smooth(bend + 0.06, bend, y) * 0.5]]);
  }
  // Foden: snittet vipper om vristen til lodret og går frem til tåspidsen.
  for (let k = 1; k <= 11; k++) {
    const t = min(1, k / 4), tilt = (Math.PI / 2) * t, f = Math.max(0, (k - 3) / 8);
    const cz = ankle.z + 0.012 + (toe - ankle.z - 0.02) * f, cy = bend - 0.03 * t - (bend - 0.03 - 0.03) * smooth(0, 0.7, f);
    const nz = Math.sin(tilt), ny = -Math.cos(tilt);
    const wb = smooth(ball.z - 0.03, ball.z + 0.025, cz);
    ring(ankle.x + (ball.x - ankle.x) * f, cy, cz, tilt, (p) => abs((p[2] - cz) * nz + (p[1] - cy) * ny) < 0.024 && p[3] < bend + 0.03 - 0.02 * f && p[2] > ankle.z - 0.09, [[calf, (1 - t) * 0.5], [foot, (0.5 + t * 0.5) * (1 - wb)], [ballId, wb]]);
  }
  // Glat ringene lidt på langs.
  for (let pass = 0; pass < 2; pass++) for (let k = 1; k < rings.length - 1; k++) rings[k]!.r = rings[k]!.r.map((r, a) => Math.max(r, (rings[k - 1]!.r[a]! + rings[k + 1]!.r[a]!) / 2));
  const N = rings.length;
  const shoe = grid(sides, N + 3, (u, v) => {
    const i = Math.round(v * (N + 3)), a = u * Math.PI * 2, q = rings[min(i, N - 1)]!, close = i >= N ? Math.cos(((i - N + 1) / 4) * (Math.PI / 2)) : 1;
    const kk = Math.round(u * sides) % sides;
    const cuff = o.cuff && i <= 2 ? o.cuff * (1 - i / 3) : 0;
    const r = (q.r[kk]! + o.thick + cuff) * close, x = Math.sin(a) * r, d = Math.cos(a) * r;
    const push = i >= N ? Math.sin(((i - N + 1) / 4) * (Math.PI / 2)) * (0.012 + (o.toe ?? 0)) : 0;
    const p: [number, number, number] = [q.c[0] + x, q.c[1] + d * Math.sin(q.tilt), q.c[2] + d * Math.cos(q.tilt) + push];
    p[1] = Math.max(p[1], 0.004);
    return { o: [u, i / (N + 3), 0], p, w: q.w.filter((x) => x[1] > 0), trim: o.edge && i <= 1 ? 1 : 0 };
  }, true);
  // Sålen: skoens omrids set oppefra.
  const low = shoe.v.filter((v) => v.p[1] < 0.05).map((v): [number, number] => [v.p[0], v.p[2]]);
  const mid = (Math.max(...low.map((p) => p[1])) + min(...low.map((p) => p[1]))) / 2;
  const mx = (Math.max(...low.map((p) => p[0])) + min(...low.map((p) => p[0]))) / 2;
  const R = l.hull(low, 36, mx, mid);
  const sole = grid(36, 5, (u, v) => {
    const i = Math.round(v * 5), a = u * Math.PI * 2, r = i === 0 || i === 5 ? 0.001 : R[Math.round(u * 36) % 36]! + 0.003;
    const z = mid + Math.cos(a) * r, x = mx + Math.sin(a) * r, wb = smooth(ball.z - 0.03, ball.z + 0.025, z);
    const y = [o.sole, o.sole, o.sole - 0.003, 0, -0.002, -0.002][i]! - 0.004;
    return { o: [x, y, z], p: [x, y, z], w: [[foot, 1 - wb], [ballId, wb]] };
  }, true);
  const both = (m: Mesh) => join(m, mirror(m, c.swap));
  // Foden under skoen skjules.
  for (let i = 0; i < l.h.length; i++) {
    if (abs(s.o[i * 3]!) > 0.3) continue;
    const d = yTop - s.p[i * 3 + 1]!;
    if (d > -0.004) { l.covered[i] = Math.max(l.covered[i]!, d + 0.004); if (d > 0) l.h[i]! += o.thick + 0.001; }
  }
  return { shoe: both(shoe), sole: both(sole) };
}

/** Kuppel over knæ eller albue. */
function cop(c: Ctx, joint: string, r: [number, number, number], off: [number, number, number], bones: Weights): Mesh {
  const j = c.J(joint);
  const m = grid(26, 9, (u, v) => {
    const a = u * Math.PI * 2, b = v * 1.35;
    // Kuplen vender langs +Z.
    const p: [number, number, number] = [j.x + off[0] + Math.sin(b) * Math.cos(a) * r[0], j.y + off[1] + Math.sin(b) * Math.sin(a) * r[1], j.z + off[2] + Math.cos(b) * r[2]];
    return { o: [0, 1 - v, 0], p, w: bones };
  }, true);
  return trimmed(m, (_x, v) => v * 0.08 + 1e-5, 0.007, 0.0015, 0.003);
}
const both = (c: Ctx, m: Mesh) => join(m, mirror(m, c.swap));

/** Største udstrækning fremad (eller til en anden side) af krop og tøj omkring et punkt. */
function reach(c: Ctx, near: (x: number, y: number, z: number) => boolean, dir: [number, number, number]): number {
  let m = -9;
  for (let i = 0; i < c.l.h.length; i++) {
    const h = c.l.h[i]!, x = c.s.p[i * 3]!, y = c.s.p[i * 3 + 1]!, z = c.s.p[i * 3 + 2]!;
    if (!near(x, y, z)) continue;
    m = Math.max(m, (x + c.s.n[i * 3]! * h) * dir[0] + (y + c.s.n[i * 3 + 1]! * h) * dir[1] + (z + c.s.n[i * 3 + 2]! * h) * dir[2]);
  }
  return m;
}

// ---------------------------------------------------------------- formler for kroppens områder (oprindelige mål)
const neckHole = (c: Ctx, r: number, dip = 0): Fn => { const n = c.B("neck_01"); return (x, y, z) => hypot(x, (y - n.y - 0.012 + (z > 0 ? 0 : 0)) * (z > n.z + 0.03 ? 1 / (1 + dip) : 1), z - n.z - 0.005) - r; };
/** Hovedet er aldrig en del af overkroppens tøj. */
const belowHead = (c: Ctx, x: number, y: number) => (abs(x) < 0.14 ? c.B("neck_01").y + 0.035 - y : 1);
const torso = (c: Ctx, sleeve: number, bottom: number, r = 0.088, dip = 0): Fn[] => {
  const hole = neckHole(c, r, dip), x1 = c.B("upperarm_l").x, x2 = c.B("lowerarm_l").x, x3 = c.B("hand_l").x, y0 = c.B("pelvis").y + bottom, chest = c.B("spine_03").y - 0.02;
  const X = sleeve <= 1 ? x1 + (x2 - x1) * sleeve : x2 + (x3 - x2) * (sleeve - 1);
  return [(x) => X - abs(x), (x, y) => (abs(x) > x1 + 0.03 && y > chest ? 1 : y - y0), hole, (x, y) => belowHead(c, x, y)];
};
const legsFn = (c: Ctx, top: number, bottom: number): Fn[] => { const y0 = c.B("pelvis").y + top, a = c.B("foot_l").y, k = c.B("calf_l").y, y1 = a + (k - a) * bottom; return [lower, (_x, y) => y0 - y, (_x, y) => y - y1]; };
/** Kun hofter og ben, ikke armene. */
const lower: Fn = (x) => (abs(x) > 0.32 ? -1 : 1);
const band = (y: number, half: number): Fn[] => [lower, (_x, yy) => yy - y + half, (_x, yy) => y + half - yy];
const armBand = (c: Ctx, from: number, to: number): Fn[] => {
  const a = c.B("upperarm_l").x, e = c.B("lowerarm_l").x, w = c.B("hand_l").x, at = (t: number) => (t <= 1 ? a + (e - a) * t : e + (w - e) * (t - 1));
  return [(x) => abs(x) - at(from), (x) => at(to) - abs(x)];
};
const handsFn = (c: Ctx, from: number): Fn => { const e = c.B("lowerarm_l").x, w = c.B("hand_l").x; return (x) => abs(x) - (e + (w - e) * (from - 1)); };

/** Kanter ved linjer på tværs, fx remme. */
function strap(c: Ctx, from: number, to: number, thick: number, stiff = 0.8): Mesh { return c.l.shell(armBand(c, from, to), { thick, stiff, hide: false }); }

function belt(c: Ctx, half: number, thick: number, y = 0.075): Mesh {
  const p = c.B("pelvis").y + y;
  return c.l.shell(band(p, half), { thick, stiff: 1, hide: false });
}
/** Plads forrest (eller i siden) på bæltet i den formede krop. */
function atBelt(c: Ctx, ang: number, y = 0.075): [number, number, number] {
  const cy = c.J("pelvis").y + y, d: [number, number, number] = [Math.sin(ang), 0, Math.cos(ang)];
  const r = reach(c, (x, yy, z) => abs(yy - cy) < 0.03 && abs(x) < 0.3 && hypot(x - d[0] * hypot(x, z), z - d[2] * hypot(x, z)) < 0.07, d);
  return [d[0] * r, cy, d[2] * r];
}

export const GEAR: Record<GearSlot, Record<string, Style>> = {
  legs: {
    stofbukser: { label: "Stofbukser", color: "#5b5140", trim: "#3f3628", build: (c) => [{ stuff: "stof", mesh: c.l.shell(legsFn(c, 0.09, 0.12), { thick: 0.006, stiff: 1, puff: (_x, y) => 0.012 * smooth(c.B("pelvis").y - 0.05, c.B("calf_l").y + 0.1, y) * smooth(0.1, 0.25, y), edge: 0.012 }) }] },
    laederbukser: { label: "Læderbukser", color: "#5a3d27", trim: "#2f2016", build: (c) => {
      const knee = c.B("calf_l").y;
      const m = c.l.shell(legsFn(c, 0.09, 0.1), { thick: 0.005, stiff: 0.7, edge: 0.012 });
      const pad = c.l.shell([...band(knee + 0.01, 0.075), (_x, _y, z) => z - c.B("calf_l").z - 0.005], { thick: 0.005, stiff: 0.9, edge: 0.008, hide: false });
      return [{ stuff: "laeder", mesh: join(m, pad) }];
    } },
    ringbukser: { label: "Ringbukser", color: "#8d9299", trim: "#6b4a2a", build: (c) => [{ stuff: "ringe", mesh: c.l.shell(legsFn(c, 0.09, 0.2), { thick: 0.007, stiff: 0.9, edge: 0.014 }) }] },
    pladeben: { label: "Pladebukser", color: "#a7adb5", trim: "#b98e45", build: (c) => {
      const k = c.B("calf_l"), t = c.B("thigh_l");
      const under = c.l.shell(legsFn(c, 0.09, 0.15), { thick: 0.004, stiff: 0.9 });
      const plate = c.l.shell([lower, (_x, y) => t.y - 0.1 - y, (_x, y) => y - k.y - 0.045, (x, _y, z) => abs(x) - 0.052 + Math.max(0, z - k.z) * 0.8], { thick: 0.008, stiff: 1, edge: 0.009, lift: 0.002, hide: false });
      const shin = c.l.shell([lower, (_x, y) => k.y - 0.045 - y, (_x, y) => y - 0.14, (_x, _y, z) => z - k.z + 0.02], { thick: 0.008, stiff: 1, edge: 0.009, lift: 0.002, hide: false });
      const j = c.J("calf_l"), f = reach(c, (x, y) => x > 0.02 && x < 0.25 && abs(y - j.y) < 0.03, [0, 0, 1]);
      const dome = cop(c, "calf_l", [0.062, 0.072, 0.034], [0, 0.005, f - j.z - 0.017], [[c.id("thigh_l"), 0.5], [c.id("calf_l"), 0.5]]);
      return [{ stuff: "ringe", mesh: under, color: "#6d7177" }, { stuff: "plade", mesh: join(plate, shin, both(c, dome)) }];
    } },
  },
  feet: {
    sko: { label: "Lave sko", color: "#5f422a", trim: "#2e1f14", build: (c) => { const b = boots(c, { top: 0.18, thick: 0.005, sole: 0.012, edge: 1 }); return [{ stuff: "laeder", mesh: b.shoe }, { stuff: "laeder", mesh: b.sole, color: "#241a12" }]; } },
    stofsko: { label: "Stofsko", color: "#7d6f58", trim: "#a8946c", build: (c) => {
      const b = boots(c, { top: 0.5, thick: 0.006, sole: 0.007 }), a = c.B("foot_l").y, k = c.B("calf_l").y;
      // Stofbind om skaftet, lidt på skrå så de ligner viklinger.
      const wraps = [0.14, 0.23, 0.32, 0.41, 0.5].map((t, i) => { const y = a + (k - a) * t, s = i % 2 ? 0.12 : -0.12; return c.l.shell([lower, (_x, yy, z) => yy - y + 0.014 + z * s, (_x, yy, z) => y + 0.014 - z * s - yy], { thick: 0.004, stiff: 1, hide: false }); });
      for (const w of wraps) for (const v of w.v) v.trim = 1;
      return [{ stuff: "stof", mesh: join(b.shoe, ...wraps) }, { stuff: "laeder", mesh: b.sole, color: "#3a2c1f" }];
    } },
    laederstoevler: { label: "Læderstøvler", color: "#4a3222", trim: "#7a5a37", build: (c) => { const b = boots(c, { top: 0.72, thick: 0.007, sole: 0.016, cuff: 0.012, edge: 1 }); return [{ stuff: "laeder", mesh: b.shoe }, { stuff: "laeder", mesh: b.sole, color: "#1d150f" }]; } },
    pelsstoevler: { label: "Pelsstøvler", color: "#6b4d33", trim: "#c9b594", build: (c) => {
      const b = boots(c, { top: 0.6, thick: 0.009, sole: 0.016 }), a = c.B("foot_l").y, k = c.B("calf_l").y, y = a + (k - a) * 0.6;
      const fur = c.l.shell(band(y, 0.045), { thick: 0.012, stiff: 1, puff: (x, yy, z) => 0.006 * (1 + Math.sin(yy * 300 + x * 190 + z * 230)), hide: false });
      return [{ stuff: "laeder", mesh: b.shoe }, { stuff: "laeder", mesh: b.sole, color: "#1d150f" }, { stuff: "pels", mesh: fur, color: c.trim }];
    } },
    pladestoevler: { label: "Pladestøvler", color: "#a7adb5", trim: "#b98e45", build: (c) => { const b = boots(c, { top: 0.7, thick: 0.01, sole: 0.014, cuff: 0.006, toe: 0.012, edge: 1 }); return [{ stuff: "plade", mesh: b.shoe }, { stuff: "laeder", mesh: b.sole, color: "#1d150f" }]; } },
  },
  hands: {
    stofhandsker: { label: "Stofhandsker", color: "#8a7b60", trim: "#5d513d", build: (c) => [{ stuff: "stof", mesh: c.l.shell(handsFn(c, 1.72), { thick: 0.003, stiff: 0, edge: 0.012, puff: (x) => 0.004 * smooth(c.B("hand_l").x - 0.01, c.B("hand_l").x - 0.05, abs(x)) }) }] },
    laederhandsker: { label: "Læderhandsker", color: "#5a3d27", trim: "#2f2016", build: (c) => [{ stuff: "laeder", mesh: c.l.shell(handsFn(c, 1.82), { thick: 0.0028, stiff: 0, edge: 0.01 }) }] },
    fingerloese: { label: "Fingerløse", color: "#6d5a43", trim: "#453627", build: (c) => { const h = handsFn(c, 1.85), k = c.B("index_01_l").x + 0.012; return [{ stuff: "stof", mesh: c.l.shell([h, (x) => k - abs(x)], { thick: 0.0026, stiff: 0, edge: 0.006, hide: false }) }]; } },
    pladehandsker: { label: "Pladehandsker", color: "#a7adb5", trim: "#b98e45", build: (c) => {
      const glove = c.l.shell(handsFn(c, 1.8), { thick: 0.0028, stiff: 0 }), k = c.B("index_01_l").x, w = c.B("hand_l");
      const back = c.l.shell([(x) => abs(x) - w.x - 0.012, (x) => k + 0.004 - abs(x), (_x, y) => y - w.y + 0.004], { thick: 0.005, stiff: 0.2, edge: 0.005, hide: false });
      const cuff = c.l.shell(armBand(c, 1.55, 1.97), { thick: 0.007, stiff: 1, edge: 0.008, lift: 0.002, puff: (x) => 0.016 * smooth(w.x - 0.02, w.x - 0.12, abs(x)), hide: false });
      return [{ stuff: "laeder", mesh: glove, color: "#2c221a" }, { stuff: "plade", mesh: join(back, cuff) }];
    } },
  },
  chest: {
    skjorte: { label: "Linnedskjorte", color: "#b9a985", trim: "#7c6a48", build: (c) => {
      const w = c.J("pelvis").y;
      const m = c.l.shell(torso(c, 1.86, 0.01, 0.086, 0.7), { thick: 0.008, stiff: 1, edge: 0.011, puff: (x) => 0.013 * smooth(c.B("upperarm_l").x + 0.05, c.B("lowerarm_l").x + 0.06, abs(x)) * smooth(c.B("hand_l").x - 0.03, c.B("hand_l").x - 0.09, abs(x)) });
      return [{ stuff: "stof", mesh: join(m, c.l.skirt(w + 0.05, w - 0.16, { thick: 0.003, flare: 0.018, folds: 0.004, edge: 0.011 })) }];
    } },
    laedervest: { label: "Læderbrynje", color: "#6b4529", trim: "#33231a", build: (c) => {
      const w = c.J("pelvis").y, shirt = c.l.shell(torso(c, 0.62, 0, 0.08), { thick: 0.005, stiff: 1, edge: 0.01 });
      const vest = c.l.shell(torso(c, -0.05, 0.01, 0.095, 0.35), { thick: 0.007, stiff: 1, edge: 0.013, lift: 0.002, hide: false });
      const sp = c.B("spine_02").y;
      const bands = [0.0, 0.055].map((d) => c.l.shell([(x) => (abs(x) > c.B("upperarm_l").x + 0.005 ? -1 : 1), (_x, y) => y - sp - d + 0.043, (_x, y) => sp + d - 0.017 - y], { thick: 0.0035, stiff: 1, hide: false }));
      for (const b of bands) for (const v of b.v) v.trim = 1;
      const flaps = c.l.skirt(w + 0.04, w - 0.2, { thick: 0.004, flare: 0.03, edge: 0.01, mask: (x, _y, z) => { const a = (Math.atan2(x, z) / Math.PI + 1) * 5, f = a - Math.floor(a); return (min(f, 1 - f) - 0.035) * 0.12 + (_y > w - 0.03 ? 0.02 : 0); } });
      return [{ stuff: "stof", mesh: shirt, color: "#93825f", trim: "#6d5d40" }, { stuff: "laeder", mesh: join(vest, ...bands, flaps) }];
    } },
    ringbrynje: { label: "Ringbrynje", color: "#9aa0a8", trim: "#6b4a2a", build: (c) => {
      const w = c.J("pelvis").y;
      const m = c.l.shell(torso(c, 0.9, 0.01, 0.084), { thick: 0.01, stiff: 1, edge: 0.013, lift: 0.0015 });
      return [{ stuff: "ringe", mesh: join(m, c.l.skirt(w + 0.05, w - 0.3, { thick: 0.003, flare: 0.03, folds: 0.004, edge: 0.013 })) }];
    } },
    pladebrynje: { label: "Pladebrynje", color: "#aab0b8", trim: "#b98e45", build: (c) => {
      const w = c.J("pelvis").y, n = c.B("neck_01"), wa = c.B("spine_01").y;
      const mail = c.l.shell(torso(c, 0.8, 0.01, 0.078), { thick: 0.006, stiff: 1, edge: 0.01 });
      const skirt = c.l.skirt(w + 0.05, w - 0.2, { thick: 0.002, flare: 0.02, edge: 0.01 });
      const f = torso(c, -0.12, 0.13, 0.094, 0.15);
      // Kølen midt på brystet og en let hvælving.
      const plate = c.l.shell(f, { thick: 0.01, stiff: 1, edge: 0.011, lift: 0.0025, hide: false, puff: (x, y, z) => (z > 0 ? 0.012 * Math.max(0, 1 - abs(x) / 0.06) + 0.012 * smooth(wa, n.y - 0.14, y) * smooth(n.y - 0.02, n.y - 0.12, y) : 0.003) });
      const lames = [0, 1, 2].map((k) => c.l.skirt(w + 0.115 - k * 0.047, w + 0.055 - k * 0.047, { thick: 0.006 + (2 - k) * 0.0025, flare: 0.009, edge: 0.007, lift: 0.0015, rows: 5 }));
      const tasset = c.l.skirt(w - 0.03, w - 0.22, { thick: 0.012, flare: 0.022, edge: 0.009, lift: 0.002, mask: [(x, _y, z) => (z < 0 ? -1 : 1) * (abs(x) - 0.03), (x, y) => 0.075 - Math.max(0, w - 0.13 - y) * 0.55 - abs(abs(x) - 0.115)] });
      return [{ stuff: "ringe", mesh: join(mail, skirt), color: "#6d7177", trim: "#50402e" }, { stuff: "plade", mesh: join(plate, ...lames, tasset) }];
    } },
    kaabe: { label: "Kåbe", color: "#3b4a78", trim: "#c2a25a", build: (c) => {
      const w = c.J("pelvis").y, wr = c.B("hand_l").x, el = c.B("lowerarm_l").x;
      const m = c.l.shell(torso(c, 1.93, 0.01, 0.08, 0.5), { thick: 0.009, stiff: 1, edge: 0.018, lift: 0.001, puff: (x) => 0.01 * smooth(c.B("upperarm_l").x, el, abs(x)) + 0.03 * smooth(el, wr, abs(x)) });
      return [{ stuff: "stof", mesh: join(m, c.l.skirt(w + 0.06, c.J("foot_l").y + 0.035, { thick: 0.004, flare: 0.09, folds: 0.011, edge: 0.022, calves: 0.45 })) }];
    } },
  },
  arms: {
    laederbracers: { label: "Læderarmskinner", color: "#5a3d27", trim: "#2c1d13", build: (c) => { const m = c.l.shell(armBand(c, 1.2, 1.88), { thick: 0.005, stiff: 0.9, edge: 0.007 }); const s = [1.36, 1.54, 1.72].map((a) => strap(c, a - 0.025, a + 0.025, 0.003)); for (const x of s) for (const v of x.v) v.trim = 1; return [{ stuff: "laeder", mesh: join(m, ...s) }]; } },
    pladebracers: { label: "Pladearmskinner", color: "#a7adb5", trim: "#b98e45", build: (c) => [{ stuff: "plade", mesh: c.l.shell(armBand(c, 1.18, 1.9), { thick: 0.007, stiff: 1, edge: 0.008, lift: 0.002, puff: (x) => 0.006 * smooth(c.B("lowerarm_l").x + 0.09, c.B("lowerarm_l").x + 0.03, abs(x)) }) }] },
    pladearme: { label: "Hele pladearme", color: "#a7adb5", trim: "#b98e45", build: (c) => {
      const sleeve = c.l.shell(armBand(c, 0.35, 1.8), { thick: 0.004, stiff: 1 });
      const up = c.l.shell(armBand(c, 0.42, 0.84), { thick: 0.007, stiff: 1, edge: 0.007, lift: 0.002, hide: false }), low = c.l.shell(armBand(c, 1.2, 1.9), { thick: 0.007, stiff: 1, edge: 0.007, lift: 0.002, hide: false });
      const j = c.J("lowerarm_l"), back = -reach(c, (x, y) => abs(x - j.x) < 0.03 && y > 1.2 * 0.8, [0, 0, -1]);
      const el = cop(c, "lowerarm_l", [0.055, 0.058, 0.04], [0, 0, 0], [[c.id("upperarm_l"), 0.5], [c.id("lowerarm_l"), 0.5]]);
      // Albuen vender bagud.
      const turned: Mesh = { t: el.t, v: el.v.map((v) => ({ ...v, p: [2 * j.x - v.p[0], v.p[1], back + 0.022 - (v.p[2] - j.z)], n: [-v.n[0], v.n[1], -v.n[2]] })) };
      return [{ stuff: "ringe", mesh: sleeve, color: "#6d7177" }, { stuff: "plade", mesh: join(up, low, both(c, turned)) }];
    } },
    stofbind: { label: "Stofbind", color: "#9b8c6c", trim: "#75684d", build: (c) => { const m = Array.from({ length: 7 }, (_, i) => c.l.shell(armBand(c, 1.24 + i * 0.09, 1.345 + i * 0.09), { thick: 0.0024, stiff: 0.7, hide: false })); return [{ stuff: "stof", mesh: join(...m) }]; } },
  },
  waist: {
    laederbaelte: { label: "Læderbælte", color: "#3f2919", trim: "#b98e45", build: (c) => { const m = belt(c, 0.021, 0.006), p = atBelt(c, 0), w: Weights = [[c.id("pelvis"), 0.6], [c.id("spine_01"), 0.4]]; return [{ stuff: "laeder", mesh: m }, { stuff: "plade", mesh: join(box([0, p[1], p[2] + 0.004], [0.028, 0.026, 0.005], w, 1, 6)) }, { stuff: "laeder", mesh: box([0, p[1], p[2] + 0.007], [0.017, 0.015, 0.005], w, 0, 6) }]; } },
    taskebaelte: { label: "Bælte med tasker", color: "#4c3320", trim: "#a08a58", build: (c) => {
      const m = belt(c, 0.019, 0.006), w: Weights = [[c.id("pelvis"), 0.8], [c.id("spine_01"), 0.2]];
      const bag = (a: number, s: number) => { const p = atBelt(c, a), o = [Math.sin(a) * 0.022, Math.cos(a) * 0.022] as const; return join(box([p[0] + o[0], p[1] - 0.045 * s, p[2] + o[1]], [0.04 * s, 0.05 * s, 0.034 * s], w, 0, 5), box([p[0] + o[0] * 1.15, p[1] - 0.022 * s, p[2] + o[1] * 1.15], [0.043 * s, 0.026 * s, 0.036 * s], w, 0, 5), box([p[0] + o[0] * 2.7, p[1] - 0.047 * s, p[2] + o[1] * 2.7], [0.007, 0.007, 0.007], w, 1, 2)); };
      const p = atBelt(c, 0);
      return [{ stuff: "laeder", mesh: join(m, bag(1.25, 1), bag(-1.2, 0.85), bag(-1.95, 0.7)) }, { stuff: "plade", mesh: box([0, p[1], p[2] + 0.004], [0.022, 0.023, 0.005], w, 1, 3) }];
    } },
    kampbaelte: { label: "Kampbælte", color: "#54371f", trim: "#a7adb5", build: (c) => {
      const m = belt(c, 0.042, 0.008), p = atBelt(c, 0), w: Weights = [[c.id("pelvis"), 0.6], [c.id("spine_01"), 0.4]];
      const studs = join(...[-2.2, -1.7, -1.25, -0.85, -0.5, 0.5, 0.85, 1.25, 1.7, 2.2].map((a) => { const q = atBelt(c, a); return box([q[0], q[1], q[2]], [0.01, 0.01, 0.01], w, 1, 2); }));
      return [{ stuff: "laeder", mesh: m }, { stuff: "plade", mesh: join(box([0, p[1], p[2] + 0.004], [0.048, 0.044, 0.011], w, 1, 2.4), box([0, p[1], p[2] + 0.012], [0.026, 0.024, 0.01], w, 1, 2), studs) }];
    } },
    skaerf: { label: "Skærf", color: "#7d2f2a", trim: "#c2a25a", build: (c) => { const m = belt(c, 0.04, 0.007), w = c.J("pelvis").y; return [{ stuff: "stof", mesh: join(m, c.l.skirt(w + 0.05, w - 0.3, { thick: 0.012, flare: 0.012, folds: 0.004, edge: 0.012, mask: (x, _y, z) => (z < 0 ? -1 : 0.034 - abs(x - 0.085)) })) }]; } },
  },
  shoulders: {
    skulderslag: { label: "Skulderslag", color: "#4d5540", trim: "#2f3428", build: (c) => {
      const n = c.B("neck_01"), x1 = c.B("upperarm_l").x;
      // Folder nederst; kanten falder let ned over overarmen.
      return [{ stuff: "stof", mesh: c.l.shell([(x) => x1 + 0.115 - abs(x), (x, y, z) => (abs(x) > x1 + 0.02 ? 1 : y - n.y + 0.17 - (z > 0 ? 0.015 : 0)), neckHole(c, 0.092, 0.2), (x, y) => belowHead(c, x, y)], { thick: 0.009, stiff: 1, edge: 0.013, lift: 0.001, hide: false, puff: (x, y, z) => { const out = smooth(0.1, 0.24, hypot(x, y - n.y, z - n.z)); return out * (0.012 + 0.0045 * Math.sin(Math.atan2(x, z) * 16)); } }) }];
    } },
    laederskuldre: { label: "Læderskuldre", color: "#5f3f27", trim: "#2c1d13", build: (c) => [{ stuff: "laeder", mesh: pauldron(c, { size: 1, lames: 1, edge: 0.01, thick: 0.004 }) }] },
    pladeskuldre: { label: "Pladeskuldre", color: "#a7adb5", trim: "#b98e45", build: (c) => [{ stuff: "plade", mesh: pauldron(c, { size: 1.08, lames: 3, edge: 0.009, thick: 0.004 }) }] },
    pigskuldre: { label: "Pigskuldre", color: "#4b4e55", trim: "#c9c2b0", build: (c) => [{ stuff: "plade", mesh: pauldron(c, { size: 1.15, lames: 2, edge: 0.01, thick: 0.004, spike: 0.1 }) }] },
    pelskrave: { label: "Pelskrave", color: "#7a6249", trim: "#7a6249", build: (c) => {
      const n = c.B("neck_01"), x1 = c.B("upperarm_l").x;
      return [{ stuff: "pels", mesh: c.l.shell((x, y, z) => min(belowHead(c, x, y), x1 + 0.07 - abs(x), y - n.y + 0.13 + abs(x) * 0.12 - (z > 0 ? 0.03 : 0), hypot(x, y - n.y - 0.02, z - n.z - 0.005) - 0.08), { thick: 0.02, stiff: 1, hide: false, puff: (x, y, z) => 0.007 * (Math.sin(x * 210 + y * 130) + Math.sin(z * 240 + y * 170 + 1)) }) }];
    } },
  },
  back: {
    kappe: { label: "Rejsekappe", color: "#4d5540", trim: "#2f3428", build: (c) => [{ stuff: "stof", mesh: cape(c, 0.2) }] },
    heltekappe: { label: "Lang kappe", color: "#7b2424", trim: "#c2a25a", build: (c) => [{ stuff: "stof", mesh: cape(c, 0.07) }] },
  },
  head: {
    haette: { label: "Hætte", color: "#4d5540", trim: "#2f3428", build: (c) => {
      const k = c.skull, n = c.J("neck_01"), H = c.id("Head"), N = c.id("neck_01"), S = c.id("spine_03");
      const m = helm(c, { gap: 0.02, drop: k.c[1] - n.y + 0.06, flare: 0.62, top: 0.01, w: (y) => { const a = smooth(k.chin - 0.02, k.chin + 0.05, y), b = smooth(n.y + 0.02, n.y - 0.04, y); return [[H, a], [N, (1 - a) * (1 - b)], [S, (1 - a) * b]]; } });
      return [{ stuff: "stof", mesh: trimmed(m, (x, y, z) => (z < 0 ? 0.05 : hypot(x / 0.72, (y + 0.035) / 1.12) - 0.09), 0.012, 0.002, 0.004) }];
    } },
    laederhue: { label: "Læderhue", color: "#5a3d27", trim: "#2c1d13", build: (c) => {
      const m = helm(c, { gap: 0.012, drop: 0.1 });
      const line: Fn = (x, y, z) => { const a = abs(Math.atan2(x, z)); return y - (0.045 - 0.12 * smooth(0.75, 1.25, a) * smooth(2.1, 1.75, a) - 0.07 * smooth(1.6, 2.2, a)); };
      return [{ stuff: "laeder", mesh: trimmed(m, (x, y, z) => min(line(x, y, z), 1), 0.01, 0.002, 0.004) }];
    } },
    nasalhjelm: { label: "Nasalhjelm", color: "#9aa0a8", trim: "#b98e45", build: (c) => [{ stuff: "plade", mesh: nasal(c, 0.8) }] },
    hornhjelm: { label: "Hornhjelm", color: "#7d8188", trim: "#8a6236", build: (c) => {
      const k = c.skull, w: Weights = [[c.id("Head"), 1]], x0 = k.a + 0.004;
      const horn = tube(Array.from({ length: 13 }, (_, i): [number, number, number] => { const t = i / 12; return [x0 + 0.13 * Math.sin(t * 1.5), k.c[1] + 0.05 + 0.02 * t + 0.13 * t * t, k.c[2] + 0.01 + 0.045 * t * t]; }), (t) => 0.024 * (1 - t) ** 0.8 + 0.001, () => w, 14);
      return [{ stuff: "plade", mesh: nasal(c, 0.15) }, { stuff: "horn", mesh: both(c, horn), color: "#cbbd9c" }];
    } },
    ridderhjelm: { label: "Ridderhjelm", color: "#a7adb5", trim: "#b98e45", build: (c) => {
      const k = c.skull, m = helm(c, { gap: 0.014, drop: k.c[1] - k.chin + 0.025, front: k.nose + 0.002, keel: 0.014, point: 0.25 }), eye = k.eye - k.c[1];
      const f: Fn = (x, y, z) => {
        let d = y + (k.c[1] - k.chin) + 0.02 + (z < 0 ? 0.004 : 0);
        if (z > 0) {
          d = min(d, Math.max(abs(y - eye) - 0.0065, 0.006 - abs(x), abs(x) - 0.072));
          for (let i = 0; i < 4; i++) d = min(d, Math.max(abs(x) - 0.024 - i * 0.013 < 0 ? 0.0028 - (abs(x) - 0.018 - i * 0.013) : abs(x) - 0.018 - i * 0.013 - 0.0028, abs(y - eye + 0.06) - 0.014));
        }
        return d;
      };
      return [{ stuff: "plade", mesh: trimmed(m, f, 0.005, 0.0022, 0.005) }];
    } },
  },
};

function nasal(c: Ctx, point: number): Mesh {
  const k = c.skull, w: Weights = [[c.id("Head"), 1]];
  const m = helm(c, { gap: 0.013, drop: 0.06, point });
  const low = k.eye - k.c[1] + 0.032;
  const dome = trimmed(m, (x, y, z) => { const a = abs(Math.atan2(x, z)); return y - (low - 0.055 * smooth(1.2, 2.2, a)); }, 0.017, 0.003, 0.005);
  const nose = k.c[2] + k.nose, brow = k.c[2] + k.front + 0.014, y0 = k.c[1] + low + 0.012, y1 = k.noseY - 0.004;
  const bar = grid(8, 10, (u, v) => {
    const x = (u - 0.5) * (0.022 + 0.008 * v), y = y0 + (y1 - y0) * v;
    const p: [number, number, number] = [x, y, brow + 0.002 + (Math.max(nose + 0.009, brow + 0.004) - brow) * smooth(0, 0.85, v) - abs(u - 0.5) * 0.006];
    return { o: [u * 0.03, v * 0.06, 0], p, w, trim: 1 };
  });
  const front: Mesh = { v: bar.v.map((v) => ({ ...v, n: [0, 0, 1] })), t: bar.t };
  const studs = rivets(Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2 + 0.26, d = low + 0.009 - 0.055 * smooth(1.2, 2.2, abs(Math.atan2(Math.sin(a), Math.cos(a)))); return [Math.sin(a) * (k.a + 0.0165), k.c[1] + d, k.c[2] + Math.cos(a) * ((Math.cos(a) > 0 ? k.front : k.back) + 0.0165)]; }), w);
  return join(dome, trimmed(front, () => 1, 0, 0, 0.004), studs);
}

/** Kappe fra skuldrene; nederst følger den to ekstra knogler, der hænger lodret (se Human.update). */
function cape(c: Ctx, bottom: number): Mesh {
  const n = c.J("neck_01"), up = c.J("upperarm_l"), rows = 26, cols = 22, y0 = n.y - 0.005, y1 = c.J("foot_l").y + bottom;
  const backAt = (y: number) => -reach(c, (x, yy) => abs(yy - y) < 0.03 && abs(x) < 0.2, [0, 0, -1]);
  let far = 0;
  const S = c.id("spine_03"), A = c.id("cape_1"), D = c.id("cape_2");
  const lines = Array.from({ length: rows + 1 }, (_, r) => {
    const t = r / rows, y = y0 + (y1 - y0) * t;
    far = Math.min(far, backAt(y));
    return { t, y, z: far - 0.02 - 0.05 * t };
  });
  const m = grid(cols, rows, (u, v) => {
    const L = lines[Math.round(v * rows)]!, a = (u - 0.5) * 2, near = smooth(0, 0.13, v);
    const half = 0.085 + (up.x + 0.02 - 0.085) * near + 0.06 * v;
    const x = a * half, fold = 0.013 * v * Math.sin(u * 27) + 0.006 * v * Math.sin(u * 51 + 1);
    // Øverst lægger den sig om hals og skuldre.
    const top = up.y + 0.055 - (abs(x) > 0.1 ? (abs(x) - 0.1) * 0.35 : 0);
    const y = L.y + (Math.min(top + 0.02, y0) - y0) * (1 - near) * 0.5;
    const z = L.z + fold + abs(a) ** 2.2 * (0.05 + 0.085 * (1 - near)) ;
    const low = smooth(y0 - 0.12, y0 - 0.34, y), knee = smooth(y0 - 0.55, y0 - 0.9, y);
    return { o: [u * half * 2, v * (y0 - y1), 0], p: [x, y, z], w: [[S, 1 - low], [A, low * (1 - knee)], [D, low * knee]] };
  });
  const flip: Mesh = { v: m.v.map((q) => ({ ...q, n: [-q.n[0], -q.n[1], -q.n[2]] })), t: m.t.flatMap((_, i, t) => (i % 3 ? [] : [t[i]!, t[i + 2]!, t[i + 1]!])) };
  const L = y0 - y1;
  const sheet = trimmed(flip, [(u) => u + 1e-5, (u, v) => { const w = (0.085 + (up.x + 0.02 - 0.085) * smooth(0, 0.13, v / L) + 0.06 * (v / L)) * 2; return w - u + 1e-5; }, (_u, v) => L - v + 1e-5], 0.014, 0.001, 0.003);
  // Kraven, der holder kappen sammen foran.
  const collar = c.l.shell([(x, y, z) => { const b = c.B("neck_01"); return 0.012 - abs(hypot(x, (y - b.y + 0.005) * 1.1, z - b.z - 0.005) - 0.102); }, (x, y) => belowHead(c, x, y) - 0.01], { thick: 0.01, stiff: 1, hide: false });
  for (const v of collar.v) v.trim = 1;
  return join(sheet, collar);
}

/** Grundtøjet: lændeklæde og, på kvinden, et brystbind. */
function base(c: Ctx, cloth: string, chest: boolean, legs: boolean): Piece[] {
  const out: Piece[] = [], trim = shade(cloth, 0.62), w = c.J("pelvis").y;
  if (!chest && c.s.base.sex === "female") {
    const y = 1.297;
    const wrap = (x: number, z: number) => 0.012 * (z > 0 ? 1 - Math.min(1, abs(x) / 0.12) : 0);
    const band = c.l.shell([(x) => (abs(x) > c.B("upperarm_l").x + 0.01 ? -1 : 1), (x, yy, z) => yy - y + 0.078 - wrap(x, z), (x, yy, z) => y + 0.05 - wrap(x, z) - yy], { thick: 0.0055, stiff: 1, edge: 0.007, hide: false });
    const turns = [-0.03, 0.012].map((d) => c.l.shell([(x) => (abs(x) > c.B("upperarm_l").x + 0.01 ? -1 : 1), (x, yy) => yy - y - d + 0.002 - x * 0.09, (x, yy) => y + d + 0.002 + x * 0.09 - yy], { thick: 0.0012, stiff: 1, hide: false }));
    for (const t of turns) for (const v of t.v) v.trim = 1;
    out.push({ stuff: "stof", mesh: join(band, ...turns), color: cloth, trim });
  }
  if (!legs) {
    const flap = (front: boolean): Fn => (x, y, z) => (front === z > 0 ? 0.088 + (w - y) * 0.09 - abs(x) + 0.0015 * Math.sin(y * 60) : -1);
    // Båndet ligger, så det dækker det undertøj, der er malet på huden.
    const female = c.s.base.sex === "female", lo = female ? 0.03 : -0.012, up = female ? 0.108 : 0.062, tall = up - lo;
    const panels = [c.l.skirt(w + lo + 0.042, w - 0.34, { thick: 0.006, flare: 0.012, folds: 0.005, edge: 0.01, mask: flap(true) }), c.l.skirt(w + lo + 0.042, w - 0.31, { thick: 0.006, flare: 0.012, folds: 0.005, edge: 0.01, mask: flap(false) })];
    const wrap = c.l.skirt(w + up, w + lo, { thick: 0.013, flare: 0, rows: 5, edge: 0.007, rigid: true });
    const cord = join(...[0.4, 0.62].map((k) => c.l.skirt(w + lo + tall * k + 0.006, w + lo + tall * k - 0.004, { thick: 0.0165, flare: 0, rows: 2, rigid: true })));
    out.push({ stuff: "stof", mesh: join(...panels, wrap), color: cloth, trim }, { stuff: "laeder", mesh: cord, color: "#4a3220", trim: "#4a3220" });
  }
  return out;
}
const shade = (hex: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("")}`;

export interface Dressed {
  pieces: Array<Piece & { slot: GearSlot | "base" }>;
  /** Samlede kropspunkter, der er skjult under tøj. */
  hidden: Float32Array;
  skull: Skull;
}
/** Holder pause efter hvert stykke tøj (se engine/slices.ts). */
export function* dress(s: Shaped, ids: Map<string, number>, gear: Partial<Record<Slot, Worn>>, cloth: string): Generator<void, Dressed> {
  const l = new Layers(s), names = [...ids.keys()];
  const c: Ctx = {
    s, l, color: "", trim: "", B: (n) => s.base.at(n), J: (n) => s.joints[s.base.id.get(n)!]!, id: (n) => ids.get(n)!,
    swap: (j) => { const n = names[j]!; return ids.get(/_l$/.test(n) ? n.replace(/_l$/, "_r") : n.replace(/_r$/, "_l"))!; }, skull: measureSkull(s),
  };
  const worn = (slot: GearSlot) => { const w = gear[slot]; return w && Object.hasOwn(GEAR[slot], w.style) ? w : null; };
  const pieces: Dressed["pieces"] = base(c, cloth, !!worn("chest"), !!worn("legs") || worn("chest")?.style === "kaabe").map((p) => ({ ...p, slot: "base" as const }));
  for (const slot of LAYER_ORDER as GearSlot[]) {
    // Under en kåbe sidder altid tynde bukser i kåbens farve, så benet ikke lyser igennem i et langt skridt.
    const robe = slot === "legs" && worn("chest")?.style === "kaabe" ? worn("chest")! : null;
    const w: Worn | null = robe ? { style: "stofbukser", color: robe.color ?? GEAR.chest.kaabe!.color, trim: robe.color ?? GEAR.chest.kaabe!.color } : worn(slot);
    if (!w) continue;
    yield;
    const style = GEAR[slot][w.style]!;
    c.color = w.color ?? style.color;
    c.trim = w.trim ?? style.trim;
    for (const p of style.build(c)) pieces.push({ stuff: p.stuff, mesh: p.mesh, color: p.color ?? c.color, trim: p.trim ?? c.trim, slot });
  }
  return { pieces, hidden: l.covered, skull: c.skull };
}
