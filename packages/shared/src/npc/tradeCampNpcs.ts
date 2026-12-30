import type { NpcDef } from "./npcs";
import { randomAppearance, type Appearance } from "../appearance";
import { campFacing, campPoint } from "../world/tradeCamp";

const round = (v: number) => Math.round(v * 100) / 100;
/** Et sted i lejrens koordinater, med ansigtet mod (fa, fb). */
function inCamp(a: number, b: number, fa: number, fb: number) {
  const p = campPoint(a, b);
  return { x: round(p.x), z: round(p.z), rotY: round(campFacing(fa, fb)) };
}
const VALLEY = { zone: "valley", faction: "floddal" } as const;

/**
 * Karavanepladsens folk (6.141). Varerne passer til niveau 3-8: mere end i Floddal, men de sjældne ting skal stadig
 * vindes. Startdata: lægges i databasen første gang.
 */
export const TRADE_CAMP_NPCS: readonly NpcDef[] = [
  {
    id: "yrsa", name: "Yrsa", title: "Karavanefører", model: "barbarian", ...VALLEY,
    equipment: { chest: "padded_vest", legs: "leather_leggings" },
    ...inCamp(-1.8, 11.4, 0.2, -1),
    greeting: "Velkommen til Karavanepladsen. Vi kom for at krydse højlandet, men skredet tog vejen, og så blev vi her. Hvil dig ved bålet. Lægger du hånden på hjemstenen ved stien, finder du tilbage hertil, hvis det går galt derude.",
    shop: ["cloth_pouch", "leather_pack", "hiker_pack", "wool_cloak", "heath_cloak", "heath_boots"],
  },
  {
    id: "halvdan", name: "Halvdan", title: "Våbenhandler", model: "knight", ...VALLEY,
    equipment: { mainHand: "steel_sword", chest: "chainmail", legs: "leather_leggings" },
    ...inCamp(-8.4, 1.8, 1, -0.2),
    greeting: "Klingerne er smedet på den anden side af bjergene. Prøv vægten, men prøv den ikke på mig.",
    shop: ["steel_sword", "spear", "hand_axe", "offhand_axe", "hunting_bow", "light_crossbow", "sharp_knife", "sharp_offhand_knife", "wand", "holy_rod", "spellbook", "badge_shield"],
  },
  {
    id: "signe", name: "Signe", title: "Skrædder og garver", model: "rogue", ...VALLEY,
    equipment: { chest: "padded_vest", legs: "cloth_trousers" },
    ...inCamp(8.4, 1.8, -1, -0.2),
    greeting: "Mærk på læderet. Det har gået længere end dig, og det holder endnu.",
    shop: ["chainmail", "blessed_robe", "leather_leggings", "heath_shoulders", "heath_bracers", "heath_gloves", "heath_belt", "walking_boots"],
  },
  {
    id: "ragna", name: "Ragna", title: "Kræmmer i sølv og småting", model: "mage", ...VALLEY,
    equipment: { chest: "novice_robe", legs: "cloth_trousers" },
    ...inCamp(8.6, 11, -0.6, -1),
    greeting: "Sølv holder det mørke fra livet, siger de. Jeg siger ikke noget. Jeg sælger det bare.",
    shop: ["silver_ring", "silver_earring", "silver_amulet", "bone_mask", "copper_ring", "copper_earring"],
  },
  {
    id: "torkil", name: "Torkil", title: "Kok og proviantmester", model: "priest", ...VALLEY,
    equipment: { chest: "simple_shirt", legs: "cloth_trousers" },
    ...inCamp(-5.6, -5, 1, 0.5),
    greeting: "Gryden er altid varm. Hvad der er i den, skifter. Tag en drik med på vejen, og en fakkel, for her er der langt mellem lygterne.",
    shop: ["minor_potion", "potion", "torch", "pitch_rag", "firewood"],
  },
  {
    id: "ulrik", name: "Ulrik", title: "Karavanevagt", model: "knight", guard: "caravan_guard", ...VALLEY,
    equipment: { mainHand: "steel_sword", offHand: "badge_shield", chest: "chainmail", legs: "leather_leggings", head: "knight_helmet" },
    ...inCamp(3.4, -28, -0.3, -1),
    greeting: "Følger du vejen mod vest, når du Floddal, før støvlerne er slidt op. Mod nordøst ender den ved skredet. Herinde trækker ingen våben, og det gælder også dig.",
  },
];

const look = (sex: "male" | "female", seed: number, more: Partial<Appearance>): Appearance => ({ ...randomAppearance(sex, seed), ...more });
/** Ansigterne (se NPC_LOOKS i floddalNpcs.ts). */
export const TRADE_CAMP_LOOKS: Readonly<Record<string, Appearance>> = {
  yrsa: look("female", 41, { hair: "hestehale", hairColor: "#8d8d8d", age: 0.7 }),
  halvdan: look("male", 42, { hair: "skilning", beard: "fuld", hairColor: "#7d3b1e", age: 0.4 }),
  signe: look("female", 43, { hair: "knolde", hairColor: "#17120f", age: 0.3 }),
  ragna: look("female", 44, { hair: "langt", hairColor: "#d3a861", age: 0.5 }),
  torkil: look("male", 45, { hair: "ingen", beard: "moustache", hairColor: "#6b4423", age: 0.6 }),
  ulrik: look("male", 46, { hair: "karse", beard: "stubbe", hairColor: "#a06a35" }),
};
