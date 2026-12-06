import type { CharacterModel } from "../constants";
import type { MonsterKind } from "../combat/monsters";
import type { ItemStack } from "./inventory";
import { ITEMS, type ItemId } from "./items";

/**
 * Hvad monstre kan efterlade. Hver spiller, der var med til at dræbe et
 * monster, får sit eget udbytte. Udstyr trækkes kun blandt det, spillerens
 * klasse kan bruge, så man ikke finder våben, man aldrig kan bruge.
 */
interface LootEntry {
  /** Én af disse vælges tilfældigt. */
  items: readonly ItemId[];
  chance: number;
  count?: readonly [number, number];
}

export interface LootTable {
  gold: readonly [number, number];
  entries: readonly LootEntry[];
}

const COMMON_ARMOR = ["leather_cap", "padded_vest", "cloth_trousers"];
const UNCOMMON_LOW = ["bone_blade", "bone_shield", "hand_axe", "wand", "sharp_knife"];
const UNCOMMON_HIGH = [
  "steel_sword",
  "badge_shield",
  "offhand_axe",
  "barbarian_shield",
  "bone_axe",
  "spellbook",
  "sharp_offhand_knife",
  "chainmail",
  "leather_leggings",
];
const RARE = Object.values(ITEMS)
  .filter((i) => i.rarity === "rare")
  .map((i) => i.id);

export const LOOT_TABLES: Readonly<Record<MonsterKind, LootTable>> = {
  skeleton_minion: {
    gold: [1, 4],
    entries: [
      { items: ["bone"], chance: 0.5, count: [1, 2] },
      { items: ["minor_potion"], chance: 0.15 },
      { items: COMMON_ARMOR, chance: 0.12 },
      { items: UNCOMMON_LOW, chance: 0.1 },
    ],
  },
  skeleton_warrior: {
    gold: [3, 8],
    entries: [
      { items: ["bone"], chance: 0.6, count: [1, 3] },
      { items: ["minor_potion"], chance: 0.25 },
      { items: COMMON_ARMOR, chance: 0.1 },
      { items: UNCOMMON_LOW, chance: 0.12 },
      { items: UNCOMMON_HIGH, chance: 0.12 },
      { items: RARE, chance: 0.03 },
    ],
  },
  skeleton_rogue: {
    gold: [4, 10],
    entries: [
      { items: ["bone"], chance: 0.5, count: [1, 2] },
      { items: ["minor_potion", "potion"], chance: 0.25 },
      { items: UNCOMMON_HIGH, chance: 0.16 },
      { items: RARE, chance: 0.04 },
    ],
  },
  skeleton_mage: {
    gold: [6, 14],
    entries: [
      { items: ["dark_crystal"], chance: 0.6, count: [1, 2] },
      { items: ["potion"], chance: 0.2 },
      { items: UNCOMMON_HIGH, chance: 0.16 },
      { items: RARE, chance: 0.07 },
    ],
  },
};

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
export function rollLoot(kind: MonsterKind, model: CharacterModel, random: () => number = Math.random): LootRoll {
  const table = LOOT_TABLES[kind];
  const items: ItemStack[] = [];
  for (const entry of table.entries) {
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
