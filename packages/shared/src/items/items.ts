import type { CharacterModel } from "../constants";

/** Genstande: våben, rustning, drikke og skrammel. */

export type EquipSlot = "head" | "chest" | "legs" | "mainHand" | "offHand";
export const EQUIP_SLOTS: readonly EquipSlot[] = ["head", "chest", "legs", "mainHand", "offHand"];

export type Rarity = "common" | "uncommon" | "rare" | "epic";

/** Bonusser fra udstyr. */
export interface ItemStats {
  /** Procent ekstra skade og helbredelse. */
  power: number;
  /** Mindsker skade man tager (se armorReduction). */
  armor: number;
  /** Ekstra max livspoint. */
  health: number;
}

/**
 * Hvordan en genstand ser ud på figuren:
 * `mesh` er en del, der allerede findes i figurens model (KayKit-figurerne
 * har deres egne våben og hatte med); `model` er en separat fil fra
 * models/monsters, som hænges på hånden.
 */
export type ItemVisual = { mesh: string } | { model: string };

export interface ItemDef {
  id: string;
  name: string;
  description?: string;
  rarity: Rarity;
  kind: "equipment" | "consumable" | "junk";
  slot?: EquipSlot;
  /** Fylder begge hænder. */
  twoHanded?: boolean;
  /** Kun disse klasser kan bruge den (udeladt = alle). */
  classes?: readonly CharacterModel[];
  /** Mindste niveau for at tage den på. */
  level: number;
  stats?: Partial<ItemStats>;
  visual?: ItemVisual;
  /** Hvor mange der kan ligge i én plads i tasken. */
  stack: number;
  /** Drikke: hvor mange livspoint de giver. */
  heal?: number;
  /** Ikon når genstanden ikke har en 3D-model (se klientens itemIcons). */
  icon?: "potion" | "potion_large" | "bone" | "crystal" | "chest" | "legs" | "head";
  /** Farve på ikonet (rustning uden 3D-model). */
  tint?: string;
  /** Pris hos en handelsmand (bruges fra M6). */
  value: number;
}

const KNIGHT = ["knight"] as const;
const BARBARIAN = ["barbarian"] as const;
const MAGE = ["mage"] as const;
const ROGUE = ["rogue"] as const;

const ITEM_LIST: ItemDef[] = [
  // --- Startudstyr ---
  { id: "worn_sword", name: "Slidt sværd", rarity: "common", kind: "equipment", slot: "mainHand", classes: KNIGHT, level: 1, stats: { power: 2 }, visual: { mesh: "1H_Sword" }, stack: 1, value: 2 },
  { id: "wooden_shield", name: "Rundt skjold", rarity: "common", kind: "equipment", slot: "offHand", classes: KNIGHT, level: 1, stats: { armor: 4 }, visual: { mesh: "Round_Shield" }, stack: 1, value: 2 },
  { id: "worn_greataxe", name: "Slidt tohåndsøkse", rarity: "common", kind: "equipment", slot: "mainHand", twoHanded: true, classes: BARBARIAN, level: 1, stats: { power: 4 }, visual: { mesh: "2H_Axe" }, stack: 1, value: 2 },
  { id: "apprentice_staff", name: "Lærlingestav", rarity: "common", kind: "equipment", slot: "mainHand", twoHanded: true, classes: MAGE, level: 1, stats: { power: 4 }, visual: { mesh: "2H_Staff" }, stack: 1, value: 2 },
  { id: "worn_knife", name: "Slidt dolk", rarity: "common", kind: "equipment", slot: "mainHand", classes: ROGUE, level: 1, stats: { power: 2 }, visual: { mesh: "Knife" }, stack: 1, value: 2 },
  { id: "worn_offhand_knife", name: "Slidt venstredolk", rarity: "common", kind: "equipment", slot: "offHand", classes: ROGUE, level: 1, stats: { power: 2 }, visual: { mesh: "Knife_Offhand" }, stack: 1, value: 2 },
  { id: "knight_helmet", name: "Ridderhjelm", rarity: "common", kind: "equipment", slot: "head", classes: KNIGHT, level: 1, stats: { armor: 3 }, visual: { mesh: "Knight_Helmet" }, stack: 1, value: 2 },
  { id: "barbarian_hat", name: "Hornhat", rarity: "common", kind: "equipment", slot: "head", classes: BARBARIAN, level: 1, stats: { armor: 1, health: 6 }, visual: { mesh: "Barbarian_Hat" }, stack: 1, value: 2 },
  { id: "mage_hat", name: "Spids hat", rarity: "common", kind: "equipment", slot: "head", classes: MAGE, level: 1, stats: { power: 2 }, visual: { mesh: "Mage_Hat" }, stack: 1, value: 2 },

  // --- Rustning til alle ---
  { id: "leather_cap", name: "Læderhue", rarity: "common", kind: "equipment", slot: "head", level: 1, stats: { armor: 2, health: 2 }, icon: "head", tint: "#7a4f2a", stack: 1, value: 3 },
  { id: "padded_vest", name: "Polstret vest", rarity: "common", kind: "equipment", slot: "chest", level: 1, stats: { armor: 3, health: 4 }, icon: "chest", stack: 1, value: 3 },
  { id: "cloth_trousers", name: "Lærredsbukser", rarity: "common", kind: "equipment", slot: "legs", level: 1, stats: { armor: 2, health: 2 }, icon: "legs", tint: "#9a8f78", stack: 1, value: 3 },
  { id: "chainmail", name: "Ringbrynje", rarity: "uncommon", kind: "equipment", slot: "chest", level: 3, stats: { armor: 8, health: 10 }, icon: "chest", tint: "#9aa4ad", stack: 1, value: 12 },
  { id: "leather_leggings", name: "Læderbenskinner", rarity: "uncommon", kind: "equipment", slot: "legs", level: 3, stats: { armor: 5, health: 6 }, icon: "legs", tint: "#7a4f2a", stack: 1, value: 10 },
  { id: "bone_crown", name: "Knoglekrone", description: "Kronen fra en glemt skeletkonge.", rarity: "rare", kind: "equipment", slot: "head", level: 5, stats: { armor: 5, power: 4, health: 10 }, icon: "head", tint: "#e6dcc0", stack: 1, value: 30 },
  { id: "bone_plate", name: "Knoglebrynje", rarity: "rare", kind: "equipment", slot: "chest", level: 5, stats: { armor: 14, health: 20 }, icon: "chest", tint: "#e6dcc0", stack: 1, value: 30 },
  { id: "bone_greaves", name: "Knoglebenskinner", rarity: "rare", kind: "equipment", slot: "legs", level: 5, stats: { armor: 9, health: 12 }, icon: "legs", tint: "#e6dcc0", stack: 1, value: 28 },

  // --- Ridder ---
  { id: "steel_sword", name: "Stålsværd", rarity: "uncommon", kind: "equipment", slot: "mainHand", classes: KNIGHT, level: 3, stats: { power: 7 }, visual: { mesh: "1H_Sword" }, stack: 1, value: 14 },
  { id: "badge_shield", name: "Våbenskjold", rarity: "uncommon", kind: "equipment", slot: "offHand", classes: KNIGHT, level: 3, stats: { armor: 8, health: 6 }, visual: { mesh: "Badge_Shield" }, stack: 1, value: 14 },
  { id: "spike_shield", name: "Pigskjold", rarity: "rare", kind: "equipment", slot: "offHand", classes: KNIGHT, level: 4, stats: { armor: 9, power: 4 }, visual: { mesh: "Spike_Shield" }, stack: 1, value: 26 },
  { id: "tower_shield", name: "Tårnskjold", rarity: "rare", kind: "equipment", slot: "offHand", classes: KNIGHT, level: 5, stats: { armor: 14, health: 12 }, visual: { mesh: "Rectangle_Shield" }, stack: 1, value: 32 },
  { id: "greatsword", name: "Tohåndssværd", rarity: "rare", kind: "equipment", slot: "mainHand", twoHanded: true, classes: KNIGHT, level: 5, stats: { power: 18 }, visual: { mesh: "2H_Sword" }, stack: 1, value: 34 },
  { id: "bone_blade", name: "Skeletklinge", description: "Rusten, men overraskende skarp.", rarity: "uncommon", kind: "equipment", slot: "mainHand", classes: ["knight", "rogue"], level: 2, stats: { power: 5 }, visual: { model: "skeleton_blade" }, stack: 1, value: 8 },
  { id: "bone_shield", name: "Skeletskjold", rarity: "uncommon", kind: "equipment", slot: "offHand", classes: ["knight", "barbarian"], level: 2, stats: { armor: 7 }, visual: { model: "skeleton_shield_small_a" }, stack: 1, value: 8 },
  { id: "bone_tower_shield", name: "Stort skeletskjold", rarity: "rare", kind: "equipment", slot: "offHand", classes: ["knight", "barbarian"], level: 5, stats: { armor: 12, health: 14 }, visual: { model: "skeleton_shield_large_b" }, stack: 1, value: 30 },

  // --- Barbar ---
  { id: "hand_axe", name: "Håndøkse", rarity: "uncommon", kind: "equipment", slot: "mainHand", classes: BARBARIAN, level: 2, stats: { power: 6 }, visual: { mesh: "1H_Axe" }, stack: 1, value: 8 },
  { id: "offhand_axe", name: "Venstrehåndsøkse", rarity: "uncommon", kind: "equipment", slot: "offHand", classes: BARBARIAN, level: 3, stats: { power: 5 }, visual: { mesh: "1H_Axe_Offhand" }, stack: 1, value: 12 },
  { id: "barbarian_shield", name: "Barbarskjold", rarity: "uncommon", kind: "equipment", slot: "offHand", classes: BARBARIAN, level: 3, stats: { armor: 8, health: 8 }, visual: { mesh: "Barbarian_Round_Shield" }, stack: 1, value: 12 },
  { id: "bone_axe", name: "Skeletøkse", rarity: "uncommon", kind: "equipment", slot: "mainHand", classes: BARBARIAN, level: 3, stats: { power: 8 }, visual: { model: "skeleton_axe" }, stack: 1, value: 14 },
  { id: "war_axe", name: "Krigsøkse", rarity: "rare", kind: "equipment", slot: "mainHand", twoHanded: true, classes: BARBARIAN, level: 5, stats: { power: 18, health: 10 }, visual: { mesh: "2H_Axe" }, stack: 1, value: 34 },

  // --- Magiker ---
  { id: "wand", name: "Tryllestav", rarity: "uncommon", kind: "equipment", slot: "mainHand", classes: MAGE, level: 2, stats: { power: 6 }, visual: { mesh: "1H_Wand" }, stack: 1, value: 8 },
  { id: "spellbook", name: "Besværgelsesbog", rarity: "uncommon", kind: "equipment", slot: "offHand", classes: MAGE, level: 3, stats: { power: 4, health: 6 }, visual: { mesh: "Spellbook" }, stack: 1, value: 12 },
  { id: "grimoire", name: "Åben grimoire", rarity: "rare", kind: "equipment", slot: "offHand", classes: MAGE, level: 5, stats: { power: 8, health: 8 }, visual: { mesh: "Spellbook_open" }, stack: 1, value: 30 },
  { id: "bone_staff", name: "Dødningestav", description: "Stadig kold af skeletmagikerens trolddom.", rarity: "rare", kind: "equipment", slot: "mainHand", twoHanded: true, classes: MAGE, level: 5, stats: { power: 18 }, visual: { model: "skeleton_staff" }, stack: 1, value: 34 },

  // --- Skygge ---
  { id: "sharp_knife", name: "Skarp dolk", rarity: "uncommon", kind: "equipment", slot: "mainHand", classes: ROGUE, level: 2, stats: { power: 5 }, visual: { mesh: "Knife" }, stack: 1, value: 8 },
  { id: "sharp_offhand_knife", name: "Skarp venstredolk", rarity: "uncommon", kind: "equipment", slot: "offHand", classes: ROGUE, level: 3, stats: { power: 5 }, visual: { mesh: "Knife_Offhand" }, stack: 1, value: 12 },
  { id: "shadow_knife", name: "Skyggedolk", rarity: "rare", kind: "equipment", slot: "mainHand", classes: ROGUE, level: 5, stats: { power: 10, health: 8 }, visual: { mesh: "Knife" }, stack: 1, value: 30 },

  // --- Drikke og skrammel ---
  { id: "minor_potion", name: "Lille helbredende drik", rarity: "common", kind: "consumable", level: 1, heal: 45, icon: "potion", stack: 10, value: 2 },
  { id: "potion", name: "Helbredende drik", rarity: "uncommon", kind: "consumable", level: 1, heal: 100, icon: "potion_large", stack: 10, value: 6 },
  { id: "bone", name: "Skeletknogle", description: "Kan måske sælges.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: 20, value: 1 },
  { id: "dark_crystal", name: "Mørk krystal", description: "Den summer svagt. Kan måske sælges.", rarity: "common", kind: "junk", level: 1, icon: "crystal", stack: 20, value: 4 },
];

export type ItemId = string;

export const ITEMS: Readonly<Record<ItemId, ItemDef>> = Object.fromEntries(ITEM_LIST.map((i) => [i.id, i]));

export function isItemId(value: unknown): value is ItemId {
  return typeof value === "string" && Object.hasOwn(ITEMS, value);
}

export function getItem(id: ItemId): ItemDef {
  const def = ITEMS[id];
  if (!def) throw new Error(`Ukendt genstand: ${id}`);
  return def;
}

/** Hvorfor en figur ikke kan tage en genstand på, eller null hvis den kan. */
export function equipProblem(def: ItemDef, model: CharacterModel, level: number): "slot" | "class" | "level" | null {
  if (def.kind !== "equipment" || !def.slot) return "slot";
  if (def.classes && !def.classes.includes(model)) return "class";
  if (level < def.level) return "level";
  return null;
}

export const NO_STATS: ItemStats = { power: 0, armor: 0, health: 0 };

/** Summen af bonusserne fra en række genstande. */
export function sumStats(ids: Iterable<ItemId | undefined>): ItemStats {
  const total = { ...NO_STATS };
  for (const id of ids) {
    const stats = id ? ITEMS[id]?.stats : undefined;
    if (!stats) continue;
    total.power += stats.power ?? 0;
    total.armor += stats.armor ?? 0;
    total.health += stats.health ?? 0;
  }
  return total;
}

/** Andel af skaden rustningen tager (0–0,75). */
export function armorReduction(armor: number): number {
  return Math.min(0.75, Math.max(0, armor) / (Math.max(0, armor) + 50));
}

/** Sekunder mellem to drikke. */
export const POTION_COOLDOWN = 20;

export const RARITY_NAMES: Record<Rarity, string> = {
  common: "Almindelig",
  uncommon: "Usædvanlig",
  rare: "Sjælden",
  epic: "Episk",
};

export const SLOT_NAMES: Record<EquipSlot, string> = {
  head: "Hoved",
  chest: "Bryst",
  legs: "Ben",
  mainHand: "Højre hånd",
  offHand: "Venstre hånd",
};
