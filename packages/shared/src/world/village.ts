/**
 * Landsbyen ved startpladsen. Modellerne er fra KayKit Medieval Hexagon
 * Pack (models/village), som er i "brætspilsskala"; de skaleres op med
 * VILLAGE_SCALE. Hver model placeres med midten af sin grundflade i (x, z)
 * og drejes rotY om lodret; døren vender mod +z før drejningen.
 */

/** Modellernes skala i spillet (døre bliver ca. 2,2 m høje). */
export const VILLAGE_SCALE = 5;
/** Terrænet er helt fladt inden for denne radius og glider over i bakker udenfor. */
export const VILLAGE_FLAT_RADIUS = 30;
export const VILLAGE_BLEND_RADIUS = 46;

interface VillageModelDef {
  /** Bredde (x), højde og dybde (z) ved skala 1 (målt på modellerne). */
  size: readonly [number, number, number];
  /** Kolliderer figurer med den? (små ting som spande og sække gør ikke.) */
  solid: boolean;
  /** Hvor stor en del af grundfladen der kolliderer (tagudhæng og trapper stikker ud). */
  shrink?: number;
  /**
   * Kolliderende kasse i meter (bredde x, dybde z, højde), hvis den ikke er
   * size × shrink. Højden følger de realistiske huse med tag, så kameraet
   * ikke kan komme ind under tagene. Et fjerde tal flytter kassen langs
   * bygningens z (før drejningen), fx kirken, hvis tårn står bag skibet. Bruges til husene, så kollisionen følger væggene i både
   * KayKit-husene og de realistiske huse (engine/realisticVillage.ts), som
   * samles af moduler på 2 m og skaleres til netop disse mål.
   */
  footprint?: readonly [number, number, number] | readonly [number, number, number, number];
}

export const VILLAGE_MODELS = {
  tavern: { size: [1.17, 1.4, 1.33], solid: true, footprint: [5.7, 5.7, 10.4] },
  home_a: { size: [0.79, 0.93, 0.85], solid: true, footprint: [3.8, 3.8, 6.4] },
  home_b: { size: [0.87, 1.28, 1.1], solid: true, footprint: [3.6, 5.4, 8.7] },
  /** Dalens landsby Floddal (kun den realistiske stil): laugshus med fløj, et bredt hus og vandmøllen. */
  guildhall: { size: [1.38, 2.9, 1.84], solid: true, footprint: [6.9, 9.2, 14.5] },
  guildwing: { size: [0.92, 1.5, 0.92], solid: true, footprint: [4.6, 4.6, 8] },
  home_c: { size: [1.14, 1.3, 0.76], solid: true, footprint: [5.7, 3.8, 6.4] },
  watermill: { size: [1.22, 2.2, 1.22], solid: true, footprint: [6.1, 6.1, 11] },
  market: { size: [1.8, 0.98, 1.32], solid: true, footprint: [6.6, 4.4, 8.7] },
  blacksmith: { size: [1.29, 0.99, 1.25], solid: true, footprint: [5.7, 5.7, 7.5] },
  well: { size: [0.65, 0.83, 0.75], solid: true, shrink: 0.7 },
  church: { size: [1.03, 1.65, 1.15], solid: true, footprint: [5.7, 11.4, 18, -2.7] },
  windmill: { size: [1.13, 1.46, 0.82], solid: true, footprint: [3.6, 3.6, 14.2] },
  fence: { size: [0.1, 0.55, 1.15], solid: true },
  barrel: { size: [0.2, 0.21, 0.2], solid: true, shrink: 0.8 },
  crate: { size: [0.21, 0.21, 0.21], solid: true, shrink: 0.9 },
  crate_small: { size: [0.14, 0.14, 0.14], solid: false },
  sack: { size: [0.11, 0.06, 0.16], solid: false },
  wheelbarrow: { size: [0.24, 0.19, 0.51], solid: true, shrink: 0.8 },
  tent: { size: [0.52, 0.52, 0.52], solid: true, shrink: 0.6 },
  weaponrack: { size: [0.2, 0.24, 0.13], solid: true, shrink: 0.8 },
  flag: { size: [0.06, 0.28, 0.26], solid: false },
  bucket: { size: [0.14, 0.1, 0.14], solid: false },
  lumber: { size: [0.69, 0.21, 0.33], solid: true, shrink: 0.85 },
  target: { size: [0.24, 0.3, 0.14], solid: true, shrink: 0.6 },
} as const satisfies Record<string, VillageModelDef>;

export type VillageModel = keyof typeof VILLAGE_MODELS;

export interface VillagePiece {
  model: VillageModel;
  x: number;
  z: number;
  rotY: number;
}

/** Drejning så døren vender mod landsbyens plads (origo). */
const facingPlaza = (x: number, z: number) => Math.atan2(-x, -z);
const piece = (model: VillageModel, x: number, z: number, rotY = facingPlaza(x, z)): VillagePiece => ({
  model,
  x,
  z,
  rotY,
});

/** Hegnet mod nord (mod skeletlejren) med en åbning til stien. */
function fenceLine(): VillagePiece[] {
  const length = VILLAGE_MODELS.fence.size[2] * VILLAGE_SCALE;
  const out: VillagePiece[] = [];
  for (let i = 0; i < 3; i++) {
    const offset = 4 + length / 2 + i * length;
    out.push(piece("fence", offset, 30, Math.PI / 2), piece("fence", -offset, 30, Math.PI / 2));
  }
  return out;
}

export const VILLAGE: readonly VillagePiece[] = [
  // Bygninger rundt om pladsen.
  piece("tavern", -17, 0),
  piece("market", 15, -5),
  piece("blacksmith", 15, 11),
  piece("church", 0, -21),
  piece("home_a", -13, 15),
  piece("home_b", -14, -15),
  piece("home_a", -2, 22),
  piece("home_b", 9, 23),
  piece("windmill", 24, -22),
  piece("well", -6, 8),
  // Ting omkring markedet og smedjen.
  piece("barrel", 9.5, -11, 0.3),
  piece("barrel", 10.6, -11.6, 1.2),
  piece("crate", 20.5, 1, 0.2),
  piece("crate_small", 21.2, 2.2, 0.8),
  piece("sack", 19.6, 2, 0.5),
  piece("weaponrack", 9, 15.5, -0.9),
  piece("bucket", 10.2, 14, 0),
  // Øvepladsen øst for smedjen.
  piece("tent", 23, 18, -2.2),
  piece("target", 25.5, 9, -Math.PI / 2),
  piece("target", 25.5, 5, -Math.PI / 2),
  // Ved husene.
  piece("wheelbarrow", -8, 19.5, 2.4),
  piece("lumber", -20, 10, 1.2),
  piece("barrel", -12, 6.5, 0),
  piece("sack", 19, -17, 0.4),
  piece("sack", 19.8, -16.4, 1.7),
  piece("crate", -20.5, -9, 0.4),
  ...fenceLine(),
];

/**
 * Den kolliderende kasse for en del: centrum (x, z) i verden og halve mål
 * langs delens egne akser (drejet rotY).
 */
export function pieceFootprint(p: VillagePiece): { x: number; z: number; halfX: number; halfZ: number; height: number } | null {
  const def: VillageModelDef = VILLAGE_MODELS[p.model];
  if (!def.solid) return null;
  const [w, h, d] = def.size;
  if (def.footprint) {
    const [fw, fd, fh, dz = 0] = def.footprint;
    return { x: p.x + Math.sin(p.rotY) * dz, z: p.z + Math.cos(p.rotY) * dz, halfX: fw / 2, halfZ: fd / 2, height: fh };
  }
  const height = h * VILLAGE_SCALE;
  const k = (def.shrink ?? 1) * VILLAGE_SCALE;
  return { x: p.x, z: p.z, halfX: (w * k) / 2, halfZ: (d * k) / 2, height };
}
