import type { CharacterModel, GameContent } from "@onlinerpg/shared";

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
}

/** Server → botprocessen. */
export type ToBots = { type: "start"; url: string; content: GameContent; seats: BotSeat[] } | { type: "stop" };

/** Botprocessen → server. `stuck`: botten kan ikke komme videre og skal hjælpes fri. */
export type FromBots = { type: "report"; bots: BotReport[] } | { type: "stuck"; characterId: number; goal: string };
