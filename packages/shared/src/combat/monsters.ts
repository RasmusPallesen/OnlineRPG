import type { FactionId } from "../factions";

/** Monstertyper. Modellerne er KayKit Skeletons (samme skelet som spillerne). */

export type MonsterKind =
  | "skeleton_minion"
  | "skeleton_warrior"
  | "skeleton_rogue"
  | "skeleton_mage"
  | "skeleton_captain"
  | "skeleton_king"
  // Askeheden (niveau 8+)
  | "skeleton_knight"
  | "skeleton_marksman"
  | "skeleton_necromancer"
  | "skeleton_brute"
  | "skeleton_warlord"
  // Sjældne varianter (under 1 % chance for at en plads fødes som dem)
  | "rare_minion"
  | "rare_warrior"
  | "rare_rogue"
  | "rare_mage"
  | "rare_knight"
  | "rare_marksman"
  | "rare_necromancer"
  | "rare_brute";

/** De sjældne varianter. */
export type RareKind = Extract<MonsterKind, `rare_${string}`>;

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
  /** Modelfilen (uden .glb), hvis den ikke hedder det samme som typen. */
  model?: string;
  /** Fraktionen monstret tilhører (anseelse, social aggro). */
  faction: FactionId;
  /** Hvor langt væk (meter) andre af samme fraktion kommer til hjælp, når det går til angreb. 0 = kalder ikke. */
  socialRadius?: number;
  /** Størrelse i forhold til et almindeligt skelet. */
  scale?: number;
  /** En særlig fjende (kaptajn, konge): navnet vises i guld og den er svær. */
  elite?: boolean;
  /** En sjælden variant af en almindelig fjende: navnet vises i lilla, og den bærer og taber bedre ting. */
  rare?: boolean;
  /** Gange chancen for, at det udstyr den bærer, også falder (se gearDrops). */
  dropBoost?: number;
  /** Sekunder fra den dør, til den dukker op igen (ellers MONSTER_RESPAWN_SECONDS). */
  respawn?: number;
}

const MONSTER_LIST: MonsterDef[] = [
  {
    kind: "skeleton_minion",
    faction: "kryptens_dode",
    name: "Skeletlakaj",
    level: 1,
    maxHp: 45,
    damage: [3, 5],
    attackRange: 2.4,
    attackInterval: 2.0,
    aggroRadius: 6,
    xp: 35,
    attackAnimation: "1H_Melee_Attack_Slice_Diagonal",
  },
  {
    kind: "skeleton_warrior",
    faction: "kryptens_dode",
    name: "Skeletkriger",
    level: 3,
    maxHp: 110,
    damage: [7, 10],
    attackRange: 2.6,
    attackInterval: 2.2,
    aggroRadius: 10,
    xp: 80,
    attackAnimation: "1H_Melee_Attack_Chop",
  },
  {
    kind: "skeleton_rogue",
    faction: "kryptens_dode",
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
  },
  {
    kind: "skeleton_mage",
    faction: "kryptens_dode",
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
  },
  {
    kind: "skeleton_captain",
    faction: "kryptens_dode",
    name: "Kaptajn Ragnvald",
    level: 6,
    maxHp: 340,
    damage: [14, 19],
    attackRange: 2.9,
    attackInterval: 2.0,
    aggroRadius: 12,
    xp: 420,
    attackAnimation: "1H_Melee_Attack_Chop",
    model: "skeleton_warrior",
    scale: 1.35,
    elite: true,
    dropBoost: 4,
    respawn: 120,
  },
  {
    kind: "skeleton_king",
    faction: "kryptens_dode",
    name: "Skeletkongen",
    level: 8,
    maxHp: 800,
    damage: [22, 30],
    attackRange: 3.2,
    attackInterval: 2.2,
    aggroRadius: 16,
    xp: 1000,
    attackAnimation: "1H_Melee_Attack_Chop",
    model: "skeleton_warrior",
    scale: 1.7,
    elite: true,
    dropBoost: 4,
    respawn: 300,
  },
  // --- Askeheden: niveau 8 og opefter ---
  {
    kind: "skeleton_knight",
    faction: "askefyrstens_horde",
    name: "Skeletridder",
    level: 8,
    maxHp: 230,
    damage: [16, 21],
    attackRange: 2.8,
    attackInterval: 2.2,
    aggroRadius: 11,
    xp: 210,
    attackAnimation: "1H_Melee_Attack_Chop",
    model: "skeleton_warrior",
    scale: 1.15,
  },
  {
    kind: "skeleton_marksman",
    faction: "askefyrstens_horde",
    name: "Dødsskytte",
    level: 9,
    maxHp: 210,
    damage: [19, 25],
    attackRange: 18,
    attackInterval: 2.4,
    aggroRadius: 15,
    xp: 240,
    attackAnimation: "1H_Ranged_Shoot",
    projectile: "bolt",
    model: "skeleton_rogue",
    scale: 1.1,
  },
  {
    kind: "skeleton_necromancer",
    faction: "askefyrstens_horde",
    name: "Nekromant",
    level: 10,
    maxHp: 280,
    damage: [24, 31],
    attackRange: 19,
    attackInterval: 2.8,
    aggroRadius: 15,
    xp: 300,
    attackAnimation: "Spellcast_Shoot",
    projectile: "shadow",
    model: "skeleton_mage",
    scale: 1.15,
  },
  {
    kind: "skeleton_brute",
    faction: "askefyrstens_horde",
    name: "Benbryder",
    level: 9,
    maxHp: 380,
    damage: [19, 25],
    attackRange: 3,
    attackInterval: 2.6,
    aggroRadius: 9,
    xp: 380,
    attackAnimation: "1H_Melee_Attack_Chop",
    model: "skeleton_warrior",
    scale: 1.45,
  },
  {
    kind: "skeleton_warlord",
    faction: "askefyrstens_horde",
    name: "Askefyrsten Morgrath",
    level: 12,
    maxHp: 1400,
    damage: [28, 37],
    attackRange: 3.4,
    attackInterval: 2.2,
    aggroRadius: 18,
    xp: 2400,
    attackAnimation: "1H_Melee_Attack_Chop",
    model: "skeleton_warrior",
    scale: 1.9,
    elite: true,
    dropBoost: 5,
    respawn: 420,
  },
];

/**
 * Sværhedsgrad: alle monstre er gjort sejere og slår hårdere end de oprindelige
 * tal (som er skrevet nedenfor). Elitefjender, der allerede er svære og har
 * hjælpere, skaleres mindre.
 */
export const DIFFICULTY = { hp: 1.3, damage: 1.45, eliteHp: 1.1, eliteDamage: 1.1 } as const;
for (const m of MONSTER_LIST) {
  const hp = m.elite ? DIFFICULTY.eliteHp : DIFFICULTY.hp;
  const dmg = m.elite ? DIFFICULTY.eliteDamage : DIFFICULTY.damage;
  m.maxHp = Math.round(m.maxHp * hp);
  m.damage = [Math.round(m.damage[0] * dmg), Math.round(m.damage[1] * dmg)];
}

/** Sjælden variant af en almindelig fjende: større, sejere og med bedre bytte. */
function rareVariant(kind: MonsterKind, name: string, base: MonsterKind): MonsterDef {
  const b = MONSTER_LIST.find((m) => m.kind === base)!;
  return {
    ...b,
    kind,
    name,
    level: b.level + 1,
    maxHp: Math.round(b.maxHp * 2.3),
    damage: [Math.round(b.damage[0] * 1.3), Math.round(b.damage[1] * 1.3)],
    xp: b.xp * 3,
    scale: (b.scale ?? 1) * 1.3,
    model: b.model ?? base,
    rare: true,
    dropBoost: 6,
    respawn: 90,
  };
}

MONSTER_LIST.push(
  rareVariant("rare_minion", "Gamle Knokkel", "skeleton_minion"),
  rareVariant("rare_warrior", "Blodøkse Brage", "skeleton_warrior"),
  rareVariant("rare_rogue", "Nattens Pil", "skeleton_rogue"),
  rareVariant("rare_mage", "Skyggeviser Mara", "skeleton_mage"),
  rareVariant("rare_knight", "Sortrustning Valdemar", "skeleton_knight"),
  rareVariant("rare_marksman", "Hvisken", "skeleton_marksman"),
  rareVariant("rare_necromancer", "Sjælefanger Isolde", "skeleton_necromancer"),
  rareVariant("rare_brute", "Knuserkongen Grum", "skeleton_brute"),
);

/** Hvilken sjælden variant en almindelig fjende kan fødes som. */
export const RARE_VARIANTS: Readonly<Partial<Record<MonsterKind, MonsterKind>>> = {
  skeleton_minion: "rare_minion",
  skeleton_warrior: "rare_warrior",
  skeleton_rogue: "rare_rogue",
  skeleton_mage: "rare_mage",
  skeleton_knight: "rare_knight",
  skeleton_marksman: "rare_marksman",
  skeleton_necromancer: "rare_necromancer",
  skeleton_brute: "rare_brute",
};

/** Den almindelige fjende, en sjælden variant er en udgave af (ellers den selv): drab tæller for quests som dens slægtning. */
export function baseKind(kind: MonsterKind): MonsterKind {
  for (const [base, rare] of Object.entries(RARE_VARIANTS)) if (rare === kind) return base as MonsterKind;
  return kind;
}

/** Chancen (pr. fødsel) for at en plads føder den sjældne variant i stedet. */
export const RARE_SPAWN_CHANCE = 0.007;

export const MONSTERS: Readonly<Record<MonsterKind, MonsterDef>> = Object.fromEntries(
  MONSTER_LIST.map((m) => [m.kind, m]),
) as Record<MonsterKind, MonsterDef>;

export function isMonsterKind(value: unknown): value is MonsterKind {
  return typeof value === "string" && Object.hasOwn(MONSTERS, value);
}

/** Nærkampsmonstre bruger våben; skytter og magikere kaster/skyder alligevel. */
export function isMeleeMonster(def: MonsterDef): boolean {
  return !def.projectile;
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
