import { SPARRING_KIND, type MonsterDef } from "./monsters";

/**
 * Sværhedsgraden (6.199). Monstrene har det liv, der står i deres data. Kampen er svær, fordi spillerens skade,
 * helbredelse og skjolde er afstemt efter den (levelPowerMultiplier), og fordi monstrene slår hårdere med niveauet.
 * Bosser er desuden hårdføre: de tager mindre af hvert slag.
 *
 * Målet (pnpm --filter @onlinerpg/server duels): én fjende på ens eget niveau koster mærkbart liv, to er en hård kamp,
 * tre skal man undgå, og en boss over ens niveau kræver en makker.
 */
/** De første niveauer er til at lære spillet: her slår monstrene som før, og derfra stiger det jævnt til fuld styrke. */
const EASY_UNTIL = 2;
const FULL_FROM = 10;
const ORDINARY = { damage: 1.7, damagePerLevel: 0.05 };
const BOSS = { damage: 2.3, damagePerLevel: 0.04 };
/** Så hårdfør er en boss på FULL_FROM, og så meget skal den mindst og højst kunne tage gange niveauet, uanset hvor ujævnt liv de har. */
const BOSS_HARDY = 2.5;
const BOSS_ENDURANCE = { least: 265, most: 320 };
/** Et almindeligt slag fra en boss er højst så meget gange dens niveau (før rustning), så ingen falder for to slag. */
const BOSS_HIT = 11;

type Foe = Pick<MonsterDef, "kind" | "level" | "elite" | "maxHp" | "damage">;

function grow(level: number, full: number, perLevel: number): number {
  const learned = Math.min(1, Math.max(0, (level - EASY_UNTIL) / (FULL_FROM - EASY_UNTIL)));
  return 1 + (full - 1) * learned + perLevel * Math.max(0, level - FULL_FROM);
}

/** En boss tager kun 1 / så meget af spillerens skade. Almindelige fjender tager det hele. */
export function hardiness(foe: Foe): number {
  if (!foe.elite) return 1;
  const factor = grow(foe.level, BOSS_HARDY, 0);
  if (foe.level < FULL_FROM) return factor;
  const par = foe.level / foe.maxHp;
  return Math.max(1, Math.min(Math.max(factor, BOSS_ENDURANCE.least * par), BOSS_ENDURANCE.most * par));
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

/** Så stor en del af spillerens skade trænger igennem: mindre mod bosser og mod dem, der er højere i niveau. */
export const outmatched = (foe: Foe, playerLevel: number): number => (1 - gap(foe, playerLevel)) / hardiness(foe);
/** Monstrets skade på en spiller, der er lavere i niveau. */
export const overpowers = (foe: Pick<Foe, "level" | "elite">, playerLevel: number): number => 1 + gap(foe, playerLevel);
