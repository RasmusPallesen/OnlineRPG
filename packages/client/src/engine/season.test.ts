import { describe, expect, it } from "vitest";
import { airLook, canopyColor, curveAt, groundLook, groundUniforms, leafLook, leafUniforms, setSeason } from "./season";

const on = (day: number, month: number) => (month - 1) * 30 + day - 1;
const values = (o: object): number[] => Object.values(o).flat();

describe("årstidens farver", () => {
  it("en kurve rammer sine punkter og går i ring over nytår", () => {
    const c = [[30, 0], [330, 1]] as const;
    expect(curveAt(c, 30)).toBeCloseTo(0);
    expect(curveAt(c, 330)).toBeCloseTo(1);
    expect(curveAt(c, 0)).toBeCloseTo(0.5);
    expect(curveAt(c, 359.99)).toBeCloseTo(curveAt(c, 0), 2);
  });

  it("juli er de farver, zonerne er malet med", () => {
    for (const s of ["oak", "beech", "willow", "birch", "spruce", "pine"] as const) {
      const l = leafLook(s, on(5, 7));
      expect(l.turn).toBe(0);
      for (const v of l.tint) expect(v).toBeCloseTo(1, 1);
    }
    const g = groundLook(on(5, 7));
    expect(g.dry).toBeLessThan(0.05);
    expect(g.height).toBeGreaterThan(0.98);
    for (const v of g.forest) expect(v).toBeCloseTo(1, 1);
  });

  it("løvet er vissent om vinteren, grønt om sommeren og skifter i oktober; nåletræerne er altid grønne", () => {
    for (const s of ["oak", "beech", "willow", "birch"] as const) {
      expect(leafLook(s, on(15, 1)).turn).toBe(1);
      expect(leafLook(s, on(15, 6)).turn).toBe(0);
      expect(leafLook(s, on(15, 10)).turn).toBeGreaterThan(0.05);
      expect(leafLook(s, on(25, 11)).turn).toBe(1);
    }
    expect(leafLook("birch", on(5, 10)).turn).toBeGreaterThan(leafLook("oak", on(5, 10)).turn);
    for (let d = 0; d < 360; d += 5) expect(leafLook("spruce", d).turn).toBe(0);
  });

  it("alt skifter jævnt fra dag til dag hele året rundt", () => {
    const all = (d: number) => [...(["oak", "beech", "willow", "birch", "spruce"] as const).flatMap((s) => values(leafLook(s, d))), ...values(groundLook(d)), ...values(airLook(d)), ...canopyColor(d)];
    let last = all(359);
    for (let d = 0; d < 360; d++) {
      const now = all(d);
      now.forEach((v, i) => {
        expect(Number.isFinite(v)).toBe(true);
        expect(Math.abs(v - last[i]!), `dag ${d}, tal ${i}`).toBeLessThan(0.15);
      });
      last = now;
    }
  });

  it("anemonerne kommer før engens blomster, og ildfluerne kun i den varme tid", () => {
    expect(groundLook(on(12, 4)).anemone).toBeGreaterThan(0.9);
    expect(groundLook(on(12, 4)).bloom).toBeLessThan(0.4);
    expect(groundLook(on(15, 7)).anemone).toBe(0);
    expect(airLook(on(15, 1)).insects).toBe(0);
    expect(airLook(on(1, 7)).insects).toBe(1);
  });

  it("sætter de tal, materialerne læser", () => {
    const oak = leafUniforms("oak");
    setSeason(on(15, 1));
    expect(oak.uLeafDry.value.w).toBe(1);
    expect(groundUniforms.uSeasonGrass.value.w).toBeGreaterThan(0.6);
    setSeason(360 + on(15, 6));
    expect(oak.uLeafDry.value.w).toBe(0);
    expect(groundUniforms.uSeasonGrass.value.w).toBeCloseTo(0);
  });
});
