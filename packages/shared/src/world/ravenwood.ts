import { createRng, hash2 } from "./random";
import { ROCK_RADIUS, type Prop } from "./layout";
import { LUMBER_YARD, OLD_OAKS, RAVEN_LAMPS, RAVEN_PLACES, SKOV_CAMP, oldOakDistance } from "./ravenCamp";
import { Stream, type StreamHit, roadCurve, rockSeat, streamBed, valleyNoise } from "./valley";

/**
 * Ravneskoven (6.196): 3 x 3 km skov, der løfter sig ca. 400 m fra porten i øst til Vampyrslottet på kanten i nordvest.
 * Havet ligger mod vest, og bjergene lukker de andre sider. Syv områder har hver deres træer, farver og luft
 * ({@link RAVEN_AREAS}).
 *
 * Koordinater og opbygning som i Dalen: x mod vest, z mod nord, terrænet er en formel ({@link ravenHeight}), og skoven
 * sås i felter ({@link ravenTile}). Alt er deterministisk.
 */
export const RAVEN_SIZE = 3072;
const HALF = RAVEN_SIZE / 2;
/** Felternes side (m), som i Dalen. */
export const RAVEN_TILE = 64;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** En blød kurve gennem punkterne (u, v); uden for enderne fortsætter den lige ud. */
function spline(knots: ReadonlyArray<readonly [u: number, v: number]>): (u: number) => number {
  const n = knots.length;
  const slope = knots.map((_, i) => {
    const [a, b] = [knots[Math.max(0, i - 1)]!, knots[Math.min(n - 1, i + 1)]!];
    return (b[1] - a[1]) / (b[0] - a[0]);
  });
  return (u) => {
    if (u <= knots[0]![0]) return knots[0]![1] + (u - knots[0]![0]) * slope[0]!;
    if (u >= knots[n - 1]![0]) return knots[n - 1]![1] + (u - knots[n - 1]![0]) * slope[n - 1]!;
    let i = 0;
    while (u > knots[i + 1]![0]) i++;
    const [[u0, v0], [u1, v1]] = [knots[i]!, knots[i + 1]!];
    const w = u1 - u0;
    const t = (u - u0) / w;
    const [t2, t3] = [t * t, t * t * t];
    return (2 * t3 - 3 * t2 + 1) * v0 + (t3 - 2 * t2 + t) * w * slope[i]! + (3 * t2 - 2 * t3) * v1 + (t3 - t2) * w * slope[i + 1]!;
  };
}

// ---------------------------------------------------------------- områderne

export const RAVEN_TREES = ["oak", "beech", "spruce", "pine", "snag"] as const;
export type RavenTree = (typeof RAVEN_TREES)[number];

export interface RavenArea {
  id: string;
  name: string;
  level: readonly [number, number];
  /** Midten og hvor langt området når (m). */
  x: number;
  z: number;
  r: number;
  /** Skovens tæthed (0-1) og hvor tit et træ er meget gammelt. */
  forest: number;
  old: number;
  /** Hvor stor en del af træerne hver art er, i samme orden som {@link RAVEN_TREES}. */
  trees: readonly [number, number, number, number, number];
}

/** De syv områder i den rækkefølge, man møder dem. Farver og tåge står i klienten (ravenMood.ts). */
export const RAVEN_AREAS: readonly RavenArea[] = [
  { id: "skovbrynet", name: "Skovbrynet", level: [12, 13], x: -1120, z: -230, r: 330, forest: 0.5, old: 0.03, trees: [0.3, 0.56, 0.05, 0.09, 0] },
  { id: "den_tavse_skov", name: "Den Tavse Skov", level: [13, 15], x: -610, z: -320, r: 300, forest: 0.95, old: 0.34, trees: [0.64, 0.27, 0.07, 0, 0.02] },
  { id: "sortemosen", name: "Sortemosen", level: [14, 16], x: 60, z: -830, r: 380, forest: 0.44, old: 0.1, trees: [0.05, 0, 0.05, 0.3, 0.6] },
  { id: "den_navnloese_by", name: "Den navnløse by", level: [15, 17], x: -40, z: -130, r: 210, forest: 0.3, old: 0.06, trees: [0.3, 0.35, 0.1, 0.05, 0.2] },
  { id: "ravnebakken", name: "Ravnebakken", level: [16, 18], x: 620, z: -100, r: 345, forest: 0.36, old: 0.16, trees: [0.05, 0, 0.08, 0.12, 0.75] },
  { id: "granlien", name: "Granlien", level: [17, 20], x: 200, z: 310, r: 290, forest: 0.95, old: 0.07, trees: [0, 0, 0.86, 0.11, 0.03] },
  { id: "kanten", name: "Kanten", level: [19, 22], x: -140, z: 720, r: 400, forest: 0.16, old: 0.03, trees: [0, 0, 0.45, 0.25, 0.3] },
];

/** Hvor meget punktet hører til hvert område; tallene giver tilsammen 1. */
export function ravenAreas(x: number, z: number): number[] {
  let total = 0;
  const out = RAVEN_AREAS.map((a) => {
    const w = 1 / (0.05 + ((x - a.x) ** 2 + (z - a.z) ** 2) / (a.r * a.r)) ** 3;
    total += w;
    return w;
  });
  for (let i = 0; i < out.length; i++) out[i]! /= total;
  return out;
}
/** Området, punktet mest hører til. */
export function ravenArea(x: number, z: number): RavenArea {
  const w = ravenAreas(x, z);
  return RAVEN_AREAS[w.indexOf(Math.max(...w))]!;
}

/** Steder, hvor der er (eller kommer) noget: skoven er ryddet, og jorden er jævn inden for `r` meter. */
export const RAVEN_SITES = {
  lejren: { name: "Skovvagtens lejr", ...SKOV_CAMP, r: 42 },
  toemmerpladsen: { name: "Hugstens tømmerplads", ...LUMBER_YARD, r: 34 },
  galgeegen: { name: "Galgeegen", x: -700, z: -262, r: 24 },
  milen: { name: "Kulsvierens mile", x: -400, z: -850, r: 26 },
  offerpaelene: { name: "Offerpælene", x: 120, z: -880, r: 20 },
  byen: { name: "Den navnløse by", x: -40, z: -130, r: 90 },
  ravnetraeet: { name: "Ravnetræet", x: 745, z: -60, r: 36 },
  jagtslottet: { name: "Volmers jagtslot", x: 850, z: 290, r: 38 },
  kroen: { name: "Den Sidste Gæst", x: -345, z: 405, r: 30 },
  slottet: { name: "Vampyrslottet", x: 310, z: 790, r: 84 },
} as const;

// ---------------------------------------------------------------- åen, bækken, mosen og kysten

/** Åens midte (z) for hvert x: fra fjeldet i nord, gennem kløften under slotsbroen og ud i havet mod vest. */
const riverZ = spline([[-720, 1120], [-490, 970], [-280, 810], [-50, 570], [190, 455], [510, 420], [850, 395], [1150, 425], [1400, 470]]);
/** Bækken: fra lien, hen over vejen og gennem mosen. */
const brookZ = spline([[-560, 150], [-430, -30], [-300, -270], [-170, -500], [-10, -690], [250, -790], [600, -860]]);
/** Kystens x for hvert z. Havet ligger på den anden side (større x). */
const coastLine = spline([[-1600, 180], [-1260, 340], [-920, 500], [-670, 590], [-470, 760], [-330, 980], [-150, 1200], [80, 1330], [300, 1270], [530, 1330], [810, 1300], [1050, 1180], [1320, 1130], [1600, 1060]]);
const coastTable = Float64Array.from({ length: RAVEN_SIZE / 8 + 1 }, (_, i) => {
  const z = i * 8 - HALF;
  return coastLine(z) + 46 * (valleyNoise(z / 95, 2.5, 8600, 3) - 0.5);
});
const coastX = (z: number) => {
  const g = Math.min(Math.max((z + HALF) / 8, 0), coastTable.length - 1.001);
  const i = Math.floor(g);
  return mix(coastTable[i]!, coastTable[i + 1]!, g - i);
};
/** Meter fra kysten (negativ ude i havet). */
export function coastDistance(x: number, z: number): number {
  const s = (coastX(z + 24) - coastX(z - 24)) / 48;
  return (coastX(z) - x) / Math.sqrt(1 + s * s);
}
/** Havets overflade. */
export const RAVEN_SEA = 0;

/** Mosens sorte huller: midte, radius og dybde. */
export const RAVEN_POOLS = [
  { x: 130, z: -985, r: 48, depth: 2.6 },
  { x: -185, z: -975, r: 32, depth: 2.2 },
  { x: 345, z: -960, r: 34, depth: 2.4 },
  { x: -330, z: -690, r: 25, depth: 1.8 },
  { x: 150, z: -630, r: 30, depth: 2 },
] as const;
/** Meter til bredden af hul nr. `i` (negativ ude i vandet). */
export function poolDistance(i: number, x: number, z: number): number {
  const p = RAVEN_POOLS[i]!;
  const a = Math.atan2(z - p.z, x - p.x);
  return Math.hypot(x - p.x, z - p.z) - p.r * (1 + 0.16 * Math.sin(2 * a + i * 1.7) + 0.1 * Math.sin(3 * a + i) + 0.05 * Math.sin(5 * a + i * 2.3));
}

// ---------------------------------------------------------------- vejene

/** En bro på tværs af et vandløb ved x. `span` er dækkets længde, `flat` så langt (m) til hver side vejen er vandret. */
function crossing(line: (u: number) => number, x: number, span: number, flat: number, width: number, y: number) {
  const z = line(x);
  const s = (line(x + 6) - line(x - 6)) / 12;
  const l = Math.hypot(1, s);
  // Vejen går på tværs af vandet, mod større x.
  const [dx, dz] = s < 0 ? [-s / l, 1 / l] : [s / l, -1 / l];
  return {
    x,
    z,
    y,
    rotY: Math.atan2(dx, dz),
    length: span,
    width,
    // Fire punkter på linje, så vejens bløde kurve er helt lige over broen.
    ways: [-1, -0.45, 0.45, 1].map((k) => [x + dx * flat * k, z + dz * flat * k, y] as const),
  };
}
/** Slotsbroen over kløften, og den lille bro over bækken i Den Tavse Skov. */
export const RAVEN_BRIDGE = crossing(riverZ, -80, 58, 46, 6, 386);
export const BROOK_BRIDGE = crossing(brookZ, -360, 17, 20, 4.6, 77);

/** Porten til Dalen i øst og pladsen, man ankommer til. */
export const RAVEN_ARRIVAL = { x: -1282, z: -192 } as const;
export const RAVEN_EXIT = { x: -1291, z: -192 } as const;
/** Stien mod Frostplateauet er spærret af sne og sten, til frostporten flyttes hertil (etape 2). */
export const RAVEN_FROST_PASS = { x: -870, z: 1075 } as const;

type Way = readonly [x: number, z: number, y: number];
export interface RavenRoad {
  id: string;
  half: number;
  points: readonly Way[];
}
/** Vejene med deres højde. Stigningen er højst ca. 15 %. */
const WAYS: ReadonlyArray<{ id: string; half: number; ways: readonly Way[] }> = [
  {
    id: "skovvejen",
    // To vogne kan lige passere hinanden: det er vejen mellem Dalen og kroen, og den bruges hver dag.
    half: 2.5,
    ways: [
      [-1300, -192, 64], [-1170, -215, 60], [-1040, -290, 60], [-890, -360, 63], [-740, -345, 67], [-630, -318, 70], [-500, -240, 74], ...BROOK_BRIDGE.ways, [-210, -120, 88], [-40, -165, 92], [85, -140, 95], [210, -95, 101], [420, 20, 125], [580, 90, 147], [690, 170, 165],
      [745, 255, 178], [650, 318, 190], [510, 325, 210], [380, 285, 228], [270, 265, 243], [130, 290, 261], [0, 330, 280], [-160, 335, 300], [-300, 350, 320], [-405, 390, 335], [-420, 465, 346], [-320, 530, 361], [-210, 530, 375], ...RAVEN_BRIDGE.ways, [40, 655, 394], [110, 675, 402], [185, 715, 411], [246, 752, 419], [281, 773, 420],
    ],
  },
  { id: "frostpasset", half: 1.2, ways: [[-405, 390, 335], [-510, 440, 343], [-610, 510, 358], [-690, 640, 380], [-660, 800, 402], [-760, 960, 426], [-862, 1068, 444]] },
  { id: "mosestien", half: 1, ways: [[-630, -318, 70], [-570, -450, 56], [-500, -590, 42], [-430, -740, 31], [-385, -820, 27], [-240, -850, 23], [-90, -850, 21], [30, -850, 20.5], [112, -872, 20.5]] },
  { id: "ravnestien", half: 1.1, ways: [[210, -95, 101], [330, -125, 110], [490, -130, 126], [620, -110, 141], [735, -72, 152]] },
  { id: "lejrstien", half: 1.5, ways: [[-1170, -215, 60], [-1152, -198, 60.3], [-1140, -185.5, 60.8]] },
  { id: "hugstvejen", half: 1.6, ways: [[-1040, -290, 60], [-1052, -345, 60], [-1100, -395, 61], [-1152, -418, 62], [-1172, -431, 62]] },
  { id: "jagtstien", half: 1.1, ways: [[745, 255, 178], [800, 275, 180], [845, 290, 181]] },
];

/** Vejen som korte stykker; højden glattes, så der ikke er knæk ved punkterne. */
function grade(ways: readonly Way[]): Way[] {
  const line = roadCurve(ways.map(([x, z]) => [x, z] as const));
  // Hvor langt på kurven hvert af punkterne ligger.
  const marks: number[] = [];
  const metres = [0];
  for (let i = 1; i < line.length; i++) metres.push(metres[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  let from = 0;
  for (const [x, z] of ways) {
    while (from < line.length - 1 && Math.hypot(line[from]![0] - x, line[from]![1] - z) > 1e-6) from++;
    marks.push(metres[from]!);
  }
  const at = (m: number) => {
    let i = 0;
    while (i < marks.length - 2 && m > marks[i + 1]!) i++;
    const t = clamp01((m - marks[i]!) / (marks[i + 1]! - marks[i]!));
    return mix(ways[i]![2], ways[i + 1]![2], t);
  };
  return line.map(([x, z], i) => {
    const m = metres[i]!;
    const reach = Math.min(16, m, metres.at(-1)! - m);
    let y = 0;
    for (let k = -4; k <= 4; k++) y += at(m + (k / 4) * reach) / 9;
    return [x, z, y] as const;
  });
}
export const RAVEN_ROADS: readonly RavenRoad[] = WAYS.map(({ id, half, ways }) => ({ id, half, points: grade(ways) }));

const ROAD_CELL = 32;
/** Afstanden til vejene regnes kun så langt ud (m). */
const ROAD_REACH = 48;
type Segment = readonly [x: number, z: number, dx: number, dz: number, inv: number, half: number, y: number, dy: number, road: number];
let roadCells: Map<number, Segment[]> | null = null;
const cellKey = (ix: number, iz: number) => (ix + 512) * 1024 + iz + 512;
function roadsNear(x: number, z: number): readonly Segment[] {
  if (!roadCells) {
    roadCells = new Map();
    RAVEN_ROADS.forEach(({ points, half }, road) => {
      for (let i = 1; i < points.length; i++) {
        const [x1, z1, y1] = points[i - 1]!;
        const [x2, z2, y2] = points[i]!;
        const seg: Segment = [x1, z1, x2 - x1, z2 - z1, 1 / ((x2 - x1) ** 2 + (z2 - z1) ** 2 || 1), half, y1, y2 - y1, road];
        const r = ROAD_REACH + half;
        for (let ix = Math.floor((Math.min(x1, x2) - r) / ROAD_CELL); ix <= Math.floor((Math.max(x1, x2) + r) / ROAD_CELL); ix++)
          for (let iz = Math.floor((Math.min(z1, z2) - r) / ROAD_CELL); iz <= Math.floor((Math.max(z1, z2) + r) / ROAD_CELL); iz++) {
            const key = cellKey(ix, iz);
            const list = roadCells!.get(key);
            if (list) list.push(seg);
            else roadCells!.set(key, [seg]);
          }
      }
    });
  }
  return roadCells.get(cellKey(Math.floor(x / ROAD_CELL), Math.floor(z / ROAD_CELL))) ?? [];
}
/** De nærmeste veje: afstanden til kanten og vejens højde dér, en pr. vej. */
function roadHits(x: number, z: number): Array<{ d: number; y: number }> {
  const best: Array<{ d: number; y: number } | undefined> = [];
  for (const [sx, sz, dx, dz, inv, half, y, dy, road] of roadsNear(x, z)) {
    const t = clamp01(((x - sx) * dx + (z - sz) * dz) * inv);
    const d = Math.hypot(x - sx - dx * t, z - sz - dz * t) - half;
    const b = best[road];
    if (d < ROAD_REACH && (!b || d < b.d)) best[road] = { d, y: y + dy * t };
  }
  return best.filter((b) => b !== undefined);
}
/** Afstand (m) til den nærmeste vejs kant; negativ på vejen, højst {@link ROAD_REACH}. */
export function ravenRoad(x: number, z: number): number {
  let best = ROAD_REACH;
  for (const [sx, sz, dx, dz, inv, half] of roadsNear(x, z)) {
    const t = clamp01(((x - sx) * dx + (z - sz) * dz) * inv);
    best = Math.min(best, Math.hypot(x - sx - dx * t, z - sz - dz * t) - half);
  }
  return best;
}

/**
 * Skovvejen alene: afstanden til kanten (som {@link ravenRoad}) og hvor langt til højre (+) eller venstre (-) for midten
 * punktet ligger. Hjulsporene tegnes efter det sidste, for det skifter jævnt hen over midten.
 */
export function ravenLane(x: number, z: number): { edge: number; side: number } {
  let [edge, side] = [ROAD_REACH, ROAD_REACH];
  for (const [sx, sz, dx, dz, inv, half, , , road] of roadsNear(x, z)) {
    if (road !== 0) continue;
    const t = clamp01(((x - sx) * dx + (z - sz) * dz) * inv);
    const d = Math.hypot(x - sx - dx * t, z - sz - dz * t);
    if (d - half >= edge) continue;
    edge = d - half;
    side = d * Math.sign((x - sx) * dz - (z - sz) * dx || 1);
  }
  return { edge, side };
}

export interface RoadMark {
  kind: "milestone" | "signpost";
  x: number;
  y: number;
  z: number;
  /** Milestenens forside vender ud mod vejen; skiltets arme peger i hver sin retning. */
  rotY: number;
  arms: number[];
}
let marks: RoadMark[] | null = null;
/** Det, folk har sat op langs Skovvejen: en milesten for hver 300 m og et skilt, hvor en sti går fra. */
export function ravenRoadMarks(): readonly RoadMark[] {
  if (marks) return marks;
  marks = [];
  const main = RAVEN_ROADS[0]!;
  const beside = (i: number, side: number, off: number) => {
    const [a, b] = [main.points[i - 1]!, main.points[i]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nx, nz] = [((b[1] - a[1]) / l) * side, (-(b[0] - a[0]) / l) * side];
    const [x, z] = [b[0] + nx * off, b[1] + nz * off];
    return { x, z, y: ravenHeight(x, z), rotY: Math.atan2(-nx, -nz) };
  };
  const clear = (x: number, z: number) => ravenRoad(x, z) > 0.5 && ravenShore(x, z, 12) > 5 && [RAVEN_BRIDGE, BROOK_BRIDGE].every((b) => Math.hypot(x - b.x, z - b.z) > b.length / 2 + 6);
  for (const { points } of RAVEN_ROADS.slice(1)) {
    const [x, z] = points[0]!;
    let best = 1;
    main.points.forEach((p, i) => {
      if (i && Math.hypot(p[0] - x, p[1] - z) < Math.hypot(main.points[best]![0] - x, main.points[best]![1] - z)) best = i;
    });
    const far = (list: readonly Way[], from: number, step: number) => {
      const q = list[Math.min(Math.max(from + step, 0), list.length - 1)]!;
      return Math.atan2(q[0] - x, q[1] - z);
    };
    const arms = [far(main.points, best, 6), far(main.points, best, -6), far(points, 0, 6)];
    const spot = [1, -1].flatMap((s) => [3.6, 4.6, 6].map((off) => beside(best, s, off))).find((p) => clear(p.x, p.z));
    if (spot) marks.push({ kind: "signpost", ...spot, arms });
  }
  let metres = 0;
  let next = 150;
  for (let i = 1; i < main.points.length; i++) {
    metres += Math.hypot(main.points[i]![0] - main.points[i - 1]![0], main.points[i]![1] - main.points[i - 1]![1]);
    if (metres < next) continue;
    const spot = beside(i, marks.length % 2 ? 1 : -1, main.half + 0.9);
    if (!clear(spot.x, spot.z) || marks.some((m) => Math.hypot(m.x - spot.x, m.z - spot.z) < 40)) continue;
    marks.push({ kind: "milestone", ...spot, arms: [] });
    next = metres + 300;
  }
  return marks;
}

// ---------------------------------------------------------------- terrænet

/** Landets højde i udvalgte punkter; vejene og åens bredder kommer til. Imellem dem er landet en tynd, bøjet plade. */
const HILLS: readonly Way[] = [
  // Skovbrynet og Den Tavse Skov.
  [-1500, -700, 120], [-1500, 200, 150], [-1300, 180, 105], [-1120, -165, 61], [-1190, -450, 62], [-1150, -850, 88], [-1000, -1300, 130], [-900, 120, 95], [-780, -680, 58], [-700, -262, 69], [-700, -1000, 74], [-400, -1300, 95], [-600, 100, 105], [-480, -430, 60],
  // Sortemosen.
  [-400, -850, 26], [-330, -690, 27], [-185, -975, 21], [130, -985, 18], [120, -880, 20], [345, -960, 12], [150, -630, 27], [400, -760, 15], [0, -1250, 52], [250, -1200, 30], [-120, -480, 52], [520, -760, 11],
  // Byen og Ravnebakken: bakken falder brat i havet.
  [-40, -130, 92], [-40, -290, 84], [180, -330, 76], [470, -430, 82], [560, -250, 122], [745, -60, 153], [860, -190, 138], [1000, 20, 146], [1060, -130, 112], [1150, 160, 122], [700, -300, 104],
  // Granlien.
  [-250, 130, 168], [0, 130, 170], [200, 110, 168], [420, 170, 180], [100, 430, 278], [-130, 440, 320], [850, 290, 181], [1000, 290, 120], [-560, 290, 250], [-800, 380, 250], [-1000, 420, 220],
  // Kanten, slottets klippe og fjeldene.
  [310, 790, 420], [250, 740, 419], [380, 740, 418], [330, 850, 420], [240, 850, 420], [330, 640, 335], [450, 640, 290], [460, 850, 400], [620, 760, 320], [800, 620, 200], [900, 850, 240], [1100, 700, 140], [1050, 1050, 230], [700, 1150, 400], [-120, 860, 410], [60, 850, 412], [-20, 1080, 455], [300, 1100, 470], [-480, 700, 392], [-350, 1050, 455], [-560, 1180, 500], [-870, 1075, 445], [-1000, 800, 430], [-1200, 650, 350], [-1300, 1100, 520], [0, 1450, 560], [-700, 1450, 590], [600, 1450, 500],
];
/** Landet ved åen. */
const BANKS: readonly Way[] = [[-720, 1120, 478], [-490, 970, 432], [-280, 810, 400], [190, 455, 258], [350, 430, 206], [510, 420, 170], [680, 405, 128], [850, 395, 92], [1000, 405, 62], [1150, 425, 36], [1290, 445, 14]];

const GRID = 32;
const SIDE = RAVEN_SIZE / GRID + 5;
/** Landets store former på et gitter med 32 m mellem punkterne (regnes, første gang zonen bruges). */
let sheet: Float64Array | null = null;
function bendSheet(): Float64Array {
  const pts: Way[] = [...HILLS, ...BANKS, ...WAYS.flatMap((w, i) => w.ways.slice(i ? 1 : 0))];
  const n = pts.length + 3;
  const phi = (r2: number) => (r2 > 0 ? r2 * Math.log(r2) : 0);
  const a = pts.map((p, i) => [...pts.map((q, j) => (i === j ? 0.0008 : phi(((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2) / 1e6))), 1, p[0] / 1e3, p[1] / 1e3, p[2]]);
  for (const f of [() => 1, (p: Way) => p[0] / 1e3, (p: Way) => p[1] / 1e3]) a.push([...pts.map(f), 0, 0, 0, 0]);
  // Gauss med ombytning.
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r]![c]!) > Math.abs(a[p]![c]!)) p = r;
    [a[c], a[p]] = [a[p]!, a[c]!];
    for (let r = c + 1; r < n; r++) {
      const k = a[r]![c]! / a[c]![c]!;
      if (k !== 0) for (let j = c; j <= n; j++) a[r]![j]! -= k * a[c]![j]!;
    }
  }
  const w = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = a[r]![n]!;
    for (let j = r + 1; j < n; j++) s -= a[r]![j]! * w[j]!;
    w[r] = s / a[r]![r]!;
  }
  const out = new Float64Array(SIDE * SIDE);
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const [x, z] = [(i - 2) * GRID - HALF, (j - 2) * GRID - HALF];
      let h = w[n - 3]! + (w[n - 2]! * x) / 1e3 + (w[n - 1]! * z) / 1e3;
      for (let k = 0; k < pts.length; k++) h += w[k]! * phi(((x - pts[k]![0]) ** 2 + (z - pts[k]![1]) ** 2) / 1e6);
      out[j * SIDE + i] = h;
    }
  return out;
}
function broad(x: number, z: number): number {
  const t = (sheet ??= bendSheet());
  const gx = Math.min(Math.max((x + HALF) / GRID + 2, 1), SIDE - 2.001);
  const gz = Math.min(Math.max((z + HALF) / GRID + 2, 1), SIDE - 2.001);
  const [i, j] = [Math.floor(gx), Math.floor(gz)];
  const cubic = (a: number, b: number, c: number, d: number, u: number) => b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  const row = (k: number) => {
    const o = (j + k) * SIDE + i;
    return cubic(t[o - 1]!, t[o]!, t[o + 1]!, t[o + 2]!, gx - i);
  };
  return cubic(row(-1), row(0), row(1), row(2), gz - j);
}

const sites = Object.values(RAVEN_SITES);
/** Meter til kanten af det nærmeste sted (negativ inde på det). */
export function ravenSite(x: number, z: number): number {
  let d = Infinity;
  for (const s of sites) d = Math.min(d, Math.hypot(x - s.x, z - s.z) - s.r);
  return d;
}

/** Strandens fald ved vandkanten (m pr. m). */
const BEACH_SLOPE = 0.06;
/** Landet med veje og kyst, men uden vandløb og huller. */
function land(x: number, z: number): number {
  let h = broad(x, z);
  const calm = smooth(-10, 60, ravenSite(x, z));
  const wild = smooth(70, 260, h);
  h += (valleyNoise(x / 190, z / 190, 8610, 4) - 0.5) * (12 + 30 * wild) * calm;
  h += (valleyNoise(x / 31, z / 31, 8620, 2) - 0.5) * 2.4 * (0.35 + 0.65 * calm);
  // Klippen bryder frem i rygge på lien og i fjeldet.
  if (wild > 0) h += wild * calm * 13 * (smooth(0.72, 0.97, 1 - Math.abs(2 * valleyNoise(x / 150, z / 150, 8630, 3) - 1)) - 0.12);
  const coast = coastDistance(x, z);
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > HALF - 300 && coast > 0) {
    const wall = smooth(HALF - 210, HALF - 20, edge + (valleyNoise(x / 150, z / 150, 8640, 3) - 0.5) * 110) * smooth(40, 260, coast);
    if (wall > 0) h += wall * (80 + 150 * (1 - Math.abs(2 * valleyNoise(x / 230, z / 230, 8650, 4) - 1)) + 50 * (valleyNoise(x / 80, z / 80, 8660, 3) - 0.5));
  }
  // Pladsen ved porten til Dalen.
  const dGate = Math.hypot(x - RAVEN_ARRIVAL.x, z - RAVEN_ARRIVAL.z);
  if (dGate < 56) h += (64 - h) * (1 - smooth(14, 56, dGate));
  const castle = Math.hypot(x - RAVEN_SITES.slottet.x, z - RAVEN_SITES.slottet.z);
  if (castle < 110) h += (RAVEN_CASTLE.y - h) * (1 - smooth(66, 110, castle));
  // Vejen er skåret ind i skråningen: brat op på den ene side og ned på den anden.
  const near = roadHits(x, z);
  if (near.length > 0) {
    let [sum, total, closest] = [0, 0, ROAD_REACH];
    for (const r of near) {
      const w = 1 / (0.4 + Math.max(0, r.d)) ** 2;
      sum += r.y * w;
      total += w;
      closest = Math.min(closest, r.d);
    }
    h += (sum / total - h) * (1 - smooth(1.2, 30, closest));
  }
  if (coast < 70) {
    // Høj kyst falder brat i havet; lav kyst ender i en bred strand, der skråner jævnt ud under vandet.
    const width = 20 + 48 * (1 - smooth(20, 80, h)) + 9 * (valleyNoise(x / 24, z / 24, 8670, 2) - 0.5);
    h = coast > 0 ? mix(Math.min(BEACH_SLOPE * coast, Math.max(h, 0)), h, smooth(0, width, coast)) : BEACH_SLOPE * coast - 11 * smooth(6, 95, -coast);
  }
  return h;
}

interface Waters {
  river: Stream;
  brook: Stream;
  /** Vandspejlet i hvert af mosens huller. */
  pools: number[];
}
let cached: Waters | null = null;
/** Vandløbene og deres niveauer; regnes, første gang nogen spørger til zonen. */
export function ravenWaters(): Waters {
  if (cached) return cached;
  const lot = (u: number, seed: number) => valleyNoise(u, 4.4, seed, 2);
  const mouth = (line: (x: number) => number, x: number) => {
    while (coastDistance(x, line(x)) > -6) x += 4;
    return x;
  };
  const river = new Stream("x", -712, mouth(riverZ, 1100), riverZ, (x) => mix(2.6, 4.6, smooth(-700, 500, x)) * (0.75 + 0.5 * lot(x / 60, 8680)), (x) => 0.7 + 0.5 * lot(x / 50, 8682));
  // Kløften er dybest under slotsbroen.
  river.settle((x, z) => land(x, z) - 22 * (1 - smooth(45, 170, Math.abs(x - RAVEN_BRIDGE.x))), 4, true, Infinity, RAVEN_SEA);
  const brook = new Stream("x", -552, mouth(brookZ, 440), brookZ, (x) => 1.3 + 0.9 * lot(x / 40, 8684) + 1.2 * smooth(-60, 200, x), () => 0.6);
  brook.settle((x, z) => land(x, z) - 1.6 * (1 - smooth(20, 60, Math.abs(x - BROOK_BRIDGE.x))), 1.1, true, Infinity, RAVEN_SEA);
  const pools = RAVEN_POOLS.map((p) => {
    let low = Infinity;
    for (let k = 0; k < 24; k++) low = Math.min(low, land(p.x + Math.cos(k * 0.2618) * (p.r + 14), p.z + Math.sin(k * 0.2618) * (p.r + 14)) - 0.35);
    return low;
  });
  return (cached = { river, brook, pools });
}

/** Så langt fra et vandløb kan det forme landet (m). */
const CARVE_REACH = 75;
/** Skærer et vandløb ned i landet `h`; jo dybere det ligger, des stejlere er væggene. `dry` (0-1): så meget må bredden hæves over vandet. */
function carve(x: number, z: number, h: number, s: StreamHit, widen: number, dry: number): number {
  const half = s.half + widen;
  if (s.d < half) return Math.min(h, widen > 0 ? s.level - 0.08 - s.depth * (1 - (s.d / half) ** 2) - widen * 1.2 * s.steep : streamBed(s, x, z));
  const out = s.d - half;
  const top = h + dry * Math.max(0, s.level + 0.6 - h) * (1 - smooth(14, 45, out));
  const reach = Math.min(3.2 + 0.72 * Math.max(0, top - s.level), 50) * (0.8 + 0.4 * valleyNoise(x / 17, z / 17, 8690, 2));
  return mix(s.level - 0.08, top, smooth(0, reach, out));
}

/** Terrænets højde. `widen` bruges kun til det fjerne, grove terræn (se valleyHeight). */
export function ravenHeight(x: number, z: number, widen = 0): number {
  const w = ravenWaters();
  let h = land(x, z);
  for (let i = 0; i < RAVEN_POOLS.length; i++) {
    const p = RAVEN_POOLS[i]!;
    if (Math.abs(x - p.x) > p.r + 50 || Math.abs(z - p.z) > p.r + 50) continue;
    const d = poolDistance(i, x, z) - widen * 0.5;
    const level = w.pools[i]!;
    if (d < 0) h = level - 0.08 - p.depth * smooth(0, p.r * 0.7, -d);
    else if (d < 40) h = mix(level - 0.08, mix(Math.max(h, level + 0.35), h, smooth(14, 40, d)), smooth(0, 5, d));
  }
  const coast = coastDistance(x, z);
  // Mundingen glider over i stranden og havbunden.
  const inland = smooth(-14, -1, coast);
  if (inland > 0)
    for (const s of [w.brook, w.river]) {
      const hit = s.near(x, z, CARVE_REACH);
      if (hit) h = mix(h, carve(x, z, h, hit, widen, smooth(2, 22, coast)), inland);
    }
  const road = ravenRoad(x, z);
  if (road < 0.6) h -= 0.12 * (1 - smooth(-0.8, 0.6, road));
  return h;
}

/** Vandspejlets højde i et punkt, eller null på land. */
export function ravenWater(x: number, z: number): number | null {
  const coast = coastDistance(x, z);
  // Også i lavningerne lige inden for strandkanten, hvor havet når ind.
  if (coast < 0.5 || (coast < 12 && ravenHeight(x, z) < RAVEN_SEA)) return RAVEN_SEA;
  const w = ravenWaters();
  for (let i = 0; i < RAVEN_POOLS.length; i++) {
    const p = RAVEN_POOLS[i]!;
    if (Math.hypot(x - p.x, z - p.z) < p.r * 1.4 && poolDistance(i, x, z) < 0.6) return w.pools[i]!;
  }
  for (const s of [w.river, w.brook]) {
    const hit = s.near(x, z, 9);
    if (hit && hit.d < hit.half + 0.4) return hit.level;
  }
  return null;
}

/** Afstand til nærmeste vandkant (m, negativ ude i vandet), højst `reach`. */
export function ravenShore(x: number, z: number, reach = 60): number {
  let d = Math.min(reach, coastDistance(x, z));
  for (let i = 0; i < RAVEN_POOLS.length; i++) {
    const p = RAVEN_POOLS[i]!;
    if (Math.hypot(x - p.x, z - p.z) < p.r * 1.4 + reach) d = Math.min(d, poolDistance(i, x, z));
  }
  const w = ravenWaters();
  for (const s of [w.river, w.brook]) {
    const hit = s.near(x, z, reach + 8);
    if (hit) d = Math.min(d, hit.d - hit.half);
  }
  return d;
}

/** Hvor voldsomt det nærmeste vandløb falder ud for punktet (0 = roligt eller langt væk, 1 = fos). */
export function ravenRapids(x: number, z: number, reach = 20): number {
  const w = ravenWaters();
  let k = 0;
  for (const s of [w.river, w.brook]) {
    const hit = s.near(x, z, reach);
    if (hit) k = Math.max(k, s.steepAt(hit.u));
  }
  return k;
}

// ---------------------------------------------------------------- skoven

/** Skovens tæthed (0 = åbent, 1 = mørk, tung skov). */
export function ravenForest(x: number, z: number, areas = ravenAreas(x, z)): number {
  let f = 0;
  for (let i = 0; i < areas.length; i++) f += areas[i]! * RAVEN_AREAS[i]!.forest;
  const n = valleyNoise(x / 260, z / 260, 8700, 3) * 0.7 + valleyNoise(x / 80, z / 80, 8710, 2) * 0.3;
  const glade = smooth(0.63, 0.72, valleyNoise(x / 66, z / 58, 8720, 2)) * (1 - 0.6 * f);
  f = smooth(0.95 - f, 1.32 - f, n + 0.28) * (0.35 + 0.65 * smooth(0.1, 0.6, f)) * (1 - 0.9 * glade);
  f *= smooth(-6, 22, ravenSite(x, z)) * (0.2 + 0.8 * smooth(1, 8, ravenRoad(x, z))) * smooth(6, 45, coastDistance(x, z));
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > HALF - 200) f *= 1 - smooth(HALF - 200, HALF - 70, edge);
  return f;
}

const SIZE: Record<RavenTree, readonly [number, number]> = { oak: [1, 1.5], beech: [1, 1.4], spruce: [0.85, 1.6], pine: [0.9, 1.1], snag: [0.65, 0.95] };
const OLD_SIZE: Record<RavenTree, readonly [number, number]> = { oak: [2.3, 1.1], beech: [2.3, 0.8], spruce: [2.3, 0.8], pine: [2, 0.7], snag: [1.7, 0.8] };
/** Pladser på hver led i et felt, som i Dalen. */
const SPOTS = 9;

/** Træer og sten i felt (tx, tz). Samme felt giver altid det samme. */
export function ravenTile(tx: number, tz: number): Prop[] {
  const out: Prop[] = [];
  const cell = RAVEN_TILE / SPOTS;
  const limit = HALF - 40;
  const height = (x: number, z: number) => ravenHeight(x, z);
  for (let j = 0; j < SPOTS; j++)
    for (let i = 0; i < SPOTS; i++) {
      const gx = tx * SPOTS + i;
      const gz = tz * SPOTS + j;
      const x = (gx + 0.08 + 0.84 * hash2(gx, gz, 8730)) * cell;
      const z = (gz + 0.08 + 0.84 * hash2(gx, gz, 8731)) * cell;
      if (Math.abs(x) > limit || Math.abs(z) > limit) continue;
      const road = ravenRoad(x, z);
      if (road < 1.4 || ravenSite(x, z) < 0 || oldOakDistance(x, z) < 11 || Math.hypot(x - RAVEN_ARRIVAL.x, z - RAVEN_ARRIVAL.z) < 16 || Math.hypot(x - RAVEN_FROST_PASS.x, z - RAVEN_FROST_PASS.z) < 20) continue;
      const shore = ravenShore(x, z, 20);
      if (shore < 1.5) continue;
      const areas = ravenAreas(x, z);
      const forest = ravenForest(x, z, areas);
      const roll = hash2(gx, gz, 8732);
      const kind = hash2(gx, gz, 8733);
      const rotY = hash2(gx, gz, 8734) * Math.PI * 2;
      const size = hash2(gx, gz, 8735);
      const y = height(x, z);
      const steep = Math.abs(height(x + 1.5, z) - y) + Math.abs(height(x, z + 1.5) - y);
      if (roll < 0.014 + 0.84 * forest) {
        if (steep > 2) continue;
        const pick = hash2(gx, gz, 8736);
        let sum = 0;
        let sp: RavenTree = "spruce";
        for (let t = 0; t < RAVEN_TREES.length; t++) {
          for (let a = 0; a < areas.length; a++) sum += areas[a]! * RAVEN_AREAS[a]!.trees[t]!;
          if (pick < sum) {
            sp = RAVEN_TREES[t]!;
            break;
          }
        }
        let old = 0;
        for (let a = 0; a < areas.length; a++) old += areas[a]! * RAVEN_AREAS[a]!.old;
        const room = steep < 1.2 && road > 4 && shore > 3;
        if (room && hash2(gx, gz, 8737) < old) out.push({ kind: "tree", x, y, z, rotY, scale: OLD_SIZE[sp][0] + OLD_SIZE[sp][1] * size, species: sp, old: true });
        else out.push({ kind: "tree", x, y, z, rotY, scale: SIZE[sp][0] + SIZE[sp][1] * size, species: sp });
        continue;
      }
      // Sten: flest på de stejle skråninger, i fjeldet og ved fossen.
      const rocks = 0.012 + 0.1 * smooth(0.7, 1.6, steep) + 0.1 * smooth(300, 460, y) + 0.1 * (shore < 5 ? ravenRapids(x, z) : 0);
      if (kind > rocks || steep > 2.6) continue;
      const scale = 0.5 + size * (0.9 + 1.7 * smooth(120, 400, y));
      const seat = rockSeat(x, z, ROCK_RADIUS * scale, false, height);
      if (seat !== null) out.push({ kind: "rock", x, y: seat, z, rotY, scale });
    }
  return out;
}

// ---------------------------------------------------------------- slottet

export interface CastleTower {
  dx: number;
  dz: number;
  /** Side (m), murens højde og tagets højde. */
  w: number;
  h: number;
  roof: number;
  /** Runde tårne har kegletag; de andre er firkantede med pyramidetag. */
  round: boolean;
}
export interface CastleHall {
  dx: number;
  dz: number;
  sx: number;
  sz: number;
  h: number;
  roof: number;
}
/**
 * Slottet på kanten, set udefra. Lokale koordinater: +z er fronten mod vejen, +x mod højre set udefra. Klienten tegner det ud
 * fra denne plan (ravenCastle.ts), og kollisionen er de samme kasser.
 */
export const RAVEN_CASTLE = {
  x: RAVEN_SITES.slottet.x,
  z: RAVEN_SITES.slottet.z,
  y: 420,
  /** Fronten vender mod det sted, vejen kommer fra. */
  rotY: Math.atan2(-64, -38),
  /** Ringmuren: halve mål, højde og tykkelse. */
  wall: { hx: 42, hz: 30, h: 13, thick: 2.4 },
  gate: { width: 6, height: 7.5 },
  towers: [
    { dx: -42, dz: 30, w: 11, h: 22, roof: 13, round: true },
    { dx: 42, dz: 30, w: 11, h: 22, roof: 13, round: true },
    { dx: -42, dz: -30, w: 12, h: 29, roof: 15, round: true },
    { dx: 42, dz: -30, w: 12, h: 26, roof: 14, round: true },
    { dx: -7.5, dz: 31, w: 8, h: 24, roof: 11, round: false },
    { dx: 7.5, dz: 31, w: 8, h: 24, roof: 11, round: false },
    { dx: -16, dz: -12, w: 11, h: 52, roof: 20, round: false },
    { dx: 19, dz: -20, w: 9, h: 44, roof: 18, round: true },
    { dx: 2, dz: -24, w: 7, h: 62, roof: 22, round: true },
  ] as readonly CastleTower[],
  halls: [
    { dx: 2, dz: -12, sx: 34, sz: 20, h: 27, roof: 13 },
    { dx: -28, dz: -8, sx: 16, sz: 28, h: 18, roof: 10 },
    { dx: 30, dz: -6, sx: 14, sz: 30, h: 16, roof: 9 },
  ] as readonly CastleHall[],
} as const;

/** Fra slottets koordinater til verdens. */
export function castlePoint(dx: number, dz: number) {
  const [c, s] = [Math.cos(RAVEN_CASTLE.rotY), Math.sin(RAVEN_CASTLE.rotY)];
  return { x: RAVEN_CASTLE.x + c * dx + s * dz, z: RAVEN_CASTLE.z - s * dx + c * dz };
}

/** Skovens faste ting: broerne, slottet, de to store træer og skreddet på stien mod Frostplateauet. */
export function generateRavenLayout(): Prop[] {
  const props: Prop[] = [];
  const block = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rotY: number, part: string) => props.push({ kind: "block", x, y, z, rotY, sx, sy, sz, part });
  for (const [b, rail] of [[RAVEN_BRIDGE, 1.2], [BROOK_BRIDGE, 1.05]] as const) {
    block(b.x, b.y - 0.45, b.z, b.width, 0.5, b.length, b.rotY, "bridge_deck");
    for (const side of [-1, 1]) {
      const off = side * (b.width / 2 - 0.15);
      block(b.x + Math.cos(b.rotY) * off, b.y, b.z - Math.sin(b.rotY) * off, 0.3, rail, b.length - 1, b.rotY, "bridge_rail");
    }
  }
  const C = RAVEN_CASTLE;
  const castle = (dx: number, dz: number, sx: number, h: number, sz: number, y = 0) => {
    const p = castlePoint(dx, dz);
    block(p.x, C.y + y - (y ? 0 : 3), p.z, sx, h + (y ? 0 : 3), sz, C.rotY, "castle");
  };
  const { hx, hz, h, thick } = C.wall;
  castle(0, -hz, hx * 2, h, thick);
  for (const s of [-1, 1]) castle(s * hx, 0, thick, h, hz * 2);
  // Porten er lukket, til slottets indgang flyttes hertil (etape 6).
  castle(0, hz, hx * 2, h, thick);
  for (const t of C.towers) castle(t.dx, t.dz, t.w * (t.round ? 0.88 : 1), t.h, t.w * (t.round ? 0.88 : 1));
  for (const b of C.halls) castle(b.dx, b.dz, b.sx, b.h, b.sz);

  for (const m of ravenRoadMarks()) block(m.x, m.y - 0.3, m.z, m.kind === "milestone" ? 0.5 : 0.24, m.kind === "milestone" ? 1.3 : 2.9, m.kind === "milestone" ? 0.34 : 0.24, m.rotY, `road_${m.kind}`);

  const tree = (s: { x: number; z: number }, species: RavenTree, scale: number, rotY: number) => props.push({ kind: "tree", x: s.x, y: ravenHeight(s.x, s.z), z: s.z, rotY, scale, species, old: true });
  tree(RAVEN_SITES.galgeegen, "oak", 3.5, 1.1);
  tree(RAVEN_SITES.ravnetraeet, "snag", 3.9, 0.4);

  // Skovvagtens lejr, tømmerpladsen og milepælen (6.197). Det, man kan gå under eller igennem, har ingen højde.
  for (const { spots } of RAVEN_PLACES)
    for (const { kind, x, z, rotY, size: [sx, sy, sz] } of spots) if (sy > 0) block(x, ravenHeight(x, z) - 0.3, z, sx, sy + 0.3, sz, rotY, `thing:${kind}`);
  for (const l of RAVEN_LAMPS) props.push({ kind: "torch", x: l.x, y: ravenHeight(l.x, l.z), z: l.z, rotY: l.rotY, lit: true });
  props.push({ kind: "torch", x: SKOV_CAMP.x, y: ravenHeight(SKOV_CAMP.x, SKOV_CAMP.z), z: SKOV_CAMP.z, rotY: 0, lit: true, mount: "fire" });
  OLD_OAKS.forEach((o, i) => tree(o, "oak", o.scale, i * 2.1));

  const rng = createRng(8740);
  const [dx, dz] = [-0.68, 0.73];
  for (let i = 0; i < 34; i++) {
    const wall = i < 20;
    const off = wall ? (i / 19 - 0.5) * 30 : (rng() + rng() - 1) * 16;
    const out = wall ? 7 + rng() * 3 : 6 + (rng() + rng() - 1) * 10;
    const x = RAVEN_FROST_PASS.x + dx * out - dz * off;
    const z = RAVEN_FROST_PASS.z + dz * out + dx * off;
    const scale = wall ? 1.8 + rng() * 1.5 : 0.5 + rng() ** 2 * 1.7;
    props.push({ kind: "rock", x, y: rockSeat(x, z, ROCK_RADIUS * scale, false, (a, b) => ravenHeight(a, b)) ?? ravenHeight(x, z), z, rotY: rng() * 6.28, scale });
  }
  return props;
}
