import { createRng } from "@onlinerpg/shared";

/**
 * Fraktaltræer: hver gren deler sig efter samme regel som stammen, bare mindre.
 * Et frø giver ét skelet ({@link growTree}), som kan omsættes til flere
 * detaljetrin ({@link meshTree}), så træet beholder sin form på afstand.
 * Ren matematik uden Three.js. Enheder: meter.
 */
type Vec = [number, number, number];

export type TreeSpecies = "oak" | "birch" | "spruce" | "beech" | "willow" | "pine";

export interface TreeShape {
  /** fork: stammen deler sig igen og igen (eg). lead: én gennemgående stamme med sidegrene (birk, gran). */
  form: "fork" | "lead";
  length: number;
  radius: number;
  /** Antal niveauer af forgreninger. */
  depth: number;
  /** Grenvinkel i grader. */
  angle: number;
  /** Længden af en gren i forhold til den, den vokser ud af. */
  ratio: number;
  gnarl: number;
  /** Hvor meget grenene søger lyset (negativ: de hænger). */
  up: number;
  /** Bladkortets bredde i meter; graner har i stedet ét kvistkort pr. gren (faktor på bredden). */
  card: number;
  needles?: boolean;
  /** Hængende grene: bladkortene er slør, der falder så langt (m) ned fra hver kvist (hængepil). */
  strands?: number;
  /** Sidegrene på stammen, og hvor langt oppe de begynder (0-1). Kun lead. */
  kids?: number;
  from?: number;
}

export const TREE_SHAPES: Record<TreeSpecies, TreeShape> = {
  oak: { form: "fork", length: 2.3, radius: 0.33, depth: 5, angle: 42, ratio: 0.77, gnarl: 0.2, up: 0.05, card: 1.15 },
  birch: { form: "lead", length: 8.6, radius: 0.15, depth: 2, angle: 48, ratio: 0.36, gnarl: 0.1, up: -0.06, card: 0.95, kids: 22, from: 0.24 },
  spruce: { form: "lead", length: 9.4, radius: 0.19, depth: 1, angle: 86, ratio: 0.3, gnarl: 0.03, up: -0.02, card: 1, needles: true, kids: 80, from: 0.15 },
  // Bøgen er højere og rankere end egen, med opadstræbende grene og tæt krone.
  beech: { form: "fork", length: 3.1, radius: 0.3, depth: 5, angle: 33, ratio: 0.76, gnarl: 0.1, up: 0.07, card: 1.2 },
  willow: { form: "fork", length: 1.7, radius: 0.27, depth: 4, angle: 50, ratio: 0.82, gnarl: 0.2, up: 0.1, card: 1.05, strands: 3.4 },
  // Fyrren har bar stamme og en uregelmæssig krone øverst.
  pine: { form: "lead", length: 9.6, radius: 0.2, depth: 2, angle: 72, ratio: 0.3, gnarl: 0.16, up: 0.05, card: 1.05, kids: 19, from: 0.5 },
};

interface Limb {
  pts: Vec[];
  rad: number[];
  level: number;
}
interface Tip {
  p: Vec;
  d: Vec;
  /** Granens grene bærer ét kvistkort i hele deres længde. */
  limb?: Limb;
}
export interface TreeSkeleton {
  limbs: Limb[];
  tips: Tip[];
  height: number;
}

const TAU = Math.PI * 2;
const GOLDEN = 2.39996;
const add = (a: Vec, b: Vec, s = 1): Vec => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a: Vec) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec): Vec => {
  const l = length(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const perp = (d: Vec) => norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
/** Drejer v om den normerede akse k. */
const turn = (v: Vec, k: Vec, a: number): Vec => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const x = cross(k, v);
  const d = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1 - c);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
};

/** Vokser træet: grene (punkter og radius) og et punkt til hver bladklynge. */
export function growTree(o: TreeShape, seed: number): TreeSkeleton {
  const rng = createRng(seed);
  const r2 = () => rng() * 2 - 1;
  const limbs: Limb[] = [];
  const tips: Tip[] = [];
  const angle = (o.angle * Math.PI) / 180;

  const walk = (start: Vec, dir: Vec, len: number, r0: number, r1: number, level: number, steps: number, up: number) => {
    let p = start;
    let d = dir;
    const limb: Limb = { pts: [p], rad: [r0], level };
    const g = o.gnarl * (level === 0 ? (o.form === "lead" ? 0.35 : 0.6) : 1);
    for (let i = 1; i <= steps; i++) {
      d = norm([d[0] + r2() * g, d[1] + r2() * g * 0.6 + up, d[2] + r2() * g]);
      p = add(p, d, len / steps);
      limb.pts.push(p);
      limb.rad.push(r0 + (r1 - r0) * (i / steps));
    }
    limbs.push(limb);
    return { limb, d };
  };

  const fork = (p: Vec, dir: Vec, len: number, r: number, level: number) => {
    const last = level >= o.depth;
    const end = last ? 0.004 : r * 0.8;
    const { limb, d } = walk(p, dir, len, r, end, level, level === 0 ? 7 : last ? 3 : 5, level === 0 ? 0.04 : o.up);
    const top = limb.pts.at(-1)!;
    if (level >= o.depth - (o.strands ? 2 : 1)) tips.push({ p: limb.pts[Math.ceil(limb.pts.length / 2)]!, d });
    if (last) {
      tips.push({ p: top, d });
      return;
    }
    // Afrundet ende, så man ikke ser et snit, hvor grenene deler sig.
    limb.pts.push(add(top, d, end * 0.55), add(top, d, end * 0.95));
    limb.rad.push(end * 0.8, end * 0.05);
    const n = level === 0 || rng() < 0.3 ? 3 : 2;
    const a0 = rng() * TAU;
    // Leonardos regel: grenenes samlede tværsnit svarer til stammens.
    const share = Array.from({ length: n }, () => 0.6 + rng() * 0.8);
    const sum = share.reduce((a, b) => a + b, 0);
    share.forEach((s, i) => {
      const w = s / sum;
      const axis = turn(perp(d), d, a0 + (i * TAU) / n + r2() * 0.4);
      fork(top, turn(d, axis, angle * (1.25 - w) * (0.75 + rng() * 0.4)), len * o.ratio * (0.8 + rng() * 0.3), end * Math.sqrt(w), level + 1);
    });
    // En sidegren midt på gør kronen uregelmæssig.
    if (level > 0 && rng() < 0.5) {
      const axis = turn(perp(d), d, rng() * TAU);
      fork(limb.pts[2]!, turn(d, axis, angle * 1.4), len * o.ratio * 0.7, r * 0.42, Math.min(level + 2, o.depth));
    }
  };

  const lead = (p: Vec, dir: Vec, len: number, r: number, level: number) => {
    const last = level >= o.depth;
    const { limb, d } = walk(p, dir, len, r, 0.006, level, level === 0 ? 14 : 5, level === 0 ? 0.03 : o.up);
    if (level > 0) {
      if (o.needles) tips.push({ p, d, limb });
      else for (let i = last ? 1 : 3; i < limb.pts.length; i += last ? 2 : 1) tips.push({ p: limb.pts[i]!, d });
    }
    if (last) return;
    const kids = level === 0 ? o.kids! : 5;
    const from = level === 0 ? o.from! : 0.3;
    for (let k = 0; k < kids; k++) {
      const t = from + (0.985 - from) * ((k + rng() * 0.7) / kids);
      const f = t * (limb.pts.length - 1);
      const i = Math.floor(f);
      const q = add(limb.pts[i]!, add(limb.pts[i + 1]!, limb.pts[i]!, -1), f - i);
      const rad = limb.rad[i]! + (limb.rad[i + 1]! - limb.rad[i]!) * (f - i);
      const axis = turn(perp(d), d, k * GOLDEN + r2() * 0.35);
      // Granen er en kegle; birkens krone er bredest på midten.
      const shape = level > 0 ? 1 - 0.5 * t : o.needles ? 1.05 - t * 0.95 : 0.35 + Math.sin(Math.PI * Math.min(1, (t - from) / (1 - from)) ** 0.7) * 0.75;
      const lean = angle * (level === 0 && o.needles ? 1.12 - 0.5 * t : 1);
      lead(q, turn(d, axis, lean), len * (level === 0 ? o.ratio : 0.5) * shape * (0.8 + rng() * 0.35), Math.min(rad * 0.55, 0.05), level + 1);
    }
    if (level === 0 && !o.needles) tips.push({ p: limb.pts.at(-1)!, d });
  };

  (o.form === "fork" ? fork : lead)([0, -0.15, 0], norm([r2() * 0.08, 1, r2() * 0.08]), o.length, o.radius, 0);
  const height = Math.max(...limbs.map((l) => Math.max(...l.pts.map((p) => p[1]))));
  return { limbs, tips, height };
}

/**
 * Detaljetrin (tæt på, mellem, langt væk): færre sider og led, tynde kviste
 * væk, og færre, men større bladkort, så kronen ser lige tæt ud.
 */
export const TREE_LODS = [
  { sides: 12, stride: 1, minRadius: 0, leaves: 1, needles: 1, grow: 1, cross: true },
  { sides: 7, stride: 2, minRadius: 0.02, leaves: 0.5, needles: 1, grow: 1.4, cross: true },
  { sides: 4, stride: 3, minRadius: 0.055, leaves: 0.25, needles: 0.75, grow: 1.95, cross: false },
] as const;

export interface MeshData {
  position: number[];
  normal: number[];
  uv: number[];
  index: number[];
}
const emptyMesh = (): MeshData => ({ position: [], normal: [], uv: [], index: [] });

/** Meter bark pr. gentagelse af teksturen. */
const BARK_TILE = 0.9;

function meshWood(tree: TreeSkeleton, seed: number, lod: (typeof TREE_LODS)[number]): MeshData {
  const out = emptyMesh();
  for (const l of tree.limbs) {
    const r0 = l.rad[0]!;
    if (r0 < lod.minRadius && l.level > 0) continue;
    const ids: number[] = [];
    for (let i = 0; i < l.pts.length - 1; i += lod.stride) ids.push(i);
    ids.push(l.pts.length - 1);
    const sides = Math.max(3, Math.min(lod.sides, Math.round(3 + r0 * 46)));
    const wraps = Math.max(1, Math.round((r0 * TAU) / BARK_TILE));
    const base = out.position.length / 3;
    let t = norm(add(l.pts[1]!, l.pts[0]!, -1));
    let n = perp(t);
    let v = 0;
    ids.forEach((i, k) => {
      // Parallel transport: rammen drejer med grenen, så barken ikke vrider sig.
      const next = norm(add(l.pts[ids[Math.min(k + 1, ids.length - 1)]!]!, l.pts[ids[Math.max(k - 1, 0)]!]!, -1));
      const axis = cross(t, next);
      const s = length(axis);
      if (s > 1e-6) n = turn(n, norm(axis), Math.asin(Math.min(1, s)));
      t = next;
      const b = cross(t, n);
      const p = l.pts[i]!;
      if (k) v += length(add(p, l.pts[ids[k - 1]!]!, -1));
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * TAU;
        const c = Math.cos(a);
        const dir = add([n[0] * c, n[1] * c, n[2] * c], b, Math.sin(a));
        let r = l.rad[i]!;
        // Rodudløb: stammen breder sig i folder ved jorden.
        if (l.level === 0) r *= 1 + Math.exp(-Math.max(0, p[1]) * 3.2) * (0.55 + 0.4 * Math.sin(a * 5 + seed)) + 0.05 * Math.sin(a * 3 + p[1] * 2);
        out.position.push(...add(p, dir, r));
        out.normal.push(...dir);
        out.uv.push((j / sides) * wraps, v / BARK_TILE);
      }
      if (k)
        for (let j = 0; j < sides; j++) {
          const q = base + k * (sides + 1) + j;
          const e = q - sides - 1;
          out.index.push(e, e + 1, q, e + 1, q + 1, q);
        }
    });
  }
  return out;
}

function meshLeaves(o: TreeShape, tree: TreeSkeleton, seed: number, lod: (typeof TREE_LODS)[number]): MeshData {
  const out = emptyMesh();
  const rng = createRng(seed + 991);
  const quad = (p: Vec, x: Vec, y: Vec, w: number, h: number, normal: (q: Vec) => Vec) => {
    const b = out.position.length / 3;
    const mirror = rng() < 0.5;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      const q = add(add(p, x, (u - 0.5) * w), y, v * h);
      out.position.push(...q);
      out.normal.push(...normal(q));
      out.uv.push(mirror ? 1 - u : u, v);
    }
    out.index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  // Normalerne peger ud fra kronens midte, så kronen lyses som én rund form. De løftes opad:
  // peger de ned, får løvet kun jordens mørke genskin, og kronens underside bliver sort.
  const mid: Vec = [0, tree.height * 0.6, 0];
  const round = (q: Vec) => norm(add(norm(add(q, mid, -1)), [0, 1.05, 0]));
  const cone = (q: Vec) => norm([q[0] * 0.7, 0.75, q[2] * 0.7]);
  for (const tip of tree.tips) {
    // Granens kort er store og få, så de fleste bliver også på afstand.
    if (rng() > (tip.limb ? lod.needles : lod.leaves)) continue;
    if (tip.limb) {
      // Kvistkort langs hele grenen, foldet som et lavt tag (ét skråt kort på afstand).
      const a = tip.limb.pts[0]!;
      const along = add(tip.limb.pts.at(-1)!, a, -1);
      const len = length(along) * 1.12;
      const y = norm(along);
      const side = norm(cross(y, [0, 1, 0]));
      const w = Math.max(0.45, len * 0.62) * o.card * (lod.cross ? 1 : 1.15);
      for (const k of lod.cross ? [0.42, -0.42] : [rng() < 0.5 ? 0.6 : -0.6]) quad(a, turn(side, y, k), y, w, len, cone);
    } else if (o.strands) {
      // Slør af lange kviste: lodrette kort, der hænger fra kvisten og næsten når jorden.
      const drop = Math.min(o.strands * (0.6 + rng() * 0.6), tip.p[1] - 0.35);
      if (drop < 0.5) continue;
      const out3 = norm([tip.p[0] + (rng() - 0.5), 0, tip.p[2] + (rng() - 0.5)]);
      const y = norm([out3[0] * 0.12, -1, out3[2] * 0.12]);
      const x = turn(norm(cross(y, out3)), y, (rng() - 0.5) * 1.6);
      const w = o.card * lod.grow * (0.75 + rng() * 0.5);
      // Sløret begynder lidt over kvisten og dækker den.
      const from = add(tip.p, [0, 0.3, 0]);
      quad(from, x, y, w, drop, round);
      if (lod.cross) quad(from, turn(x, y, Math.PI / 2), y, w, drop * 0.9, round);
    } else {
      const s = o.card * lod.grow * (0.75 + rng() * 0.5);
      const y = norm([tip.d[0] + (rng() - 0.5) * 1.4, tip.d[1] * 0.5 + (rng() - 0.35), tip.d[2] + (rng() - 0.5) * 1.4]);
      const x = turn(perp(y), y, rng() * TAU);
      const p = add(tip.p, y, -s * 0.35);
      quad(p, x, y, s, s, round);
      if (lod.cross) quad(p, turn(x, y, Math.PI / 2), y, s, s, round);
    }
  }
  return out;
}

/** Omsætter skelettet til træ og løv i et af de tre detaljetrin. */
export function meshTree(o: TreeShape, tree: TreeSkeleton, seed: number, lod: number): { wood: MeshData; leaves: MeshData } {
  const detail = TREE_LODS[lod]!;
  return { wood: meshWood(tree, seed, detail), leaves: meshLeaves(o, tree, seed, detail) };
}
