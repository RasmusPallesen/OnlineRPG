import { describe, expect, it } from "vitest";
import { WEATHER_LOOK } from "@onlinerpg/shared";
import { clearMorning, skyVeil } from "./weather";

describe("skyernes slør", () => {
  it("skjuler sol og måne helt i overskyet vejr, regn og uvejr", () => {
    for (const id of ["overcast", "drizzle", "storm"] as const) expect(skyVeil(WEATHER_LOOK[id])).toBe(1);
  });
  it("lader dem stå i klart og let overskyet vejr", () => {
    for (const id of ["clear", "fair"] as const) expect(skyVeil(WEATHER_LOOK[id])).toBe(0);
  });
  it("skjuler dem også, når det regner fra en ellers åben himmel", () => {
    expect(skyVeil({ cover: 0.2, rain: 0.35 })).toBe(1);
  });
});

describe("morgendisen", () => {
  const w = WEATHER_LOOK;
  it("kommer efter en skyfri nat og er lettet før middag", () => {
    expect(clearMorning(0.28, w.clear)).toBe(1);
    for (const phase of [0, 0.1, 0.45, 0.5, 0.75, 0.99]) expect(clearMorning(phase, w.clear)).toBe(0);
  });
  it("er næsten væk, når skyerne har holdt på varmen, eller det regner", () => {
    expect(clearMorning(0.28, w.fair)).toBeLessThan(0.1);
    for (const id of ["overcast", "drizzle", "storm"] as const) expect(clearMorning(0.28, w[id])).toBe(0);
  });
});
