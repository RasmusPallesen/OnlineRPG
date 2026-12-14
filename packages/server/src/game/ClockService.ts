import { clockPhase, NATURAL_CLOCK, offsetForPhase, type ClockMessage } from "@onlinerpg/shared";

type Listener = (message: ClockMessage) => void;

/**
 * Døgnet i hele verden. Normalt følger det uret (se dayPhase), så alle ser samme tid uden at
 * serveren sender noget. Administratorerne kan stille det (/tid 22) eller fastholde det (/tid 22 fast)
 * til afprøvning; /tid nulstil giver det tilbage til naturen. Det gemmes ikke: en genstart nulstiller det.
 */
export class ClockService {
  private clock: ClockMessage = NATURAL_CLOCK;
  private readonly listeners = new Set<Listener>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Stiller døgnet til fasen `phase` (0–1). Med `freeze` står det stille, ellers kører det videre derfra. */
  set(phase: number, freeze: boolean) {
    this.change(freeze ? { offsetMs: 0, frozen: phase, by: "spilmester" } : { offsetMs: offsetForPhase(this.now(), phase), frozen: null, by: "spilmester" });
  }

  /** Giver døgnet tilbage til naturen (uret). */
  reset() {
    this.change(NATURAL_CLOCK);
  }

  /** Døgnets fase lige nu (0–1). */
  phase(): number {
    return clockPhase(this.now(), this.clock);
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
