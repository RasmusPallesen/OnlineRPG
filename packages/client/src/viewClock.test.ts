import { describe, expect, it } from "vitest";
import type { ClockMessage } from "@onlinerpg/shared";
import { viewPhase } from "./viewClock";

const evening: ClockMessage = { offsetMs: 0, frozen: 0.75, by: "spilmester" };

describe("døgnet i klienten", () => {
  it("følger /tid, også når adressen har ?time=", () => {
    expect(viewPhase(0, "?time=7", evening, false)).toBeCloseTo(7 / 24);
    expect(viewPhase(0, "?time=7", evening, true)).toBe(0.75);
    expect(viewPhase(0, "?speed=60", evening, true)).toBe(0.75);
  });

  it("følger serveren uden noget i adressen", () => {
    expect(viewPhase(0, "", evening, false)).toBe(0.75);
  });
});
