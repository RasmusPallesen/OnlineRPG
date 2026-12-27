import { applyDateJump, NATURAL_CLOCK, offsetForDays, phaseOf, worldDays, type ClockMessage, type DateJump } from "@onlinerpg/shared";

type Listener = (message: ClockMessage) => void;

/**
 * Døgnet i hele verden. Normalt følger det uret (se dayPhase), så alle ser samme tid uden at
 * serveren sender noget. Administratorerne kan stille det (/tid 22) eller fastholde det (/tid 22 fast)
 * eller springe i kalenderen (/dato 14 marts 3); /tid nulstil giver det tilbage til naturen. Det gemmes ikke: en genstart nulstiller det.
 */
export class ClockService {
  private clock: ClockMessage = NATURAL_CLOCK;
  private readonly listeners = new Set<Listener>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Stiller klokken til fasen `phase` (0–1); datoen bliver. Med `freeze` står tiden stille, ellers kører den videre derfra. */
  set(phase: number, freeze: boolean) {
    this.setDays(Math.floor(this.days()) + phase, freeze);
  }

  /** Springer til en anden dato. Står tiden stille, bliver den ved med det. False: springet ender uden for kalenderen. */
  jump(jump: DateJump, freeze: boolean): boolean {
    const days = applyDateJump(this.days(), jump);
    if (days === null) return false;
    this.setDays(days, freeze || this.clock.frozen !== null);
    return true;
  }

  private setDays(days: number, freeze: boolean) {
    this.change(freeze ? { offsetMs: 0, frozen: days, by: "spilmester" } : { offsetMs: offsetForDays(this.now(), days), frozen: null, by: "spilmester" });
  }

  /** Giver døgnet tilbage til naturen (uret). */
  reset() {
    this.change(NATURAL_CLOCK);
  }

  /** Døgnets fase lige nu (0–1). */
  phase(): number {
    return phaseOf(this.days());
  }

  /** Verdens tid i døgn: dato, klokken og månens fase (se calendar.ts). */
  days(): number {
    return worldDays(this.now(), this.clock);
  }

  get current(): ClockMessage {
    return this.clock;
  }

  private change(clock: ClockMessage) {
    this.clock = clock;
    for (const l of this.listeners) {
      try {
        l(clock);
      } catch (e) {
        console.error("[døgn] en zone kunne ikke tage imod døgnet:", e);
      }
    }
  }

  /** Tilmelder en zone; returnerer en funktion, der afmelder den igen. */
  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
