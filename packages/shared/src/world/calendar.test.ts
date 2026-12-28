import { describe, expect, it } from "vitest";
import { DAY_LENGTH_S, dayPhase, sunDirection } from "./daycycle";
import { MONTH_DAYS, applyDateJump, dateOf, dateText, daysOf, moonDirection, moonLight, moonPhase, moonShine, offsetForDays, parseDateJump, phaseOf, worldDays } from "./calendar";

const START = Date.UTC(2026, 11, 27, 21);
const at = (day: number, month: number, year: number, phase = 0) => daysOf({ day, month, year }) + phase;

describe("kalenderen", () => {
  it("begynder 1. januar år 1 med fuldmåne", () => {
    expect(dateOf(worldDays(START))).toEqual({ day: 1, month: 1, year: 1 });
    expect(moonPhase(worldDays(START)).name).toBe("fuldmåne");
    expect(moonLight(0)).toBe(1);
  });

  it("har samme klokkeslæt som døgnet altid har haft", () => {
    for (const t of [START, START + 777_777, 1.9e12]) expect(phaseOf(worldDays(t))).toBeCloseTo(dayPhase(t), 5);
  });

  it("skifter dag, måned og år ved midnat", () => {
    expect(dateText(at(30, 1, 1, 0.99))).toBe("30. januar år 1");
    expect(dateText(at(30, 1, 1) + 1)).toBe("1. februar år 1");
    expect(dateText(at(30, 12, 4) + 1)).toBe("1. januar år 5");
    for (let d = 0; d < 800; d++) expect(daysOf(dateOf(d))).toBe(d);
  });

  it("stiller uret til en hvilken som helst dato", () => {
    const target = at(14, 3, 3, 0.75);
    const offsetMs = offsetForDays(START, target);
    expect(worldDays(START, { offsetMs, frozen: null, by: "spilmester" })).toBeCloseTo(target, 5);
    expect(worldDays(START + DAY_LENGTH_S * 1000, { offsetMs, frozen: null, by: "spilmester" })).toBeCloseTo(target + 1, 5);
  });
});

describe("månen", () => {
  it("er fuld den 1. og ny den 16. i hver måned", () => {
    for (const month of [1, 7, 12]) {
      expect(moonPhase(at(1, month, 2, 0.9)).name).toBe("fuldmåne");
      expect(moonPhase(at(16, month, 2)).name).toBe("nymåne");
      expect(moonLight(at(16, month, 2))).toBeCloseTo(0);
    }
    expect(moonPhase(at(8, 1, 1, 0.5)).name).toBe("aftagende halvmåne");
    expect(moonPhase(at(23, 1, 1, 0.5)).name).toBe("tiltagende halvmåne");
  });

  it("står modsat solen ved fuldmåne, ved siden af den ved nymåne, og højt ved solnedgang som tiltagende halvmåne", () => {
    const full = moonDirection(at(1, 1, 1));
    const sun = sunDirection(0);
    expect(full.x).toBeCloseTo(-sun.x);
    expect(full.y).toBeCloseTo(-sun.y);
    expect(moonDirection(at(16, 1, 1, 0.5)).y).toBeCloseTo(sunDirection(0.5).y, 1);
    expect(moonDirection(at(23, 1, 1, 0.75)).y).toBeGreaterThan(0.95);
  });
});

describe("spring i kalenderen", () => {
  const now = at(5, 6, 2, 0.75);
  const go = (text: string) => {
    const jump = parseDateJump(text);
    const days = jump && applyDateJump(now, jump);
    return days === null ? null : `${dateText(days)} ${phaseOf(days).toFixed(2)}`;
  };

  it("tager dato, måned og år, hver for sig eller sammen, og bevarer resten", () => {
    for (const t of ["14 marts 3", "14. marts år 3", "14/3/3", "14.3.3", "14-3-3", "år 3 marts 14"]) expect(go(t), t).toBe("14. marts år 3 0.75");
    expect(go("20")).toBe("20. juni år 2 0.75");
    expect(go("okt")).toBe("5. oktober år 2 0.75");
    expect(go("år 9")).toBe("5. juni år 9 0.75");
    expect(go("16 januar kl 6")).toBe("16. januar år 2 0.25");
  });

  it("springer frem og tilbage og til næste fuldmåne og nymåne", () => {
    expect(go("+10 dage")).toBe("15. juni år 2 0.75");
    expect(go("-1 år")).toBe("5. juni år 1 0.75");
    expect(go("+2 måneder")).toBe("5. august år 2 0.75");
    expect(go("fuldmåne")).toBe("1. juli år 2 0.75");
    expect(go("nymåne")).toBe("16. juni år 2 0.75");
    expect(go("-9 år")).toBeNull();
  });

  it("afviser det, der ikke er en dato", () => {
    for (const t of ["", "31", "0 marts", "14/13", "blabla", "+3 bananer", "14 +2 dage", "ma", "år", "1 2 3", "kl 22"]) expect(parseDateJump(t), t).toBeNull();
  });
});

describe("månens lys", () => {
  it("er kraftigst ved fuldmåne, langt svagere ved halvmåne og væk ved nymåne", () => {
    expect(moonShine(0)).toBe(1);
    expect(moonShine(MONTH_DAYS / 2)).toBeCloseTo(0);
    expect(moonShine(MONTH_DAYS / 4)).toBeGreaterThan(0.2);
    expect(moonShine(MONTH_DAYS / 4)).toBeLessThan(0.4);
    for (let d = 1; d <= MONTH_DAYS / 2; d++) expect(moonShine(d)).toBeLessThan(moonShine(d - 1));
  });
});
