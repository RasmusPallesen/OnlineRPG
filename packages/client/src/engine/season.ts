import * as THREE from "three";
import { yearDay } from "@onlinerpg/shared";
import type { Grade } from "./colorGrade";
import type { TreeSpecies } from "./fractalTree";
import type { MoteAmounts } from "./valleyMotes";

/**
 * Årstidens farver i Dalen og Lindevang. Alt er kurver over dagen i året (0 = 1. januar, 30 dage pr. måned), og
 * materialerne læser de færdige tal som uniforms. Et skift koster derfor intet: hverken nye teksturer, nye planter
 * eller nye shadere. Tallene er forhold til sommerens farver, så juli ser ud, som zonerne er malet.
 */

/** Dagen i året for den `day`. i måned `month`. */
const on = (day: number, month: number) => (month - 1) * 30 + day - 1;

/** En kurve gennem årets punkter [dag, værdi]; den går i ring over nytår. Bløde overgange mellem punkterne. */
type Curve = ReadonlyArray<readonly [day: number, value: number]>;
export function curveAt(curve: Curve, day: number): number {
  let i = curve.findIndex(([d]) => d > day);
  if (i < 0) i = 0;
  const [d1, v1] = curve[i]!;
  const [d0, v0] = curve[(i + curve.length - 1) % curve.length]!;
  const span = (d1 - d0 + 360) % 360 || 360;
  const t = ((day - d0 + 360) % 360) / span;
  return v0 + (v1 - v0) * t * t * (3 - 2 * t);
}

type Rgb = readonly [number, number, number];
const mix = (a: Rgb, b: Rgb, t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const ONE: Rgb = [1, 1, 1];

// ---------------------------------------------------------------- løv

/** En løvtræsarts år: hvornår det springer ud, gulner og visner, og farverne i forhold til bladets lyshed. */
interface LeafYear {
  bud: number;
  turn: number;
  /** Den klare efterårsfarve og den visne farve, den ender som. */
  gold: Rgb;
  brown: Rgb;
}
const LEAF_YEARS: Partial<Record<TreeSpecies, LeafYear>> = {
  willow: { bud: on(25, 3), turn: on(8, 10), gold: [1.55, 1.28, 0.26], brown: [0.92, 0.8, 0.54] },
  birch: { bud: on(8, 4), turn: on(22, 9), gold: [2.3, 1.55, 0.18], brown: [0.92, 0.7, 0.46] },
  beech: { bud: on(16, 4), turn: on(28, 9), gold: [2.25, 1.0, 0.16], brown: [1.08, 0.66, 0.4] },
  oak: { bud: on(25, 4), turn: on(4, 10), gold: [1.95, 1.12, 0.24], brown: [0.94, 0.66, 0.42] },
};
/** Så mange dage er løvet om at springe ud og om at gulne, fra det første træ til det sidste. */
const BUD_DAYS = 18;
const TURN_DAYS = 30;

export interface LeafLook {
  /** Ganges på det grønne løv. */
  tint: [number, number, number];
  /** Farven, det visne løv får (ganget med bladets lyshed). */
  dry: [number, number, number];
  /** Hvor langt arten er i sit løvskifte: 0 = alle træer er grønne, 1 = alle er visne. */
  turn: number;
}

const FRESH: Rgb = [1.32, 1.24, 0.72];
const LATE: Rgb = [0.95, 0.92, 0.88];

export function leafLook(species: TreeSpecies, day: number): LeafLook {
  const y = LEAF_YEARS[species];
  if (!y) {
    // Nåletræerne: lyse skudspidser i maj og juni, lidt mattere og køligere om vinteren.
    const shoots = curveAt([[on(25, 4), 0], [on(25, 5), 1], [on(5, 7), 0]], day);
    const cold = curveAt([[on(1, 3), 1], [on(20, 4), 0], [on(20, 10), 0], [on(10, 12), 1]], day);
    return { tint: mix(mix(ONE, [1.16, 1.18, 0.9], shoots), [0.9, 0.93, 0.98], cold), dry: [1, 1, 1], turn: 0 };
  }
  const turn = curveAt([[y.bud, 1], [y.bud + BUD_DAYS, 0], [y.turn, 0], [y.turn + TURN_DAYS, 1]], day);
  const fresh = curveAt([[y.bud, 1], [y.bud + BUD_DAYS, 1], [on(20, 6), 0], [on(20, 11), 0]], day);
  const late = curveAt([[on(15, 7), 0], [on(5, 9), 1], [on(20, 11), 0]], day);
  const wither = curveAt([[y.bud, 1], [y.bud + BUD_DAYS, 0], [y.turn + TURN_DAYS * 0.75, 0], [y.turn + TURN_DAYS + 18, 1]], day);
  return { tint: mix(mix(ONE, FRESH, fresh), LATE, late), dry: mix(y.gold, y.brown, wither), turn };
}

// ---------------------------------------------------------------- jord og planter

export interface GroundLook {
  /** Ganges på græssets farve, og hvor meget af det der er vissent (0-1). */
  grass: [number, number, number];
  dry: number;
  /** Græssets højde i forhold til sommerens. */
  height: number;
  /** Bregner, siv og andet, der visner helt om vinteren (0-1). */
  wilt: number;
  /** Engenes blomster og forårets hvide anemoner i skovbunden (0-1). */
  bloom: number;
  anemone: number;
  /** Åkander på søen (0-1). */
  lily: number;
  /** Ganges på skovbunden. */
  forest: [number, number, number];
}

export function groundLook(day: number): GroundLook {
  const fresh = curveAt([[on(15, 3), 0], [on(28, 4), 1], [on(25, 5), 0.8], [on(1, 7), 0]], day);
  const cold = curveAt([[on(1, 3), 1], [on(20, 4), 0], [on(1, 10), 0], [on(10, 12), 1]], day);
  const fall = curveAt([[on(1, 4), 0.55], [on(10, 5), 0], [on(28, 9), 0], [on(28, 10), 1]], day);
  return {
    grass: mix(mix(ONE, [1.0, 1.1, 0.86], fresh), [0.86, 0.84, 0.88], cold),
    dry: curveAt([[on(10, 3), 0.72], [on(25, 4), 0.06], [on(15, 6), 0], [on(15, 7), 0], [on(20, 8), 0.24], [on(25, 9), 0.22], [on(1, 12), 0.7]], day),
    height: curveAt([[on(10, 3), 0.55], [on(10, 5), 0.85], [on(15, 6), 1], [on(1, 9), 0.98], [on(1, 12), 0.6]], day),
    wilt: curveAt([[on(15, 4), 1], [on(20, 5), 0], [on(5, 9), 0], [on(5, 11), 1]], day),
    bloom: curveAt([[on(1, 4), 0], [on(10, 5), 1], [on(5, 7), 1], [on(5, 9), 0.35], [on(20, 10), 0]], day),
    anemone: curveAt([[on(22, 3), 0], [on(12, 4), 1], [on(8, 5), 1], [on(28, 5), 0]], day),
    lily: curveAt([[on(20, 4), 0], [on(10, 6), 1], [on(10, 9), 1], [on(5, 11), 0]], day),
    forest: mix(ONE, [1.45, 1.12, 0.86], fall),
  };
}

// ---------------------------------------------------------------- luften

/** Hvor meget der svæver af hver slags i forhold til den travleste tid, og om bladene er visne. */
export interface AirLook {
  pollen: number;
  seeds: number;
  leaves: number;
  insects: number;
  withered: number;
}

export function airLook(day: number): AirLook {
  return {
    pollen: curveAt([[on(15, 3), 0], [on(1, 5), 1], [on(20, 7), 0.9], [on(25, 9), 0.1], [on(1, 11), 0]], day),
    seeds: curveAt([[on(25, 4), 0], [on(25, 5), 1], [on(25, 8), 1], [on(10, 10), 0]], day),
    leaves: curveAt([[on(1, 4), 0.1], [on(1, 6), 0.25], [on(10, 9), 0.6], [on(15, 10), 2.4], [on(20, 11), 1.8], [on(25, 12), 0.15]], day),
    insects: curveAt([[on(20, 4), 0], [on(10, 6), 1], [on(20, 8), 1], [on(10, 10), 0]], day),
    withered: curveAt([[on(10, 4), 1], [on(15, 5), 0.1], [on(1, 9), 0.25], [on(10, 10), 1]], day),
  };
}

export function seasonMotes(m: MoteAmounts, air: AirLook): MoteAmounts {
  return { pollen: m.pollen * air.pollen, seeds: m.seeds * air.seeds, leaves: Math.min(1, m.leaves * air.leaves), fireflies: m.fireflies * air.insects, gnats: m.gnats * air.insects };
}

// ---------------------------------------------------------------- farvetonen

/** Et lille skub til hele billedet: køligt og afdæmpet om vinteren, varmt om efteråret. */
export function seasonGrade(g: Grade, day: number) {
  const winter = curveAt([[on(20, 1), 1], [on(15, 4), 0], [on(1, 11), 0]], day);
  const autumn = curveAt([[on(5, 9), 0], [on(15, 10), 1], [on(5, 12), 0]], day);
  g.saturation *= 1 - 0.1 * winter + 0.04 * autumn;
  g.highlight.r *= 1 - 0.02 * winter + 0.03 * autumn;
  g.highlight.b *= 1 + 0.03 * winter - 0.04 * autumn;
  g.shadow.b *= 1 + 0.04 * winter;
}

// ---------------------------------------------------------------- uniforms

interface LeafUniforms {
  uLeafTint: { value: THREE.Vector3 };
  /** Farven af det visne løv og løvskiftet (w). */
  uLeafDry: { value: THREE.Vector4 };
}
const leaves = new Map<TreeSpecies, LeafUniforms>();
/** Artens tal; det samme objekt hver gang, så alle materialer skifter sammen. */
export function leafUniforms(species: TreeSpecies): LeafUniforms {
  let u = leaves.get(species);
  if (!u) {
    const look = leafLook(species, today);
    leaves.set(species, (u = { uLeafTint: { value: new THREE.Vector3(...look.tint) }, uLeafDry: { value: new THREE.Vector4(...look.dry, look.turn) } }));
  }
  return u;
}

export const groundUniforms = {
  /** Græssets tone og hvor vissent det er (w). */
  uSeasonGrass: { value: new THREE.Vector4(1, 1, 1, 0) },
  uSeasonForest: { value: new THREE.Vector3(1, 1, 1) },
  /** Den fjerne skov, som kun er en farve på jorden: dalens løv i gennemsnit. */
  uSeasonCanopy: { value: new THREE.Vector3(0.045, 0.072, 0.02) },
};
/** Planternes egne tal: højde og hvor stor en del der står (0-1). */
export const plantSeason = {
  uSeasonHeight: { value: 1 },
  uSeasonWilt: { value: 0 },
  uSeasonBloom: { value: 1 },
  uSeasonAnemone: { value: 0 },
  uSeasonLily: { value: 1 },
};

/** Årstiden, der tegnes med lige nu. Spillet sætter den hver frame. */
let today = on(15, 7);
let shown = -1;
export const season = { day: today, air: airLook(today) };

export function setSeason(days: number) {
  today = season.day = yearDay(days);
  // Farverne rykker sig først synligt på timer; de regnes om et par gange pr. spildøgn.
  if (Math.abs(today - shown) < 0.2) return;
  shown = today;
  for (const [species, u] of leaves) {
    const look = leafLook(species, today);
    u.uLeafTint.value.set(...look.tint);
    u.uLeafDry.value.set(...look.dry, look.turn);
  }
  const g = groundLook(today);
  groundUniforms.uSeasonGrass.value.set(...g.grass, g.dry);
  groundUniforms.uSeasonForest.value.set(...g.forest);
  groundUniforms.uSeasonCanopy.value.set(...canopyColor(today));
  plantSeason.uSeasonHeight.value = g.height;
  plantSeason.uSeasonWilt.value = g.wilt;
  plantSeason.uSeasonBloom.value = g.bloom;
  plantSeason.uSeasonAnemone.value = g.anemone;
  plantSeason.uSeasonLily.value = g.lily;
  season.air = airLook(today);
}

const lightness = (c: Rgb) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
/** Den fjerne skovs farve: eg og bøg fylder mest, med lidt gran imellem. */
export function canopyColor(day: number): [number, number, number] {
  const green: Rgb = [0.045, 0.072, 0.02];
  const l = lightness(green);
  const sum: [number, number, number] = [0, 0, 0];
  for (const [species, share] of [["oak", 0.45], ["beech", 0.4], ["spruce", 0.15]] as const) {
    const { tint, dry, turn } = leafLook(species, day);
    for (const c of [0, 1, 2] as const) sum[c] += share * (green[c] * tint[c] + (dry[c] * l - green[c] * tint[c]) * turn);
  }
  return sum;
}

/**
 * GLSL: løvets farve for et træ. `lot` (0-1) er træets tilfældige tal, så nogle træer skifter før andre, og `inner`
 * (0-1) bladets plads: de yderste blade gulner først.
 */
export const LEAF_SEASON_GLSL = /* glsl */ `
float leafLot(vec2 at) { return fract(sin(dot(floor(at * 10.0 + 0.5), vec2(0.129898, 0.78233))) * 43758.5453); }
vec3 leafSeason(vec3 c, vec3 tint, vec4 dry, float lot, float inner) {
  float gone = dry.w <= 0.0 ? 0.0 : dry.w >= 1.0 ? 1.0 : smoothstep(0.0, 1.0, dry.w * 2.2 - lot * 0.8 - inner * 0.4);
  // Træerne visner i lidt forskellige toner.
  vec3 old = dry.rgb * vec3(0.9 + 0.2 * lot, 1.08 - 0.16 * lot, 1.0) * dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(c * tint, old, gone);
}`;

/** GLSL: græssets farve. `spot` (0-1) er stedets variation; det visne kommer i pletter. */
export const GRASS_SEASON_GLSL = /* glsl */ `
uniform vec4 uSeasonGrass;
vec3 grassSeason(vec3 c, float spot) {
  float old = clamp(uSeasonGrass.w * (0.65 + 0.7 * spot), 0.0, 1.0);
  return mix(c, vec3(1.62, 1.14, 0.52) * dot(c, vec3(0.2126, 0.7152, 0.0722)), old) * uSeasonGrass.rgb;
}`;
