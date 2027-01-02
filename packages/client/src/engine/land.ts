import type { Stream } from "@onlinerpg/shared";
import type { Prop } from "@onlinerpg/shared";
import type { TreeSpecies } from "./fractalTree";
import type { Cover } from "./landCover";

/** Stille vand: en sø, et hul i mosen. Bredden er en stjerneformet kurve om midten. */
export interface StillWater {
  x: number;
  z: number;
  /** Omtrent så langt (m) er der fra midten til bredden. */
  r: number;
  level: number;
  depth: number;
  /** Så mange meter fra bredden er bunden nået. */
  shelf: number;
  /** Afstand til bredden (m, negativ ude i vandet). */
  distance(x: number, z: number): number;
}

/** Luften i et område (Ravneskoven). Tallene ganges på zonens egne. */
export interface Air {
  /** Tæthed og højde af disen ved jorden, og hvor langt man ser. */
  mist: number;
  height: number;
  sight: number;
  shadow: [number, number, number];
  highlight: [number, number, number];
  saturation: number;
  exposure: number;
  /** Hvor meget fugle og insekter høres (0 = helt stille). */
  life: number;
  /** Terrænets højde her (m), så disen ved horisonten hviler på jorden og ikke på havet. */
  ground: number;
}

/**
 * Jorden i et punkt (se LandPatch i valleyMaps.ts). I Ravneskoven er de fire tal i `town` afstanden til sandet, til
 * Skovvejens kant, 9 og stedet på tværs af vejen; de læses af landets egen del af shaderen (valleyTerrain.ts).
 */
export interface GroundHere {
  cover: Cover;
  mask: [forest: number, road: number, shore: number, wheat: number];
  tint: [number, number, number];
  town: [cobble: number, gravel: number, field: number, crop: number];
}

/**
 * Et stort landskab, som valley*.ts kan tegne: Dalen (valleyLand.ts) og Ravneskoven (ravenLand.ts). Alt er de samme
 * formler, som serveren bruger.
 */
export interface Land {
  id: "valley" | "raven";
  size: number;
  /** Felternes side (m). */
  tile: number;
  height(x: number, z: number, widen?: number): number;
  /** Skovens tæthed (0-1). */
  forest(x: number, z: number): number;
  water(x: number, z: number): number | null;
  shore(x: number, z: number, reach?: number): number;
  rapids(x: number, z: number, reach?: number): number;
  /** Vandløbene. Det første er åen; de andre løber ud i den eller i stille vand. */
  streams(): readonly Stream[];
  /** Vandløb nr. to munder ud i det første. */
  joins: boolean;
  still(): readonly StillWater[];
  trees: readonly TreeSpecies[];
  /** Hver arts egen tone (ganges på farvemasken). */
  leaves: Readonly<Partial<Record<TreeSpecies, readonly [number, number, number]>>>;
  props(tx: number, tz: number): Prop[];
  /** Her ligger zonens faste sten. */
  slide: { x: number; z: number };
  /** `h` er terrænets højde i punktet. */
  describe(x: number, z: number, slope: number, h: number): GroundHere;
  tint(x: number, z: number, shade: number, damp: number, wheat: number): [number, number, number];
  /** Højderne (m), hvor klippen begynder at dække jorden, også hvor der er fladt. */
  crag: readonly [number, number];
  /** Højland (0-1) til stemning og lyde, og gammelt murværk (0-1). */
  highland(x: number, z: number): number;
  ruin(x: number, z: number): number;
  paving(x: number, z: number): number;
  /** Havet: vandspejlet og afstanden til kysten (m, negativ ude i vandet). */
  sea?: { level: number; distance(x: number, z: number): number };
  /** Her gror der ingenting, og der ligger ingen løse sten (kørebanen). */
  kept?(x: number, z: number): boolean;
  air?(x: number, z: number): Air;
}
