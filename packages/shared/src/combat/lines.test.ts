import { describe, expect, it } from "vitest";
import { ABILITIES, CROSS_ABILITIES, LINE_ABILITIES, abilityAnimation, knownAbilities, liveAbility, sanitizeBar } from "./abilities";
import { CROSS_RIDDLES, LINE_IDS, LINE_PRESETS, fitRanks, freePoints, linePoints, lineSpent, linesFor, noRanks, openingLeft, openingMet, rankCost, ranksProblem, retrainCost, sanitizeLines, trainingFloor, type OpeningContext } from "./lines";
import { sanitizeSkills } from "../skills";
import { characterStats, NO_ATTRIBUTES } from "./attributes";
import { NO_STATS } from "../items";

const ranks = (r: Partial<ReturnType<typeof noRanks>>) => ({ ...noRanks(), ...r });

describe("linjer", () => {
  it("point og priser: 696 på niveau 30, og en fuld linje koster 464", () => {
    expect([linePoints(4), linePoints(5), linePoints(30)]).toEqual([0, 21, 696]);
    expect([rankCost(0), rankCost(1), rankCost(2), rankCost(30)]).toEqual([0, 0, 2, 464]);
    for (const r of [ranks({ blades: 30, venom: 21 }), ranks({ blades: 24, venom: 24, marks: 13 }), ranks({ blades: 21, venom: 21, gloom: 21 })]) expect(ranksProblem(r, 30)).toBeNull();
    expect(ranksProblem(ranks({ blades: 30, venom: 22 }), 30)).toMatch(/point/);
    expect(ranksProblem(ranks({ blades: 11 }), 10)).toMatch(/niveau/);
  });

  it("de færdige forslag kan altid betales og bruger næsten alle point", () => {
    for (const p of LINE_PRESETS) for (let level = 5; level <= 30; level++) {
      const fit = fitRanks(p.goal, level);
      expect(ranksProblem(fit, level)).toBeNull();
      expect(freePoints(fit, level)).toBeLessThanOrEqual(Math.max(level, 232));
    }
    expect(fitRanks(LINE_PRESETS[0]!.goal, 30)).toEqual(LINE_PRESETS[0]!.goal);
  });

  it("stilarterne ligger i den rigtige linje og kræver deres trin", () => {
    for (const id of LINE_IDS) expect(LINE_ABILITIES[id].length).toBeGreaterThanOrEqual(8);
    expect(CROSS_ABILITIES.length).toBe(6);
    for (const id of CROSS_ABILITIES) expect(CROSS_RIDDLES[id]).toBeTruthy();
    const known = knownAbilities("rogue", 30, null, { ranks: ranks({ blades: 15, venom: 15 }), found: ["twin_bite", "poison_cloud"] });
    expect(known).toContain("flank_cut");
    expect(known).not.toContain("blade_dance");
    expect(known).toContain("twin_bite");
    expect(known).not.toContain("poison_cloud");
  });

  it("en gammel specialisering svarer til sin linje, og dårlige gemte linjer falder tilbage til den", () => {
    expect(knownAbilities("rogue", 30, "assassin")).toContain("execution");
    expect(linesFor("rogue", 10, "marksman", { ranks: ranks({ blades: 30 }), found: ["twin_bite"] })).toEqual({ ranks: ranks({ marks: 10 }), found: ["twin_bite"] });
    expect(linesFor("knight", 30, "paladin", undefined)).toBeNull();
    const weapon = (spec: "assassin" | null) => characterStats("rogue", 30, NO_ATTRIBUTES, NO_STATS, true, spec).weaponPower;
    expect(weapon("assassin") / weapon(null)).toBeCloseTo(1.1);
  });

  it("gemte linjer renses", () => {
    expect(sanitizeSkills({ lines: { ranks: { blades: 5 }, found: ["twin_bite", "twin_bite", "stab", 7] } }).lines).toEqual({ ranks: ranks({ blades: 5 }), found: ["twin_bite"] });
    for (const bad of [null, {}, { ranks: { blades: 31 } }, { ranks: { blades: 1.5 } }, { ranks: { blades: "9" } }]) expect(sanitizeLines(bad, () => true)).toBeUndefined();
  });

  it("at gå op er gratis, og at gå ned koster efter niveau 15", () => {
    expect(retrainCost(ranks({ blades: 5 }), ranks({ blades: 9 }), 30)).toBe(0);
    expect(retrainCost(ranks({ blades: 5 }), ranks({ venom: 5 }), 15)).toBe(0);
    expect(retrainCost(ranks({ blades: 5 }), ranks({ venom: 5 }), 16)).toBeGreaterThan(0);
    expect(lineSpent(ranks({ blades: 5, venom: 5 }))).toBe(28);
    expect([trainingFloor(15, 30), trainingFloor(30, 30)]).toEqual([0.75, 1]);
  });

  it("kæder ligger på den almindelige evnes knap og har ikke deres egen", () => {
    const lines = { ranks: ranks({ blades: 30 }), found: [] };
    expect(sanitizeBar(["stab", "cross_cut"], "rogue", 30, null, lines)!.slice(0, 2)).toEqual(["stab", null]);
    const known = knownAbilities("rogue", 30, null, lines);
    expect(liveAbility("stab", known, (a) => a.id === "hamstring_cut")).toBe("hamstring_cut");
    expect(liveAbility("stab", known, () => false)).toBe("stab");
    for (const id of known) expect(abilityAnimation(ABILITIES[id], true)).not.toMatch(/Dualwield_Melee_Attack_(Chop|Slice)/);
  });

  it("en åbning kræver det hele på én gang", () => {
    const c: OpeningContext = { last: null, lastThrown: false, lastAgo: Infinity, reactionAgo: Infinity, venoms: 0, angle: 0, aside: false };
    const scream = ABILITIES.choked_scream.opening;
    expect(openingMet(scream, { ...c, venoms: 1 })).toBe(false);
    expect(openingMet(scream, { ...c, angle: Math.PI })).toBe(false);
    expect(openingMet(scream, { ...c, venoms: 1, angle: Math.PI })).toBe(true);
    expect(openingMet(ABILITIES.cross_cut.opening, { ...c, last: "stab", lastAgo: 5.3 })).toBe(false);
    expect(openingMet(ABILITIES.cross_cut.opening, { ...c, last: "stab", lastAgo: 5.3 }, 0.5)).toBe(true);
    expect(openingLeft(ABILITIES.cross_cut.opening, { ...c, last: "stab", lastAgo: 2 })).toBe(3);
    expect(openingLeft(scream, c)).toBe(Infinity);
  });
});
