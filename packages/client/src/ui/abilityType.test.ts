import { ABILITIES } from "@onlinerpg/shared";
import { describe, expect, it } from "vitest";
import { TYPE_NAMES, abilityType } from "./abilityType";

describe("evnernes typer (6.178)", () => {
  it.each([
    ["stab", "melee"], ["cross_cut", "melee"], ["throw_knife", "ranged"], ["aimed_shot", "ranged"], ["firebolt", "magic"], ["smite", "magic"],
    ["rend", "dot"], ["poison_dagger", "dot"], ["blind", "control"], ["hypnosis", "control"], ["death_mark", "control"],
    ["holy_light", "heal"], ["antidote", "heal"], ["evade", "guard"], ["vanish", "guard"], ["cleanse", "guard"],
    ["blade_dance", "boost"], ["focus", "boost"], ["track", "utility"],
  ] as const)("%s er %s", (id, type) => expect(abilityType(ABILITIES[id])).toBe(type));

  it("alle typer er i brug", () => {
    expect(new Set(Object.values(ABILITIES).map(abilityType))).toEqual(new Set(Object.keys(TYPE_NAMES)));
  });
});
