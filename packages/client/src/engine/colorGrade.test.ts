import { describe, expect, it } from "vitest";
import { GRADES, colorGrade, createGrade, sampleGrade } from "./colorGrade";

const CLEAR = { gray: 0, rain: 0 };
const STORM = { gray: 0.88, rain: 1 };

describe("farvekorrektion", () => {
  it("rammer zonens toner midt på dagen, om natten og ved solopgang", () => {
    const g = createGrade();
    expect(sampleGrade("frost", 0.5, CLEAR, g).exposure).toBeCloseTo(0.8);
    expect(g.shadow.toArray()).toEqual([0.84, 0.93, 1.14]);
    expect(sampleGrade("frost", 0, CLEAR, g).saturation).toBeCloseTo(0.62);
    // Ved solopgang er det gyldne lys på vej ind: lyset er varmere end ved middag.
    sampleGrade("outdoor", 0.27, CLEAR, g);
    expect(g.highlight.r).toBeGreaterThan(GRADES.outdoor.noon.highlight[0]);
  });

  it("knuser ikke mørke steder om natten eller indendørs", () => {
    const g = createGrade();
    for (const look of ["outdoor", "ash", "crypt", "castle"] as const) {
      sampleGrade(look, 0, CLEAR, g);
      const dark = (0.02 * g.exposure - 0.18) * g.contrast + 0.18;
      expect(dark, look).toBeGreaterThan(0.019);
    }
  });

  it("lader uvejr dæmpe farverne i Lindevang, men ikke på plateauet eller indendørs", () => {
    const a = createGrade();
    const b = createGrade();
    expect(sampleGrade("outdoor", 0.5, STORM, a).saturation).toBeLessThan(sampleGrade("outdoor", 0.5, CLEAR, b).saturation);
    for (const look of ["frost", "crypt", "castle"] as const) expect(sampleGrade(look, 0.5, STORM, a)).toEqual(sampleGrade(look, 0.5, CLEAR, b));
  });

  it("springer til den første tone og glider derefter over i den næste", () => {
    colorGrade.started = false;
    colorGrade.update("frost", 0.5, CLEAR, 0.016);
    expect(colorGrade.now.exposure).toBeCloseTo(0.8);
    colorGrade.update("crypt", 0.5, CLEAR, 0.016);
    expect(colorGrade.now.exposure).toBeLessThan(0.85);
    for (let i = 0; i < 300; i++) colorGrade.update("crypt", 0.5, CLEAR, 0.016);
    expect(colorGrade.now.exposure).toBeCloseTo(1, 2);
  });
});
