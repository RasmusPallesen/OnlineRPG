import { describe, expect, it } from "vitest";
import { MIN_HEIGHT, MIN_WIDTH, parseState } from "./windowState";

const screens = [{ x: 0, y: 0, width: 1920, height: 1040 }];
const saved = (x: number, width = 1200) => JSON.stringify({ bounds: { x, y: 50, width, height: 700 }, maximized: false, fullscreen: true });

describe("vinduets plads", () => {
  it("huskes", () => {
    expect(parseState(saved(100), screens)).toEqual({ bounds: { x: 100, y: 50, width: 1200, height: 700 }, maximized: false, fullscreen: true });
  });
  it("glemmes, når skærmen er taget fra", () => {
    expect(parseState(saved(2500), screens).bounds).toBeUndefined();
  });
  it("begynder maksimeret uden en brugbar fil", () => {
    for (const text of [null, "", "{", "null", "3"]) expect(parseState(text, screens)).toEqual({ maximized: true, fullscreen: false });
  });
  it("bliver aldrig mindre end det mindste vindue", () => {
    const text = JSON.stringify({ bounds: { x: 0, y: 0, width: 200, height: 150 } });
    expect(parseState(text, screens).bounds).toMatchObject({ width: MIN_WIDTH, height: MIN_HEIGHT });
  });
});
