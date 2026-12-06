/** Monstertyper. Modellerne er KayKit Skeletons (samme skelet som spillerne). */

export type MonsterKind = "skeleton_minion" | "skeleton_warrior" | "skeleton_rogue" | "skeleton_mage";

export interface MonsterDef {
  kind: MonsterKind;
  name: string;
  level: number;
  maxHp: number;
  /** Skade pr. angreb. */
  damage: readonly [number, number];
  /** Angrebsafstand i meter. */
  attackRange: number;
  /** Sekunder mellem angreb. */
  attackInterval: number;
  /** Afstand hvor monstret selv angriber en spiller. */
  aggroRadius: number;
  /** Erfaring for et drab (før justering for niveauforskel). */
  xp: number;
  /** Animation ved angreb og evt. projektil. */
  attackAnimation: string;
  projectile?: "bolt" | "shadow";
  /** Våben: [højre hånd, venstre hånd] (filnavne i models/monsters). */
  weapons: readonly string[];
}

const MONSTER_LIST: MonsterDef[] = [
  {
    kind: "skeleton_minion",
    name: "Skeletlakaj",
    level: 1,
    maxHp: 45,
    damage: [3, 5],
    attackRange: 2.4,
    attackInterval: 2.0,
    aggroRadius: 6,
    xp: 35,
    attackAnimation: "1H_Melee_Attack_Slice_Diagonal",
    weapons: ["skeleton_blade"],
  },
  {
    kind: "skeleton_warrior",
    name: "Skeletkriger",
    level: 3,
    maxHp: 110,
    damage: [7, 10],
    attackRange: 2.6,
    attackInterval: 2.2,
    aggroRadius: 10,
    xp: 80,
    attackAnimation: "1H_Melee_Attack_Chop",
    weapons: ["skeleton_axe", "skeleton_shield_large_a"],
  },
  {
    kind: "skeleton_rogue",
    name: "Skeletskytte",
    level: 4,
    maxHp: 85,
    damage: [8, 11],
    attackRange: 16,
    attackInterval: 2.4,
    aggroRadius: 14,
    xp: 95,
    attackAnimation: "1H_Ranged_Shoot",
    projectile: "bolt",
    weapons: ["skeleton_crossbow"],
  },
  {
    kind: "skeleton_mage",
    name: "Skeletmagiker",
    level: 5,
    maxHp: 95,
    damage: [11, 15],
    attackRange: 18,
    attackInterval: 2.8,
    aggroRadius: 14,
    xp: 120,
    attackAnimation: "Spellcast_Shoot",
    projectile: "shadow",
    weapons: ["skeleton_staff"],
  },
];

export const MONSTERS: Readonly<Record<MonsterKind, MonsterDef>> = Object.fromEntries(
  MONSTER_LIST.map((m) => [m.kind, m]),
) as Record<MonsterKind, MonsterDef>;

export function isMonsterKind(value: unknown): value is MonsterKind {
  return typeof value === "string" && Object.hasOwn(MONSTERS, value);
}

/** Monstre jager ikke længere væk hjemmefra end dette, før de giver op og går hjem. */
export const MONSTER_LEASH_RADIUS = 32;
/** Sekunder et dødt monster ligger, før det forsvinder. */
export const MONSTER_CORPSE_SECONDS = 8;
/** Sekunder fra et monster dør, til et nyt dukker op. */
export const MONSTER_RESPAWN_SECONDS = 30;

/** Id'er for monstre i state starter med dette, så de kan skelnes fra spillere. */
export const MONSTER_ID_PREFIX = "mob:";
export const isMonsterId = (id: string) => id.startsWith(MONSTER_ID_PREFIX);

/** Hvor lang tid man skal ligge død, før man kan genopstå (sekunder). */
export const RESPAWN_DELAY_SECONDS = 3;
/** Sekunder uden kamp, før livspoint regenereres hurtigt. */
export const OUT_OF_COMBAT_SECONDS = 6;

/** Et lig med bytte, ingen har samlet op, ligger så længe (sekunder). */
export const MONSTER_LOOT_CORPSE_SECONDS = 60;
/** Hvor tæt man skal stå på et lig for at samle byttet op (meter). */
export const LOOT_RANGE = 5;
