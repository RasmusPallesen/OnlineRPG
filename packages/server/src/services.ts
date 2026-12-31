import type { AccountService } from "./auth/AccountService";
import type { BotManager } from "./bots/BotManager";
import type { BankService } from "./game/BankService";
import type { ClockService } from "./game/ClockService";
import type { GameMaster } from "./game/GameMaster";
import type { WeatherService } from "./game/WeatherService";
import type { WorldService } from "./game/WorldService";
import type { OnlineCharacters } from "./rooms/OnlineCharacters";

export interface Services {
  accounts: AccountService;
  online: OnlineCharacters;
  /** Kontienes bankbokse, og køen, alle figurer gemmes gennem. */
  banks: BankService;
  /** Verdenstilstanden (krigen mellem husene); udeladt i tests, der ikke har en. */
  world?: WorldService;
  /** AI-spilmesteren (kan udeles, hvis den er slået fra). */
  gm?: GameMaster;
  /** Vejret i verden (udeladt i tests). */
  weather?: WeatherService;
  /** Døgnet (administratorerne kan stille det; udeladt i tests). */
  clock?: ClockService;
  /** Simulerede spillere (/bots); findes kun på en udviklers egen maskine, se botsAllowed. */
  bots?: BotManager;
}

let services: Services | null = null;

/**
 * Rum oprettes af Colyseus, så de kan ikke få afhængigheder via konstruktøren.
 * I stedet sættes de her én gang ved opstart (og i tests).
 */
export function setServices(value: Services) {
  services = value;
}

export function getServices(): Services {
  if (!services) throw new Error("Services er ikke sat op (kald setServices ved opstart)");
  return services;
}
