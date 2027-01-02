import type { CharacterModel } from "../constants";
import { ATTRIBUTE_IDS, type AttributeId } from "../combat/attributes";
import { ARSENAL_ITEMS } from "./arsenal";
import { ARMOR_TYPES, SOUGHT_ARMOR, armorClasses, armorVersions, armorFamily, type ArmorType } from "./armorTypes";

/** Genstande: våben, rustning, drikke og skrammel. */

/**
 * Spillerens udstyrspladser i den rækkefølge, skemaerne viser dem. Ringe og
 * øreringe har to pladser hver (finger1/finger2, ear1/ear2).
 */
/** Højst så mange af samme slags i én plads i tasken (alt, der kan stables). */
export const MAX_STACK = 20;

export const EQUIP_SLOTS = [
  "head",
  "face",
  "neck",
  "ear1",
  "ear2",
  "shoulders",
  "back",
  "chest",
  "arms",
  "hands",
  "waist",
  "legs",
  "feet",
  "finger1",
  "finger2",
  "mainHand",
  "offHand",
] as const;
export type EquipSlot = (typeof EQUIP_SLOTS)[number];

/**
 * De pladser, der kan ses på en figur (og sendes med i spillets tilstand):
 * monstres og NPC'ers udstyr bruger kun dem.
 */
export const GEAR_SLOTS = ["head", "chest", "legs", "mainHand", "offHand"] as const satisfies readonly EquipSlot[];
export type GearSlot = (typeof GEAR_SLOTS)[number];

/** Den slags plads en genstand passer i: en ring passer i begge fingerpladser. */
export type ItemSlot = Exclude<EquipSlot, "ear1" | "ear2" | "finger1" | "finger2"> | "ear" | "finger";
export const ITEM_SLOTS: readonly ItemSlot[] = [
  ...EQUIP_SLOTS.filter((s): s is Exclude<EquipSlot, "ear1" | "ear2" | "finger1" | "finger2"> => !/\d$/.test(s)),
  "ear",
  "finger",
];

/** De udstyrspladser, en genstand med denne slags plads kan sidde i. */
export function slotsFor(slot: ItemSlot): readonly EquipSlot[] {
  if (slot === "ear") return ["ear1", "ear2"];
  if (slot === "finger") return ["finger1", "finger2"];
  return [slot];
}

/** Om en genstand kan sidde i en bestemt udstyrsplads. */
export function fitsSlot(def: Pick<ItemDef, "slot"> | undefined, slot: EquipSlot): boolean {
  return !!def?.slot && slotsFor(def.slot).includes(slot);
}

export type Rarity = "common" | "uncommon" | "rare" | "epic";

/** Bonusser fra udstyr: kraft, rustning, liv og attributter (styrke, resiliens ...). */
export interface ItemStats extends Record<AttributeId, number> {
  /** Procent ekstra skade og helbredelse. */
  power: number;
  /** Mindsker skade man tager (se armorReduction). */
  armor: number;
  /** Ekstra max livspoint. */
  health: number;
}

/**
 * Hvordan en genstand ser ud på den, der bærer den (spiller eller monster):
 * `model` er en fil i models/items, der hænges på en knogle (højre/venstre
 * hånd eller hovedet); `tint` farver kroppen (bryst og arme, eller ben). `trim` er farven
 * på kanter og beslag, og `style` formen på en menneskefigur (human/gear.ts i klienten).
 */
export type ItemVisual = { model: string } | { tint: string; trim?: string; style?: string };

export interface ItemDef {
  id: string;
  name: string;
  description?: string;
  rarity: Rarity;
  kind: "equipment" | "consumable" | "junk" | "key" | "bag";
  slot?: ItemSlot;
  /** Fylder begge hænder. */
  twoHanded?: boolean;
  /** Kun disse klasser kan bruge den (udeladt = alle). */
  classes?: readonly CharacterModel[];
  /** Rustningens type (armorTypes.ts). Den bestemmer `classes`. */
  armorType?: ArmorType;
  /** Rustning, der kun er tænkt til disse klasser: andre kan bære den, men får den ikke som bytte. */
  suits?: readonly CharacterModel[];
  /** Mindste niveau for at tage den på. */
  level: number;
  stats?: Partial<ItemStats>;
  visual?: ItemVisual;
  /** Hvor mange der kan ligge i én plads i tasken: 1 eller MAX_STACK. */
  stack: number;
  /** Rygsække: hvor mange ekstra pladser den giver i tasken, når den er monteret. */
  bagSlots?: number;
  /** Drikke: hvor mange livspoint de giver. */
  heal?: number;
  /** Drikke: andel af mana eller energi, den giver tilbage (0-1). */
  restore?: number;
  /** Mad og bryg, der virker et stykke tid (crafting/tonics.ts). `luck` er heldet med materialer fra fjender. */
  tonic?: { slot: "food" | "brew"; minutes: number; stats?: Partial<ItemStats>; luck?: number };
  /**
   * Fakler: sekunder den brænder, når den tages frisk i hånden. Den brænder kun,
   * mens den sidder i venstre hånd; tages den af, gemmes resten på genstanden i tasken.
   */
  burn?: number;
  /** Fremmanet af magi: forsvinder, når den tages af, og når man logger ud (aldrig i tasken). */
  conjured?: boolean;
  /** Brændstof til en fakkel i hånden: så mange sekunder ekstra (se MAX_TORCH_BURN). */
  torchFuel?: number;
  /** Brænde: tænder et lejrbål eller holder det i live (campfire.ts). */
  firewood?: boolean;
  /** Laves kun af spillere (crafting/): spilmesteren uddeler den ikke, og prisen er lav, så man ikke kan smede guld. */
  crafted?: boolean;
  /** Ikon når genstanden ikke har en 3D-model (se klientens itemIcons). */
  icon?: "potion" | "potion_large" | "bone" | "crystal" | "key" | "bag" | "rag" | "wood" | "dish";
  /** Pris hos en handelsmand (bruges fra M6). */
  value: number;
}

const KNIGHT = ["knight"] as const;
const BARBARIAN = ["barbarian"] as const;
/** Trylleudstyr (stave, tryllestave, bøger) bruges af både magikere og præster. */
const MAGE = ["mage", "priest"] as const;
const ROGUE = ["rogue"] as const;
const PRIEST = ["priest"] as const;
const SHIELD_USERS = ["knight", "barbarian"] as const;
const CASTERS = ["mage", "priest"] as const;
const LEATHER_USERS = ["rogue", "barbarian"] as const;

type Def = Omit<ItemDef, "kind" | "stack" | "level" | "value"> & Partial<Pick<ItemDef, "level" | "value">>;

/** Udstyr (kan ikke stables). */
const gear = (d: Def): ItemDef => ({ kind: "equipment", stack: 1, level: 1, value: 2, ...(d.armorType && armorClasses(d.armorType)), ...d });
const model = (name: string): ItemVisual => ({ model: name });
const tint = (color: string): ItemVisual => ({ tint: color });

/** Udstyr fra fagene: spilmesteren uddeler det ikke, og prisen er lav. */
const made = (d: Omit<Def, "rarity" | "crafted">): ItemDef => gear({ rarity: "uncommon", crafted: true, ...d });
const brew = (id: string, name: string, description: string, does: Partial<ItemDef>): ItemDef => ({ id: `brew_${id}`, name, description, crafted: true, rarity: "uncommon", kind: "consumable", level: 1, icon: "potion_large", stack: MAX_STACK, value: 3, ...does });
const dish = (id: string, name: string, description: string, minutes: number, stats: Partial<ItemStats>): ItemDef => ({
  id: `dish_${id}`, name, description, crafted: true, rarity: "uncommon", kind: "consumable", level: 1, icon: "dish", stack: MAX_STACK, value: 2, tonic: { slot: "food", minutes, stats },
});

const ITEM_LIST: ItemDef[] = [
  // --- Ridder ---
  gear({ id: "worn_sword", name: "Slidt sværd", rarity: "common", slot: "mainHand", classes: KNIGHT, stats: { power: 2 }, visual: model("1h_sword") }),
  gear({ id: "steel_sword", name: "Stålsværd", rarity: "uncommon", slot: "mainHand", classes: KNIGHT, level: 3, stats: { power: 7 }, visual: model("1h_sword"), value: 14 }),
  gear({ id: "greatsword", name: "Tohåndssværd", rarity: "rare", slot: "mainHand", twoHanded: true, classes: KNIGHT, level: 5, stats: { power: 18 }, visual: model("2h_sword"), value: 34 }),
  gear({ id: "wooden_shield", name: "Rundt skjold", rarity: "common", slot: "offHand", classes: KNIGHT, stats: { armor: 4 }, visual: model("round_shield") }),
  gear({ id: "badge_shield", name: "Våbenskjold", rarity: "uncommon", slot: "offHand", classes: KNIGHT, level: 3, stats: { armor: 8, health: 6 }, visual: model("badge_shield"), value: 14 }),
  gear({ id: "spike_shield", name: "Pigskjold", rarity: "rare", slot: "offHand", classes: KNIGHT, level: 4, stats: { armor: 9, power: 4 }, visual: model("spike_shield"), value: 26 }),
  gear({ id: "tower_shield", name: "Tårnskjold", rarity: "rare", slot: "offHand", classes: KNIGHT, level: 5, stats: { armor: 14, health: 12, res: 3 }, visual: model("rectangle_shield"), value: 32 }),

  // --- Barbar ---
  gear({ id: "worn_greataxe", name: "Slidt tohåndsøkse", rarity: "common", slot: "mainHand", twoHanded: true, classes: BARBARIAN, stats: { power: 4 }, visual: model("2h_axe") }),
  gear({ id: "hand_axe", name: "Håndøkse", rarity: "uncommon", slot: "mainHand", classes: BARBARIAN, level: 2, stats: { power: 6 }, visual: model("1h_axe"), value: 8 }),
  gear({ id: "offhand_axe", name: "Venstrehåndsøkse", rarity: "uncommon", slot: "offHand", classes: BARBARIAN, level: 3, stats: { power: 5 }, visual: model("1h_axe_offhand"), value: 12 }),
  gear({ id: "barbarian_shield", name: "Barbarskjold", rarity: "uncommon", slot: "offHand", classes: BARBARIAN, level: 3, stats: { armor: 8, health: 8 }, visual: model("barbarian_round_shield"), value: 12 }),
  gear({ id: "war_axe", name: "Krigsøkse", rarity: "rare", slot: "mainHand", twoHanded: true, classes: BARBARIAN, level: 5, stats: { power: 18, health: 10, str: 3 }, visual: model("2h_axe"), value: 34 }),

  // --- Magiker ---
  gear({ id: "apprentice_staff", name: "Lærlingestav", rarity: "common", slot: "mainHand", twoHanded: true, classes: MAGE, stats: { power: 4 }, visual: model("2h_staff") }),
  gear({ id: "wand", name: "Tryllestav", rarity: "uncommon", slot: "mainHand", classes: MAGE, level: 2, stats: { power: 6 }, visual: model("1h_wand"), value: 8 }),
  gear({ id: "spellbook", name: "Besværgelsesbog", rarity: "uncommon", slot: "offHand", classes: MAGE, level: 3, stats: { power: 4, health: 6 }, visual: model("spellbook"), value: 12 }),
  gear({ id: "grimoire", name: "Åben grimoire", rarity: "rare", slot: "offHand", classes: MAGE, level: 5, stats: { power: 8, health: 8, int: 3, wis: 3 }, visual: model("spellbook_open"), value: 30 }),
  gear({ id: "bone_staff", name: "Dødningestav", description: "Stadig kold af skeletmagikerens trolddom.", rarity: "rare", slot: "mainHand", twoHanded: true, classes: MAGE, level: 5, stats: { power: 18, int: 2, wis: 2 }, visual: model("skeleton_staff"), value: 34 }),

  // --- Skygge ---
  gear({ id: "worn_knife", name: "Slidt dolk", rarity: "common", slot: "mainHand", classes: ROGUE, stats: { power: 2 }, visual: model("knife") }),
  gear({ id: "worn_offhand_knife", name: "Slidt venstredolk", rarity: "common", slot: "offHand", classes: ROGUE, stats: { power: 2 }, visual: model("knife_offhand") }),
  gear({ id: "sharp_knife", name: "Skarp dolk", rarity: "uncommon", slot: "mainHand", classes: ROGUE, level: 2, stats: { power: 5 }, visual: model("knife"), value: 8 }),
  gear({ id: "sharp_offhand_knife", name: "Skarp venstredolk", rarity: "uncommon", slot: "offHand", classes: ROGUE, level: 3, stats: { power: 5 }, visual: model("knife_offhand"), value: 12 }),
  gear({ id: "shadow_knife", name: "Skyggedolk", rarity: "rare", slot: "mainHand", classes: ROGUE, level: 5, stats: { power: 10, health: 8, agi: 3 }, visual: model("knife"), value: 30 }),
  gear({ id: "rusty_crossbow", name: "Rusten armbrøst", description: "Skeletskytternes våben.", rarity: "common", slot: "mainHand", classes: ROGUE, stats: { power: 3 }, visual: model("skeleton_crossbow"), value: 3 }),
  gear({ id: "light_crossbow", name: "Let armbrøst", rarity: "uncommon", slot: "mainHand", classes: ROGUE, level: 3, stats: { power: 7 }, visual: model("1h_crossbow"), value: 14 }),

  // --- Skeletternes våben og skjolde ---
  gear({ id: "bone_blade", name: "Skeletklinge", description: "Rusten, men overraskende skarp.", rarity: "uncommon", slot: "mainHand", classes: ["knight", "rogue"], level: 2, stats: { power: 5 }, visual: model("skeleton_blade"), value: 8 }),
  gear({ id: "bone_axe", name: "Skeletøkse", rarity: "uncommon", slot: "mainHand", classes: BARBARIAN, level: 3, stats: { power: 8 }, visual: model("skeleton_axe"), value: 14 }),
  gear({ id: "small_bone_shield", name: "Lille skeletskjold", rarity: "common", slot: "offHand", classes: SHIELD_USERS, stats: { armor: 4 }, visual: model("skeleton_shield_small_b"), value: 3 }),
  gear({ id: "bone_shield", name: "Skeletskjold", rarity: "uncommon", slot: "offHand", classes: SHIELD_USERS, level: 2, stats: { armor: 7 }, visual: model("skeleton_shield_small_a"), value: 8 }),
  gear({ id: "warrior_shield", name: "Skeletkrigerens skjold", rarity: "uncommon", slot: "offHand", classes: SHIELD_USERS, level: 3, stats: { armor: 9, health: 4 }, visual: model("skeleton_shield_large_a"), value: 14 }),
  gear({ id: "bone_tower_shield", name: "Stort skeletskjold", rarity: "rare", slot: "offHand", classes: SHIELD_USERS, level: 5, stats: { armor: 12, health: 14 }, visual: model("skeleton_shield_large_b"), value: 30 }),

  // --- Præst ---
  gear({ id: "novice_robe", name: "Novicekåbe", description: "Hvid uld med en gylden bort.", rarity: "common", slot: "chest", armorType: "cloth", suits: PRIEST, stats: { armor: 2, health: 4, wis: 1 }, visual: tint("#e9e2cf") }),
  gear({ id: "holy_rod", name: "Helligstav", description: "En kort stav af lyst træ, indviet i kirken.", rarity: "uncommon", slot: "mainHand", classes: PRIEST, level: 2, stats: { power: 6, wis: 1 }, visual: model("1h_wand"), value: 8 }),
  gear({ id: "blessed_robe", name: "Velsignet kåbe", rarity: "uncommon", slot: "chest", armorType: "cloth", suits: PRIEST, level: 3, stats: { armor: 5, health: 10, wis: 3, cha: 1 }, visual: tint("#f3eccf"), value: 14 }),

  // --- Starttøj: uden værdier og farve, så det kun ses på de konfigurerede figurer (6.137) ---
  gear({ id: "simple_shirt", name: "Linnedskjorte", description: "Groft linned. Den holder ingen klinger ude.", rarity: "common", slot: "chest", armorType: "cloth", value: 1 }),
  gear({ id: "simple_trousers", name: "Simple bukser", rarity: "common", slot: "legs", armorType: "cloth", value: 1 }),
  gear({ id: "simple_shoes", name: "Slidte sko", rarity: "common", slot: "feet", armorType: "cloth", value: 1 }),

  // --- Hovedbeklædning (alle klasser) ---
  gear({ id: "knight_helmet", name: "Ridderhjelm", rarity: "common", slot: "head", armorType: "plate", stats: { armor: 3 }, visual: model("knight_helmet") }),
  gear({ id: "barbarian_hat", name: "Hornhat", rarity: "common", slot: "head", armorType: "leather", stats: { armor: 1, health: 6 }, visual: model("barbarian_hat") }),
  gear({ id: "mage_hat", name: "Spids hat", rarity: "common", slot: "head", armorType: "cloth", stats: { power: 2, int: 1 }, visual: model("mage_hat") }),
  gear({ id: "leather_cap", name: "Hætte", rarity: "common", slot: "head", armorType: "leather", stats: { armor: 2, health: 2, agi: 1 }, visual: model("skeleton_rogue_hood"), value: 3 }),
  gear({ id: "skeleton_helmet", name: "Skelethjelm", rarity: "uncommon", slot: "head", armorType: "bone", level: 3, stats: { armor: 5, health: 6 }, visual: model("skeleton_warrior_helmet"), value: 12 }),
  gear({ id: "skeleton_mage_hat", name: "Dødningehat", rarity: "uncommon", slot: "head", armorType: "cloth", level: 3, stats: { power: 5, health: 4, int: 2, wis: 2 }, visual: model("skeleton_mage_hat"), value: 12 }),
  gear({ id: "bone_crown", name: "Skeletkongens hjelm", description: "Båret af en glemt skeletkonge.", rarity: "rare", slot: "head", armorType: "bone", level: 5, stats: { armor: 7, power: 4, health: 12, str: 2, res: 2, cha: 2 }, visual: model("skeleton_warrior_helmet"), value: 30 }),

  // --- Rustning (alle klasser); farver kroppen ---
  gear({ id: "padded_vest", name: "Polstret vest", rarity: "common", slot: "chest", armorType: "cloth", stats: { armor: 3, health: 4 }, visual: tint("#b08a58"), value: 3 }),
  gear({ id: "chainmail", name: "Ringbrynje", rarity: "uncommon", slot: "chest", armorType: "mail", level: 3, stats: { armor: 8, health: 10 }, visual: tint("#a9b6c4"), value: 12 }),
  gear({ id: "bone_plate", name: "Knoglebrynje", rarity: "rare", slot: "chest", armorType: "bone", level: 5, stats: { armor: 14, health: 20, res: 3 }, visual: tint("#eee4c8"), value: 30 }),
  gear({ id: "cloth_trousers", name: "Lærredsbukser", rarity: "common", slot: "legs", armorType: "cloth", stats: { armor: 2, health: 2 }, visual: tint("#a89a7c"), value: 3 }),
  gear({ id: "leather_leggings", name: "Læderbenskinner", rarity: "uncommon", slot: "legs", armorType: "leather", level: 3, stats: { armor: 5, health: 6 }, visual: tint("#7a4f2a"), value: 10 }),
  gear({ id: "bone_greaves", name: "Knoglebenskinner", rarity: "rare", slot: "legs", armorType: "bone", level: 5, stats: { armor: 9, health: 12 }, visual: tint("#eee4c8"), value: 28 }),

  // --- Askeheden (niveau 8+) ---
  gear({ id: "knights_longsword", name: "Ridderens langsværd", rarity: "uncommon", slot: "mainHand", classes: KNIGHT, level: 8, stats: { power: 11, health: 6 }, visual: model("1h_sword"), value: 40 }),
  gear({ id: "reaver_axe", name: "Plyndrerøkse", rarity: "uncommon", slot: "mainHand", classes: BARBARIAN, level: 8, stats: { power: 11, str: 1 }, visual: model("1h_axe"), value: 40 }),
  gear({ id: "ash_wand", name: "Askestav", rarity: "uncommon", slot: "mainHand", classes: MAGE, level: 8, stats: { power: 11, int: 1, wis: 1 }, visual: model("1h_wand"), value: 40 }),
  gear({ id: "dusk_dagger", name: "Skumringsdolk", rarity: "uncommon", slot: "mainHand", classes: ROGUE, level: 8, stats: { power: 10, agi: 1 }, visual: model("knife"), value: 40 }),
  gear({ id: "dusk_offhand_dagger", name: "Skumringsvenstredolk", rarity: "uncommon", slot: "offHand", classes: ROGUE, level: 8, stats: { power: 9, agi: 1 }, visual: model("knife_offhand"), value: 36 }),
  gear({ id: "ash_crossbow", name: "Askearmbrøst", rarity: "uncommon", slot: "mainHand", classes: ROGUE, level: 8, stats: { power: 12, agi: 1 }, visual: model("1h_crossbow"), value: 42 }),
  gear({ id: "ember_shield", name: "Gløderskjold", rarity: "uncommon", slot: "offHand", classes: SHIELD_USERS, level: 8, stats: { armor: 13, health: 12 }, visual: model("badge_shield"), value: 40 }),
  gear({ id: "ash_tome", name: "Askebog", rarity: "uncommon", slot: "offHand", classes: MAGE, level: 8, stats: { power: 7, health: 10, int: 1 }, visual: model("spellbook"), value: 38 }),
  gear({ id: "wight_helm", name: "Vættehjelm", rarity: "uncommon", slot: "head", armorType: "mail", level: 8, stats: { armor: 8, health: 10 }, visual: model("skeleton_warrior_helmet"), value: 36 }),
  gear({ id: "wight_mail", name: "Vættebrynje", rarity: "uncommon", slot: "chest", armorType: "mail", level: 8, stats: { armor: 13, health: 16 }, visual: tint("#7f8a96"), value: 40 }),
  gear({ id: "wight_greaves", name: "Vætteskinner", rarity: "uncommon", slot: "legs", armorType: "mail", level: 8, stats: { armor: 9, health: 10 }, visual: tint("#5f5a52"), value: 34 }),

  gear({ id: "templar_greatsword", name: "Tempelriddersværd", rarity: "rare", slot: "mainHand", twoHanded: true, classes: KNIGHT, level: 9, stats: { power: 28, health: 14, str: 4 }, visual: model("2h_sword"), value: 90 }),
  gear({ id: "dread_cleaver", name: "Rædselsklinge", rarity: "rare", slot: "mainHand", twoHanded: true, classes: BARBARIAN, level: 9, stats: { power: 28, health: 16, str: 4 }, visual: model("2h_axe"), value: 90 }),
  gear({ id: "lich_staff", name: "Likherrens stav", rarity: "rare", slot: "mainHand", twoHanded: true, classes: MAGE, level: 9, stats: { power: 28, int: 4, wis: 3 }, visual: model("skeleton_staff"), value: 92 }),
  gear({ id: "gloom_blade", name: "Dysterklinge", rarity: "rare", slot: "mainHand", classes: ROGUE, level: 9, stats: { power: 16, health: 10, agi: 5 }, visual: model("knife"), value: 85 }),
  gear({ id: "gloom_offhand_blade", name: "Dystervenstreklinge", rarity: "rare", slot: "offHand", classes: ROGUE, level: 9, stats: { power: 14, agi: 4 }, visual: model("knife_offhand"), value: 80 }),
  gear({ id: "dread_crossbow", name: "Rædselsarmbrøst", rarity: "rare", slot: "mainHand", classes: ROGUE, level: 10, stats: { power: 22, health: 8, agi: 4 }, visual: model("1h_crossbow"), value: 90 }),
  gear({ id: "grave_bulwark", name: "Gravbolværk", rarity: "rare", slot: "offHand", classes: SHIELD_USERS, level: 9, stats: { armor: 20, health: 20, res: 4 }, visual: model("rectangle_shield"), value: 88 }),
  gear({ id: "necro_grimoire", name: "Nekromantens grimoire", rarity: "rare", slot: "offHand", classes: MAGE, level: 9, stats: { power: 12, health: 12, int: 4, wis: 4 }, visual: model("spellbook_open"), value: 88 }),
  gear({ id: "ash_crown", name: "Askekrone", rarity: "rare", slot: "head", armorType: "plate", level: 10, stats: { armor: 11, power: 5, health: 18 }, visual: model("skeleton_warrior_helmet"), value: 85 }),
  gear({ id: "ash_plate", name: "Askeplade", rarity: "rare", slot: "chest", armorType: "plate", level: 10, stats: { armor: 22, health: 30, res: 4 }, visual: tint("#3f3a36"), value: 90 }),
  gear({ id: "ash_greaves", name: "Askeskinner", rarity: "rare", slot: "legs", armorType: "plate", level: 10, stats: { armor: 15, health: 20 }, visual: tint("#4a443e"), value: 80 }),

  gear({ id: "soulreaver", name: "Sjælehøster", description: "Den hvisker, når den trækkes.", rarity: "epic", slot: "mainHand", twoHanded: true, classes: KNIGHT, level: 11, stats: { power: 38, health: 24, str: 6 }, visual: model("2h_sword"), value: 200 }),
  gear({ id: "morgraths_axe", name: "Morgraths økse", rarity: "epic", slot: "mainHand", twoHanded: true, classes: BARBARIAN, level: 12, stats: { power: 38, health: 30, str: 6 }, visual: model("2h_axe"), value: 220 }),
  gear({ id: "lich_lords_staff", name: "Likfyrstens stav", rarity: "epic", slot: "mainHand", twoHanded: true, classes: MAGE, level: 12, stats: { power: 38, int: 6, wis: 5 }, visual: model("skeleton_staff"), value: 220 }),
  gear({ id: "shadowfang", name: "Skyggetand", rarity: "epic", slot: "mainHand", classes: ROGUE, level: 11, stats: { power: 22, health: 14, agi: 7 }, visual: model("knife"), value: 200 }),
  gear({ id: "warlords_crown", name: "Askefyrstens krone", rarity: "epic", slot: "head", armorType: "plate", level: 12, stats: { armor: 15, power: 8, health: 30, str: 4, res: 4 }, visual: model("skeleton_warrior_helmet"), value: 200 }),
  gear({ id: "warlords_plate", name: "Askefyrstens plade", rarity: "epic", slot: "chest", armorType: "plate", level: 12, stats: { armor: 30, health: 44, res: 6 }, visual: tint("#2e2a28"), value: 230 }),

  // --- Tohåndsvåben: buer (Skygge), lanser og spyd (Ridder), dobbeltøkser (Barbar) ---
  gear({ id: "hunting_bow", name: "Jagtbue", description: "Skyder kun på afstand.", rarity: "uncommon", slot: "mainHand", twoHanded: true, classes: ROGUE, level: 4, stats: { power: 10, agi: 1 }, visual: model("2h_bow"), value: 22 }),
  gear({ id: "spear", name: "Spyd", description: "Længere rækkevidde end et sværd.", rarity: "uncommon", slot: "mainHand", twoHanded: true, classes: KNIGHT, level: 3, stats: { power: 9 }, visual: model("2h_spear"), value: 18 }),
  gear({ id: "double_axe", name: "Dobbeltøkse", description: "En økse med æg i begge sider.", rarity: "rare", slot: "mainHand", twoHanded: true, classes: BARBARIAN, level: 6, stats: { power: 22, health: 10, str: 3 }, visual: model("2h_double_axe"), value: 48 }),
  gear({ id: "ash_longbow", name: "Askelangbue", rarity: "uncommon", slot: "mainHand", twoHanded: true, classes: ROGUE, level: 8, stats: { power: 14, agi: 1 }, visual: model("2h_bow"), value: 44 }),
  gear({ id: "reaver_double_axe", name: "Plyndrerens dobbeltøkse", rarity: "rare", slot: "mainHand", twoHanded: true, classes: BARBARIAN, level: 9, stats: { power: 30, health: 14, str: 4 }, visual: model("2h_double_axe"), value: 92 }),
  gear({ id: "templar_lance", name: "Tempelriddernes lanse", rarity: "rare", slot: "mainHand", twoHanded: true, classes: KNIGHT, level: 9, stats: { power: 30, health: 12, str: 4 }, visual: model("2h_lance"), value: 94 }),
  gear({ id: "gloom_bow", name: "Dysterbue", rarity: "rare", slot: "mainHand", twoHanded: true, classes: ROGUE, level: 10, stats: { power: 24, health: 8, agi: 4 }, visual: model("2h_bow"), value: 92 }),

  // --- Vampyrfyrstens slot (niveau 14-16): Blodlinjens udstyr; bæres af vampyrerne ---
  gear({ id: "bloodline_blade", name: "Blodlinjens klinge", rarity: "rare", slot: "mainHand", classes: KNIGHT, level: 14, stats: { power: 27, health: 12, str: 5 }, visual: model("1h_sword"), value: 130 }),
  gear({ id: "bloodline_cleaver", name: "Blodlinjens kløver", rarity: "rare", slot: "mainHand", twoHanded: true, classes: BARBARIAN, level: 14, stats: { power: 35, health: 16, str: 6 }, visual: model("2h_axe"), value: 140 }),
  gear({ id: "bloodline_crossbow", name: "Blodlinjens armbrøst", rarity: "rare", slot: "mainHand", classes: ROGUE, level: 14, stats: { power: 26, health: 10, agi: 5 }, visual: model("1h_crossbow"), value: 130 }),
  gear({ id: "bloodline_scepter", name: "Blodlinjens scepter", rarity: "rare", slot: "mainHand", twoHanded: true, classes: MAGE, level: 14, stats: { power: 34, int: 5, wis: 4 }, visual: model("2h_staff"), value: 140 }),
  gear({ id: "bloodline_helm", name: "Blodlinjens hjelm", rarity: "rare", slot: "head", armorType: "plate", level: 14, stats: { armor: 18, power: 4, health: 28, res: 3 }, visual: model("skeleton_warrior_helmet"), value: 120 }),
  gear({ id: "bloodline_plate", name: "Blodlinjens plade", rarity: "rare", slot: "chest", armorType: "plate", level: 15, stats: { armor: 28, health: 42, res: 5 }, visual: tint("#5a1e24"), value: 150 }),
  gear({ id: "bloodline_greaves", name: "Blodlinjens skinner", rarity: "rare", slot: "legs", armorType: "plate", level: 14, stats: { armor: 19, health: 28, res: 2 }, visual: tint("#6a2a30"), value: 115 }),

  // Orkstål (6.142): Halvdan smeder det af Jernkæbeklanens eget stål.
  gear({ id: "orcsteel_sword", name: "Orkstålssværd", rarity: "uncommon", slot: "mainHand", classes: KNIGHT, level: 12, stats: { power: 22, health: 8, str: 4 }, visual: model("1h_sword"), value: 85 }),
  gear({ id: "orcsteel_axe", name: "Orkstålsøkse", rarity: "uncommon", slot: "mainHand", twoHanded: true, classes: BARBARIAN, level: 12, stats: { power: 31, health: 14, str: 4 }, visual: model("2h_axe"), value: 90 }),
  gear({ id: "orcsteel_staff", name: "Stav med orkstålskrone", rarity: "uncommon", slot: "mainHand", twoHanded: true, classes: MAGE, level: 12, stats: { power: 31, int: 4, wis: 3 }, visual: model("2h_staff"), value: 90 }),
  gear({ id: "orcsteel_knife", name: "Orkstålskniv", rarity: "uncommon", slot: "mainHand", classes: ROGUE, level: 12, stats: { power: 19, health: 8, agi: 5 }, visual: model("knife"), value: 85 }),
  gear({ id: "orcsteel_scepter", name: "Scepter af orkstål", rarity: "uncommon", slot: "mainHand", classes: PRIEST, level: 12, stats: { power: 22, health: 6, wis: 4 }, visual: model("1h_wand"), value: 85 }),
  // Grashks udstyr og de meget sjældne monstres særlige ting (6.142).
  gear({ id: "ironjaw_helm", name: "Jernkæbens hjelm", description: "Der er plads til en kæbe mere, end du har.", rarity: "rare", slot: "head", armorType: "mail", level: 14, stats: { armor: 17, power: 5, health: 26, str: 2 }, visual: model("orc_helm"), value: 120 }),
  gear({ id: "ironjaw_shoulders", name: "Jernkæbens skuldre", rarity: "rare", slot: "shoulders", armorType: "mail", level: 14, stats: { armor: 8, health: 12, str: 2 }, visual: tint("#4a4038"), value: 95 }),
  gear({ id: "ironjaw_belt", name: "Jernkæbens bælte", rarity: "rare", slot: "waist", armorType: "mail", level: 14, stats: { armor: 6, health: 14, res: 2 }, visual: tint("#5a3a28"), value: 95 }),
  gear({ id: "goldtooth_charm", name: "Guldtand i snor", description: "Møllersvendene ville give en månedsløn for den. Den er stadig skarp.", rarity: "rare", slot: "neck", level: 2, stats: { health: 6, cha: 2 }, visual: tint("#d9b04a"), value: 30 }),
  gear({ id: "rikkes_ring", name: "Røde Rikkes ring", description: "Den har siddet på flere hænder, end nogen har lyst til at tælle.", rarity: "rare", slot: "finger", level: 5, stats: { power: 2, agi: 2 }, visual: tint("#a03028"), value: 45 }),
  gear({ id: "bell_ringer_gloves", name: "Klokkerens handsker", description: "Tager du dem på, kan du mærke rebet.", rarity: "rare", slot: "hands", armorType: "cloth", level: 6, stats: { armor: 3, health: 8, wis: 1 }, visual: tint("#6a6250"), value: 45 }),
  gear({ id: "blue_light_earring", name: "Det Blå Lys", description: "Lyset i glasset peger altid mod nærmeste vand.", rarity: "rare", slot: "ear", level: 8, stats: { int: 2, wis: 2 }, visual: tint("#5a8ad0"), value: 55 }),
  gear({ id: "nameless_cloak", name: "Den Navnløses kappe", description: "Våbenmærket er skåret ud med stor omhu.", rarity: "rare", slot: "back", level: 9, stats: { armor: 4, health: 10, res: 2 }, visual: tint("#3a3a44"), value: 65 }),
  gear({ id: "skjalms_torque", name: "Kong Skjalms halsring", description: "Snoet guld fra en tid uden navn. Den er tungere om natten.", rarity: "epic", slot: "neck", level: 13, stats: { power: 3, health: 14, str: 3, wis: 3 }, visual: tint("#d9b04a"), value: 160 }),
  gear({ id: "moonpelt_cloak", name: "Månepelsens skind", description: "Hårene lyser svagt ved fuldmåne.", rarity: "epic", slot: "back", level: 12, stats: { armor: 7, health: 18, agi: 3 }, visual: tint("#c8ccd4"), value: 160 }),
  gear({ id: "drummers_bracers", name: "Den Blinde Trommers armbind", description: "Hold dem mod øret. De slår endnu.", rarity: "epic", slot: "arms", armorType: "cloth", level: 15, stats: { armor: 6, power: 4, health: 10, int: 3 }, visual: tint("#6a3a2a"), value: 180 }),
  // Krypten under klosteret (6.195): kongens gaver og belønningen for den, der fik Navnebogen.
  gear({ id: "aldemar_cloak", name: "Aldemars kappe", description: "Navnet er syet ind i kraven med guldtråd. Det var der hele tiden.", rarity: "epic", slot: "back", level: 15, stats: { armor: 8, health: 21, str: 2, int: 2 }, visual: tint("#5a2f3a"), value: 185 }),
  gear({ id: "aldemar_belt", name: "Hirdens bælte", description: "Tolv mænd svor ved det. De holdt ord længere, end nogen havde bedt dem om.", rarity: "epic", slot: "waist", armorType: "leather", level: 15, stats: { armor: 7, health: 18, str: 2, res: 3 }, visual: tint("#6a5a3a"), value: 185 }),
  gear({ id: "aldemar_ring", name: "Aldemars ring", description: "AL, DE, MAR. Bogstaverne mødes, når ringen sidder rigtigt.", rarity: "epic", slot: "finger", level: 15, stats: { power: 4, health: 8, agi: 2, int: 2 }, visual: tint("#d9b04a"), value: 185 }),
  gear({ id: "brothers_beads", name: "Brødrenes bedekrans", description: "Perlerne er slidt flade af navne. De døde kender lyden af den.", rarity: "epic", slot: "neck", level: 15, stats: { power: 2, health: 18, res: 4, wis: 3 }, visual: tint("#8a6a44"), value: 190 }),
  gear({ id: "living_ink_ring", name: "Ring af levende blæk", description: "Blækket løber rundt om fingeren og prøver at stave noget.", rarity: "epic", slot: "finger", level: 15, stats: { power: 5, int: 3, wis: 3 }, visual: tint("#1c2440"), value: 190 }),
  // Jernborgen (6.155): Halvdans arbejde i Druggas stål, og det, Grashk selv bar.
  gear({ id: "forgemaster_sword", name: "Essemesterens sværd", rarity: "rare", slot: "mainHand", classes: KNIGHT, level: 18, stats: { power: 32, health: 12, str: 5 }, visual: model("orc_sword"), value: 185 }),
  gear({ id: "forgemaster_axe", name: "Essemesterens økse", rarity: "rare", slot: "mainHand", twoHanded: true, classes: BARBARIAN, level: 18, stats: { power: 41, health: 18, str: 6 }, visual: model("orc_greataxe"), value: 195 }),
  gear({ id: "forgemaster_staff", name: "Essemesterens glødestav", rarity: "rare", slot: "mainHand", twoHanded: true, classes: MAGE, level: 18, stats: { power: 41, int: 6, wis: 4 }, visual: model("orc_staff"), value: 195 }),
  gear({ id: "forgemaster_knife", name: "Essemesterens syl", rarity: "rare", slot: "mainHand", classes: ROGUE, level: 18, stats: { power: 32, health: 10, agi: 6 }, visual: model("orc_knife"), value: 185 }),
  gear({ id: "forgemaster_scepter", name: "Essemesterens scepter", rarity: "rare", slot: "mainHand", classes: PRIEST, level: 18, stats: { power: 32, health: 11, wis: 6 }, visual: model("orc_scepter"), value: 185 }),
  gear({ id: "jawbreaker_sword", name: "Kæbeknuseren", description: "Den ene side af klingen er tænder.", rarity: "epic", slot: "mainHand", classes: KNIGHT, level: 20, stats: { power: 41, health: 16, str: 6 }, visual: model("orc_sword"), value: 270 }),
  gear({ id: "jawbreaker_axe", name: "Grashks kløver", description: "Den er slebet så mange gange, at navnet på dens første ejer er væk.", rarity: "epic", slot: "mainHand", twoHanded: true, classes: BARBARIAN, level: 20, stats: { power: 52, health: 20, str: 7 }, visual: model("orc_greataxe"), value: 280 }),
  gear({ id: "war_drum_staff", name: "Krigstrommens stav", description: "Slår du den i jorden, svarer noget.", rarity: "epic", slot: "mainHand", twoHanded: true, classes: MAGE, level: 20, stats: { power: 52, int: 7, wis: 5 }, visual: model("orc_staff"), value: 280 }),
  gear({ id: "jaw_pin", name: "Kæbenaglen", description: "Den holdt Grashks kæbe på plads.", rarity: "epic", slot: "mainHand", classes: ROGUE, level: 20, stats: { power: 41, health: 13, agi: 7 }, visual: model("orc_knife"), value: 270 }),
  gear({ id: "oathbone_scepter", name: "Edsbenet", description: "Her svor klanen troskab. Nu er eden brudt.", rarity: "epic", slot: "mainHand", classes: PRIEST, level: 20, stats: { power: 41, health: 15, wis: 7 }, visual: model("orc_scepter"), value: 270 }),
  gear({ id: "warlord_plate", name: "Høvdingens brystplade", rarity: "epic", slot: "chest", armorType: "plate", level: 20, stats: { armor: 34, power: 6, health: 56, str: 3, res: 4 }, visual: tint("#3e3832"), value: 270 }),
  gear({ id: "warlord_cloak", name: "Høvdingens skindkappe", description: "Syet af faner fra de karavaner, der ikke kom frem.", rarity: "epic", slot: "back", level: 20, stats: { armor: 10, health: 26, str: 2, agi: 2, int: 2 }, visual: tint("#5a2a22"), value: 230 }),
  gear({ id: "jaw_collar", name: "Kæbekraven", description: "Tolv tænder på en kæde. Den trettende mangler.", rarity: "epic", slot: "neck", level: 20, stats: { power: 5, health: 20, str: 3, wis: 3 }, visual: tint("#cfc4a6"), value: 230 }),
  gear({ id: "skygga_earring", name: "Skyggas navneben", description: "Navnet på benet er skrabet væk. Måske var det hendes eget.", rarity: "epic", slot: "ear", level: 19, stats: { power: 3, int: 4, wis: 4 }, visual: tint("#b8ac90"), value: 200 }),
  // De meget sjældne i Dalens vilde natur (6.145).
  gear({ id: "white_doe_cord", name: "Den Hvide Rås snor", description: "Hvide hår flettet så tæt, at de føles som silke.", rarity: "rare", slot: "neck", level: 4, stats: { health: 8, agi: 2 }, visual: tint("#e8e2d4"), value: 40 }),
  gear({ id: "greyleg_cloak", name: "Gråbens skind", description: "Hundene i byen går en stor bue uden om dig.", rarity: "rare", slot: "back", level: 8, stats: { armor: 4, health: 9, agi: 2 }, visual: tint("#6e6a64"), value: 60 }),
  gear({ id: "fimbul_cloak", name: "Fimbuls vinterpels", description: "Der ligger rim i pelsen, også om sommeren.", rarity: "epic", slot: "back", level: 10, stats: { armor: 6, health: 15, str: 2, agi: 2 }, visual: tint("#dfe4ea"), value: 130 }),
  gear({ id: "lindworm_belt", name: "Lindormebælte", description: "Kobberfarvede skæl, der ligger tættere, når du trækker vejret ind.", rarity: "epic", slot: "waist", armorType: "leather", level: 13, stats: { armor: 6, health: 16, agi: 3, res: 2 }, visual: tint("#a0582c"), value: 165 }),
  gear({ id: "nisse_mittens", name: "Nissefars vanter", description: "Strikket af grå uld. De er for små, indtil du tager dem på.", rarity: "rare", slot: "hands", armorType: "cloth", level: 6, stats: { armor: 3, health: 8, wis: 2 }, visual: tint("#8a2a24"), value: 45 }),
  // --- Frostplateauet (niveau 18-25, 6.87): Rimvævet fra ånderne, Bjørneskind fra bjørnene, Kæmpestål fra genfærdet,
  // og alfernes eget udstyr, som kun sælges til dem, alferne holder af ---
  gear({ id: "rimeweave_hood", name: "Rimvævet hætte", rarity: "uncommon", slot: "head", armorType: "cloth", suits: CASTERS, level: 18, stats: { armor: 8, power: 8, health: 22, int: 3, wis: 3 }, visual: model("mage_hat"), value: 90 }),
  gear({ id: "rimeweave_robe", name: "Rimvævet kåbe", rarity: "rare", slot: "chest", armorType: "cloth", suits: CASTERS, level: 20, stats: { armor: 14, power: 10, health: 40, int: 5, wis: 5 }, visual: tint("#3a5a8c"), value: 170 }),
  gear({ id: "rimeweave_leggings", name: "Rimvævede bukser", rarity: "uncommon", slot: "legs", armorType: "cloth", suits: CASTERS, level: 19, stats: { armor: 10, power: 6, health: 28, int: 3, wis: 2 }, visual: tint("#4a6a9a"), value: 100 }),
  gear({ id: "bearhide_cap", name: "Bjørneskindshue", rarity: "uncommon", slot: "head", armorType: "leather", suits: LEATHER_USERS, level: 19, stats: { armor: 12, power: 6, health: 30, agi: 3, str: 3 }, visual: model("skeleton_rogue_hood"), value: 100 }),
  gear({ id: "bearhide_jerkin", name: "Bjørneskindsvest", rarity: "rare", slot: "chest", armorType: "leather", suits: LEATHER_USERS, level: 21, stats: { armor: 21, power: 8, health: 50, agi: 4, str: 4 }, visual: tint("#e8e4dc"), value: 185 }),
  gear({ id: "bearhide_leggings", name: "Bjørneskindsbukser", rarity: "uncommon", slot: "legs", armorType: "leather", suits: LEATHER_USERS, level: 20, stats: { armor: 15, power: 5, health: 34, agi: 3, str: 2 }, visual: tint("#d8d0c4"), value: 110 }),
  gear({ id: "giantsteel_helm", name: "Kæmpestålshjelm", rarity: "rare", slot: "head", armorType: "plate", level: 23, stats: { armor: 26, health: 46, str: 5, res: 5 }, visual: model("giant_helm"), value: 210 }),
  gear({ id: "giantsteel_plate", name: "Kæmpestålsplade", rarity: "epic", slot: "chest", armorType: "plate", level: 24, stats: { armor: 42, health: 70, str: 6, res: 7 }, visual: tint("#9fb4c8"), value: 320 }),
  gear({ id: "giantsteel_greaves", name: "Kæmpestålsskinner", rarity: "rare", slot: "legs", armorType: "plate", level: 23, stats: { armor: 28, health: 46, str: 4, res: 4 }, visual: tint("#8fa4b8"), value: 200 }),
  gear({ id: "giant_blade", name: "Kæmpeklingen", description: "Smedet til en hånd tre gange så stor som din.", rarity: "epic", slot: "mainHand", classes: KNIGHT, level: 24, stats: { power: 48, health: 20, str: 7 }, visual: model("giant_sword"), value: 330 }),
  gear({ id: "giant_axe", name: "Kæmpeøksen", rarity: "epic", slot: "mainHand", twoHanded: true, classes: BARBARIAN, level: 24, stats: { power: 60, health: 24, str: 8 }, visual: model("giant_greataxe"), value: 340 }),
  gear({ id: "rime_crossbow", name: "Rimarmbrøst", rarity: "rare", slot: "mainHand", classes: ROGUE, level: 22, stats: { power: 38, health: 12, agi: 7 }, visual: model("rime_crossbow"), value: 230 }),
  gear({ id: "ice_dagger", name: "Isdolk", rarity: "rare", slot: "offHand", classes: ROGUE, level: 21, stats: { power: 14, agi: 4 }, visual: model("rime_knife_offhand"), value: 150 }),
  gear({ id: "aurora_staff", name: "Nordlysstav", rarity: "rare", slot: "mainHand", twoHanded: true, classes: MAGE, level: 22, stats: { power: 48, int: 7, wis: 5 }, visual: model("rime_staff"), value: 240 }),
  gear({ id: "aurora_scepter", name: "Nordlysscepter", rarity: "rare", slot: "mainHand", classes: PRIEST, level: 22, stats: { power: 38, health: 14, wis: 7 }, visual: model("rime_scepter"), value: 230 }),
  gear({ id: "rime_tome", name: "Rimbog", rarity: "uncommon", slot: "offHand", classes: MAGE, level: 20, stats: { power: 12, health: 16, int: 3 }, visual: model("rime_spellbook"), value: 120 }),
  gear({ id: "ice_shield", name: "Isskjold", rarity: "rare", slot: "offHand", classes: SHIELD_USERS, level: 22, stats: { armor: 22, health: 30, res: 4 }, visual: model("rime_shield"), value: 220 }),
  gear({ id: "alfsilver_circlet", name: "Alfesølvsdiadem", description: "Alfernes sølv, koldt som måneskin.", rarity: "rare", slot: "head", armorType: "cloth", level: 22, stats: { armor: 14, power: 10, health: 36, int: 4, wis: 4, cha: 3 }, visual: model("rime_hat"), value: 260 }),
  gear({ id: "northlight_jerkin", name: "Nordlysvesten", description: "Eirlin syede nordlyset ind i foret, tråd for tråd.", rarity: "epic", slot: "chest", armorType: "leather", suits: LEATHER_USERS, level: 24, stats: { armor: 25, power: 8, health: 62, str: 5, agi: 6 }, visual: tint("#3a6470"), value: 380 }),
  gear({ id: "aurora_mantle", name: "Nordlyskåben", description: "Foret skifter farve som nordlyset, når man bevæger sig.", rarity: "epic", slot: "chest", armorType: "cloth", suits: CASTERS, level: 24, stats: { armor: 18, power: 16, health: 56, int: 6, wis: 6 }, visual: tint("#2c5f6a"), value: 380 }),

  // --- Fangekælderen (niveau 21-25, 6.98): Fangevogterens jern, kælderens folk og Stamfaderens arv. ---
  gear({ id: "warden_helm", name: "Fangevogterens hjelm", rarity: "rare", slot: "head", armorType: "plate", level: 22, stats: { armor: 18, power: 8, health: 40, str: 4, res: 3 }, visual: model("skeleton_warrior_helmet"), value: 220 }),
  gear({ id: "warden_plate", name: "Fangevogterens brynje", description: "Nittet jern over læder, mørkt af andres blod.", rarity: "rare", slot: "chest", armorType: "plate", level: 23, stats: { armor: 36, health: 60, str: 5, res: 5 }, visual: tint("#3a3330"), value: 260 }),
  gear({ id: "warden_greaves", name: "Fangevogterens benskinner", rarity: "rare", slot: "legs", armorType: "plate", level: 22, stats: { armor: 24, health: 40, str: 3, res: 3 }, visual: tint("#3a3330"), value: 200 }),
  gear({ id: "warden_gauntlets", name: "Fangevogterens jernhandsker", description: "Tunge nok til at bøje en tremme.", rarity: "rare", slot: "hands", armorType: "plate", level: 22, stats: { armor: 8, power: 4, health: 12, str: 3 }, visual: tint("#3a3330"), value: 140 }),
  gear({ id: "tormentor_apron", name: "Pinefogedens forklæde", description: "Tykt læder. Pletterne går aldrig af.", rarity: "rare", slot: "chest", armorType: "leather", suits: LEATHER_USERS, level: 22, stats: { armor: 21, power: 8, health: 48, agi: 4, str: 4 }, visual: tint("#4a2a20"), value: 190 }),
  gear({ id: "tapper_smock", name: "Blodtapperens kittel", rarity: "rare", slot: "chest", armorType: "cloth", suits: CASTERS, level: 22, stats: { armor: 14, power: 14, health: 44, int: 5, wis: 5 }, visual: tint("#6a1c22"), value: 200 }),
  gear({ id: "plague_mask", name: "Pestdoktorens maske", description: "Næbbet er fyldt med tørrede urter. Lugten af død kommer ikke igennem.", rarity: "rare", slot: "face", level: 23, stats: { armor: 7, health: 16, res: 3, wis: 2 }, visual: tint("#2a2622"), value: 150 }),
  gear({ id: "surgeon_scalpel", name: "Kirurgens skalpel", rarity: "rare", slot: "mainHand", classes: ROGUE, level: 23, stats: { power: 40, health: 12, agi: 7 }, visual: model("knife"), value: 240 }),
  gear({ id: "rat_crown", name: "Rottekongens halekrans", description: "Halerne er filtret sammen for evigt. Nogle af dem rører sig stadig.", rarity: "rare", slot: "neck", level: 22, stats: { health: 22, agi: 3, str: 2 }, visual: tint("#5a4a3a"), value: 160 }),
  gear({ id: "fly_earring", name: "Galningens flueørering", description: "En flue i rav. Den summer, når ingen lytter.", rarity: "uncommon", slot: "ear", level: 22, stats: { int: 3, wis: 2 }, visual: tint("#8a6a2a"), value: 90 }),
  gear({ id: "jesters_ring", name: "Narrens ring", description: "Fundet bag en mur i vinkælderen, på en hånd, der havde banket længe.", rarity: "rare", slot: "finger", level: 22, stats: { power: 6, cha: 4 }, visual: tint("#b89a3a"), value: 170 }),
  gear({ id: "thieves_mask", name: "Lavets skyggemaske", rarity: "rare", slot: "face", level: 22, stats: { armor: 6, power: 4, agi: 4, cha: 3 }, visual: tint("#1e2a22"), value: 170 }),
  gear({ id: "dragon_amulet", name: "Drageskælsamulet", rarity: "rare", slot: "neck", level: 23, stats: { health: 26, power: 6, res: 3 }, visual: tint("#a04a2a"), value: 200 }),
  gear({ id: "dragon_shield", name: "Drageskjoldet", description: "En drageridders skjold, smedet om af Drageordenen. Rusten er brændt væk.", rarity: "epic", slot: "offHand", classes: SHIELD_USERS, level: 23, stats: { armor: 30, health: 40, str: 3, res: 5 }, visual: model("badge_shield"), value: 300 }),
  gear({ id: "ossuary_skull", name: "Benhusets kranie", description: "Øjenhulerne lyser svagt, når du læser højt.", rarity: "rare", slot: "offHand", classes: CASTERS, level: 24, stats: { power: 16, health: 20, int: 4, wis: 3 }, visual: model("spellbook"), value: 220 }),
  gear({ id: "blessed_shroud", name: "Velsignet ligklæde", rarity: "rare", slot: "back", level: 24, stats: { armor: 10, health: 30, wis: 4, res: 3 }, visual: tint("#d8d0b8"), value: 230 }),
  gear({ id: "progenitor_shroud", name: "Stamfaderens ligklæde", description: "Gulnet og flosset, men det varmer ikke. Det køler.", rarity: "epic", slot: "back", level: 25, stats: { armor: 14, power: 8, health: 44, res: 4 }, visual: tint("#8a7e68"), value: 360 }),
  gear({ id: "progenitor_signet", name: "Stamfaderens signetring", description: "Slægtens første våben: en flagermus over et åbent sår.", rarity: "epic", slot: "finger", level: 25, stats: { power: 10, health: 20, str: 3, int: 3 }, visual: tint("#7a1a1e"), value: 380 }),
  gear({ id: "vrad_blade", name: "Vrads første klinge", rarity: "epic", slot: "mainHand", classes: KNIGHT, level: 25, stats: { power: 52, health: 24, str: 8 }, visual: model("blood_sword"), value: 380 }),
  gear({ id: "blood_chalice", name: "Det gamle blods kalk", description: "Bunden bliver aldrig helt tør.", rarity: "epic", slot: "offHand", classes: CASTERS, level: 25, stats: { power: 22, health: 30, int: 5, wis: 5 }, visual: model("spellbook"), value: 360 }),
  gear({ id: "blood_pact_ring", name: "Blodpagtens ring", description: "Fyrstens gave til den, der bragte ham hans forfaders hjerte.", rarity: "epic", slot: "finger", level: 25, stats: { power: 12, health: 24, cha: 4 }, visual: tint("#5a0a14"), value: 400 }),
  gear({ id: "light_seal", name: "Lysets segl", description: "Brændt med Stamfaderens hjerte. Det mørke kan ikke røre det.", rarity: "epic", slot: "neck", level: 25, stats: { health: 40, wis: 6, res: 4 }, visual: tint("#e8d27a"), value: 400 }),

  // --- Lys: fakler bæres i venstre hånd og brænder ned (se TORCH_BURN og torch i inventory.ts) ---
  { id: "torch", name: "Fakkel", description: "Bæres i venstre hånd og lyser op i mørket. Brænder i 10 minutter.", rarity: "common", kind: "equipment", slot: "offHand", level: 1, visual: model("torch"), burn: 600, stack: MAX_STACK, value: 1 },
  { id: "conjured_torch", name: "Fremmanet fakkel", description: "Holdes brændende af magi i 10 minutter. Forsvinder, når du slipper den eller logger ud.", rarity: "uncommon", kind: "equipment", slot: "offHand", classes: ["mage"], level: 1, visual: model("torch"), burn: 600, conjured: true, stack: 1, value: 0 },
  { id: "pitch_rag", name: "Begklud", description: "En klud dyppet i beg. Vikl den om faklen i din hånd, så brænder den 5 minutter længere.", rarity: "common", kind: "consumable", level: 1, torchFuel: 300, icon: "rag", stack: MAX_STACK, value: 1 },
  { id: "firewood", name: "Brænde", description: "Tørt, kløvet bøgetræ. Tre stykker bliver til et lejrbål, og ét stykke mere holder det i gang 5 minutter længere.", rarity: "common", kind: "consumable", level: 1, firewood: true, icon: "wood", stack: MAX_STACK, value: 1 },
  // --- De nye pladser (6.90): tre trin for alle klasser. Trin 1 sælges i Lindevang, trin 2 og 3 falder fra
  // monstre efter deres niveau (se accessoryLoot i loot.ts). Ingen model endnu: farven bruges til ikonet. ---
  gear({ id: "cloth_mask", name: "Ansigtsklæde", rarity: "common", slot: "face", level: 2, stats: { armor: 1, cha: 1 }, visual: tint("#8a7a60"), value: 5 }),
  gear({ id: "tooth_cord", name: "Snor med ulvetand", rarity: "common", slot: "neck", level: 2, stats: { health: 4 }, visual: tint("#9a6a3a"), value: 5 }),
  gear({ id: "copper_earring", name: "Kobberørering", rarity: "common", slot: "ear", level: 2, stats: { cha: 1 }, visual: tint("#b8733a"), value: 4 }),
  gear({ id: "copper_ring", name: "Kobberring", rarity: "common", slot: "finger", level: 2, stats: { power: 1 }, visual: tint("#b8733a"), value: 5 }),
  gear({ id: "padded_shoulders", name: "Polstrede skulderstykker", rarity: "common", slot: "shoulders", armorType: "cloth", level: 2, stats: { armor: 2 }, visual: tint("#b08a58"), value: 5 }),
  gear({ id: "wool_cloak", name: "Uldkappe", rarity: "common", slot: "back", level: 2, stats: { armor: 1, health: 3 }, visual: tint("#6a5a44"), value: 5 }),
  gear({ id: "leather_bracers", name: "Læderarmskinner", rarity: "common", slot: "arms", armorType: "leather", level: 2, stats: { armor: 1, str: 1 }, visual: tint("#7a4f2a"), value: 5 }),
  gear({ id: "work_gloves", name: "Arbejdshandsker", rarity: "common", slot: "hands", armorType: "cloth", level: 2, stats: { armor: 1, agi: 1 }, visual: tint("#9a7a50"), value: 5 }),
  gear({ id: "leather_belt", name: "Læderbælte", rarity: "common", slot: "waist", armorType: "leather", level: 2, stats: { armor: 1, health: 3 }, visual: tint("#6a4424"), value: 5 }),
  gear({ id: "walking_boots", name: "Vandrestøvler", rarity: "common", slot: "feet", armorType: "leather", level: 2, stats: { armor: 1, health: 2 }, visual: tint("#7a5a3a"), value: 5 }),

  gear({ id: "bone_mask", name: "Benmaske", description: "Skåret af et kranie. Den ser ikke venlig ud.", rarity: "uncommon", slot: "face", level: 6, stats: { armor: 2, health: 4, res: 1 }, visual: tint("#e6dcc0"), value: 20 }),
  gear({ id: "silver_amulet", name: "Sølvamulet", rarity: "uncommon", slot: "neck", level: 6, stats: { health: 6, wis: 2 }, visual: tint("#c0c6cc"), value: 24 }),
  gear({ id: "silver_earring", name: "Sølvørering", rarity: "uncommon", slot: "ear", level: 6, stats: { int: 1, cha: 1 }, visual: tint("#c0c6cc"), value: 20 }),
  gear({ id: "silver_ring", name: "Sølvring", rarity: "uncommon", slot: "finger", level: 6, stats: { power: 2, str: 1 }, visual: tint("#c0c6cc"), value: 24 }),
  gear({ id: "heath_shoulders", name: "Hedevandrerens skuldre", rarity: "uncommon", slot: "shoulders", armorType: "mail", level: 6, stats: { armor: 4, health: 4 }, visual: tint("#7f8a96"), value: 22 }),
  gear({ id: "heath_cloak", name: "Hedevandrerens kappe", rarity: "uncommon", slot: "back", level: 6, stats: { armor: 3, health: 6, res: 1 }, visual: tint("#5a6a4a"), value: 24 }),
  gear({ id: "heath_bracers", name: "Hedevandrerens armskinner", rarity: "uncommon", slot: "arms", armorType: "mail", level: 6, stats: { armor: 3, str: 2 }, visual: tint("#7f8a96"), value: 22 }),
  gear({ id: "heath_gloves", name: "Hedevandrerens handsker", rarity: "uncommon", slot: "hands", armorType: "mail", level: 6, stats: { armor: 3, agi: 2 }, visual: tint("#7f8a96"), value: 22 }),
  gear({ id: "heath_belt", name: "Hedevandrerens bælte", rarity: "uncommon", slot: "waist", armorType: "mail", level: 6, stats: { armor: 3, health: 6 }, visual: tint("#5f5a52"), value: 22 }),
  gear({ id: "heath_boots", name: "Hedevandrerens støvler", rarity: "uncommon", slot: "feet", armorType: "mail", level: 6, stats: { armor: 3, health: 4, agi: 1 }, visual: tint("#5f5a52"), value: 22 }),

  gear({ id: "ash_mask", name: "Askemaske", rarity: "rare", slot: "face", level: 12, stats: { armor: 4, health: 8, res: 2 }, visual: tint("#3f3a36"), value: 70 }),
  gear({ id: "ember_amulet", name: "Gløderamulet", description: "Stenen i midten er stadig varm.", rarity: "rare", slot: "neck", level: 12, stats: { health: 10, int: 2, wis: 2 }, visual: tint("#c0502a"), value: 80 }),
  gear({ id: "ember_earring", name: "Glødende ørering", rarity: "rare", slot: "ear", level: 12, stats: { int: 2, cha: 2 }, visual: tint("#c0502a"), value: 70 }),
  gear({ id: "ash_ring", name: "Askering", rarity: "rare", slot: "finger", level: 12, stats: { power: 3, agi: 2 }, visual: tint("#4a443e"), value: 80 }),
  gear({ id: "ash_shoulders", name: "Askeskuldre", rarity: "rare", slot: "shoulders", armorType: "plate", level: 12, stats: { armor: 7, health: 8, res: 1 }, visual: tint("#3f3a36"), value: 75 }),
  gear({ id: "ash_cloak", name: "Askekappe", rarity: "rare", slot: "back", level: 12, stats: { armor: 5, health: 12, res: 2 }, visual: tint("#2e2a28"), value: 80 }),
  gear({ id: "ash_bracers", name: "Askearmskinner", rarity: "rare", slot: "arms", armorType: "plate", level: 12, stats: { armor: 5, health: 4, str: 3 }, visual: tint("#3f3a36"), value: 75 }),
  gear({ id: "ash_gloves", name: "Askehandsker", rarity: "rare", slot: "hands", armorType: "plate", level: 12, stats: { armor: 5, power: 2, agi: 2 }, visual: tint("#3f3a36"), value: 75 }),
  gear({ id: "ash_belt", name: "Askebælte", rarity: "rare", slot: "waist", armorType: "plate", level: 12, stats: { armor: 5, health: 10, res: 1 }, visual: tint("#4a443e"), value: 75 }),
  gear({ id: "ash_boots", name: "Askestøvler", rarity: "rare", slot: "feet", armorType: "plate", level: 12, stats: { armor: 5, health: 8, agi: 2 }, visual: tint("#4a443e"), value: 75 }),

  // --- Drikke og skrammel ---
  { id: "minor_potion", name: "Lille helbredende drik", rarity: "common", kind: "consumable", level: 1, heal: 45, icon: "potion", stack: MAX_STACK, value: 2 },
  { id: "potion", name: "Helbredende drik", rarity: "uncommon", kind: "consumable", level: 1, heal: 100, icon: "potion_large", stack: MAX_STACK, value: 6 },
  { id: "bone", name: "Skeletknogle", description: "Kan måske sælges.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 1 },
  { id: "dark_crystal", name: "Mørk krystal", description: "Den summer svagt. Kan måske sælges.", rarity: "common", kind: "junk", level: 1, icon: "crystal", stack: MAX_STACK, value: 4 },
  { id: "blood_flask", name: "Blodflaske", description: "Mørk, tyk og stadig varm. Helbreder en del af dit liv.", rarity: "uncommon", kind: "consumable", level: 1, heal: 220, icon: "potion_large", stack: MAX_STACK, value: 16 },
  { id: "vampire_fang", name: "Vampyrtand", description: "Spids og gulnet. Kan måske sælges.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 10 },
  { id: "bat_wing", name: "Flagermusvinge", description: "Læderagtig og tynd. Kan måske sælges.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 6 },
  { id: "spider_silk", name: "Edderkoppespind", description: "Sejt som snor. Kan måske sælges.", rarity: "common", kind: "junk", level: 1, icon: "crystal", stack: MAX_STACK, value: 8 },
  { id: "werewolf_pelt", name: "Varulveskind", description: "Strittende grå pels, der lugter af våd hund. Kan måske sælges.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 14 },
  { id: "gargoyle_shard", name: "Gargoyleskærv", description: "Et stykke levende sten. Kan måske sælges.", rarity: "common", kind: "junk", level: 1, icon: "crystal", stack: MAX_STACK, value: 12 },
  { id: "blood_ruby", name: "Blodrubin", description: "En rubin, der pulserer som et hjerte. Kan sælges for en høj pris.", rarity: "rare", kind: "junk", level: 1, icon: "crystal", stack: MAX_STACK, value: 45 },

  { id: "pine_tea", name: "Alfernes nåle-te", description: "Varm te af granskud og rimbær. Helbreder meget af dit liv.", rarity: "uncommon", kind: "consumable", level: 1, heal: 320, icon: "potion_large", stack: MAX_STACK, value: 22 },
  { id: "hare_pelt", name: "Snekaninskind", description: "Blødt og hvidt som nysne. Kan måske sælges.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 8 },
  { id: "elk_antler", name: "Elgtak", description: "Bredt og tungt, med furer af bark. Kan måske sælges.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 14 },
  { id: "bear_pelt", name: "Bjørnepels", description: "Tyk, hvid pels med rim i spidserne. Kan måske sælges.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 20 },
  { id: "frost_essence", name: "Frostessens", description: "En dråbe kulde, der ikke vil smelte. Alferne køber den.", rarity: "common", kind: "junk", level: 1, icon: "crystal", stack: MAX_STACK, value: 12 },
  { id: "rime_crystal", name: "Rimkrystal", description: "Klar is med en svag blå glød i midten. Alferne køber den.", rarity: "common", kind: "junk", level: 1, icon: "crystal", stack: MAX_STACK, value: 16 },
  { id: "giant_rune_shard", name: "Kæmperune-skår", description: "Et stykke af en kæmpes runesten. Runen lyser stadig svagt.", rarity: "rare", kind: "junk", level: 1, icon: "crystal", stack: MAX_STACK, value: 60 },

  // Dalen omkring Floddal (6.139)
  { id: "field_rat_tail", name: "Markrottehale", description: "Kirstine på kroen betaler for dem. Spørg ikke hvorfor.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 1 },
  { id: "bat_leather", name: "Flagermusskind", description: "Tyndt og sejt. Godt til at vikle om et skæfte.", rarity: "common", kind: "junk", level: 1, icon: "rag", stack: MAX_STACK, value: 1 },
  { id: "flour_sack", name: "Gnavet melsæk", description: "Møllens mærke kan stadig læses.", rarity: "common", kind: "junk", level: 1, icon: "bag", stack: MAX_STACK, value: 1 },
  { id: "stolen_goods", name: "Stjålne varer", description: "En pakke med Jeppes segl. Seglet er brudt.", rarity: "common", kind: "junk", level: 1, icon: "bag", stack: MAX_STACK, value: 3 },
  { id: "church_silver", name: "Kirkesølv", description: "En sølvske, en lysholder, et lille kors. Lagt i graven og båret op igen.", rarity: "common", kind: "junk", level: 1, icon: "crystal", stack: MAX_STACK, value: 3 },
  { id: "honeycomb", name: "Honningtavle", description: "Klistret, sød og kun halvt spist.", rarity: "common", kind: "consumable", level: 1, heal: 70, icon: "crystal", stack: MAX_STACK, value: 3 },
  { id: "wisp_glow", name: "Lygteglød", description: "Et koldt lys, der prøver at trække din hånd ud mod vandet.", rarity: "common", kind: "junk", level: 1, icon: "crystal", stack: MAX_STACK, value: 5 },
  { id: "monk_rosary", name: "Munkens bedekrans", description: "Perlerne er slidt glatte af en hånd, der ikke er mere.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 6 },

  // Omkring Karavanepladsen (6.142)
  { id: "grey_pelt", name: "Gråbjørneskind", description: "Tykt og tungt, og det lugter af våd skov.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 10 },
  { id: "barrow_silver", name: "Højsølv", description: "Kold på den ene side og varm på den anden.", rarity: "common", kind: "junk", level: 1, icon: "crystal", stack: MAX_STACK, value: 9 },
  { id: "crow_map", name: "Kragernes kort", description: "Tegnet på bagsiden af en toldseddel. Der står et tal ved hvert hus i Floddal.", rarity: "common", kind: "junk", level: 1, icon: "rag", stack: MAX_STACK, value: 4 },
  { id: "scout_feather", name: "Sort fjer", description: "En spejder får en for hver melding, der når hjem.", rarity: "common", kind: "junk", level: 1, icon: "rag", stack: MAX_STACK, value: 6 },
  { id: "orc_steel", name: "Orkstål", description: "Foldet seks gange. Det er smedet i år.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 11 },
  { id: "shaman_fetish", name: "Knogleknippe", description: "Små knogler bundet med hår. Der er et navn ridset i hver.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 12 },
  { id: "war_order", name: "Grashks krigsordre", description: "Ridset i skind: et skred, en by og en række måner. De fleste er streget ud.", rarity: "rare", kind: "junk", level: 1, icon: "rag", stack: 1, value: 0 },
  { id: "blood_fetish", name: "Blodknippe", description: "Et knogleknippe, der er dyppet, til det blev mørkt. Navnene er nye.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 18 },
  { id: "grashk_jaw", name: "Grashks jernkæbe", description: "Tungere, end den ser ud. Hængslet virker endnu.", rarity: "epic", kind: "junk", level: 1, icon: "bone", stack: 1, value: 0 },

  // Dalens vilde natur (6.145)
  { id: "venison", name: "Dyrekølle", description: "Mørkt, magert kød. Bedst over et bål.", rarity: "common", kind: "consumable", level: 1, heal: 80, icon: "bone", stack: MAX_STACK, value: 3 },
  { id: "deer_hide", name: "Hjorteskind", description: "Blødt og let. Garveren tager det gerne.", rarity: "common", kind: "junk", level: 1, icon: "rag", stack: MAX_STACK, value: 5 },
  { id: "antler_tine", name: "Takspids", description: "Glat i spidsen, hvor den har skrabet bark hele sommeren.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 8 },
  { id: "viper_venom", name: "Hugormegift", description: "Et par dråber i et lille glas. Hold proppen i.", rarity: "common", kind: "junk", level: 1, icon: "potion", stack: MAX_STACK, value: 6 },
  { id: "snake_skin", name: "Slangeham", description: "Hele dyret, bare uden dyret.", rarity: "common", kind: "junk", level: 1, icon: "rag", stack: MAX_STACK, value: 5 },
  { id: "boar_bristle", name: "Svinebørster", description: "Stive nok til en skurebørste.", rarity: "common", kind: "junk", level: 1, icon: "rag", stack: MAX_STACK, value: 3 },
  { id: "boar_tusk", name: "Vildsvinetand", description: "Slebet på alt, der ikke flyttede sig i tide.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 7 },
  { id: "boar_ham", name: "Oldenskinke", description: "Fed af agern. Den smager af skoven, da den stadig var glad.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 9 },
  { id: "raven_letter", name: "Brevet med dit navn", description: "Dit navn står udenpå med sirlig skrift. Indeni står kun: Der er lys i salen, og der er dækket op til dig. De skal blot sige ja.", rarity: "rare", kind: "junk", level: 1, icon: "rag", stack: 1, value: 0 },
  { id: "crab_meat", name: "Krabbekød", description: "Hvidt og sødt. Én klo mætter to, hvis den ene ikke er barbar.", rarity: "common", kind: "consumable", level: 1, heal: 120, icon: "dish", stack: MAX_STACK, value: 4 },
  { id: "crab_shell", name: "Krabbeskal", description: "Tyk som et skjold og dækket af rurer. Havet kan stadig høres i den.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 11 },
  { id: "demon_heartwood", name: "Dæmonens kerneved", description: "Et stykke sort ved, der er varmt i midten. Det slår skud, hvis man lader det ligge.", rarity: "common", kind: "junk", level: 1, icon: "wood", stack: MAX_STACK, value: 18 },
  { id: "badger_hair", name: "Grævlingehår", description: "Sort i midten og hvidt i begge ender. Barberen i Floddal betaler for det.", rarity: "common", kind: "junk", level: 1, icon: "rag", stack: MAX_STACK, value: 8 },
  { id: "wire_snare", name: "Rendesnare", description: "Messingtråd med en løkke. Den er sat i hovedhøjde, og det er ikke en hjorts hoved.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 9 },
  { id: "crumpled_invitation", name: "Krøllet indbydelse", description: "Blækket er løbet ud, men der er sat et pænt kryds ved ja.", rarity: "common", kind: "junk", level: 1, icon: "rag", stack: MAX_STACK, value: 11 },
  { id: "wolf_pelt", name: "Ulveskind", description: "Tyk underuld. Det bedste, man kan have på om vinteren.", rarity: "common", kind: "junk", level: 1, icon: "rag", stack: MAX_STACK, value: 8 },
  { id: "cold_spark", name: "Kold gnist", description: "Den varmer ikke, og den går ikke ud.", rarity: "common", kind: "junk", level: 1, icon: "crystal", stack: MAX_STACK, value: 6 },
  { id: "goblin_loot", name: "Goblinens skat", description: "To knapper, en ske og en tand. Goblinen ville have slået ihjel for det.", rarity: "common", kind: "junk", level: 1, icon: "bag", stack: MAX_STACK, value: 5 },
  { id: "moon_dew", name: "Månedug", description: "Samlet i en ring af svampe før daggry. Den bliver aldrig til vand.", rarity: "common", kind: "junk", level: 1, icon: "crystal", stack: MAX_STACK, value: 7 },
  { id: "nisse_button", name: "Nissens knap", description: "Drejet af horn og poleret i hundrede år.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 4 },

  // Goblinerne på handelsvejen (6.160)
  { id: "barnas_standard", name: "Barnas' fane", description: "En åben hånd på en rød klud. Den er vasket én gang, ved et uheld.", rarity: "common", kind: "junk", level: 1, icon: "rag", stack: MAX_STACK, value: 8 },
  { id: "toll_ledger", name: "Skillings toldbog", description: "Hver vogn er skrevet ned, og hvad den blev lettet for. På sidste side står der navne i Floddal.", rarity: "rare", kind: "junk", level: 1, icon: "rag", stack: 1, value: 0 },
  { id: "humbai_charm", name: "Humbais lukkede øje", description: "Skåret i ben. Det ser ikke på dig. Det er meningen.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 9 },
  { id: "guldtanden", name: "Barnas' guldtand", description: "Den er af messing.", rarity: "epic", kind: "junk", level: 1, icon: "bone", stack: 1, value: 0 },

  // --- Rygsække: monteres i tasken (op til MAX_EXTRA_BAGS) og giver ekstra pladser ---
  { id: "cloth_pouch", name: "Lærredspose", description: "Lidt ekstra plads.", rarity: "common", kind: "bag", level: 1, icon: "bag", bagSlots: 6, stack: 1, value: 12 },
  { id: "leather_pack", name: "Læderrygsæk", rarity: "uncommon", kind: "bag", level: 1, icon: "bag", bagSlots: 8, stack: 1, value: 30 },
  { id: "hiker_pack", name: "Vandrerrygsæk", rarity: "uncommon", kind: "bag", level: 1, icon: "bag", bagSlots: 10, stack: 1, value: 50 },
  { id: "adventurer_pack", name: "Eventyrerens rygsæk", description: "Dyb, stærk og fuld af lommer.", rarity: "rare", kind: "bag", level: 1, icon: "bag", bagSlots: 12, stack: 1, value: 90 },

  // --- Nøgler: ligger på nøgleringen (ikke i tasken), fylder intet og bruges ikke op ---
  // Fangekælderen (6.98)
  { id: "rat_tail", name: "Rottehale", description: "Lang, nøgen og stadig varm.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 6 },
  { id: "bone_dust", name: "Knoglestøv", description: "Fint som mel. Alkymister betaler for det.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 9 },
  { id: "dried_blood", name: "Tørret blod", description: "Sorte flager fra karrene i Blodkælderen.", rarity: "common", kind: "junk", level: 1, icon: "crystal", stack: MAX_STACK, value: 10 },
  { id: "blood_fly", name: "Blodflue", description: "Fed og rød. Renfield vil have dem.", rarity: "common", kind: "junk", level: 1, icon: "crystal", stack: MAX_STACK, value: 2 },
  { id: "chain_link", name: "Lænkeled", description: "Rustent jern fra en lænke, der har holdt mange.", rarity: "common", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 7 },
  { id: "madman_notes", name: "Galningens notater", description: "\"Mesteren sover ikke. Mesteren venter. Fluer først, så edderkopper, så noget større.\"", rarity: "common", kind: "junk", level: 1, icon: "rag", stack: MAX_STACK, value: 1 },
  { id: "torture_tool", name: "Torturredskab", description: "Bedst ikke at vide, hvad det har været brugt til. Smeden giver godt for jernet.", rarity: "uncommon", kind: "junk", level: 1, icon: "bone", stack: MAX_STACK, value: 24 },
  { id: "ghoul_salve", name: "Ghulsalve", description: "Lugter af grav, men lukker sår hurtigt.", rarity: "uncommon", kind: "consumable", level: 1, heal: 320, icon: "potion_large", stack: MAX_STACK, value: 24 },
  { id: "rusted_dragon_shield", name: "Det rustne drageskjold", description: "En drageridders skjold, fundet i en jernjomfru. Ser Vigdis vil have det hjem.", rarity: "rare", kind: "junk", level: 1, icon: "bone", stack: 1, value: 0 },
  { id: "progenitor_heart", name: "Stamfaderens hjerte", description: "Det slår stadig, langsomt. Vampyrkulten og Lysets kamp vil begge have det.", rarity: "epic", kind: "junk", level: 1, icon: "crystal", stack: 1, value: 0 },
  { id: "warden_keyring", name: "Fangevogterens nøglering", description: "Tunge nøgler til hver celle, og én sort nøgle, der passer til jerndøren i Pinegangen.", rarity: "rare", kind: "key", level: 1, icon: "key", stack: 1, value: 0 },
  { id: "crypt_key", name: "Kryptnøgle", description: "Tung og kold. Passer til jernporten ved ruinerne.", rarity: "rare", kind: "key", level: 1, icon: "key", stack: 1, value: 0 },
  { id: "library_key", name: "Det forbudte biblioteks nøgle", description: "En tynd sølvnøgle, kold som is. Passer til døren bag Bibliotekets hylder.", rarity: "rare", kind: "key", level: 1, icon: "key", stack: 1, value: 0 },
  { id: "fort_gate_key", name: "Hovedportens nøgle", description: "Smedet jern på længde med en underarm. Passer til hovedporten i Jernborgen.", rarity: "rare", kind: "key", level: 1, icon: "key", stack: 1, value: 0 },
  { id: "fort_smith_key", name: "Druggas nøgle", description: "Sodet og stadig varm. Passer til smedeporten i Jernborgen.", rarity: "rare", kind: "key", level: 1, icon: "key", stack: 1, value: 0 },
  { id: "fort_jaw_key", name: "Kæbenøglen", description: "Skåret af et kæbeben med tænderne som nøglekam. Passer til Kæbeporten i Jernborgen.", rarity: "rare", kind: "key", level: 1, icon: "key", stack: 1, value: 0 },
  // Krypten under klosteret (6.189): hvert rum giver det, der åbner det næste.
  { id: "catacomb_page", name: "Navnebogens løse side", description: "Revet ud med omhu. Nederst har nogen skrevet: Læs den højt, og døren hører dig.", rarity: "rare", kind: "key", level: 1, icon: "key", stack: 1, value: 0 },
  { id: "listener_stone", name: "Lytterens sten", description: "En glat sten, der har ligget under en tunge i tre hundrede år. Den er lun.", rarity: "rare", kind: "key", level: 1, icon: "key", stack: 1, value: 0 },
  { id: "name_rubbing", name: "Aftryk af navnetavlen", description: "Støv og kul på pergament. Navnet er væk, men bogstavernes skygge passer i låsen.", rarity: "rare", kind: "key", level: 1, icon: "key", stack: 1, value: 0 },
  { id: "name_al", name: "Navnestykket AL", description: "Første del af et navn, ridset i et skulderblad. Det skælver, når man siger det.", rarity: "rare", kind: "key", level: 1, icon: "key", stack: 1, value: 0 },
  { id: "name_de", name: "Navnestykket DE", description: "Anden del af et navn, hamret ind i et led af en kæde.", rarity: "rare", kind: "key", level: 1, icon: "key", stack: 1, value: 0 },
  { id: "name_mar", name: "Navnestykket MAR", description: "Sidste del af et navn. Blækket er stadig vådt.", rarity: "rare", kind: "key", level: 1, icon: "key", stack: 1, value: 0 },
  { id: "hird_seal", name: "Hirdens segl", description: "Kongens mænd bar det ved hjertet. De husker ham, men ikke hvad han hed.", rarity: "rare", kind: "key", level: 1, icon: "key", stack: 1, value: 0 },
  { id: "name_book", name: "Navnebogen", description: "Alle, der er begravet under klosteret, skrevet op og streget over igen. Lambert har bedt dig om ikke at slå op i den.", rarity: "epic", kind: "junk", level: 1, icon: "crystal", stack: 1, value: 0 },
  { id: "kings_seal", name: "Kongens segl", description: "Beviset på, at skeletkongen er faldet.", rarity: "epic", kind: "key", level: 1, icon: "key", stack: 1, value: 0 },

  // --- Smedet af spillere (crafting/smithing.ts): kvalitet og metal lægges oven i tallene ---
  gear({ id: "forged_buckle", name: "Bæltespænde", crafted: true, rarity: "uncommon", slot: "waist", level: 1, stats: { armor: 1, health: 4 }, visual: tint("#b08a4a"), value: 2 }),
  gear({ id: "forged_knife", name: "Kniv", crafted: true, rarity: "uncommon", slot: "mainHand", classes: ROGUE, level: 2, stats: { power: 6 }, visual: model("knife"), value: 3 }),
  gear({ id: "forged_sword", name: "Sværd", crafted: true, rarity: "uncommon", slot: "mainHand", classes: KNIGHT, level: 4, stats: { power: 9 }, visual: model("1h_sword"), value: 4 }),
  gear({ id: "forged_shield", name: "Skjold", crafted: true, rarity: "uncommon", slot: "offHand", classes: SHIELD_USERS, level: 4, stats: { armor: 9, health: 7 }, visual: model("round_shield"), value: 4 }),
  gear({ id: "forged_wand", name: "Runestav", crafted: true, rarity: "uncommon", slot: "mainHand", classes: MAGE, level: 4, stats: { power: 8 }, visual: model("1h_wand"), value: 4 }),
  gear({ id: "forged_axe", name: "Stridsøkse", crafted: true, rarity: "uncommon", slot: "mainHand", twoHanded: true, classes: BARBARIAN, level: 5, stats: { power: 17 }, visual: model("2h_axe"), value: 4 }),
  gear({ id: "forged_helm", name: "Hjelm", crafted: true, rarity: "uncommon", slot: "head", armorType: "mail", level: 6, stats: { armor: 7, health: 9 }, visual: model("knight_helmet"), value: 5 }),
  gear({ id: "forged_offhand_knife", name: "Venstredolk", crafted: true, rarity: "uncommon", slot: "offHand", classes: ROGUE, level: 7, stats: { power: 8, agi: 1 }, visual: model("knife_offhand"), value: 5 }),
  gear({ id: "forged_bracers", name: "Armskinner", crafted: true, rarity: "uncommon", slot: "arms", armorType: "mail", level: 8, stats: { armor: 4, str: 2 }, visual: tint("#8d9298"), value: 6 }),
  gear({ id: "forged_staff", name: "Stavkrone", crafted: true, rarity: "uncommon", slot: "mainHand", twoHanded: true, classes: MAGE, level: 9, stats: { power: 22, int: 2, wis: 2 }, visual: model("2h_staff"), value: 6 }),
  gear({ id: "forged_mail", name: "Ringpanser", crafted: true, rarity: "uncommon", slot: "chest", armorType: "mail", level: 11, stats: { armor: 18, health: 24 }, visual: tint("#868d94"), value: 7 }),
  gear({ id: "forged_greaves", name: "Benskinner", crafted: true, rarity: "uncommon", slot: "legs", armorType: "plate", level: 13, stats: { armor: 15, health: 22 }, visual: tint("#747b82"), value: 8 }),
  gear({ id: "forged_greatsword", name: "Slagsværd", crafted: true, rarity: "uncommon", slot: "mainHand", twoHanded: true, classes: KNIGHT, level: 14, stats: { power: 33, health: 10, str: 4 }, visual: model("2h_sword"), value: 9 }),
  gear({ id: "forged_plate", name: "Brystplade", crafted: true, rarity: "uncommon", slot: "chest", armorType: "plate", level: 15, stats: { armor: 25, health: 36, res: 2 }, visual: tint("#9aa2aa"), value: 9 }),

  // --- De andre fag (6.163): råstof, kvalitet, sten og rune lægges oven i tallene ---
  made({ id: "tail_gloves", name: "Handsker", slot: "hands", armorType: "cloth", level: 1, stats: { armor: 1, health: 3 }, visual: tint("#8a6a48"), value: 2 }),
  made({ id: "tail_shoes", name: "Bløde sko", slot: "feet", armorType: "cloth", level: 2, stats: { armor: 1, health: 4 }, visual: tint("#6f5439"), value: 2 }),
  made({ id: "tail_cap", name: "Hue", slot: "head", armorType: "cloth", level: 3, stats: { armor: 3, health: 7 }, visual: model("mage_hat"), value: 3 }),
  made({ id: "tail_cloak", name: "Kappe", slot: "back", level: 5, stats: { armor: 2, health: 6, res: 1 }, visual: tint("#54624a"), value: 4 }),
  made({ id: "tail_robe", name: "Kåbe", slot: "chest", armorType: "cloth", suits: CASTERS, level: 7, stats: { armor: 6, health: 16, int: 2, wis: 2 }, visual: tint("#4a4f78"), value: 5 }),
  made({ id: "tail_vest", name: "Vams", slot: "chest", armorType: "leather", level: 7, stats: { armor: 9, health: 15, agi: 1 }, visual: tint("#7a5a3a"), value: 5 }),
  made({ id: "tail_trousers", name: "Bukser", slot: "legs", armorType: "cloth", level: 9, stats: { armor: 8, health: 16, agi: 1 }, visual: tint("#5a4a3a"), value: 6 }),
  made({ id: "tail_shoulders", name: "Skulderstykke", slot: "shoulders", armorType: "cloth", level: 11, stats: { armor: 4, health: 11, agi: 1 }, visual: tint("#6a5540"), value: 7 }),
  made({ id: "tail_boots", name: "Støvler", slot: "feet", armorType: "leather", level: 12, stats: { armor: 4, health: 8, agi: 2 }, visual: tint("#4b3826"), value: 7 }),
  made({ id: "tail_mantle", name: "Stormkappe", slot: "back", level: 14, stats: { armor: 5, health: 15, res: 2 }, visual: tint("#3e4a55"), value: 9 }),
  { id: "tail_pouch", name: "Bæltetaske", description: "Syet i hånden, med en lem, der lukker tæt.", crafted: true, rarity: "uncommon", kind: "bag", level: 1, icon: "bag", bagSlots: 8, stack: 1, value: 4 },
  { id: "tail_pack", name: "Rejsetaske", description: "Remme af sene, spænder af horn og plads til det hele.", crafted: true, rarity: "rare", kind: "bag", level: 1, icon: "bag", bagSlots: 14, stack: 1, value: 9 },

  made({ id: "wood_shield", name: "Træskjold", slot: "offHand", classes: SHIELD_USERS, level: 2, stats: { armor: 6, health: 4 }, visual: model("round_shield"), value: 3 }),
  made({ id: "wood_staff", name: "Vandrestav", slot: "mainHand", twoHanded: true, classes: MAGE, level: 3, stats: { power: 11, wis: 1 }, visual: model("2h_staff"), value: 3 }),
  made({ id: "wood_wand", name: "Tryllestav", slot: "mainHand", classes: MAGE, level: 5, stats: { power: 9, int: 1 }, visual: model("1h_wand"), value: 4 }),
  made({ id: "wood_figure", name: "Træfigur", description: "Den ligner nogen, men ikke nogen bestemt.", slot: "neck", level: 6, stats: { health: 8, wis: 1 }, value: 4, visual: tint("#8a6238") }),
  made({ id: "wood_crossbow", name: "Armbrøst", slot: "mainHand", classes: ROGUE, level: 7, stats: { power: 11, agi: 1 }, visual: model("1h_crossbow"), value: 5 }),
  made({ id: "wood_bow", name: "Langbue", slot: "mainHand", twoHanded: true, classes: ROGUE, level: 9, stats: { power: 22, agi: 3 }, visual: model("2h_bow"), value: 6 }),
  made({ id: "wood_greatstaff", name: "Højstav", slot: "mainHand", twoHanded: true, classes: MAGE, level: 12, stats: { power: 28, int: 3, wis: 3 }, visual: model("2h_staff"), value: 8 }),
  made({ id: "wood_tower", name: "Tårnskjold", slot: "offHand", classes: SHIELD_USERS, level: 13, stats: { armor: 17, health: 20 }, visual: model("rectangle_shield"), value: 8 }),

  made({ id: "jewel_ring", name: "Ring", slot: "finger", level: 1, stats: { power: 1, health: 3 }, visual: tint("#c08a5a"), value: 2 }),
  made({ id: "jewel_earring", name: "Ørering", slot: "ear", level: 3, stats: { health: 4, int: 1 }, visual: tint("#c9b27a"), value: 3 }),
  made({ id: "jewel_amulet", name: "Amulet", slot: "neck", level: 5, stats: { health: 8, res: 1 }, visual: tint("#b9c4d0"), value: 4 }),
  made({ id: "jewel_signet", name: "Seglring", slot: "finger", level: 9, stats: { power: 2, str: 1, health: 6 }, visual: tint("#a33a3a"), value: 6 }),
  made({ id: "jewel_circlet", name: "Pandebånd", slot: "face", level: 11, stats: { armor: 5, health: 12, int: 3, wis: 2 }, visual: tint("#d9c06a"), value: 7 }),
  made({ id: "jewel_collar", name: "Halskæde", slot: "neck", level: 14, stats: { health: 12, power: 2, res: 2 }, visual: tint("#d0a040"), value: 9 }),

  brew("heal", "Lægedrik", "Bitter først og varm bagefter. Helbreder meget af dit liv.", { heal: 150 }),
  brew("spirit", "Klarvand", "Smager af koldt metal. Giver mana og energi tilbage.", { restore: 0.4 }),
  brew("bear", "Bjørnens drik", "Tyk som sirup. Man føler sig bredere.", { tonic: { slot: "brew", minutes: 20, stats: { str: 3, health: 22 } } }),
  brew("fox", "Rævens drik", "Den kilder i fødderne.", { tonic: { slot: "brew", minutes: 20, stats: { agi: 4, power: 2 } } }),
  brew("owl", "Uglens drik", "Alting bliver en smule skarpere i kanten.", { tonic: { slot: "brew", minutes: 20, stats: { int: 3, wis: 3 } } }),
  brew("stone", "Stenhud", "Huden bliver grå og kold, men det går væk igen.", { tonic: { slot: "brew", minutes: 20, stats: { armor: 14, res: 2 } } }),
  brew("luck", "Heldets drik", "Smager af næsten ingenting. Fjenderne har mere på sig, end de plejer.", { tonic: { slot: "brew", minutes: 20, stats: { cha: 2 }, luck: 1.6 } }),

  dish("porridge", "Grød", "Med en kold klat i midten. Mætter længe.", 30, { health: 10 }),
  dish("skewer", "Grillspyd", "Svedet i kanten og rødt i midten.", 30, { str: 1, health: 6 }),
  dish("soup", "Svampesuppe", "Den dufter af regn.", 30, { int: 2, wis: 1 }),
  dish("broth", "Nældesuppe", "Grøn som maj. Den kradser lidt i halsen.", 30, { agi: 2, health: 8 }),
  dish("stew", "Jægergryde", "Har simret, siden nogen sidst kiggede på den.", 45, { str: 2, res: 1, health: 18 }),
  dish("pie", "Vildttærte", "Skorpen knækker som is på en sø.", 45, { power: 3, health: 18 }),
  dish("feast", "Gæstebud", "Der er til alle. Det er hele meningen.", 60, { power: 3, armor: 5, health: 26 }),
];

export type ItemId = string;

export const ITEMS: Readonly<Record<ItemId, ItemDef>> = Object.fromEntries([...ITEM_LIST, ...armorVersions(ITEM_LIST), ...ARSENAL_ITEMS].map((i) => [i.id, i]));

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

/**
 * De udgaver af en genstand, klassen får som bytte, hos handlende og for quests: en rustning i en familie bliver til
 * klassens egne typer (den første er klassens egen), alt andet er sig selv. Tom, når den ikke er noget for klassen.
 */
export function versionsFor(id: ItemId, model: CharacterModel): ItemId[] {
  const family = armorFamily(id);
  const fits = (i: ItemId | undefined): i is ItemId => !!i && !!ITEMS[i] && (!ITEMS[i]!.classes || ITEMS[i]!.classes!.includes(model));
  if (!family) return fits(id) && (!ITEMS[id]!.suits || ITEMS[id]!.suits!.includes(model)) ? [id] : [];
  const sought = SOUGHT_ARMOR[model].map((t) => family[t]).filter(fits);
  return sought.length > 0 ? sought : [...ARMOR_TYPES].reverse().map((t) => family[t]).filter(fits).slice(0, 1);
}

/** Udgaverne af alle genstandene på en liste, én gruppe pr. genstand. En familie, der er nævnt flere gange, tæller én. */
export function versionGroups(ids: readonly ItemId[], model: CharacterModel): ItemId[][] {
  const seen = new Set<unknown>();
  return ids.flatMap((id) => {
    const key = armorFamily(id) ?? id;
    if (seen.has(key)) return [];
    seen.add(key);
    const versions = versionsFor(id, model);
    return versions.length > 0 ? [versions] : [];
  });
}

export const NO_STATS: ItemStats = { power: 0, armor: 0, health: 0, str: 0, res: 0, agi: 0, int: 0, wis: 0, cha: 0 };

/** Summen af bonusserne fra en række genstande. */
export function sumStats(ids: Iterable<ItemId | undefined>): ItemStats {
  const total = { ...NO_STATS };
  for (const id of ids) {
    const stats = id ? ITEMS[id]?.stats : undefined;
    if (!stats) continue;
    total.power += stats.power ?? 0;
    total.armor += stats.armor ?? 0;
    total.health += stats.health ?? 0;
    for (const a of ATTRIBUTE_IDS) total[a] += stats[a] ?? 0;
  }
  return total;
}

/** Så stor en del af skaden kan rustning højst tage. */
export const MAX_ARMOR_REDUCTION = 0.8;
/** Andel af skaden rustningen tager (0–0,8). */
export function armorReduction(armor: number): number {
  return Math.min(MAX_ARMOR_REDUCTION, Math.max(0, armor) / (Math.max(0, armor) + 50));
}

/** En fakkel kan højst have så mange sekunder tilbage, også med begklude (30 minutter). */
export const MAX_TORCH_BURN = 30 * 60;

/** Er genstanden en fakkel (noget der brænder ned i venstre hånd)? */
export function isTorch(id: ItemId | undefined): boolean {
  return !!id && !!ITEMS[id]?.burn;
}

/**
 * Kan venstre hånd holde denne genstand sammen med et tohåndsvåben i højre?
 * En fakkel kan holdes sammen med en stav (staven holdes kun i højre hånd), ikke med
 * buer og tohåndsvåben til nærkamp, der bruger begge hænder.
 */
export function fitsBesideTwoHanded(offHand: ItemId, mainHand: ItemId): boolean {
  return isTorch(offHand) && /staff/.test(modelOf(mainHand));
}

/**
 * Hvor en genstand kommer til at sidde, og hvilke pladser der må tømmes, når den tages på:
 * det der sidder i pladsen, og evt. den anden hånd (tohåndsvåben). Ringe og øreringe kommer
 * uden `target` i den første ledige plads (eller den første, hvis begge er optaget).
 * Bruges både af tasken og af tooltippens sammenligning.
 */
export function equipTarget(
  id: ItemId,
  equipment: Partial<Record<EquipSlot, ItemId>>,
  target?: EquipSlot,
): { slot: EquipSlot; off: EquipSlot[] } | null {
  const def = ITEMS[id];
  if (!def?.slot) return null;
  const options = slotsFor(def.slot);
  if (target !== undefined && !options.includes(target)) return null;
  const slot = target ?? options.find((s) => !equipment[s]) ?? options[0]!;
  const main = equipment.mainHand;
  const offItem = equipment.offHand;
  const off: EquipSlot[] = [];
  if (equipment[slot]) off.push(slot);
  if (def.twoHanded && offItem && !fitsBesideTwoHanded(offItem, id)) off.push("offHand");
  if (slot === "offHand" && main && ITEMS[main]?.twoHanded && !fitsBesideTwoHanded(id, main)) off.push("mainHand");
  return { slot, off };
}

function modelOf(id: ItemId): string {
  const v = ITEMS[id]?.visual;
  return v && "model" in v ? v.model : "";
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
  face: "Ansigt",
  ear1: "Øre",
  ear2: "Øre",
  neck: "Hals",
  shoulders: "Skuldre",
  back: "Ryg",
  chest: "Bryst",
  arms: "Arme",
  hands: "Hænder",
  waist: "Bælte",
  legs: "Ben",
  feet: "Fødder",
  finger1: "Finger",
  finger2: "Finger",
  mainHand: "Højre hånd",
  offHand: "Venstre hånd",
};

/** Navnet på den slags plads, en genstand passer i (til værktøjstips). */
export const ITEM_SLOT_NAMES: Record<ItemSlot, string> = {
  ...SLOT_NAMES,
  back: "Ryg (kappe)",
  ear: "Ørering",
  finger: "Ring",
};
