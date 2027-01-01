import { linePassive, linesFor, type Lines, type Wield } from "./lines";
import type { SpecId } from "./specs";
import type { CharacterModel } from "../constants";

/**
 * Karakteropbygning: seks attributter, som klassen giver fra start og lader
 * vokse, plus frie point man selv fordeler ved hvert niveau. Ud fra dem
 * beregnes liv, energi/mana, skade, undvigelse, parering og priser.
 * Bruges af serveren (regler) og klienten (karaktervinduet).
 */

export const ATTRIBUTE_IDS = ["str", "res", "agi", "int", "wis", "cha"] as const;
export type AttributeId = (typeof ATTRIBUTE_IDS)[number];
export type Attributes = Record<AttributeId, number>;

export const ATTRIBUTE_INFO: Readonly<Record<AttributeId, { name: string; short: string; description: string }>> = {
  str: { name: "Styrke", short: "STY", description: "Mere skade med våben (ikke for Skyggen, der bruger agilitet)." },
  res: { name: "Resiliens", short: "RES", description: "Flere livspoint." },
  agi: { name: "Agilitet", short: "AGI", description: "Større chance for at undvige og parere fjendens angreb, og mere skade med våben for Skyggen." },
  int: { name: "Intelligens", short: "INT", description: "Mere mana og stærkere magi for magikere." },
  wis: { name: "Visdom", short: "VIS", description: "Mere mana og stærkere magi for præster." },
  cha: { name: "Charme", short: "CHA", description: "Bedre priser hos handelsmænd." },
};

export const NO_ATTRIBUTES: Attributes = { str: 0, res: 0, agi: 0, int: 0, wis: 0, cha: 0 };

/** Våbenklasser bruger energi; troldfolk bruger mana. */
export type Resource = "energy" | "mana" | "rage";

export const RESOURCE_NAMES: Record<Resource, string> = { energy: "Energi", mana: "Mana", rage: "Raseri" };

export interface ClassDef {
  name: string;
  description: string;
  resource: Resource;
  /** Attributten der giver mana og magisk kraft (kun for mana-klasser). */
  spellStat?: "int" | "wis";
  /** Attributten der gør våbenevner stærkere (standard: styrke). */
  weaponStat?: "str" | "agi";
  /** Attributter på niveau 1. */
  base: Attributes;
  /** Automatisk vækst pr. niveau (brøker samles op over flere niveauer). */
  growth: Partial<Attributes>;
}

export const CLASSES: Readonly<Record<CharacterModel, ClassDef>> = {
  knight: {
    name: "Ridder",
    description: "Sværd og skjold. Hårdfør og stærk.",
    resource: "energy",
    base: { str: 10, res: 10, agi: 6, int: 3, wis: 4, cha: 7 },
    growth: { str: 1, res: 1 },
  },
  barbarian: {
    name: "Barbar",
    description: "Store økser og rå styrke. Raseri vokser af at slå og blive ramt.",
    resource: "rage",
    base: { str: 12, res: 9, agi: 7, int: 2, wis: 3, cha: 5 },
    growth: { str: 1, res: 1 },
  },
  mage: {
    name: "Magiker",
    description: "Ild og is på afstand. Skrøbelig, men farlig.",
    resource: "mana",
    spellStat: "int",
    base: { str: 3, res: 6, agi: 6, int: 13, wis: 6, cha: 6 },
    growth: { int: 1.5, res: 0.5 },
  },
  rogue: {
    name: "Skygge",
    description: "Dolke og kastekniv. Smidig og svær at ramme; smidighed giver også skade.",
    resource: "energy",
    weaponStat: "agi",
    base: { str: 9, res: 7, agi: 12, int: 4, wis: 3, cha: 8 },
    growth: { agi: 1, str: 0.5, cha: 0.5 },
  },
  priest: {
    name: "Præst",
    description: "Helligt lys der brænder fjender og heler en selv.",
    resource: "mana",
    spellStat: "wis",
    base: { str: 5, res: 8, agi: 4, int: 4, wis: 13, cha: 9 },
    growth: { wis: 1.5, res: 0.5 },
  },
};

/** Frie attributpoint pr. niveau over 1. */
export const POINTS_PER_LEVEL = 3;

/** Hvor mange frie point en figur har i alt på et niveau. */
export function attributePoints(level: number): number {
  return POINTS_PER_LEVEL * Math.max(0, level - 1);
}

/** Klassens egne attributter på et niveau (uden frie point og udstyr). */
export function classAttributes(model: CharacterModel, level: number): Attributes {
  const def = CLASSES[model];
  const result = { ...def.base };
  for (const a of ATTRIBUTE_IDS) result[a] += Math.floor((def.growth[a] ?? 0) * Math.max(0, level - 1));
  return result;
}

const sum = (a: Attributes) => ATTRIBUTE_IDS.reduce((n, id) => n + a[id], 0);

/** Brugte frie point. */
export const spentPoints = sum;

/**
 * Læser gemte frie point. Ugyldige værdier bliver 0, og har figuren brugt
 * flere point end den har (fx efter en ændring i reglerne), nulstilles alt,
 * så pointene kan fordeles igen.
 */
export function sanitizeAttributes(raw: unknown, level: number): Attributes {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const result = { ...NO_ATTRIBUTES };
  for (const a of ATTRIBUTE_IDS) {
    const v = r[a];
    result[a] = Number.isInteger(v) && (v as number) > 0 ? (v as number) : 0;
  }
  return sum(result) > attributePoints(level) ? { ...NO_ATTRIBUTES } : result;
}

export type SpendProblem = "invalid" | "points";

/**
 * Lægger nye point til de allerede brugte. Returnerer de nye værdier,
 * eller hvorfor det ikke kan lade sig gøre.
 */
export function spendPoints(current: Attributes, add: unknown, level: number): Attributes | SpendProblem {
  if (!add || typeof add !== "object") return "invalid";
  const result = { ...current };
  let added = 0;
  for (const [key, v] of Object.entries(add as Record<string, unknown>)) {
    if (!(ATTRIBUTE_IDS as readonly string[]).includes(key)) return "invalid";
    if (!Number.isInteger(v) || (v as number) < 0) return "invalid";
    result[key as AttributeId] += v as number;
    added += v as number;
  }
  if (added === 0) return "invalid";
  return sum(result) > attributePoints(level) ? "points" : result;
}

/** Bonusser fra udstyr, som indgår i beregningerne. */
export interface GearBonus extends Attributes {
  power: number;
  armor: number;
  health: number;
}

export interface CharacterStats {
  /** Samlede attributter (klasse + frie point + udstyr). */
  attributes: Attributes;
  maxHp: number;
  resource: Resource;
  /** Max energi eller mana. */
  maxResource: number;
  /** Skademultiplikator for våbenevner (1 = normal). */
  weaponPower: number;
  /** Skade- og helbredelsesmultiplikator for magi. */
  spellPower: number;
  /** Chance (0–1) for at undvige et angreb helt. */
  dodge: number;
  /** Chance (0–1) for at parere et angreb (kræver et våben i hånden). */
  parry: number;
  /** Chance (0–1) for at gribe et angreb helt med skjoldet (linjen Skjold). */
  block: number;
  /** Multiplikator på helbredelse, oven i `spellPower`. */
  healPower: number;
  armor: number;
  /** Rabat hos handelsmænd (0–0,3). */
  discount: number;
}

export const MAX_ENERGY = 100;
export const MAX_RAGE = 100;
export const MAX_DODGE = 0.25;
export const MAX_PARRY = 0.2;
export const MAX_CHARM_DISCOUNT = 0.3;

/** Rabat (og bonus ved salg) fra charme. */
export function charmDiscount(charm: number): number {
  return Math.min(MAX_CHARM_DISCOUNT, Math.max(0, charm) * 0.015);
}

/** Skademultiplikator fra en attribut: 10 er normal, hvert point ±3 %. */
const attributePower = (value: number) => Math.max(0.5, 0.7 + 0.03 * value);

/**
 * Alle afledte værdier for en figur med sine linjer (`saved`, eller dem fra den gamle specialisering).
 * `wield` er det, den har i hænderne (se wieldOf): uden våben kan den ikke parere.
 */
export function characterStats(
  model: CharacterModel,
  level: number,
  spent: Attributes,
  gear: GearBonus,
  wield: Wield,
  spec: SpecId | null = null,
  saved?: Lines,
): CharacterStats {
  const def = CLASSES[model];
  const base = classAttributes(model, level);
  const attributes = { ...NO_ATTRIBUTES };
  for (const a of ATTRIBUTE_IDS) attributes[a] = base[a] + spent[a] + gear[a];
  const spellStat = def.spellStat ? attributes[def.spellStat] : 0;
  // Linjernes faste bonusser.
  const passive = linePassive(linesFor(model, level, spec, saved).ranks, wield);
  const maxResource = def.resource === "mana" ? 40 + 9 * spellStat + 5 * (level - 1) : def.resource === "rage" ? MAX_RAGE : MAX_ENERGY;
  return {
    attributes,
    maxHp: Math.round((60 + 14 * (level - 1) + 4 * attributes.res + gear.health) * passive.health),
    resource: def.resource,
    maxResource: Math.round(maxResource * (def.resource === "rage" ? 1 : passive.resource)),
    weaponPower: passive.staff ? attributePower(spellStat) * passive.staff : attributePower(attributes[def.weaponStat ?? "str"]) * passive.weapon,
    spellPower: def.spellStat ? attributePower(spellStat) * passive.spell : 1,
    healPower: passive.heal,
    dodge: Math.min(MAX_DODGE, attributes.agi * 0.01),
    parry: wield.armed ? Math.min(MAX_PARRY, attributes.agi * 0.007) + passive.parry : 0,
    block: passive.block,
    armor: gear.armor + passive.armor,
    discount: charmDiscount(attributes.cha),
  };
}

/** Energi pr. sekund (i og uden for kamp). */
export const ENERGY_REGEN_IN_COMBAT = 9;
export const ENERGY_REGEN_OUT_OF_COMBAT = 25;
/** Mana pr. sekund som andel af max (i og uden for kamp). */
export const MANA_REGEN_IN_COMBAT = 0.013;
export const MANA_REGEN_OUT_OF_COMBAT = 0.05;
/**
 * Manapriser stiger med niveauet (andel pr. niveau over 1), ligesom manapuljen
 * gør; ellers bliver trylleformularer gratis, jo højere niveau man er.
 */
export const MANA_COST_PER_LEVEL = 0.08;
/** Magikerens skadeformularer er billigere pr. skade end præstens; derfor en tillægspris. */
export const MAGE_COST_FACTOR = 1.15;

/** Hvad en evne koster en figur af denne klasse og dette niveau. */
export function abilityCost(ability: { readonly cost: number }, model: CharacterModel, level: number): number {
  if (CLASSES[model].resource !== "mana") return ability.cost;
  return Math.round(ability.cost * (model === "mage" ? MAGE_COST_FACTOR : 1) * (1 + MANA_COST_PER_LEVEL * Math.max(0, level - 1)));
}
