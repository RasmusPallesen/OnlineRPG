import { describe, expect, it } from "vitest";
import { clockText, DAY_LENGTH_S, dayPhase, parseChat } from "@onlinerpg/shared";
import { ClockService } from "./ClockService";

describe("ClockService", () => {
  it("følger uret, til administratorerne stiller det", () => {
    const now = 1_234_567_890;
    const c = new ClockService(() => now);
    expect(c.current.by).toBe("natur");
    expect(c.phase()).toBeCloseTo(dayPhase(now));
  });

  it("/tid 22 stiller klokken for alle, og døgnet kører videre derfra", () => {
    let now = 5_000_000;
    const c = new ClockService(() => now);
    const seen: string[] = [];
    c.onChange((m) => seen.push(m.by));
    c.set(22 / 24, false);
    expect(clockText(c.phase())).toBe("22:00");
    now += (DAY_LENGTH_S * 1000) / 24; // en time i spillet
    expect(clockText(c.phase())).toBe("23:00");
    expect(seen).toEqual(["spilmester"]);
  });

  it("/tid 6 fast står stille, og /tid nulstil giver døgnet tilbage", () => {
    let now = 7_000_000;
    const c = new ClockService(() => now);
    c.set(0.25, true);
    now += 600_000;
    expect(c.phase()).toBe(0.25);
    c.reset();
    expect(c.current).toEqual({ offsetMs: 0, frozen: null, by: "natur" });
    expect(c.phase()).toBeCloseTo(dayPhase(now));
  });
});

describe("/tid", () => {
  it("fortolkes med timer, minutter, ord og 'fast'", () => {
    expect(parseChat("/tid")).toEqual({ kind: "clock", action: "show" });
    expect(parseChat("/tid nulstil")).toEqual({ kind: "clock", action: "reset" });
    expect(parseChat("/tid 22")).toEqual({ kind: "clock", action: "set", phase: 22 / 24, freeze: false });
    expect(parseChat("/tid 6:30 fast")).toEqual({ kind: "clock", action: "set", phase: 6.5 / 24, freeze: true });
    expect(parseChat("/tid solnedgang")).toEqual({ kind: "clock", action: "set", phase: 18 / 24, freeze: false });
    expect(parseChat("/tid 25").kind).toBe("error");
    expect(parseChat("/tid blabla").kind).toBe("error");
  });
});
