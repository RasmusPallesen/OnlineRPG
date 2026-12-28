import { createRng, hash2 } from "./random";
import { ROCK_RADIUS, type Prop } from "./layout";
import { MONASTERY, MONASTERY_PATHS, monasteryDistance, monasteryForest, monasteryGround, monasteryPoint, monasteryProps } from "./monastery";
import type { VillageModel } from "./village";

/**
 * Dalen: 5 x 5 km med en flod, enge, lysninger og mørke skove. Landsbyen Floddal ligger ved floden i
 * vest, en dyb skovsø i syd, og mod nordøst stiger landet til klipper og en sti op mod højlandet.
 *
 * Koordinater: x mod vest, z mod nord. Zonen er for stor til at ligge færdig i hukommelsen: terrænet er
 * en formel ({@link valleyHeight}), og skoven sås i felter ({@link valleyTile}), så server og klient kun
 * regner det, der er i nærheden af en figur. Alt er deterministisk.
 */
export const VALLEY_SIZE = 5120;
const HALF = VALLEY_SIZE / 2;
/** Felternes side (m): kollision, træer og det fineste terræn regnes pr. felt. */
export const VALLEY_TILE = 64;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function noise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Støj i flere lag, 0-1. Hvert lag drejes, så gitteret ikke kan ses. */
export function valleyNoise(x: number, z: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, z, seed + i) * amp;
    total += amp;
    amp *= 0.5;
    const nx = (x * 0.8 - z * 0.6) * 2.03 + 7.1;
    z = (x * 0.6 + z * 0.8) * 2.03 + 3.7;
    x = nx;
  }
  return sum / total;
}

// ---------------------------------------------------------------- vandløb

/** Afstand mellem tabellernes punkter langs et vandløb (m). */
const STEP = 4;

/** Det nærmeste sted på et vandløb. */
export interface StreamHit {
  /** Afstand til midten (m). */
  d: number;
  /** Vandets halve bredde. */
  half: number;
  /** Vandspejlets højde. */
  level: number;
  /** Dybden på midten. */
  depth: number;
  /** Stedet langs vandløbets akse. */
  u: number;
  /** Hvor voldsomt vandet falder her (0-1). */
  steep: number;
}

/**
 * Et vandløb er en kurve over sin akse (floden over x, bækken over z). Så er det nærmeste punkt billigt at finde,
 * og vandspejlet falder jævnt hele vejen ned.
 */
export class Stream {
  private readonly n: number;
  private readonly center: Float64Array;
  private readonly halves: Float64Array;
  private readonly depths: Float64Array;
  readonly levels: Float64Array;
  /** Faldet (0-1 = stille til fos), udjævnet over et stykke. */
  private readonly steep: Float64Array;

  constructor(
    readonly axis: "x" | "z",
    readonly from: number,
    readonly to: number,
    center: (u: number) => number,
    half: (u: number) => number,
    depth: (u: number) => number,
  ) {
    this.n = Math.round((to - from) / STEP);
    const table = (f: (u: number) => number) => Float64Array.from({ length: this.n + 1 }, (_, i) => f(from + i * STEP));
    this.center = table(center);
    this.halves = table(half);
    this.depths = table(depth);
    this.levels = new Float64Array(this.n + 1);
    this.steep = new Float64Array(this.n + 1);
  }

  private read(t: Float64Array, u: number): number {
    const g = Math.min(Math.max((u - this.from) / STEP, 0), this.n - 1e-6);
    const i = Math.floor(g);
    return t[i]! + (t[i + 1]! - t[i]!) * (g - i);
  }
  centerAt(u: number) {
    return this.read(this.center, u);
  }
  halfAt(u: number) {
    return this.read(this.halves, u);
  }
  levelAt(u: number) {
    return this.read(this.levels, u);
  }
  /** Hvor voldsomt vandet løber: 0 i engene, 1 i fossen. */
  steepAt(u: number) {
    return this.read(this.steep, u);
  }
  /** Faldenes kant går ikke lige over løbet: nogle steder bryder vandet før, andre steder senere (m). */
  private skew(u: number, x: number, z: number) {
    const k = this.steepAt(u);
    return k > 0 ? (noise(x / 9, z / 9, 8111) - 0.5) * 4.4 * Math.min(1, k * 2) : 0;
  }
  slopeAt(u: number) {
    return (this.centerAt(u + STEP) - this.centerAt(u - STEP)) / (2 * STEP);
  }
  /** Punktet på midten. */
  point(u: number): { x: number; z: number } {
    const c = this.centerAt(u);
    return this.axis === "x" ? { x: u, z: c } : { x: c, z: u };
  }

  /** Vandspejlet: aldrig opad med strømmen, `below` meter under landet. `down`: strømmen løber mod større u. */
  settle(ground: (x: number, z: number) => number, below: number, down: boolean, start = Infinity, floor = -Infinity) {
    const { n, levels } = this;
    const raw = new Float64Array(n + 1);
    let low = start;
    for (let k = 0; k <= n; k++) {
      const i = down ? k : n - k;
      const p = this.point(this.from + i * STEP);
      low = Math.min(low, Math.max(floor, ground(p.x, p.z) - below));
      raw[i] = low;
    }
    for (let i = 0; i <= n; i++) {
      let sum = 0;
      let count = 0;
      for (let k = Math.max(0, i - 4); k <= Math.min(n, i + 4); k++) {
        sum += raw[k]!;
        count++;
      }
      levels[i] = sum / count;
    }
    // Mundingen: de sidste 60 m falder jævnt ned til det vand, løbet ender i.
    if (floor > -Infinity)
      for (let i = 0; i <= n; i++) {
        const left = (down ? n - i : i) * STEP;
        levels[i]! += (floor - levels[i]!) * (1 - smooth(14, 60, left));
      }
    for (let i = 0; i <= n; i++) {
      const [a, b] = [Math.max(0, i - 4), Math.min(n, i + 4)];
      this.steep[i] = smooth(0.025, 0.2, Math.abs(levels[a]! - levels[b]!) / ((b - a) * STEP));
    }
    this.terrace(down);
  }

  /** Hvor det er stejlt, falder vandet i trin: rolige høller med korte fald imellem i stedet for en jævn rampe. */
  private terrace(down: boolean) {
    const { n, levels, steep } = this;
    const raw = levels.slice();
    const at = (k: number) => (down ? k : n - k);
    for (let k = 0; k <= n; ) {
      if (steep[at(k)]! < 0.05) {
        k++;
        continue;
      }
      // Høllen er 1-6 punkter lang; vandspejlet ligger ved dens nederste ende, så det aldrig når over landet.
      const end = Math.min(n, k + 1 + Math.floor(hash2(k, n, 8105) ** 1.3 * 6));
      const flat = 0.55 + 0.4 * hash2(k, n, 8112);
      const low = raw[at(end)]!;
      for (let j = k; j <= end; j++) {
        const i = at(j);
        levels[i] = low + (raw[i]! - low) * (1 - flat * smooth(0.05, 0.4, steep[i]!));
      }
      k = end + 1;
    }
  }

  /** Nærmeste sted på vandløbet; null, når det er længere væk end `reach` meter eller uden for enderne. */
  near(x: number, z: number, reach: number): StreamHit | null {
    const u0 = this.axis === "x" ? x : z;
    const v = this.axis === "x" ? z : x;
    if (u0 < this.from - reach || u0 > this.to + reach) return null;
    const s0 = this.slopeAt(u0);
    const dv = v - this.centerAt(u0);
    if (Math.abs(dv) > reach * (1.2 + Math.abs(s0) * 1.6)) return null;
    // To skridt mod det punkt, hvor linjen ind til kurven står vinkelret på den.
    let u = u0 + (dv * s0) / (1 + s0 * s0);
    for (let k = 0; k < 2; k++) {
      const s = this.slopeAt(u);
      const r = v - this.centerAt(u);
      u += (u0 - u + r * s) / (1 + s * s);
    }
    u = Math.min(Math.max(u, this.from), this.to);
    const d = Math.hypot(u0 - u, v - this.centerAt(u));
    if (d > reach) return null;
    return { d, half: this.halfAt(u), level: this.levelAt(u + this.skew(u, x, z)), depth: this.read(this.depths, u), u, steep: this.steepAt(u) };
  }
}

/** Flodens midte (z) for hvert x. Den kommer fra klipperne i nordøst og løber ud gennem bjergene mod vest. */
const riverZ = (x: number) => 1500 * smooth(1000, -2500, x) + 88 * Math.sin(x / 190 + 0.6) + 46 * Math.sin(x / 113 + 2.1) + 120 * Math.sin(x / 520) - 60;
/** Halve bredder: smal og hurtig i klipperne, bred og rolig i engene. Vandet er aldrig over 20 m bredt. */
const riverHalf = (x: number) => Math.min(10, mix(3.3, 5.6 + 4 * noise(x / 170, 3.3, 8101), smooth(-1900, -500, x)) * (0.84 + 0.36 * noise(x / 17, 6.1, 8104)));

/** Skovsøen i syd: midten, middelradius og dybden. */
export const VALLEY_LAKE = { x: -350, z: -1420, r: 104, depth: 14 } as const;
/** Afstand til søens bred (negativ ude i vandet). */
export function lakeDistance(x: number, z: number): number {
  const dx = x - VALLEY_LAKE.x;
  const dz = z - VALLEY_LAKE.z;
  const a = Math.atan2(dz, dx);
  return Math.hypot(dx, dz) - (VALLEY_LAKE.r + 13 * Math.sin(2 * a + 1) + 8 * Math.sin(3 * a) + 4 * Math.sin(5 * a + 2));
}

/** Bækken fra søen til floden. */
const brookX = (z: number) => {
  const k = smooth(-1330, -1180, z);
  return VALLEY_LAKE.x + k * (62 * Math.sin(z / 140) + 34 * Math.sin(z / 71 + 1));
};

/** Dalbundens højde: falder jævnt mod vest. */
const valleyFloor = (x: number) => 14 + 14 * smooth(2500, -900, x) + 26 * smooth(-700, -2560, x);
/** Hvor langt mod nordøst punktet ligger (m langs diagonalen fra midten). */
export const northEast = (x: number, z: number) => (z - x) * Math.SQRT1_2;

/** Landet uden vandløb, landsby og veje. */
function land(x: number, z: number): number {
  const s = (riverZ(x + 8) - riverZ(x - 8)) / 16;
  const v = Math.abs(z - riverZ(x)) / Math.sqrt(1 + s * s);
  const broad = valleyNoise(x / 640, z / 640, 8110, 3);
  // Dalsiderne stiger blødt; skrænterne ligger ikke lige langt fra floden.
  let h = valleyFloor(x) + 92 * smooth(70, 1500, v + (broad - 0.5) * 420) * (0.45 + 1.05 * broad);
  // Bakker og små knolde; engene ved floden er næsten flade.
  h += (valleyNoise(x / 215, z / 215, 8120, 4) - 0.5) * (4 + 40 * smooth(60, 520, v));
  h += (valleyNoise(x / 34, z / 34, 8130, 2) - 0.5) * 2.6;
  const ne = northEast(x, z);
  if (ne > 900) {
    // Højlandets fod: landet stiger, og klippen bryder frem i rygge.
    h += 150 * smooth(1100, 3050, ne);
    const crag = smooth(1250, 2300, ne);
    const ridge = 1 - Math.abs(2 * valleyNoise(x / 260, z / 260, 8140, 3) - 1);
    h += crag * 46 * (smooth(0.7, 0.98, ridge) - 0.1) * smooth(9, 48, roadDistance(x, z));
  }
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > HALF - 420) {
    const wall = smooth(HALF - 300, HALF - 25, edge + (valleyNoise(x / 160, z / 160, 8150, 3) - 0.5) * 130);
    if (wall > 0) h += wall * (95 + 170 * (1 - Math.abs(2 * valleyNoise(x / 270, z / 270, 8160, 4) - 1)) + 60 * (valleyNoise(x / 85, z / 85, 8170, 3) - 0.5));
  }
  return h;
}

// ---------------------------------------------------------------- veje

type Point = readonly [x: number, z: number];

/** Bløde kurver gennem punkterne (Catmull-Rom) som en kæde af korte linjestykker. */
function curve(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(points.length - 1, i + 2)]!;
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 10));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const at = (c: 0 | 1) => 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t * t * t);
      out.push([at(0), at(1)]);
    }
  }
  out.push(points.at(-1)!);
  return out;
}

/**
 * Landsbyens eget koordinatsystem: `a` langs floden (mod øst, op ad strømmen), `b` væk fra floden, med torvet i (0, 0).
 * Broen ligger ud for torvet.
 */
const TOWN_X = 1790;
const TOWN_OFF = 62;
const TOWN = (() => {
  const s = (riverZ(TOWN_X + 6) - riverZ(TOWN_X - 6)) / 12;
  const l = Math.hypot(1, s);
  const b = { x: -s / l, z: 1 / l };
  return { x: TOWN_X + b.x * TOWN_OFF, z: riverZ(TOWN_X) + b.z * TOWN_OFF, a: { x: -1 / l, z: -s / l }, b };
})();
/** Fra landsbyens koordinater til verdens. */
export const townPoint = (a: number, b: number) => ({ x: TOWN.x + TOWN.a.x * a + TOWN.b.x * b, z: TOWN.z + TOWN.a.z * a + TOWN.b.z * b });
/** Drejningen, så en ting i landsbyen (dør mod lokal +z) vender mod retningen (a, b). */
const townFacing = (a: number, b: number) => Math.atan2(TOWN.a.x * a + TOWN.b.x * b, TOWN.a.z * a + TOWN.b.z * b);

/** Floddals torv. Her starter og genopstår man i dalen. */
export const FLODDAL = { x: TOWN.x, z: TOWN.z, flat: 100, blend: 190, plaza: 13 } as const;

const town = (a: number, b: number): Point => {
  const p = townPoint(a, b);
  return [p.x, p.z];
};
/** Et sted ved søen i retningen `angle` fra midten, `off` meter fra bredden. */
const lakeShore = (angle: number, off: number): Point => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const r = VALLEY_LAKE.r - lakeDistance(VALLEY_LAKE.x + c * VALLEY_LAKE.r, VALLEY_LAKE.z + s * VALLEY_LAKE.r) + off;
  return [VALLEY_LAKE.x + c * r, VALLEY_LAKE.z + s * r];
};
const along = (x: number, off: number): Point => [x, riverZ(x) + off];

/** Porten til Lindevang i passet mod vest. */
export const VALLEY_ARRIVAL = { x: 2212, z: Math.round(riverZ(2212) + 96) } as const;
export const VALLEY_EXIT = { x: VALLEY_ARRIVAL.x + 9, z: VALLEY_ARRIVAL.z } as const;
/** Hvor stien mod højlandet er spærret af et stenskred, indtil højlandet bygges. */
export const HIGHLAND_PASS = { x: -2140, z: 2165 } as const;

const cloister = ([e, n]: readonly [number, number]): Point => {
  const p = monasteryPoint(e, n);
  return [p.x, p.z];
};

/** Vejene: hovedvejen fra passet i vest over Floddal og op mod højlandet, vejen til søen og stikvejene i byen. */
export const VALLEY_ROADS: ReadonlyArray<{ id: string; half: number; points: readonly Point[] }> = [
  {
    id: "flodvejen",
    half: 1.7,
    points: curve([
      [VALLEY_EXIT.x + 4, VALLEY_EXIT.z], [VALLEY_ARRIVAL.x - 40, VALLEY_ARRIVAL.z + 4], along(2060, 84), along(1960, 70), town(-70, 6), town(0, 0),
      town(70, 4), along(1600, 58), along(1380, 74), along(1120, 52), along(860, 88), along(600, 60), along(330, 78), along(60, 56),
      along(-220, 84), along(-520, 62), along(-800, 96), along(-1060, 150), along(-1270, 260), along(-1420, 420), [-1500, 1790], [-1660, 1860], [-1760, 1990], [-1920, 2010], [-2010, 2120], [HIGHLAND_PASS.x - 14, HIGHLAND_PASS.z + 8],
    ]),
  },
  {
    id: "soestien",
    half: 1.3,
    points: curve([
      town(0, 0), town(0, -34), town(0, -TOWN_OFF), town(0, -92), town(24, -140), [1600, riverZ(1600) - 260], [1330, -420], [1040, -560], [760, -610], [470, -760], [210, -930], [60, -1130], [-70, -1240], [-170, -1310], lakeShore(0.72, 9),
    ]),
  },
  // Den gamle pilgrimssti rundt om søen og op til klosterruinen (monastery.ts).
  { id: "klosterstien", half: 1.1, points: curve([lakeShore(0.72, 9), lakeShore(0.36, 12), lakeShore(0.02, 12), lakeShore(-0.32, 24), lakeShore(-0.6, 44), lakeShore(-0.84, 62), ...MONASTERY_PATHS.front.map(cloister)]) },
  { id: "kirkegaardsstien", half: 0.6, points: curve(MONASTERY_PATHS.yard.map(cloister)) },
  { id: "moellevejen", half: 1.5, points: curve([town(0, 0), town(24, -14), town(45, -36), town(52, -45)]) },
  { id: "kirkestien", half: 1.4, points: curve([town(0, 0), town(20, 22), town(38, 36)]) },
  { id: "nordgaden", half: 1.4, points: curve([town(0, 0), town(-14, 28), town(-22, 56), town(-14, 76)]) },
];

const ROAD_CELL = 32;
/** Afstanden til vejene regnes kun så langt ud (m). */
const ROAD_REACH = 48;
type Segment = readonly [x: number, z: number, dx: number, dz: number, inv: number, half: number];
let roadCells: Map<number, Segment[]> | null = null;
const cellKey = (ix: number, iz: number) => (ix + 512) * 1024 + iz + 512;

/** Afstand (m) til den nærmeste vejs kant; negativ på vejen, højst {@link ROAD_REACH}. */
export function roadDistance(x: number, z: number): number {
  if (!roadCells) {
    roadCells = new Map();
    for (const { points, half } of VALLEY_ROADS)
      for (let i = 1; i < points.length; i++) {
        const [x1, z1] = points[i - 1]!;
        const [x2, z2] = points[i]!;
        const seg: Segment = [x1, z1, x2 - x1, z2 - z1, 1 / ((x2 - x1) ** 2 + (z2 - z1) ** 2 || 1), half];
        const r = ROAD_REACH + half;
        for (let ix = Math.floor((Math.min(x1, x2) - r) / ROAD_CELL); ix <= Math.floor((Math.max(x1, x2) + r) / ROAD_CELL); ix++)
          for (let iz = Math.floor((Math.min(z1, z2) - r) / ROAD_CELL); iz <= Math.floor((Math.max(z1, z2) + r) / ROAD_CELL); iz++) {
            const key = cellKey(ix, iz);
            const list = roadCells.get(key);
            if (list) list.push(seg);
            else roadCells.set(key, [seg]);
          }
      }
  }
  const list = roadCells.get(cellKey(Math.floor(x / ROAD_CELL), Math.floor(z / ROAD_CELL)));
  let best = ROAD_REACH;
  if (list)
    for (const [sx, sz, dx, dz, inv, half] of list) {
      const t = clamp01(((x - sx) * dx + (z - sz) * dz) * inv);
      const ex = x - sx - dx * t;
      const ez = z - sz - dz * t;
      best = Math.min(best, Math.sqrt(ex * ex + ez * ez) - half);
    }
  return best;
}

/** Afstand til brostenenes kant på Floddals torv (negativ på dem). */
export const plazaDistance = (x: number, z: number) => Math.hypot(x - TOWN.x, z - TOWN.z) - FLODDAL.plaza;

// ---------------------------------------------------------------- vand og terræn

interface Waters {
  river: Stream;
  brook: Stream;
  lake: number;
  town: number;
  /** Klosterets gulv. */
  monastery: number;
}
let cached: Waters | null = null;
/** Vandløbene og deres niveauer; regnes, første gang nogen spørger til dalen (ca. 10 ms). */
export function valleyWaters(): Waters {
  if (cached) return cached;
  // Ved Floddal er floden 16 m bred og dyb nok til møllehjulet.
  const nearTown = (x: number) => 1 - smooth(70, 190, Math.abs(x - TOWN_X));
  const river = new Stream(
    "x",
    -2330,
    HALF,
    riverZ,
    (x) => mix(riverHalf(x), 8, nearTown(x)),
    (x) => mix(0.55 + riverHalf(x) * (0.09 + 0.1 * noise(x / 60, 9.1, 8102)), 1.75, nearTown(x)),
  );
  river.settle(land, 1.7, true);
  let lake = Infinity;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const r = VALLEY_LAKE.r + 50;
    lake = Math.min(lake, land(VALLEY_LAKE.x + Math.cos(a) * r, VALLEY_LAKE.z + Math.sin(a) * r) - 0.8);
  }
  // Bækken ender midt i floden.
  let mouth = VALLEY_LAKE.z + 85;
  while (mouth < riverZ(brookX(mouth))) mouth += STEP;
  const brook = new Stream("z", VALLEY_LAKE.z + 85, mouth, brookX, (z) => 1.7 + 0.9 * noise(z / 40, 1.7, 8103), () => 0.6);
  const out = river.levelAt(brookX(mouth));
  brook.settle(land, 1, true, lake, out);
  cached = { river, brook, lake, town: river.levelAt(TOWN_X) + 2.4, monastery: land(MONASTERY.x, MONASTERY.z) + MONASTERY.lift };
  return cached;
}

/** Møllen: stuehusets midte, hjulets nav og retningen ud mod vandet. */
export const WATERMILL = (() => {
  const p = townPoint(56, -(TOWN_OFF - 8 - 2.2));
  return { x: p.x, z: p.z, rotY: townFacing(0, 1), wheel: { radius: 2.5, width: 1.5 } } as const;
})();

/**
 * Bunden i et punkt ude i vandløbet. Ved kanterne er den ujævn, så grusbanker og små odder stikker op, og
 * vandkanten ikke er en ren kurve. `calm` (0-1) jævner den ud, hvor noget er bygget.
 */
export function streamBed(s: StreamHit, x: number, z: number, calm = 0): number {
  const k = s.d / s.half;
  const bar = (noise(x / 6.5, z / 6.5, 8107) * 0.7 + noise(x / 2.9, z / 2.9, 8108) * 0.3 - 0.42) * smooth(0.45, 0.95, k) * (1 - calm) * (1 - s.steep);
  // I faldene er renden dybere, så jorden (der har 2 m mellem punkterne) ikke skærer op gennem vandet.
  const pit = 1.1 * s.steep * (1 - k ** 4);
  return s.level - 0.08 - s.depth * (1 - k * k) * (0.75 + 0.5 * noise(x / 11, z / 11, 8109)) + bar * Math.min(1.1, 0.35 + 0.5 * s.depth) - pit;
}

/** Skærer et vandløb ned i landet `h`. `widen` gør renden bredere (til det grove terræn langt væk). */
function carve(x: number, z: number, h: number, s: StreamHit, widen: number, dam: number, tight: number): number {
  const half = s.half + widen;
  if (s.d < half) {
    return Math.min(widen > 0 ? s.level - 0.08 - s.depth * (1 - (s.d / half) ** 2) - widen * 1.2 * s.steep : streamBed(s, x, z, tight), h);
  }
  const out = s.d - half;
  // Bredden er mindst 0,7 m over vandet, også hvor landet ellers falder.
  const top = h + Math.max(0, s.level + 0.7 - h) * (1 - smooth(18, 60, out)) * dam;
  // Nogle steder er brinken skåret skarpt, andre steder løber den fladt ud i en grusbanke.
  const lie = 0.55 + 1.5 * smooth(0.3, 0.75, noise(x / 23, z / 23, 8106));
  const reach = mix(Math.min(4.5 * lie + 1.5 * Math.max(0, top - s.level), 100), 3.2, tight);
  return mix(s.level - 0.08, top, smooth(0, reach, out));
}

/** Så langt fra et vandløb kan det forme landet (m). */
const CARVE_REACH = 130;

/**
 * Terrænets højde. `widen` bruges kun til at tegne det fjerne, grove terræn: floden må ikke forsvinde mellem
 * gitterets punkter. Kollision og alt andet bruger 0.
 */
export function valleyHeight(x: number, z: number, widen = 0): number {
  const w = valleyWaters();
  let h = land(x, z);

  const dTown = Math.hypot(x - TOWN.x, z - TOWN.z);
  if (dTown < FLODDAL.blend) h += (w.town - h) * (1 - smooth(FLODDAL.flat, FLODDAL.blend, dTown));
  h = monasteryGround(x, z, h, w.monastery);
  // Ankomsten i passet er et fladt stykke.
  const dGate = Math.hypot(x - VALLEY_ARRIVAL.x, z - VALLEY_ARRIVAL.z);
  if (dGate < 60) h += (land(VALLEY_ARRIVAL.x, VALLEY_ARRIVAL.z) - h) * (1 - smooth(14, 60, dGate));

  const dLake = Math.hypot(x - VALLEY_LAKE.x, z - VALLEY_LAKE.z) < 330 ? lakeDistance(x, z) : Infinity;
  if (dLake < 180) {
    if (dLake < widen) h = w.lake - 0.1 - VALLEY_LAKE.depth * smooth(0, 60, widen - dLake);
    else {
      const top = Math.max(h, w.lake + 0.6);
      h = mix(w.lake - 0.1, mix(top, h, smooth(70, 180, dLake)), smooth(0, 9 + 1.7 * Math.max(0, top - w.lake), dLake));
    }
  }

  const b = w.brook.near(x, z, CARVE_REACH);
  if (b && dLake > 0) h = carve(x, z, h, b, widen, 1, 0);
  const r = w.river.near(x, z, CARVE_REACH);
  if (r) {
    const dam = b ? smooth(b.half + widen + 1, b.half + widen + 12, b.d) : 1;
    // Ingen banker ved møllen og ved bækkens munding.
    const tight = Math.max(1 - smooth(9, 18, Math.hypot(x - WATERMILL.x, z - WATERMILL.z)), b ? 1 - smooth(b.half + 1, b.half + 7, b.d) : 0);
    h = carve(x, z, h, r, widen, dam, tight);
    // Bækkens munding holdes åben: ingen banke tværs over den.
    if (b && b.d < b.half && r.d < r.half + 6) h = Math.min(h, b.level - 0.1 - 0.45 * (1 - (b.d / b.half) ** 2));
  }
  // Vejene er trådt en smule ned i jorden.
  const road = roadDistance(x, z);
  if (road < 0.6 && !(r && r.d < r.half + 4)) h -= 0.12 * (1 - smooth(-0.8, 0.6, road)) * smooth(FLODDAL.plaza, FLODDAL.plaza + 6, dTown);
  return h;
}

/** Vandspejlets højde i et punkt, eller null på land. */
export function valleyWater(x: number, z: number): number | null {
  const w = valleyWaters();
  if (Math.hypot(x - VALLEY_LAKE.x, z - VALLEY_LAKE.z) < 160 && lakeDistance(x, z) < 1) return w.lake;
  const r = w.river.near(x, z, 14);
  if (r && r.d < r.half + 0.5) return r.level;
  const b = w.brook.near(x, z, 6);
  if (b && b.d < b.half + 0.3) return b.level;
  return null;
}

/** Afstand til nærmeste vandkant (m, negativ ude i vandet), højst `reach`. */
export function shoreDistance(x: number, z: number, reach = 60): number {
  const w = valleyWaters();
  let d = reach;
  if (Math.hypot(x - VALLEY_LAKE.x, z - VALLEY_LAKE.z) < 140 + reach) d = Math.min(d, lakeDistance(x, z));
  for (const s of [w.river, w.brook]) {
    const hit = s.near(x, z, reach + 12);
    if (hit) d = Math.min(d, hit.d - hit.half);
  }
  return d;
}

/** Hvor voldsomt det nærmeste vandløb falder ud for punktet (0 = roligt eller langt væk, 1 = fos). */
export function valleyRapids(x: number, z: number, reach = 20): number {
  const w = valleyWaters();
  let k = 0;
  for (const s of [w.river, w.brook]) {
    const hit = s.near(x, z, reach);
    if (hit) k = Math.max(k, s.steepAt(hit.u));
  }
  return k;
}

// ---------------------------------------------------------------- skov

/** Kornmarkerne ved møllen, i landsbyens koordinater (midte og halve mål). */
export const WHEAT_FIELDS = [
  { a: 132, b: 62, ha: 30, hb: 21 },
  { a: 138, b: 112, ha: 26, hb: 20 },
] as const;
/** Hvor meget kornmark der er i punktet (0-1). */
export function wheatAt(x: number, z: number): number {
  const dx = x - TOWN.x;
  const dz = z - TOWN.z;
  if (dx * dx + dz * dz > 210 ** 2) return 0;
  const a = dx * TOWN.a.x + dz * TOWN.a.z;
  const b = dx * TOWN.b.x + dz * TOWN.b.z;
  let k = 0;
  for (const f of WHEAT_FIELDS) k = Math.max(k, smooth(0, 1.2, f.ha - Math.abs(a - f.a)) * smooth(0, 1.2, f.hb - Math.abs(b - f.b)));
  return k;
}

/** Skovens tæthed (0 = åben eng, 1 = mørk, tung skov). Lysninger er huller i skoven. */
export function valleyForest(x: number, z: number): number {
  const dTown = Math.hypot(x - TOWN.x, z - TOWN.z);
  if (dTown < 120) return 0;
  const n = valleyNoise(x / 430, z / 430, 8200, 3) * 0.72 + valleyNoise(x / 105, z / 105, 8210, 2) * 0.28;
  const v = Math.abs(z - riverZ(x));
  const lake = Math.hypot(x - VALLEY_LAKE.x, z - VALLEY_LAKE.z);
  const ne = northEast(x, z);
  // Mest eng ved floden, tung skov om søen, tyndt mod højlandet.
  const bias = 0.085 - 0.085 * (1 - smooth(30, 260, v)) + 0.4 * (1 - smooth(210, 640, lake)) - 0.1 * smooth(1300, 2300, ne);
  const glade = smooth(0.62, 0.71, valleyNoise(x / 74, z / 62, 8220, 2));
  let f = smooth(0.41, 0.62, n + bias) * (1 - 0.92 * glade);
  f *= smooth(120, 260, dTown) * monasteryForest(x, z);
  f *= 0.2 + 0.8 * smooth(1, 9, roadDistance(x, z));
  if (f > 0 && Math.max(Math.abs(x), Math.abs(z)) > HALF - 240) f *= 1 - smooth(HALF - 240, HALF - 90, Math.max(Math.abs(x), Math.abs(z)));
  return f;
}

export const VALLEY_TREES = ["oak", "beech", "willow", "spruce", "pine"] as const;
export type ValleyTree = (typeof VALLEY_TREES)[number];

/** Træet på en plads: hængepil ved vandet, ellers eg og bøg i lunde med spredt gran og fyr; nåletræer mod højlandet. */
function species(x: number, z: number, shore: number, forest: number, roll: number): ValleyTree {
  // Pilen vil have roligt vand; ved fossen står de samme træer som i skoven.
  if (shore < 17 && roll < 0.72 && valleyRapids(x, z, 30) < 0.15) return "willow";
  const needles = 0.05 + 0.62 * smooth(1250, 2150, northEast(x, z)) + 0.12 * smooth(0.75, 1, forest) * smooth(0.5, 0.65, valleyNoise(x / 90, z / 90, 8230, 2));
  const pick = hash2(Math.round(x * 8), Math.round(z * 8), 8231);
  if (pick < needles) return hash2(Math.round(x * 8), Math.round(z * 8), 8232) < 0.55 ? "spruce" : "pine";
  return valleyNoise(x / 240, z / 240, 8240, 2) + (pick - 0.5) * 0.34 > 0.5 ? "beech" : "oak";
}

/** Skala: mindste og spredning. Enkelte træer (GIANT) bliver gamle kæmper; kollisionen følger skalaen. */
const GIANT = 0.55;
const SIZE: Record<ValleyTree, readonly [number, number]> = { oak: [1.45, 0.8], beech: [1.5, 0.7], willow: [1.25, 0.5], spruce: [1.25, 0.8], pine: [1.35, 0.6] };
/** Pladser på hver led i et felt (7,1 m mellem træerne). */
const SPOTS = 9;

/**
 * Højden for en kampesten med radius `r`, så den også på en skrænt ligger nede i jorden hele vejen rundt; null, hvis
 * den ville rage ud over en kant. `wedged`: stenen er kilet ned i en stejl brink og ligger meget dybere.
 */
function rockSeat(x: number, z: number, r: number, wedged = false): number | null {
  const y = valleyHeight(x, z);
  let low = 0;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    low = Math.max(low, y - valleyHeight(x + Math.cos(a) * r * 1.1, z + Math.sin(a) * r * 1.1));
  }
  // Stenen læner sig med skrænten (valleyRocks.ts), så kun en del af faldet skal hentes ved at synke.
  const sink = Math.max(0, low * 0.5 - 0.12 * r);
  if (wedged) return low > 1.5 * r ? null : y - Math.max(0, low * 0.7 - 0.2 * r);
  return low > 0.8 * r ? null : y - sink;
}

/** Træer og sten i felt (tx, tz). Samme felt giver altid det samme. */
export function valleyTile(tx: number, tz: number): Prop[] {
  const out: Prop[] = [];
  const cell = VALLEY_TILE / SPOTS;
  const limit = HALF - 60;
  for (let j = 0; j < SPOTS; j++)
    for (let i = 0; i < SPOTS; i++) {
      const gx = tx * SPOTS + i;
      const gz = tz * SPOTS + j;
      const x = (gx + 0.08 + 0.84 * hash2(gx, gz, 8300)) * cell;
      const z = (gz + 0.08 + 0.84 * hash2(gx, gz, 8301)) * cell;
      if (Math.abs(x) > limit || Math.abs(z) > limit) continue;
      const dTown = Math.hypot(x - TOWN.x, z - TOWN.z);
      if (dTown < FLODDAL.flat - 6) continue;
      const road = roadDistance(x, z);
      if (road < 1.3 || wheatAt(x, z) > 0 || monasteryDistance(x, z) < 11) continue;
      const shore = shoreDistance(x, z, 40);
      if (Math.hypot(x - VALLEY_ARRIVAL.x, z - VALLEY_ARRIVAL.z) < 16 || Math.hypot(x - HIGHLAND_PASS.x, z - HIGHLAND_PASS.z) < 16) continue;
      const forest = valleyForest(x, z);
      const roll = hash2(gx, gz, 8302);
      const bank = shore > 1.6 && shore < 15 ? 0.2 : 0;
      const chance = shore < 1.6 ? 0 : Math.max(0.022 + 0.84 * forest, bank);
      const kind = hash2(gx, gz, 8303);
      const rotY = hash2(gx, gz, 8304) * Math.PI * 2;
      const size = hash2(gx, gz, 8305);
      if (roll < chance) {
        const y = valleyHeight(x, z);
        if (Math.abs(valleyHeight(x + 1.5, z) - y) + Math.abs(valleyHeight(x, z + 1.5) - y) > 1.7) continue;
        const sp = species(x, z, shore, forest, kind);
        const [base, spread] = SIZE[sp];
        out.push({ kind: "tree", x, y, z, rotY, scale: base + spread * size + GIANT * size ** 14, species: sp });
        continue;
      }
      // Sten: få i engene, flere ved vandkanten og mange mod højlandet.
      const rapids = shore < 3 ? valleyRapids(x, z) : 0;
      const rocks = 0.008 + (shore > -8 && shore < 3 ? 0.15 * rapids : 0) + 0.22 * smooth(1300, 2200, northEast(x, z)) + (shore > -1.4 && shore < 2.5 ? 0.12 : 0);
      if (kind < rocks) {
        const big = smooth(1500, 2300, northEast(x, z));
        const y = valleyHeight(x, z);
        // På en stejl skrænt ville stenen hænge ud i luften.
        if (Math.abs(valleyHeight(x + 2, z) - y) + Math.abs(valleyHeight(x, z + 2) - y) > 1.9 + 2 * rapids) continue;
        const scale = 0.5 + size * (0.9 + 2.2 * big * (shore < 3 ? 0.45 : 1)) + 0.35 * rapids;
        const seat = rockSeat(x, z, ROCK_RADIUS * scale);
        if (seat !== null) out.push({ kind: "rock", x, y: seat, z, rotY, scale });
      }
    }
  // Kampesten i fossen: de ligger tættest, hvor vandet falder mest, og det løber udenom dem.
  const { river, brook } = valleyWaters();
  const [x0, z0] = [tx * VALLEY_TILE, tz * VALLEY_TILE];
  for (const s of [river, brook]) {
    const start = s.axis === "x" ? x0 : z0;
    for (let k = Math.ceil(start / 2); k * 2 < start + VALLEY_TILE; k++) {
      const u = k * 2;
      if (u < s.from || u > s.to) continue;
      const rapids = s.steepAt(u);
      if (hash2(k, 1, 8310) > 1.1 * rapids) continue;
      const p = s.point(u);
      const slope = s.slopeAt(u);
      const l = Math.hypot(1, slope);
      const lie = hash2(k, 2, 8310) * 2 - 1;
      // Flest ude ved siderne.
      const off = Math.sign(lie) * Math.abs(lie) ** 0.5 * (s.halfAt(u) + 0.9);
      const x = p.x + (s.axis === "x" ? -slope : 1) * (off / l);
      const z = p.z + (s.axis === "x" ? 1 : -slope) * (off / l);
      if (x < x0 || z < z0 || x >= x0 + VALLEY_TILE || z >= z0 + VALLEY_TILE || roadDistance(x, z) < 2.5) continue;
      const scale = (s === river ? 0.75 : 0.5) + hash2(k, 4, 8310) ** 2 * (s === river ? 1.5 : 0.8);
      const r = ROCK_RADIUS * scale;
      // Midt i et fald ville vandet falde væk under stenen; dér ligger stenene kun kilet ned i brinkerne.
      const falling = Math.abs(s.levelAt(u - r - 1) - s.levelAt(u + r + 1)) > 0.5 * r;
      if (falling && Math.abs(off) < s.halfAt(u) * 0.8) continue;
      const seat = rockSeat(x, z, r, falling);
      if (seat === null) continue;
      // I høllen når stenen altid op gennem vandet; foden skjules af det.
      const y = falling ? seat : Math.max(seat, (valleyWater(x, z) ?? -Infinity) - 0.45 * r);
      out.push({ kind: "rock", x, y, z, rotY: hash2(k, 3, 8310) * 6.28, scale });
    }
  }
  return out;
}

// ---------------------------------------------------------------- Floddal

const block = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rotY: number, part: string): Prop => ({ kind: "block", x, y, z, rotY, sx, sy, sz, part });

/** Broen ud for torvet: midten, længden og bredden. Man går lige over; den ligger i højde med bredderne. */
export const FLODDAL_BRIDGE = (() => {
  const p = townPoint(0, -TOWN_OFF);
  return { x: p.x, z: p.z, rotY: townFacing(0, 1), length: 30, width: 3.8 } as const;
})();
/** Badebroen ved søen. */
export const LAKE_JETTY = (() => {
  const from = VALLEY_ROADS[1]!.points.at(-1)!;
  const a = Math.atan2(VALLEY_LAKE.x - from[0], VALLEY_LAKE.z - from[1]);
  // Broen begynder ved bredden, hvor stien ender.
  let t = 0;
  while (lakeDistance(from[0] + Math.sin(a) * t, from[1] + Math.cos(a) * t) > 0 && t < 60) t += 0.5;
  const mid = t + 4.5;
  return { x: from[0] + Math.sin(a) * mid, z: from[1] + Math.cos(a) * mid, rotY: a, length: 13, width: 2.2 } as const;
})();

/** Husene i Floddal: model, plads (a langs floden, b væk fra den) og hvad døren vender mod. */
const HOUSES: ReadonlyArray<readonly [VillageModel, number, number, number, number]> = [
  // Laugshuset med sin sidefløj for enden af torvet, og smedjen ved vejen ind fra vest.
  ["guildhall", -7, 27, 0.12, -1],
  ["blacksmith", -31, -13, 0.25, 1],
  ["church", 47, 43, -0.8, -0.65],
  // Boligerne.
  ["home_b", 26, 7, -0.15, -1],
  ["home_a", -27, 17, 0.8, -0.7],
  ["home_c", 21, -23, -0.7, 0.7],
  ["home_a", -52, -9, 0.1, 1],
  ["home_c", -36, 47, 0.85, -0.3],
  ["home_b", 1, 63, -0.9, 0.25],
  ["home_a", 50, 13, -0.2, -1],
];

/** Småting: model, plads og drejning. */
const THINGS: ReadonlyArray<readonly [VillageModel, number, number, number]> = [
  ["well", 6, 3, 0.4],
  ["market", -13, -9, 0],
  // Smedjen.
  ["weaponrack", -26, -7.2, 0.3], ["bucket", -34.5, -8, 0], ["barrel", -36, -9, 0.6], ["lumber", -39, -14, 1.5], ["crate", -25.8, -14, 0.4],
  // Møllen: sække med mel, tønder og vognen, der henter dem.
  ["sack", 50.5, -46.4, 0.2], ["sack", 51.1, -45.9, 1.3], ["sack", 50.3, -45.6, 2.4], ["sack", 61, -45.8, 0.9], ["sack", 61.6, -46.5, 2.2], ["barrel", 62.4, -45.4, 0], ["crate", 49.6, -47.6, 0.5], ["wheelbarrow", 45, -41, 0.7],
  // Ved husene.
  ["barrel", 30.5, 3.5, 1], ["crate_small", 31.4, 4.4, 0.3], ["bucket", -23.5, 13, 0], ["lumber", 26, -27, 0.9], ["barrel", -48.4, -5.6, 0.2], ["wheelbarrow", -40, 40, 2.1], ["crate", 5.5, 58, 0.7], ["barrel", 54, 9, 0.2],
  ["crate", -3.2, 20.4, 0.3], ["barrel", -11.4, 20, 0.7], ["target", -52, 28, 0.8], ["target", -56, 32, 0.8],
];

/** Hegn: fra, til (landsbyens koordinater). Om kirkegården, haverne og kornmarken. */
const FENCES: ReadonlyArray<readonly [number, number, number, number]> = [
  [58, 30, 76, 47], [76, 47, 60, 66], [60, 66, 43, 62], [-60, -16, -43, -17], [-60, -16, -61, 1], [-46, 56, -28, 58], [104, 38, 157, 38], [99, 43, 99, 82],
];

/** Lygterne i Floddal og på vejen (a, b). */
const LANTERNS: ReadonlyArray<readonly [number, number]> = [
  [-11, 8], [12, -8], [9, 14], [-15, -16], [3.6, -42], [-3.6, -82], [40, -28], [49, -40], [24, 18], [35, 30], [-17, 36], [-24, 60], [-44, 3], [-74, 10], [74, 9], [15, -14],
];

/** Store, gamle træer i byen (a, b). */
const TOWN_TREES: ReadonlyArray<readonly [ValleyTree, number, number, number]> = [
  ["oak", -3, -20, 2.1], ["oak", 65, 52, 1.35], ["beech", -47, 30, 1.8], ["beech", 38, 72, 1.7], ["willow", 24, -45.5, 1.5], ["willow", -24, -46, 1.6], ["willow", -48, -45, 1.4], ["willow", 84, -46, 1.6], ["willow", 14, -79, 1.5], ["willow", -36, -80, 1.6], ["oak", -72, 40, 2], ["oak", 20, 86, 1.8],
];

/** Dalens faste ting: Floddal, broerne, møllen og stenskreddet på stien mod højlandet. Skoven ligger i felterne. */
export function generateValleyLayout(): Prop[] {
  const w = valleyWaters();
  const props: Prop[] = [];
  const at = (a: number, b: number) => {
    const p = townPoint(a, b);
    return { x: p.x, y: valleyHeight(p.x, p.z), z: p.z };
  };
  const floor = (a: number, b: number) => ({ ...at(a, b), y: w.town });
  for (const [model, a, b, fa, fb] of HOUSES) props.push({ kind: "village", model, ...floor(a, b), rotY: townFacing(fa, fb) });
  props.push({ kind: "village", model: "guildwing", ...floor(-15.4, 28.6), rotY: townFacing(0.12, -1) });
  props.push({ kind: "village", model: "watermill", x: WATERMILL.x, y: w.town, z: WATERMILL.z, rotY: WATERMILL.rotY });
  for (const [model, a, b, r] of THINGS) props.push({ kind: "village", model, ...at(a, b), rotY: townFacing(0, 1) + r });
  for (const [a1, b1, a2, b2] of FENCES) {
    // Et fag er 5,75 m langs sin egen z-akse.
    const n = Math.max(1, Math.round(Math.hypot(a2 - a1, b2 - b1) / 5.75));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      props.push({ kind: "village", model: "fence", ...at(mix(a1, a2, t), mix(b1, b2, t)), rotY: townFacing(a2 - a1, b2 - b1) });
    }
  }
  for (const [sp, a, b, scale] of TOWN_TREES) props.push({ kind: "tree", ...at(a, b), rotY: a, scale, species: sp });
  for (const [a, b] of LANTERNS) props.push({ kind: "torch", ...at(a, b), rotY: townFacing(-a, -b), lit: true });

  // Møllens grundmur går ned i floden, så huset står på den stejle bred.
  const mill = WATERMILL;
  props.push(block(mill.x, w.town - 4, mill.z, 6.1, 4, 6.1, mill.rotY, "mill_base"));
  // Hjulet er en kasse for figurerne, så man ikke svømmer gennem det.
  const hub = millWheel();
  props.push(block(hub.x, hub.y - hub.radius, hub.z, hub.radius * 2, hub.radius * 2, hub.width + 0.3, mill.rotY, "mill_wheel"));

  const plank = (b: { x: number; z: number; rotY: number; length: number; width: number }, y: number, part: string, rails: boolean) => {
    props.push(block(b.x, y - 0.35, b.z, b.width, 0.35, b.length, b.rotY, `${part}_deck`));
    if (!rails) return;
    for (const side of [-1, 1]) {
      const off = side * (b.width / 2 - 0.1);
      props.push(block(b.x + Math.cos(b.rotY) * off, y, b.z - Math.sin(b.rotY) * off, 0.16, 1.05, b.length - 2, b.rotY, `${part}_rail`));
    }
  };
  props.push(...monasteryProps(valleyHeight, w.monastery));

  plank(FLODDAL_BRIDGE, w.town + 0.12, "bridge", true);
  plank(LAKE_JETTY, w.lake + 0.55, "jetty", false);

  // Stenskreddet, der lukker stien mod højlandet.
  const rng = createRng(8400);
  const slide = (x: number, z: number, rotY: number, scale: number) => props.push({ kind: "rock", x, y: rockSeat(x, z, ROCK_RADIUS * scale) ?? valleyHeight(x, z), z, rotY, scale });
  const [ex, ez] = [HIGHLAND_PASS.x, HIGHLAND_PASS.z];
  for (let i = 0; i < 26; i++) {
    const off = (i / 25 - 0.5) * 34;
    const x = ex - 9 + off * 0.75 + (rng() - 0.5) * 3;
    const z = ez + 9 + off * 0.75 + (rng() - 0.5) * 3;
    slide(x, z, rng() * 6.28, 1.7 + rng() * 1.7);
  }
  // Løse blokke foran og bagved, så det ligner et skred og ikke en mur.
  for (let i = 0; i < 24; i++) {
    const off = (rng() + rng() - 1) * 16;
    const out = (rng() + rng() - 1) * 13;
    const x = ex - 9 + (off - out) * 0.75;
    const z = ez + 9 + (off + out) * 0.75;
    slide(x, z, rng() * 6.28, 0.5 + rng() ** 2 * 1.8);
  }
  return props;
}

/** Møllehjulets nav og mål i verden. Hjulet hænger på møllens gavl mod floden og når ned i vandet. */
export function millWheel() {
  const { radius, width } = WATERMILL.wheel;
  const out = 3.05 + 0.35 + width / 2;
  const x = WATERMILL.x - Math.sin(WATERMILL.rotY) * out;
  const z = WATERMILL.z - Math.cos(WATERMILL.rotY) * out;
  const level = valleyWater(x, z) ?? valleyWaters().town - 2.4;
  return { x, y: level + radius - 0.65, z, radius, width, rotY: WATERMILL.rotY, level };
}
