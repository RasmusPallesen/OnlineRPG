import { describe, expect, it } from "vitest";
import { YEAR_DAYS, daysOf } from "./calendar";
import { daylightAt, moonDirection, seasonOf, solarPhase, sunDirection, sunTimes, untilSun } from "./season";

const at = (day: number, month: number, phase = 0, year = 1) => daysOf({ day, month, year }) + phase;

describe("årstiderne", () => {
  it("følger månederne", () => {
    expect([1, 2, 3, 5, 6, 8, 9, 11, 12].map((m) => seasonOf(at(15, m)))).toEqual(["vinter", "vinter", "forår", "forår", "sommer", "sommer", "efterår", "efterår", "vinter"]);
  });

  it("giver 16 timers dag ved midsommer, 8 ved midvinter og 12 ved jævndøgn", () => {
    const hours = (day: number, month: number) => {
      const { rise, set } = sunTimes(at(day, month));
      return (set - rise) * 24;
    };
    expect(hours(21, 6)).toBeCloseTo(16, 1);
    expect(hours(21, 12)).toBeCloseTo(8, 1);
    expect(hours(21, 3)).toBeCloseTo(12, 1);
    expect(hours(21, 9)).toBeCloseTo(12, 1);
  });

  it("solen er i horisonten ved solopgang og solnedgang, højest i syd ved middag og højere om sommeren", () => {
    for (let d = 0; d < YEAR_DAYS; d += 7) {
      const { rise, set } = sunTimes(d);
      expect(sunDirection(d + rise).y).toBeCloseTo(0, 2);
      expect(sunDirection(d + set).y).toBeCloseTo(0, 2);
      expect(sunDirection(d + 0.3).x).toBeLessThan(0);
      const noon = sunDirection(d + 0.5);
      expect(noon.z).toBeGreaterThan(0);
      expect(Math.hypot(noon.x, noon.y, noon.z)).toBeCloseTo(1);
    }
    expect(sunDirection(at(21, 6, 0.5)).y).toBeGreaterThan(0.85);
    expect(sunDirection(at(21, 12, 0.5)).y).toBeLessThan(0.35);
  });

  it("solens fase løber jævnt gennem hele året uden spring, også ved midnat", () => {
    let last = solarPhase(0);
    for (let d = 0.01; d < YEAR_DAYS; d += 0.01) {
      const p = solarPhase(d);
      const step = (p - last + 1) % 1;
      expect(step).toBeGreaterThan(0.004);
      expect(step).toBeLessThan(0.018);
      last = p;
    }
    expect(solarPhase(at(3, 12, 0.5))).toBeCloseTo(0.5);
  });

  it("natten er lang om vinteren, og tiden til solen skifter passer", () => {
    expect(daylightAt(at(21, 12, 17.5 / 24))).toBeLessThan(0.1);
    expect(daylightAt(at(21, 6, 17.5 / 24))).toBe(1);
    expect(untilSun(at(21, 12, 0.5), "set") * 24).toBeCloseTo(4, 1);
    expect(untilSun(at(21, 6, 22 / 24), "rise") * 24).toBeCloseTo(6, 1);
  });

  it("fuldmånen står modsat solen: højt om vinteren og lavt om sommeren; nymånen står ved solen", () => {
    for (const month of [1, 4, 7, 10]) {
      const [full, sun] = [moonDirection(at(1, month)), sunDirection(at(1, month))];
      for (const k of ["x", "y", "z"] as const) expect(full[k]).toBeCloseTo(-sun[k]);
      const [fresh, near] = [moonDirection(at(16, month)), sunDirection(at(16, month))];
      for (const k of ["x", "y", "z"] as const) expect(Math.abs(fresh[k] - near[k])).toBeLessThan(0.25);
    }
    expect(moonDirection(at(1, 1)).y).toBeGreaterThan(moonDirection(at(1, 7)).y + 0.4);
  });
});
