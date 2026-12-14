import { describe, expect, it } from "vitest";
import { bringToFront, clampWindow, parseWindow, stackRank, windowKey } from "./windowPlacement";

const FALLBACK = { x: 12, y: 100, minimized: false };

describe("vinduernes placering", () => {
  it("læser en gemt placering og falder tilbage ved fejl", () => {
    expect(parseWindow('{"x":300,"y":50,"minimized":true}', FALLBACK)).toEqual({ x: 300, y: 50, minimized: true });
    expect(parseWindow("ikke json", FALLBACK)).toEqual(FALLBACK);
    expect(parseWindow('{"x":"a"}', FALLBACK)).toEqual(FALLBACK);
    expect(parseWindow(null, FALLBACK)).toEqual(FALLBACK);
  });

  it("holder titellinjen på skærmen", () => {
    expect(clampWindow({ x: 5000, y: 5000, minimized: false }, 720, 1280, 800)).toEqual({ x: 1120, y: 764, minimized: false });
    expect(clampWindow({ x: -5000, y: -40, minimized: false }, 720, 1280, 800)).toEqual({ x: -560, y: 0, minimized: false });
    expect(clampWindow({ x: 200, y: 150, minimized: true }, 720, 1280, 800)).toEqual({ x: 200, y: 150, minimized: true });
  });

  it("bevarer evnebogens gamle nøgle", () => {
    expect(windowKey("spellbook")).toBe("onlinerpg.spellbook.window");
  });

  it("lægger det sidst rørte vindue øverst", () => {
    bringToFront("a");
    bringToFront("b");
    expect(stackRank("b")).toBeGreaterThan(stackRank("a"));
    bringToFront("a");
    expect(stackRank("a")).toBeGreaterThan(stackRank("b"));
  });
});
