import { FACTIONS, KOS_BELOW, type FactionId } from "../factions";
import { factionsAtWar, type WorldState } from "../houses";
import { goblinWar } from "../goblinPact";
import type { MonsterDef } from "./monsters";

/**
 * Hvem der angriber hvem (6.146). Vagter kæmper mod rivaliserende fraktioner og mod alt, der er fjendtligt af natur.
 * Neutrale og fraktionsløse angriber ingen og bliver ikke opsøgt af nogen; de slår kun igen.
 */
type Fighter = Pick<MonsterDef, "faction" | "level" | "elite" | "aggroRadius" | "traits">;

export const isGuard = (m: Fighter): boolean => !!m.traits?.guard;
export const isNeutral = (m: Fighter): boolean => !!m.traits?.neutral || !!FACTIONS[m.faction].none;

/** Angriber den fremmede på syne? Sky dyr og dem, der aldrig selv begynder, tæller ikke med. */
export const naturallyHostile = (m: Fighter): boolean =>
  !isNeutral(m) && FACTIONS[m.faction].base < KOS_BELOW && m.aggroRadius > 0 && !m.traits?.skittish;

/** Er den ene fraktion erklæret fjende af den anden? */
const rivals = (a: FactionId, b: FactionId) => FACTIONS[a].enemies.includes(b) || FACTIONS[b].enemies.includes(a);

/** Går de to til angreb på hinanden, når de ser hinanden? (Rovdyr og bytte regnes for sig, se MonsterTraits.hunts.) */
export function monstersHostile(a: Fighter, b: Fighter, state: WorldState | null | undefined): boolean {
  if (a.faction === b.faction || isNeutral(a) || isNeutral(b)) return false;
  const goblins = goblinWar(a, b, state, (f) => FACTIONS[f].base >= KOS_BELOW);
  if (goblins !== null) return goblins;
  if (factionsAtWar(a.faction, b.faction, state)) return true;
  if (!isGuard(a) && !isGuard(b)) return false;
  // En hjort er ikke en fjende, bare fordi den er et dyr; en rival er det kun, hvis den selv kan finde på at slå.
  const keepsWatchOver = (guard: Fighter, other: Fighter) =>
    isGuard(guard) && FACTIONS[guard.faction].base >= KOS_BELOW && naturallyHostile(other);
  return rivals(a.faction, b.faction) || keepsWatchOver(a, b) || keepsWatchOver(b, a);
}

/**
 * Må en spiller med denne anseelse gå til angreb på en NPC-vagt? Kun når vagtens fraktion selv ville angribe
 * spilleren; ellers kunne man slå byens vagter ihjel ved en fejl eller for sjov.
 */
export const mayAttackGuard = (standing: number): boolean => standing < KOS_BELOW;
