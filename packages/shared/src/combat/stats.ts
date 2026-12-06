/** Niveauer, erfaring og livspoint. Bruges af både server (regler) og klient (UI). */

export const MAX_LEVEL = 20;

/** Erfaring der skal til for at gå fra `level` til næste niveau. */
export function xpToNextLevel(level: number): number {
  if (level >= MAX_LEVEL) return 0;
  return Math.round(100 * Math.pow(level, 1.5));
}

/** En spillers max livspoint på et givet niveau. */
export function playerMaxHp(level: number): number {
  return 100 + 20 * (level - 1);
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
