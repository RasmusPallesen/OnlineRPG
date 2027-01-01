import * as THREE from "three";

/**
 * De urter, man kan plukke i Dalen (6.182). Hver art er modelleret for sig efter den rigtige plante, med tre
 * udgaver, så to klynger ved siden af hinanden ikke er ens. Alt er regnet ud her: ingen filer og ingen teksturer;
 * bladenes årer og hattens skjolder tegnes i shaderen ud fra `mark`.
 */
export type Herb = "yarrow" | "nettle" | "mint" | "mushroom" | "henbane" | "moonflower";
export const HERBS: readonly Herb[] = ["yarrow", "nettle", "mint", "mushroom", "henbane", "moonflower"];
export const HERB_VARIANTS = 3;

/** Hvad shaderen tegner på fladen. */
const PLAIN = 0;
const LEAF = 1;
const VEINED = 2;
const PORES = 3;
const CAP = 4;
const STAR = 5;
const CRINKLED = 6;
const MOSS = 7;
const STIPE = 8;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const TAU = Math.PI * 2;
const hex = (h: number) => new THREE.Color(h);
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

interface LeafShape {
  long: number;
  /** Halv bredde ved v (0 ved stilken, 1 i spidsen), i dele af længden. */
  half: (v: number) => number;
  /** Hvor meget bladet bøjer ned mod spidsen (radianer), og hvor meget siderne er foldet op. */
  droop: number;
  fold: number;
  rows: number;
  from: THREE.Color;
  to: THREE.Color;
  mark?: number;
  glow?: number;
  /** Bølger langs kanten. */
  wave?: number;
  /** Små blade og kronblade uden midterribbe: kun to kanter og en spids. */
  slim?: boolean;
}

class Sprout {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly mark: number[] = [];
  private readonly glow: number[] = [];
  private readonly index: number[] = [];
  private n: number;

  constructor(private readonly seed: number, readonly fine: boolean) {
    this.n = seed;
  }

  rng = () => (this.n = (this.n * 16807) % 2147483647) / 2147483647;
  /** Begynder forfra på tallene til stængel `k`, så den grove udgave står præcis som den fine og ikke springer. */
  restart(k: number) {
    this.n = this.seed + (k + 1) * 15485863;
    this.rng();
  }
  /** Et tilfældigt tal mellem a og b. */
  some = (a: number, b: number) => a + this.rng() * (b - a);

  private vertex(p: THREE.Vector3, color: THREE.Color, u = 0, v = 0, kind = PLAIN, glow = 0): number {
    this.pos.push(p.x, p.y, p.z);
    this.col.push(color.r, color.g, color.b);
    this.mark.push(u, v, kind);
    this.glow.push(glow);
    return this.pos.length / 3 - 1;
  }

  private quad(a: number, b: number, c: number, d: number) {
    this.index.push(a, b, c, a, c, d);
  }

  /** En stængel gennem punkterne. */
  tube(points: readonly THREE.Vector3[], r0: number, r1: number, from: THREE.Color, to = from, sides = 6, ribs = 0, glow = 0) {
    const S = this.fine ? sides : 3;
    const side = V(1, 0, 0);
    let last: number[] = [];
    points.forEach((p, i) => {
      const t = i / (points.length - 1);
      const along = points[Math.min(i + 1, points.length - 1)]!.clone().sub(points[Math.max(i - 1, 0)]!).normalize();
      side.addScaledVector(along, -side.dot(along));
      if (side.lengthSq() < 1e-4) side.set(0, 0, 1).addScaledVector(along, -along.z);
      side.normalize();
      const other = along.clone().cross(side);
      const ring = Array.from({ length: S }, (_, k) => {
        const a = (k / S) * TAU;
        const r = (r0 + (r1 - r0) * t) * (1 + (k % 2 ? -ribs : ribs));
        const tint = from.clone().lerp(to, t).multiplyScalar(k % 2 ? 1 - ribs : 1);
        return this.vertex(p.clone().addScaledVector(side, Math.cos(a) * r).addScaledVector(other, Math.sin(a) * r), tint, 0, 0, PLAIN, glow);
      });
      if (last.length) for (let k = 0; k < S; k++) this.quad(last[k]!, last[(k + 1) % S]!, ring[(k + 1) % S]!, ring[k]!);
      last = ring;
    });
  }

  /** Et blad eller et kronblad, der begynder ved `at` og vokser mod `dir`. */
  leaf(at: THREE.Vector3, dir: THREE.Vector3, s: LeafShape) {
    const rows = this.fine ? s.rows : Math.min(s.rows, 4);
    const d = dir.clone().normalize();
    const across = d.clone().cross(UP);
    if (across.lengthSq() < 1e-3) across.set(1, 0, 0);
    across.normalize();
    const p = at.clone();
    const columns = s.slim ? [-1, 1] : this.fine && s.long > 0.045 ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1];
    let last: number[] = [];
    for (let i = 0; i <= rows; i++) {
      const v = i / rows;
      const up = across.clone().cross(d).normalize();
      const w = s.half(v) * s.long;
      const row = columns.map((u) => {
        const ripple = (s.wave ?? 0) * s.long * Math.sin(v * 17 + u * 2.6) * Math.abs(u);
        const q = p.clone().addScaledVector(across, u * w * Math.cos(s.fold)).addScaledVector(up, Math.abs(u) * w * Math.sin(s.fold) + ripple);
        return this.vertex(q, s.from.clone().lerp(s.to, v), u, v, s.mark ?? LEAF, s.glow ?? 0);
      });
      if (last.length) for (let k = 0; k < columns.length - 1; k++) this.quad(last[k]!, last[k + 1]!, row[k + 1]!, row[k]!);
      last = row;
      p.addScaledVector(d, s.long / rows);
      d.applyAxisAngle(across, -s.droop / rows);
    }
  }

  /**
   * Et omdrejningslegeme om `axis`: hat, tragt, knop eller frø. `profile` er [radius, højde, farve] nedefra,
   * `lobes` bølger kanten, så en krone får flige.
   */
  turned(at: THREE.Vector3, axis: THREE.Vector3, profile: readonly (readonly [number, number, THREE.Color])[], sides: number, o: { mark?: number; glow?: number; lobes?: number; deep?: number; lump?: number; spin?: number } = {}) {
    const S = this.fine ? sides : Math.max(5, Math.round(sides / 2.5));
    const turn = new THREE.Quaternion().setFromUnitVectors(UP, axis.clone().normalize());
    const bumps = [this.rng() * TAU, this.rng() * TAU];
    let last: number[] = [];
    profile.forEach(([r, y, color], i) => {
      const t = i / (profile.length - 1);
      const ring: number[] = [];
      for (let k = 0; k < S; k++) {
        const a = (k / S) * TAU + (o.spin ?? 0);
        const lobe = o.lobes ? 1 + (o.deep ?? 0.2) * t * t * Math.cos(a * o.lobes) : 1;
        const lump = 1 + (o.lump ?? 0) * (Math.sin(a * 2 + bumps[0]!) + 0.6 * Math.sin(a * 3 + bumps[1]!));
        const q = V(Math.cos(a) * r * lobe * lump, y, Math.sin(a) * r * lobe * lump).applyQuaternion(turn).add(at);
        ring.push(this.vertex(q, color, (k / S) * 2 - 1, t, o.mark ?? PLAIN, o.glow ?? 0));
      }
      if (last.length) for (let k = 0; k < S; k++) this.quad(last[k]!, ring[k]!, ring[(k + 1) % S]!, last[(k + 1) % S]!);
      last = ring;
    });
  }

  /** En bøjet stængel fra jorden; punkterne bruges også til at sætte blade på. */
  stem(x: number, z: number, lean: THREE.Vector3, tall: number, steps = 7): THREE.Vector3[] {
    const wobble = [this.rng() * TAU, this.some(0.004, 0.012)] as const;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      return V(x + lean.x * t * t * tall + Math.sin(t * 5 + wobble[0]) * wobble[1] * t, tall * t * (1 - 0.12 * lean.lengthSq() * t), z + lean.z * t * t * tall + Math.cos(t * 4 + wobble[0]) * wobble[1] * t);
    });
  }

  /** Rødderne: jævnt fordelt i en rund klynge, så stænglerne ikke står oven i hinanden. */
  roots(count: number, wide: number): { x: number; z: number; out: THREE.Vector3; r: number }[] {
    this.restart(50);
    const spin = this.rng() * TAU;
    return Array.from({ length: count }, (_, i) => {
      const a = spin + i * 2.39996 + this.some(-0.3, 0.3);
      const r = Math.sqrt((i + 0.35) / count);
      return { x: Math.cos(a) * r * wide, z: Math.sin(a) * r * wide, out: V(Math.cos(a), 0, Math.sin(a)), r };
    });
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("mark", new THREE.Float32BufferAttribute(this.mark, 3));
    g.setAttribute("glow", new THREE.Float32BufferAttribute(this.glow, 1));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

const around = (a: number, rise: number) => V(Math.cos(a) * Math.cos(rise), Math.sin(rise), Math.sin(a) * Math.cos(rise));
/** Punktet og retningen `t` (0-1) oppe ad en stængel. */
function on(points: readonly THREE.Vector3[], t: number) {
  const f = clamp01(t) * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(f));
  return { at: points[i]!.clone().lerp(points[i + 1]!, f - i), along: points[i + 1]!.clone().sub(points[i]!).normalize() };
}
/** Et almindeligt ægformet blad med savtakket kant. */
const toothed = (wide: number, belly: number, teeth: number, deep: number) => (v: number) => {
  const body = Math.pow(Math.sin(Math.PI * Math.pow(clamp01(v), belly)), 0.8) * wide;
  return Math.max(0.004, body * (1 - deep * ((v * teeth) % 1)));
};

/** Røllike: fjerdelte blade og flade skærme af bittesmå kurve, hvide med gul midte. */
function yarrow(s: Sprout) {
  const dark = hex(0x4f6e3a);
  const light = hex(0x98b274);
  const white = hex(0xf4f0e4).lerp(hex(0xe6b9c4), s.rng() < 0.34 ? 0.45 : 0.06);
  s.restart(99);
  const feather = (at: THREE.Vector3, dir: THREE.Vector3, long: number) => {
    const d = dir.clone().normalize();
    const side = d.clone().cross(UP).normalize();
    const n = s.fine ? 11 : 3;
    const spine: THREE.Vector3[] = [];
    for (let i = 0; i <= n; i++) spine.push(at.clone().addScaledVector(d, (i / n) * long).add(V(0, -0.35 * long * (i / n) ** 2, 0)));
    s.tube(spine, 0.0022, 0.0008, dark, light, 3);
    for (let i = 1; i <= n; i++)
      for (const q of [-1, 1]) {
        const w = long * 0.3 * Math.sin(Math.PI * (0.12 + 0.82 * (i / n)));
        const out = side.clone().multiplyScalar(q).addScaledVector(d, 0.55).add(V(0, s.some(0.05, 0.4), 0));
        // Finnerne er selv delt: det gør bladet til en fjer.
        s.leaf(spine[i]!, out, { long: w, half: (v) => (s.fine ? 0.05 + 0.17 * (Math.round(v * 5) % 2) * (1 - v) : 0.3 * (1 - v)), droop: 0.3, fold: 0.3, rows: s.fine ? 5 : 1, slim: true, from: dark, to: light, mark: PLAIN });
      }
  };
  for (let i = 0; i < (s.fine ? 8 : 5); i++) feather(V(0, 0.01, 0), around(i * 0.785 + s.some(-0.2, 0.2), s.some(0.35, 0.8)), s.some(0.13, 0.2));
  for (const [i, r] of s.roots(5, 0.13).entries()) {
    s.restart(i);
    const tall = s.some(0.42, 0.62) * (1.05 - r.r * 0.2);
    const p = s.stem(r.x, r.z, r.out.clone().multiplyScalar(0.1 + r.r * 0.2), tall);
    s.tube(p, 0.0055, 0.0035, dark, light, 8, 0.12);
    for (let k = 0; k < 5; k++) {
      const q = on(p, 0.16 + k * 0.14);
      feather(q.at, around(k * 2.4 + r.x * 40, 0.75), 0.13 - k * 0.014);
    }
    // Skærmen: grene fra samme sted, der alle når op i den samme flade.
    const top = p[p.length - 1]!;
    const fork = on(p, 0.84).at;
    const flat = s.some(0.055, 0.082);
    const heads = s.fine ? 20 : 6;
    for (let k = 0; k < heads; k++) {
      const a = k * 2.39996;
      const d = Math.sqrt((k + 0.4) / heads);
      const at = V(top.x + Math.cos(a) * d * flat, top.y + 0.012 - d * d * 0.014 + s.some(-0.004, 0.004), top.z + Math.sin(a) * d * flat);
      s.tube([fork, fork.clone().lerp(at, 0.55).add(V(0, -0.008, 0)), at], 0.0022, 0.0012, light, light, 3);
      const size = s.some(0.0115, 0.015) * (s.fine ? 1 : 1.9);
      if (s.fine) s.turned(at.clone().add(V(0, -0.007, 0)), UP, [[0.002, 0, light], [size * 0.42, 0.004, light], [size * 0.5, 0.009, hex(0xc9cba0)]], 6);
      const shade = white.clone().multiplyScalar(s.some(0.88, 1));
      const petals = s.fine ? 5 : 2;
      for (let j = 0; j < petals; j++) s.leaf(at.clone().add(V(0, 0.002, 0)), around((j / petals) * TAU + a, 0.1), { long: size, half: (v) => (s.fine ? 0.2 + 0.32 * Math.sin(Math.PI * Math.min(0.86, v)) : 0.55), droop: 0.3, fold: -0.1, rows: s.fine ? 2 : 1, slim: true, from: shade.clone().multiplyScalar(0.9), to: shade, mark: PLAIN });
      if (s.fine) s.turned(at.clone().add(V(0, 0.001, 0)), UP, [[0.0055, 0, hex(0xd8c069)], [0.0048, 0.0035, hex(0xe9d98a)], [0.0006, 0.005, hex(0xcdb154)]], 6);
    }
  }
}

/** Brændenælde: kantede stængler, hjerteformede savtakkede blade i kryds og hængende rakler. */
function nettle(s: Sprout) {
  const deep = hex(0x24481f);
  const fresh = hex(0x5c8a3c);
  const red = hex(0x6a4a3a);
  for (const [i, r] of s.roots(7, 0.17).entries()) {
    s.restart(i);
    const tall = s.some(0.55, 0.86) * (1.05 - r.r * 0.25);
    const p = s.stem(r.x, r.z, r.out.clone().multiplyScalar(0.06 + r.r * 0.16), tall, 9);
    s.tube(p, 0.0065, 0.003, red, fresh, 4, 0.05);
    const pairs = 8;
    const turn = s.rng() * TAU;
    for (let k = 0; k < pairs; k++) {
      const t = 0.14 + (0.84 * k) / (pairs - 1);
      const q = on(p, t);
      const big = Math.sin(Math.PI * (0.25 + 0.68 * t)) * s.some(0.1, 0.125);
      for (const side of [0, Math.PI]) {
        const a = turn + k * (Math.PI / 2) + side + s.some(-0.15, 0.15);
        const rise = 0.25 + t * 0.5;
        const stalk = q.at.clone().addScaledVector(around(a, rise), big * 0.3);
        if (s.fine) s.tube([q.at, stalk], 0.0022, 0.0016, fresh, fresh, 3);
        const tone = s.some(0.85, 1.15);
        s.leaf(stalk, around(a, rise - 0.15), { long: big, half: toothed(0.36, 0.55, 9, 0.24), droop: 0.95, fold: 0.28, rows: s.fine ? 18 : 2, from: deep.clone().multiplyScalar(tone), to: fresh.clone().lerp(deep, 0.55 - t * 0.45).multiplyScalar(tone), mark: CRINKLED });
        // Raklerne hænger ud under de øverste blade.
        if (t > 0.45 && t < 0.97)
          for (const w of [-0.4, 0.4]) {
            const out = around(a + w, 0.1);
            const long = big * s.some(0.45, 0.75);
            const c = [q.at, q.at.clone().addScaledVector(out, long * 0.4), q.at.clone().addScaledVector(out, long * 0.7).add(V(0, -long * 0.4, 0)), q.at.clone().addScaledVector(out, long * 0.8).add(V(0, -long * 0.9, 0))];
            if (s.fine) s.tube(c, 0.0012, 0.0008, fresh, fresh, 3);
            const beads = s.fine ? 7 : 1;
            for (let b = 0; b < beads; b++) s.turned(on(c, 0.2 + (0.8 * b) / beads).at.add(V(s.some(-0.003, 0.003), -0.004, s.some(-0.003, 0.003))), UP, [[0.001, 0, hex(0x7f8f4a)], [s.fine ? 0.0048 : 0.009, 0.004, hex(0xa9b36c)], [0.001, 0.008, hex(0x8b9a52)]], 4);
          }
      }
      // Brændhårene: stive og lyse, tættest på stænglen.
      if (s.fine)
        for (let h = 0; h < 6; h++) {
          const at = on(p, t + s.some(-0.05, 0.05)).at;
          s.tube([at, at.clone().addScaledVector(around(s.rng() * TAU, 0.3), 0.0125)], 0.0007, 0.0001, hex(0xd6dcc0), hex(0xf2f4e2), 3);
        }
    }
    // Topskuddet.
    for (let k = 0; k < 4; k++) s.leaf(p[p.length - 1]!, around(turn + (k * Math.PI) / 2, 1.0), { long: 0.034, half: toothed(0.3, 0.6, 5, 0.2), droop: 0.5, fold: 0.5, rows: 8, from: fresh, to: hex(0x86ad54), mark: LEAF });
  }
}

/** Vandmynte: lave buske med rødlige stængler, runde krusede blade og lilla kranse. */
function mint(s: Sprout) {
  const stemRed = hex(0x6b3f4d);
  const leaf = hex(0x3d7a48);
  const pale = hex(0x86bd7c);
  const lilac = hex(0xb58fdc);
  for (const [i, r] of s.roots(9, 0.2).entries()) {
    s.restart(i);
    const tall = s.some(0.27, 0.46) * (1.1 - r.r * 0.35);
    const p = s.stem(r.x, r.z, r.out.clone().multiplyScalar(0.15 + r.r * 0.35), tall);
    s.tube(p, 0.005, 0.0028, stemRed, hex(0x7d7a50), 4, 0.05);
    const turn = s.rng() * TAU;
    for (let k = 0; k < 6; k++) {
      const t = 0.12 + k * 0.125;
      const q = on(p, t);
      const big = (0.074 - k * 0.0065) * s.some(0.85, 1.15);
      for (const side of [0, Math.PI]) {
        const a = turn + k * (Math.PI / 2) + side;
        s.leaf(q.at, around(a, 0.5), { long: big, half: toothed(0.37, 0.8, 7, 0.1), droop: 0.9, fold: 0.22, rows: s.fine ? 14 : 2, wave: 0.03, from: leaf.clone().multiplyScalar(s.some(0.8, 1)), to: pale.clone().lerp(leaf, 0.55), mark: CRINKLED });
        // Små skud i bladhjørnerne gør busken tæt.
        if (s.fine) for (const w of [-0.5, 0.5]) s.leaf(q.at, around(a + w, 0.95), { long: big * 0.42, half: toothed(0.34, 0.8, 5, 0.1), droop: 0.5, fold: 0.35, rows: 6, from: leaf, to: pale, mark: LEAF });
      }
    }
    // Kransene: kugler af små lilla blomster, den øverste størst.
    const rings = r.r < 0.8 ? [0.8, 0.9, 1] : [1];
    for (const t of rings) {
      const at = on(p, t).at;
      const ball = (t === 1 ? 0.021 : 0.016) * s.some(0.85, 1.15);
      s.turned(at.clone().add(V(0, -ball * 0.6, 0)), UP, [[0.003, 0, leaf], [ball * 0.62, ball * 0.4, hex(0x6d5a7c)], [ball * 0.6, ball, hex(0x8a6fa6)], [0.002, ball * 1.5, lilac]], 9);
      const blooms = s.fine ? 20 : 4;
      for (let b = 0; b < blooms; b++) {
        const d = around(b * 2.39996, Math.asin(clamp01((b + 0.5) / blooms) * 1.5 - 0.5));
        const tint = lilac.clone().lerp(hex(0xe2cdf5), s.rng() * 0.7);
        const root = at.clone().addScaledVector(d, ball * 0.6);
        for (const w of s.fine ? [-0.5, 0.5] : [0]) s.leaf(root, d.clone().add(V(w * 0.5, 0.15, -w * 0.5)), { long: s.fine ? 0.0125 : 0.018, half: (v) => 0.16 + 0.22 * v * (1.25 - v), droop: 0.9, fold: 0.2, rows: s.fine ? 3 : 1, slim: true, from: hex(0x8f6cc0), to: tint, mark: PLAIN });
        if (s.fine && b % 2) s.tube([root, root.clone().addScaledVector(d, 0.016)], 0.0004, 0.0006, tint, hex(0x6b3f7a), 3);
      }
    }
  }
}

/** Skovsvamp: rørhatte med tyk stok, brun hat og lyse rør, i mos og visne blade. */
function mushroom(s: Sprout) {
  const cream = hex(0xe3d6ba);
  const stalk = hex(0xc6b08a);
  const browns = [hex(0x8a4f28), hex(0x6f3c1f), hex(0xa4683a)];
  const grow = (i: number, x: number, z: number, size: number, lean: THREE.Vector3) => {
    s.restart(i);
    const h = size * s.some(0.95, 1.25);
    const axis = UP.clone().addScaledVector(lean, 0.35).normalize();
    const base = V(x, -0.012, z);
    const fat = size * s.some(0.26, 0.34);
    s.turned(base, axis, [[fat * 0.75, 0, stalk], [fat * 1.05, h * 0.16, stalk], [fat * 0.92, h * 0.4, stalk.clone().lerp(cream, 0.4)], [fat * 0.68, h * 0.7, cream], [fat * 0.64, h * 1.0, cream]], 14, { mark: STIPE, lump: 0.04 });
    const top = base.clone().addScaledVector(axis, h * 0.9);
    const brown = browns[Math.floor(s.rng() * 3)]!.clone().multiplyScalar(s.some(0.9, 1.1));
    const rim = brown.clone().lerp(hex(0xd7ae74), 0.55);
    // En ung svamp har en kugle til hat, en gammel en flad.
    const open = clamp01((size - 0.05) / 0.08);
    const wide = size * (0.5 + open * 0.28);
    const dome = size * (0.5 - open * 0.14);
    const lump = 0.02 + open * 0.03;
    s.turned(top, axis, [[fat * 0.6, size * 0.06, hex(0xb9ab6c)], [wide * 0.6, size * 0.02, hex(0xcfc07e)], [wide * 0.95, 0, hex(0xddd0a0)]], 22, { mark: PORES });
    const C: [number, number, THREE.Color][] = [[wide * 0.94, 0, hex(0xe0cfa4)], [wide, size * 0.035, rim]];
    for (let k = 1; k <= 7; k++) {
      const a = (k / 7) * (Math.PI / 2);
      C.push([k === 7 ? 0 : wide * Math.cos(a), size * 0.035 + dome * Math.sin(a), rim.clone().lerp(brown, clamp01(k / 3))]);
    }
    s.turned(top, axis, C, 22, { mark: CAP, lump });
  };
  const count = 6;
  s.roots(count, 0.17).forEach((r, i) => grow(i, r.x, r.z, [0.155, 0.12, 0.09, 0.105, 0.06, 0.05][i]! * (0.95 + 0.12 * Math.abs(Math.sin(r.x * 90))), r.out.clone().multiplyScalar(r.r * 0.7)));
  // Mospuder mellem stokkene: lave buler med tætte, korte skud.
  const moss = [hex(0x34501f), hex(0x6f8f38)] as const;
  for (let k = 0; k < 9; k++) {
    s.restart(20 + k);
    const a = k * 2.39996 + s.some(-0.3, 0.3);
    const d = Math.sqrt((k + 0.5) / 9) * 0.23;
    const wide = s.some(0.045, 0.085);
    const high = wide * s.some(0.28, 0.42);
    const at = V(Math.cos(a) * d, -0.006, Math.sin(a) * d);
    s.turned(at, UP, [[wide, 0, moss[0]], [wide * 0.86, high * 0.5, moss[0]], [wide * 0.5, high * 0.88, moss[0]], [0, high, moss[0]]], 11, { lump: 0.09, mark: MOSS });
    for (let b = 0; b < (s.fine ? 110 : 6); b++) {
      const r = Math.sqrt((b + 0.5) / (s.fine ? 110 : 6));
      const c = b * 2.39996;
      const root = at.clone().add(V(Math.cos(c) * r * wide, high * (1 - r * r) * 0.95, Math.sin(c) * r * wide));
      s.leaf(root, around(c + s.some(-0.6, 0.6), 1.35 - r * 0.7), { long: s.some(0.007, 0.014) * (s.fine ? 1 : 1.8), half: (v) => 0.2 * (1 - v * 0.85), droop: 0.8, fold: 0, rows: 2, slim: true, from: moss[0], to: moss[1].clone().multiplyScalar(s.some(0.75, 1.15)), mark: PLAIN });
    }
  }
  for (let k = 0; k < 7; k++) {
    s.restart(30 + k);
    const a = s.rng() * TAU;
    const at = V(Math.cos(a) * s.some(0.08, 0.25), s.some(0.006, 0.02), Math.sin(a) * s.some(0.08, 0.25));
    const tone = hex(0x7a4f2a).lerp(hex(0xa9793c), s.rng());
    s.leaf(at, around(s.rng() * TAU, 0.15), { long: s.some(0.06, 0.09), half: (v) => Math.max(0.01, 0.3 * Math.sin(Math.PI * Math.pow(v, 0.8)) * (0.8 + 0.2 * Math.cos(v * 26))), droop: 0.5, fold: 0.3, rows: 12, wave: 0.03, from: tone.clone().multiplyScalar(0.7), to: tone, mark: LEAF });
  }
}

/** Bulmeurt: klæbrige, fligede blade og blege tragte med violette årer og mørk bund; under dem krukkerne med frø. */
function henbane(s: Sprout) {
  const dull = hex(0x55633f);
  const grey = hex(0x8a946a);
  const pale = hex(0xe4d9a0);
  const throat = hex(0x35122f);
  const lobed = (v: number) => Math.max(0.006, (0.1 + 0.25 * Math.pow(Math.sin(Math.PI * Math.pow(clamp01(v), 0.75)), 0.7)) * (1 - 0.55 * Math.pow(Math.abs(Math.sin(v * 3.4 * Math.PI)), 1.5)) * (1 - Math.pow(v, 6)));
  for (let k = 0; k < 7; k++) s.leaf(V(0, 0.012, 0), around(k * 0.9 + s.some(-0.2, 0.2), s.some(0.15, 0.5)), { long: s.some(0.17, 0.24), half: lobed, droop: 0.75, fold: 0.18, rows: s.fine ? 20 : 4, wave: 0.025, from: dull, to: grey.clone().multiplyScalar(s.some(0.8, 1)), mark: LEAF });
  for (const [i, r] of s.roots(4, 0.1).entries()) {
    s.restart(i);
    const tall = s.some(0.46, 0.68) * (1.05 - r.r * 0.2);
    // Toppen bøjer over, og blomsterne sidder på rad på den ene side.
    const p = s.stem(r.x, r.z, r.out.clone().multiplyScalar(0.35 + r.r * 0.3), tall, 10);
    const out = Math.atan2(r.out.z, r.out.x);
    s.tube(p, 0.008, 0.004, dull, grey, 7, 0.06);
    if (s.fine)
      for (let h = 0; h < 70; h++) {
        const at = on(p, s.rng()).at;
        s.tube([at, at.clone().addScaledVector(around(s.rng() * TAU, 0.2), s.some(0.01, 0.016))], 0.0005, 0.0002, grey, hex(0xdfe0c4), 3);
      }
    for (let k = 0; k < 9; k++) {
      const t = 0.14 + k * 0.095;
      const q = on(p, t);
      const a = out + Math.PI + (k % 2 ? 1 : -1) * s.some(0.5, 1.3);
      s.leaf(q.at, around(a, 0.55 - t * 0.2), { long: (0.15 - t * 0.085) * s.some(0.9, 1.1), half: lobed, droop: 0.8, fold: 0.24, rows: s.fine ? 18 : 3, wave: 0.02, from: dull, to: grey, mark: LEAF });
    }
    for (let k = 0; k < 7; k++) {
      const t = 0.5 + k * 0.083;
      const q = on(p, t);
      const dir = around(out + (k % 2 ? 0.45 : -0.45), 0.5);
      const at = q.at.clone().addScaledVector(dir, 0.006);
      if (k < 3) {
        // Afblomstret: et bæger som en lille krukke med fem tænder.
        s.turned(at, dir, [[0.003, 0, dull], [0.0125, 0.008, grey], [0.012, 0.018, dull], [0.0165, 0.03, grey], [0.014, 0.0305, hex(0x6a5a36)], [0.001, 0.024, hex(0x4d3f28)]], 10, { lobes: 5, deep: 0.1 });
        continue;
      }
      const size = (k === 6 ? 0.55 : 1) * s.some(0.92, 1.12);
      s.turned(at, dir, [[0.002, 0, dull], [0.0085, 0.006, grey], [0.0095, 0.02, dull]].map(([a0, b0, c0]) => [(a0 as number) * size, (b0 as number) * size, c0 as THREE.Color] as const), 8);
      const mouth = at.clone().addScaledVector(dir, 0.013 * size);
      s.turned(mouth, dir, [[0.006 * size, 0, throat], [0.0085 * size, 0.011 * size, throat.clone().lerp(pale, 0.25)], [0.018 * size, 0.024 * size, pale], [0.031 * size, 0.031 * size, pale], [0.037 * size, 0.0295 * size, hex(0xefe6b6)]], 25, { mark: VEINED, lobes: 5, deep: 0.24, spin: s.rng() * TAU });
      if (s.fine && k < 6)
        for (let j = 0; j < 5; j++) {
          const lean = dir.clone().addScaledVector(around(j * 1.256, 0), 0.16).normalize();
          s.tube([mouth, mouth.clone().addScaledVector(lean, 0.029 * size)], 0.0006, 0.0006, hex(0x6b3a66), hex(0x6b3a66), 3);
          s.turned(mouth.clone().addScaledVector(lean, 0.028 * size), lean, [[0.0004, 0, hex(0x5a2c55)], [0.002, 0.002, hex(0x7a4672)], [0.0004, 0.0045, hex(0x5a2c55)]], 5);
        }
    }
  }
}

/** Natlys: slyngtråde med hjerteblade og store blege tragte, der lyser svagt fra bunden. */
function moonflower(s: Sprout) {
  const vine = hex(0x3a5a4e);
  const teal = hex(0x2f5d50);
  const edge = hex(0x6fa08c);
  const white = hex(0xe9f0ff);
  const blue = hex(0x9dbcf2);
  const heart = (v: number) => Math.max(0.004, 0.52 * Math.pow(Math.sin(Math.PI * Math.pow(clamp01(v * 0.97 + 0.03), 0.42)), 0.85));
  for (const [i, r] of s.roots(6, 0.15).entries()) {
    s.restart(i);
    const tall = s.some(0.34, 0.56) * (1.05 - r.r * 0.25);
    const turn = s.rng() * TAU;
    const coil = s.some(0.014, 0.026);
    const p = Array.from({ length: 17 }, (_, i) => {
      const t = i / 16;
      const a = turn + t * 9;
      const lean = (0.08 + r.r * 0.34) * t * t * tall;
      return V(r.x + r.out.x * lean + Math.cos(a) * coil * Math.min(1, t * 4), tall * t, r.z + r.out.z * lean + Math.sin(a) * coil * Math.min(1, t * 4));
    });
    s.tube(p, 0.0052, 0.0024, vine, hex(0x6b6f8c), 6);
    for (let k = 0; k < 7; k++) {
      const t = 0.1 + k * 0.12;
      const q = on(p, t);
      const a = turn + k * 2.39996;
      const stalk = q.at.clone().addScaledVector(around(a, 0.7), 0.03);
      s.tube([q.at, stalk], 0.0016, 0.0012, vine, vine, 3);
      s.leaf(stalk, around(a, 0.15), { long: s.some(0.075, 0.1) * (1.15 - t * 0.5), half: heart, droop: 0.9, fold: 0.2, rows: 14, from: teal, to: edge.clone().multiplyScalar(s.some(0.75, 1)), mark: LEAF, glow: 0.05 });
    }
    // Slyngtråden, der søger efter noget at holde i.
    if (s.fine) {
      const from = on(p, s.some(0.55, 0.8)).at;
      const d = around(s.rng() * TAU, 0.5);
      const side = d.clone().cross(UP).normalize();
      const curl = Array.from({ length: 22 }, (_, i) => {
        const t = i / 21;
        const c = 0.011 * clamp01(t * 2) * (1.2 - t);
        return from.clone().addScaledVector(d, t * 0.085).addScaledVector(side, Math.cos(t * 17) * c - c).add(V(0, Math.sin(t * 17) * c, 0));
      });
      s.tube(curl, 0.0011, 0.0005, vine, edge, 4);
    }
    const bloom = (at: THREE.Vector3, dir: THREE.Vector3, size: number) => {
      s.turned(at, dir, [[0.002, 0, vine], [0.0075 * size, 0.006 * size, teal], [0.006 * size, 0.02 * size, edge]], 7);
      const P: [number, number, THREE.Color][] = [
        [0.0045, 0.008, hex(0xb9c98a)], [0.006, 0.03, hex(0xcfdcb8)], [0.0125, 0.045, blue], [0.03, 0.056, white], [0.047, 0.06, white], [0.054, 0.057, blue.clone().lerp(white, 0.35)],
      ];
      s.turned(at, dir, P.map(([a, b, c]) => [a * size, b * size, c] as const), 30, { mark: STAR, lobes: 5, deep: 0.13, glow: 1, spin: s.rng() * TAU });
      if (!s.fine) return;
      for (let j = 0; j < 5; j++) {
        const lean = dir.clone().addScaledVector(around(j * 1.256, 0), 0.14).normalize();
        const tip = at.clone().addScaledVector(lean, 0.063 * size);
        s.tube([at.clone().addScaledVector(dir, 0.03 * size), tip], 0.0006, 0.0006, white, hex(0xf3e6a8), 3, 0, 0.9);
        s.turned(tip, lean, [[0.0005, -0.002, hex(0xf3dc8a)], [0.0022, 0.001, hex(0xfff0b0)], [0.0005, 0.005, hex(0xf3dc8a)]], 5, { glow: 1.5 });
      }
    };
    const top = p[p.length - 1]!;
    bloom(top, r.out.clone().multiplyScalar(0.55).add(V(0, 1, 0)).normalize(), s.some(0.95, 1.3));
    const low = on(p, s.some(0.6, 0.78));
    if (r.r < 0.85) bloom(low.at, around(s.rng() * TAU, 0.45), s.some(0.7, 0.95));
    // En snoet knop, der åbner sig en anden nat.
    const bud = on(p, 0.86);
    const d = around(s.rng() * TAU, 0.9);
    s.turned(bud.at, d, [[0.0015, 0, vine], [0.0055, 0.008, teal], [0.005, 0.018, blue], [0.0065, 0.032, white], [0.0008, 0.052, blue]], 10, { lobes: 5, deep: 0.3, glow: 0.5 });
  }
}

const GROW: Record<Herb, (s: Sprout) => void> = { yarrow, nettle, mint, mushroom, henbane, moonflower };

/** Nettet til en klynge. `fine` er den udgave, man ser tæt på; den anden er til afstand. */
export function herbGeometry(id: Herb, variant: number, fine: boolean): THREE.BufferGeometry {
  const s = new Sprout(7919 * (HERBS.indexOf(id) + 1) + 104729 * (variant + 1), fine);
  GROW[id](s);
  return s.build();
}

/** Vinden og uret deles af alle urterne. */
export const herbWeather = { uHerbTime: { value: 0 }, uHerbWind: { value: 0.3 }, uHerbNight: { value: 0 } };

/** Hvor glat arten er: svampens hat og myntens blade skinner mere end de hårede. */
const ROUGH: Record<Herb, number> = { yarrow: 0.85, nettle: 0.78, mint: 0.62, mushroom: 0.5, henbane: 0.8, moonflower: 0.6 };

export function herbMaterial(id: Herb): THREE.MeshStandardMaterial {
  const stiff = id === "mushroom";
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: ROUGH[id] });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, herbWeather);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute vec3 mark;\nattribute float glow;\nvarying vec3 vMark;\nvarying float vGlow;\nvarying vec3 vHerb;\nuniform float uHerbTime;\nuniform float uHerbWind;\nvoid main() {")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vMark = mark;
vGlow = glow;
vHerb = position;
#if defined(USE_INSTANCING) && ${stiff ? 0 : 1}
{
  vec3 root = instanceMatrix[3].xyz;
  float gust = 0.5 + 0.5 * sin(dot(root.xz, vec2(0.17, 0.07)) - uHerbTime * 1.5 + 1.6 * sin(root.z * 0.06 + root.x * 0.021));
  float shake = sin(uHerbTime * 2.7 + position.x * 21.0 + position.z * 17.0 + root.x);
  vec2 push = (0.3 + 1.2 * uHerbWind) * (vec2(0.92, 0.38) * (0.2 + gust) * 0.16 + 0.03 * shake * vec2(-0.38, 0.92));
  // Vinden er den samme vej for alle, også når klyngen er drejet.
  vec3 local = vec3(push.x, 0.0, push.y) * mat3(instanceMatrix) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
  transformed += local * position.y * position.y * 1.6;
}
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `varying vec3 vMark;
varying float vGlow;
varying vec3 vHerb;
uniform float uHerbTime;
uniform float uHerbNight;
float herbHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float herbNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(herbHash(i), herbHash(i + vec2(1, 0)), f.x), mix(herbHash(i + vec2(0, 1)), herbHash(i + vec2(1, 1)), f.x), f.y); }
/** En tynd streg, hvor x er hel, som forsvinder i stedet for at flimre på afstand. */
float herbLine(float x, float w) { float d = abs(fract(x - 0.5) - 0.5), a = fwidth(x); return (1.0 - smoothstep(w, w + a + 0.02, d)) * (1.0 - smoothstep(0.25, 0.7, a)); }
void main() {`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  float kind = floor(vMark.z + 0.5);
  float u = vMark.x, v = vMark.y;
  if (kind == ${LEAF}.0 || kind == ${CRINKLED}.0) {
    float rib = 1.0 - smoothstep(0.02, 0.07 + fwidth(u), abs(u));
    float branch = herbLine(v * 7.0 - abs(u) * 1.6, 0.05) * (1.0 - 0.5 * abs(u));
    float between = abs(fract(v * 7.0 - abs(u) * 1.6) - 0.5) * 2.0;
    diffuseColor.rgb *= 0.86 + 0.24 * herbNoise(vHerb.xz * 160.0 + vHerb.y * 90.0);
    ${id === "nettle" || id === "mint" ? "diffuseColor.rgb *= 0.78 + 0.36 * (1.0 - between);" : "diffuseColor.rgb *= 0.92 + 0.12 * (1.0 - between);"}
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + vec3(0.03, 0.04, 0.015), max(rib * 0.7, branch * 0.5));
    // Kanterne og ældre blade er en smule gule.
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.35, 1.1, 0.6), smoothstep(0.55, 0.9, herbNoise(vHerb.xz * 28.0 + vHerb.y * 31.0)) * 0.5);
  } else if (kind == ${VEINED}.0) {
    // Bulmeurtens net af violette årer.
    float a = u * 15.7;
    float net = max(herbLine(a * 0.8 + 0.25 * sin(v * 21.0), 0.07), herbLine(a * 0.8 + v * 5.0, 0.045) * 0.8);
    net = max(net, herbLine(a * 0.8 - v * 5.0, 0.045) * 0.8);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.025, 0.13), net * smoothstep(1.02, 0.55, v) * 0.85);
  } else if (kind == ${PORES}.0) {
    diffuseColor.rgb *= 0.78 + 0.3 * smoothstep(0.1, 0.5, length(fract(vHerb.xz * 420.0) - 0.5));
  } else if (kind == ${STIPE}.0) {
    // Stokkens fine, lyse net.
    float net = max(herbLine(u * 9.0 + v * 6.0, 0.07), herbLine(u * 9.0 - v * 6.0, 0.07));
    diffuseColor.rgb = mix(diffuseColor.rgb * (0.82 + 0.2 * herbNoise(vHerb.xy * 120.0)), vec3(0.86, 0.79, 0.64), net * 0.4 * smoothstep(0.1, 0.7, v));
    diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(0.0, 0.25, v);
  } else if (kind == ${MOSS}.0) {
    // Små stjerner af mos: lyse spidser over mørke huller.
    float tuft = herbNoise(vHerb.xz * 330.0 + vHerb.y * 210.0);
    diffuseColor.rgb = mix(diffuseColor.rgb * 0.45, vec3(0.2, 0.27, 0.05), smoothstep(0.35, 0.85, tuft) * 0.9);
  } else if (kind == ${CAP}.0) {
    float spots = herbNoise(vHerb.xz * 55.0) * 0.6 + herbNoise(vHerb.xz * 190.0) * 0.4;
    diffuseColor.rgb *= 0.7 + 0.6 * spots;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.13, 0.05), smoothstep(0.72, 0.8, herbNoise(vHerb.zx * 120.0 + 7.0)) * 0.5);
  } else if (kind == ${STAR}.0) {
    // Folderne fra knoppen står som en stjerne i kronen.
    float fold = abs(fract(u * 2.5) - 0.5) * 2.0;
    float ray = smoothstep(0.34 + fwidth(u) * 4.0, 0.1, 1.0 - fold) * smoothstep(0.25, 0.6, v);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.74, 1.0), ray * 0.55);
    diffuseColor.rgb *= 0.94 + 0.06 * sin(u * 120.0);
  }
}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
// Kun svampens hat er glat; mos, blade og stok er matte.
${stiff ? `if (abs(vMark.z - ${CAP}.0) > 0.5) roughnessFactor = 0.95;` : ""}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
${stiff ? "" : "// Bladene er tynde: lyset går igennem dem, så de ikke er sorte nedenunder.\nnormal = normalize(mix(normal, viewMatrix[1].xyz, 0.38));"}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
// Lyset kommer nede fra kronens bund og ånder langsomt.
totalEmissiveRadiance += vGlow * uHerbNight * vec3(0.32, 0.46, 0.85) * (0.15 + 0.7 * (1.0 - vMark.y)) * (0.85 + 0.15 * sin(uHerbTime * 0.9 + vHerb.x * 9.0));`,
      );
  };
  material.customProgramCacheKey = () => `herb-${id}`;
  return material;
}
