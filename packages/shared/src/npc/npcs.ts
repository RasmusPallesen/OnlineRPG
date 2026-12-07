import type { CharacterModel } from "../constants";
import type { Equipment } from "../items/inventory";
import type { ItemId } from "../items/items";
import { charmDiscount } from "../combat/attributes";
import { VILLAGE, type VillageModel } from "../world/village";

/** Hvor tæt man skal stå på en NPC for at tale eller handle med den. */
export const NPC_INTERACT_RANGE = 5;

export interface NpcDef {
  id: string;
  name: string;
  title: string;
  model: CharacterModel;
  equipment: Equipment;
  x: number;
  z: number;
  rotY: number;
  /** Det NPC'en siger, når man taler med den. */
  greeting: string;
  /** Varer NPC'en sælger. NPC'er med en butik køber også alt. */
  shop?: readonly ItemId[];
}

/** Et punkt `distance` meter foran døren på en bygning, `side` meter til højre. */
function inFrontOf(model: VillageModel, distance: number, side = 0) {
  const b = VILLAGE.find((p) => p.model === model);
  if (!b) throw new Error(`Landsbyen har ingen ${model}`);
  const fx = Math.sin(b.rotY);
  const fz = Math.cos(b.rotY);
  return { x: b.x + fx * distance - fz * side, z: b.z + fz * distance + fx * side, rotY: b.rotY };
}

/** Startdata: lægges i databasen første gang, og kan derefter ændres der. */
export const DEFAULT_NPCS: readonly NpcDef[] = [
  {
    id: "ingrid",
    name: "Ingrid",
    title: "Landsbyens høvding",
    model: "knight",
    equipment: { mainHand: "steel_sword", offHand: "badge_shield", chest: "chainmail", legs: "leather_leggings" },
    ...inFrontOf("tavern", 4.8, 1.8),
    greeting: "Velkommen til Lindevang, rejsende. Vi kan bruge enhver, der kan holde et sværd.",
  },
  {
    id: "gunnar",
    name: "Gunnar",
    title: "Smed",
    model: "barbarian",
    equipment: { mainHand: "hand_axe", chest: "padded_vest", legs: "leather_leggings" },
    ...inFrontOf("blacksmith", 4.4),
    greeting: "Hm. Har du brug for noget skarpt, eller noget der kan tage imod et slag?",
    shop: [
      "worn_sword", "wooden_shield", "worn_greataxe", "apprentice_staff", "worn_knife", "worn_offhand_knife",
      "novice_robe", "knight_helmet", "leather_cap", "padded_vest", "cloth_trousers", "leather_leggings",
    ],
  },
  {
    id: "bertil",
    name: "Bertil",
    title: "Handelsmand",
    model: "rogue",
    equipment: { head: "leather_cap", chest: "padded_vest", legs: "cloth_trousers" },
    ...inFrontOf("market", 4.9),
    greeting: "Drikke, friske fra kedlen! Og har du noget at sælge, køber jeg det meste.",
    shop: ["minor_potion", "potion"],
  },
  {
    id: "halvard",
    name: "Halvard",
    title: "Præst",
    model: "priest",
    equipment: { mainHand: "holy_rod", offHand: "spellbook", chest: "blessed_robe", legs: "cloth_trousers" },
    ...inFrontOf("church", 4.4, 1.6),
    greeting: "Lyset være med dig. Der er noget i de østlige skove, som ikke burde være der.",
  },
];

export type NpcId = string;

/**
 * De NPC'er, der er i spillet nu. Serveren henter dem fra databasen ved start
 * og klienten fra serveren (se content.ts); objektet udskiftes på stedet, så
 * alle der har importeret det, ser de nye data.
 */
export const NPCS: Record<NpcId, NpcDef> = Object.fromEntries(DEFAULT_NPCS.map((n) => [n.id, n]));

export function isNpcId(value: unknown): value is NpcId {
  return typeof value === "string" && Object.hasOwn(NPCS, value);
}

/** Står (x, z) tæt nok på NPC'en til at tale med den? */
export function inNpcRange(npc: NpcDef, p: { x: number; z: number }, tolerance = 0): boolean {
  return Math.hypot(p.x - npc.x, p.z - npc.z) <= NPC_INTERACT_RANGE + tolerance;
}

/**
 * Hvad en handelsmand tager for en genstand, og hvad han giver for den.
 * Charme giver rabat på køb og bedre betaling ved salg (se charmDiscount).
 * `value` er den samlede værdi (værdi × antal), så afrundingen sker én gang.
 */
export const buyPrice = (value: number, charm = 0) => Math.max(1, Math.round(value * 4 * (1 - charmDiscount(charm))));
export const sellPrice = (value: number, charm = 0) => Math.max(0, Math.floor(value * (1 + charmDiscount(charm))));
