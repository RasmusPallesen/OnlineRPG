import {
  CAMPFIRE_LOGS,
  CHARACTER_MODELS,
  CLASSES,
  EQUIP_SLOTS,
  FIREWOOD,
  ITEMS,
  NO_ATTRIBUTES,
  ZONES,
  attributePoints,
  baseStandings,
  emptyHouseData,
  emptySkills,
  equipProblem,
  fitsSlot,
  fitRanks,
  presetsOf,
  starterInventory,
  weaponOf,
  type AttributeId,
  type CharacterModel,
  type InventoryData,
  type ItemDef,
} from "@onlinerpg/shared";
import type { CharacterProgress } from "../data/store";
import { BOT_ZONE, homeFor, questsBehind } from "./world";

export const DEFAULT_BOTS = 20;
export const MAX_BOTS = 40;
export const MAX_BOT_LEVEL = 15;
/** Bottenes konti hedder simbot_01, simbot_02 ... Kun figurer på dem oprettes, nulstilles og slettes. */
export const botUsername = (no: number) => `simbot_${String(no).padStart(2, "0")}`;

export const BOT_NAMES = [
  "Asger", "Birla", "Corvin", "Dagmar", "Ejnar", "Frida", "Gorm", "Hjalte", "Isolde", "Jorunn",
  "Kasimir", "Liva", "Magnar", "Nanna", "Odger", "Petronella", "Regnar", "Sigrun", "Torvald", "Ulrikka",
  "Valdis", "Ylva", "Aksel", "Bergljot", "Didrik", "Embla", "Folmer", "Gudrun", "Holger", "Ida",
  "Joakim", "Karla", "Ludvig", "Merle", "Njal", "Oda", "Palnatoke", "Runa", "Svend", "Tyra",
];

export interface BotPlan {
  no: number;
  model: CharacterModel;
  level: number;
  /** Nummeret på gruppens leder, eller null, hvis botten er alene. */
  leader: number | null;
}

/**
 * Bottene fordelt jævnt på niveau 1-15 og på klasserne. Ca. halvdelen er i grupper på tre med næsten samme niveau
 * (hver anden blok af tre), så de kan følges ad.
 */
export function botPlans(n: number): BotPlan[] {
  return Array.from({ length: n }, (_, i) => {
    const block = Math.floor(i / 3);
    const grouped = block % 2 === 1 && (block + 1) * 3 <= n;
    return {
      no: i + 1,
      model: CHARACTER_MODELS[i % CHARACTER_MODELS.length]!,
      level: n === 1 ? 1 : 1 + Math.round((i * (MAX_BOT_LEVEL - 1)) / (n - 1)),
      leader: grouped ? block * 3 + 1 : null,
    };
  });
}

export const mainStat = (model: CharacterModel): AttributeId => CLASSES[model].spellStat ?? CLASSES[model].weaponStat ?? "str";

/** Hvor god en ting er for klassen (kun til at vælge mellem to ting). */
export function gearScore(def: ItemDef | undefined, model: CharacterModel): number {
  const s = def?.stats;
  if (!s) return 0;
  return (s.power ?? 0) * 1.5 + (s.armor ?? 0) + (s.health ?? 0) * 0.5 + (s[mainStat(model)] ?? 0) * 1.5 + (s.res ?? 0) * 0.7;
}

/** Skydevåben lukker for nærkampsevnerne, så dem bruger bottene ikke. */
export const usable = (def: ItemDef, model: CharacterModel, level: number) => equipProblem(def, model, level) === null && weaponOf(def.id)?.kind !== "ranged" && !def.burn && !def.conjured;

/** Almindeligt og usædvanligt udstyr, der passer til niveauet, og drikke til turen. */
export function botInventory(model: CharacterModel, level: number): InventoryData {
  const inv = starterInventory(model);
  if (level > 1) {
    for (const slot of EQUIP_SLOTS) {
      if (slot === "offHand" && inv.equipment.mainHand && ITEMS[inv.equipment.mainHand]!.twoHanded) continue;
      const best = Object.values(ITEMS)
        .filter((d) => fitsSlot(d, slot) && usable(d, model, level) && !d.id.startsWith("gm") && !d.crafted && (d.rarity === "common" || d.rarity === "uncommon"))
        .sort((a, b) => gearScore(b, model) - gearScore(a, model))[0];
      if (!best || gearScore(best, model) <= gearScore(ITEMS[inv.equipment[slot] ?? ""], model)) continue;
      inv.equipment[slot] = best.id;
      if (slot === "mainHand" && best.twoHanded) delete inv.equipment.offHand;
    }
  }
  inv.bag[0] = { id: level >= 6 ? "potion" : "minor_potion", n: 5 };
  // Til to lejrbål.
  inv.bag[inv.bag.findIndex((s, i) => i > 0 && !s)] = { id: FIREWOOD, n: 2 * CAMPFIRE_LOGS };
  inv.copper = level * 500;
  return inv;
}

/** En frisk figur på planens niveau, klar ved sin hjemsten. */
export function botProgress(plan: BotPlan, characterId: number, random: () => number = Math.random): CharacterProgress {
  const { level, model } = plan;
  const home = homeFor(level);
  const angle = random() * Math.PI * 2;
  const r = home.spot.radius * Math.sqrt(random());
  const [x, z] = [home.spot.x + Math.cos(angle) * r, home.spot.z + Math.sin(angle) * r];
  const presets = presetsOf(model);
  const goal = presets[Math.floor(random() * presets.length)]!.goal;
  return {
    id: characterId,
    position: { zone: BOT_ZONE, x, y: ZONES[BOT_ZONE].height(x, z), z, rotY: random() * Math.PI * 2 },
    level,
    xp: 0,
    inventory: botInventory(model, level),
    quests: { active: {}, done: questsBehind(level) },
    attributes: { ...NO_ATTRIBUTES, [mainStat(model)]: Math.ceil(attributePoints(level) * 0.6), res: Math.floor(attributePoints(level) * 0.4) },
    spec: null,
    actionBar: null,
    factions: baseStandings(),
    house: emptyHouseData(),
    respawnPoint: home.id,
    skills: { ...emptySkills(), lines: { ranks: fitRanks(goal, level), found: [] } },
  };
}
