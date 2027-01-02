import type { CharacterModel } from "../constants";
import { ARMOR_TYPES, addFamily, armorClasses, type ArmorSlot, type ArmorType } from "./armorTypes";
import type { ItemDef, ItemSlot, ItemStats, Rarity } from "./items";
import type { ModelFamily, ModelType } from "./itemModels";

/**
 * Arsenalet (6.188): fire hele sæt udstyr til niveau 16, 22, 26 og 30, så alle klasser har våben, skjold, rustning og
 * smykker at gå efter hele vejen til niveau 30. Tallene følger kurven for det udstyr, der fandtes i forvejen.
 * Hvor tingene falder, står i ARSENAL_LOOT; rækkerne i databasen er lagt af migration 48.
 */

const KNIGHT = ["knight"] as const;
const BARBARIAN = ["barbarian"] as const;
const ROGUE = ["rogue"] as const;
const PRIEST = ["priest"] as const;
const CASTERS = ["mage", "priest"] as const;
const SHIELD_USERS = ["knight", "barbarian"] as const;

type WeaponType = Exclude<ModelType, "helm" | "hood" | "hat">;
type Weight = ArmorType;
type JewelSlot = "back" | "face" | "neck" | "ear" | "finger";
type Look = { color: string; trim: string; styles: Partial<Record<ArmorSlot, string>> };
/** Navn, evt. med en beskrivelse. */
type Name = string | readonly [name: string, description: string];

interface Tier {
  family: ModelFamily;
  level: number;
  rarity: Rarity;
  /** Kraft på enhånds- og tohåndsvåben, og det, et våben (dolk, økse) eller en bog i venstre hånd giver. */
  one: number;
  two: number;
  off: number;
  /** Klassens vigtigste attribut på et våben. */
  attr: number;
  /** Rustning i forhold til sættet på niveau 22. */
  armor: number;
  weapons: Partial<Record<WeaponType, Name>>;
  /** Hvem rustningen hører til, fx "Frostridderens". */
  owners: Record<Weight, string>;
  /** Det, magikerne og præsterne har på hovedet. */
  hat: string;
  looks: Record<Weight, Look>;
  /** Smykker, maske og kappe: til dem, der slår, og dem, der kaster formularer. */
  jewels: Partial<Record<JewelSlot, { might?: Name; mind?: Name; color: string }>>;
}

export const ARSENAL_TIERS: readonly Tier[] = [
  {
    family: "orc", level: 16, rarity: "uncommon", one: 27, two: 36, off: 10, attr: 4, armor: 0.7,
    weapons: {
      sword: "Jernborghugger", greatsword: "Portknuser", spear: "Tårnvagtens spyd", axe: "Jernborgøkse", axe_offhand: "Modhugger", greataxe: "Voldbryder", knife: "Halsjern", knife_offhand: "Tanddolk",
      crossbow: "Murskyttens armbrøst", bow: "Benbue", wand: "Kranietryllestav", scepter: "Kraniescepter", staff: "Hornstav", spellbook: "Sejdmandens galderbog", shield: "Jernborgskjold",
    },
    owners: { plate: "Jernborgens", leather: "Ulverytterens", cloth: "Sejdmandens", bone: "Kraniebærerens", mail: "Ulvevagtens" },
    hat: "krone",
    looks: {
      plate: { color: "#57504a", trim: "#7c4a30", styles: { chest: "pladebrynje", legs: "pladeben", shoulders: "pigskuldre", waist: "kampbaelte" } },
      leather: { color: "#4f3726", trim: "#8a7a5c", styles: { shoulders: "pelskrave", feet: "pelsstoevler" } },
      bone: { color: "#cabd9a", trim: "#5a3a28", styles: { chest: "pladebrynje", legs: "pladeben", shoulders: "pigskuldre", arms: "pladebracers", waist: "kampbaelte", feet: "pelsstoevler" } },
      mail: { color: "#6a645c", trim: "#7c4a30", styles: { chest: "ringbrynje", legs: "ringbukser", shoulders: "laederskuldre", arms: "pladebracers" } },
      cloth: { color: "#6a2a22", trim: "#b8a884", styles: {} },
    },
    jewels: {
      back: { might: "Karavanerøverens kappe", color: "#5a2a22" },
      face: { might: "Orkemaske af jern", color: "#4a4038" },
      neck: { might: "Kæde af stødtænder", mind: "Amulet af knogle", color: "#cfc4a6" },
      ear: { might: "Jernring til øret", mind: "Fjer i sølvtråd", color: "#8a8276" },
      finger: { might: "Nævering", mind: "Trommeslagerens ring", color: "#6e6458" },
    },
  },
  {
    family: "rime", level: 22, rarity: "rare", one: 38, two: 48, off: 14, attr: 7, armor: 1,
    // Armbrøst, dolk til venstre hånd, stav, scepter, bog og skjold fandtes allerede på niveau 20-22 (6.87).
    weapons: {
      sword: "Rimklinge", greatsword: "Nordlysklinge", spear: "Istapspyd", axe: "Rimøkse", axe_offhand: "Frostbid", greataxe: "Bræbryder", knife: "Vinterdolk", bow: "Nordvindsbue", wand: "Rimtryllestav",
    },
    owners: { plate: "Frostridderens", leather: "Snejægerens", cloth: "Rimvæverens", bone: "Isbjørnens", mail: "Nordvagtens" },
    hat: "diadem",
    looks: {
      plate: { color: "#b4c2d0", trim: "#e8eef4", styles: { chest: "pladebrynje", legs: "pladeben", shoulders: "pladeskuldre", arms: "pladebracers" } },
      leather: { color: "#a3937c", trim: "#5d7388", styles: { shoulders: "pelskrave", feet: "pelsstoevler" } },
      bone: { color: "#dfe2dc", trim: "#5d7388", styles: { chest: "pladebrynje", legs: "pladeben", shoulders: "pigskuldre", arms: "pladebracers", waist: "kampbaelte", feet: "pelsstoevler" } },
      mail: { color: "#a8b8c8", trim: "#4a6c96", styles: { chest: "ringbrynje", legs: "ringbukser", shoulders: "laederskuldre", arms: "pladebracers" } },
      cloth: { color: "#4a6c96", trim: "#dfe8f2", styles: {} },
    },
    jewels: {
      back: { might: "Kappe af isbjørn", mind: "Snefaldskappen", color: "#dfe4ea" },
      ear: { might: "Istap i sølv", mind: "Lysvogterens ørering", color: "#9cc4e0" },
      finger: { mind: "Ring af alfesølv", color: "#dfe4ea" },
    },
  },
  {
    family: "giant", level: 26, rarity: "rare", one: 47, two: 58, off: 18, attr: 8, armor: 1.2,
    weapons: {
      sword: "Jættesværd", greatsword: "Bautaklinge", spear: "Jættespyd", axe: "Runeøkse", axe_offhand: "Runeklo", greataxe: "Stenhammerøkse", knife: "Runedolk", knife_offhand: "Runebrod",
      crossbow: "Runearmbrøst", bow: "Jættebue", wand: "Runetryllestav", scepter: "Runescepter", staff: "Bautastav", spellbook: "Stentavlen", shield: "Jætteskjold",
    },
    owners: { plate: "Jættevogterens", leather: "Jættejægerens", cloth: "Runeristerens", bone: "Gravhøjens", mail: "Bautavagtens" },
    hat: "hat",
    looks: {
      plate: { color: "#616e76", trim: "#8f5f34", styles: { chest: "pladebrynje", legs: "pladeben", shoulders: "pelskrave", arms: "pladearme", waist: "kampbaelte" } },
      leather: { color: "#4c3b29", trim: "#8f5f34", styles: { shoulders: "pelskrave", waist: "kampbaelte" } },
      bone: { color: "#c0b598", trim: "#8f5f34", styles: { chest: "pladebrynje", legs: "pladeben", shoulders: "pigskuldre", arms: "pladebracers", waist: "kampbaelte", feet: "pelsstoevler" } },
      mail: { color: "#6e7a80", trim: "#8f5f34", styles: { chest: "ringbrynje", legs: "ringbukser", shoulders: "laederskuldre", arms: "pladebracers" } },
      cloth: { color: "#434e33", trim: "#8f5f34", styles: {} },
    },
    jewels: {
      back: { might: "Kappe fra gravhøjen", mind: "Runeristerens slag", color: "#434e33" },
      face: { might: "Dødningemaske", mind: "Seerens slør", color: "#6e7a72" },
      neck: { might: "Jættens halsring", mind: "Runesten i snor", color: "#8f5f34" },
      ear: { might: "Bronzekrog", mind: "Hviskende skærv", color: "#8f5f34" },
      finger: { might: "Jættens lillefingerring", mind: "Ring med lysende rune", color: "#5fae96" },
    },
  },
  {
    family: "blood", level: 30, rarity: "epic", one: 62, two: 75, off: 26, attr: 10, armor: 1.5,
    weapons: {
      sword: ["Nattergal", "Den synger, når den trækkes. Ingen har hørt den to gange."],
      greatsword: ["Slægtens Flamme", "Klingen bugter sig som en ild, der ikke varmer."],
      spear: ["Aftenrøde", "Tre spidser. Den midterste er altid våd."],
      axe: ["Rødtand", "Den hugger dybere, hvis den har ventet længe."],
      axe_offhand: ["Blodtand", "Rødtands bror. De kan ikke lide at blive skilt."],
      greataxe: ["Vrads Vrede", "Han svang den kun én gang. Det var nok."],
      knife: ["Kyssets Brod", "Man mærker den først bagefter."],
      knife_offhand: ["Svigerdatteren", "Den kom ind i slægten bagfra."],
      crossbow: ["Vingeslag", "Strengen er så stille som en flagermus."],
      bow: ["Månemørke", "Pilen ses først, når den er fremme."],
      wand: ["Hjerteslag", "Rubinen banker. Langsomt, men den banker."],
      scepter: ["Slægtens Nåde", "Den blev holdt over dem, der skulle have lov at leve."],
      staff: ["Halvmånens Vogter", "Stenen svæver. Den har aldrig rørt metallet."],
      spellbook: ["Blodets Bog", "Hver side er skrevet af en, der fortrød."],
      shield: ["Dragevingen", "Smedet af den rustning, dragen ikke brændte."],
    },
    owners: { plate: "Nattefyrstens", leather: "Blodjægerens", cloth: "Blodsangerens", bone: "Benhusets", mail: "Aftenvagtens" },
    hat: "spidse hat",
    looks: {
      plate: { color: "#2e282c", trim: "#c0913e", styles: { chest: "pladebrynje", legs: "pladeben", shoulders: "pigskuldre", arms: "pladearme", waist: "kampbaelte" } },
      leather: { color: "#2a2021", trim: "#8a1e24", styles: { shoulders: "pigskuldre", waist: "kampbaelte" } },
      bone: { color: "#b0a296", trim: "#8a1e24", styles: { chest: "pladebrynje", legs: "pladeben", shoulders: "pigskuldre", arms: "pladebracers", waist: "kampbaelte", feet: "pelsstoevler" } },
      mail: { color: "#4a4448", trim: "#c0913e", styles: { chest: "ringbrynje", legs: "ringbukser", shoulders: "laederskuldre", arms: "pladebracers" } },
      cloth: { color: "#561219", trim: "#c0913e", styles: { waist: "skaerf" } },
    },
    jewels: {
      back: { might: ["Nattens Vinger", "Den folder sig selv sammen."], mind: ["Det Røde Liglagen", "Foret er varmt som hud."], color: "#561219" },
      face: { might: ["Fyrstens Ansigt", "Den smiler lidt mere, end du gør."], mind: ["Enkens Slør", "Bag det kan man se dem, der er væk."], color: "#2e282c" },
      neck: { might: ["Slægtens Lænke", "Hvert led bærer et navn. Det sidste er blankt."], mind: ["Hjertekammeret", "Medaljonen er tom, men den er ikke let."], color: "#c0913e" },
      ear: { might: ["Dråben", "Den falder aldrig."], mind: ["Nattens Stemme", "Den kender dit navn."], color: "#8a1e24" },
      finger: { might: ["Fyrstens Ed", "Den kan kun tages af, når den selv vil."], mind: ["Rubinøjet", "Det blinker, når du ikke ser på det."], color: "#8a1e24" },
    },
  },
];

const ARMOR_NAMES: Record<Weight, Record<ArmorSlot, string>> = {
  plate: { head: "hjelm", chest: "brynje", legs: "benskinner", shoulders: "skulderplader", arms: "armskinner", hands: "jernhandsker", waist: "krigsbælte", feet: "jernstøvler" },
  leather: { head: "hætte", chest: "vest", legs: "bukser", shoulders: "pelskrave", arms: "armlæder", hands: "handsker", waist: "bælte", feet: "støvler" },
  cloth: { head: "hat", chest: "kåbe", legs: "stofbukser", shoulders: "skulderslag", arms: "armbind", hands: "stofhandsker", waist: "skærf", feet: "sko" },
  bone: { head: "kraniehjelm", chest: "knoglebrynje", legs: "knoglebenskinner", shoulders: "knogleskuldre", arms: "knoglearmskinner", hands: "knoglehandsker", waist: "knoglebælte", feet: "knoglestøvler" },
  mail: { head: "nakkehjelm", chest: "ringbrynje", legs: "ringbukser", shoulders: "ringskuldre", arms: "ringærmer", hands: "ringhandsker", waist: "ringbælte", feet: "ringstøvler" },
};
const HEAD_MODEL: Record<Weight, ModelType> = { plate: "helm", mail: "helm", bone: "helm", leather: "hood", cloth: "hat" };

/** Sættet på niveau 22; de andre trin ganges med `armor`. */
const ARMOR_STATS: Record<Weight, Record<ArmorSlot, Partial<ItemStats>>> = {
  plate: {
    head: { armor: 22, health: 42, str: 4, res: 4 }, chest: { armor: 35, health: 58, str: 5, res: 5 }, legs: { armor: 25, health: 42, str: 4, res: 3 }, shoulders: { armor: 12, health: 20, str: 2, res: 2 },
    arms: { armor: 9, health: 12, str: 3 }, hands: { armor: 8, power: 4, health: 12, str: 3 }, waist: { armor: 8, health: 20, res: 3 }, feet: { armor: 8, health: 16, res: 2, str: 1 },
  },
  mail: {
    head: { armor: 19, power: 3, health: 40, agi: 4, str: 3 }, chest: { armor: 30, power: 4, health: 55, agi: 5, str: 4 }, legs: { armor: 22, power: 3, health: 40, agi: 3, str: 3 }, shoulders: { armor: 10, power: 1, health: 19, agi: 2, str: 1 },
    arms: { armor: 8, power: 1, health: 11, agi: 2, str: 1 }, hands: { armor: 7, power: 4, health: 11, agi: 2, str: 1 }, waist: { armor: 7, health: 19, agi: 2, str: 1 }, feet: { armor: 7, health: 15, agi: 3 },
  },
  bone: {
    head: { armor: 16, power: 5, health: 36, wis: 4, agi: 3 }, chest: { armor: 25, power: 7, health: 52, wis: 5, agi: 4 }, legs: { armor: 18, power: 4, health: 38, wis: 3, agi: 3 }, shoulders: { armor: 8, power: 2, health: 18, wis: 2, agi: 1 },
    arms: { armor: 7, power: 2, health: 10, wis: 2, agi: 1 }, hands: { armor: 6, power: 4, health: 11, wis: 2, agi: 1 }, waist: { armor: 6, health: 18, wis: 2, agi: 1 }, feet: { armor: 6, health: 14, wis: 2, agi: 1 },
  },
  leather: {
    head: { armor: 13, power: 7, health: 34, agi: 4, str: 3 }, chest: { armor: 21, power: 8, health: 48, agi: 4, str: 4 }, legs: { armor: 15, power: 5, health: 36, agi: 3, str: 3 }, shoulders: { armor: 7, power: 2, health: 16, agi: 2, str: 1 },
    arms: { armor: 6, power: 2, health: 9, agi: 2, str: 1 }, hands: { armor: 5, power: 4, health: 10, agi: 2, str: 1 }, waist: { armor: 5, health: 16, agi: 2, str: 1 }, feet: { armor: 5, health: 13, agi: 3 },
  },
  cloth: {
    head: { armor: 10, power: 9, health: 28, int: 4, wis: 4 }, chest: { armor: 14, power: 12, health: 42, int: 5, wis: 5 }, legs: { armor: 11, power: 7, health: 30, int: 3, wis: 3 }, shoulders: { armor: 5, power: 3, health: 14, int: 2, wis: 2 },
    arms: { armor: 4, power: 3, health: 8, int: 2, wis: 1 }, hands: { armor: 4, power: 4, health: 9, int: 2, wis: 1 }, waist: { armor: 4, power: 2, health: 14, int: 1, wis: 2 }, feet: { armor: 4, health: 12, int: 1, wis: 2 },
  },
};

const JEWEL_STATS: Record<JewelSlot, { might: Partial<ItemStats>; mind: Partial<ItemStats> }> = {
  back: { might: { armor: 9, health: 26, str: 2, agi: 2 }, mind: { armor: 7, power: 3, health: 22, int: 2, wis: 2 } },
  face: { might: { armor: 7, power: 3, health: 12, str: 2, agi: 2 }, mind: { armor: 5, power: 4, health: 10, int: 2, wis: 2 } },
  neck: { might: { power: 5, health: 20, str: 3, agi: 2 }, mind: { power: 5, health: 16, int: 3, wis: 3 } },
  ear: { might: { power: 3, str: 3, agi: 3 }, mind: { power: 3, int: 3, wis: 3 } },
  finger: { might: { power: 6, health: 8, str: 2, agi: 2 }, mind: { power: 6, health: 6, int: 2, wis: 2 } },
};

const PRICE: Record<Rarity, number> = { common: 3, uncommon: 6, rare: 10, epic: 14.5 };
const PRICE_OF: Partial<Record<ItemSlot, number>> = { chest: 1.05, mainHand: 1, offHand: 0.9, head: 0.9, legs: 0.85, back: 0.9, neck: 0.85, finger: 0.85 };

const split = (name: Name): Pick<ItemDef, "name" | "description"> => (typeof name === "string" ? { name } : { name: name[0], description: name[1] });
const scaled = (stats: Partial<ItemStats>, by: number): Partial<ItemStats> =>
  Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, Math.max(1, Math.round(v! * by))]));

function weaponStats(type: WeaponType, t: Tier): Partial<ItemStats> {
  const hp = Math.round(t.one * 0.38), a = t.attr;
  switch (type) {
    case "sword":
    case "axe":
      return { power: t.one, health: hp, str: a };
    case "greatsword":
    case "spear":
    case "greataxe":
      return { power: t.two, health: Math.round(t.two * 0.42), str: a + 1 };
    case "knife":
    case "crossbow":
      return { power: t.one, health: Math.round(hp * 0.8), agi: a };
    case "bow":
      return { power: t.two, health: hp, agi: a + 1 };
    case "wand":
      return { power: t.one, int: a, wis: Math.round(a * 0.6) };
    case "scepter":
      return { power: t.one, health: hp, wis: a };
    case "staff":
      return { power: t.two, int: a, wis: Math.round(a * 0.75) };
    case "axe_offhand":
      return { power: t.off, health: Math.round(hp * 0.5), str: Math.round(a * 0.6) };
    case "knife_offhand":
      return { power: t.off, agi: Math.round(a * 0.65) };
    case "spellbook":
      return { power: t.off, health: Math.round(t.off * 1.35), int: Math.round(a * 0.5), wis: Math.round(a * 0.5) };
    case "shield":
      return { armor: Math.round(25 * t.armor), health: Math.round(34 * t.armor), str: Math.round(2 * t.armor), res: Math.round(4 * t.armor) };
  }
}

const WEAPON_CLASSES: Record<WeaponType, readonly CharacterModel[]> = {
  sword: KNIGHT, greatsword: KNIGHT, spear: KNIGHT, axe: BARBARIAN, axe_offhand: BARBARIAN, greataxe: BARBARIAN, knife: ROGUE, knife_offhand: ROGUE,
  crossbow: ROGUE, bow: ROGUE, wand: CASTERS, scepter: PRIEST, staff: CASTERS, spellbook: CASTERS, shield: SHIELD_USERS,
};
const TWO_HANDED: ReadonlySet<WeaponType> = new Set<WeaponType>(["greatsword", "spear", "greataxe", "bow", "staff"]);
const OFF_HAND: ReadonlySet<WeaponType> = new Set<WeaponType>(["axe_offhand", "knife_offhand", "spellbook", "shield"]);
const HINTS: Partial<Record<WeaponType, string>> = { bow: "Skyder kun på afstand.", spear: "Længere rækkevidde end et sværd." };

function itemsOf(t: Tier): ItemDef[] {
  const base = (slot: ItemSlot): Pick<ItemDef, "kind" | "stack" | "level" | "rarity" | "slot" | "value"> => ({
    kind: "equipment", stack: 1, level: t.level, rarity: t.rarity, slot, value: Math.round(t.level * PRICE[t.rarity] * (PRICE_OF[slot] ?? 0.65)),
  });
  const weapons = (Object.entries(t.weapons) as Array<[WeaponType, Name]>).map(([type, name]): ItemDef => ({
    id: `${t.family}set_${type}`, ...base(OFF_HAND.has(type) ? "offHand" : "mainHand"), ...(HINTS[type] && { description: HINTS[type] }), ...split(name),
    ...(TWO_HANDED.has(type) && { twoHanded: true }), classes: WEAPON_CLASSES[type], stats: weaponStats(type, t), visual: { model: `${t.family}_${type}` },
  }));
  const armor = (Object.keys(ARMOR_NAMES) as Weight[]).flatMap((w) =>
    (Object.keys(ARMOR_NAMES[w]) as ArmorSlot[]).map((slot): ItemDef => {
      const look = t.looks[w];
      return {
        id: `${t.family}set_${w}_${slot}`, name: `${t.owners[w]} ${w === "cloth" && slot === "head" ? t.hat : ARMOR_NAMES[w][slot]}`, ...base(slot), armorType: w, ...armorClasses(w), stats: scaled(ARMOR_STATS[w][slot], t.armor),
        visual: slot === "head" ? { model: `${t.family}_${HEAD_MODEL[w]}` } : { tint: look.color, trim: look.trim, ...(look.styles[slot] && { style: look.styles[slot] }) },
      };
    }),
  );
  for (const slot of Object.keys(ARMOR_NAMES.plate)) addFamily(Object.fromEntries(ARMOR_TYPES.map((w) => [w, `${t.family}set_${w}_${slot}`])));
  const jewels = (Object.entries(t.jewels) as Array<[JewelSlot, { might?: Name; mind?: Name; color: string }]>).flatMap(([slot, j]) =>
    (["might", "mind"] as const).flatMap((kind): ItemDef[] =>
      j[kind] ? [{ id: `${t.family}set_${slot}_${kind}`, ...split(j[kind]!), ...base(slot), stats: scaled(JEWEL_STATS[slot][kind], t.armor), visual: { tint: j.color } }] : [],
    ),
  );
  return [...weapons, ...armor, ...jewels];
}

const BY_FAMILY = new Map(ARSENAL_TIERS.map((t) => [t.family, itemsOf(t)] as const));
export const ARSENAL_ITEMS: readonly ItemDef[] = [...BY_FAMILY.values()].flat();

/**
 * Byttelinjerne: hvem der kan tabe noget fra hvert sæt. Der vælges mellem de ting, figurens klasse kan bruge, og
 * GEAR_LINE_FACTOR i loot.ts dæmper derefter chancen efter sjældenheden. De episke ting fra en boss følger bossLoot.ts.
 */
export const ARSENAL_LOOT: ReadonlyArray<{ family: ModelFamily; chance: number; kinds: readonly string[] }> = [
  { family: "orc", chance: 0.08, kinds: ["orc_archer", "orc_ironguard", "orc_bloodshaman", "orc_champion"] },
  { family: "orc", chance: 0.6, kinds: ["rare_orc_archer", "rare_orc_ironguard", "rare_orc_bloodshaman", "rare_orc_champion", "orc_lieutenant", "orc_smith", "orc_matriarch"] },
  { family: "rime", chance: 0.06, kinds: ["frostalf_rimemage", "frostalf_tidemage", "frostalf_lightwarden", "frostalf_judge", "frost_spirit", "snowstorm_spirit"] },
  { family: "rime", chance: 0.6, kinds: ["rare_frost_spirit", "rare_frost_bear", "frostalf_warden"] },
  { family: "giant", chance: 0.06, kinds: ["ghoul", "bone_warden", "bone_choir", "kin_knight"] },
  { family: "giant", chance: 0.6, kinds: ["giant_wraith", "ossuary_colossus", "renfield_thrall"] },
  { family: "blood", chance: 0.03, kinds: ["kin_knight"] },
  { family: "blood", chance: 0.5, kinds: ["the_warden", "ossuary_colossus", "progenitor"] },
];

/** Linjerne for ét monster, til startdata. */
export const arsenalLoot = (kind: string): Array<{ items: readonly string[]; chance: number }> =>
  ARSENAL_LOOT.filter((l) => l.kinds.includes(kind)).map((l) => ({ items: BY_FAMILY.get(l.family)!.map((i) => i.id), chance: l.chance }));

const IDS = new Set(ARSENAL_ITEMS.map((i) => i.id));
/** Hører genstanden til et af sættene? Spilmesteren får dem ikke på sin liste: de skal findes, ikke foræres. */
export const isArsenalItem = (id: string) => IDS.has(id);
