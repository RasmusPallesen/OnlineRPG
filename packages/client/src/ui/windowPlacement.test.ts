import { describe, expect, it } from "vitest";
import { bringToFront, clampSize, clampWindow, fitWindow, parseWindow, stackRank, windowKey } from "./windowPlacement";

const FALLBACK = { x: 12, y: 100, minimized: false };

describe("vinduernes placering", () => {
  it("læser en gemt placering og falder tilbage ved fejl", () => {
    expect(parseWindow('{"x":300,"y":50,"minimized":true}', FALLBACK)).toEqual({ x: 300, y: 50, minimized: true });
    expect(parseWindow("ikke json", FALLBACK)).toEqual(FALLBACK);
    expect(parseWindow('{"x":"a"}', FALLBACK)).toEqual(FALLBACK);
    expect(parseWindow(null, FALLBACK)).toEqual(FALLBACK);
  });

  it("husker en størrelse, man selv har trukket, og holder den brugbar", () => {
    expect(parseWindow('{"x":1,"y":2,"w":500,"h":400}', FALLBACK)).toEqual({ x: 1, y: 2, minimized: false, w: 500, h: 400 });
    expect(parseWindow('{"x":1,"y":2,"w":500}', FALLBACK)).toEqual({ x: 1, y: 2, minimized: false });
    expect(clampSize(100, 9000, [470, 300], 1200, 700)).toEqual({ w: 470, h: 700 });
  });

  it("skubber et vindue med meget indhold op, så det hele kan ses", () => {
    expect(fitWindow(400, 300, 560, 700, 1280, 800)).toEqual({ x: 400, y: 88 });
    expect(fitWindow(400, 50, 560, 400, 1280, 800)).toEqual({ x: 400, y: 50 });
    expect(fitWindow(1000, 300, 760, 900, 1280, 800)).toEqual({ x: 508, y: 12 });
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
