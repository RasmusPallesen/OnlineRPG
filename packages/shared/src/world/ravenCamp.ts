import { THINGS, type ThingKind } from "./floddal";
import { CAMP_THINGS, type CampThingKind } from "./tradeCamp";

/**
 * Skovbrynet (6.197): Skovvagtens lejr og Hugstens tømmerplads. Kun data, så server og klient bygger det samme.
 * Pladserne er i meter fra midten af stedet (x mod vest, z mod nord), og hver ting vender forsiden mod et punkt.
 */
export const SKOV_CAMP = { x: -1120, z: -165 } as const;
export const LUMBER_YARD = { x: -1190, z: -450 } as const;

/** Ting, kun Ravneskoven har; mål som THINGS i floddal.ts (0 i højden: kan gås igennem). */
export const RAVEN_THINGS = {
  /** Skovvagtens bjælkehus med svalegang. */
  lodge: [8.2, 3.4, 6.2],
  log_hut: [4.6, 2.8, 4.2],
  /** Et fag af gærdet om lejren: spidse, kløvede stammer. */
  stockade: [4.2, 1.9, 0.5],
  lookout: [2.8, 7.4, 2.8],
  /** Husenes bannere. */
  banner_dragon: [0.3, 4.4, 0.3],
  banner_light: [0.3, 4.4, 0.3],
  banner_guild: [0.3, 4.4, 0.3],
  banner_blood: [0.3, 4.4, 0.3],
  /** En stabel fældede stammer, lagt op til vognene. */
  log_stack: [3.6, 1.9, 5.6],
  /** En af de gamle ege, som den faldt. */
  felled_oak: [1.9, 1.5, 9.4],
  oak_stump: [2.8, 0.7, 2.8],
  saw_trestle: [1.5, 1.1, 3.4],
  /** Syv økser i en pæn række. Ingen af dem er blodige. */
  axe_row: [4.2, 1.2, 0.5],
  /** Stubben, nissen får sin grød på. */
  porridge_stump: [0.9, 0.5, 0.9],
  /** Den sidste milepæl, med en ravn på. */
  raven_post: [0.4, 1.9, 0.4],
} as const satisfies Record<string, readonly [number, number, number]>;
export type RavenThingKind = keyof typeof RAVEN_THINGS;

export type RavenPlaced = readonly [kind: RavenThingKind | CampThingKind | ThingKind, dx: number, dz: number, tx: number, tz: number];

/** En ting i afstanden `r` og vinklen `deg` fra midten (0 = nord, 90 = vest) med forsiden ind mod bålet. */
const ring = (kind: RavenPlaced[0], deg: number, r: number, tx = 0, tz = 0): RavenPlaced => {
  const a = (deg / 180) * Math.PI;
  return [kind, Math.sin(a) * r, Math.cos(a) * r, tx, tz];
};
/** Stien fra Skovvejen kommer ind fra sydøst. */
const GATE = 225;
const STOCKADE = 30;

export const SKOV_CAMP_PLACED: readonly RavenPlaced[] = [
  ["campfire", 0, 0, 0, 1],
  ring("bench", 20, 3.2), ring("bench", 110, 3.2), ring("bench", 290, 3.2),
  // Bag bålet, lige over for lågen: huset, hvor Skovvagten sover, og hvor der altid er lys.
  ring("lodge", 45, 17.5),
  ring("log_hut", 92, 19), ring("log_hut", 358, 19),
  ring("homestone", 207, 13.5, -22, -9),
  // Husenes udsendinge: hver sit telt og så langt fra hinanden, som pladsen tillader.
  ring("tent_round", 128, 19), ring("banner_dragon", 115, 16.5),
  ring("tent_round", 325, 19), ring("banner_light", 338, 16),
  ring("tent_ridge", 165, 20.5), ring("banner_guild", 176, 17.5),
  ring("tent_round", 285, 21.5), ring("banner_blood", 273, 18.5),
  // Køkken og handel.
  ring("table", 65, 8.2), ring("barrels", 74, 10.8), ring("stall_green", 150, 11), ring("sacks", 138, 13.2), ring("stall_red", 255, 12), ring("crates", 266, 14),
  ring("woodpile", 24, 10.4), ring("chopping", 10, 11.6), ring("laundry", 70, 25), ring("trough", 195, 24), ring("cart", 205, 21),
  ring("lookout", 241, 25.5), ring("signpost", 218, 32.5, -60, -60),
  // Gærdet hele vejen rundt med én låge.
  ...Array.from({ length: 41 }, (_, i) => i * (360 / 41)).filter((deg) => Math.abs(((deg - GATE + 540) % 360) - 180) > 8.5).map((deg) => ring("stockade", deg, STOCKADE, Math.sin((deg / 180) * Math.PI) * 60, Math.cos((deg / 180) * Math.PI) * 60)),
];

/** Tømmerpladsen: vejen kommer ind fra nordvest, og skoven begynder igen bag den lange bænk mod vest. */
export const LUMBER_PLACED: readonly RavenPlaced[] = [
  ["log_stack", -8, 12, -8, 0], ["log_stack", -13, 11.5, -13, 0], ["log_stack", -20, 5, 0, 5], ["felled_oak", -6, -12, 20, -16],
  ["oak_stump", -19, -14, 0, 0], ["oak_stump", 6, -24, 0, 0], ["oak_stump", -4, -25, 3, 2], ["oak_stump", 22, -14, 0, 0],
  ["saw_trestle", 0, 2, 9, 4], ["saw_trestle", -6, -3, 0, 0], ["chopping", 4, 7.4, 0, 0], ["woodpile", -2.5, 9, 0, 0], ["cart", 9.5, 12.5, 20, 20], ["wheels", 13.5, 10.5, 0, 0],
  // Holdets telte. Maden står stadig på bordet.
  ["tent_ridge", 17, 2.5, 6, 0], ["tent_ridge", 17.5, -5, 6, -3], ["tent_ridge", 4, 20, 4, 8], ["table", 9.5, -1.5, 0, 0], ["bench", 9.8, -4, 9.8, 0], ["bench", 9.2, 1, 9.2, -4], ["barrels", 12.8, 16.8, 8, 8], ["sacks", 21.6, 0.5, 10, 0],
  ["axe_row", 24.5, -8.5, 8, -5], ["porridge_stump", -24, -4, 0, 0], ["grindstone", 12, -8, 0, -8],
];

/** Lygterne (dx, dz, hvad de vender mod). */
export const SKOV_CAMP_LAMPS: ReadonlyArray<readonly [number, number]> = [[-19.4, -23.6], [-23.6, -19.4], [-11.4, -8.2], [-3, -12.6], [7.2, 11.6], [15.5, 7.6], [13.4, -8.8], [-7.5, 11.2], [-16, 1.5]];
export const LUMBER_LAMPS: ReadonlyArray<readonly [number, number]> = [[17, 17], [12.6, -1], [-10, 2]];

/** De tre gamle ege, saltsyderne vil have, og som vagten vil beholde. */
export const OLD_OAKS = [
  { x: -1010, z: -176, scale: 2.9 },
  { x: -1236, z: -330, scale: 2.7 },
  { x: -1012, z: -430, scale: 3.1 },
] as const;
export const oldOakDistance = (x: number, z: number) => Math.min(...OLD_OAKS.map((o) => Math.hypot(x - o.x, z - o.z)));

/** Den sidste milepæl før Den Tavse Skov, hvor ravnen sidder. */
export const RAVEN_POST = { x: -846, z: -366.6, rotY: 0 } as const;
/** Sporene efter tømmerholdet: fra økserne og ind under de gamle ege. */
export const LUMBER_TRACKS = [
  { x: LUMBER_YARD.x + 22.4, z: LUMBER_YARD.z - 7 },
  { x: LUMBER_YARD.x + 9.6, z: LUMBER_YARD.z - 6.2 },
  { x: -1104, z: -478 },
] as const;

export interface RavenSpot {
  kind: RavenPlaced[0];
  x: number;
  z: number;
  rotY: number;
  size: readonly [number, number, number];
}
const SIZES = { ...THINGS, ...CAMP_THINGS, ...RAVEN_THINGS } as Record<RavenPlaced[0], readonly [number, number, number]>;
const spots = (site: { x: number; z: number }, placed: readonly RavenPlaced[]): RavenSpot[] =>
  placed.map(([kind, dx, dz, tx, tz]) => ({ kind, x: site.x + dx, z: site.z + dz, rotY: Math.atan2(tx - dx, tz - dz), size: SIZES[kind] }));
/** Alle tingene i Skovbrynet, stedvis. */
export const RAVEN_PLACES: ReadonlyArray<{ id: string; spots: readonly RavenSpot[] }> = [
  { id: "lejren", spots: spots(SKOV_CAMP, SKOV_CAMP_PLACED) },
  { id: "toemmerpladsen", spots: spots(LUMBER_YARD, LUMBER_PLACED) },
  { id: "milepaelen", spots: [{ kind: "raven_post", ...RAVEN_POST, size: RAVEN_THINGS.raven_post }] },
];
export const RAVEN_LAMPS = [...SKOV_CAMP_LAMPS.map(([dx, dz]) => ({ x: SKOV_CAMP.x + dx, z: SKOV_CAMP.z + dz, rotY: Math.atan2(-dx, -dz) })), ...LUMBER_LAMPS.map(([dx, dz]) => ({ x: LUMBER_YARD.x + dx, z: LUMBER_YARD.z + dz, rotY: Math.atan2(-dx, -dz) }))];
/** Hjemstenen, og pladsen foran den, hvor man vågner. */
const stone = RAVEN_PLACES[0]!.spots.find((s) => s.kind === "homestone")!;
export const SKOV_HOMESTONE = { x: stone.x, z: stone.z } as const;
export const SKOV_SPAWN = { x: SKOV_CAMP.x - 8.5, z: SKOV_CAMP.z - 9.5 } as const;
