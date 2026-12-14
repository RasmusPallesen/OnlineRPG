import { describe, expect, it } from "vitest";
import { DEFAULT_SPELLBOOK_WINDOW, clampWindow, parseSpellbookWindow } from "./spellbookWindow";

describe("evnebogens vindue", () => {
  it("læser en gemt placering og falder tilbage ved fejl", () => {
    expect(parseSpellbookWindow('{"x":300,"y":50,"minimized":true}')).toEqual({ x: 300, y: 50, minimized: true });
    expect(parseSpellbookWindow("ikke json")).toEqual(DEFAULT_SPELLBOOK_WINDOW);
    expect(parseSpellbookWindow('{"x":"a"}')).toEqual(DEFAULT_SPELLBOOK_WINDOW);
    expect(parseSpellbookWindow(null)).toEqual(DEFAULT_SPELLBOOK_WINDOW);
  });

  it("holder titellinjen på skærmen", () => {
    expect(clampWindow({ x: 5000, y: 5000, minimized: false }, 720, 1280, 800)).toEqual({ x: 1120, y: 764, minimized: false });
    expect(clampWindow({ x: -5000, y: -40, minimized: false }, 720, 1280, 800)).toEqual({ x: -560, y: 0, minimized: false });
    expect(clampWindow({ x: 200, y: 150, minimized: true }, 720, 1280, 800)).toEqual({ x: 200, y: 150, minimized: true });
  });
});
