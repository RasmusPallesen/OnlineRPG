import type { CharacterModel } from "../constants";
import { MONSTERS, type MonsterKind } from "../combat/monsters";
import type { ItemStack } from "../items/inventory";
import { ITEMS, type ItemId } from "../items/items";
import type { NpcId } from "./npcs";

export type QuestObjective =
  | { type: "kill"; monster: MonsterKind; count: number }
  /** Genstandene skal være i tasken, når questen afleveres, og tages fra en. */
  | { type: "collect"; item: ItemId; count: number };

export interface QuestRewards {
  xp: number;
  gold: number;
  items?: readonly ItemStack[];
  /** En genstand, der afhænger af klassen. */
  classItem?: Readonly<Partial<Record<CharacterModel, ItemId>>>;
}

export interface QuestDef {
  id: string;
  name: string;
  /** NPC'en, der giver og modtager questen. */
  giver: NpcId;
  /** Mindste niveau for at få den. */
  level: number;
  /** En quest, der skal være afleveret først. */
  requires?: string;
  /** Hvad NPC'en fortæller, når den tilbyder questen. */
  offer: string;
  /** Hvad NPC'en siger, mens man er i gang. */
  progress: string;
  /** Hvad NPC'en siger, når man afleverer. */
  complete: string;
  /** Kort beskrivelse til questloggen. */
  summary: string;
  objectives: readonly QuestObjective[];
  rewards: QuestRewards;
}

/** Startdata: lægges i databasen første gang, og kan derefter ændres der. */
export const DEFAULT_QUESTS: readonly QuestDef[] = [
  {
    id: "skeleton_plague",
    name: "Skeletplagen",
    giver: "ingrid",
    level: 1,
    offer:
      "Siden kirkegården nord for landsbyen blev forstyrret, er de døde begyndt at gå igen. Skeletlakajerne driver rundt lige på den anden side af hegnet. Nedkæmp seks af dem, før de finder vej herind.",
    progress: "Lakajerne er stadig derude. Hegnet holder ikke evigt.",
    complete: "Seks færre knoglebunker at bekymre sig om. Lindevang står i gæld til dig. Tag det her; du har fortjent det.",
    summary: "Ingrid vil have dig til at nedkæmpe skeletlakajerne nord for hegnet.",
    objectives: [{ type: "kill", monster: "skeleton_minion", count: 6 }],
    rewards: { xp: 100, gold: 15, items: [{ id: "minor_potion", n: 2 }] },
  },
  {
    id: "bones_for_the_forge",
    name: "Knogler til essen",
    giver: "gunnar",
    level: 2,
    offer:
      "Skeletknogler brænder varmere end trækul, hvis man ved, hvad man gør. Skaf mig otte, så smeder jeg dig noget, der passer til dine hænder.",
    progress: "Otte knogler. Hverken mere eller mindre. Nå, mere går også.",
    complete: "Fine knogler. Her, prøv den her. Den er lavet til en som dig.",
    summary: "Gunnar skal bruge otte skeletknogler til sin esse.",
    objectives: [{ type: "collect", item: "bone", count: 8 }],
    rewards: {
      xp: 150,
      gold: 10,
      classItem: { knight: "bone_blade", barbarian: "hand_axe", mage: "wand", rogue: "sharp_knife", priest: "holy_rod" },
    },
  },
  {
    id: "dark_magic",
    name: "Den mørke magi",
    giver: "halvard",
    level: 4,
    requires: "skeleton_plague",
    offer:
      "De døde rejser sig ikke af sig selv. Øst for landsbyen har skeletmagikere samlet sig om mørke krystaller. Nedkæmp tre af magikerne, og bring mig fire af krystallerne, så jeg kan rense dem.",
    progress: "Krystallerne summer stadig derude. Jeg kan mærke dem herfra.",
    complete: "Du har gjort mere for Lindevang, end de fleste ved. Lyset være med dig, og tag dette til vejen.",
    summary: "Halvard vil have magikerne øst for landsbyen nedkæmpet og fire mørke krystaller bragt til kirken.",
    objectives: [
      { type: "kill", monster: "skeleton_mage", count: 3 },
      { type: "collect", item: "dark_crystal", count: 4 },
    ],
    rewards: { xp: 400, gold: 40, items: [{ id: "potion", n: 3 }] },
  },
];

export type QuestId = string;

/** De quests, der er i spillet nu (udskiftes på stedet, se NPCS). */
export const QUESTS: Record<QuestId, QuestDef> = Object.fromEntries(DEFAULT_QUESTS.map((q) => [q.id, q]));

export function isQuestId(value: unknown): value is QuestId {
  return typeof value === "string" && Object.hasOwn(QUESTS, value);
}

/** De quests en NPC giver, i rækkefølge. */
export function questsFrom(npc: NpcId): QuestDef[] {
  return Object.values(QUESTS).filter((q) => q.giver === npc);
}

/** Tekst for et mål, fx "Skeletlakaj dræbt" eller "Skeletknogle". */
export function objectiveLabel(o: QuestObjective): string {
  return o.type === "kill" ? `${MONSTERS[o.monster].name} nedkæmpet` : (ITEMS[o.item]?.name ?? o.item);
}

/** Belønningens genstande for en klasse. */
export function rewardItems(rewards: QuestRewards, model: CharacterModel): ItemStack[] {
  const items = [...(rewards.items ?? [])].map((s) => ({ ...s }));
  const classItem = rewards.classItem?.[model];
  if (classItem) items.unshift({ id: classItem, n: 1 });
  return items;
}
