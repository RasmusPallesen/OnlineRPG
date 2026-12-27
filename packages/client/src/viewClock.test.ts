import { describe, expect, it } from "vitest";
import type { ClockMessage } from "@onlinerpg/shared";
import { viewDays } from "./viewClock";

const evening: ClockMessage = { offsetMs: 0, frozen: 0.75, by: "spilmester" };

describe("døgnet i klienten", () => {
  it("følger /tid, også når adressen har ?time=", () => {
    expect(viewDays(0, "?time=7", evening, false)).toBeCloseTo(7 / 24);
    expect(viewDays(0, "?time=7", evening, true)).toBe(0.75);
    expect(viewDays(0, "?speed=60", evening, true)).toBe(0.75);
  });

  it("følger serveren uden noget i adressen", () => {
    expect(viewDays(0, "", evening, false)).toBe(0.75);
  });
});
