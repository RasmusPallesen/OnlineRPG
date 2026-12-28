import { describe, expect, it } from "vitest";
import { WEATHER_LOOK } from "@onlinerpg/shared";
import { skyVeil } from "./weather";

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
