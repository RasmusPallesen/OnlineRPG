import { describe, expect, it } from "vitest";
import { defaultRecipe, parseRecipe, randomRecipe, SHAPES } from "./recipe";

describe("opskriften på et menneske", () => {
  it("er den samme, når den gemmes og læses igen", () => {
    for (const sex of ["male", "female"] as const) {
      for (const r of [defaultRecipe(sex), randomRecipe(sex, 7, { head: { style: "haette", color: "#334455" }, mainHand: { style: "2h_staff" } })]) expect(parseRecipe(JSON.stringify(r))).toEqual(r);
    }
  });
  it("giver samme person for samme frø og holder sig inden for skyderne", () => {
    expect(randomRecipe("female", 12)).toEqual(randomRecipe("female", 12));
    for (let seed = 1; seed < 200; seed++) {
      const r = randomRecipe(seed % 2 ? "male" : "female", seed);
      for (const d of SHAPES) expect(r.shape[d.id]).toSatisfy((v: number) => v >= d.min && v <= d.max);
    }
  });
  it("retter værdier uden for grænserne og afviser andet end mennesker", () => {
    const r = parseRecipe(JSON.stringify({ v: 1, sex: "male", shape: { height: 9, ukendt: 3 }, skin: "javascript:1", hair: "toString", gear: { head: { style: 4 }, chest: { style: "skjorte", color: "rød" } } }));
    expect(r.shape).toEqual({ height: 2.1 });
    expect([r.skin, r.hair]).toEqual([defaultRecipe("male").skin, "skilning"]);
    expect(r.gear).toEqual({ chest: { style: "skjorte", color: "#888888" } });
    expect(() => parseRecipe('{"v":1}')).toThrow();
    expect(() => parseRecipe("ikke json")).toThrow(SyntaxError);
  });
});
