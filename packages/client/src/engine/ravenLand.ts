import {
  RAVEN_AREAS,
  RAVEN_CASTLE,
  RAVEN_FROST_PASS,
  RAVEN_POOLS,
  RAVEN_SEA,
  RAVEN_SIZE,
  RAVEN_TILE,
  RAVEN_TREES,
  coastDistance,
  poolDistance,
  ravenAreas,
  ravenForest,
  ravenHeight,
  ravenLane,
  ravenRapids,
  ravenRoad,
  SKOV_CAMP,
  LUMBER_YARD,
  ravenShore,
  ravenTile,
  ravenWater,
  ravenWaters,
  valleyNoise,
} from "@onlinerpg/shared";
import type { Air, GroundHere, Land } from "./land";
import { smooth } from "./landCover";

type Rgb = readonly [number, number, number];

/**
 * Ravneskovens syv områder set med øjnene: farvemasken (ganges på græs, planter og løv) og luften. Rækkefølgen er den
 * samme som i RAVEN_AREAS.
 */
const TINTS: readonly Rgb[] = [
  // Skovbrynet: gyldent løv.
  [1.62, 1.1, 0.52],
  // Den Tavse Skov: grønt halvmørke.
  [0.66, 0.76, 0.56],
  // Sortemosen: brunt og olivengrønt.
  [0.98, 0.82, 0.55],
  // Den navnløse by: falmet.
  [1.08, 0.94, 0.78],
  // Ravnebakken: næsten uden farve.
  [0.84, 0.72, 0.68],
  // Granlien: mørke, kolde graner.
  [0.58, 0.72, 0.74],
  // Kanten: blegt, frossent græs.
  [1.5, 1.26, 1.7],
];
const AIRS: ReadonlyArray<Omit<Air, "ground">> = [
  { mist: 0.9, height: 1, sight: 1, shadow: [1.02, 1, 0.98], highlight: [1.05, 1, 0.94], saturation: 1.05, exposure: 1, life: 1 },
  { mist: 1.5, height: 1.3, sight: 0.55, shadow: [0.92, 1.02, 0.94], highlight: [0.98, 1.01, 0.93], saturation: 0.78, exposure: 0.87, life: 0.12 },
  // Lav, tæt dis, som benene forsvinder i.
  { mist: 3.3, height: 0.6, sight: 0.42, shadow: [0.95, 1, 1.02], highlight: [0.98, 1, 0.93], saturation: 0.72, exposure: 0.9, life: 0.35 },
  { mist: 1.7, height: 1.2, sight: 0.6, shadow: [0.97, 0.98, 1.03], highlight: [1, 1, 0.97], saturation: 0.76, exposure: 0.95, life: 0.08 },
  { mist: 0.9, height: 1.5, sight: 0.85, shadow: [0.95, 0.94, 1.05], highlight: [1, 0.98, 0.98], saturation: 0.62, exposure: 0.9, life: 0.1 },
  { mist: 1.5, height: 1.8, sight: 0.5, shadow: [0.84, 0.96, 1.1], highlight: [0.93, 0.98, 1.04], saturation: 0.76, exposure: 0.82, life: 0.1 },
  // Åbent, hvidt og helt stille.
  { mist: 0.5, height: 1, sight: 1.25, shadow: [0.93, 0.98, 1.1], highlight: [0.99, 1, 1.05], saturation: 0.6, exposure: 1.02, life: 0 },
];

const index = (id: string) => RAVEN_AREAS.findIndex((a) => a.id === id);
const [BOG, HILL, EDGE] = [index("sortemosen"), index("ravnebakken"), index("kanten")];

function ravenAir(x: number, z: number): Air {
  const w = ravenAreas(x, z);
  const sum = (pick: (a: (typeof AIRS)[number]) => number) => AIRS.reduce((s, a, i) => s + pick(a) * w[i]!, 0);
  const rgb = (key: "shadow" | "highlight") => [0, 1, 2].map((c) => sum((a) => a[key][c]!)) as [number, number, number];
  return { mist: sum((a) => a.mist), height: sum((a) => a.height), sight: sum((a) => a.sight), shadow: rgb("shadow"), highlight: rgb("highlight"), saturation: sum((a) => a.saturation), exposure: sum((a) => a.exposure), life: sum((a) => a.life), ground: ravenHeight(x, z) };
}

function tint(x: number, z: number, shade: number, damp: number, _wheat: number, w = ravenAreas(x, z)): [number, number, number] {
  const hue = valleyNoise(x / 130, z / 130, 9400, 2) - 0.5;
  const light = (1 + (valleyNoise(x / 52, z / 52, 9410, 2) - 0.5) * 0.6) * (1 - shade * 0.28);
  const out: [number, number, number] = [0, 0, 0];
  w.forEach((k, i) => TINTS[i]!.forEach((c, j) => (out[j]! += c * k)));
  const warm = hue * 0.8 - damp * 0.12;
  return [out[0] * light * (1 + warm * 0.5), out[1] * light * (1 + warm * 0.08), out[2] * light * (1 - warm * 0.45)];
}

function describe(x: number, z: number, slope: number, h: number): GroundHere {
  const w = ravenAreas(x, z);
  const forest = ravenForest(x, z, w);
  const road = ravenRoad(x, z);
  const shore = ravenShore(x, z, 24);
  const coast = coastDistance(x, z);
  const [bog, edge] = [w[BOG]!, w[EDGE]!];
  const shade = smooth(0.1, 0.66, forest + (valleyNoise(x / 9, z / 9, 9430, 2) - 0.5) * 0.45 * (forest > 0 ? 1 : 0));
  // Skovvejen er kørt fast i hele bredden, og kanterne er trådt af folk, der går udenom; stierne er smalle og groet til.
  const lane = ravenLane(x, z);
  const wear = Math.max(0.92 * (1 - smooth(-0.3, 1.1, road)) * (1 - 0.6 * smooth(0.9, 1.5, -road)), 1 - smooth(0.1, 1.5 + 1.1 * valleyNoise(x / 7, z / 7, 9435, 2), lane.edge));
  // Sandet: på flade strækninger fra havbunden og et par meter op.
  const sand = coast > 90 ? 9 : Math.min(9, Math.max(3.2 * (h - 2.1 - 1.5 * (valleyNoise(x / 13, z / 13, 9447, 2) - 0.5)), 14 * (slope - 0.4)));
  const beach = Math.max(1 - smooth(0, 0.35 + 2.6 * smooth(0.35, 0.7, valleyNoise(x / 15, z / 15, 9445, 2)), shore), 1 - smooth(-0.5, 2.5, sand));
  const patches = (0.55 + 0.25 * bog) * smooth(0.62 - 0.14 * bog, 0.74 - 0.1 * bog, valleyNoise(x / 8, z / 8, 9440, 2));
  // Slotspladsen er trådt hård.
  const yard = 0.8 * (1 - smooth(40, 62, Math.hypot(x - RAVEN_CASTLE.x, z - RAVEN_CASTLE.z)));
  // I lejren og på tømmerpladsen er græsset trådt væk midtpå, med totter langs gærdet.
  const ragged = 9 * (valleyNoise(x / 6, z / 6, 9455, 2) - 0.5);
  const trodden = 0.85 * Math.max(1 - smooth(13, 25, Math.hypot(x - SKOV_CAMP.x, z - SKOV_CAMP.z) + ragged), 1 - smooth(10, 23, Math.hypot(x - LUMBER_YARD.x, z - LUMBER_YARD.z) + ragged));
  const bare = Math.min(1, 0.45 * smooth(0.5, 0.95, slope) + wear + beach + patches + yard + trodden);
  const damp = Math.max(smooth(0.42, 0.66, valleyNoise(x / 55, z / 55, 9450, 2)), 1 - smooth(2, 15, shore), bog);
  const meadow = smooth(0.36, 0.56, valleyNoise(x / 48, z / 48, 9460, 3)) * (1 - shade * 0.92) * (1 - bare) * (1 - 0.7 * edge);
  return { cover: [meadow, shade, damp, bare], mask: [forest, road, shore, 0], tint: tint(x, z, shade, damp, 0, w), town: [sand, Math.min(lane.edge, 9), 9, Math.max(-9, Math.min(9, lane.side))] };
}

/** Ravneskoven, som valley*.ts tegner den. */
export const RAVEN_LAND: Land = {
  id: "raven",
  size: RAVEN_SIZE,
  tile: RAVEN_TILE,
  height: ravenHeight,
  forest: (x, z) => ravenForest(x, z),
  water: ravenWater,
  shore: ravenShore,
  rapids: ravenRapids,
  streams: () => {
    const { river, brook } = ravenWaters();
    return [river, brook];
  },
  joins: false,
  still: () => RAVEN_POOLS.map((p, i) => ({ x: p.x, z: p.z, r: p.r, level: ravenWaters().pools[i]!, depth: p.depth, shelf: p.r * 0.7, distance: (x: number, z: number) => poolDistance(i, x, z) })),
  trees: RAVEN_TREES,
  leaves: { oak: [0.98, 1, 0.9], beech: [1.08, 1.04, 0.8], spruce: [0.8, 0.9, 0.96], pine: [0.9, 0.94, 0.92], snag: [0.9, 0.9, 0.95] },
  props: ravenTile,
  slide: RAVEN_FROST_PASS,
  describe,
  tint,
  // Klippen kommer af stejlhed; først i de højeste fjelde er jorden bar.
  crag: [470, 620],
  // Kun Ravnebakken og Kanten ligger i blæsten; lien er skov, selv om den er høj.
  highland: (x, z) => {
    const w = ravenAreas(x, z);
    return Math.min(1, 0.8 * w[EDGE]! + 0.45 * w[HILL]!);
  },
  ruin: () => 0,
  paving: () => 9,
  sea: { level: RAVEN_SEA, distance: coastDistance },
  // Midterrabatten får lov at gro; hjulsporene og kanterne er bare.
  kept: (x, z) => {
    const { edge, side } = ravenLane(x, z);
    return edge < 0.1 && Math.abs(side) > 0.38;
  },
  air: ravenAir,
};
/** Hvor meget punktet hører til Ravnebakken (ravnenes skrig). */
export const ravenHill = (x: number, z: number) => ravenAreas(x, z)[HILL]!;
