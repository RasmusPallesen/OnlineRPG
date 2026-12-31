/** Hvor travlt der er på en server, til listen i karaktervælgeren (6.174). */
export type Population = "low" | "medium" | "high";

export const POPULATION_NAMES: Record<Population, string> = { low: "Lav", medium: "Middel", high: "Høj" };

/** Middel er fra 10 spillere og høj fra 30: Dalen er afprøvet med 20 samtidige (6.169). */
export function populationOf(players: number): Population {
  return players >= 30 ? "high" : players >= 10 ? "medium" : "low";
}

export const DEFAULT_SERVER_NAME = "Gairim";

export interface ServerInfo {
  name: string;
  /** Spillere i verden lige nu, uden bots. */
  players: number;
  /** Simulerede spillere (/bots); altid 0 i produktion. */
  bots: number;
}

/** Svar fra GET /api/servers. */
export interface ServersResponse {
  servers: ServerInfo[];
}
