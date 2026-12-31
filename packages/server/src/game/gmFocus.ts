import { GM_MAX_LEVEL } from "@onlinerpg/shared";
import type { PlayerSpot } from "./gmBus";

/**
 * Hvem spilmesterens næste kald er til (6.171). Spillerne deles i niveautrin for hver zone, og de trin, der trænger
 * mest, får kaldet: mange spillere, og længe siden de sidst fik noget nyt. Antallet af trin, ikke af spillere,
 * bestemmer, hvor tit der kaldes.
 */

/** Så mange niveauer er der i et trin (1-4, 5-8 …). */
const BAND = 4;
/** Så mange trin er et kald til. */
export const FOCUS_GROUPS = 2;
/** Så mange ting må et kald højst skabe. */
export const CALL_CAP = 4;
/** Et trin, der aldrig har fået noget, regnes som at have ventet så længe; længere ventetid tæller ikke mere. */
const MAX_WAIT_MS = 12 * 3600_000;

export interface PlayerGroup {
  /** Fx "valley:5". */
  key: string;
  zone: string;
  players: number;
  /** Laveste og højeste niveau blandt spillerne i trinnet. */
  levels: [min: number, max: number];
}

export function playerGroups(spots: readonly Pick<PlayerSpot, "zone" | "level">[]): PlayerGroup[] {
  const groups = new Map<string, PlayerGroup>();
  for (const { zone, level } of spots) {
    const key = `${zone}:${Math.floor((level - 1) / BAND) * BAND + 1}`;
    const g = groups.get(key);
    if (!g) groups.set(key, { key, zone, players: 1, levels: [level, level] });
    else {
      g.players++;
      g.levels = [Math.min(g.levels[0], level), Math.max(g.levels[1], level)];
    }
  }
  return [...groups.values()];
}

/** Niveauerne, der skabes til: fra 1 under trinnets laveste til 2 over det højeste, inden for det, spilmesteren må skabe. */
export const targetLevels = (g: PlayerGroup): [min: number, max: number] => [
  Math.min(GM_MAX_LEVEL, Math.max(1, g.levels[0] - 1)),
  Math.min(GM_MAX_LEVEL, g.levels[1] + 2),
];

/** Kan spilmesteren skabe noget, der passer til trinnet? */
const reachable = (g: PlayerGroup) => g.levels[0] - 2 <= GM_MAX_LEVEL;

/** Ordner trinnene efter, hvem der trænger mest. `served` er, hvornår et trin sidst fik noget. */
export function byNeed(groups: readonly PlayerGroup[], served: ReadonlyMap<string, number>, now: number): PlayerGroup[] {
  // Kvadratroden: seks spillere går forud for én, men én kommer også til.
  const need = (g: PlayerGroup) => Math.sqrt(g.players) * Math.min(MAX_WAIT_MS, now - (served.get(g.key) ?? -Infinity));
  return [...groups].sort((a, b) => Number(reachable(b)) - Number(reachable(a)) || need(b) - need(a));
}

/** Tiden mellem to kald: ét trin giver det dobbelte af `base`, to trin 4/3 og tre eller flere `base` (60, 40 og 30 minutter). */
export const callInterval = (groups: number, base: number): number => (groups <= 1 ? base * 2 : groups === 2 ? (base * 4) / 3 : base);

/** Hvor mange ting det næste kald må skabe: færre, jo mindre der er tilbage af døgnets, så de rækker længere. */
export const callAllowance = (remaining: number): number => Math.max(0, Math.min(CALL_CAP, Math.ceil(remaining / 4)));
