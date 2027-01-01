import { describe, expect, it } from "vitest";
import { ABILITIES, CHARACTER_MODELS, LINE_ABILITIES, knownAbilities, linesOf } from "@onlinerpg/shared";
import { abilityType } from "./abilityType";
import { DEFAULT_SPELL_FILTER, chainsOf, matches, opensFor, parentOf, sectionsOf } from "./spellbookFilter";

const priest = knownAbilities("priest", 30);

describe("evnebogen", () => {
  it("filtrerer på type", () => {
    const heals = priest.filter((id) => matches(id, { ...DEFAULT_SPELL_FILTER, type: "heal" }));
    expect(heals.length).toBeGreaterThan(0);
    expect(heals.every((id) => abilityType(ABILITIES[id]) === "heal")).toBe(true);
    expect(matches("smite", { ...DEFAULT_SPELL_FILTER, type: "heal" })).toBe(false);
  });

  it("søger i navnet uden hensyn til store bogstaver", () => {
    const hits = priest.filter((id) => matches(id, { ...DEFAULT_SPELL_FILTER, text: "HELLIG" }));
    expect(hits).toContain("smite");
    expect(hits.every((id) => /hellig/i.test(ABILITIES[id].name + ABILITIES[id].description))).toBe(true);
  });

  it("viser enhver evne i linjen én gang, og opfølgninger lige efter deres forgænger", () => {
    for (const model of CHARACTER_MODELS) {
      for (const line of linesOf(model)) {
        const chains = chainsOf(LINE_ABILITIES[line]);
        expect(chains.flat().sort()).toEqual([...LINE_ABILITIES[line]].sort());
        for (const chain of chains) chain.slice(1).forEach((id, i) => expect(parentOf(ABILITIES[id])).toBe(chain[i]));
      }
    }
    expect(chainsOf(LINE_ABILITIES.sword)).toContainEqual(["quick_cut", "low_cut", "heart_thrust"]);
  });

  it("kender det, en evne åbner for", () => {
    expect(opensFor("slash", "knight")).toContain("quick_cut");
    expect(opensFor("ice_shard", "mage")).toEqual(expect.arrayContaining(["shatter", "crystal", "thaw"]));
  });

  it("har et afsnit til klassen, hver linje og krydsstilene", () => {
    const sections = sectionsOf("priest", priest);
    expect(sections.map((s) => s.key)).toEqual(["class", "life", "verdict", "ward", "staff", "cross"]);
    expect(sections[0]!.ids.length).toBeGreaterThan(5);
    expect(sections[5]!.ids).toHaveLength(6);
  });
});
