/**
 * Opskriften på et menneske: udseendet (shared/src/appearance.ts, som serveren
 * gemmer for en figur) plus udstyr. Hele opskriften gemmes som JSON
 * (kopiér/indsæt i Menneskelaboratoriet).
 */
import { BEARDS, HAIRS, SHAPES, defaultAppearance, defaultShape, randomAppearance, type Appearance, type Sex, type Shape } from "@onlinerpg/shared/appearance";
export * from "@onlinerpg/shared/appearance";

/** Synlige pladser; navnene er spillets (EQUIP_SLOTS i shared/src/items/items.ts). */
export const SLOTS = ["head", "shoulders", "chest", "arms", "hands", "waist", "legs", "feet", "back", "mainHand", "offHand"] as const;
export type Slot = (typeof SLOTS)[number];
export interface Worn {
  /** Nøgle i GEAR[slot] (gear.ts) eller WEAPONS (weapons.ts). */
  style: string;
  color?: string;
  trim?: string;
}

export interface Recipe extends Appearance {
  seed: number;
  /** Lændeklædets farve. */
  cloth: string;
  gear: Partial<Record<Slot, Worn>>;
}
const CLOTH = "#a58a62";

export const fullShape = (r: Pick<Recipe, "sex" | "shape">): Shape => ({ ...defaultShape(r.sex), ...r.shape });
export const recipeOf = (a: Appearance, gear: Recipe["gear"] = {}): Recipe => ({ ...a, seed: 1, cloth: CLOTH, gear });
export const defaultRecipe = (sex: Sex): Recipe => recipeOf(defaultAppearance(sex));

/** En tilfældig, men troværdig person. Udstyret bevares. */
export const randomRecipe = (sex: Sex, seed: number, gear: Recipe["gear"] = {}): Recipe => ({ ...recipeOf(randomAppearance(sex, seed), gear), seed, cloth: [CLOTH, "#8a6f4d", "#77694f", "#9b8f7a", "#6e4b34"][seed % 5]! });

/** Læser en opskrift fra JSON og retter det, der ikke giver mening. */
export function parseRecipe(text: string): Recipe {
  const raw = JSON.parse(text) as Partial<Recipe>;
  if (raw.v !== 1 || (raw.sex !== "male" && raw.sex !== "female")) throw new Error("Det ligner ikke en opskrift på et menneske.");
  const base = defaultRecipe(raw.sex);
  const color = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
  const num = (v: unknown, d: number, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d);
  const shape: Shape = {};
  for (const d of SHAPES) if (raw.shape && d.id in raw.shape) shape[d.id] = num(raw.shape[d.id], d.def[raw.sex === "male" ? 0 : 1], d.min, d.max);
  const gear: Recipe["gear"] = {};
  for (const slot of SLOTS) {
    const g = raw.gear?.[slot];
    if (g && typeof g.style === "string") gear[slot] = { style: g.style, ...(g.color && { color: color(g.color, "#888888") }), ...(g.trim && { trim: color(g.trim, "#888888") }) };
  }
  return {
    ...base, seed: num(raw.seed, 1, 1, 1e9), shape, gear,
    skin: color(raw.skin, base.skin), hairColor: color(raw.hairColor, base.hairColor), eyes: color(raw.eyes, base.eyes), cloth: color(raw.cloth, base.cloth),
    hair: raw.hair && Object.hasOwn(HAIRS, raw.hair) ? raw.hair : base.hair, beard: raw.beard && Object.hasOwn(BEARDS, raw.beard) ? raw.beard : base.beard,
    hairLength: num(raw.hairLength, 0, -1, 1), lips: num(raw.lips, base.lips, 0, 1), freckles: num(raw.freckles, 0, 0, 1), age: num(raw.age, 0, 0, 1),
  };
}
