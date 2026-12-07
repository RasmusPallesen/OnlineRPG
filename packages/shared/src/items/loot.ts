import type { CharacterModel } from "../constants";
import type { MonsterKind } from "../combat/monsters";
import type { Equipment, ItemStack } from "./inventory";
import type { Progress, Requirement } from "../progression";
import { meets } from "../progression";
import { ITEMS, type EquipSlot, type ItemId } from "./items";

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
  gold: readonly [number, number];
  entries: readonly LootEntry[];
}

/** Startdata: lægges i databasen første gang, og kan derefter ændres der. */
export const DEFAULT_LOOT_TABLES: Readonly<Record<MonsterKind, LootTable>> = {
  skeleton_captain: {
    gold: [20, 40],
    entries: [
      { items: ["bone"], chance: 0.9, count: [2, 4] },
      { items: ["dark_crystal"], chance: 0.6, count: [1, 3] },
      { items: ["potion"], chance: 0.8, count: [1, 2] },
    ],
  },
  skeleton_king: {
    gold: [60, 120],
    entries: [
      { items: ["kings_seal"], chance: 1 },
      { items: ["potion"], chance: 1, count: [2, 3] },
      // Kun for dem, der har renset krypten: kongens eget udstyr.
      {
        items: ["bone_plate", "bone_greaves", "bone_crown"],
        chance: 0.5,
        requires: [{ type: "quest", quest: "crypt_cleansing" }],
      },
    ],
  },
  skeleton_minion: {
    gold: [1, 4],
    entries: [
      { items: ["bone"], chance: 0.5, count: [1, 2] },
      { items: ["minor_potion"], chance: 0.15 },
    ],
  },
  skeleton_warrior: {
    gold: [3, 8],
    entries: [
      { items: ["bone"], chance: 0.6, count: [1, 3] },
      { items: ["minor_potion"], chance: 0.25 },
    ],
  },
  skeleton_rogue: {
    gold: [4, 10],
    entries: [
      { items: ["bone"], chance: 0.5, count: [1, 2] },
      { items: ["minor_potion", "potion"], chance: 0.25 },
    ],
  },
  skeleton_mage: {
    gold: [6, 14],
    entries: [
      { items: ["dark_crystal"], chance: 0.6, count: [1, 2] },
      { items: ["potion"], chance: 0.2 },
    ],
  },
};

/** Én plads på et monster: chancen for at den er fyldt, og hvad der kan sidde der (med vægte). */
export interface GearSlotRoll {
  slot: EquipSlot;
  chance: number;
  items: ReadonlyArray<readonly [ItemId, number]>;
}

/**
 * Hvad monstre kan bære. Det rulles, når monstret dukker op, ses på det,
 * påvirker dets styrke og falder, når det dør: en skeletkriger med en
 * økse taber øksen, og de fleste har slet ikke noget våben.
 */
export const DEFAULT_MONSTER_GEAR: Readonly<Record<MonsterKind, readonly GearSlotRoll[]>> = {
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
    { slot: "head", chance: 0.4, items: [["leather_cap", 4], ["skeleton_helmet", 1]] },
    { slot: "chest", chance: 0.1, items: [["padded_vest", 2], ["chainmail", 1]] },
    { slot: "legs", chance: 0.15, items: [["leather_leggings", 1]] },
  ],
  skeleton_mage: [
    { slot: "mainHand", chance: 0.4, items: [["apprentice_staff", 4], ["wand", 3], ["bone_staff", 1]] },
    { slot: "offHand", chance: 0.15, items: [["spellbook", 3], ["grimoire", 0.5]] },
    { slot: "head", chance: 0.6, items: [["skeleton_mage_hat", 5], ["mage_hat", 1]] },
  ],
};

/**
 * Tabellerne, der er i brug nu (udskiftes på stedet, se NPCS i npc/npcs.ts).
 * En monstertype uden tabel taber intet / bærer intet.
 */
export const LOOT_TABLES: Partial<Record<MonsterKind, LootTable>> = { ...DEFAULT_LOOT_TABLES };
export const MONSTER_GEAR: Partial<Record<MonsterKind, readonly GearSlotRoll[]>> = { ...DEFAULT_MONSTER_GEAR };

/** Ruller hvad et nyt monster bærer. */
export function rollMonsterGear(kind: MonsterKind, random: () => number = Math.random): Equipment {
  const equipment: Equipment = {};
  for (const roll of MONSTER_GEAR[kind] ?? []) {
    if (random() >= roll.chance) continue;
    // Et tohåndsvåben fylder begge hænder.
    if (roll.slot === "offHand" && equipment.mainHand && ITEMS[equipment.mainHand]?.twoHanded) continue;
    const total = roll.items.reduce((sum, [, w]) => sum + w, 0);
    let pick = random() * total;
    const found = roll.items.find(([, w]) => (pick -= w) < 0) ?? roll.items[roll.items.length - 1]!;
    equipment[roll.slot] = found[0];
  }
  return equipment;
}

export interface LootRoll {
  gold: number;
  items: ItemStack[];
}

const usableBy = (id: ItemId, model: CharacterModel) => {
  const classes = ITEMS[id]?.classes;
  return !classes || classes.includes(model);
};

const between = ([min, max]: readonly [number, number], random: () => number) =>
  min + Math.floor(random() * (max - min + 1));

/** Slår udbyttet op for én spiller. */
export function rollLoot(
  kind: MonsterKind,
  model: CharacterModel,
  random: () => number = Math.random,
  progress?: Progress,
): LootRoll {
  const table = LOOT_TABLES[kind];
  const items: ItemStack[] = [];
  if (!table) return { gold: 0, items };
  for (const entry of table.entries) {
    if (entry.requires && !(progress && meets(entry.requires, progress))) continue;
    if (random() >= entry.chance) continue;
    const options = entry.items.filter((id) => usableBy(id, model));
    if (options.length === 0) continue;
    const id = options[Math.min(options.length - 1, Math.floor(random() * options.length))]!;
    const n = entry.count ? between(entry.count, random) : 1;
    const existing = items.find((s) => s.id === id);
    if (existing) existing.n += n;
    else items.push({ id, n });
  }
  return { gold: between(table.gold, random), items };
}
