import { describe, expect, it } from "vitest";
import { sanitizeBar, ACTION_BAR_SLOTS } from "./abilities";
import { SPEC_LEVEL, sanitizeSpec } from "./specs";

describe("de gamle specialiseringer", () => {
  it("kun en gyldig specialisering for klassen og niveauet læses", () => {
    expect(sanitizeSpec("paladin", "knight", SPEC_LEVEL)).toBe("paladin");
    expect(sanitizeSpec("paladin", "knight", SPEC_LEVEL - 1)).toBeNull();
    expect(sanitizeSpec("paladin", "mage", 20)).toBeNull();
    expect(sanitizeSpec("fup", "knight", 20)).toBeNull();
    expect(sanitizeSpec(null, "knight", 20)).toBeNull();
  });

  it("en gemt handlingslinje renses til kendte, unikke evner", () => {
    expect(sanitizeBar("fup", "rogue", 20, null)).toBeNull();
    const bar = sanitizeBar(["stab", "stab", "kidney_shot", "meteor", "fup", null], "rogue", 5, null)!;
    expect(bar).toHaveLength(ACTION_BAR_SLOTS);
    expect(bar.slice(0, 6)).toEqual(["stab", null, null, null, null, null]);
    expect(sanitizeBar(["ambush"], "rogue", 10, "assassin")![0]).toBe("ambush");
    expect(sanitizeBar(["ambush"], "rogue", 10, null)![0]).toBeNull();
  });
});
