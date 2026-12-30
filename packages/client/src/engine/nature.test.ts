import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { CUTS, LOOPS, WEATHER_LOOPS } from "./soundFiles";
import { natureMix, type Habitat, type NatureTime } from "./nature";

const on = (day: number, month: number) => (month - 1) * 30 + day - 1;
const place = (p: Partial<Habitat> = {}): Habitat => ({ look: "valley", forest: 0, meadow: 0, water: 0, lake: 0, town: 0, ruin: 0, highland: 0, ...p });
const time = (p: Partial<NatureTime> = {}): NatureTime => ({ year: on(15, 7), phase: 0.5, warmth: 20, weather: { rain: 0, wind: 0.2 }, blizzard: 0, ...p });
const WOOD = place({ forest: 1 });
const SHORE = place({ water: 1, lake: 1 });
const MEADOW = place({ meadow: 1 });
const [NOON, MIDNIGHT, DAWN] = [0.5, 0, 0.27];

describe("naturens lyde", () => {
  it("cikaderne synger i sensommeren om dagen, ikke i maj, om natten eller i kulde", () => {
    const at = (t: Partial<NatureTime>) => natureMix(WOOD, time(t)).loops.cicadas;
    const best = at({ year: on(25, 8), phase: NOON });
    expect(best).toBeGreaterThan(0.7);
    expect(at({ year: on(15, 5) })).toBe(0);
    expect(at({ year: on(25, 8), phase: MIDNIGHT })).toBeLessThan(0.02);
    expect(at({ year: on(25, 8), warmth: 11 })).toBe(0);
  });

  it("frøerne kvækker ved søen på forårsaftener og ikke i skoven eller om vinteren", () => {
    const at = (h: Habitat, t: Partial<NatureTime>) => natureMix(h, time({ warmth: 12, ...t }));
    expect(at(SHORE, { year: on(20, 5), phase: MIDNIGHT }).loops.frogs).toBeGreaterThan(0.8);
    expect(at(SHORE, { year: on(20, 5), phase: NOON }).loops.frogs).toBeLessThan(0.2);
    expect(at(WOOD, { year: on(20, 5), phase: MIDNIGHT }).loops.frogs).toBe(0);
    expect(at(SHORE, { year: on(10, 1), phase: MIDNIGHT }).calls.frog).toBe(0);
  });

  it("morgenkoret i maj er højere end midt på dagen og langt højere end i januar", () => {
    const at = (t: Partial<NatureTime>) => natureMix(WOOD, time(t)).loops.birds;
    const may = at({ year: on(10, 5), phase: DAWN });
    expect(may).toBeGreaterThan(1.5 * at({ year: on(10, 5), phase: NOON }));
    expect(may).toBeGreaterThan(5 * at({ year: on(10, 1), phase: DAWN }));
    expect(at({ year: on(10, 5), phase: MIDNIGHT })).toBeLessThan(0.02);
  });

  it("bier og græshopper hører til engen i solen, ugler og ulve til natten", () => {
    const noon = natureMix(MEADOW, time());
    const night = natureMix(MEADOW, time({ phase: MIDNIGHT }));
    expect(noon.loops.bees).toBeGreaterThan(0.5);
    expect(noon.loops.grasshoppers).toBeGreaterThan(0.5);
    expect(night.loops.bees).toBe(0);
    expect(night.loops.crickets).toBeGreaterThan(0.5);
    expect(noon.calls.owl).toBe(0);
    expect(night.calls.owl).toBeGreaterThan(0);
    expect(noon.calls.wolf).toBe(0);
  });

  it("hjortene brøler kun i brunsten, og gøgen kukker kun i maj og juni", () => {
    const calls = (day: number) => natureMix(WOOD, time({ year: day, phase: DAWN })).calls;
    expect(calls(on(25, 9)).stag).toBeGreaterThan(0.5);
    expect(calls(on(25, 6)).stag).toBe(0);
    expect(calls(on(15, 5)).cuckoo).toBeGreaterThan(0.3);
    expect(calls(on(25, 9)).cuckoo).toBe(0);
  });

  it("regn og storm får dyrene til at tie, men ikke frøerne", () => {
    const rain = { rain: 0.6, wind: 0.4 };
    expect(natureMix(MEADOW, time({ weather: rain })).loops.grasshoppers).toBe(0);
    expect(natureMix(SHORE, time({ year: on(20, 5), phase: MIDNIGHT, weather: rain })).loops.frogs).toBeGreaterThan(0.5);
    expect(natureMix(place({ look: "frost" }), time({ phase: MIDNIGHT, blizzard: 1 })).calls.wolf).toBe(0);
  });

  it("plateauet og heden har ingen sommerlyde", () => {
    for (const look of ["frost", "ash"] as const) {
      const m = natureMix(place({ look, forest: 1, meadow: 1, lake: 1, water: 1 }), time());
      for (const v of Object.values(m.loops)) expect(v).toBe(0);
      expect(m.calls.frog).toBe(0);
    }
  });

  it("alle tal er gyldige hele året rundt", () => {
    for (let year = 0; year < 360; year += 7)
      for (let phase = 0; phase < 1; phase += 0.09)
        for (const h of [WOOD, SHORE, MEADOW, place({ town: 1 }), place({ look: "frost", lake: 1 })]) {
          const m = natureMix(h, time({ year, phase, warmth: -5 + year / 14 }));
          for (const v of [...Object.values(m.loops), ...Object.values(m.calls)]) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThan(12);
          }
        }
  });

  it("alle lydfiler findes", () => {
    for (const name of [...Object.keys(LOOPS), ...Object.keys(WEATHER_LOOPS), ...Object.keys(CUTS)]) expect(existsSync(new URL(`../../public/sounds/${name}.mp3`, import.meta.url)), name).toBe(true);
  });
});
