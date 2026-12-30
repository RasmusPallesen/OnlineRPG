import type { MonsterDef } from "./monsters";
import { rareOf } from "./wildlifeSeed";

/**
 * STARTDATA for goblinernes to fraktioner i Dalens nordvestlige hjørne (6.160); lægges i databasen som resten af
 * DEFAULT_MONSTERS. Goblinrøveren (niveau 11) og nattens gobliner står i wildlifeSeed.ts og hører også til Barnas.
 */
const CHOP = "1H_Melee_Attack_Chop";
const barnas = { faction: "goblinerne", model: "goblin", attackRange: 2.4, attackInterval: 2, attackAnimation: CHOP, socialRadius: 11, roam: 6, respawn: 70 } as const;
const humbai = { faction: "humbai", model: "goblin_humbai", attackRange: 2.4, attackInterval: 2, attackAnimation: CHOP, socialRadius: 12, roam: 5, respawn: 70 } as const;
const bow = { attackRange: 16, attackInterval: 2.5, attackAnimation: "1H_Ranged_Shoot", projectile: "bolt" } as const;
const spell = { attackRange: 17, attackInterval: 2.8, attackAnimation: "Spellcast_Shoot", projectile: "shadow" } as const;

const COMMON: readonly MonsterDef[] = [
  // --- Barnas ---
  { ...barnas, kind: "barnas_tollman", name: "Barnas' tolder", level: 8, maxHp: 270, damage: [21, 28], aggroRadius: 9, xp: 218, scale: 0.8, rareVariant: "rare_barnas_tollman" },
  { ...barnas, ...bow, kind: "barnas_sneak", name: "Barnas' lurer", level: 9, maxHp: 240, damage: [25, 33], aggroRadius: 13, xp: 248, scale: 0.74, rareVariant: "rare_barnas_sneak" },
  { ...barnas, kind: "barnas_warrior", name: "Barnas' knogleknuser", level: 12, maxHp: 480, damage: [33, 43], attackRange: 2.5, attackInterval: 2.2, aggroRadius: 10, xp: 348, scale: 0.92, onHit: { status: "stunned", chance: 0.08, duration: 1 }, rareVariant: "rare_barnas_warrior" },
  { ...barnas, ...spell, kind: "barnas_hexer", name: "Barnas' heks", level: 12, maxHp: 370, damage: [34, 44], aggroRadius: 13, xp: 352, scale: 0.8, roam: 3, onHit: { status: "hexed", chance: 0.18, duration: 8 }, rareVariant: "rare_barnas_hexer" },
  { ...barnas, kind: "barnas_tollmaster", name: "Toldmester Skilling", level: 9, maxHp: 920, damage: [26, 35], attackRange: 2.8, aggroRadius: 10, xp: 1050, scale: 1.02, elite: true, dropBoost: 4, roam: 2, respawn: 240 },
  { ...barnas, kind: "barnas_chief", name: "Barnas Guldtand", level: 13, maxHp: 1950, damage: [38, 50], attackRange: 3, attackInterval: 2.3, attackAnimation: "2H_Melee_Attack_Chop", aggroRadius: 11, xp: 2200, scale: 1.25, elite: true, dropBoost: 5, roam: 1, respawn: 300, onHit: { status: "sundered", chance: 0.2, duration: 8 } },
  // --- Humbai: slår kun dem, der er kommet på kant med dem ---
  { ...humbai, ...bow, kind: "humbai_scout", name: "Humbaispejder", level: 11, maxHp: 335, damage: [29, 38], aggroRadius: 13, xp: 315, scale: 0.78, roam: 7, rareVariant: "rare_humbai_scout" },
  { ...humbai, kind: "humbai_spear", name: "Humbaikriger", level: 12, maxHp: 465, damage: [32, 42], attackRange: 2.8, aggroRadius: 11, xp: 342, scale: 0.88, onHit: { status: "bleeding", chance: 0.14, duration: 6, value: 6 }, rareVariant: "rare_humbai_spear" },
  { ...humbai, ...spell, kind: "humbai_seer", name: "Humbaiseer", level: 13, maxHp: 420, damage: [37, 48], projectile: "frost", aggroRadius: 13, xp: 378, scale: 0.82, roam: 3, onHit: { status: "slowed", chance: 0.2, duration: 4 }, rareVariant: "rare_humbai_seer" },
];

const RARE: ReadonlyArray<readonly [of: string, name: string]> = [
  ["barnas_tollman", "Dobbelt-Told"], ["barnas_sneak", "Knaphul"], ["barnas_warrior", "Tungnakke"], ["barnas_hexer", "Moster Muggen"],
  ["humbai_scout", "Langsyn"], ["humbai_spear", "Den Stille Spids"], ["humbai_seer", "Det Tredje Øje"],
];

const guard = { attackRange: 2.6, attackInterval: 2.2, attackAnimation: CHOP, socialRadius: 25, respawn: 60, traits: { guard: true } } as const;

export const GOBLIN_MONSTERS: readonly MonsterDef[] = [
  ...COMMON, ...RARE.map((r) => rareOf(COMMON, r)),
  // --- NPC'erne: gobliner og en ork, man kan tale med ---
  { ...guard, kind: "humbai_leader", name: "Humbais leder", faction: "humbai", model: "goblin_humbai", level: 14, maxHp: 1900, damage: [22, 30], aggroRadius: 15, xp: 280, scale: 0.98 },
  { ...guard, kind: "humbai_trader", name: "Humbais kræmmer", faction: "humbai", model: "goblin_humbai", level: 12, maxHp: 1400, damage: [18, 25], aggroRadius: 12, xp: 240, scale: 0.78 },
  { ...guard, kind: "orc_envoy", name: "Orkernes udsending", faction: "fraktionslos", model: "orc_shaman", level: 15, maxHp: 2400, damage: [26, 35], aggroRadius: 0, xp: 300, scale: 1.05 },
];
