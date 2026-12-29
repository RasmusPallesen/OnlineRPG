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
  /** De første grenes længde i forhold til stammens; de bærer kronens bredde. Kun fork. */
  limbs?: number;
  /** Fyr: få, krogede grene, som hver bærer flade, adskilte puder af nåle yderst. `kids` er antallet af grene. */
  pads?: boolean;
  /** Meter bark pr. gentagelse af teksturen, og hvor meget højere end bred en gentagelse er. */
  bark: readonly [size: number, aspect: number];
}

export const TREE_SHAPES: Record<TreeSpecies, TreeShape> = {
  // Egens grene går langt ud til siden, så kronen bliver næsten lige så bred, som træet er højt.
  oak: { form: "fork", length: 2.9, radius: 0.47, depth: 5, angle: 52, ratio: 0.8, limbs: 1.3, gnarl: 0.2, up: 0.07, card: 1.95, bark: [0.75, 1] },
  birch: { form: "lead", length: 9.6, radius: 0.16, depth: 2, angle: 52, ratio: 0.4, gnarl: 0.1, up: -0.06, card: 1.35, kids: 26, from: 0.3, bark: [0.5, 1] },
  spruce: { form: "lead", length: 9.6, radius: 0.19, depth: 1, angle: 88, ratio: 0.31, gnarl: 0.03, up: -0.01, card: 1, needles: true, kids: 150, from: 0.13, bark: [0.6, 1] },
  // Bøgen er højere og rankere end egen, med opadstræbende grene og tæt krone.
  beech: { form: "fork", length: 3.9, radius: 0.39, depth: 5, angle: 39, ratio: 0.78, limbs: 0.86, gnarl: 0.1, up: 0.07, card: 1.6, bark: [1, 2] },
  willow: { form: "fork", length: 1.8, radius: 0.37, depth: 4, angle: 52, ratio: 0.84, limbs: 1.4, gnarl: 0.2, up: 0.1, card: 1.5, strands: 3.8, bark: [0.75, 1] },
  // Fyrren har en høj, bar stamme og en lille, åben krone øverst, hvor himlen ses mellem grenene.
  pine: { form: "lead", length: 10.6, radius: 0.19, depth: 2, angle: 84, ratio: 0.26, gnarl: 0.15, up: 0.05, card: 1, kids: 15, from: 0.56, pads: true, bark: [0.7, 1] },
};

interface Limb {
  pts: Vec[];
  rad: number[];
  level: number;
  /** Så mange punkter forrest hører til overgangen fra moderen; selve grenen begynder her. */
  from: number;
}
/** Led i overgangen fra moderen til en gren. */
const COLLAR = 5;
interface Root {
  pts: Vec[];
  rad: number[];
  end: Vec;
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

  const walk = (start: Vec, dir: Vec, len: number, r0: number, r1: number, level: number, steps: number, up: number, root?: Root) => {
    let p = root?.end ?? start;
    let d = dir;
    const limb: Limb = { pts: [...(root?.pts ?? []), p], rad: [...(root?.rad ?? []), r0], level, from: root?.pts.length ?? 0 };
    const g = o.gnarl * (level === 0 ? (o.form === "lead" ? 0.35 : 0.6) : 1);
    for (let i = 1; i <= steps; i++) {
      d = norm([d[0] + r2() * g, d[1] + r2() * g * 0.6 + up, d[2] + r2() * g]);
      // Egens og bøgens grene må strække sig vandret, men ikke gro ned i hovedhøjde.
      if (o.form === "fork" && d[1] < -0.12) d = norm([d[0], -0.12, d[2]]);
      p = add(p, d, len / steps);
      limb.pts.push(p);
      limb.rad.push(r0 + (r1 - r0) * (i / steps));
    }
    limbs.push(limb);
    return { limb, d };
  };

  /**
   * Overgangen fra en tyk gren til en, der vokser ud af den: et buet stykke, der begynder inde i moderen i dens egen
   * retning og tykkelse og smalner ind, mens det drejer. Uden det stikker grenen ud som et rør med en skarp kant.
   */
  const collar = (p: Vec, from: Vec, dir: Vec, wide: number, r: number): Root | undefined => {
    if (r < 0.055) return undefined;
    const a = add(p, from, -wide * 0.8);
    const b = add(p, from, wide * 0.7);
    const c = add(b, dir, wide * 2.2);
    const root: Root = { pts: [], rad: [], end: c };
    for (let i = 0; i < COLLAR; i++) {
      const t = i / COLLAR;
      root.pts.push(add(add(add([0, 0, 0], a, (1 - t) ** 2), b, 2 * t * (1 - t)), c, t * t));
      root.rad.push(r + (wide * 0.98 - r) * (1 - t * t * (3 - 2 * t)));
    }
    return root;
  };

  const fork = (p: Vec, dir: Vec, len: number, r: number, level: number, root?: Root) => {
    const last = level >= o.depth;
    const end = last ? 0.004 : r * 0.8;
    const { limb, d } = walk(p, dir, len, r, end, level, level === 0 ? 7 : last ? 3 : 5, level === 0 ? 0.04 : level >= o.depth - 1 && !o.strands ? o.up - 0.14 : o.up, root);
    const top = limb.pts.at(-1)!;
    if (level >= o.depth - (o.strands ? 2 : 1)) tips.push({ p: limb.pts[limb.from + Math.ceil((limb.pts.length - limb.from) / 2)]!, d });
    // Løv inde på de store grene, så kronens klynger hænger sammen.
    else if (level === o.depth - 2 && rng() < 0.7) tips.push({ p: limb.pts[limb.from + 4]!, d });
    if (last) {
      tips.push({ p: top, d });
      return;
    }
    // Afrundet ende, så man ikke ser et snit, hvor grenene deler sig.
    limb.pts.push(add(top, d, end * 0.55), add(top, d, end * 0.95));
    limb.rad.push(end * 0.8, end * 0.05);
    const n = level === 0 ? 4 : rng() < 0.3 ? 3 : 2;
    const a0 = rng() * TAU;
    // Leonardos regel: grenenes samlede tværsnit svarer til stammens.
    const share = Array.from({ length: n }, () => 0.6 + rng() * 0.8);
    const sum = share.reduce((a, b) => a + b, 0);
    share.forEach((s, i) => {
      const w = s / sum;
      // Stammens første gren fortsætter opad og giver højden; de andre går ud til siden og giver bredden.
      const leader = level === 0 && i === 0;
      const axis = turn(perp(d), d, a0 + (i * TAU) / (level === 0 ? n - 1 : n) + r2() * 0.4);
      const lean = leader ? angle * 0.3 : angle * (1.25 - w) * (0.75 + rng() * 0.4);
      const way = turn(d, axis, lean);
      const thick = end * Math.sqrt(w);
      fork(top, way, len * (level === 0 ? o.limbs! * (leader ? 1.2 : 1) : o.ratio) * (0.8 + rng() * 0.3), thick, level + 1, collar(top, d, way, end, thick));
    });
    // En sidegren midt på gør kronen uregelmæssig.
    if (level > 0 && rng() < (level === 1 ? 1 : 0.5)) {
      const axis = turn(perp(d), d, rng() * TAU);
      // På de store grene er den så kraftig, at kronen også fyldes ud nedad og ikke bliver en paraply.
      const low = level === 1 && !o.strands;
      const way = turn(d, axis, angle * (low ? 1.55 : 1.4));
      const thick = r * 0.42;
      // Sidegrenen skyder ud af siden, så dens fod er smallere end moderen.
      const foot = limb.pts[limb.from + (low ? 3 : 2)]!;
      fork(foot, way, len * o.ratio * (low ? 0.8 : 0.7), thick, Math.min(level + 2, o.depth), collar(foot, d, way, r * 0.72, thick));
    }
  };

  const lead = (p: Vec, dir: Vec, len: number, r: number, level: number) => {
    const last = level >= o.depth;
    const { limb, d } = walk(p, dir, len, r, 0.006, level, level === 0 ? 14 : o.needles ? 3 : 5, level === 0 ? 0.03 : o.up);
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
      lead(q, turn(d, axis, lean), len * (level === 0 ? o.ratio : 0.5) * shape * (level === 0 && o.needles ? 0.62 + rng() * 0.55 : 0.8 + rng() * 0.35), Math.min(rad * 0.55, 0.05), level + 1);
    }
    if (level === 0 && !o.needles) tips.push({ p: limb.pts.at(-1)!, d });
  };

  const pine = (p: Vec, dir: Vec, len: number, r: number) => {
    const { limb: trunk, d: top } = walk(p, dir, len, r, 0.035, 0, 14, 0.03);
    const at = (t: number) => {
      const f = Math.min(t, 0.999) * (trunk.pts.length - 1);
      const i = Math.floor(f);
      return { q: add(trunk.pts[i]!, add(trunk.pts[i + 1]!, trunk.pts[i]!, -1), f - i), rad: trunk.rad[i]! + (trunk.rad[i + 1]! - trunk.rad[i]!) * (f - i) };
    };
    const from = o.from!;
    const spin = rng() * TAU;
    // Døde stumper under kronen, hvor de gamle grene er knækket af.
    for (let k = 0; k < 5; k++) {
      const { q, rad } = at(from - 0.24 + 0.22 * ((k + rng()) / 5));
      const a = spin + k * GOLDEN * 1.3;
      walk(q, norm([Math.cos(a), 0.05 + r2() * 0.25, Math.sin(a)]), rad + 0.2 + rng() * 0.55, 0.026, 0.01, 1, 3, 0);
    }
    /** En gren, der strækker sig ud, retter sig op yderst og deler sig i en flad vifte. */
    const bough = (q: Vec, way: Vec, reach: number, thick: number) => {
      const { limb, d } = walk(q, way, reach, thick, 0.014, 1, 6, o.up);
      tips.push({ p: limb.pts.at(-1)!, d }, { p: limb.pts[5]!, d });
      const n = reach > 1.5 ? 5 : 3;
      for (let j = 0; j < n; j++) {
        const i = Math.min(5, 2 + Math.round((j / n) * 4));
        const along = norm(add(limb.pts[i]!, limb.pts[i - 1]!, -1));
        const out = turn(along, [0, 1, 0], (j % 2 ? 1 : -1) * (0.6 + rng() * 0.5));
        const twig = walk(limb.pts[i]!, norm([out[0], out[1] * 0.5 + 0.12, out[2]]), reach * (0.26 + rng() * 0.2), Math.min(limb.rad[i]! * 0.7, 0.03), 0.008, 2, 4, 0.06);
        tips.push({ p: twig.limb.pts[4]!, d: twig.d });
        if (rng() < 0.6) tips.push({ p: twig.limb.pts[2]!, d: twig.d });
      }
    };
    const kids = o.kids!;
    for (let k = 0; k < kids; k++) {
      const s = (k + rng() * 0.9) / kids;
      const { q, rad } = at(from + (0.97 - from) * s);
      const a = spin + k * GOLDEN + r2() * 0.5;
      // De nederste står vandret, de øverste skråt opad, så toppen bliver afrundet og ikke spids.
      const lean = angle * (1.08 - 0.5 * s) + r2() * 0.16;
      // Meget forskellig længde giver den skæve omrids og hullerne.
      const reach = len * o.ratio * (1 - 0.45 * s) * (0.55 + rng() * 0.75);
      bough(q, norm([Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean)]), reach, Math.max(0.035, Math.min(rad * 0.75, 0.09)));
    }
    tips.push({ p: trunk.pts.at(-1)!, d: top }, { p: trunk.pts.at(-2)!, d: top });
  };

  (o.pads ? pine : o.form === "fork" ? fork : lead)([0, -0.15, 0], norm([r2() * 0.08, 1, r2() * 0.08]), o.length, o.radius, 0);
  const height = Math.max(...limbs.map((l) => Math.max(...l.pts.map((p) => p[1]))));
  return { limbs, tips, height };
}

/**
 * Detaljetrin (tæt på, mellem, langt væk): færre sider og led, tynde kviste
 * væk, og færre, men større bladkort, så kronen ser lige tæt ud.
 */
export const TREE_LODS = [
  { sides: 18, stride: 1, minRadius: 0, leaves: 1, needles: 1, grow: 1, cross: true },
  { sides: 9, stride: 2, minRadius: 0.02, leaves: 0.55, needles: 1, grow: 1.3, cross: true },
  { sides: 5, stride: 3, minRadius: 0.06, leaves: 0.4, needles: 0.7, grow: 1.6, cross: false },
] as const;

export interface MeshData {
  position: number[];
  normal: number[];
  uv: number[];
  index: number[];
}
const emptyMesh = (): MeshData => ({ position: [], normal: [], uv: [], index: [] });

function meshWood(o: TreeShape, tree: TreeSkeleton, seed: number, lod: (typeof TREE_LODS)[number]): MeshData {
  const out = emptyMesh();
  for (const l of tree.limbs) {
    const r0 = l.rad[l.from]!;
    if (r0 < lod.minRadius && l.level > 0) continue;
    const ids: number[] = [];
    for (let i = 0; i < l.pts.length - 1; i += lod.stride) ids.push(i);
    ids.push(l.pts.length - 1);
    const sides = Math.max(3, Math.min(lod.sides, Math.round(3 + (r0 + l.rad[0]!) * 25)));
    const wraps = Math.max(1, Math.round((r0 * TAU) / o.bark[0]));
    // Gentagelsens højde følger bredden, så barken ikke trækkes skæv på de tynde grene.
    const tile = Math.max(o.bark[0] * 0.4, (r0 * TAU) / wraps) * o.bark[1];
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
        if (l.level === 0) r *= 1 + Math.exp(-Math.max(0, p[1]) * 3.2) * (0.55 + 0.4 * Math.sin(a * 5 + seed)) + 0.05 * Math.sin(a * 3 + p[1] * 2) * Math.min(1, Math.max(0, l.pts.length - 4 - i) / 3);
        out.position.push(...add(p, dir, r));
        out.normal.push(...dir);
        out.uv.push((j / sides) * wraps, v / tile);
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
  const mid: Vec = [0, tree.height * (o.pads ? 0.74 : 0.6), 0];
  const round = (q: Vec) => norm(add(norm(add(q, mid, -1)), [0, 1.05, 0]));
  const cone = (q: Vec) => norm([q[0] * 0.7, 0.75, q[2] * 0.7]);
  for (const tip of tree.tips) {
    // Granens kort er store og få, så de fleste bliver også på afstand.
    // Fyrrens puder er få, så der skal flere med, før de går i stykker.
    if (rng() > (tip.limb ? lod.needles : o.pads ? lod.leaves * 1.8 : lod.leaves)) continue;
    if (tip.limb) {
      // Kvistkort langs hele grenen, foldet som et lavt tag (ét skråt kort på afstand).
      const a = tip.limb.pts[0]!;
      const along = add(tip.limb.pts.at(-1)!, a, -1);
      const len = length(along) * 1.12;
      const y = norm(along);
      const side = norm(cross(y, [0, 1, 0]));
      const w = Math.max(0.6, len * 0.62) * o.card * (lod.cross ? 1 : 1.25);
      // Det tredje kort står på højkant: kvistene, der hænger ned fra grenen, fylder mellemrummet til grenen under.
      for (const k of lod.cross ? [0.38, -0.38, Math.PI / 2] : [rng() < 0.5 ? 0.6 : -0.6]) quad(a, turn(side, y, k), y, w, len, cone);
    } else if (o.strands) {
      // Slør af lange kviste: lodrette kort, der hænger fra kvisten og næsten når jorden.
      const drop = Math.min(o.strands * (0.6 + rng() * 0.6), tip.p[1] - 0.35);
      if (drop < 0.5) continue;
      const out3 = norm([tip.p[0] + (rng() - 0.5), 0, tip.p[2] + (rng() - 0.5)]);
      const slant = 0.06 + rng() * 0.2;
      const y = norm([out3[0] * slant, -1, out3[2] * slant]);
      const x = turn(norm(cross(y, out3)), y, (rng() - 0.5) * 1.6);
      const w = o.card * lod.grow * (0.75 + rng() * 0.5);
      // Sløret springer ud fra kvisten (en tiendedel nede på kortet) og dækker den; højden varierer, så kronens
      // overkant ikke bliver trappetrin.
      const from = add(tip.p, [0, drop * 0.1 + 0.1 + rng() * 0.35, 0]);
      quad(from, x, y, w, drop, round);
      if (lod.cross) quad(from, turn(x, y, Math.PI / 2), y, w, drop * 0.9, round);
    } else if (o.pads) {
      // Puden: kviste, der ligger ned med spidserne let opad. De hælder hver sin vej, så puden både kan ses fra siden og nedefra.
      const flat = norm([tip.d[0], 0, tip.d[2]]);
      for (let k = 0; k < (lod.cross ? 3 : 2); k++) {
        const s = o.card * lod.grow * (0.75 + rng() * 0.5);
        const y = turn(norm([flat[0], 0.15 + rng() * 0.55, flat[2]]), [0, 1, 0], (k - 1) * 0.9 + (rng() - 0.5) * 0.8);
        const x = turn(norm(cross(y, [0, 1, 0])), y, (rng() < 0.5 ? 1 : -1) * (0.25 + rng() * 0.75));
        quad(add(tip.p, y, -s * 0.4), x, y, s, s, round);
      }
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
  return { wood: meshWood(o, tree, seed, detail), leaves: meshLeaves(o, tree, seed, detail) };
}
