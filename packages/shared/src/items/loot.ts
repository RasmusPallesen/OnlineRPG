import { KILL_COIN_FACTOR, SILVER } from "../coins";
import type { CharacterModel } from "../constants";
import type { MonsterKind } from "../combat/monsters";
import { DEFAULT_MONSTERS } from "../combat/monsterSeed";
import type { Equipment, ItemStack } from "./inventory";
import type { Progress, Requirement } from "../progression";
import { meets } from "../progression";
import { armorFamily } from "./armorTypes";
import { ITEMS, versionGroups, versionsFor, type GearSlot, type ItemId, type Rarity } from "./items";
import { arsenalLoot } from "./arsenal";

/**
 * Personligt bytte: hver spiller, der var med til at dræbe et monster, får
 * sit eget guld, skrammel og drikke. Udstyr kommer derimod kun fra det,
 * monstret faktisk bar (se MONSTER_GEAR).
 */
export interface LootEntry {
  /** Én af disse vælges tilfældigt. */
  items: readonly ItemId[];
  chance: number;
  count?: readonly [number, number];
  /** Kun spillere, der opfylder kravene, kan få denne linje. */
  requires?: readonly Requirement[];
}

export interface LootTable {
  /** Fra og til, i sølv; monstret har KILL_COIN_FACTOR af det på sig. */
  gold: readonly [number, number];
  entries: readonly LootEntry[];
}

const DEFAULT_LOOT_TABLES_BASE: Readonly<Record<MonsterKind, LootTable>> = {
  skeleton_captain: {
    gold: [20, 40],
    entries: [
      { items: ["bone"], chance: 0.9, count: [2, 4] },
      { items: ["dark_crystal"], chance: 0.6, count: [1, 3] },
      { items: ["potion"], chance: 0.8, count: [1, 2] },
      { items: ["leather_pack", "hiker_pack"], chance: 0.12 },
    ],
  },
  skeleton_king: {
    gold: [60, 120],
    entries: [
      { items: ["kings_seal"], chance: 1 },
      { items: ["hiker_pack", "adventurer_pack"], chance: 0.35 },
      { items: ["potion"], chance: 1, count: [2, 3] },
      // Kun for dem, der har renset krypten: kongens eget udstyr.
      {
        items: ["bone_plate", "bone_greaves", "bone_crown"],
        chance: 0.3,
        requires: [{ type: "quest", quest: "crypt_cleansing" }],
      },
    ],
  },
  skeleton_minion: {
    gold: [1, 4],
    entries: [
      { items: ["bone"], chance: 0.5, count: [1, 2] },
      { items: ["minor_potion"], chance: 0.15 },
      { items: ["cloth_pouch"], chance: 0.01 },
    ],
  },
  skeleton_warrior: {
    gold: [3, 8],
    entries: [
      { items: ["bone"], chance: 0.6, count: [1, 3] },
      { items: ["minor_potion"], chance: 0.25 },
      { items: ["cloth_pouch", "leather_pack"], chance: 0.02 },
    ],
  },
  skeleton_rogue: {
    gold: [4, 10],
    entries: [
      { items: ["bone"], chance: 0.5, count: [1, 2] },
      { items: ["minor_potion", "potion"], chance: 0.25 },
      { items: ["cloth_pouch", "leather_pack"], chance: 0.02 },
    ],
  },
  skeleton_mage: {
    gold: [6, 14],
    entries: [
      { items: ["dark_crystal"], chance: 0.6, count: [1, 2] },
      { items: ["potion"], chance: 0.2 },
      { items: ["leather_pack", "hiker_pack"], chance: 0.025 },
    ],
  },
  skeleton_knight: {
    gold: [12, 24],
    entries: [
      { items: ["bone"], chance: 0.5, count: [1, 3] },
      { items: ["dark_crystal"], chance: 0.4, count: [1, 2] },
      { items: ["potion"], chance: 0.35 },
      { items: ["leather_pack", "hiker_pack"], chance: 0.03 },
    ],
  },
  zombie: {
    gold: [3, 9],
    entries: [
      { items: ["bone"], chance: 0.4, count: [1, 2] },
      { items: ["minor_potion", "potion"], chance: 0.25 },
      { items: ["cloth_pouch", "leather_pack"], chance: 0.02 },
    ],
  },
  // Landstrygerne bærer deres klasses udstyr (se CLASS_GEAR); her er det, de har i lommerne.
  vagabond: {
    gold: [18, 34],
    entries: [
      { items: ["potion"], chance: 0.45, count: [1, 2] },
      { items: ["leather_pack", "hiker_pack"], chance: 0.04 },
    ],
  },
  vagabond_woman: {
    gold: [18, 34],
    entries: [
      { items: ["potion"], chance: 0.45, count: [1, 2] },
      { items: ["leather_pack", "hiker_pack"], chance: 0.04 },
    ],
  },
  skeleton_marksman: {
    gold: [14, 26],
    entries: [
      { items: ["dark_crystal"], chance: 0.5, count: [1, 2] },
      { items: ["potion"], chance: 0.3 },
      { items: ["leather_pack", "hiker_pack"], chance: 0.03 },
    ],
  },
  skeleton_necromancer: {
    gold: [18, 34],
    entries: [
      { items: ["dark_crystal"], chance: 0.8, count: [1, 3] },
      { items: ["potion"], chance: 0.35 },
      { items: ["hiker_pack", "adventurer_pack"], chance: 0.04 },
    ],
  },
  skeleton_brute: {
    gold: [16, 30],
    entries: [
      { items: ["bone"], chance: 0.8, count: [2, 4] },
      { items: ["potion"], chance: 0.3 },
      { items: ["hiker_pack", "adventurer_pack"], chance: 0.04 },
    ],
  },
  skeleton_warlord: {
    gold: [150, 260],
    entries: [
      { items: ["potion"], chance: 1, count: [2, 4] },
      { items: ["adventurer_pack"], chance: 0.5 },
      { items: ["warlords_crown", "warlords_plate", "morgraths_axe", "lich_lords_staff", "soulreaver", "shadowfang"], chance: 0.25 },
      { items: ["templar_greatsword", "dread_cleaver", "lich_staff", "gloom_blade", "grave_bulwark", "necro_grimoire", "ash_plate"], chance: 0.5 },
    ],
  },
  // Vampyrfyrstens hof (slottet): vampyrerne taber blod og tænder, de naturlige væsner deres kroppe.
  vampire_thrall: {
    gold: [18, 36],
    entries: [
      { items: ["potion"], chance: 0.3 },
      { items: ["blood_flask"], chance: 0.1 },
      { items: ["leather_pack", "hiker_pack"], chance: 0.03 },
    ],
  },
  vampire_bride: {
    gold: [30, 60],
    entries: [
      { items: ["vampire_fang"], chance: 0.5, count: [1, 2] },
      { items: ["blood_flask"], chance: 0.25 },
      { items: ["blood_ruby"], chance: 0.04 },
      { items: ["hiker_pack", "adventurer_pack"], chance: 0.04 },
    ],
  },
  vampire_alchemist: {
    gold: [30, 60],
    entries: [
      { items: ["dark_crystal"], chance: 0.7, count: [1, 3] },
      { items: ["blood_flask"], chance: 0.3 },
      { items: ["blood_ruby"], chance: 0.05 },
      { items: ["hiker_pack", "adventurer_pack"], chance: 0.04 },
    ],
  },
  vampire_guard: {
    gold: [28, 52],
    entries: [
      { items: ["vampire_fang"], chance: 0.4, count: [1, 2] },
      { items: ["blood_flask"], chance: 0.2 },
      { items: ["hiker_pack", "adventurer_pack"], chance: 0.04 },
    ],
  },
  vampire_librarian: {
    gold: [220, 340],
    entries: [
      { items: ["library_key"], chance: 1 },
      { items: ["blood_flask"], chance: 1, count: [2, 3] },
      { items: ["blood_ruby"], chance: 0.5 },
      { items: ["adventurer_pack"], chance: 0.5 },
      { items: ["bloodline_scepter", "bloodline_helm", "bloodline_plate", "bloodline_blade"], chance: 0.3 },
    ],
  },
  gargoyle: {
    gold: [26, 50],
    entries: [
      { items: ["gargoyle_shard"], chance: 0.7, count: [1, 3] },
      { items: ["dark_crystal"], chance: 0.3 },
      { items: ["blood_ruby"], chance: 0.03 },
    ],
  },
  werewolf: {
    gold: [20, 40],
    entries: [
      { items: ["werewolf_pelt"], chance: 0.6, count: [1, 2] },
      { items: ["potion"], chance: 0.25 },
      { items: ["blood_flask"], chance: 0.08 },
    ],
  },
  bat: {
    gold: [3, 8],
    entries: [
      { items: ["bat_wing"], chance: 0.6, count: [1, 2] },
      { items: ["potion"], chance: 0.05 },
    ],
  },
  giant_bat: {
    gold: [14, 26],
    entries: [
      { items: ["bat_wing"], chance: 0.9, count: [2, 3] },
      { items: ["blood_flask"], chance: 0.1 },
    ],
  },
  spider: {
    gold: [16, 30],
    entries: [
      { items: ["spider_silk"], chance: 0.7, count: [1, 3] },
      { items: ["potion"], chance: 0.2 },
    ],
  },
  spider_weaver: {
    gold: [14, 26],
    entries: [
      { items: ["spider_silk"], chance: 0.8, count: [2, 3] },
      { items: ["potion"], chance: 0.2 },
    ],
  },
  // Frostplateauet (6.87). Alferne bærer lidt guld og te; ånderne giver essens, krystaller og Rimvævet; dyrene skind og takker.
  frostalf_mage: {
    gold: [24, 48],
    entries: [
      { items: ["pine_tea"], chance: 0.25 },
      { items: ["rime_crystal"], chance: 0.3 },
      { items: ["rimeweave_hood", "rimeweave_leggings", "rime_tome"], chance: 0.05 },
    ],
  },
  frostalf_priest: {
    gold: [24, 48],
    entries: [
      { items: ["pine_tea"], chance: 0.35 },
      { items: ["rime_crystal"], chance: 0.25 },
      { items: ["rimeweave_hood", "rimeweave_leggings"], chance: 0.05 },
    ],
  },
  frostalf_rimemage: {
    gold: [34, 64],
    entries: [
      { items: ["pine_tea"], chance: 0.3 },
      { items: ["rime_crystal"], chance: 0.4, count: [1, 2] },
      { items: ["rimeweave_robe", "rime_tome", "aurora_staff"], chance: 0.06 },
    ],
  },
  frostalf_tidemage: {
    gold: [34, 64],
    entries: [
      { items: ["pine_tea"], chance: 0.3 },
      { items: ["rime_crystal"], chance: 0.4, count: [1, 2] },
      { items: ["rimeweave_robe", "rime_tome", "aurora_staff"], chance: 0.06 },
    ],
  },
  frostalf_lightwarden: {
    gold: [34, 64],
    entries: [
      { items: ["pine_tea"], chance: 0.45 },
      { items: ["rime_crystal"], chance: 0.3 },
      { items: ["rimeweave_robe", "aurora_scepter"], chance: 0.06 },
    ],
  },
  frostalf_judge: {
    gold: [36, 68],
    entries: [
      { items: ["pine_tea"], chance: 0.35 },
      { items: ["rime_crystal"], chance: 0.4, count: [1, 2] },
      { items: ["rimeweave_robe", "aurora_scepter", "ice_shield"], chance: 0.06 },
    ],
  },
  frostalf_warden: {
    gold: [300, 460],
    entries: [
      { items: ["pine_tea"], chance: 1, count: [2, 3] },
      { items: ["rime_crystal"], chance: 1, count: [3, 5] },
      { items: ["aurora_staff", "aurora_scepter", "rimeweave_robe", "ice_shield", "rime_crossbow"], chance: 0.6 },
      { items: ["aurora_mantle", "alfsilver_circlet"], chance: 0.15 },
      { items: ["adventurer_pack"], chance: 0.3 },
    ],
  },
  frost_wisp: {
    gold: [12, 26],
    entries: [
      { items: ["frost_essence"], chance: 0.7, count: [1, 2] },
      { items: ["potion"], chance: 0.15 },
      { items: ["rimeweave_hood", "rimeweave_leggings"], chance: 0.02 },
    ],
  },
  frost_spirit: {
    gold: [22, 44],
    entries: [
      { items: ["frost_essence"], chance: 0.6, count: [1, 3] },
      { items: ["rime_crystal"], chance: 0.25 },
      { items: ["pine_tea"], chance: 0.1 },
      { items: ["rimeweave_hood", "rimeweave_leggings", "rimeweave_robe", "ice_dagger"], chance: 0.04 },
    ],
  },
  snowstorm_spirit: {
    gold: [28, 54],
    entries: [
      { items: ["frost_essence"], chance: 0.8, count: [2, 3] },
      { items: ["rime_crystal"], chance: 0.35 },
      { items: ["pine_tea"], chance: 0.12 },
      { items: ["rimeweave_robe", "ice_dagger", "rime_crossbow", "ice_shield"], chance: 0.05 },
    ],
  },
  rare_frost_spirit: {
    gold: [160, 260],
    entries: [
      { items: ["frost_essence"], chance: 1, count: [3, 5] },
      { items: ["rime_crystal"], chance: 1, count: [2, 3] },
      { items: ["pine_tea"], chance: 1, count: [1, 2] },
      { items: ["rimeweave_robe", "ice_dagger", "rime_crossbow", "aurora_staff", "aurora_scepter", "ice_shield"], chance: 0.7 },
      { items: ["hiker_pack", "adventurer_pack"], chance: 0.3 },
    ],
  },
  giant_wraith: {
    gold: [360, 540],
    entries: [
      { items: ["giant_rune_shard"], chance: 1 },
      { items: ["frost_essence"], chance: 1, count: [3, 5] },
      { items: ["pine_tea"], chance: 1, count: [2, 3] },
      { items: ["giantsteel_helm", "giantsteel_greaves", "ice_shield"], chance: 0.6 },
      { items: ["giantsteel_plate", "giant_blade", "giant_axe"], chance: 0.2 },
      { items: ["adventurer_pack"], chance: 0.4 },
    ],
  },
  snow_hare: {
    gold: [2, 6],
    entries: [{ items: ["hare_pelt"], chance: 0.8 }],
  },
  elk: {
    gold: [6, 14],
    entries: [
      { items: ["elk_antler"], chance: 0.6 },
      { items: ["hare_pelt"], chance: 0.05 },
    ],
  },
  frost_bear: {
    gold: [10, 22],
    entries: [
      { items: ["bear_pelt"], chance: 0.7 },
      { items: ["bearhide_cap", "bearhide_leggings", "bearhide_jerkin"], chance: 0.05 },
    ],
  },
  rare_frost_bear: {
    gold: [120, 200],
    entries: [
      { items: ["bear_pelt"], chance: 1, count: [2, 3] },
      { items: ["bearhide_cap", "bearhide_leggings", "bearhide_jerkin"], chance: 0.8 },
      { items: ["giant_axe", "rime_crossbow"], chance: 0.1 },
      { items: ["hiker_pack", "adventurer_pack"], chance: 0.3 },
    ],
  },
  // Sjældne varianter: guld og bytte, der passer til niveauet, og en god chance for en rygsæk.
  rare_minion: {
    gold: [30, 60],
    entries: [
      { items: ["potion"], chance: 1, count: [1, 2] },
      { items: ["steel_sword", "hand_axe", "wand", "sharp_knife", "holy_rod", "bone_blade"], chance: 0.5 },
      { items: ["leather_pack"], chance: 0.25 },
    ],
  },
  rare_warrior: {
    gold: [50, 90],
    entries: [
      { items: ["potion"], chance: 1, count: [1, 3] },
      { items: ["steel_sword", "badge_shield", "offhand_axe", "barbarian_shield", "chainmail", "leather_leggings", "skeleton_helmet"], chance: 0.6 },
      { items: ["greatsword", "war_axe", "spike_shield", "tower_shield", "shadow_knife"], chance: 0.12 },
      { items: ["leather_pack", "hiker_pack"], chance: 0.3 },
    ],
  },
  rare_rogue: {
    gold: [60, 100],
    entries: [
      { items: ["potion"], chance: 1, count: [1, 3] },
      { items: ["light_crossbow", "sharp_offhand_knife", "leather_leggings", "chainmail", "skeleton_mage_hat"], chance: 0.6 },
      { items: ["shadow_knife", "bone_tower_shield", "grimoire", "bone_staff"], chance: 0.15 },
      { items: ["leather_pack", "hiker_pack"], chance: 0.3 },
    ],
  },
  rare_mage: {
    gold: [70, 120],
    entries: [
      { items: ["dark_crystal"], chance: 1, count: [2, 3] },
      { items: ["potion"], chance: 1, count: [1, 3] },
      { items: ["skeleton_mage_hat", "spellbook", "holy_rod", "blessed_robe", "wand"], chance: 0.6 },
      { items: ["grimoire", "bone_staff", "bone_crown", "bone_plate"], chance: 0.15 },
      { items: ["hiker_pack", "adventurer_pack"], chance: 0.25 },
    ],
  },
  rare_knight: {
    gold: [120, 200],
    entries: [
      { items: ["potion"], chance: 1, count: [2, 3] },
      { items: ["knights_longsword", "reaver_axe", "ash_wand", "dusk_dagger", "ember_shield", "ash_tome", "wight_helm", "wight_mail", "wight_greaves"], chance: 0.7 },
      { items: ["templar_greatsword", "dread_cleaver", "lich_staff", "gloom_blade", "grave_bulwark", "necro_grimoire", "ash_crown"], chance: 0.2 },
      { items: ["soulreaver", "morgraths_axe", "lich_lords_staff", "shadowfang"], chance: 0.04 },
      { items: ["hiker_pack", "adventurer_pack"], chance: 0.3 },
    ],
  },
  rare_marksman: {
    gold: [140, 220],
    entries: [
      { items: ["potion"], chance: 1, count: [2, 3] },
      { items: ["ash_crossbow", "dusk_dagger", "dusk_offhand_dagger", "wight_helm", "wight_mail", "wight_greaves"], chance: 0.7 },
      { items: ["dread_crossbow", "gloom_blade", "gloom_offhand_blade", "ash_greaves", "ash_crown"], chance: 0.2 },
      { items: ["shadowfang", "warlords_crown"], chance: 0.04 },
      { items: ["hiker_pack", "adventurer_pack"], chance: 0.3 },
    ],
  },
  rare_necromancer: {
    gold: [160, 260],
    entries: [
      { items: ["dark_crystal"], chance: 1, count: [3, 5] },
      { items: ["potion"], chance: 1, count: [2, 3] },
      { items: ["ash_wand", "ash_tome", "wight_helm", "wight_mail", "wight_greaves"], chance: 0.7 },
      { items: ["lich_staff", "necro_grimoire", "ash_crown", "ash_plate"], chance: 0.2 },
      { items: ["lich_lords_staff", "warlords_plate"], chance: 0.04 },
      { items: ["hiker_pack", "adventurer_pack"], chance: 0.3 },
    ],
  },
  rare_brute: {
    gold: [150, 240],
    entries: [
      { items: ["potion"], chance: 1, count: [2, 3] },
      { items: ["knights_longsword", "reaver_axe", "ember_shield", "wight_helm", "wight_mail", "wight_greaves"], chance: 0.7 },
      { items: ["templar_greatsword", "dread_cleaver", "grave_bulwark", "ash_plate", "ash_greaves"], chance: 0.2 },
      { items: ["morgraths_axe", "soulreaver", "warlords_plate"], chance: 0.04 },
      { items: ["hiker_pack", "adventurer_pack"], chance: 0.3 },
    ],
  },
  // Fangekælderen (6.98)
  jailer_grunt: {
    gold: [30, 58],
    entries: [
      { items: ["chain_link"], chance: 0.6, count: [1, 2] },
      { items: ["blood_flask"], chance: 0.25 },
      { items: ["ghoul_salve"], chance: 0.08 },
      { items: ["warden_gauntlets", "warden_greaves"], chance: 0.015 },
    ],
  },
  chain_hound: {
    gold: [6, 14],
    entries: [
      { items: ["chain_link"], chance: 0.5 },
      { items: ["wolf_pelt"], chance: 0.3 },
    ],
  },
  forgotten_prisoner: {
    gold: [2, 10],
    entries: [
      { items: ["chain_link"], chance: 0.4 },
      { items: ["madman_notes"], chance: 0.1 },
      { items: ["ghoul_salve"], chance: 0.08 },
    ],
  },
  sewer_rat: {
    gold: [1, 4],
    entries: [{ items: ["rat_tail"], chance: 0.8 }],
  },
  rat_king: {
    gold: [120, 200],
    entries: [
      { items: ["rat_tail"], chance: 1, count: [4, 8] },
      { items: ["rat_crown"], chance: 0.35 },
      { items: ["ghoul_salve"], chance: 1, count: [1, 2] },
    ],
  },
  blood_tapper: {
    gold: [36, 66],
    entries: [
      { items: ["dried_blood"], chance: 0.6, count: [1, 2] },
      { items: ["blood_flask"], chance: 0.35 },
      { items: ["blood_ruby"], chance: 0.12 },
      { items: ["tapper_smock"], chance: 0.02 },
    ],
  },
  // Stamfaderens sværm taber intet (tilkaldte monstre får ingen bytte, se ZoneWorld.summon).
  blood_bat: { gold: [0, 0], entries: [] },
  blood_leech: {
    gold: [4, 12],
    entries: [
      { items: ["blood_fly"], chance: 0.8, count: [1, 3] },
      { items: ["dried_blood"], chance: 0.4 },
    ],
  },
  tormentor: {
    gold: [38, 70],
    entries: [
      { items: ["torture_tool"], chance: 0.45 },
      { items: ["blood_flask"], chance: 0.25 },
      { items: ["tormentor_apron"], chance: 0.02 },
    ],
  },
  stitched_horror: {
    gold: [10, 24],
    entries: [
      { items: ["chain_link"], chance: 0.3 },
      { items: ["ghoul_salve"], chance: 0.2 },
      { items: ["torture_tool"], chance: 0.15 },
    ],
  },
  surgeon: {
    gold: [140, 220],
    entries: [
      { items: ["torture_tool"], chance: 1, count: [1, 3] },
      { items: ["plague_mask"], chance: 0.4 },
      { items: ["ghoul_salve"], chance: 1, count: [1, 2] },
    ],
  },
  madman: {
    gold: [2, 8],
    entries: [
      { items: ["madman_notes"], chance: 0.35 },
      { items: ["blood_fly"], chance: 0.3, count: [1, 2] },
      { items: ["fly_earring"], chance: 0.01 },
    ],
  },
  iron_maiden: {
    gold: [100, 180],
    entries: [
      { items: ["rusted_dragon_shield"], chance: 1 },
      { items: ["torture_tool"], chance: 1, count: [1, 2] },
      { items: ["blood_flask"], chance: 1, count: [1, 2] },
    ],
  },
  the_warden: {
    gold: [300, 460],
    entries: [
      { items: ["warden_keyring"], chance: 1 },
      { items: ["blood_flask"], chance: 1, count: [2, 3] },
      { items: ["chain_link"], chance: 1, count: [3, 5] },
      { items: ["warden_helm", "warden_plate", "warden_greaves", "warden_gauntlets"], chance: 0.6 },
      { items: ["adventurer_pack"], chance: 0.3 },
    ],
  },
  bone_warden: {
    gold: [32, 60],
    entries: [
      { items: ["bone_dust"], chance: 0.7, count: [1, 2] },
      { items: ["bone"], chance: 0.5, count: [1, 3] },
      { items: ["ghoul_salve"], chance: 0.1 },
    ],
  },
  bone_choir: {
    gold: [34, 62],
    entries: [
      { items: ["bone_dust"], chance: 0.7, count: [1, 3] },
      { items: ["dark_crystal"], chance: 0.4, count: [1, 2] },
      { items: ["ossuary_skull"], chance: 0.015 },
    ],
  },
  ossuary_colossus: {
    gold: [320, 480],
    entries: [
      { items: ["bone_dust"], chance: 1, count: [5, 9] },
      { items: ["ghoul_salve"], chance: 1, count: [2, 3] },
      { items: ["ossuary_skull", "blessed_shroud"], chance: 0.5 },
      { items: ["adventurer_pack"], chance: 0.3 },
    ],
  },
  ghoul: {
    gold: [20, 44],
    entries: [
      { items: ["bone"], chance: 0.6, count: [1, 2] },
      { items: ["ghoul_salve"], chance: 0.15 },
    ],
  },
  renfield_thrall: {
    gold: [60, 120],
    entries: [
      { items: ["madman_notes"], chance: 1 },
      { items: ["fly_earring"], chance: 0.25 },
      { items: ["blood_flask"], chance: 1, count: [1, 2] },
    ],
  },
  kin_knight: {
    gold: [60, 110],
    entries: [
      { items: ["blood_flask"], chance: 0.4 },
      { items: ["blood_ruby"], chance: 0.08 },
      { items: ["progenitor_shroud"], chance: 0.005 },
    ],
  },
  progenitor: {
    gold: [800, 1200],
    entries: [
      { items: ["progenitor_heart"], chance: 1 },
      { items: ["blood_flask"], chance: 1, count: [3, 5] },
      { items: ["blood_ruby"], chance: 1, count: [1, 3] },
      { items: ["progenitor_shroud", "progenitor_signet", "vrad_blade", "blood_chalice"], chance: 0.5 },
      { items: ["adventurer_pack"], chance: 0.5 },
    ],
  },
  // Dalen omkring Floddal (6.139)
  field_rat: { gold: [0, 2], entries: [{ items: ["field_rat_tail"], chance: 0.8 }, { items: ["minor_potion"], chance: 0.08 }] },
  barn_bat: { gold: [0, 2], entries: [{ items: ["bat_leather"], chance: 0.75 }, { items: ["minor_potion"], chance: 0.1 }] },
  mill_rat: { gold: [1, 4], entries: [{ items: ["flour_sack"], chance: 0.6 }, { items: ["minor_potion"], chance: 0.15 }] },
  rat_mother: {
    gold: [10, 18],
    entries: [
      { items: ["flour_sack"], chance: 1, count: [1, 3] },
      { items: ["minor_potion"], chance: 1, count: [1, 2] },
      { items: ["cloth_pouch"], chance: 0.15 },
    ],
  },
  crow_robber: {
    gold: [4, 10],
    entries: [
      { items: ["stolen_goods"], chance: 0.5 },
      { items: ["minor_potion"], chance: 0.25 },
      { items: ["cloth_pouch"], chance: 0.02 },
    ],
  },
  crow_archer: {
    gold: [5, 11],
    entries: [
      { items: ["stolen_goods"], chance: 0.5 },
      { items: ["minor_potion"], chance: 0.25 },
      { items: ["cloth_pouch"], chance: 0.02 },
    ],
  },
  crow_captain: {
    gold: [25, 45],
    entries: [
      { items: ["stolen_goods"], chance: 1, count: [1, 3] },
      { items: ["potion"], chance: 1, count: [1, 2] },
      { items: ["leather_pack"], chance: 0.15 },
    ],
  },
  restless_dead: {
    gold: [2, 6],
    entries: [
      { items: ["church_silver"], chance: 0.5 },
      { items: ["bone"], chance: 0.4, count: [1, 2] },
      { items: ["minor_potion"], chance: 0.2 },
    ],
  },
  brown_bear: { gold: [0, 0], entries: [{ items: ["honeycomb"], chance: 0.6, count: [1, 2] }] },
  rare_brown_bear: {
    gold: [0, 0],
    entries: [
      { items: ["honeycomb"], chance: 1, count: [3, 5] },
      { items: ["silver_amulet", "heath_cloak", "heath_gloves", "heath_boots"], chance: 1 },
    ],
  },
  will_o_wisp: { gold: [4, 10], entries: [{ items: ["wisp_glow"], chance: 0.6 }, { items: ["minor_potion"], chance: 0.2 }, { items: ["potion"], chance: 0.1 }] },
  noekken: {
    gold: [40, 70],
    entries: [
      { items: ["wisp_glow"], chance: 1, count: [2, 3] },
      { items: ["potion"], chance: 1, count: [1, 2] },
      { items: ["silver_ring", "silver_earring", "silver_amulet"], chance: 0.35 },
    ],
  },
  cloister_monk: {
    gold: [8, 16],
    entries: [
      { items: ["monk_rosary"], chance: 0.5 },
      { items: ["dark_crystal"], chance: 0.2 },
      { items: ["potion"], chance: 0.2 },
    ],
  },
  cloister_guard: {
    gold: [10, 18],
    entries: [
      { items: ["monk_rosary"], chance: 0.35 },
      { items: ["bone"], chance: 0.6, count: [1, 3] },
      { items: ["potion"], chance: 0.25 },
    ],
  },
  black_abbot: {
    gold: [90, 150],
    entries: [
      { items: ["monk_rosary"], chance: 1, count: [1, 3] },
      { items: ["potion"], chance: 1, count: [2, 3] },
      { items: ["wight_helm", "wight_mail", "wight_greaves"], chance: 0.4 },
      { items: ["hiker_pack"], chance: 0.2 },
    ],
  },
  // Krypten under klosteret (6.189): nøglen til næste rum falder altid.
  silent_brother: { gold: [12, 22], entries: [{ items: ["catacomb_page"], chance: 1 }, { items: ["monk_rosary"], chance: 0.5 }, { items: ["potion"], chance: 0.25 }] },
  the_listener: { gold: [12, 22], entries: [{ items: ["listener_stone"], chance: 1 }, { items: ["bone"], chance: 0.6, count: [1, 3] }, { items: ["potion"], chance: 0.25 }] },
  nameless_dead: { gold: [13, 24], entries: [{ items: ["name_rubbing"], chance: 1 }, { items: ["bone"], chance: 0.6, count: [1, 3] }, { items: ["potion"], chance: 0.25 }] },
  nameless_whisper: { gold: [13, 24], entries: [{ items: ["name_rubbing"], chance: 1 }, { items: ["dark_crystal"], chance: 0.35, count: [1, 2] }, { items: ["potion"], chance: 0.25 }] },
  bone_gatherer: { gold: [14, 26], entries: [{ items: ["bone"], chance: 0.6, count: [1, 3] }, { items: ["dark_crystal"], chance: 0.35, count: [1, 2] }, { items: ["potion"], chance: 0.25 }] },
  bone_scribe: { gold: [100, 160], entries: [{ items: ["name_al"], chance: 1 }, { items: ["potion"], chance: 1, count: [2, 4] }, { items: ["bone_staff", "bone_plate", "bone_greaves"], chance: 0.4 }, { items: ["hiker_pack"], chance: 0.15 }] },
  chained_brother: { gold: [16, 28], entries: [{ items: ["monk_rosary"], chance: 0.4 }, { items: ["bone"], chance: 0.6, count: [1, 3] }, { items: ["potion"], chance: 0.25 }] },
  cellar_master: { gold: [120, 190], entries: [{ items: ["name_de"], chance: 1 }, { items: ["potion"], chance: 1, count: [2, 4] }, { items: ["wight_helm", "wight_mail", "wight_greaves"], chance: 0.4 }, { items: ["hiker_pack"], chance: 0.15 }] },
  called_dead: { gold: [1, 4], entries: [{ items: ["bone"], chance: 0.3 }] },
  scribe_spirit: { gold: [18, 32], entries: [{ items: ["dark_crystal"], chance: 0.35, count: [1, 2] }, { items: ["monk_rosary"], chance: 0.3 }, { items: ["potion"], chance: 0.25 }] },
  last_scribe: { gold: [140, 210], entries: [{ items: ["name_mar"], chance: 1 }, { items: ["name_book"], chance: 1, requires: [{ type: "quest", quest: "krypten_aander" }, { type: "quest_not", quest: "krypten_skriver" }] }, { items: ["potion"], chance: 1, count: [2, 4] }, { items: ["nameless_cloak", "blue_light_earring", "silver_amulet"], chance: 0.5 }, { items: ["adventurer_pack"], chance: 0.15 }] },
  kings_hird: { gold: [20, 34], entries: [{ items: ["hird_seal"], chance: 1 }, { items: ["barrow_silver"], chance: 0.4 }, { items: ["potion"], chance: 0.25 }] },
  nameless_king: { gold: [220, 340], entries: [{ items: ["barrow_silver"], chance: 1, count: [4, 8] }, { items: ["potion"], chance: 1, count: [2, 4] }, { items: ["grave_bulwark", "ash_crown", "ash_plate", "nameless_cloak"], chance: 0.6 }, { items: ["adventurer_pack"], chance: 0.3 }] },
  // Omkring Karavanepladsen (6.142)
  crow_smuggler: { gold: [12, 22], entries: [{ items: ["crow_map"], chance: 0.45 }, { items: ["stolen_goods"], chance: 0.4 }, { items: ["potion"], chance: 0.25 }, { items: ["hiker_pack"], chance: 0.015 }] },
  grey_bear: { gold: [0, 0], entries: [{ items: ["grey_pelt"], chance: 0.6 }] },
  barrow_warrior: { gold: [10, 20], entries: [{ items: ["barrow_silver"], chance: 0.5 }, { items: ["bone"], chance: 0.5, count: [1, 3] }, { items: ["potion"], chance: 0.2 }] },
  orc_scout: { gold: [12, 22], entries: [{ items: ["scout_feather"], chance: 0.6 }, { items: ["potion"], chance: 0.25 }] },
  orc_warrior: { gold: [15, 28], entries: [{ items: ["orc_steel"], chance: 0.55 }, { items: ["potion"], chance: 0.25 }] },
  orc_shaman: { gold: [18, 32], entries: [{ items: ["shaman_fetish"], chance: 0.55 }, { items: ["dark_crystal"], chance: 0.4, count: [1, 2] }, { items: ["potion"], chance: 0.3 }] },
  orc_lieutenant: { gold: [120, 190], entries: [{ items: ["fort_gate_key"], chance: 1 }, { items: ["war_order"], chance: 1 }, { items: ["orc_steel"], chance: 1, count: [2, 4] }, { items: ["potion"], chance: 1, count: [2, 4] }, { items: ["ironjaw_helm", "ironjaw_shoulders", "ironjaw_belt"], chance: 0.4 }, { items: ["adventurer_pack"], chance: 0.2 }] },
  // Jernborgen (6.155).
  orc_archer: { gold: [20, 34], entries: [{ items: ["scout_feather"], chance: 0.6 }, { items: ["potion"], chance: 0.25 }] },
  orc_ironguard: { gold: [24, 40], entries: [{ items: ["orc_steel"], chance: 0.65, count: [1, 2] }, { items: ["potion"], chance: 0.25 }] },
  orc_bloodshaman: { gold: [26, 44], entries: [{ items: ["blood_fetish"], chance: 0.6 }, { items: ["dark_crystal"], chance: 0.4, count: [1, 2] }, { items: ["potion"], chance: 0.3 }] },
  orc_champion: { gold: [30, 50], entries: [{ items: ["orc_steel"], chance: 0.7, count: [1, 3] }, { items: ["potion"], chance: 0.35 }] },
  orc_smith: { gold: [140, 210], entries: [{ items: ["fort_smith_key"], chance: 1 }, { items: ["orc_steel"], chance: 1, count: [4, 7] }, { items: ["potion"], chance: 1, count: [2, 3] }, { items: ["forgemaster_sword", "forgemaster_axe", "forgemaster_staff", "forgemaster_knife", "forgemaster_scepter"], chance: 0.3 }] },
  orc_matriarch: { gold: [150, 230], entries: [{ items: ["fort_jaw_key"], chance: 1 }, { items: ["blood_fetish"], chance: 1, count: [2, 3] }, { items: ["potion"], chance: 1, count: [2, 3] }, { items: ["skygga_earring"], chance: 0.35 }] },
  orc_warlord: { gold: [320, 480], entries: [{ items: ["grashk_jaw"], chance: 1 }, { items: ["orc_steel"], chance: 1, count: [4, 8] }, { items: ["potion"], chance: 1, count: [3, 5] }, { items: ["warlord_plate", "warlord_cloak", "jaw_collar"], chance: 0.4 }, { items: ["jawbreaker_sword", "jawbreaker_axe", "war_drum_staff", "jaw_pin", "oathbone_scepter"], chance: 0.35 }, { items: ["adventurer_pack"], chance: 0.2 }] },
  // De meget sjældne (6.142): altid noget særligt.
  rare_field_rat: { gold: [8, 15], entries: [{ items: ["field_rat_tail"], chance: 1, count: [2, 4] }, { items: ["copper_ring", "copper_earring", "wool_cloak", "leather_bracers"], chance: 1 }, { items: ["goldtooth_charm"], chance: 0.5 }, { items: ["minor_potion"], chance: 1, count: [1, 3] }] },
  rare_barn_bat: { gold: [8, 15], entries: [{ items: ["bat_leather"], chance: 1, count: [2, 4] }, { items: ["copper_ring", "copper_earring", "wool_cloak", "leather_bracers"], chance: 1 }, { items: ["minor_potion"], chance: 1, count: [1, 3] }] },
  rare_mill_rat: { gold: [12, 22], entries: [{ items: ["flour_sack"], chance: 1, count: [2, 4] }, { items: ["copper_ring", "copper_earring", "wool_cloak", "leather_bracers"], chance: 1 }, { items: ["goldtooth_charm"], chance: 0.4 }, { items: ["minor_potion"], chance: 1, count: [1, 3] }] },
  rare_crow_robber: { gold: [30, 50], entries: [{ items: ["stolen_goods"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["rikkes_ring"], chance: 0.6 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_crow_archer: { gold: [30, 50], entries: [{ items: ["stolen_goods"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["rikkes_ring"], chance: 0.4 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_restless_dead: { gold: [25, 40], entries: [{ items: ["church_silver"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["bell_ringer_gloves"], chance: 0.6 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_will_o_wisp: { gold: [35, 60], entries: [{ items: ["wisp_glow"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["blue_light_earring"], chance: 0.6 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_cloister_monk: { gold: [45, 70], entries: [{ items: ["monk_rosary"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["blue_light_earring"], chance: 0.3 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_cloister_guard: { gold: [45, 70], entries: [{ items: ["monk_rosary"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["nameless_cloak"], chance: 0.6 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_crow_smuggler: { gold: [120, 180], entries: [{ items: ["crow_map"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["rikkes_ring"], chance: 0.3 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_grey_bear: { gold: [0, 0], entries: [{ items: ["grey_pelt"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["moonpelt_cloak"], chance: 0.5 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_barrow_warrior: { gold: [80, 130], entries: [{ items: ["barrow_silver"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["skjalms_torque"], chance: 0.5 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_orc_scout: { gold: [60, 100], entries: [{ items: ["scout_feather"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["ironjaw_belt"], chance: 0.4 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_orc_warrior: { gold: [70, 110], entries: [{ items: ["orc_steel"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["ironjaw_shoulders"], chance: 0.4 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_orc_shaman: { gold: [80, 130], entries: [{ items: ["shaman_fetish"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["drummers_bracers"], chance: 0.5 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_orc_archer: { gold: [90, 140], entries: [{ items: ["scout_feather"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["ironjaw_belt"], chance: 0.5 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_orc_ironguard: { gold: [100, 150], entries: [{ items: ["orc_steel"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["ironjaw_helm"], chance: 0.5 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_orc_bloodshaman: { gold: [110, 170], entries: [{ items: ["blood_fetish"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["drummers_bracers"], chance: 0.5 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_orc_champion: { gold: [130, 200], entries: [{ items: ["orc_steel"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["jaw_collar"], chance: 0.5 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  // Dalens vilde natur og nattens væsner (6.145).
  roe_deer: { gold: [0, 0], entries: [{ items: ["venison"], chance: 0.6 }, { items: ["deer_hide"], chance: 0.3 }] },
  red_deer: { gold: [0, 0], entries: [{ items: ["venison"], chance: 0.7, count: [1, 2] }, { items: ["deer_hide"], chance: 0.5 }] },
  stag: { gold: [0, 0], entries: [{ items: ["venison"], chance: 0.7, count: [1, 2] }, { items: ["antler_tine"], chance: 0.6, count: [1, 2] }] },
  rut_stag: { gold: [0, 0], entries: [{ items: ["venison"], chance: 0.7, count: [1, 2] }, { items: ["antler_tine"], chance: 0.7, count: [1, 3] }] },
  viper: { gold: [0, 0], entries: [{ items: ["viper_venom"], chance: 0.35 }, { items: ["snake_skin"], chance: 0.4 }] },
  black_viper: { gold: [0, 0], entries: [{ items: ["viper_venom"], chance: 0.5 }, { items: ["snake_skin"], chance: 0.5 }] },
  river_viper: { gold: [0, 0], entries: [{ items: ["viper_venom"], chance: 0.6, count: [1, 2] }, { items: ["snake_skin"], chance: 0.6, count: [1, 2] }] },
  piglet: { gold: [0, 0], entries: [{ items: ["boar_bristle"], chance: 0.4 }] },
  // Vagterne (6.146) bærer kun lidt på sig; deres våben hører til tjenesten og falder ikke.
  floddal_guard: { gold: [1, 4], entries: [] },
  lindevang_guard: { gold: [1, 3], entries: [] },
  caravan_guard: { gold: [2, 6], entries: [] },
  heath_guard: { gold: [2, 6], entries: [] },
  road_sellsword: { gold: [12, 26], entries: [{ items: ["potion"], chance: 0.35 }, { items: ["cloth_pouch"], chance: 0.05 }] },
  wild_boar: { gold: [0, 0], entries: [{ items: ["boar_bristle"], chance: 0.6, count: [1, 2] }, { items: ["boar_tusk"], chance: 0.3 }] },
  boar_sow: { gold: [0, 0], entries: [{ items: ["boar_bristle"], chance: 0.7, count: [1, 3] }, { items: ["boar_tusk"], chance: 0.25 }] },
  tusker: { gold: [0, 0], entries: [{ items: ["boar_bristle"], chance: 0.6, count: [1, 3] }, { items: ["boar_tusk"], chance: 0.6, count: [1, 2] }] },
  grey_wolf: { gold: [0, 0], entries: [{ items: ["wolf_pelt"], chance: 0.5 }] },
  winter_wolf: { gold: [0, 0], entries: [{ items: ["wolf_pelt"], chance: 0.65, count: [1, 2] }] },
  fell_wolf: { gold: [0, 0], entries: [{ items: ["wolf_pelt"], chance: 0.65, count: [1, 2] }] },
  // Skovbrynet i Ravneskoven (6.197).
  copse_wolf: { gold: [0, 0], entries: [{ items: ["wolf_pelt"], chance: 0.65, count: [1, 2] }] },
  dusk_wolf: { gold: [0, 0], entries: [{ items: ["wolf_pelt"], chance: 0.7, count: [1, 2] }] },
  mast_boar: { gold: [0, 0], entries: [{ items: ["boar_ham"], chance: 0.6 }, { items: ["boar_bristle"], chance: 0.5, count: [1, 3] }, { items: ["boar_tusk"], chance: 0.5, count: [1, 2] }] },
  lumber_nisse: { gold: [3, 6], entries: [{ items: ["nisse_button"], chance: 1, count: [1, 2] }] },
  forest_guard: { gold: [2, 6], entries: [] },
  rare_copse_wolf: { gold: [0, 0], entries: [{ items: ["wolf_pelt"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["greyleg_cloak"], chance: 0.3 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_dusk_wolf: { gold: [0, 0], entries: [{ items: ["wolf_pelt"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["fimbul_cloak"], chance: 0.3 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_mast_boar: { gold: [0, 0], entries: [{ items: ["boar_tusk"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  // Ravneskovens beboere (6.200). Varulveskindet får man kun af dem, der når at forvandle sig.
  forest_revenant: { gold: [8, 16], entries: [{ items: ["bone"], chance: 0.5, count: [1, 2] }, { items: ["church_silver"], chance: 0.3 }, { items: ["potion"], chance: 0.15 }] },
  gallows_dead: { gold: [10, 18], entries: [{ items: ["bone"], chance: 0.5, count: [1, 3] }, { items: ["ghoul_salve"], chance: 0.08 }, { items: ["potion"], chance: 0.15 }] },
  bog_body: { gold: [10, 20], entries: [{ items: ["barrow_silver"], chance: 0.4 }, { items: ["bone"], chance: 0.5, count: [1, 2] }, { items: ["potion"], chance: 0.18 }] },
  nameless_villager: { gold: [11, 21], entries: [{ items: ["church_silver"], chance: 0.5, count: [1, 2] }, { items: ["bone"], chance: 0.4, count: [1, 2] }, { items: ["potion"], chance: 0.18 }] },
  nameless_watchman: { gold: [13, 24], entries: [{ items: ["barrow_silver"], chance: 0.4 }, { items: ["bone"], chance: 0.5, count: [1, 3] }, { items: ["potion"], chance: 0.2 }] },
  raven_picked: { gold: [12, 23], entries: [{ items: ["scout_feather"], chance: 0.5, count: [1, 2] }, { items: ["bone"], chance: 0.5, count: [1, 3] }, { items: ["potion"], chance: 0.2 }] },
  fallen_hunter: { gold: [14, 25], entries: [{ items: ["wire_snare"], chance: 0.4 }, { items: ["bone"], chance: 0.5, count: [1, 3] }, { items: ["potion"], chance: 0.2 }] },
  corpse_eater: { gold: [13, 24], entries: [{ items: ["bone"], chance: 0.6, count: [1, 3] }, { items: ["ghoul_salve"], chance: 0.15 }] },
  frozen_guest: { gold: [17, 30], entries: [{ items: ["crumpled_invitation"], chance: 0.5 }, { items: ["barrow_silver"], chance: 0.3 }, { items: ["potion"], chance: 0.22 }] },
  invited_knight: { gold: [20, 34], entries: [{ items: ["crumpled_invitation"], chance: 0.5 }, { items: ["barrow_silver"], chance: 0.5 }, { items: ["bone"], chance: 0.5, count: [1, 3] }, { items: ["potion"], chance: 0.25 }] },
  mad_wanderer: { gold: [8, 15], entries: [{ items: ["potion"], chance: 0.18 }] },
  mad_woodcutter: { gold: [10, 18], entries: [{ items: ["potion"], chance: 0.2 }, { items: ["wire_snare"], chance: 0.15 }] },
  mad_howler: { gold: [11, 19], entries: [{ items: ["potion"], chance: 0.2 }] },
  dwarf_bat: { gold: [0, 3], entries: [{ items: ["bat_leather"], chance: 0.5 }] },
  forest_bat: { gold: [0, 4], entries: [{ items: ["bat_leather"], chance: 0.7 }, { items: ["bat_wing"], chance: 0.3 }] },
  corpse_bat: { gold: [3, 9], entries: [{ items: ["bat_wing"], chance: 0.6, count: [1, 2] }, { items: ["bat_leather"], chance: 0.4 }] },
  raven_vampire_bat: { gold: [14, 25], entries: [{ items: ["bat_wing"], chance: 0.9, count: [1, 3] }, { items: ["blood_flask"], chance: 0.12 }] },
  edge_vampire_bat: { gold: [18, 32], entries: [{ items: ["bat_wing"], chance: 0.95, count: [2, 3] }, { items: ["blood_flask"], chance: 0.18 }] },
  forest_demon: { gold: [16, 30], entries: [{ items: ["demon_heartwood"], chance: 0.7 }, { items: ["bone"], chance: 0.5, count: [1, 3] }, { items: ["potion"], chance: 0.25 }] },
  old_forest_demon: { gold: [22, 38], entries: [{ items: ["demon_heartwood"], chance: 0.85, count: [1, 2] }, { items: ["bone"], chance: 0.5, count: [1, 3] }, { items: ["ghoul_salve"], chance: 0.12 }] },
  shore_crab: { gold: [0, 0], entries: [{ items: ["crab_meat"], chance: 0.7, count: [1, 2] }, { items: ["crab_shell"], chance: 0.5 }] },
  stone_crab: { gold: [0, 0], entries: [{ items: ["crab_meat"], chance: 0.7, count: [1, 3] }, { items: ["crab_shell"], chance: 0.75 }] },
  moonsick: { gold: [10, 18], entries: [{ items: ["potion"], chance: 0.15 }] },
  half_turned: { gold: [13, 23], entries: [{ items: ["potion"], chance: 0.15 }] },
  nearly_turned: { gold: [17, 30], entries: [{ items: ["potion"], chance: 0.15 }] },
  wild_werewolf: { gold: [10, 19], entries: [{ items: ["werewolf_pelt"], chance: 0.55 }, { items: ["potion"], chance: 0.2 }] },
  raven_werewolf: { gold: [13, 24], entries: [{ items: ["werewolf_pelt"], chance: 0.6 }, { items: ["potion"], chance: 0.2 }] },
  edge_werewolf: { gold: [17, 30], entries: [{ items: ["werewolf_pelt"], chance: 0.65 }, { items: ["potion"], chance: 0.2 }] },
  forest_light: { gold: [6, 13], entries: [{ items: ["wisp_glow"], chance: 0.6, count: [1, 2] }, { items: ["cold_spark"], chance: 0.3 }, { items: ["potion"], chance: 0.15 }] },
  bog_light: { gold: [8, 16], entries: [{ items: ["wisp_glow"], chance: 0.6, count: [1, 2] }, { items: ["cold_spark"], chance: 0.3 }, { items: ["potion"], chance: 0.15 }] },
  hill_light: { gold: [10, 18], entries: [{ items: ["wisp_glow"], chance: 0.6, count: [1, 2] }, { items: ["cold_spark"], chance: 0.3 }, { items: ["potion"], chance: 0.15 }] },
  edge_light: { gold: [12, 22], entries: [{ items: ["wisp_glow"], chance: 0.6, count: [1, 2] }, { items: ["cold_spark"], chance: 0.3 }, { items: ["potion"], chance: 0.15 }] },
  poacher: { gold: [11, 20], entries: [{ items: ["wire_snare"], chance: 0.5 }, { items: ["venison"], chance: 0.4, count: [1, 2] }, { items: ["deer_hide"], chance: 0.25 }, { items: ["potion"], chance: 0.18 }] },
  trapper: { gold: [13, 23], entries: [{ items: ["wire_snare"], chance: 0.6, count: [1, 2] }, { items: ["badger_hair"], chance: 0.25 }, { items: ["potion"], chance: 0.2 }] },
  fur_hunter: { gold: [16, 28], entries: [{ items: ["deer_hide"], chance: 0.5, count: [1, 2] }, { items: ["badger_hair"], chance: 0.35 }, { items: ["wolf_pelt"], chance: 0.25 }, { items: ["potion"], chance: 0.2 }] },
  grey_hunter: { gold: [20, 34], entries: [{ items: ["wolf_pelt"], chance: 0.5, count: [1, 2] }, { items: ["werewolf_pelt"], chance: 0.3 }, { items: ["potion"], chance: 0.25 }] },
  stray_goblin: { gold: [10, 19], entries: [{ items: ["goblin_loot"], chance: 0.55, count: [1, 2] }, { items: ["stolen_goods"], chance: 0.2 }, { items: ["potion"], chance: 0.2 }] },
  stray_slinger: { gold: [11, 20], entries: [{ items: ["goblin_loot"], chance: 0.55, count: [1, 2] }, { items: ["stolen_goods"], chance: 0.2 }, { items: ["potion"], chance: 0.2 }] },
  stray_robber: { gold: [13, 24], entries: [{ items: ["goblin_loot"], chance: 0.6, count: [1, 2] }, { items: ["stolen_goods"], chance: 0.2 }, { items: ["potion"], chance: 0.2 }] },
  stray_axe: { gold: [16, 28], entries: [{ items: ["goblin_loot"], chance: 0.65, count: [1, 2] }, { items: ["stolen_goods"], chance: 0.2 }, { items: ["potion"], chance: 0.2 }] },
  forest_bear: { gold: [0, 0], entries: [{ items: ["honeycomb"], chance: 0.6, count: [1, 2] }, { items: ["grey_pelt"], chance: 0.3 }] },
  old_bear: { gold: [0, 0], entries: [{ items: ["honeycomb"], chance: 0.5, count: [1, 2] }, { items: ["grey_pelt"], chance: 0.45 }] },
  spruce_bear: { gold: [0, 0], entries: [{ items: ["grey_pelt"], chance: 0.65 }] },
  edge_bear: { gold: [0, 0], entries: [{ items: ["grey_pelt"], chance: 0.75, count: [1, 2] }] },
  badger: { gold: [0, 0], entries: [{ items: ["badger_hair"], chance: 0.6 }] },
  old_badger: { gold: [0, 0], entries: [{ items: ["badger_hair"], chance: 0.75, count: [1, 2] }] },
  rare_mad_wanderer: { gold: [32, 60], entries: [{ items: ["potion"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_corpse_bat: { gold: [20, 40], entries: [{ items: ["bat_wing"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_edge_vampire_bat: { gold: [72, 128], entries: [{ items: ["blood_flask"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_old_forest_demon: { gold: [88, 150], entries: [{ items: ["demon_heartwood"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_shore_crab: { gold: [0, 0], entries: [{ items: ["crab_meat"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_forest_revenant: { gold: [32, 64], entries: [{ items: ["church_silver"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_bog_body: { gold: [40, 80], entries: [{ items: ["barrow_silver"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_raven_picked: { gold: [48, 92], entries: [{ items: ["scout_feather"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_frozen_guest: { gold: [68, 120], entries: [{ items: ["crumpled_invitation"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_forest_light: { gold: [24, 52], entries: [{ items: ["wisp_glow"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_edge_light: { gold: [48, 88], entries: [{ items: ["wisp_glow"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_poacher: { gold: [44, 80], entries: [{ items: ["wire_snare"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_grey_hunter: { gold: [80, 136], entries: [{ items: ["wolf_pelt"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_stray_goblin: { gold: [40, 76], entries: [{ items: ["goblin_loot"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_stray_axe: { gold: [64, 112], entries: [{ items: ["goblin_loot"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_forest_bear: { gold: [0, 0], entries: [{ items: ["honeycomb"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_edge_bear: { gold: [0, 0], entries: [{ items: ["grey_pelt"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_badger: { gold: [0, 0], entries: [{ items: ["badger_hair"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  cold_wisp: { gold: [2, 7], entries: [{ items: ["cold_spark"], chance: 0.5 }, { items: ["minor_potion"], chance: 0.15 }] },
  grave_wisp: { gold: [8, 16], entries: [{ items: ["cold_spark"], chance: 0.6, count: [1, 2] }, { items: ["potion"], chance: 0.15 }] },
  goblin: { gold: [3, 9], entries: [{ items: ["goblin_loot"], chance: 0.5 }, { items: ["minor_potion"], chance: 0.15 }, { items: ["cloth_pouch"], chance: 0.03 }] },
  goblin_archer: { gold: [3, 9], entries: [{ items: ["goblin_loot"], chance: 0.5 }, { items: ["minor_potion"], chance: 0.15 }, { items: ["cloth_pouch"], chance: 0.03 }] },
  goblin_raider: { gold: [12, 22], entries: [{ items: ["goblin_loot"], chance: 0.6, count: [1, 2] }, { items: ["potion"], chance: 0.2 }, { items: ["hiker_pack"], chance: 0.015 }] },
  barnas_tollman: { gold: [9, 18], entries: [{ items: ["goblin_loot"], chance: 0.55 }, { items: ["potion"], chance: 0.15 }] },
  barnas_sneak: { gold: [7, 15], entries: [{ items: ["stolen_goods"], chance: 0.55 }, { items: ["potion"], chance: 0.18 }] },
  barnas_warrior: { gold: [13, 24], entries: [{ items: ["barnas_standard"], chance: 0.5 }, { items: ["potion"], chance: 0.22 }] },
  barnas_hexer: { gold: [12, 22], entries: [{ items: ["goblin_loot"], chance: 0.6, count: [1, 2] }, { items: ["viper_venom"], chance: 0.3 }, { items: ["potion"], chance: 0.25 }] },
  barnas_tollmaster: { gold: [60, 95], entries: [{ items: ["toll_ledger"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 2] }, { items: ["wight_helm", "wight_greaves", "ember_shield"], chance: 0.4 }, { items: ["hiker_pack"], chance: 0.1 }] },
  barnas_chief: { gold: [140, 220], entries: [{ items: ["guldtanden"], chance: 1 }, { items: ["potion"], chance: 1, count: [2, 4] }, { items: ["ash_belt", "ash_gloves", "ash_shoulders", "ember_amulet"], chance: 0.5 }, { items: ["barnas_standard"], chance: 1, count: [1, 2] }, { items: ["adventurer_pack"], chance: 0.1 }] },
  humbai_scout: { gold: [9, 18], entries: [{ items: ["humbai_charm"], chance: 0.45 }, { items: ["potion"], chance: 0.18 }] },
  humbai_spear: { gold: [11, 20], entries: [{ items: ["humbai_charm"], chance: 0.5 }, { items: ["potion"], chance: 0.2 }] },
  humbai_seer: { gold: [13, 24], entries: [{ items: ["humbai_charm"], chance: 0.6 }, { items: ["moon_dew"], chance: 0.3 }, { items: ["potion"], chance: 0.25 }] },
  humbai_leader: { gold: [2, 6], entries: [] },
  humbai_trader: { gold: [2, 6], entries: [] },
  orc_envoy: { gold: [2, 6], entries: [] },
  goblin_chief: { gold: [35, 60], entries: [{ items: ["goblin_loot"], chance: 1, count: [2, 4] }, { items: ["potion"], chance: 1, count: [1, 2] }, { items: ["silver_ring", "silver_amulet", "heath_belt"], chance: 0.4 }, { items: ["leather_pack"], chance: 0.15 }] },
  farm_nisse: { gold: [1, 3], entries: [{ items: ["nisse_button"], chance: 0.6 }] },
  forest_nisse: { gold: [3, 6], entries: [{ items: ["nisse_button"], chance: 0.7, count: [1, 2] }] },
  ellepige: { gold: [0, 0], entries: [{ items: ["moon_dew"], chance: 0.7, count: [1, 2] }] },
  rare_roe_deer: { gold: [0, 0], entries: [{ items: ["venison"], chance: 1, count: [2, 4] }, { items: ["copper_ring", "copper_earring", "wool_cloak", "leather_bracers"], chance: 1 }, { items: ["white_doe_cord"], chance: 0.6 }, { items: ["minor_potion"], chance: 1, count: [1, 3] }] },
  rare_red_deer: { gold: [0, 0], entries: [{ items: ["venison"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["white_doe_cord"], chance: 0.3 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_stag: { gold: [0, 0], entries: [{ items: ["antler_tine"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_rut_stag: { gold: [0, 0], entries: [{ items: ["antler_tine"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_viper: { gold: [0, 0], entries: [{ items: ["viper_venom"], chance: 1, count: [2, 4] }, { items: ["copper_ring", "copper_earring", "wool_cloak", "leather_bracers"], chance: 1 }, { items: ["minor_potion"], chance: 1, count: [1, 3] }] },
  rare_black_viper: { gold: [0, 0], entries: [{ items: ["viper_venom"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_river_viper: { gold: [0, 0], entries: [{ items: ["viper_venom"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["lindworm_belt"], chance: 0.5 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_wild_boar: { gold: [0, 0], entries: [{ items: ["boar_bristle"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_boar_sow: { gold: [0, 0], entries: [{ items: ["boar_bristle"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_tusker: { gold: [0, 0], entries: [{ items: ["boar_tusk"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_grey_wolf: { gold: [0, 0], entries: [{ items: ["wolf_pelt"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["greyleg_cloak"], chance: 0.6 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_winter_wolf: { gold: [0, 0], entries: [{ items: ["wolf_pelt"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["fimbul_cloak"], chance: 0.5 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_fell_wolf: { gold: [0, 0], entries: [{ items: ["wolf_pelt"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["fimbul_cloak"], chance: 0.3 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_cold_wisp: { gold: [12, 35], entries: [{ items: ["cold_spark"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["blue_light_earring"], chance: 0.3 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_grave_wisp: { gold: [48, 80], entries: [{ items: ["cold_spark"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["blue_light_earring"], chance: 0.3 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_barnas_tollman: { gold: [45, 75], entries: [{ items: ["wight_helm", "wight_greaves", "wight_mail", "heath_cloak", "silver_ring"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_barnas_sneak: { gold: [45, 75], entries: [{ items: ["stolen_goods"], chance: 1, count: [2, 4] }, { items: ["wight_helm", "wight_greaves", "wight_mail", "heath_cloak", "silver_ring"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_barnas_warrior: { gold: [72, 110], entries: [{ items: ["barnas_standard"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_barnas_hexer: { gold: [72, 110], entries: [{ items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_humbai_scout: { gold: [60, 95], entries: [{ items: ["humbai_charm"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_humbai_spear: { gold: [72, 110], entries: [{ items: ["humbai_charm"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_humbai_seer: { gold: [72, 110], entries: [{ items: ["humbai_charm"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_goblin: { gold: [18, 45], entries: [{ items: ["goblin_loot"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_goblin_archer: { gold: [18, 45], entries: [{ items: ["goblin_loot"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_goblin_raider: { gold: [72, 110], entries: [{ items: ["goblin_loot"], chance: 1, count: [2, 4] }, { items: ["ash_ring", "ember_earring", "ash_cloak", "ash_boots", "ember_amulet"], chance: 1 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_farm_nisse: { gold: [6, 15], entries: [{ items: ["nisse_button"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["nisse_mittens"], chance: 0.6 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_forest_nisse: { gold: [18, 30], entries: [{ items: ["nisse_button"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["nisse_mittens"], chance: 0.4 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
  rare_ellepige: { gold: [0, 0], entries: [{ items: ["moon_dew"], chance: 1, count: [2, 4] }, { items: ["silver_ring", "silver_earring", "heath_cloak", "heath_boots"], chance: 1 }, { items: ["white_doe_cord"], chance: 0.4 }, { items: ["potion"], chance: 1, count: [1, 3] }] },
};

/**
 * Udstyr til de nye pladser (ansigt, hals, ører, skuldre, ryg, arme, hænder, bælte, fødder, fingre), i tre
 * trin efter monstrets eget niveau. Én linje i byttet: en tilfældig af trinnets ti genstande.
 */
export const ACCESSORY_TIERS: ReadonlyArray<{ minLevel: number; chance: number; items: readonly ItemId[] }> = [
  {
    minLevel: 1,
    chance: 0.03,
    items: ["cloth_mask", "tooth_cord", "copper_earring", "copper_ring", "padded_shoulders", "wool_cloak", "leather_bracers", "work_gloves", "leather_belt", "walking_boots"],
  },
  {
    minLevel: 5,
    chance: 0.04,
    items: ["bone_mask", "silver_amulet", "silver_earring", "silver_ring", "heath_shoulders", "heath_cloak", "heath_bracers", "heath_gloves", "heath_belt", "heath_boots"],
  },
  {
    minLevel: 10,
    chance: 0.03,
    items: ["ash_mask", "ember_amulet", "ember_earring", "ash_ring", "ash_shoulders", "ash_cloak", "ash_bracers", "ash_gloves", "ash_belt", "ash_boots"],
  },
];

/** Bytte-linjen med udstyr til de nye pladser for et monster på dette niveau (eliter og sjældne: dobbelt chance). */
export function accessoryLoot(level: number, elite = false): LootEntry {
  const tier = [...ACCESSORY_TIERS].reverse().find((t) => level >= t.minLevel) ?? ACCESSORY_TIERS[0]!;
  return { items: tier.items, chance: elite ? tier.chance * 2 : tier.chance };
}

/** Dyr bærer ikke ringe og kapper, og nisserne passer på deres. */
const ACCESSORY_FREE_FACTIONS: readonly string[] = ["plateauets_dyr", "dalens_dyr", "nisserne"];

/** Byernes vagter taber heller ikke smykker. */
const GUARD_KINDS: readonly string[] = ["floddal_guard", "lindevang_guard", "caravan_guard", "heath_guard", "forest_guard", "humbai_leader", "humbai_trader", "orc_envoy"];

/** Startdata: lægges i databasen første gang, og kan derefter ændres der. Alle monstre (undtagen dyr og byernes vagter) kan tabe udstyr til de nye pladser. */
export const DEFAULT_LOOT_TABLES: Readonly<Record<MonsterKind, LootTable>> = Object.fromEntries(
  Object.entries(DEFAULT_LOOT_TABLES_BASE).map(([kind, table]) => {
    const m = DEFAULT_MONSTERS.find((d) => d.kind === kind);
    const arsenal = arsenalLoot(kind);
    if (arsenal.length > 0) table = { ...table, entries: [...table.entries, ...arsenal] };
    return [kind, m && !GUARD_KINDS.includes(kind) && !ACCESSORY_FREE_FACTIONS.includes(m.faction) ? { ...table, entries: [...table.entries, accessoryLoot(m.level, !!(m.elite || m.rare))] } : table];
  }),
);

/**
 * Chancen for at et stykke udstyr på en FAST plads (bosser, skytters våben), også falder, når
 * monstret dør. Tilfældigt udstyr falder altid (se GEAR_CARRY_CHANCE).
 */
export const GEAR_DROP_CHANCE: Readonly<Record<Rarity, number>> = { common: 0.4, uncommon: 0.02, rare: 0.002, epic: 0 };

/**
 * Chancen for at et monster bærer et tilfældigt stykke udstyr af den sjældenhed (ganget med
 * dropBoost). Det, et monster bærer på en tilfældig plads, falder altid; derfor er det
 * bærechancen, der gør sjældent udstyr sjældent. Faste pladser (chance 1) følger GEAR_DROP_CHANCE.
 */
export const GEAR_CARRY_CHANCE: Readonly<Record<Rarity, number>> = { common: 0.12, uncommon: 0.015, rare: 0.0015, epic: 0 };

/**
 * Hvor ofte udstyr fra byttelinjerne falder i forhold til tallene i indholdet (6.165). Magisk udstyr skal være noget
 * særligt: på vejen til niveau 25 finder man omtrent en halv snes stykker på almindelige fjender. Navngivne sjældne
 * fjender er gavmilde, for dem møder man sjældent. Bossernes episke ting har deres egne regler (bossLoot.ts).
 */
export type LootSource = "common" | "rare" | "boss";
export const GEAR_LINE_FACTOR: Readonly<Record<LootSource, Readonly<Record<Rarity, number>>>> = {
  common: { common: 0.5, uncommon: 0.2, rare: 0.1, epic: 0.1 },
  rare: { common: 1, uncommon: 0.5, rare: 0.25, epic: 0.1 },
  boss: { common: 1, uncommon: 0.5, rare: 0.5, epic: 0 },
};
/** Hvad figuren kan få af udstyr fra liget: alt, kun almindeligt (en triviel fjende) eller intet (bossen har givet i dag). */
export type GearAccess = "all" | "plain" | "none";
export const gearAllowed = (id: ItemId, access: GearAccess): boolean =>
  access === "all" || ITEMS[id]?.kind !== "equipment" || (access === "plain" && ITEMS[id]!.rarity === "common");

/** Faste pladser (chance 1: bossernes kendetegn, skytternes våben, klassernes hovedvåben) følger GEAR_DROP_CHANCE. */
const rollsOf = (kind: MonsterKind, cls?: CharacterModel) => MONSTER_GEAR[kind] ?? (cls ? CLASS_GEAR[cls] : undefined) ?? [];

/** Falder det udstyr, et dødt monster bar på denne plads? Tilfældigt udstyr falder altid, fast udstyr efter sjældenhed. */
export function carriedGearDrops(kind: MonsterKind, slot: GearSlot, id: ItemId, random: () => number, boost = 1, cls?: CharacterModel): boolean {
  const roll = rollsOf(kind, cls).find((r) => r.slot === slot);
  if (roll && roll.chance < 1) return true;
  return gearDrops(id, random, boost);
}

/** Falder dette stykke udstyr fra et dødt monster? `boost` ganger chancen (sjældne fjender og bosser). */
export function gearDrops(id: ItemId, random: () => number = Math.random, boost = 1): boolean {
  const def = ITEMS[id];
  return !def || random() < Math.min(1, GEAR_DROP_CHANCE[def.rarity] * boost);
}

/** Én plads på et monster: chancen for at den er fyldt, og hvad der kan sidde der (med vægte). */
export interface GearSlotRoll {
  slot: GearSlot;
  chance: number;
  items: ReadonlyArray<readonly [ItemId, number]>;
}

/**
 * Hvad monstre kan bære. Det rulles, når monstret dukker op, ses på det,
 * påvirker dets styrke og falder, når det dør: en skeletkriger med en
 * økse taber øksen, og de fleste har slet ikke noget våben.
 */
const DEFAULT_MONSTER_GEAR_BASE: Readonly<Record<MonsterKind, readonly GearSlotRoll[]>> = {
  skeleton_captain: [
    { slot: "mainHand", chance: 1, items: [["bone_blade", 3], ["bone_axe", 1]] },
    { slot: "offHand", chance: 1, items: [["warrior_shield", 3], ["bone_tower_shield", 1]] },
    { slot: "head", chance: 1, items: [["skeleton_helmet", 1]] },
  ],
  skeleton_king: [
    { slot: "mainHand", chance: 1, items: [["bone_blade", 1]] },
    { slot: "offHand", chance: 1, items: [["bone_tower_shield", 1]] },
    { slot: "head", chance: 1, items: [["bone_crown", 1]] },
  ],
  skeleton_minion: [
    { slot: "mainHand", chance: 0.4, items: [["bone_blade", 6], ["worn_sword", 2], ["worn_knife", 2], ["hand_axe", 1]] },
    { slot: "offHand", chance: 0.12, items: [["small_bone_shield", 4], ["wooden_shield", 1]] },
    { slot: "head", chance: 0.1, items: [["leather_cap", 1]] },
    { slot: "chest", chance: 0.08, items: [["padded_vest", 1]] },
    { slot: "legs", chance: 0.08, items: [["cloth_trousers", 1]] },
  ],
  skeleton_warrior: [
    {
      slot: "mainHand",
      chance: 0.55,
      items: [["bone_axe", 5], ["steel_sword", 2], ["hand_axe", 2], ["greatsword", 0.4], ["war_axe", 0.4]],
    },
    {
      slot: "offHand",
      chance: 0.4,
      items: [["warrior_shield", 5], ["bone_shield", 4], ["badge_shield", 1], ["bone_tower_shield", 0.5], ["spike_shield", 0.4]],
    },
    { slot: "head", chance: 0.3, items: [["skeleton_helmet", 6], ["knight_helmet", 1], ["bone_crown", 0.3]] },
    { slot: "chest", chance: 0.2, items: [["padded_vest", 4], ["chainmail", 3], ["bone_plate", 0.4]] },
    { slot: "legs", chance: 0.2, items: [["cloth_trousers", 3], ["leather_leggings", 3], ["bone_greaves", 0.4]] },
  ],
  skeleton_rogue: [
    // Skytter har altid en armbrøst; de fleste er rustne.
    { slot: "mainHand", chance: 1, items: [["rusty_crossbow", 8], ["light_crossbow", 2]] },
    { slot: "offHand", chance: 0.25, items: [["worn_offhand_knife", 3], ["sharp_offhand_knife", 1]] },
    { slot: "head", chance: 0.4, items: [["leather_cap", 4], ["skeleton_helmet", 1]] },
    { slot: "chest", chance: 0.1, items: [["padded_vest", 2], ["chainmail", 1]] },
    { slot: "legs", chance: 0.15, items: [["leather_leggings", 1]] },
  ],
  skeleton_mage: [
    { slot: "mainHand", chance: 0.4, items: [["apprentice_staff", 4], ["wand", 3], ["bone_staff", 1]] },
    { slot: "offHand", chance: 0.15, items: [["spellbook", 3], ["grimoire", 0.5]] },
    { slot: "head", chance: 0.6, items: [["skeleton_mage_hat", 5], ["mage_hat", 1]] },
  ],
  skeleton_knight: [
    { slot: "mainHand", chance: 0.8, items: [["knights_longsword", 5], ["reaver_axe", 3], ["templar_greatsword", 0.4], ["dread_cleaver", 0.4]] },
    { slot: "offHand", chance: 0.5, items: [["ember_shield", 5], ["grave_bulwark", 0.5]] },
    { slot: "head", chance: 0.4, items: [["wight_helm", 5], ["ash_crown", 0.4]] },
    { slot: "chest", chance: 0.3, items: [["wight_mail", 4], ["ash_plate", 0.4]] },
    { slot: "legs", chance: 0.3, items: [["wight_greaves", 4], ["ash_greaves", 0.4]] },
  ],
  skeleton_marksman: [
    { slot: "mainHand", chance: 1, items: [["ash_crossbow", 6], ["dread_crossbow", 0.6]] },
    { slot: "head", chance: 0.5, items: [["leather_cap", 3], ["wight_helm", 1]] },
    { slot: "chest", chance: 0.2, items: [["wight_mail", 1]] },
    { slot: "legs", chance: 0.2, items: [["wight_greaves", 1]] },
  ],
  skeleton_necromancer: [
    { slot: "mainHand", chance: 0.8, items: [["ash_wand", 4], ["lich_staff", 0.5], ["bone_staff", 1]] },
    { slot: "offHand", chance: 0.4, items: [["ash_tome", 4], ["necro_grimoire", 0.5]] },
    { slot: "head", chance: 0.7, items: [["skeleton_mage_hat", 5]] },
  ],
  skeleton_brute: [
    { slot: "mainHand", chance: 0.9, items: [["reaver_axe", 3], ["dread_cleaver", 0.4], ["greatsword", 0.3]] },
    { slot: "offHand", chance: 0.3, items: [["ember_shield", 3]] },
    { slot: "head", chance: 0.3, items: [["wight_helm", 3], ["ash_crown", 0.3]] },
    { slot: "chest", chance: 0.4, items: [["wight_mail", 3], ["ash_plate", 0.4]] },
  ],
  skeleton_warlord: [
    { slot: "mainHand", chance: 1, items: [["dread_cleaver", 1]] },
    { slot: "offHand", chance: 1, items: [["grave_bulwark", 1]] },
    { slot: "head", chance: 1, items: [["warlords_crown", 1]] },
    { slot: "chest", chance: 1, items: [["warlords_plate", 1]] },
  ],
  // Vampyrerne bærer Blodlinjens udstyr (altid et våben; resten sjældent).
  vampire_thrall: [
    { slot: "mainHand", chance: 1, items: [["reaver_axe", 4], ["bloodline_cleaver", 1]] },
    { slot: "head", chance: 0.3, items: [["wight_helm", 3], ["bloodline_helm", 1]] },
    { slot: "chest", chance: 0.3, items: [["wight_mail", 3], ["bloodline_plate", 1]] },
  ],
  vampire_bride: [
    { slot: "mainHand", chance: 1, items: [["knights_longsword", 4], ["bloodline_blade", 1]] },
    { slot: "head", chance: 0.3, items: [["bloodline_helm", 1]] },
    { slot: "legs", chance: 0.3, items: [["wight_greaves", 3], ["bloodline_greaves", 1]] },
  ],
  vampire_alchemist: [
    { slot: "mainHand", chance: 1, items: [["ash_wand", 4], ["bloodline_scepter", 1]] },
    { slot: "offHand", chance: 0.4, items: [["ash_tome", 3], ["necro_grimoire", 1]] },
    { slot: "head", chance: 0.5, items: [["mage_hat", 1]] },
  ],
  vampire_guard: [
    { slot: "mainHand", chance: 1, items: [["knights_longsword", 4], ["bloodline_blade", 1]] },
    { slot: "offHand", chance: 0.8, items: [["ember_shield", 3], ["grave_bulwark", 1]] },
    { slot: "head", chance: 0.5, items: [["wight_helm", 3], ["bloodline_helm", 1]] },
    { slot: "chest", chance: 0.5, items: [["wight_mail", 3], ["bloodline_plate", 1]] },
    { slot: "legs", chance: 0.4, items: [["wight_greaves", 3], ["bloodline_greaves", 1]] },
  ],
  vampire_librarian: [
    { slot: "mainHand", chance: 1, items: [["bloodline_scepter", 1]] },
    { slot: "offHand", chance: 1, items: [["necro_grimoire", 1]] },
    { slot: "head", chance: 1, items: [["bloodline_helm", 1]] },
  ],
  // Frostalferne bærer stave og scepter (sjældent alfernes bedste); Kæmpegenfærdet sit eget kæmpestål.
  frostalf_mage: [
    { slot: "mainHand", chance: 1, items: [["bloodline_scepter", 4], ["aurora_staff", 1]] },
    { slot: "head", chance: 0.3, items: [["rimeweave_hood", 1]] },
  ],
  frostalf_priest: [{ slot: "mainHand", chance: 1, items: [["holy_rod", 4], ["aurora_scepter", 1]] }],
  frostalf_rimemage: [
    { slot: "mainHand", chance: 1, items: [["aurora_staff", 1]] },
    { slot: "chest", chance: 0.3, items: [["rimeweave_robe", 1]] },
  ],
  frostalf_tidemage: [
    { slot: "mainHand", chance: 1, items: [["aurora_staff", 1]] },
    { slot: "offHand", chance: 0.3, items: [["rime_tome", 1]] },
  ],
  frostalf_lightwarden: [{ slot: "mainHand", chance: 1, items: [["aurora_scepter", 1]] }],
  frostalf_judge: [
    { slot: "mainHand", chance: 1, items: [["aurora_scepter", 1]] },
    { slot: "head", chance: 0.3, items: [["alfsilver_circlet", 1]] },
  ],
  frostalf_warden: [
    { slot: "mainHand", chance: 1, items: [["aurora_staff", 1]] },
    { slot: "head", chance: 1, items: [["alfsilver_circlet", 1]] },
  ],
  giant_wraith: [{ slot: "mainHand", chance: 1, items: [["giant_axe", 1]] }],
  // Fangekælderen (6.98): hoffets folk bærer Blodlinjens og Fangevogterens udstyr; Den gamle slægts riddere gammelt stål.
  // De glemte fanger går i laser: kun et par slidte bukser.
  forgotten_prisoner: [{ slot: "legs", chance: 1, items: [["cloth_trousers", 1]] }],
  jailer_grunt: [
    { slot: "mainHand", chance: 1, items: [["reaver_axe", 4], ["bloodline_cleaver", 1]] },
    { slot: "head", chance: 0.3, items: [["wight_helm", 3], ["warden_helm", 1]] },
  ],
  tormentor: [{ slot: "mainHand", chance: 1, items: [["bloodline_cleaver", 1]] }],
  blood_tapper: [{ slot: "mainHand", chance: 1, items: [["ash_wand", 3], ["bloodline_scepter", 1]] }],
  surgeon: [{ slot: "mainHand", chance: 1, items: [["surgeon_scalpel", 1]] }],
  iron_maiden: [{ slot: "mainHand", chance: 1, items: [["bloodline_blade", 1]] }],
  the_warden: [
    { slot: "mainHand", chance: 1, items: [["bloodline_cleaver", 1]] },
    { slot: "head", chance: 1, items: [["warden_helm", 1]] },
    { slot: "chest", chance: 1, items: [["warden_plate", 1]] },
    { slot: "legs", chance: 1, items: [["warden_greaves", 1]] },
  ],
  bone_warden: [{ slot: "mainHand", chance: 1, items: [["bone_axe", 3], ["war_axe", 1]] }],
  kin_knight: [
    { slot: "mainHand", chance: 1, items: [["knights_longsword", 3], ["bloodline_blade", 1]] },
    { slot: "head", chance: 0.5, items: [["wight_helm", 1]] },
  ],
  progenitor: [{ slot: "mainHand", chance: 1, items: [["vrad_blade", 1]] }],
  // Dalen omkring Floddal (6.139): Kragebanden bærer det, de har stjålet; klosterets døde deres gamle grej.
  crow_robber: [
    { slot: "mainHand", chance: 1, items: [["worn_sword", 5], ["hand_axe", 4], ["steel_sword", 1]] },
    { slot: "offHand", chance: 0.25, items: [["wooden_shield", 4], ["barbarian_shield", 1]] },
    { slot: "head", chance: 0.4, items: [["leather_cap", 5], ["knight_helmet", 1]] },
    { slot: "chest", chance: 0.12, items: [["padded_vest", 3], ["chainmail", 1]] },
    { slot: "legs", chance: 0.12, items: [["cloth_trousers", 2], ["leather_leggings", 1]] },
  ],
  road_sellsword: [
    { slot: "mainHand", chance: 1, items: [["steel_sword", 4], ["hand_axe", 3]] },
    { slot: "offHand", chance: 0.4, items: [["wooden_shield", 3], ["barbarian_shield", 1]] },
    { slot: "chest", chance: 0.6, items: [["padded_vest", 3], ["chainmail", 1]] },
    { slot: "legs", chance: 0.6, items: [["leather_leggings", 1]] },
  ],
  crow_archer: [
    { slot: "mainHand", chance: 1, items: [["rusty_crossbow", 7], ["light_crossbow", 2]] },
    { slot: "offHand", chance: 0.2, items: [["worn_offhand_knife", 3], ["sharp_offhand_knife", 1]] },
    { slot: "head", chance: 0.5, items: [["leather_cap", 1]] },
    { slot: "chest", chance: 0.1, items: [["padded_vest", 1]] },
  ],
  crow_captain: [
    { slot: "mainHand", chance: 1, items: [["war_axe", 1]] },
    { slot: "chest", chance: 1, items: [["chainmail", 1]] },
  ],
  cloister_monk: [
    { slot: "mainHand", chance: 1, items: [["wand", 4], ["bone_staff", 1]] },
    { slot: "offHand", chance: 0.15, items: [["spellbook", 3], ["grimoire", 1]] },
    { slot: "head", chance: 0.2, items: [["skeleton_mage_hat", 1]] },
  ],
  cloister_guard: [
    { slot: "mainHand", chance: 1, items: [["steel_sword", 4], ["bone_axe", 3], ["greatsword", 0.4]] },
    { slot: "offHand", chance: 0.4, items: [["warrior_shield", 4], ["bone_tower_shield", 1]] },
    { slot: "head", chance: 0.3, items: [["skeleton_helmet", 5], ["wight_helm", 1]] },
    { slot: "chest", chance: 0.2, items: [["chainmail", 4], ["bone_plate", 1]] },
  ],
  black_abbot: [{ slot: "mainHand", chance: 1, items: [["bone_staff", 1]] }],
  // Krypten under klosteret (6.189).
  silent_brother: [{ slot: "mainHand", chance: 1, items: [["hand_axe", 2], ["worn_sword", 2], ["steel_sword", 1]] }],
  the_listener: [
    { slot: "mainHand", chance: 1, items: [["steel_sword", 4], ["bone_axe", 3]] },
    { slot: "offHand", chance: 0.3, items: [["warrior_shield", 4], ["bone_tower_shield", 1]] },
    { slot: "head", chance: 0.3, items: [["skeleton_helmet", 4], ["wight_helm", 1]] },
  ],
  nameless_whisper: [
    { slot: "mainHand", chance: 1, items: [["wand", 4], ["bone_staff", 1]] },
    { slot: "head", chance: 0.2, items: [["skeleton_mage_hat", 1]] },
  ],
  bone_scribe: [{ slot: "mainHand", chance: 1, items: [["bone_staff", 1]] }, { slot: "head", chance: 1, items: [["skeleton_mage_hat", 1]] }],
  chained_brother: [{ slot: "mainHand", chance: 1, items: [["bone_axe", 3], ["war_axe", 1]] }],
  cellar_master: [{ slot: "mainHand", chance: 1, items: [["war_axe", 1]] }],
  scribe_spirit: [{ slot: "mainHand", chance: 1, items: [["bone_staff", 1]] }],
  last_scribe: [{ slot: "mainHand", chance: 1, items: [["bone_staff", 1]] }],
  kings_hird: [
    { slot: "mainHand", chance: 1, items: [["knights_longsword", 2], ["steel_sword", 3], ["bone_axe", 2]] },
    { slot: "offHand", chance: 0.6, items: [["bone_tower_shield", 3], ["grave_bulwark", 0.5]] },
    { slot: "head", chance: 0.6, items: [["wight_helm", 3], ["ash_crown", 0.3]] },
    { slot: "chest", chance: 0.25, items: [["wight_mail", 3], ["ash_plate", 0.3]] },
  ],
  nameless_king: [
    { slot: "mainHand", chance: 1, items: [["knights_longsword", 1]] },
    { slot: "head", chance: 1, items: [["ash_crown", 1]] },
    { slot: "chest", chance: 1, items: [["ash_plate", 1]] },
  ],
  // Karavanepladsens egn (6.142).
  crow_smuggler: [
    { slot: "mainHand", chance: 1, items: [["steel_sword", 4], ["knights_longsword", 1]] },
    { slot: "offHand", chance: 0.3, items: [["badge_shield", 1]] },
    { slot: "head", chance: 0.4, items: [["leather_cap", 1]] },
    { slot: "chest", chance: 0.2, items: [["padded_vest", 2], ["chainmail", 1]] },
  ],
  barrow_warrior: [
    { slot: "mainHand", chance: 1, items: [["steel_sword", 3], ["bone_axe", 2], ["knights_longsword", 1]] },
    { slot: "offHand", chance: 0.6, items: [["bone_tower_shield", 3], ["grave_bulwark", 0.5]] },
    { slot: "head", chance: 0.4, items: [["wight_helm", 3], ["ash_crown", 0.4]] },
    { slot: "chest", chance: 0.2, items: [["wight_mail", 3], ["ash_plate", 0.4]] },
  ],
  orc_scout: [
    { slot: "mainHand", chance: 1, items: [["hunting_bow", 5], ["gloom_bow", 0.5]] },
    { slot: "legs", chance: 0.12, items: [["leather_leggings", 1]] },
  ],
  orc_warrior: [
    { slot: "mainHand", chance: 1, items: [["double_axe", 4], ["war_axe", 3], ["reaver_double_axe", 0.6]] },
    { slot: "head", chance: 0.2, items: [["wight_helm", 1]] },
    { slot: "legs", chance: 0.15, items: [["wight_greaves", 3], ["ash_greaves", 0.5]] },
  ],
  orc_shaman: [{ slot: "mainHand", chance: 1, items: [["bone_staff", 4], ["lich_staff", 0.4]] }],
  orc_warlord: [{ slot: "mainHand", chance: 1, items: [["reaver_double_axe", 1]] }],
  orc_lieutenant: [{ slot: "mainHand", chance: 1, items: [["reaver_double_axe", 1]] }],
  orc_smith: [{ slot: "mainHand", chance: 1, items: [["reaver_double_axe", 1]] }],
  orc_matriarch: [{ slot: "mainHand", chance: 1, items: [["lich_staff", 1]] }],
  orc_archer: [{ slot: "mainHand", chance: 1, items: [["gloom_bow", 1]] }],
  orc_ironguard: [{ slot: "mainHand", chance: 1, items: [["war_axe", 3], ["reaver_double_axe", 1]] }],
  orc_bloodshaman: [{ slot: "mainHand", chance: 1, items: [["bone_staff", 3], ["lich_staff", 1]] }],
  orc_champion: [{ slot: "mainHand", chance: 1, items: [["reaver_double_axe", 1]] }],
  // Goblinerne har det, andre har smidt væk (6.145).
  goblin: [{ slot: "mainHand", chance: 1, items: [["worn_knife", 3], ["worn_sword", 2], ["hand_axe", 1]] }],
  goblin_archer: [{ slot: "mainHand", chance: 1, items: [["rusty_crossbow", 1]] }],
  goblin_raider: [{ slot: "mainHand", chance: 1, items: [["bone_axe", 2], ["steel_sword", 1]] }],
  barnas_tollman: [{ slot: "mainHand", chance: 1, items: [["hand_axe", 2], ["worn_sword", 2], ["steel_sword", 1]] }],
  barnas_sneak: [{ slot: "mainHand", chance: 1, items: [["light_crossbow", 1]] }],
  barnas_warrior: [{ slot: "mainHand", chance: 1, items: [["war_axe", 2], ["bone_axe", 1]] }],
  barnas_hexer: [{ slot: "mainHand", chance: 1, items: [["wand", 1]] }],
  barnas_tollmaster: [{ slot: "mainHand", chance: 1, items: [["bone_axe", 1]] }],
  barnas_chief: [{ slot: "mainHand", chance: 1, items: [["double_axe", 1]] }],
  humbai_scout: [{ slot: "mainHand", chance: 1, items: [["light_crossbow", 1]] }],
  humbai_spear: [{ slot: "mainHand", chance: 1, items: [["spear", 1]] }],
  humbai_seer: [{ slot: "mainHand", chance: 1, items: [["wand", 1]] }],
  // Ravneskovens beboere (6.200); krybskytterne bruger CLASS_GEAR.
  mad_woodcutter: [{ slot: "mainHand", chance: 1, items: [["double_axe", 1], ["war_axe", 2]] }],
  nameless_watchman: [{ slot: "mainHand", chance: 1, items: [["spear", 3], ["steel_sword", 2]] }],
  raven_picked: [{ slot: "mainHand", chance: 1, items: [["steel_sword", 3], ["bone_axe", 2]] }],
  fallen_hunter: [{ slot: "mainHand", chance: 1, items: [["light_crossbow", 3], ["ash_crossbow", 1]] }],
  invited_knight: [
    { slot: "mainHand", chance: 1, items: [["knights_longsword", 3], ["steel_sword", 2]] },
    { slot: "offHand", chance: 0.5, items: [["bone_tower_shield", 3], ["grave_bulwark", 0.5]] },
    { slot: "head", chance: 0.5, items: [["wight_helm", 3], ["ash_crown", 0.3]] },
  ],
  stray_goblin: [{ slot: "mainHand", chance: 1, items: [["hand_axe", 2], ["worn_sword", 2], ["steel_sword", 1]] }],
  stray_slinger: [{ slot: "mainHand", chance: 1, items: [["light_crossbow", 1]] }],
  stray_robber: [{ slot: "mainHand", chance: 1, items: [["bone_axe", 2], ["steel_sword", 2]] }],
  stray_axe: [{ slot: "mainHand", chance: 1, items: [["double_axe", 2], ["war_axe", 1]] }],
  goblin_chief: [{ slot: "mainHand", chance: 1, items: [["war_axe", 1]] }],
};

/** Sjældne varianter bærer det samme som deres almindelige slægtning, men oftere. */
const richer = (rolls: readonly GearSlotRoll[]): GearSlotRoll[] =>
  rolls.map((r) => ({ ...r, chance: Math.min(1, r.chance * 1.8) }));


export const DEFAULT_MONSTER_GEAR: Readonly<Record<MonsterKind, readonly GearSlotRoll[]>> = {
  ...DEFAULT_MONSTER_GEAR_BASE,
  ...Object.fromEntries(
    DEFAULT_MONSTERS.flatMap((m) =>
      m.rareVariant && DEFAULT_MONSTER_GEAR_BASE[m.kind] ? [[m.rareVariant, richer(DEFAULT_MONSTER_GEAR_BASE[m.kind]!)]] : [],
    ),
  ),
};

/**
 * Tabellerne, der er i brug nu (udskiftes på stedet, se NPCS i npc/npcs.ts).
 * En monstertype uden tabel taber intet / bærer intet.
 */
export const LOOT_TABLES: Record<MonsterKind, LootTable> = { ...DEFAULT_LOOT_TABLES };
export const MONSTER_GEAR: Record<MonsterKind, readonly GearSlotRoll[]> = { ...DEFAULT_MONSTER_GEAR };

/**
 * Hvad et menneskemonster bærer, efter den klasse det blev født som (level 8–10).
 * Det bruges i stedet for MONSTER_GEAR, når monstret har en klasse.
 */
export const CLASS_GEAR: Readonly<Record<CharacterModel, readonly GearSlotRoll[]>> = {
  knight: [
    { slot: "mainHand", chance: 1, items: [["knights_longsword", 4], ["steel_sword", 2], ["templar_greatsword", 1], ["spear", 1.5], ["templar_lance", 0.6]] },
    { slot: "offHand", chance: 0.85, items: [["ember_shield", 3], ["badge_shield", 2], ["grave_bulwark", 1]] },
    { slot: "head", chance: 0.5, items: [["knight_helmet", 1]] },
    { slot: "chest", chance: 0.6, items: [["chainmail", 2], ["wight_mail", 1]] },
  ],
  barbarian: [
    { slot: "mainHand", chance: 1, items: [["reaver_axe", 3], ["war_axe", 2], ["dread_cleaver", 1], ["double_axe", 1.5], ["reaver_double_axe", 0.6]] },
    { slot: "offHand", chance: 0.5, items: [["offhand_axe", 2], ["barbarian_shield", 1]] },
    { slot: "head", chance: 0.6, items: [["barbarian_hat", 1]] },
    { slot: "legs", chance: 0.5, items: [["leather_leggings", 2], ["wight_greaves_leather", 1]] },
  ],
  rogue: [
    { slot: "mainHand", chance: 1, items: [["ash_crossbow", 3], ["light_crossbow", 2], ["dread_crossbow", 1], ["hunting_bow", 1.5], ["ash_longbow", 1.5], ["gloom_bow", 0.5]] },
    // Med en armbrøst i hånden har de ofte en kniv i den anden, til når nogen kommer for tæt på (en bue fylder begge hænder).
    { slot: "offHand", chance: 0.7, items: [["sharp_offhand_knife", 2], ["dusk_offhand_dagger", 1]] },
    { slot: "head", chance: 0.6, items: [["leather_cap", 1]] },
    { slot: "legs", chance: 0.5, items: [["leather_leggings", 1]] },
  ],
  mage: [
    { slot: "mainHand", chance: 1, items: [["ash_wand", 3], ["apprentice_staff", 2], ["lich_staff", 1]] },
    { slot: "offHand", chance: 0.6, items: [["ash_tome", 3], ["spellbook", 2], ["necro_grimoire", 1]] },
    { slot: "head", chance: 0.6, items: [["mage_hat", 1]] },
  ],
  priest: [
    { slot: "mainHand", chance: 1, items: [["holy_rod", 1]] },
    { slot: "chest", chance: 0.8, items: [["blessed_robe", 3], ["novice_robe", 1]] },
    { slot: "legs", chance: 0.4, items: [["cloth_trousers", 1]] },
  ],
};

/** Ruller hvad et nyt monster bærer (et menneskemonster efter sin klasse, se CLASS_GEAR). */
export function rollMonsterGear(kind: MonsterKind, random: () => number = Math.random, cls?: CharacterModel, boost = 1): Equipment {
  const equipment: Equipment = {};
  for (const roll of rollsOf(kind, cls)) {
    // Et tohåndsvåben fylder begge hænder.
    if (roll.slot === "offHand" && equipment.mainHand && ITEMS[equipment.mainHand]?.twoHanded) continue;
    const total = roll.items.reduce((sum, [, w]) => sum + w, 0);
    let pick = random() * total;
    const found = roll.items.find(([, w]) => (pick -= w) < 0) ?? roll.items[roll.items.length - 1]!;
    // Fast plads (chance 1): altid fyldt. Ellers afgør udstyrets sjældenhed, om det bæres.
    const rarity = ITEMS[found[0]]?.rarity ?? "common";
    const carry = roll.chance >= 1 ? 1 : Math.min(roll.chance, GEAR_CARRY_CHANCE[rarity] * boost);
    if (random() >= carry) continue;
    equipment[roll.slot] = found[0];
  }
  return equipment;
}

export interface LootRoll {
  /** Mønter i kobber. */
  copper: number;
  items: ItemStack[];
}

const between = ([min, max]: readonly [number, number], random: () => number) =>
  min + Math.floor(random() * (max - min + 1));

/** Mønterne på liget, i kobber. */
const coins = ([min, max]: readonly [number, number], random: () => number) => Math.round((min + random() * (max - min)) * SILVER * KILL_COIN_FACTOR);

/** Slår udbyttet op for én spiller. */
export function rollLoot(
  kind: MonsterKind,
  model: CharacterModel,
  random: () => number = Math.random,
  progress?: Progress,
  source: LootSource = "common",
  access: GearAccess = "all",
): LootRoll {
  const table = LOOT_TABLES[kind];
  const items: ItemStack[] = [];
  if (!table) return { copper: 0, items };
  for (const entry of table.entries) {
    if (entry.requires && !(progress && meets(entry.requires, progress))) continue;
    if (random() >= entry.chance) continue;
    // Først tingen, så udgaven: en rustning, klassen kan få i tre typer, falder ikke oftere end et våben.
    const options = versionGroups(entry.items, model).filter(([id]) => gearAllowed(id!, access));
    if (options.length === 0) continue;
    const versions = options[Math.min(options.length - 1, Math.floor(random() * options.length))]!;
    const id = versions.length === 1 ? versions[0]! : versions[Math.min(versions.length - 1, Math.floor(random() * versions.length))]!;
    const def = ITEMS[id];
    if (def?.kind === "equipment" && random() >= GEAR_LINE_FACTOR[source][def.rarity]) continue;
    const n = entry.count ? between(entry.count, random) : 1;
    const existing = items.find((s) => s.id === id);
    if (existing) existing.n += n;
    else items.push({ id, n });
  }
  return { copper: coins(table.gold, random), items };
}

/** Udstyr af sjælden eller usædvanlig kvalitet rulles der om i en gruppe; alt andet (drikke, skrammel, nøgler) er personligt. */
export const isRollable = (id: ItemId): boolean => {
  const def = ITEMS[id];
  return !!def && def.kind === "equipment" && def.rarity !== "common";
};

/** Kan en spiller få `id` fra dette monsters bytte (en linje med genstanden, kravene opfyldt, brugbar for klassen)? */
export function canLoot(kind: MonsterKind, id: ItemId, model: CharacterModel, progress?: Progress): boolean {
  const table = LOOT_TABLES[kind];
  if (!table || !versionsFor(id, model).includes(id)) return false;
  const family = armorFamily(id);
  return table.entries.some((e) => (e.items.includes(id) || (!!family && e.items.some((i) => armorFamily(i) === family))) && (!e.requires || (!!progress && meets(e.requires, progress))));
}

/** Mønterne (kobber) fra ét drab (rulles én gang og deles i en gruppe). */
export function rollCoins(kind: MonsterKind, random: () => number = Math.random): number {
  const table = LOOT_TABLES[kind];
  return table ? coins(table.gold, random) : 0;
}

/** Slår terning (1–100) for hver og finder vinderen; ved lige tal slås der igen mellem de lige. */
export function rollOff<T>(candidates: readonly T[], random: () => number = Math.random): { winner: T; rolls: Array<{ who: T; roll: number }> } {
  let pool = [...candidates];
  const rolls: Array<{ who: T; roll: number }> = [];
  for (let round = 0; round < 10; round++) {
    const thrown = pool.map((who) => ({ who, roll: 1 + Math.floor(random() * 100) }));
    if (round === 0) rolls.push(...thrown);
    const best = Math.max(...thrown.map((t) => t.roll));
    pool = thrown.filter((t) => t.roll === best).map((t) => t.who);
    if (pool.length === 1) break;
  }
  return { winner: pool[0]!, rolls };
}
