import type { CharacterModel } from "../constants";
import type { Equipment } from "../items/inventory";
import { armorFamily } from "../items/armorTypes";
import { ITEMS, versionsFor, type ItemId } from "../items/items";
import { SILVER } from "../coins";
import { REFUSE_BELOW, type FactionId } from "../factions";
import type { ZoneId } from "../world/zones";
import { meets, type Progress, type Requirement } from "../progression";
import { charmDiscount } from "../combat/attributes";
import { VILLAGE, type VillageModel } from "../world/village";
import { HEDGE_CAMP } from "../world/wastes";
import { FLODDAL_NPCS } from "./floddalNpcs";
import { GOBLIN_NPCS } from "./goblinNpcs";
import { RAVEN_NPCS } from "./ravenNpcs";
import { TRADE_CAMP_NPCS } from "./tradeCampNpcs";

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
  /** Varer, der først kan købes, når kravene er opfyldt. */
  shopLocked?: ReadonlyArray<{ item: ItemId; requires: Requirement[] }>;
  /** Spilmesterens prisjustering af butikken (0,8-1,25; udeladt = ingen). Ganges på prisen, spilleren betaler. */
  priceFactor?: number;
  /** Træner: her træner og prøver man sine linjer. */
  trainer?: boolean;
  /** Bankør: giver adgang til kontoens bankboks. */
  bank?: boolean;
  /** Zonen NPC'en står i (standard: start). */
  zone?: ZoneId;
  /** NPC'ens fraktion: anseelsen bestemmer pris og om den vil tale (standard: Lindevang). */
  faction?: FactionId;
  /** NPC'en dukker først op (og kan først tales med), når kravene er opfyldt. */
  requires?: Requirement[];
  /**
   * Vagt (6.146): monstertypen (med MonsterTraits.guard), NPC'en kæmper som. Den angriber rivaler og fjendtlige væsner
   * i nærheden, kan falde og er på benene igen efter et minut.
   */
  guard?: string;
}

/** Et punkt `distance` meter foran døren på en bygning, `side` meter til højre. */
function inFrontOf(model: VillageModel, distance: number, side = 0) {
  const b = VILLAGE.find((p) => p.model === model);
  if (!b) throw new Error(`Landsbyen har ingen ${model}`);
  const fx = Math.sin(b.rotY);
  const fz = Math.cos(b.rotY);
  return { x: b.x + fx * distance - fz * side, z: b.z + fz * distance + fx * side, rotY: b.rotY };
}

/** Udstyr til de nye pladser, som Lindevangs handlende fører (migration 29 lægger dem i eksisterende butikker). */
export const GUNNAR_ACCESSORIES = ["padded_shoulders", "wool_cloak", "leather_bracers", "work_gloves", "leather_belt", "walking_boots"] as const;
export const BERTIL_ACCESSORIES = ["cloth_mask", "tooth_cord", "copper_earring", "copper_ring"] as const;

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
      ...GUNNAR_ACCESSORIES,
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
    shop: ["minor_potion", "potion", "cloth_pouch", "leather_pack", "hiker_pack", "adventurer_pack", "torch", "pitch_rag", "firewood", ...BERTIL_ACCESSORIES],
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
  {
    id: "eira",
    name: "Eira",
    title: "Kryptens arkivar",
    model: "mage",
    equipment: { mainHand: "bone_staff", head: "mage_hat" },
    ...inFrontOf("church", 4.4, -2.2),
    requires: [{ type: "quest", quest: "crypt_cleansing" }],
    greeting:
      "Du har været nede i krypten og kom op igen. Det er der få, der kan sige. Jeg har læst alt om den, og jeg ved, hvad der sidder inderst.",
    shop: ["potion"],
  },
  {
    id: "torvald",
    name: "Torvald",
    title: "Mestertræner",
    model: "knight",
    equipment: { mainHand: "steel_sword", chest: "chainmail", legs: "leather_leggings" },
    ...inFrontOf("tavern", 4.8, -3.2),
    greeting:
      "Når du har prøvet dig selv af nok gange, kan jeg vise dig en vej, der passer til dig. Kom til mig ved niveau 10 og vælg med omhu. Vil du senere ændre dig, koster det guld.",
    trainer: true,
  },
  // --- Husenes udsendinge i Lindevang (se HOUSE_ENVOYS i houses.ts) ---
  {
    id: "ser_vigdis",
    name: "Ser Vigdis",
    title: "Drageordenens herold",
    model: "knight",
    equipment: { mainHand: "steel_sword", offHand: "badge_shield", chest: "chainmail", legs: "leather_leggings" },
    ...inFrontOf("market", 4.9, 4.2),
    greeting: "Drageordenen søger dem, der kan stå imod ild. Er du en af dem, så sig det. Er du ikke, så bør du ikke stå her.",
  },
  {
    id: "mortimer",
    name: "Mortimer",
    title: "Vampyrfyrstens udsendte",
    model: "mage",
    equipment: { mainHand: "bone_staff", head: "mage_hat" },
    ...inFrontOf("market", 4.9, -4.2),
    greeting: "Vær ikke bange. Fyrsten tager kun dem, der beder om det. Evigt liv er en gave, ikke en straf, hvad folk end siger.",
  },
  {
    id: "serafine",
    name: "Serafine",
    title: "Lysets kamps hellige",
    model: "priest",
    equipment: { mainHand: "holy_rod", chest: "blessed_robe", legs: "cloth_trousers" },
    ...inFrontOf("church", 4.4, 4.4),
    greeting: "Lyset hviler på dem, der vælger det. Mørket vokser. Der er brug for enhver hånd, der vil holde det tilbage.",
  },
  {
    id: "snerle",
    name: "Snerle",
    title: "Tyvenes lavs mægler",
    model: "rogue",
    equipment: { head: "leather_cap", chest: "padded_vest", legs: "cloth_trousers", mainHand: "worn_knife" },
    ...inFrontOf("tavern", 4.8, 4.8),
    greeting: "Psst. Lavet lægger mærke til alt. Og Lavet betaler dem, der kan holde på en hemmelighed. Hvad kan du?",
  },
  // --- Hedevogterne i Askeheden ---
  {
    id: "hedda",
    name: "Hedda",
    title: "Hedevogternes anfører",
    model: "knight",
    equipment: { mainHand: "steel_sword", offHand: "badge_shield", chest: "chainmail", legs: "leather_leggings" },
    zone: "wastes",
    faction: "hedevogterne",
    guard: "heath_guard",
    x: HEDGE_CAMP.x + 1.5,
    z: HEDGE_CAMP.z + 5.5,
    rotY: Math.PI,
    greeting:
      "Du kom igennem passet i live. Det er mere, end de fleste kan sige. Vi holder vagt her, så Askefyrstens horde ikke vælter ned i dalen. Hjælper du os, glemmer vi det ikke.",
  },
  {
    id: "rolf",
    name: "Rolf",
    title: "Hedevogternes jæger",
    model: "rogue",
    equipment: { head: "leather_cap", chest: "padded_vest", legs: "cloth_trousers" },
    zone: "wastes",
    faction: "hedevogterne",
    x: HEDGE_CAMP.x - 6,
    z: HEDGE_CAMP.z + 1,
    rotY: Math.PI * 0.5,
    greeting: "Stille. Skytterne derude hører en stikkende nål falde. Vil du have varer, så prisen følger, hvad vi to har mellem os.",
    shop: ["minor_potion", "potion"],
    shopLocked: [
      { item: "wight_helm", requires: [{ type: "faction", faction: "hedevogterne", min: 500 }] },
      { item: "wight_mail", requires: [{ type: "faction", faction: "hedevogterne", min: 500 }] },
      { item: "wight_greaves", requires: [{ type: "faction", faction: "hedevogterne", min: 500 }] },
    ],
  },
  {
    id: "sigrun",
    name: "Sigrun",
    title: "Hedevogternes lærde",
    model: "priest",
    equipment: { mainHand: "holy_rod", offHand: "spellbook", chest: "blessed_robe", legs: "cloth_trousers" },
    zone: "wastes",
    faction: "hedevogterne",
    x: HEDGE_CAMP.x + 6.5,
    z: HEDGE_CAMP.z - 2,
    rotY: -Math.PI * 0.5,
    greeting: "Nekromanterne trækker på noget gammelt og dybt. Jeg har brug for en, der tør komme tæt på det.",
  },
  // --- Slottet (stueetagen): Hedevogternes to overlevende i Portbygningen, bag faldgitteret ---
  {
    id: "aksel",
    name: "Aksel",
    title: "Hedevogternes spejder",
    model: "rogue",
    equipment: { head: "leather_cap", chest: "padded_vest", legs: "leather_leggings", mainHand: "sharp_knife" },
    zone: "castle_ground",
    faction: "hedevogterne",
    x: -3.5,
    z: -69,
    rotY: Math.PI,
    greeting: "Ssh! Tal sagte. Jeg kom ind sammen med tre andre, og nu er jeg alene. Vagterne her går i faste runder, og de lugter blod på tyve skridt. Vil du have noget at drikke eller noget at gøre, så sig til.",
    shop: ["minor_potion", "potion"],
    shopLocked: [{ item: "blood_flask", requires: [{ type: "faction", faction: "hedevogterne", min: 300 }] }],
  },
  {
    id: "anselm",
    name: "Frater Anselm",
    title: "Kapellets sidste præst",
    model: "priest",
    equipment: { mainHand: "holy_rod", offHand: "spellbook", chest: "blessed_robe", legs: "cloth_trousers" },
    zone: "castle_ground",
    faction: "hedevogterne",
    x: 3.5,
    z: -69,
    rotY: Math.PI,
    greeting: "Jeg har tjent i dette slots kapel, siden fyrstens far var ung. Jeg kunne ikke redde dem, men jeg kan kende dem, og jeg ved, hvor hans folk gemmer det, de er bange for. Hjælp mig, og jeg viser dig vejen.",
  },
  // --- Fangekælderen (6.98): Aksels bror i celle N4 og galningen i Renfields hospital ---
  {
    id: "ebbe",
    name: "Ebbe",
    title: "Hedevogter, fange",
    model: "rogue",
    equipment: { legs: "cloth_trousers" },
    zone: "castle_dungeon",
    faction: "hedevogterne",
    x: -3,
    z: -15,
    rotY: Math.PI,
    greeting:
      "Er du ægte? Sig noget. Jeg har talt med væggen i tre uger, og den er begyndt at svare. Aksel sendte dig, ikke? Så er han i live. Godt. Så hør efter: det er ikke fyrsten, der er det farligste hernede. Det er det, han har lagt i krypten under os.",
  },
  {
    id: "renfield",
    name: "Renfield",
    title: "Galning",
    model: "mage",
    equipment: { legs: "cloth_trousers" },
    zone: "castle_dungeon",
    x: 64,
    z: -4,
    rotY: Math.PI / 2,
    greeting:
      "Fluer! Har du fluer? Nej. Nej, selvfølgelig ikke. Mesteren siger, at liv er liv, og små liv bliver til store. Han taler til mig gennem stenene om natten. Ikke fyrsten. Den anden. Den gamle.",
  },
  // --- Frostplateauet: frostalferne i Alfelunden (6.87). De er neutrale; vrede alfer taler ikke og handler ikke. ---
  {
    id: "ylvara",
    name: "Ylvara Rimstjerne",
    title: "Frostalfernes præstinde",
    model: "priest",
    equipment: { mainHand: "aurora_scepter", chest: "rimeweave_robe", legs: "rimeweave_leggings" },
    zone: "frost",
    faction: "frostalferne",
    x: -57.5,
    z: -41.5,
    rotY: -2.4,
    greeting:
      "Du har varme i blodet, fremmede. Det er sjældent heroppe. Frosten vågner, og ånderne bliver flere for hver vinter. Hvis du vil hjælpe os, vil vi huske det. Hvis du løfter hånden mod mit folk, vil vi huske det længere.",
  },
  {
    id: "thalion",
    name: "Thalion Isvæver",
    title: "Runernes vogter",
    model: "mage",
    equipment: { mainHand: "aurora_staff", head: "rimeweave_hood", chest: "rimeweave_robe" },
    zone: "frost",
    faction: "frostalferne",
    x: -66,
    z: -33.5,
    rotY: 2.3,
    greeting:
      "Stenene derude er ikke vores. Kæmperne rejste dem, før frosten kom. Vi holder runerne vågne, så kulden ikke får det hele. Har du øjne for sten, kan jeg bruge dig.",
  },
  {
    id: "eirlin",
    name: "Eirlin",
    title: "Alfernes byttekone",
    model: "rogue",
    equipment: { head: "rimeweave_hood", chest: "padded_vest", legs: "rimeweave_leggings" },
    zone: "frost",
    faction: "frostalferne",
    x: -58.5,
    z: -34,
    rotY: -2.9,
    greeting: "Skind, takker og essens køber jeg. Te og varmt tøj sælger jeg. Det bedste er ikke til salg; det syr jeg til venner af lunden.",
    shop: ["pine_tea", "potion", "rimeweave_hood", "rimeweave_leggings", "bearhide_cap", "bearhide_leggings", "rime_tome"],
  },
  // --- Floddal i Dalen: startzonen (6.139) ---
  ...FLODDAL_NPCS,
  // --- Karavanepladsen ved flodvejen (6.141) ---
  ...TRADE_CAMP_NPCS,
  ...GOBLIN_NPCS,
  // --- Skovbrynet i Ravneskoven (6.197) ---
  ...RAVEN_NPCS,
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
 * `value` er den samlede værdi i sølv (værdi × antal), så afrundingen sker én gang; priserne er i kobber (coins.ts).
 * Handlende giver det halve af værdien (6.165).
 */
export const buyPrice = (value: number, charm = 0) => Math.max(1, Math.round(value * SILVER * 4 * (1 - charmDiscount(charm))));
export const sellPrice = (value: number, charm = 0) => Math.max(0, Math.floor(value * SILVER * 0.5 * (1 + charmDiscount(charm))));

/** Udstyr til salg er højst usædvanligt (6.165): det sjældne og episke skal vindes, laves eller fortjenes. */
const forSale = (id: ItemId): boolean => {
  const def = ITEMS[id];
  return !def || def.kind !== "equipment" || def.rarity === "common" || def.rarity === "uncommon";
};

/** Er NPC'en dukket op for denne spiller? */
export const npcAvailable = (npc: NpcDef, p: Progress) => meets(npc.requires, p);

/** Alle varer hos en NPC med de krav, der skal opfyldes for at købe dem. Med `model` er rustningen i de typer, klassen bruger. */
export function shopEntries(npc: NpcDef, model?: CharacterModel): Array<{ item: ItemId; requires: Requirement[] }> {
  const all = [...(npc.shop ?? []).map((item) => ({ item, requires: [] as Requirement[] })), ...(npc.shopLocked ?? [])].filter((e) => forSale(e.item));
  if (!model) return all;
  const seen = new Set<ItemId>();
  return all.flatMap((e) => (armorFamily(e.item) ? versionsFor(e.item, model).map((item) => ({ ...e, item })) : [e])).filter((e) => !seen.has(e.item) && !!seen.add(e.item));
}

export const npcZone = (npc: NpcDef): ZoneId => npc.zone ?? "start";
export const npcFaction = (npc: NpcDef): FactionId => npc.faction ?? "lindevang";

/** Vil NPC'en tale med en, der har denne anseelse hos dens fraktion? */
export const npcWilling = (npc: NpcDef, p: Progress) => p.standing(npcFaction(npc)) > REFUSE_BELOW;
