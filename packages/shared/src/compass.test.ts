import { describe, expect, it } from "vitest";
import { angleDelta, bearingTo, compassOffset, compassPoint, wrapDegrees } from "./compass";

describe("kompas", () => {
  it("peilinger: nord er +z og øst er +x", () => {
    expect(bearingTo(0, 0, 0, 10)).toBeCloseTo(0);
    expect(bearingTo(0, 0, 10, 0)).toBeCloseTo(90);
    expect(bearingTo(0, 0, 0, -10)).toBeCloseTo(180);
    expect(bearingTo(0, 0, -10, 0)).toBeCloseTo(270);
  });

  it("hjørner og vinkler", () => {
    expect(compassPoint(0)).toBe("N");
    expect(compassPoint(44)).toBe("NØ");
    expect(compassPoint(271)).toBe("V");
    expect(compassPoint(359)).toBe("N");
    expect(wrapDegrees(-90)).toBe(270);
    expect(angleDelta(350, 10)).toBe(20);
    expect(angleDelta(10, 350)).toBe(-20);
  });

  it("et punkt øst for synsretningen står til venstre (verden er højrehåndet)", () => {
    // Man vender mod nord (+z); øst (+x) ligger på venstre hånd.
    expect(compassOffset(0, 90, 2)).toBe(-180);
    expect(compassOffset(0, 270, 2)).toBe(180);
    expect(compassOffset(90, 90, 2)).toBeCloseTo(0);
  });
});
