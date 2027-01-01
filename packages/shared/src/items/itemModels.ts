/**
 * Genstandsmodeller i sæt (bygget af client/scripts/blender/item_arsenal.py). En model hedder `<sæt>_<type>`, fx
 * `rime_bow`. Typen siger, hvilken af de gamle modeller den afløser: våbendata følger den, og de grafikstile, der ikke
 * har de nye modeller, viser den i stedet.
 */
export const MODEL_FAMILIES = ["orc", "rime", "giant", "blood"] as const;
export type ModelFamily = (typeof MODEL_FAMILIES)[number];

const BASE = {
  sword: "1h_sword",
  greatsword: "2h_sword",
  spear: "2h_spear",
  axe: "1h_axe",
  axe_offhand: "1h_axe_offhand",
  greataxe: "2h_axe",
  knife: "knife",
  knife_offhand: "knife_offhand",
  crossbow: "1h_crossbow",
  bow: "2h_bow",
  wand: "1h_wand",
  scepter: "1h_wand",
  staff: "2h_staff",
  spellbook: "spellbook",
  shield: "badge_shield",
  helm: "knight_helmet",
  hood: "skeleton_rogue_hood",
  hat: "mage_hat",
} as const;
export type ModelType = keyof typeof BASE;
export const MODEL_TYPES = Object.keys(BASE) as ModelType[];

const BASE_OF: ReadonlyMap<string, string> = new Map(MODEL_FAMILIES.flatMap((f) => MODEL_TYPES.map((t) => [`${f}_${t}`, BASE[t]] as const)));

/** Den almindelige model, en model fra et sæt svarer til (andre modeller svarer til sig selv). */
export const baseModel = (model: string): string => BASE_OF.get(model) ?? model;
/** Om modellen hører til et af sættene. */
export const isSetModel = (model: string): boolean => BASE_OF.has(model);
