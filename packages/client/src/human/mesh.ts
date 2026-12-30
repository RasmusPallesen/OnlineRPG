/**
 * Værktøj til at bygge udstyr uden på en formet krop: skaller, der klippes
 * efter en formel, rør om kroppens omkreds og stive former. Alle punkter har
 * vægte til skelettet, så udstyret følger kroppen.
 */
import { normalsOf, smooth, type Shaped } from "./body";

export type Weights = Array<[joint: number, weight: number]>;
/** `o` er plads i den oprindelige krop (formlerne regner i den), `p` den byggede plads. */
export interface Vert {
  o: [number, number, number];
  p: [number, number, number];
  n: [number, number, number];
  /** Højden af det tøj, der allerede sidder under. */
  h: number;
  w: Weights;
  /** 0 = grundfarve, 1 = kantfarve. */
  trim: number;
}
export interface Mesh {
  v: Vert[];
  t: number[];
}
export type Fn = (x: number, y: number, z: number) => number;
/** Et område: alle formlerne skal være over 0. De klippes hver for sig, så også smalle bånd får rene kanter. */
export type Area = Fn | Fn[];
export const inside = (a: Area): Fn => (typeof a === "function" ? a : (x, y, z) => { let m = Infinity; for (const f of a) m = Math.min(m, f(x, y, z)); return m; });

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: Vert["o"], b: Vert["o"], t: number): Vert["o"] => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export function mixWeights(a: Weights, b: Weights, t: number): Weights {
  const m = new Map<number, number>();
  for (const [j, w] of a) m.set(j, (m.get(j) ?? 0) + w * (1 - t));
  for (const [j, w] of b) m.set(j, (m.get(j) ?? 0) + w * t);
  return trimWeights([...m]);
}
export function trimWeights(w: Weights): Weights {
  const best = w.filter((x) => x[1] > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = best.reduce((s, x) => s + x[1], 0) || 1;
  return best.map(([j, x]) => [j, x / sum]);
}
/** Nøgle for kanten fra a til b. Et tal og ikke en tekst: der er titusinder af dem i hvert stykke tøj. */
const edgeKey = (a: number, b: number) => a * 0x4000000 + b;
const between = (a: Vert, b: Vert, t: number): Vert => ({ o: mix3(a.o, b.o, t), p: mix3(a.p, b.p, t), n: mix3(a.n, b.n, t), h: mix(a.h, b.h, t), w: mixWeights(a.w, b.w, t), trim: mix(a.trim, b.trim, t) });

/** Deler trekanterne langs f = level. Med `drop` fjernes alt under. Skæringen findes på selve formlen, så runde kanter ikke bliver takkede. */
export function split(m: Mesh, fn: Fn, level: number, drop: boolean): { mesh: Mesh; f: number[] } {
  const v = m.v.slice(), g = m.v.map((x) => fn(...x.o)), t: number[] = [];
  const cut = new Map<number, number>();
  // Punkter helt tæt på linjen lægges på den, så der ikke kommer splinter.
  for (let i = 0; i < g.length; i++) if (Math.abs(g[i]! - level) < 0.0008) g[i] = level;
  const at = (a: number, b: number) => {
    const key = a < b ? edgeKey(a, b) : edgeKey(b, a);
    let i = cut.get(key);
    if (i === undefined) {
      i = v.length;
      const rise = g[b]! > g[a]!;
      let lo = 0, hi = 1, k = (level - g[a]!) / (g[b]! - g[a]!);
      for (let n = 0; n < 7; n++) {
        const d = fn(...mix3(v[a]!.o, v[b]!.o, k)) - level;
        if (Math.abs(d) < 0.0002) break;
        if (d > 0 === rise) hi = k; else lo = k;
        k = (lo + hi) / 2;
      }
      v.push(between(v[a]!, v[b]!, k));
      g.push(level);
      cut.set(key, i);
    }
    return i;
  };
  for (let i = 0; i < m.t.length; i += 3) {
    const tri = [m.t[i]!, m.t[i + 1]!, m.t[i + 2]!];
    const over = tri.map((k) => g[k]! > level), under = tri.map((k) => g[k]! < level);
    if (!under.some(Boolean)) { if (over.some(Boolean) || !drop) t.push(...tri); continue; }
    if (!over.some(Boolean)) { if (!drop) t.push(...tri); continue; }
    const up: number[] = [], low: number[] = [];
    for (let k = 0; k < 3; k++) {
      const a = tri[k]!, b = tri[(k + 1) % 3]!;
      if (g[a]! >= level) up.push(a);
      if (g[a]! <= level) low.push(a);
      if ((g[a]! - level) * (g[b]! - level) < 0) { const c = at(a, b); up.push(c); low.push(c); }
    }
    for (const poly of drop ? [up] : [up, low]) for (let k = 1; k + 1 < poly.length; k++) t.push(poly[0]!, poly[k]!, poly[k + 1]!);
  }
  return { mesh: { v, t }, f: g };
}

/** Fjerner ubrugte punkter. */
function compact(m: Mesh): Mesh {
  const map = new Map<number, number>(), v: Vert[] = [];
  const t = m.t.map((i) => {
    let k = map.get(i);
    if (k === undefined) { k = v.length; v.push(m.v[i]!); map.set(i, k); }
    return k;
  });
  return { v, t };
}

/** Ombukning: kanterne får en smal væg indad, så stof og plader har tykkelse. */
export function hem(m: Mesh, depth: number): Mesh {
  const edges = new Map<number, [number, number]>();
  for (let i = 0; i < m.t.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const a = m.t[i + k]!, b = m.t[i + ((k + 1) % 3)]!;
      if (!edges.delete(edgeKey(b, a))) edges.set(edgeKey(a, b), [a, b]);
    }
  const v = m.v.slice(), t = m.t.slice();
  const copy = new Map<number, [number, number]>();
  const pair = (i: number) => {
    let c = copy.get(i);
    if (!c) {
      const s = v[i]!;
      c = [v.length, v.length + 1];
      v.push({ ...s, p: [...s.p] }, { ...s, p: [s.p[0] - s.n[0] * depth, s.p[1] - s.n[1] * depth, s.p[2] - s.n[2] * depth] });
      copy.set(i, c);
    }
    return c;
  };
  for (const [a, b] of edges.values()) {
    const [a0, a1] = pair(a), [b0, b1] = pair(b);
    t.push(a0, a1, b0, b0, a1, b1);
  }
  return { v, t };
}

export function join(...ms: Mesh[]): Mesh {
  const v: Vert[] = [], t: number[] = [];
  for (const m of ms) { const s = v.length; for (const x of m.v) v.push(x); for (const i of m.t) t.push(i + s); }
  return { v, t };
}

/** Klipper et færdigt mesh efter f og giver det kant og tykkelse. */
export function trimmed(m: Mesh, area: Area, edge = 0, lift = 0, thick = 0.003): Mesh {
  const list = typeof area === "function" ? [area] : area, f = inside(area);
  let cut = m;
  for (const g of list) cut = compact(split(cut, g, 0, true).mesh);
  if (edge) {
    for (const level of [edge, edge + 0.002]) for (const g of list) cut = split(cut, g, level, false).mesh;
    cut = { t: cut.t, v: cut.v.map((v) => { const on = f(...v.o) <= edge + 0.0006 ? 1 : 0; return { ...v, trim: on, p: [v.p[0] + v.n[0] * lift * on, v.p[1] + v.n[1] * lift * on, v.p[2] + v.n[2] * lift * on] }; }) };
  }
  return hem(cut, thick);
}

/** Lag for lag: hvor langt ude tøjet er på hvert punkt af kroppen. */
export class Layers {
  readonly h: Float32Array;
  readonly weights: Weights[];
  /** Størst afstand inden for et stykke tøj (til at skjule kroppen). */
  readonly covered: Float32Array;
  constructor(readonly s: Shaped) {
    const n = s.o.length / 3, b = s.base.body;
    this.h = new Float32Array(n);
    this.covered = new Float32Array(n).fill(-1);
    this.weights = s.base.rep.map((v) => trimWeights([0, 1, 2, 3].map((k) => [b.joints[v * 4 + k]!, b.weights[v * 4 + k]!])));
  }

  /** En skal uden på kroppen, hvor f > 0. `stiff` 1 = udglattet krop, 0 = følger hver muskel. */
  shell(area: Area, o: { thick: number; stiff?: number; edge?: number; lift?: number; puff?: Fn; hide?: boolean; hem?: number }): Mesh {
    const { s } = this, f = inside(area);
    const n = s.o.length / 3, stiff = o.stiff ?? 0.6;
    const values: number[] = [];
    const v: Vert[] = [];
    const B = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) B[i] = mix(s.p[i]!, s.q[i]!, stiff);
    const N = normalsOf(B, s.base.tris);
    for (let i = 0; i < n; i++) {
      // Formlerne ser den udglattede krop, så kanterne bliver lige trods muskler og folder.
      const at = i * 3, S = s.base.soft, O: Vert["o"] = [mix(s.o[at]!, S[at]!, stiff), mix(s.o[at + 1]!, S[at + 1]!, stiff), mix(s.o[at + 2]!, S[at + 2]!, stiff)];
      const val = f(...O);
      values.push(val);
      // Skallen må aldrig ligge inde i kroppen.
      const inside = (s.p[at]! - B[at]!) * N[at]! + (s.p[at + 1]! - B[at + 1]!) * N[at + 1]! + (s.p[at + 2]! - B[at + 2]!) * N[at + 2]!;
      const d = Math.max(this.h[i]! + o.thick, inside + 0.0025 + this.h[i]!) + (o.puff && val > 0 ? o.puff(...O) : 0);
      v.push({ o: O, n: [N[at]!, N[at + 1]!, N[at + 2]!], h: d, p: [B[at]! + N[at]! * d, B[at + 1]! + N[at + 1]! * d, B[at + 2]! + N[at + 2]! * d], w: this.weights[i]!, trim: 0 });
      if (val > -0.003) this.h[i] = d;
      if (o.hide !== false) this.covered[i] = Math.max(this.covered[i]!, val);
    }
    // Kun trekanter, hvor ingen af formlerne udelukker alle tre hjørner.
    const t: number[] = [], tr = s.base.tris, list = typeof area === "function" ? [area] : area;
    const each = list.map((g) => v.map((x) => g(...x.o)));
    for (let i = 0; i < tr.length; i += 3) if (each.every((g) => g[tr[i]!]! > 0 || g[tr[i + 1]!]! > 0 || g[tr[i + 2]!]! > 0)) t.push(tr[i]!, tr[i + 1]!, tr[i + 2]!);
    return trimmed({ v, t }, area, o.edge ?? 0, o.lift ?? 0.0015, o.hem ?? Math.min(0.006, o.thick));
  }

  /** Kroppens (og tøjets) omkreds i højden y: afstand fra midten for hver retning, som et bånd strammet om den. */
  hull(points: Array<[number, number]>, sides: number, cx: number, cz: number): number[] {
    const sup: number[] = [];
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a);
      let m = -1;
      for (const [x, z] of points) m = Math.max(m, (x - cx) * d + (z - cz) * c);
      sup.push(m);
    }
    return sup.map((_, k) => {
      let r = Infinity;
      for (let j = -Math.floor(sides / 4) + 1; j < sides / 4; j++) r = Math.min(r, sup[(k + j + sides) % sides]! / Math.cos((j / sides) * Math.PI * 2));
      return Math.max(r, 0.01);
    });
  }

  /** Et skørt (eller lændeklæde) fra y0 ned til y1, lagt uden på hofter og ben. Højderne er i den formede krop. */
  skirt(y0: number, y1: number, o: { thick: number; flare: number; folds?: number; mask?: Area; edge?: number; calves?: number; rows?: number; lift?: number; rigid?: boolean }): Mesh {
    const { s } = this, id = s.base.id, sides = 56, rows = o.rows ?? Math.max(8, Math.round((y0 - y1) / 0.035));
    const j = (n: string) => s.joints[id.get(n)!]!;
    const hip = j("thigh_l").y, knee = j("calf_l").y, cz = j("pelvis").z + 0.015;
    const pts: Array<[number, number, number, number]> = [];
    for (let i = 0; i < this.h.length; i++) {
      if (Math.abs(s.o[i * 3]!) > 0.27) continue;
      const h = this.h[i]!;
      pts.push([s.p[i * 3]! + s.n[i * 3]! * h, s.p[i * 3 + 1]!, s.p[i * 3 + 2]! + s.n[i * 3 + 2]! * h, i]);
    }
    const v: Vert[] = [], t: number[] = [];
    let prev: number[] | null = null;
    for (let r = 0; r <= rows; r++) {
      const k = r / rows, y = mix(y0, y1, k), half = 0.022;
      let R = this.hull(pts.filter((p) => Math.abs(p[1] - y) < half).map((p) => [p[0], p[2]]), sides, 0, cz);
      // Stof hænger lige ned fra det bredeste sted.
      if (prev) R = R.map((x, a) => Math.max(x, prev![a]! * 0.997));
      prev = R;
      const close = y > hip - 0.24 ? pts.filter((p) => Math.abs(p[1] - y) < 0.03) : [];
      for (let a = 0; a < sides; a++) {
        const ang = (a / sides) * Math.PI * 2, fold = (o.folds ?? 0) * k * (Math.sin(ang * 9 + 0.6) + 0.5 * Math.sin(ang * 17 + 2));
        const rad = R[a]! + o.thick + o.flare * k * k + fold;
        const x = Math.sin(ang) * rad, z = cz + Math.cos(ang) * rad;
        // Hver side følger sit lår; midten følger begge.
        const left = smooth(-0.13, 0.13, x), th = smooth(hip + 0.06, hip - 0.2, y) * 0.92;
        const low = (o.calves ?? 0) * smooth(knee + 0.08, knee - 0.25, y);
        const w: Weights = [[id.get("pelvis")!, 1 - th], [id.get("thigh_l")!, th * left * (1 - low)], [id.get("thigh_r")!, th * (1 - left) * (1 - low)], [id.get("calf_l")!, th * left * low], [id.get("calf_r")!, th * (1 - left) * low]];
        let weights = trimWeights(w);
        // Øverst følger det kroppen lige indenfor, så hofter og balder ikke stikker ud.
        if (o.rigid) weights = [[id.get("pelvis")!, 1]];
        else if (close.length) {
          const near = close.map((p): [number, number] => [(p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2, p[3]]).sort((a, b) => a[0] - b[0]).slice(0, 5);
          const sum: Weights = [];
          for (const [d, i] of near) for (const [jj, ww] of this.weights[i]!) sum.push([jj, ww / (d + 1e-4)]);
          weights = mixWeights(trimWeights(mixWeights(sum, sum, 0.5)), weights, smooth(hip + 0.0, hip - 0.24, y));
        }
        v.push({ o: [x, y, z], p: [x, y, z], n: [Math.sin(ang), 0.1, Math.cos(ang)], h: 0, w: weights, trim: 0 });
      }
    }
    for (let r = 0; r < rows; r++)
      for (let a = 0; a < sides; a++) {
        const i = r * sides + a, n = r * sides + ((a + 1) % sides);
        t.push(i, i + sides, n, n, i + sides, n + sides);
      }
    const mask = o.mask ? (typeof o.mask === "function" ? [o.mask] : o.mask) : [];
    return trimmed({ v, t }, [(_x, y) => y - y1 + 1e-5, ...mask], o.edge ?? 0, o.lift ?? 0.001, 0.003);
  }
}

/** Et gitter (u rundt eller på langs, v på tværs). */
export function grid(nu: number, nv: number, at: (u: number, v: number) => Omit<Vert, "h" | "trim" | "n"> & { n?: Vert["n"]; trim?: number }, closed = false): Mesh {
  const v: Vert[] = [], t: number[] = [], w = closed ? nu : nu + 1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i < w; i++) { const p = at(i / nu, j / nv); v.push({ n: [0, 0, 0], trim: 0, ...p, h: 0 }); }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * w + i, b = j * w + ((i + 1) % w), c = a + w, d = b + w;
      t.push(a, c, b, b, c, d);
    }
  const n = normalsOf(v.flatMap((x) => x.p), t);
  v.forEach((x, i) => { x.n = [n[i * 3]!, n[i * 3 + 1]!, n[i * 3 + 2]!]; });
  return { v, t };
}

/** Et rør langs en kurve. `radius` er [bredde, tykkelse] eller én værdi. */
export function tube(points: Array<[number, number, number]>, radius: (k: number) => number | [number, number], w: (k: number) => Weights, sides = 10, trim = 0): Mesh {
  const n = points.length - 1;
  const dir = (i: number) => {
    const a = points[Math.max(0, i - 1)]!, b = points[Math.min(n, i + 1)]!, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1;
    return d.map((x) => x / l) as [number, number, number];
  };
  // Tværretningen er så vidt muligt vandret og vender aldrig brat, så røret ikke snor sig.
  const across: Array<[number, number, number]> = [];
  for (let i = 0; i <= n; i++) {
    const d = dir(i), last = across[i - 1];
    let s: [number, number, number] = Math.abs(d[1]) > 0.98 ? (last ?? [1, 0, 0]) : [d[2], 0, -d[0]];
    const l = Math.hypot(...s) || 1, turn = last && s[0] * last[0] + s[2] * last[2] < 0 ? -1 : 1;
    s = [(s[0] / l) * turn, 0, (s[2] / l) * turn];
    across.push(s);
  }
  const m = grid(sides, n, (u, v) => {
    const i = Math.round(v * n), d = dir(i), c = points[i]!, s = across[i]!;
    const k: [number, number, number] = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]];
    const r = radius(v), [ra, rb] = typeof r === "number" ? [r, r] : r;
    const a = -u * Math.PI * 2, x = Math.cos(a) * ra, y = Math.sin(a) * rb;
    const p: Vert["p"] = [c[0] + s[0] * x + k[0] * y, c[1] + s[1] * x + k[1] * y, c[2] + s[2] * x + k[2] * y];
    return { o: p, p, w: w(v), trim };
  }, true);
  return m;
}

/** En kasse med afrundede hjørner (spænder, lommer) med midte c og halve mål r. */
export function box(c: [number, number, number], r: [number, number, number], w: Weights, trim = 0, round = 4): Mesh {
  return grid(20, 10, (u, v) => {
    const a = -u * Math.PI * 2, b = v * Math.PI, e = 2 / round;
    const pw = (x: number) => Math.sign(x) * Math.abs(x) ** e;
    const p: Vert["p"] = [c[0] + r[0] * pw(Math.sin(b)) * pw(Math.cos(a)), c[1] + r[1] * pw(Math.cos(b)), c[2] + r[2] * pw(Math.sin(b)) * pw(Math.sin(a))];
    return { o: p, p, w, trim };
  }, true);
}
/** Spejler et mesh i x og bytter venstre og højre knogler. */
export function mirror(m: Mesh, swap: (j: number) => number): Mesh {
  const t: number[] = [];
  for (let i = 0; i < m.t.length; i += 3) t.push(m.t[i]!, m.t[i + 2]!, m.t[i + 1]!);
  return { t, v: m.v.map((v) => ({ ...v, o: [-v.o[0], v.o[1], v.o[2]], p: [-v.p[0], v.p[1], v.p[2]], n: [-v.n[0], v.n[1], v.n[2]], w: v.w.map(([j, w]) => [swap(j), w]) })) };
}
