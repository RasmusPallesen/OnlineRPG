import type { Spot, ThingKind } from "./floddal";

/**
 * Karavanepladsen (6.141): handelsfolkets teltlejr ved flodvejen, halvvejs mellem Floddal og højlandet. Kun data og
 * lidt regning, så server og klient bygger det samme. Lejren har sit eget koordinatsystem: `a` langs vejen (mod øst,
 * væk fra Floddal), `b` væk fra vejen (mod nord), med bålet i (0, 0) og vejen ved b = -40.
 */
export const TRADE_CAMP = { x: -460, z: 412 } as const;
const A = { x: -0.92, z: 0.392 } as const;
const B = { x: 0.392, z: 0.92 } as const;

export const campPoint = (a: number, b: number) => ({ x: TRADE_CAMP.x + A.x * a + B.x * b, z: TRADE_CAMP.z + A.z * a + B.z * b });
/** Drejningen, så en tings forside (lokal +z) vender mod retningen (a, b). */
export const campFacing = (a: number, b: number) => Math.atan2(A.x * a + B.x * b, A.z * a + B.z * b);

/** Hvor lejrens sti møder flodvejen. */
export const TRADE_CAMP_ENTRANCE = campPoint(0, -38.5);
/** Stien fra vejen ind til bålpladsen. */
export const TRADE_CAMP_PATH: ReadonlyArray<readonly [x: number, z: number]> = [-40, -30, -20, -9].map((b) => {
  const p = campPoint(0, b);
  return [p.x, p.z] as const;
});
/** Så langt fra bålet vokser der ingen vilde træer og ligger ingen sten (m). */
export const TRADE_CAMP_CLEAR = 32;
export const tradeCampDistance = (x: number, z: number) => Math.hypot(x - TRADE_CAMP.x, z - TRADE_CAMP.z);
/** Afstand (m) til kanten af den trampede plads om bålet; negativ inde på den. */
export const tradeCampYard = (x: number, z: number) => tradeCampDistance(x, z) - 10.5;

/** Ting, kun lejren har; mål som THINGS i floddal.ts (0 i højden: kan gås igennem). */
export const CAMP_THINGS = {
  /** Åben markedspavillon på stolper. */
  pavilion: [7, 0, 5],
  tent_ridge: [3.4, 2.5, 4.4],
  tent_round: [4.6, 3.4, 4.6],
  /** Vogn med lærred på buer. */
  caravan: [2.2, 2.9, 4.4],
  campfire: [1.5, 0.5, 1.5],
  pennant: [0.25, 5, 0.25],
  /** Et tæppe med varer. */
  wares: [2.4, 0, 1.5],
} as const satisfies Record<string, readonly [number, number, number]>;
export type CampThingKind = keyof typeof CAMP_THINGS;

/** Tingene i lejren: slags, plads (a, b) og retningen, forsiden vender. */
export const CAMP_PLACED: ReadonlyArray<readonly [ThingKind | CampThingKind, number, number, Spot]> = [
  ["campfire", 0, 0, [0, 1]],
  ["bench", -3.1, 0.6, [1, 0]], ["bench", 3.1, 0.6, [-1, 0]], ["bench", 0, 3.3, [0, -1]],
  // Hjemstenen, som man møder den på vej ind.
  ["homestone", 6.8, -11, [-1, -0.2]],
  // Pavillonen for enden af pladsen.
  ["pavilion", 0, 14.8, [0, -1]], ["table", 0, 15.4, [0, 1]], ["barrels", -2.2, 16.6, [0, -1]], ["crates", 2.4, 16.6, [0, -1]],
  // Teltene i en ring med åbningen ind mod bålet.
  ["tent_round", -13.5, 13.5, [1, -1]], ["tent_round", 14, 13, [-1, -0.9]],
  ["tent_ridge", -18.5, 2.5, [1, 0]], ["tent_ridge", 19, 2, [-1, 0]], ["tent_ridge", -15.5, -9.5, [1, 0.6]], ["tent_ridge", 14.5, -14, [-1, 0.8]],
  ["tent_ridge", -22.5, 11.5, [1, -0.5]], ["tent_ridge", 6.5, 24, [-0.2, -1]],
  // Boderne og tæpperne med varer.
  ["stall_red", -9.4, 4.4, [1, -0.3]], ["stall_green", 9.4, 4.4, [-1, -0.3]], ["stall_blue", -8.4, -7, [1, 0.6]],
  ["wares", -6.6, 9.8, [0.6, -1]], ["wares", 6.8, 9.8, [-0.6, -1]],
  // Vognene yderst.
  ["caravan", -23, -5, [0.15, 1]], ["caravan", 23.5, 9.5, [0.3, -1]], ["caravan", -5.5, 23.5, [1, 0.2]], ["cart", 21.5, -7, [-0.3, 1]],
  ["hayrack", 23.6, -12.5, [1, 0.3]], ["trough", 19.5, -12.5, [0.2, 1]], ["haybale", 25.5, -8.5, [1, 0]],
  // Resten af læsset.
  ["sacks", -12, 0.6, [1, 0]], ["crates", 12.4, 0.4, [-1, 0.2]], ["baskets", -5.4, -9.8, [1, 0.4]], ["barrel", -11.6, -4.6, [1, 0]], ["barrels", 11, -7.4, [-1, 0.3]],
  ["crates", -20, -2, [0.4, 1]], ["sacks", 20.6, 7, [-1, 0]], ["laundry", -19, 19, [1, -0.8]], ["woodpile", 13, 21.5, [-0.4, -1]], ["chopping", 9.8, 20.4, [0, 1]], ["wheels", -8.8, 21, [0.2, -1]],
  ["pennant", -3.2, -34, [1, 0]], ["pennant", 3.2, -34, [1, 0]], ["pennant", 0, 19, [1, 0]], ["signpost", 4.6, -36.8, [0, -1]],
];

/** Lygterne (a, b); de vender ind mod midten. */
export const CAMP_LAMPS: readonly Spot[] = [[-2.8, -27], [2.8, -18], [-2.8, -11.5], [-5.2, 13], [5.2, 13], [-13.6, -3], [13.4, -3.6], [15.6, 7.6], [-15.4, 7.6]];
export const CAMP_TREES: ReadonlyArray<readonly ["oak" | "beech", number, number, number]> = [["oak", -28.5, 17, 1.8], ["beech", 27.5, 19, 1.7], ["oak", -28, -13, 1.5], ["oak", 18, 27.5, 1.6]];
