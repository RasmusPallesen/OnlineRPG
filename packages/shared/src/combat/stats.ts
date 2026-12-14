/** Niveauer og erfaring (livspoint m.m. beregnes i attributes.ts). Bruges af både server (regler) og klient (UI). */

/** Højeste niveau for spillere (hævet fra 20 til 30 med Frostplateauet, hvis monstre er niveau 15-25). */
export const MAX_LEVEL = 30;

/** Erfaring der skal til for at gå fra `level` til næste niveau. */
export function xpToNextLevel(level: number): number {
  if (level >= MAX_LEVEL) return 0;
  return Math.round(100 * Math.pow(level, 1.5));
}

/** Skade og helbredelse vokser med 12 % pr. niveau. */
export function levelPowerMultiplier(level: number): number {
  return 1 + 0.12 * (level - 1);
}

/**
 * Erfaring for at dræbe et monster. Monstre der er meget lavere end
 * spilleren giver mindre (og til sidst næsten intet), så man ikke kan
 * stige ved at nedkæmpe de svageste.
 */
export function xpForKill(baseXp: number, monsterLevel: number, playerLevel: number): number {
  const diff = playerLevel - monsterLevel;
  const factor = diff <= 0 ? 1 + Math.min(-diff, 3) * 0.1 : Math.max(0.1, 1 - diff * 0.2);
  return Math.max(1, Math.round(baseXp * factor));
}

/** Et monster så mange niveauer under en spiller er trivielt: det giver en gruppe ingen erfaring. */
export const TRIVIAL_LEVEL_DIFF = 5;
/** Hvert gruppemedlem lægger så meget til den samlede erfaring (0,1 = 10 %). */
export const GROUP_XP_BONUS = 0.1;
/** Gruppemedlemmer længere væk end dette (meter) fra et drab deler ikke erfaring og bytte. */
export const GROUP_SHARE_RANGE = 60;

export const isTrivialKill = (monsterLevel: number, playerLevel: number) => playerLevel - monsterLevel >= TRIVIAL_LEVEL_DIFF;

/**
 * Hvert gruppemedlems andel af erfaringen for et drab. Den samlede erfaring
 * (regnet ud fra det højeste niveau i gruppen) ganges med 1 + 0,1 × antal
 * spillere og deles lige. Er monstret trivielt for blot ét medlem, får ingen
 * noget (0). Med under to spillere gælder reglerne for en enkelt spiller.
 */
export function groupKillXp(baseXp: number, monsterLevel: number, memberLevels: readonly number[]): number {
  const n = memberLevels.length;
  if (n < 2) return n === 1 ? xpForKill(baseXp, monsterLevel, memberLevels[0]!) : 0;
  if (memberLevels.some((l) => isTrivialKill(monsterLevel, l))) return 0;
  const pool = xpForKill(baseXp, monsterLevel, Math.max(...memberLevels)) * (1 + GROUP_XP_BONUS * n);
  return Math.max(1, Math.round(pool / n));
}

/**
 * Lægger erfaring til og håndterer level-up (evt. flere på én gang).
 * På max niveau gemmes der ikke mere erfaring.
 */
export function addXp(level: number, xp: number, gained: number): { level: number; xp: number; levelsGained: number } {
  let l = level;
  let x = xp + gained;
  let levelsGained = 0;
  while (l < MAX_LEVEL && x >= xpToNextLevel(l)) {
    x -= xpToNextLevel(l);
    l++;
    levelsGained++;
  }
  if (l >= MAX_LEVEL) x = 0;
  return { level: l, xp: x, levelsGained };
}

/** Tilfældigt heltal i [min, max] skaleret med en multiplikator. */
export function rollAmount(range: readonly [number, number], multiplier: number, random = Math.random): number {
  const [min, max] = range;
  return Math.round((min + random() * (max - min)) * multiplier);
}
