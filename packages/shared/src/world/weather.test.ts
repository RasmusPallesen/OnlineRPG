import { describe, expect, it } from "vitest";
import { WEATHER_IDS, WEATHER_LOOK, WEATHER_NAMES, isWeatherId, nextWeather } from "./weather";
import { buildGmBatch } from "../generated";

describe("vejret", () => {
  it("har alle seks typer med navn og udseende", () => {
    expect(WEATHER_IDS).toHaveLength(6);
    for (const id of WEATHER_IDS) {
      expect(WEATHER_NAMES[id]).toBeTruthy();
      const look = WEATHER_LOOK[id];
      expect(look.cover).toBeGreaterThanOrEqual(0);
      expect(look.cover).toBeLessThanOrEqual(1);
      expect(look.light).toBeGreaterThan(0);
    }
    expect(isWeatherId("storm")).toBe(true);
    expect(isWeatherId("snow")).toBe(false);
  });

  it("regn kun i de to regntyper; lyn kun i uvejr", () => {
    for (const id of WEATHER_IDS) expect(WEATHER_LOOK[id].rain > 0).toBe(id === "drizzle" || id === "storm");
    expect(WEATHER_IDS.filter((id) => WEATHER_LOOK[id].lightning)).toEqual(["storm"]);
    expect(WEATHER_LOOK.storm.rain).toBeGreaterThan(WEATHER_LOOK.drizzle.rain);
  });

  it("naturen skifter altid til noget andet og når alle typer", () => {
    const seen = new Set<string>();
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    let id: (typeof WEATHER_IDS)[number] = WEATHER_IDS[0];
    for (let i = 0; i < 4000; i++) {
      const next = nextWeather(id, rnd);
      expect(next).not.toBe(id);
      seen.add(next);
      id = next;
    }
    expect(seen.size).toBe(6);
  });

  it("spilmesterens svar: gyldigt vejr tages med og afgrænses, ukendt afvises", () => {
    const ok = buildGmBatch({ weather: { id: "storm", minutes: 500 } }, 1);
    expect(ok.batch.weather).toEqual({ id: "storm", minutes: 60 });
    expect(buildGmBatch({ weather: { id: "fog" } }, 1).batch.weather).toEqual({ id: "fog", minutes: 20 });
    const bad = buildGmBatch({ weather: { id: "snow", minutes: 10 } }, 1);
    expect(bad.batch.weather).toBeUndefined();
    expect(bad.warnings.length).toBe(1);
  });
});
