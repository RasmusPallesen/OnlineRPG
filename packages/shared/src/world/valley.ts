import { BANK_HOUSE } from "./bankHouse";
import { createRng, hash2 } from "./random";
import { ROCK_RADIUS, type Prop } from "./layout";
import { FORT, FORT_PATH, fortBoxes, fortGround, fortYard } from "./fort";
import { MONASTERY, MONASTERY_PATHS, monasteryDistance, monasteryForest, monasteryGround, monasteryPoint, monasteryProps, monasteryStair, monasterySunk } from "./monastery";
import { CAMP_LAMPS, CAMP_PLACED, CAMP_THINGS, CAMP_TREES, TRADE_CAMP, TRADE_CAMP_CLEAR, TRADE_CAMP_PATH, campFacing, campPoint, tradeCampDistance, tradeCampYard } from "./tradeCamp";
import { GOBLIN_FIRES, GOBLIN_SITES, GOBLIN_THINGS, TRADE_ROAD, goblinCleared } from "./goblins";
import { ORC_FIRES, ORC_SITES, ORC_THINGS, orcCleared } from "./orcs";
import { BARNS, BUILDINGS, FARM_PAD, FENCES, FIELDS, LAMPS, MILL_SPOT, PLACED, SQUARE, STREETS, THINGS, TREES, buildingBoxes, fieldEdge, squareDistance, type Crop, type Spot, type Street, type TownBuilding } from "./floddal";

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
export function roadCurve(points: readonly Point[]): Point[] {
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
export const townFacing = (a: number, b: number) => Math.atan2(TOWN.a.x * a + TOWN.b.x * b, TOWN.a.z * a + TOWN.b.z * b);

/** Fra verdens koordinater til landsbyens. */
export function toTown(x: number, z: number): Spot {
  const dx = x - TOWN.x;
  const dz = z - TOWN.z;
  return [dx * TOWN.a.x + dz * TOWN.a.z, dx * TOWN.b.x + dz * TOWN.b.z];
}

/** Floddals torv med brønden i midten. */
export const FLODDAL = { x: TOWN.x, z: TOWN.z, flat: 100, blend: 190, plaza: SQUARE.hb } as const;
/** Her starter og genopstår man i dalen: på torvet mellem broen og brønden. */
export const FLODDAL_SPAWN = townPoint(0, -9);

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

/** Vejene: hovedvejen fra passet i vest gennem Floddals Storgade og op mod højlandet, vejen til søen og byens gader. */
export const VALLEY_ROADS: ReadonlyArray<{ id: string; half: number; points: readonly Point[] }> = [
  {
    id: "flodvejen",
    half: 1.7,
    points: [
      ...roadCurve([[VALLEY_EXIT.x + 4, VALLEY_EXIT.z], [VALLEY_ARRIVAL.x - 40, VALLEY_ARRIVAL.z + 4], along(2060, 84), along(1960, 70), town(-124, 14), town(-98, 0)]),
      // Storgade er helt lige.
      ...roadCurve([
        town(98, 0), town(126, 9), along(1600, 58), along(1380, 74), along(1120, 52), along(860, 88), along(600, 60), along(330, 78), along(60, 56),
        along(-220, 84), along(-520, 62), along(-800, 96), along(-1060, 150), along(-1270, 260), along(-1420, 420), [-1500, 1790], [-1660, 1860], [-1760, 1990], [-1920, 2010], [-2010, 2120], [HIGHLAND_PASS.x - 14, HIGHLAND_PASS.z + 8],
      ]),
    ],
  },
  {
    id: "soestien",
    half: 1.3,
    points: [
      town(0, 0), town(0, -47),
      ...roadCurve([town(0, -78), town(3, -92), town(24, -140), [1600, riverZ(1600) - 260], [1330, -420], [1040, -560], [760, -610], [470, -760], [210, -930], [60, -1130], [-70, -1240], [-170, -1310], lakeShore(0.72, 9)]),
    ],
  },
  // Den gamle pilgrimssti rundt om søen og op til klosterruinen (monastery.ts).
  { id: "klosterstien", half: 1.1, points: roadCurve([lakeShore(0.72, 9), lakeShore(0.36, 12), lakeShore(0.02, 12), lakeShore(-0.32, 24), lakeShore(-0.6, 44), lakeShore(-0.84, 62), ...MONASTERY_PATHS.front.map(cloister)]) },
  { id: "kirkegaardsstien", half: 0.6, points: roadCurve(MONASTERY_PATHS.yard.map(cloister)) },
  { id: "lejrstien", half: 1.4, points: TRADE_CAMP_PATH },
  // Orkernes sti op til Jernborgen (fort.ts).
  { id: "jernstien", half: 1.5, points: roadCurve(FORT_PATH) },
  // Handelsvejen mod nordvest, som Barnas-goblinerne har sat sig på (goblins.ts).
  { id: "handelsvejen", half: 1.6, points: roadCurve([town(99, 138), town(103, 158), ...TRADE_ROAD]) },
  ...STREETS.map((s) => ({ id: s.id, half: s.half, points: s.points.map(([a, b]) => town(a, b)) })),
];

/** Afstand (m) til kanten af den nærmeste gade med den belægning, i landsbyens koordinater. */
function streetDistance(paving: Street["paving"], a: number, b: number): number {
  let best = Infinity;
  for (const s of STREETS) {
    if (s.paving !== paving) continue;
    for (let i = 1; i < s.points.length; i++) {
      const [a1, b1] = s.points[i - 1]!;
      const [da, db] = [s.points[i]![0] - a1, s.points[i]![1] - b1];
      const t = clamp01(((a - a1) * da + (b - b1) * db) / (da * da + db * db));
      best = Math.min(best, Math.hypot(a - a1 - da * t, b - b1 - db * t) - s.half);
    }
  }
  return best;
}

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

/** Afstand til brostenenes kant på Floddals torv og de brolagte gader (negativ på dem). */
export function plazaDistance(x: number, z: number): number {
  const far = Math.hypot(x - TOWN.x, z - TOWN.z);
  if (far > 130) return far - 100;
  const [a, b] = toTown(x, z);
  return Math.min(squareDistance(a, b), streetDistance("cobble", a, b));
}

/** Afstand til grusets kant (negativ på det): byens sidegader, markvejene, hovedvejen lige uden for byen og Karavanepladsen. */
export function gravelDistance(x: number, z: number): number {
  const far = Math.hypot(x - TOWN.x, z - TOWN.z);
  if (far > 330) return Math.min(48, tradeCampYard(x, z), fortYard(x, z));
  const [a, b] = toTown(x, z);
  const street = streetDistance("gravel", a, b);
  return far > 285 ? street : Math.min(street, roadDistance(x, z) + 5 * smooth(230, 280, far));
}

// ---------------------------------------------------------------- vand og terræn

interface Waters {
  river: Stream;
  brook: Stream;
  lake: number;
  town: number;
  /** Klosterets gulv. */
  monastery: number;
  /** Den jævnede grund under Jernborgen. */
  fort: number;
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
  cached = { river, brook, lake, town: river.levelAt(TOWN_X) + 2.4, monastery: land(MONASTERY.x, MONASTERY.z) + MONASTERY.lift, fort: land(FORT.x, FORT.z) };
  return cached;
}

/** Møllen: stuehusets midte, hjulets nav og retningen ud mod vandet. */
export const WATERMILL = (() => {
  const p = townPoint(...MILL_SPOT);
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

/** Ladernes jævnede gårdspladser. Højden er landets i midten. */
let pads: Array<{ x: number; z: number; y: number }> | null = null;
function farmPads() {
  return (pads ??= BARNS.map((f) => {
    const p = townPoint(f.a, f.b);
    return { ...p, y: townLand(p.x, p.z) };
  }));
}
/** Landet med byens jævne flade. */
function townLand(x: number, z: number): number {
  const h = land(x, z);
  const d = Math.hypot(x - TOWN.x, z - TOWN.z);
  return d < FLODDAL.blend ? h + (valleyWaters().town - h) * (1 - smooth(FLODDAL.flat, FLODDAL.blend, d)) : h;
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
  let h = townLand(x, z);
  const dTown = Math.hypot(x - TOWN.x, z - TOWN.z);
  if (dTown < 330)
    for (const p of farmPads()) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < FARM_PAD.blend) h += (p.y - h) * (1 - smooth(FARM_PAD.flat, FARM_PAD.blend, d));
    }
  h = fortGround(x, z, monasteryGround(x, z, h, w.monastery), w.fort);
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
    const tight = Math.max(1 - smooth(9, 18, Math.hypot(x - WATERMILL.x, z - WATERMILL.z)), 0.8 * (1 - smooth(55, 90, dTown)), b ? 1 - smooth(b.half + 1, b.half + 7, b.d) : 0);
    h = carve(x, z, h, r, widen, dam, tight);
    // Bækkens munding holdes åben: ingen banke tværs over den.
    if (b && b.d < b.half && r.d < r.half + 6) h = Math.min(h, b.level - 0.1 - 0.45 * (1 - (b.d / b.half) ** 2));
  }
  // Vejene er trådt en smule ned i jorden.
  const road = roadDistance(x, z);
  if (road < 0.6 && !(r && r.d < r.half + 4)) h -= 0.12 * (1 - smooth(-0.8, 0.6, road)) * smooth(88, 104, dTown);
  return h;
}

/** Dér, hvor man står: terrænet, og nede på trappen under klosteret. */
export const valleyStand = (x: number, z: number) => valleyHeight(x, z) - monasteryStair(x, z);
/** Terrænet, som kollisionens gitter ser det: sænket under gulvet omkring trappen (se {@link monasterySunk}). */
export const valleyBed = (x: number, z: number) => valleyHeight(x, z) - monasterySunk(x, z);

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

/** Det længste, en mark, en lade eller en gårdsvej ligger fra torvet (m). */
const FARM_REACH = 340;
/** Den nærmeste mark, dens afgrøde og afstanden til dens kant (m, negativ inde i den); null langt fra dem alle. */
export function nearField(x: number, z: number): { crop: Crop; edge: number } | null {
  if ((x - TOWN.x) ** 2 + (z - TOWN.z) ** 2 > FARM_REACH ** 2) return null;
  const [a, b] = toTown(x, z);
  let best: { crop: Crop; edge: number } | null = null;
  for (const f of FIELDS) {
    const edge = fieldEdge(f, a, b);
    if (!best || edge < best.edge) best = { crop: f.crop, edge };
  }
  return best;
}
/** Marken i punktet: afgrøden, og hvor langt inde i den man er (m); null uden for markerne. */
export function fieldAt(x: number, z: number): { crop: Crop; inside: number } | null {
  const f = nearField(x, z);
  return f && f.edge < 0 ? { crop: f.crop, inside: -f.edge } : null;
}
/** Afstand til det dyrkede land: marker og gårdspladser (m, 0 inde på det). */
export function farmDistance(x: number, z: number): number {
  const far = Math.hypot(x - TOWN.x, z - TOWN.z);
  if (far > FARM_REACH) return far - FARM_REACH + 30;
  const [a, b] = toTown(x, z);
  let d = Infinity;
  for (const f of FIELDS) d = Math.min(d, fieldEdge(f, a, b));
  for (const f of BARNS) d = Math.min(d, Math.hypot(a - f.a, b - f.b) - 24);
  return Math.max(0, d);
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
  if (f > 0) f *= smooth(5, 26, farmDistance(x, z));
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

/**
 * Skovens alder (0 = almindelig skov, 1 = gammel skov). I gammel skov står der længere mellem træerne, en del af dem
 * er meget gamle, og imellem dem gror der unge træer.
 */
export function valleyForestAge(x: number, z: number, forest = valleyForest(x, z)): number {
  if (forest < 0.3) return 0;
  return smooth(0.3, 0.5, forest) * smooth(0.54, 0.62, valleyNoise(x / 210, z / 210, 8250, 2));
}

/** Skala: mindste og spredning, for almindelige og for gamle træer; kollisionen følger med (trunkRadius). */
const SIZE: Record<ValleyTree, readonly [number, number]> = { oak: [0.95, 1.5], beech: [1, 1.4], willow: [0.9, 0.95], spruce: [0.7, 1.55], pine: [0.95, 1.2] };
const OLD_SIZE: Record<ValleyTree, readonly [number, number]> = { oak: [2.2, 0.9], beech: [2.3, 0.8], willow: [1.7, 0.5], spruce: [2.4, 0.9], pine: [2.2, 0.7] };
/** Hvor tit et træ er gammelt: i almindelig skov og på engene, og hvor meget oftere i den gamle skov. */
const OLD_CHANCE = [0.014, 0.2] as const;
/** Pladser på hver led i et felt (7,1 m mellem træerne). */
const SPOTS = 9;

/**
 * Højden for en kampesten med radius `r`, så den også på en skrænt ligger nede i jorden hele vejen rundt; null, hvis
 * den ville rage ud over en kant. `wedged`: stenen er kilet ned i en stejl brink og ligger meget dybere.
 */
export function rockSeat(x: number, z: number, r: number, wedged = false, height: (x: number, z: number) => number = valleyHeight): number | null {
  const y = height(x, z);
  let low = 0;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    low = Math.max(low, y - height(x + Math.cos(a) * r * 1.1, z + Math.sin(a) * r * 1.1));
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
      if (road < 1.3 || farmDistance(x, z) < 5 || monasteryDistance(x, z) < 11 || tradeCampDistance(x, z) < TRADE_CAMP_CLEAR || orcCleared(x, z) || goblinCleared(x, z)) continue;
      const shore = shoreDistance(x, z, 40);
      if (Math.hypot(x - VALLEY_ARRIVAL.x, z - VALLEY_ARRIVAL.z) < 16 || Math.hypot(x - HIGHLAND_PASS.x, z - HIGHLAND_PASS.z) < 16) continue;
      const forest = valleyForest(x, z);
      const age = valleyForestAge(x, z, forest);
      const roll = hash2(gx, gz, 8302);
      const bank = shore > 1.6 && shore < 15 ? 0.2 : 0;
      const chance = shore < 1.6 ? 0 : Math.max(0.022 + 0.84 * forest * (1 - 0.35 * age), bank);
      const kind = hash2(gx, gz, 8303);
      const rotY = hash2(gx, gz, 8304) * Math.PI * 2;
      const size = hash2(gx, gz, 8305);
      if (roll < chance) {
        const y = valleyHeight(x, z);
        const steep = Math.abs(valleyHeight(x + 1.5, z) - y) + Math.abs(valleyHeight(x, z + 1.5) - y);
        if (steep > 1.7) continue;
        const sp = species(x, z, shore, forest, kind);
        // De tykke stammer holder sig fra veje, vand, byggeri og stejle skrænter.
        // Frøet (8308) er valgt, så ingen af dem står oven i et dyrs plads (wildlife.test.ts).
        const room = steep < 1.1 && road > 4 && shore > 3 && monasteryDistance(x, z) > 20 && tradeCampDistance(x, z) > TRADE_CAMP_CLEAR + 6;
        if (room && hash2(gx, gz, 8308) < OLD_CHANCE[0] + OLD_CHANCE[1] * age) {
          const [base, spread] = OLD_SIZE[sp];
          out.push({ kind: "tree", x, y, z, rotY, scale: base + spread * size, species: sp, old: true });
          continue;
        }
        const [base, spread] = SIZE[sp];
        const young = hash2(gx, gz, 8307) < 0.45 * age ? 0.65 : 1;
        out.push({ kind: "tree", x, y, z, rotY, scale: (base + spread * size) * young, species: sp });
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

/** Et sted i Floddal eller ved markerne: på jorden, med drejningen, så forsiden vender mod (fa, fb). */
export function townPlace(a: number, b: number, [fa, fb]: Spot = [0, 1]) {
  const p = townPoint(a, b);
  return { x: p.x, y: valleyHeight(p.x, p.z), z: p.z, rotY: townFacing(fa, fb) };
}
/** Et sted på Karavanepladsen, på jorden, med forsiden mod (fa, fb). */
export function campPlace(a: number, b: number, [fa, fb]: Spot = [0, 1]) {
  const p = campPoint(a, b);
  return { x: p.x, y: valleyHeight(p.x, p.z), z: p.z, rotY: campFacing(fa, fb) };
}
/** Et hus' plads: soklen står på laveste sted, så den aldrig svæver. */
export const buildingPlace = (b: TownBuilding) => townPlace(b.a, b.b, b.face);

/** Et stykke hegn: midten, længden, drejningen (langs lokal x) og hvor meget det stiger fra ende til ende. */
export interface FencePiece {
  kind: (typeof FENCES)[number]["kind"];
  x: number;
  y: number;
  z: number;
  rotY: number;
  length: number;
  rise: number;
}
/** Hegnene delt i stykker på højst 4 m, der følger jorden. */
export function fencePieces(): FencePiece[] {
  const out: FencePiece[] = [];
  for (const f of FENCES)
    for (let i = 1; i < f.points.length; i++) {
      const [a1, b1] = f.points[i - 1]!;
      const [a2, b2] = f.points[i]!;
      const long = Math.hypot(a2 - a1, b2 - b1);
      const n = Math.max(1, Math.ceil(long / 4));
      // Lokal x langs hegnet: forsiden vender 90 grader fra det.
      const rotY = townFacing((b2 - b1) / long, -(a2 - a1) / long);
      for (let k = 0; k < n; k++) {
        const from = townPlace(mix(a1, a2, k / n), mix(b1, b2, k / n));
        const to = townPlace(mix(a1, a2, (k + 1) / n), mix(b1, b2, (k + 1) / n));
        out.push({ kind: f.kind, x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: (from.z + to.z) / 2, rotY, length: long / n, rise: to.y - from.y });
      }
    }
  return out;
}
/** Hegnenes højde og tykkelse (m). */
export const FENCE_SIZE = { rail: [1.15, 0.16], wattle: [1.05, 0.16], picket: [0.95, 0.12], stone: [1.05, 0.55] } as const;

/** Dalens faste ting: Floddal, broerne, møllen og stenskreddet på stien mod højlandet. Skoven ligger i felterne. */
export function generateValleyLayout(): Prop[] {
  const w = valleyWaters();
  const props: Prop[] = [];
  for (const b of [...BUILDINGS, ...BARNS]) {
    const at = buildingPlace(b);
    const [c, k] = [Math.cos(at.rotY), Math.sin(at.rotY)];
    for (const q of buildingBoxes(b)) {
      // Væggene går lidt ned i jorden; taget og det, man kan gå under, hedder "roof" (kortet tegner det ikke).
      const low = q.y === 0 ? 0.6 : 0;
      props.push(block(at.x + c * q.x + k * q.z, at.y + q.y - low, at.z - k * q.x + c * q.z, q.sx, q.sy + low, q.sz, at.rotY, q.y > 0 ? "roof" : "building"));
    }
  }
  const bank = buildingPlace(BUILDINGS.find((b) => b.kind === "bank")!);
  for (const [x, y, z] of BANK_HOUSE.lights) {
    const [c, k] = [Math.cos(bank.rotY), Math.sin(bank.rotY)];
    props.push({ kind: "torch", x: bank.x + c * x + k * z, y: bank.y + y, z: bank.z - k * x + c * z, rotY: 0, lit: true, mount: "indoor" });
  }
  for (const [kind, a, b, turn] of PLACED) {
    const [sx, sy, sz] = THINGS[kind];
    const at = townPlace(a, b);
    if (sy > 0) props.push(block(at.x, at.y - 0.2, at.z, sx, sy + 0.2, sz, at.rotY + turn, `thing:${kind}`));
  }
  for (const f of fencePieces()) {
    const [h, thick] = FENCE_SIZE[f.kind];
    props.push(block(f.x, f.y - 0.3, f.z, f.length, h + 0.3, thick, f.rotY, "fence"));
  }
  for (const [sp, a, b, scale] of TREES) props.push({ kind: "tree", ...townPlace(a, b), rotY: a, scale, species: sp });
  for (const [a, b] of LAMPS) props.push({ kind: "torch", ...townPlace(a, b, Math.abs(a) > 100 || Math.abs(b) > 60 ? [0, -1] : [-a || 1, -b]), lit: true });

  // Karavanepladsen ved flodvejen.
  for (const [kind, a, b, face] of CAMP_PLACED) {
    const [sx, sy, sz] = kind in CAMP_THINGS ? CAMP_THINGS[kind as keyof typeof CAMP_THINGS] : THINGS[kind as keyof typeof THINGS];
    const at = campPlace(a, b, face);
    if (sy > 0) props.push(block(at.x, at.y - 0.2, at.z, sx, sy + 0.2, sz, at.rotY, `thing:${kind}`));
  }
  for (const [sp, a, b, scale] of CAMP_TREES) props.push({ kind: "tree", ...campPlace(a, b), rotY: a, scale, species: sp });
  for (const [a, b] of CAMP_LAMPS) props.push({ kind: "torch", ...campPlace(a, b, b < -9 ? [-a, 0] : [-a, -b]), lit: true });
  // Bålet i midten.
  props.push({ kind: "torch", x: TRADE_CAMP.x, y: valleyHeight(TRADE_CAMP.x, TRADE_CAMP.z), z: TRADE_CAMP.z, rotY: 0, lit: true, mount: "fire" });

  // Orkernes og goblinernes lejre og spor.
  for (const s of [...ORC_SITES, ...GOBLIN_SITES])
    for (const [kind, dx, dz, rotY] of s.things) {
      const [sx, sy, sz] = { ...THINGS, ...CAMP_THINGS, ...ORC_THINGS, ...GOBLIN_THINGS }[kind];
      const [x, z] = [s.x + dx, s.z + dz];
      if (sy > 0) props.push(block(x, valleyHeight(x, z) - 0.3, z, sx, sy + 0.3, sz, rotY, `thing:${kind}`));
    }
  // Jernborgens mure, tårne og huse; dørene er for sig (doors.ts).
  for (const b of fortBoxes()) props.push(block(FORT.x + b.dx, w.fort + b.y - (b.y ? 0 : 0.6), FORT.z + b.dz, b.sx, b.sy + (b.y ? 0 : 0.6), b.sz, 0, b.part === "roof" ? "roof" : b.part === "house" ? "building" : "fort"));
  for (const f of ORC_FIRES) props.push({ kind: "torch", x: f.x, y: valleyHeight(f.x, f.z) + f.up, z: f.z, rotY: 0, lit: true, mount: "fire" });
  for (const f of GOBLIN_FIRES) props.push({ kind: "torch", x: f.x, y: valleyHeight(f.x, f.z), z: f.z, rotY: 0, lit: true, mount: "fire" });

  // Møllens grundmur går ned i floden, så huset står på den stejle bred.
  const mill = WATERMILL;
  props.push(block(mill.x, w.town - 4, mill.z, 6.7, 4, 6.7, mill.rotY, "mill_base"));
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
  const out = 3.35 + 0.35 + width / 2;
  const x = WATERMILL.x - Math.sin(WATERMILL.rotY) * out;
  const z = WATERMILL.z - Math.cos(WATERMILL.rotY) * out;
  const level = valleyWater(x, z) ?? valleyWaters().town - 2.4;
  return { x, y: level + radius - 0.65, z, radius, width, rotY: WATERMILL.rotY, level };
}
