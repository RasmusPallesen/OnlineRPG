import { DAY_LENGTH_S, NATURAL_CLOCK, applyDateJump, parseDateJump, phaseOf, worldDays, type ClockMessage } from "@onlinerpg/shared";

/**
 * Verdens tid i døgn (se shared/world/calendar), som klienten tegner den: dato, sol, måne,
 * skygger, miljølys og tåge. `?time=12` i adressen fastholder klokken lokalt, `?date=16-1-1`
 * vælger datoen, og `?speed=60` spoler tiden frem (til afprøvning). De gælder kun, til tiden
 * bliver stillet med /tid eller /dato (`moved`); derefter følger alt serverens tid.
 */
export function viewDays(nowMs: number, search: string, clock: ClockMessage | null, moved: boolean): number {
  let days = worldDays(nowMs, clock ?? NATURAL_CLOCK);
  if (moved) return days;
  const q = new URLSearchParams(search);
  const speed = Number(q.get("speed"));
  if (q.has("speed") && speed > 0) days = worldDays(nowMs) + (nowMs % SPEED_SPAN_MS) * (speed - 1) * DAYS_PER_MS;
  const jump = parseDateJump(q.get("date") ?? "");
  if (jump) days = applyDateJump(days, jump) ?? days;
  const fixed = Number(q.get("time"));
  if (q.has("time") && Number.isFinite(fixed)) days = Math.floor(days) + phaseOf(fixed / 24);
  return days;
}

/** Spolingen begynder forfra hver time, så datoen ikke løber løbsk. */
const SPEED_SPAN_MS = 3_600_000;
const DAYS_PER_MS = 1 / (DAY_LENGTH_S * 1000);
