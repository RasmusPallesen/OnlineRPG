import type { CharacterModel, GameContent } from "@onlinerpg/shared";
import type { LoreData } from "./lore";

/** En bot, som serveren har gjort klar: figuren findes, og `token` logger den ind som enhver anden spiller. */
export interface BotSeat {
  /** Nummeret i listen (1, 2, 3 ...), så man kan skrive "/bots gå 7". */
  no: number;
  characterId: number;
  name: string;
  model: CharacterModel;
  level: number;
  token: string;
  /** Navnet på lederen af den gruppe, botten hører til, eller null, hvis den spiller alene. */
  leader: string | null;
  /** Det, den lærte, sidst bottene kørte (6.175). */
  lore?: LoreData;
}

/** Det, en bot fortæller om sig selv. Resten (liv, plads, niveau) kender serveren i forvejen. */
export interface BotReport {
  characterId: number;
  /** Hvad den er i gang med, på dansk. */
  doing: string;
  kills: number;
  deaths: number;
  quests: number;
  looted: number;
  xp: number;
  /** Gange, den har hjulpet en anden: helbredelse, skjold, velsignelse, undsætning eller en gave. */
  helped: number;
  /** Historier fortalt og hørt ved bålene. */
  told: number;
  heard: number;
  /** Sidder den ved et lejrbål nu? */
  fire: boolean;
}

/** Server → botprocessen. */
export type ToBots = { type: "start"; url: string; content: GameContent; seats: BotSeat[] } | { type: "stop" };

/** Botprocessen → server. `stuck`: botten kan ikke komme videre og skal hjælpes fri. */
export type FromBots = { type: "report"; bots: BotReport[] } | { type: "stuck"; characterId: number; goal: string } | { type: "lore"; characterId: number; lore: LoreData };
