import type { HouseId, MonsterDef, WorldState } from "@onlinerpg/shared";

/**
 * Det spillet melder til verdenstilstanden: hvad spillerne har udrettet. Zonerne kalder
 * `worldTally()`, som er tom (ingen tælling), indtil serveren har sat en WorldService op.
 */
export interface WorldTally {
  /** Husenes forhold lige nu (bestemmer, hvem et drab gavner). */
  readonly state: WorldState;
  quest(id?: string): void;
  /** En spiller døde et sted (til spilmesterens overblik; ingen navne). */
  death?(zone: string, x: number, z: number): void;
  damage(amount: number): void;
  healing(amount: number): void;
  /** Et drab: på et medlem af `house`, eller null for et monster uden hus. */
  kill(house: HouseId | null): void;
  /** Et drab, spillerne har fortjent: kan flytte goblinernes fælles trussel (6.160). */
  goblinKill?(def: MonsterDef, killers: readonly string[]): void;
  /** Et vigtigt monster (spilmesterens eget, elite eller sjældent) er nedkæmpet. Ingen spillernavne. */
  notableKill?(name: string, zone: string, x: number, z: number, killers: number, own: boolean): void;
  /** Faktorer for erfaring og guld ved drab i zonen (begivenheder), 1 = ingen ændring. */
  modifiers(zone: string): { xp: number; gold: number };
}

let tally: WorldTally | null = null;

export const setWorldTally = (value: WorldTally | null) => {
  tally = value;
};
export const worldTally = (): WorldTally | null => tally;
