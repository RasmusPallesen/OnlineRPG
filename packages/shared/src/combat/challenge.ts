import { SPARRING_KIND, type MonsterDef } from "./monsters";

/**
 * Sværhedsgraden (6.199). Monstrenes egne tal (monsterSeed, databasen og spilmesterens) er uændrede; her står, hvor meget
 * de ganges med i kamp mod spillere. Spillerens skade vokser hurtigere end monstrenes liv, fordi linjer, åbninger og
 * udstyr lægges oven i niveauet, så faktorerne vokser med monstrets eget niveau. De afhænger aldrig af spilleren.
 *
 * Målet (pnpm --filter @onlinerpg/server duels): én fjende på ens eget niveau koster mærkbart liv, to er en hård kamp,
 * tre skal man undgå, og en boss på ens niveau eller derover kræver en makker.
 */
/** De første niveauer er til at lære spillet: her er alt som før, og derfra stiger det jævnt til fuld styrke. */
const EASY_UNTIL = 2;
const FULL_FROM = 10;
const ORDINARY = { health: 2.5, healthPerLevel: 0.12, damage: 1.7, damagePerLevel: 0.05 };
const BOSS = { health: 4.3, healthPerLevel: 0.1, damage: 2.3, damagePerLevel: 0.04 };
/**
 * Fra FULL_FROM holdes en boss' liv mellem disse to gange niveauet i anden. Bossernes egne tal er meget ujævne: nogle af
 * de ældre var knap sejere end en vagtpost, og Kongen uden navn blev for meget for tre på hans niveau.
 */
const BOSS_HEALTH = { least: 55, most: 75 };
/** Et almindeligt slag fra en boss er højst så meget gange dens niveau (før rustning), så ingen falder for to slag. */
const BOSS_HIT = 11;

type Foe = Pick<MonsterDef, "kind" | "level" | "elite" | "maxHp" | "damage">;

function grow(level: number, full: number, perLevel: number): number {
  const learned = Math.min(1, Math.max(0, (level - EASY_UNTIL) / (FULL_FROM - EASY_UNTIL)));
  return 1 + (full - 1) * learned + perLevel * Math.max(0, level - FULL_FROM);
}

/** Så mange gange mere liv har monstret i kamp, end der står i dets data. */
export function toughness(foe: Foe): number {
  if (foe.kind === SPARRING_KIND) return 1;
  const t = foe.elite ? BOSS : ORDINARY;
  const factor = grow(foe.level, t.health, t.healthPerLevel);
  if (!foe.elite || foe.level < FULL_FROM) return factor;
  const par = foe.level ** 2 / foe.maxHp;
  return Math.min(Math.max(factor, BOSS_HEALTH.least * par), Math.max(1, BOSS_HEALTH.most * par));
}

/** Så mange gange hårdere slår monstret en spiller, end der står i dets data. */
export function ferocity(foe: Foe): number {
  if (foe.kind === SPARRING_KIND) return 1;
  const t = foe.elite ? BOSS : ORDINARY;
  const factor = grow(foe.level, t.damage, t.damagePerLevel);
  if (!foe.elite) return factor;
  return Math.min(factor, Math.max(1, (BOSS_HIT * foe.level * 2) / (foe.damage[0] + foe.damage[1])));
}

/** For hvert niveau, fjenden er over spilleren, rammer spilleren så meget svagere og fjenden så meget hårdere, op til loftet. */
export const LEVEL_GAP = { ordinary: 0.08, boss: 0.15 };
export const LEVEL_GAP_MAX = 5;

const gap = (foe: Pick<Foe, "level" | "elite">, playerLevel: number) =>
  (foe.elite ? LEVEL_GAP.boss : LEVEL_GAP.ordinary) * Math.min(LEVEL_GAP_MAX, Math.max(0, foe.level - playerLevel));

/** Spillerens skade på et monster, der er højere i niveau. Lavere og lige fjender tager fuld skade. */
export const outmatched = (foe: Pick<Foe, "level" | "elite">, playerLevel: number): number => 1 - gap(foe, playerLevel);
/** Monstrets skade på en spiller, der er lavere i niveau. */
export const overpowers = (foe: Pick<Foe, "level" | "elite">, playerLevel: number): number => 1 + gap(foe, playerLevel);
