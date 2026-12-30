import { describe, expect, it } from "vitest";
import { dangerOf, layersFor } from "./battleMusic";

const foe = (level: number, elite = false) => ({ level, elite });
const well = { level: 10, life: 1 };

describe("kampmusikken følger faren", () => {
  it("er stille over for småkravl og uden fjender", () => {
    expect(layersFor(dangerOf(well, []), null)).toEqual({ low: 0, high: 0 });
    expect(layersFor(dangerOf(well, [foe(4), foe(4)]), null).low).toBe(0);
  });

  it("stiger med antal, niveau og hvor lidt liv man har tilbage", () => {
    const one = dangerOf(well, [foe(10)]);
    const three = dangerOf(well, [foe(10), foe(10), foe(10)]);
    expect(one).toBeLessThan(three);
    expect(dangerOf(well, [foe(13)])).toBeGreaterThan(one);
    expect(dangerOf({ level: 10, life: 0.15 }, [foe(10)])).toBeGreaterThan(one + 0.2);
    expect(layersFor(one, null).high).toBe(0);
    expect(layersFor(three, null).high).toBeGreaterThan(0.9);
  });

  it("bossens tema er der hele tiden og er fuldt til sidst", () => {
    expect(layersFor(0.1, { life: 1 }).low).toBe(1);
    expect(layersFor(0.1, { life: 1 }).high).toBeLessThan(0.6);
    expect(layersFor(0.1, { life: 0.4 }).high).toBe(1);
  });
});
