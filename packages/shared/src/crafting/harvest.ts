import { baseKind, type MonsterDef } from "../combat/monsters";
import type { ItemId } from "../items/items";
import { addMaterial, type MaterialId, type Pouch, type RareId } from "./materials";

/**
 * Det, en fjende er værd for fagene (6.163). Det regnes ud, når den falder, og ligger ikke i byttetabellerne: så giver
 * også nye monstre og spilmesterens egne noget, og de gamle rækker i databasen skal ikke ændres.
 */
export type Family = "beast" | "vermin" | "serpent" | "crawler" | "undead" | "vampire" | "orc" | "goblin" | "fey" | "frost" | "folk" | "stone" | "shell" | "wood";
type Yield = readonly [MaterialId, chance: number, max: number];

export const FAMILIES: Record<Family, { yields: readonly Yield[]; rare: RareId }> = {
  beast: { rare: "wild_heart", yields: [["meat", 0.8, 2], ["hide", 0.6, 2], ["sinew", 0.3, 1], ["horn", 0.15, 1]] },
  vermin: { rare: "wild_heart", yields: [["hide", 0.4, 1], ["meat", 0.2, 1], ["sinew", 0.12, 1]] },
  serpent: { rare: "wild_heart", yields: [["venom", 0.55, 1], ["hide", 0.45, 1]] },
  crawler: { rare: "blood_stone", yields: [["silk", 0.6, 2], ["venom", 0.35, 1]] },
  undead: { rare: "grave_glow", yields: [["bone", 0.5, 2], ["aether", 0.3, 1], ["linen", 0.12, 1], ["silver", 0.05, 1]] },
  vampire: { rare: "blood_stone", yields: [["linen", 0.3, 2], ["silk", 0.15, 1], ["gold", 0.15, 1], ["ruby", 0.05, 1], ["aether", 0.25, 1]] },
  orc: { rare: "war_steel", yields: [["iron", 0.35, 2], ["hide", 0.25, 1], ["horn", 0.2, 1], ["gold", 0.08, 1], ["coal", 0.2, 2]] },
  goblin: { rare: "odd_luck", yields: [["copper", 0.3, 1], ["gold", 0.1, 1], ["linen", 0.2, 1], ["amber", 0.04, 1], ["quartz", 0.05, 1], ["salt", 0.15, 1]] },
  fey: { rare: "elf_tear", yields: [["aether", 0.55, 2], ["moonstone", 0.08, 1], ["amber", 0.07, 1], ["mushroom", 0.3, 2], ["moonflower", 0.15, 1]] },
  frost: { rare: "ever_rime", yields: [["aether", 0.6, 2], ["quartz", 0.2, 1], ["moonstone", 0.07, 1]] },
  folk: { rare: "odd_luck", yields: [["linen", 0.3, 1], ["thread", 0.25, 2], ["salt", 0.2, 1], ["gold", 0.09, 1], ["grain", 0.15, 1]] },
  stone: { rare: "blood_stone", yields: [["stone", 0.7, 2], ["garnet", 0.12, 1], ["ruby", 0.05, 1]] },
  // Strandens krabber og Ravneskovens dæmoner (6.201).
  shell: { rare: "wild_heart", yields: [["meat", 0.8, 2], ["salt", 0.4, 2], ["horn", 0.35, 1]] },
  wood: { rare: "elf_tear", yields: [["oak", 0.5, 2], ["pine", 0.4, 2], ["mushroom", 0.45, 2], ["amber", 0.12, 1], ["aether", 0.3, 1]] },
};

const BY_FACTION: Record<string, Family> = {
  kryptens_dode: "undead", askefyrstens_horde: "undead", de_rastlose: "undead", de_glemte: "undead", vampyrhoffet: "vampire", den_gamle_slaegt: "vampire",
  frostaanderne: "frost", frostalferne: "fey", nisserne: "fey", plateauets_dyr: "beast", dalens_dyr: "beast", jernkaeberne: "orc", goblinerne: "goblin", humbai: "goblin",
};
const BY_KIND: readonly [RegExp, Family][] = [
  [/(^|_)crab$/, "shell"], [/forest_demon/, "wood"], [/spider/, "crawler"], [/viper|leech/, "serpent"], [/(^|_)(rat|bat|hare)(_|$)|rat_king/, "vermin"], [/gargoyle/, "stone"],
  [/wisp|noekken|ellepige|nisse|_light$/, "fey"], [/goblin|barnas|humbai|^stray_/, "goblin"], [/^orc_/, "orc"], [/skeleton|bone|ghoul|ossuary|horror|barrow/, "undead"],
  [/bear|wolf|hound|elk|deer|stag|boar|tusker|sow/, "beast"],
];
/** Dyr med tyk pels giver pels i stedet for skind. */
const FURRY = /bear|wolf|hound|elk|badger/;
const HORNED = /stag|elk|boar|tusker/;

export function familyOf(def: Pick<MonsterDef, "kind" | "faction">): Family {
  const kind = baseKind(def.kind);
  if (/frost_wisp/.test(kind)) return "frost";
  return BY_KIND.find(([re]) => re.test(kind))?.[1] ?? BY_FACTION[def.faction] ?? "folk";
}

/** Chancen for det sjældne grundstof. Svage fjender langt under ens niveau har ikke noget at give. */
export function rareChance(def: Pick<MonsterDef, "level" | "elite" | "rare">, level: number): number {
  if (def.level < level - 9) return 0;
  return def.elite ? 0.3 : def.rare ? 0.22 : def.level >= 5 ? 0.008 : 0.003;
}

/** Det, én spiller tager med fra ét nedlagt monster. `luck` er 1, eller mere med heldet på sin side. */
export function harvest(def: Pick<MonsterDef, "kind" | "faction" | "level" | "elite" | "rare">, level: number, random: () => number, luck = 1): { haul: Pouch; rare: RareId | null } {
  const kind = baseKind(def.kind);
  const { yields, rare } = FAMILIES[familyOf(def)];
  const haul: Pouch = {};
  const more = def.elite ? 2 : def.rare ? 1 : 0;
  for (const [id, chance, max] of yields) {
    const real = id === "hide" && FURRY.test(kind) ? "pelt" : id;
    const odds = id === "horn" && HORNED.test(kind) ? 0.5 : chance;
    if (random() < Math.min(1, odds * luck + more * 0.2)) addMaterial(haul, real, 1 + Math.floor(random() * max) + (max > 1 ? more : 0));
  }
  const got = random() < rareChance(def, level) * luck ? rare : null;
  if (got) addMaterial(haul, got, 1);
  return { haul, rare: got };
}

/** Skrammel fra tasken, der kan skilles ad til fagene. */
export const SALVAGE: Readonly<Record<ItemId, Pouch>> = {
  deer_hide: { hide: 2 }, snake_skin: { hide: 1 }, bat_leather: { hide: 1 }, hare_pelt: { pelt: 1 }, wolf_pelt: { pelt: 2 }, werewolf_pelt: { pelt: 3 }, grey_pelt: { pelt: 3 }, bear_pelt: { pelt: 4 },
  boar_bristle: { thread: 1 }, boar_tusk: { horn: 1 }, antler_tine: { horn: 1 }, elk_antler: { horn: 2 }, bat_wing: { hide: 1, sinew: 1 }, spider_silk: { silk: 1 },
  viper_venom: { venom: 1 }, venison: { meat: 2 }, bone: { bone: 1 }, bone_dust: { bone: 1, aether: 1 }, dark_crystal: { aether: 1 }, wisp_glow: { aether: 1 }, badger_hair: { pelt: 1 }, wire_snare: { copper: 2 }, crumpled_invitation: { linen: 1 }, cold_spark: { aether: 1 },
  moon_dew: { moonstone: 1 }, church_silver: { silver: 1 }, barrow_silver: { silver: 2 }, orc_steel: { iron: 2 }, chain_link: { iron: 1 }, torture_tool: { iron: 3 }, gargoyle_shard: { stone: 2, garnet: 1 },
  blood_ruby: { ruby: 1 }, frost_essence: { aether: 2 }, rime_crystal: { quartz: 1, aether: 1 }, dried_blood: { aether: 1 }, goblin_loot: { copper: 2 }, nisse_button: { horn: 1 },
  shaman_fetish: { bone: 2, aether: 1 }, blood_fetish: { bone: 2, aether: 2 }, vampire_fang: { bone: 1 }, humbai_charm: { bone: 1, aether: 1 }, giant_rune_shard: { ever_rime: 1 },
};
