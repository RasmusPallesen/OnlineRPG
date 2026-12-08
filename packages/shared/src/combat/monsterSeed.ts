import type { MonsterDef } from "./monsters";

/**
 * STARTDATA for monstre. Det er kun en kopi, der lægges i databasen første gang
 * (tabellen `monsters`, se serverens seedMissingContent) og bruges af tests og
 * lokal udvikling uden database. Spillet læser monstrenes værdier fra databasen:
 * stats, niveau, xp, angreb, udseende, sjældne varianter og respawn. Nye monstre
 * laves ved at tilføje en række i databasen (se docs/CONTENT.md), ikke her.
 *
 * Tallene er de endelige (sværhedsgraden og de sjældne varianters faktorer er
 * allerede regnet ind).
 */
export const DEFAULT_MONSTERS: readonly MonsterDef[] = [
  { kind: "skeleton_minion", name: "Skeletlakaj", faction: "kryptens_dode", level: 1, maxHp: 59, damage: [4, 7], attackRange: 2.4, attackInterval: 2, aggroRadius: 6, xp: 35, attackAnimation: "1H_Melee_Attack_Slice_Diagonal", model: "skeleton_minion", rareVariant: "rare_minion", rareChance: 0.007 },
  { kind: "skeleton_warrior", name: "Skeletkriger", faction: "kryptens_dode", level: 3, maxHp: 143, damage: [10, 15], attackRange: 2.6, attackInterval: 2.2, aggroRadius: 10, xp: 80, attackAnimation: "1H_Melee_Attack_Chop", model: "skeleton_warrior", rareVariant: "rare_warrior", rareChance: 0.007 },
  { kind: "skeleton_rogue", name: "Skeletskytte", faction: "kryptens_dode", level: 4, maxHp: 111, damage: [12, 16], attackRange: 16, attackInterval: 2.4, aggroRadius: 14, xp: 95, attackAnimation: "1H_Ranged_Shoot", projectile: "bolt", model: "skeleton_rogue", rareVariant: "rare_rogue", rareChance: 0.007 },
  { kind: "skeleton_mage", name: "Skeletmagiker", faction: "kryptens_dode", level: 5, maxHp: 124, damage: [16, 22], attackRange: 18, attackInterval: 2.8, aggroRadius: 14, xp: 120, attackAnimation: "Spellcast_Shoot", projectile: "shadow", model: "skeleton_mage", rareVariant: "rare_mage", rareChance: 0.007 },
  { kind: "skeleton_captain", name: "Kaptajn Ragnvald", faction: "kryptens_dode", level: 6, maxHp: 374, damage: [15, 21], attackRange: 2.9, attackInterval: 2, aggroRadius: 12, xp: 420, attackAnimation: "1H_Melee_Attack_Chop", model: "skeleton_warrior", scale: 1.35, elite: true, dropBoost: 4, respawn: 120 },
  { kind: "skeleton_king", name: "Skeletkongen", faction: "kryptens_dode", level: 8, maxHp: 880, damage: [24, 33], attackRange: 3.2, attackInterval: 2.2, aggroRadius: 16, xp: 1000, attackAnimation: "1H_Melee_Attack_Chop", model: "skeleton_warrior", scale: 1.7, elite: true, dropBoost: 4, respawn: 300 },
  { kind: "skeleton_knight", name: "Skeletridder", faction: "askefyrstens_horde", level: 8, maxHp: 299, damage: [23, 30], attackRange: 2.8, attackInterval: 2.2, aggroRadius: 11, xp: 210, attackAnimation: "1H_Melee_Attack_Chop", model: "skeleton_warrior", scale: 1.15, rareVariant: "rare_knight", rareChance: 0.007 },
  { kind: "skeleton_marksman", name: "Dødsskytte", faction: "askefyrstens_horde", level: 9, maxHp: 273, damage: [28, 36], attackRange: 18, attackInterval: 2.4, aggroRadius: 15, xp: 240, attackAnimation: "1H_Ranged_Shoot", projectile: "bolt", model: "skeleton_rogue", scale: 1.1, rareVariant: "rare_marksman", rareChance: 0.007 },
  { kind: "skeleton_necromancer", name: "Nekromant", faction: "askefyrstens_horde", level: 10, maxHp: 364, damage: [35, 45], attackRange: 19, attackInterval: 2.8, aggroRadius: 15, xp: 300, attackAnimation: "Spellcast_Shoot", projectile: "shadow", model: "skeleton_mage", scale: 1.15, rareVariant: "rare_necromancer", rareChance: 0.007 },
  { kind: "skeleton_brute", name: "Benbryder", faction: "askefyrstens_horde", level: 9, maxHp: 494, damage: [28, 36], attackRange: 3, attackInterval: 2.6, aggroRadius: 9, xp: 380, attackAnimation: "1H_Melee_Attack_Chop", model: "skeleton_warrior", scale: 1.45, rareVariant: "rare_brute", rareChance: 0.007 },
  { kind: "skeleton_warlord", name: "Askefyrsten Morgrath", faction: "askefyrstens_horde", level: 12, maxHp: 1540, damage: [31, 41], attackRange: 3.4, attackInterval: 2.2, aggroRadius: 18, xp: 2400, attackAnimation: "1H_Melee_Attack_Chop", model: "skeleton_warrior", scale: 1.9, elite: true, dropBoost: 5, respawn: 420 },
  { kind: "rare_minion", name: "Gamle Knokkel", faction: "kryptens_dode", level: 2, maxHp: 136, damage: [5, 9], attackRange: 2.4, attackInterval: 2, aggroRadius: 6, xp: 105, attackAnimation: "1H_Melee_Attack_Slice_Diagonal", model: "skeleton_minion", scale: 1.3, rare: true, dropBoost: 6, respawn: 90 },
  { kind: "rare_warrior", name: "Blodøkse Brage", faction: "kryptens_dode", level: 4, maxHp: 329, damage: [13, 20], attackRange: 2.6, attackInterval: 2.2, aggroRadius: 10, xp: 240, attackAnimation: "1H_Melee_Attack_Chop", model: "skeleton_warrior", scale: 1.3, rare: true, dropBoost: 6, respawn: 90 },
  { kind: "rare_rogue", name: "Nattens Pil", faction: "kryptens_dode", level: 5, maxHp: 255, damage: [16, 21], attackRange: 16, attackInterval: 2.4, aggroRadius: 14, xp: 285, attackAnimation: "1H_Ranged_Shoot", projectile: "bolt", model: "skeleton_rogue", scale: 1.3, rare: true, dropBoost: 6, respawn: 90 },
  { kind: "rare_mage", name: "Skyggeviser Mara", faction: "kryptens_dode", level: 6, maxHp: 285, damage: [21, 29], attackRange: 18, attackInterval: 2.8, aggroRadius: 14, xp: 360, attackAnimation: "Spellcast_Shoot", projectile: "shadow", model: "skeleton_mage", scale: 1.3, rare: true, dropBoost: 6, respawn: 90 },
  { kind: "rare_knight", name: "Sortrustning Valdemar", faction: "askefyrstens_horde", level: 9, maxHp: 688, damage: [30, 39], attackRange: 2.8, attackInterval: 2.2, aggroRadius: 11, xp: 630, attackAnimation: "1H_Melee_Attack_Chop", model: "skeleton_warrior", scale: 1.495, rare: true, dropBoost: 6, respawn: 90 },
  { kind: "rare_marksman", name: "Hvisken", faction: "askefyrstens_horde", level: 10, maxHp: 628, damage: [36, 47], attackRange: 18, attackInterval: 2.4, aggroRadius: 15, xp: 720, attackAnimation: "1H_Ranged_Shoot", projectile: "bolt", model: "skeleton_rogue", scale: 1.43, rare: true, dropBoost: 6, respawn: 90 },
  { kind: "rare_necromancer", name: "Sjælefanger Isolde", faction: "askefyrstens_horde", level: 11, maxHp: 837, damage: [46, 59], attackRange: 19, attackInterval: 2.8, aggroRadius: 15, xp: 900, attackAnimation: "Spellcast_Shoot", projectile: "shadow", model: "skeleton_mage", scale: 1.495, rare: true, dropBoost: 6, respawn: 90 },
  { kind: "rare_brute", name: "Knuserkongen Grum", faction: "askefyrstens_horde", level: 10, maxHp: 1136, damage: [36, 47], attackRange: 3, attackInterval: 2.6, aggroRadius: 9, xp: 1140, attackAnimation: "1H_Melee_Attack_Chop", model: "skeleton_warrior", scale: 1.885, rare: true, dropBoost: 6, respawn: 90 },
];
