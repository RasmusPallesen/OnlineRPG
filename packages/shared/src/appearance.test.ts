import { describe, expect, it } from "vitest";
import { decodeAppearance, defaultAppearance, encodeAppearance, randomAppearance, sanitizeAppearance, SHAPES } from "./appearance";

describe("en figurs udseende", () => {
  it("overlever at blive sendt og læst igen", () => {
    for (let seed = 1; seed < 60; seed++) {
      const a = sanitizeAppearance(randomAppearance(seed % 2 ? "male" : "female", seed))!;
      expect(decodeAppearance(encodeAppearance(a))).toEqual(a);
    }
    expect(decodeAppearance(encodeAppearance(null))).toBeNull();
  });
  it("retter tal uden for skyderne og fjerner alt ukendt, også udstyr", () => {
    const a = sanitizeAppearance({ v: 1, sex: "male", shape: { height: 9, waist: "tyk", ukendt: 1 }, skin: "#00ff00", hair: "toString", lips: Infinity, gear: { chest: { style: "pladebrynje" } }, cloth: "#ff0000" });
    expect(a).toEqual({ ...defaultAppearance("male"), shape: { height: SHAPES.find((s) => s.id === "height")!.max } });
  });
  it("afviser det, der ikke er et udseende", () => {
    for (const raw of [null, undefined, "x", [], {}, { v: 1, sex: "drage" }, { v: 2, sex: "male" }]) expect(sanitizeAppearance(raw)).toBeNull();
    expect(decodeAppearance("{")).toBeNull();
  });
});
