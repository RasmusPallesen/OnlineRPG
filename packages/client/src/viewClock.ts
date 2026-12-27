import { NATURAL_CLOCK, clockPhase, type ClockMessage } from "@onlinerpg/shared";

/**
 * Døgnets fase, som klienten tegner den (himmel, sol, skygger, miljølys og tåge).
 * `?time=12` i adressen fastholder klokken lokalt, og `?speed=60` spoler tiden frem (til
 * afprøvning). De gælder kun, til døgnet bliver stillet med /tid (`moved`); derefter følger
 * alt serverens døgn, også når adressen stadig har `?time=`.
 */
export function viewPhase(nowMs: number, search: string, clock: ClockMessage | null, moved: boolean): number {
  if (!moved) {
    const q = new URLSearchParams(search);
    const fixed = Number(q.get("time"));
    if (q.has("time") && Number.isFinite(fixed)) return (((fixed % 24) + 24) % 24) / 24;
    const speed = Number(q.get("speed"));
    if (q.has("speed") && speed > 0) return clockPhase(nowMs * speed);
  }
  return clockPhase(nowMs, clock ?? NATURAL_CLOCK);
}
