import { CLAN_EVENTS, PACT_EVENTS, VALLEY_EVENTS, pactActive, dayName, emptyGenerated, solarPhase, worldDays, type ActiveEvent, type TownEvent } from "@onlinerpg/shared";
import { emitGmApplied, onlineSnapshot, type PlayerSpot } from "./gmBus";
import type { WorldService } from "./WorldService";

/** Pausen før en ny begivenhed (ægte minutter): fra og til. Den første efter en genstart kommer hurtigere. */
const PAUSE_MIN_MS = 10 * 60_000;
const PAUSE_MAX_MS = 20 * 60_000;
/** Mens goblinpagten varer, kommer angrebene tættere. */
const PACT_PAUSE_MIN_MS = 5 * 60_000;
const PACT_PAUSE_MAX_MS = 8 * 60_000;
const FIRST_MS = 3 * 60_000;

/**
 * Dalens faste begivenheder (6.139 og 6.142): med jævne mellemrum sker der noget i eller lige uden for byen, når der er
 * spillere i Dalen. Valget passer til deres niveau og til dag eller nat, og den samme kommer aldrig to gange i træk.
 * Begivenheden kører gennem WorldService som spilmesterens og tæller med i dens grænse, men kræver ingen AI.
 */
export class TownEvents {
  private timer: NodeJS.Timeout | null = null;
  private nextAt: number;
  private last = "";

  constructor(
    private readonly world: WorldService,
    private readonly players: () => PlayerSpot[] = () => onlineSnapshot().players,
    /** Verdens tid i døgn (afgør dag og nat). */
    private readonly days: () => number = () => worldDays(Date.now()),
    private readonly rnd: () => number = Math.random,
    private readonly now: () => number = Date.now,
  ) {
    this.nextAt = this.now() + FIRST_MS;
  }

  start() {
    this.timer = setInterval(() => this.tick(), 15_000);
    this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Begivenhederne, der passer til spillerne i Dalen lige nu. */
  candidates(): TownEvent[] {
    const levels = this.players().filter((p) => p.zone === "valley").map((p) => p.level);
    const night = dayName(solarPhase(this.days())) === "nat";
    const fits = (list: readonly TownEvent[]) => list.filter(
      (e) => (e.when === "any" || (e.when === "night") === night) && levels.some((l) => l >= e.levels[0] && l <= e.levels[1]),
    );
    // Under pagten går angrebene på Floddal forud for alt det andet (6.160).
    const pact = pactActive(this.world.state);
    const attacks = pact ? fits(PACT_EVENTS) : [];
    return attacks.length > 0 ? attacks : [...fits(VALLEY_EVENTS), ...(pact ? [] : fits(CLAN_EVENTS))];
  }

  /** Sætter en begivenhed i gang, når pausen er gået, og der er nogen til at opleve den. */
  tick(): ActiveEvent | null {
    const now = this.now();
    // Når pagten sluttes, ventes der ikke på den gamle pause.
    if (pactActive(this.world.state) && this.nextAt > now + PACT_PAUSE_MAX_MS && this.world.activeEvents(now).every((e) => e.zone !== "valley")) this.nextAt = now;
    if (now < this.nextAt) return null;
    if (!this.world.canStartEvent(now) || this.world.activeEvents(now).some((e) => e.zone === "valley")) return null;
    const all = this.candidates();
    const fresh = all.filter((e) => e.event.id !== this.last);
    const pool = fresh.length > 0 ? fresh : all;
    if (pool.length === 0) return null;
    const pick = pool[Math.floor(this.rnd() * pool.length)]!;
    this.last = pick.event.id;
    const active = this.world.startEvent(structuredClone(pick.event), now);
    const [least, most] = pactActive(this.world.state) ? [PACT_PAUSE_MIN_MS, PACT_PAUSE_MAX_MS] : [PAUSE_MIN_MS, PAUSE_MAX_MS];
    this.nextAt = active.endsAt + least + this.rnd() * (most - least);
    emitGmApplied({ news: [], content: emptyGenerated(), events: [active] });
    return active;
  }
}
