import { describe, expect, it } from "vitest";
import { DAY_LENGTH_S, clockText, dayName, dayPhase, daylight, sunDirection, sunElevation } from "./daycycle";

describe("dag/nat-cyklus", () => {
  it("fasen er i [0,1) og gentager sig hvert døgn", () => {
    for (const t of [0, 1234, 9_999_999, 1.7e12]) {
      const p = dayPhase(t);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(1);
      expect(dayPhase(t + DAY_LENGTH_S * 1000)).toBeCloseTo(p, 6);
    }
  });

  it("solen står højest ved middag, lavest ved midnat, og dagslyset følger den", () => {
    expect(sunElevation(0.5)).toBeCloseTo(1);
    expect(sunElevation(0)).toBeCloseTo(-1);
    expect(sunElevation(0.25)).toBeCloseTo(0);
    expect(sunDirection(0.5).y).toBeCloseTo(1);
    expect(daylight(0.5)).toBe(1);
    expect(daylight(0)).toBe(0);
    expect(daylight(0.25)).toBeGreaterThan(0.2);
    expect(daylight(0.25)).toBeLessThan(0.9);
    // Overgangen er jævn: ingen spring mellem tætte faser.
    for (let p = 0; p < 1; p += 0.001) expect(Math.abs(daylight(p + 0.001) - daylight(p))).toBeLessThan(0.05);
  });

  it("tekst for tiden", () => {
    expect(clockText(0)).toBe("00:00");
    expect(clockText(0.5)).toBe("12:00");
    expect([0.05, 0.3, 0.5, 0.75].map(dayName)).toEqual(["nat", "morgen", "dag", "aften"]);
  });
});
