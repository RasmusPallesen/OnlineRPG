import { describe, expect, it } from "vitest";
import { ABILITIES, knownAbilities } from "@onlinerpg/shared";
import { DEFAULT_SPELL_FILTER, filterSpells } from "./spellbookFilter";

const priest = knownAbilities("priest", 30, "holy");

describe("evnebogens filter", () => {
  it("sorterer efter niveau som standard", () => {
    const levels = filterSpells(priest, DEFAULT_SPELL_FILTER).map((id) => ABILITIES[id].level);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
  });

  it("sorterer efter navn med danske bogstaver", () => {
    const names = filterSpells(priest, { ...DEFAULT_SPELL_FILTER, sort: "name" }).map((id) => ABILITIES[id].name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "da")));
  });

  it("filtrerer på type", () => {
    const heals = filterSpells(priest, { ...DEFAULT_SPELL_FILTER, kind: "heal" });
    expect(heals.length).toBeGreaterThan(0);
    expect(heals.every((id) => ABILITIES[id].kind === "heal")).toBe(true);
  });

  it("søger i navnet uden hensyn til store bogstaver", () => {
    const hits = filterSpells(priest, { ...DEFAULT_SPELL_FILTER, text: "HELLIG" });
    expect(hits).toContain("smite");
    expect(hits.every((id) => /hellig/i.test(ABILITIES[id].name + ABILITIES[id].description))).toBe(true);
  });

  it("finder intet, der ikke er i listen", () => {
    expect(filterSpells(["smite"], { ...DEFAULT_SPELL_FILTER, kind: "heal" })).toEqual([]);
  });
});
