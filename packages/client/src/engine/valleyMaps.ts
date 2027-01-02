import {
  FLODDAL,
  type FloddalPlan,
  monasteryFloor,
  monasteryWild,
  northEast,
  gravelDistance,
  nearField,
  plazaDistance,
  roadDistance,
  shoreDistance,
  valleyForest,
  valleyNoise,
} from "@onlinerpg/shared";
import type { GroundHere, Land } from "./land";
import { smooth, type Cover } from "./landCover";
import { VALLEY_LAND } from "./valleyLand";

/**
 * Dalens kort: højde, dække og farvemaske. Jorden, planterne og træerne læser de samme tal, så farverne
 * passer sammen. Kortene regnes i felter på 64 m, når de skal bruges, og de ældste smides ud.
 * Ren matematik uden Three.js.
 */

/** Celler på hver led i et stykke terræn, uanset hvor stort det er. */
export const GRID = 32;
const ROW = GRID + 1;

/** Et kvadratisk stykke land med {@link ROW} x {@link ROW} punkter. */
export interface LandPatch {
  x: number;
  z: number;
  size: number;
  height: Float32Array;
  normal: Float32Array;
  /** Eng, skygge, fugt og bar jord (se landCover.ts). */
  cover: Float32Array;
  /** Skovens tæthed, afstand til vej, afstand til vand og kornmark. */
  mask: Float32Array;
  /** Farvemasken: ganges på jordens, planternes og løvets farver. */
  tint: Float32Array;
  /** Floddal: afstand til brosten, til grus og til den nærmeste marks kant (m, negativ inde på dem) og afgrødens nummer. */
  town: Float32Array;
}

/** Afgrødernes numre i kortet og i jordens shader. */
export const CROPS: readonly FloddalPlan.Crop[] = ["wheat", "barley", "cabbage", "stubble", "plough"];

/**
 * Farvemasken: brede flader, hvor kulør og lyshed skifter, så landet ikke har én grøn farve. Enge mod syd er
 * gyldne, skovbunden kølig, bredden frisk grøn, og mod højlandet bliver alt tørt og gråligt.
 */
export function landTint(x: number, z: number, shade: number, damp: number, wheat: number): [number, number, number] {
  const hue = valleyNoise(x / 170, z / 170, 9100, 2) - 0.5;
  const value = valleyNoise(x / 58, z / 58, 9110, 2) - 0.5;
  const season = valleyNoise(x / 620, z / 620, 9120, 2) - 0.5;
  const warm = hue * 1.1 + season * 1.2 - damp * 0.18;
  const light = (1 + value * 0.62) * (1 - shade * 0.24);
  const high = smooth(1200, 2300, northEast(x, z)) * 0.5;
  let r = light * (1 + warm * 0.62 - shade * 0.1);
  let g = light * (1 + warm * 0.1);
  let b = light * (1 - warm * 0.55 + shade * 0.05);
  const gray = (r + g + b) / 3;
  r += (gray * 1.12 - r) * high;
  g += (gray * 0.98 - g) * high;
  b += (gray * 0.92 - b) * high;
  // Modent korn: gyldent hen over græssets grønne.
  return [r + (2.7 - r) * wheat, g + (1.45 - g) * wheat, b + (1.5 - b) * wheat];
}

/** Dækket og maskerne i et punkt. `slope` er terrænets hældning. */
export function describeValley(x: number, z: number, slope: number): GroundHere {
  const forest = valleyForest(x, z);
  const road = roadDistance(x, z);
  const shore = shoreDistance(x, z, 24);
  const field = nearField(x, z);
  const edge = field?.edge ?? 99;
  const grain = field && (field.crop === "wheat" || field.crop === "barley");
  const wheat = grain ? smooth(0, 1.2, -edge) : 0;
  const cobble = plazaDistance(x, z);
  const gravel = gravelDistance(x, z);
  // På markerne og belægningen gror der intet vildt; afgrøderne tegnes i floddalCrops.ts.
  const tilled = Math.max(1 - smooth(-0.6, 0.5, edge), 1 - smooth(-0.1, 0.8, Math.min(cobble, gravel)));
  const dTown = Math.hypot(x - FLODDAL.x, z - FLODDAL.z);
  const shade = smooth(0.1, 0.66, forest + (valleyNoise(x / 9, z / 9, 9130, 2) - 0.5) * 0.45 * (forest > 0 ? 1 : 0));
  // Hjulsporene er slidte; mellem dem gror der lidt græs.
  const wear = 0.95 * (1 - smooth(-0.3, 1.2, road)) * (1 - 0.45 * smooth(1.05, 1.6, -road));
  // Nogle steder når græsset helt ud til vandet, andre steder ligger der en bred kant af mudder og grus.
  const beach = 1 - smooth(0, 0.35 + 2.6 * smooth(0.35, 0.7, valleyNoise(x / 15, z / 15, 9145, 2)), shore);
  const patches = 0.55 * smooth(0.62, 0.74, valleyNoise(x / 8, z / 8, 9140, 2));
  // Klosterets gulve: jord og lidt græs mellem fliserne; på kirkegården gror alt vildt.
  const cloister = monasteryFloor(x, z);
  const floor = cloister * (0.35 + 0.6 * smooth(0.3, 0.6, valleyNoise(x / 3.5, z / 3.5, 9170, 2)));
  const bare = Math.min(1, tilled + floor + 0.45 * smooth(0.5, 0.95, slope) + wear + beach + patches);
  const damp = Math.max(smooth(0.42, 0.66, valleyNoise(x / 55, z / 55, 9150, 2)), 1 - smooth(2, 15, shore));
  const wild = Math.max(smooth(0.34, 0.54, valleyNoise(x / 48, z / 48, 9160, 3)) * (0.2 + 0.8 * smooth(70, 125, dTown)) * (1 - cloister), 0.85 * monasteryWild(x, z));
  const meadow = wild * (1 - shade * 0.92) * (1 - bare);
  return { cover: [meadow, shade, damp, bare], mask: [forest, road, shore, wheat], tint: landTint(x, z, shade, damp, wheat), town: [Math.min(cobble, 9), Math.min(gravel, 9), Math.min(edge, 9), field ? CROPS.indexOf(field.crop) : 0] };
}

/** Så meget bredere bliver vandløbene i et terræn med `cell` meter mellem punkterne, så de ikke forsvinder i det. */
export const streamWiden = (cell: number) => (cell <= 4 ? 0 : cell * 0.55);

/** Regner et stykke land. Holder pause efter hver række, så arbejdet kan deles over flere billeder. */
export function* buildPatch(x: number, z: number, size: number, land: Land = VALLEY_LAND): Generator<void, LandPatch> {
  const cell = size / GRID;
  const widen = streamWiden(cell);
  // En ekstra række hele vejen rundt, så normalerne passer hen over kanten.
  const wide = ROW + 2;
  const heights = new Float32Array(wide * wide);
  for (let j = 0; j < wide; j++) {
    for (let i = 0; i < wide; i++) heights[j * wide + i] = land.height(x + (i - 1) * cell, z + (j - 1) * cell, widen);
    yield;
  }
  const patch: LandPatch = {
    x,
    z,
    size,
    height: new Float32Array(ROW * ROW),
    normal: new Float32Array(ROW * ROW * 3),
    cover: new Float32Array(ROW * ROW * 4),
    mask: new Float32Array(ROW * ROW * 4),
    tint: new Float32Array(ROW * ROW * 3),
    town: new Float32Array(ROW * ROW * 4),
  };
  for (let j = 0; j < ROW; j++) {
    for (let i = 0; i < ROW; i++) {
      const k = j * ROW + i;
      const at = (j + 1) * wide + i + 1;
      const sx = (heights[at + 1]! - heights[at - 1]!) / (2 * cell);
      const sz = (heights[at + wide]! - heights[at - wide]!) / (2 * cell);
      const l = Math.hypot(sx, 1, sz);
      patch.height[k] = heights[at]!;
      patch.normal.set([-sx / l, 1 / l, -sz / l], k * 3);
      const d = land.describe(x + i * cell, z + j * cell, Math.hypot(sx, sz), heights[at]!);
      patch.cover.set(d.cover, k * 4);
      patch.mask.set(d.mask, k * 4);
      patch.tint.set(d.tint, k * 3);
      patch.town.set(d.town, k * 4);
    }
    yield;
  }
  return patch;
}

export function finish<T>(work: Generator<void, T>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

const MAX_PATCHES = 90;

/** Opslag i landets kort for planter, partikler og stemning. */
export class ValleyMaps {
  private readonly patches = new Map<string, LandPatch>();

  constructor(readonly land: Land = VALLEY_LAND) {}

  /** Terrænet lægger sine færdige felter herind, så de ikke regnes to gange. */
  add(patch: LandPatch) {
    this.patches.set(`${Math.round(patch.x / this.land.tile)},${Math.round(patch.z / this.land.tile)}`, patch);
    if (this.patches.size > MAX_PATCHES) this.patches.delete(this.patches.keys().next().value!);
  }

  private last: LandPatch | null = null;
  private patchAt(x: number, z: number): LandPatch {
    const l = this.last;
    if (l && x >= l.x && z >= l.z && x < l.x + l.size && z < l.z + l.size) return l;
    const { tile } = this.land;
    const tx = Math.floor(x / tile);
    const tz = Math.floor(z / tile);
    const key = `${tx},${tz}`;
    let p = this.patches.get(key);
    if (p) {
      // Sidst brugt ligger bagest.
      this.patches.delete(key);
      this.patches.set(key, p);
    } else this.add((p = finish(buildPatch(tx * tile, tz * tile, tile, this.land))));
    return (this.last = p);
  }

  /** Højden på terrænets trekanter (samme diagonal som kollisionen). */
  height = (x: number, z: number): number => {
    const p = this.patchAt(x, z);
    const gx = Math.min(((x - p.x) / p.size) * GRID, GRID - 1e-4);
    const gz = Math.min(((z - p.z) / p.size) * GRID, GRID - 1e-4);
    const u = gx % 1;
    const v = gz % 1;
    const i = Math.floor(gz) * ROW + Math.floor(gx);
    const h = p.height;
    const b = h[i + 1]!;
    const c = h[i + ROW]!;
    if (u + v < 1) return h[i]! + (b - h[i]!) * u + (c - h[i]!) * v;
    const d = h[i + ROW + 1]!;
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };

  private read(map: "cover" | "mask" | "tint" | "town", n: number, x: number, z: number): number[] {
    const p = this.patchAt(x, z);
    const gx = Math.min(((x - p.x) / p.size) * GRID, GRID - 1e-4);
    const gz = Math.min(((z - p.z) / p.size) * GRID, GRID - 1e-4);
    const u = gx % 1;
    const v = gz % 1;
    const i = (Math.floor(gz) * ROW + Math.floor(gx)) * n;
    const m = p[map];
    const out = new Array<number>(n);
    for (let c = 0; c < n; c++) out[c] = (m[i + c]! * (1 - u) + m[i + n + c]! * u) * (1 - v) + (m[i + ROW * n + c]! * (1 - u) + m[i + ROW * n + n + c]! * u) * v;
    return out;
  }

  cover = (x: number, z: number) => this.read("cover", 4, x, z) as Cover;
  /** Skovens tæthed, afstand til vej og vand og kornmark. */
  mask = (x: number, z: number) => this.read("mask", 4, x, z) as [forest: number, road: number, shore: number, wheat: number];
  tint = (x: number, z: number) => this.read("tint", 3, x, z) as [number, number, number];
  /** Afstand (m) til det nærmeste, der er dyrket eller belagt i og om Floddal, højst 9. */
  tended = (x: number, z: number) => Math.min(...this.read("town", 4, x, z).slice(0, 3));
  /** Afstand til brostenene: torvet, og de brolagte gader i byen. */
  paving = (x: number, z: number) => this.land.paving(x, z);
}
