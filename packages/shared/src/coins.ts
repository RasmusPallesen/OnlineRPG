/**
 * Møntfoden (6.165): kobber, sølv, guld og platin, 100 af hver til den næste. Pungen, priserne og byttet regnes i
 * KOBBER. Indholdet i databasen (genstandes værdi, monstres `gold`, quests' `gold`, materialers pris) står i SØLV:
 * det, der før hed ét guld, er nu ét sølv, så gamle priser og penge har samme værdi som før.
 */
export const COINS = [
  { id: "platinum", name: "platin", worth: 1_000_000 },
  { id: "gold", name: "guld", worth: 10_000 },
  { id: "silver", name: "sølv", worth: 100 },
  { id: "copper", name: "kobber", worth: 1 },
] as const;
export type CoinId = (typeof COINS)[number]["id"];

/** Kobber i én sølv: ganges på alle beløb fra indholdet. */
export const SILVER = 100;

/** Så stor en del af beløbet i byttetabellen har et monster på sig. Der dræbes langt flere fjender pr. niveau end før. */
export const KILL_COIN_FACTOR = 0.35;
/** Så stor en del af questens beløb udbetales. */
export const QUEST_COIN_FACTOR = 0.6;

/** Questens belønning i kobber. */
export const questCoins = (rewards: { gold: number }): number => Math.round(rewards.gold * SILVER * QUEST_COIN_FACTOR);

/** Beløbet delt i mønter, den største først; tomme mønter er med. */
export function coinParts(copper: number): Array<{ id: CoinId; name: string; n: number }> {
  let rest = Math.max(0, Math.floor(copper));
  return COINS.map(({ id, name, worth }) => {
    const n = Math.floor(rest / worth);
    rest -= n * worth;
    return { id, name, n };
  });
}

/** Beløbet som tekst, fx "1 guld, 52 sølv og 8 kobber". */
export function coinText(copper: number): string {
  const parts = coinParts(copper)
    .filter((p) => p.n > 0)
    .map((p) => `${p.n} ${p.name}`);
  if (parts.length === 0) return "0 kobber";
  return parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} og ${parts.at(-1)}`;
}
