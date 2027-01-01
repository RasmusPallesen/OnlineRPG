import { describe, expect, it } from "vitest";
import { CHARACTER_MODELS } from "../constants";
import { NO_STATS, autoWeapon } from "../items";
import { sanitizeSkills } from "../skills";
import { ABILITIES, CROSS_ABILITIES, LINE_ABILITIES, abilityAnimation, classOfAbility, crossesOf, knownAbilities, liveAbility, sanitizeBar, type AbilityDef, type AbilityId } from "./abilities";
import { NO_ATTRIBUTES, characterStats } from "./attributes";
import {
  CROSS_DEEDS, CROSS_RIDDLES, LINES, LINE_IDS, LINE_PRESETS, fitRanks, freePoints, linePassive, linePoints, lineSpent, lineTitle, linesFor, linesOf, needsEnemy, noEnemy, noRanks, openingLeft, openingMet, presetsOf,
  rankCost, ranksProblem, retrainCost, sanitizeLines, trainingFloor, type LineId, type OpeningContext, type StyleOpening,
} from "./lines";
import { STATUSES } from "./statuses";

const ranks = (r: Partial<ReturnType<typeof noRanks>>) => ({ ...noRanks(), ...r });

describe("linjer", () => {
  it("point og priser: 696 på niveau 30, og en fuld linje koster 464", () => {
    expect([linePoints(4), linePoints(5), linePoints(30)]).toEqual([0, 21, 696]);
    expect([rankCost(0), rankCost(1), rankCost(2), rankCost(30)]).toEqual([0, 0, 2, 464]);
    for (const r of [ranks({ blades: 30, venom: 21 }), ranks({ blades: 24, venom: 24, marks: 13 }), ranks({ blades: 21, venom: 21, gloom: 21 })]) expect(ranksProblem("rogue", r, 30)).toBeNull();
    expect(ranksProblem("rogue", ranks({ blades: 30, venom: 22 }), 30)).toMatch(/point/);
    expect(ranksProblem("rogue", ranks({ blades: 11 }), 10)).toMatch(/niveau/);
  });

  it("de færdige forslag kan altid betales og bruger næsten alle point", () => {
    for (const p of LINE_PRESETS) for (let level = 5; level <= 30; level++) {
      const fit = fitRanks(p.goal, level);
      expect(ranksProblem(p.model, fit, level)).toBeNull();
      expect(freePoints(fit, level)).toBeLessThanOrEqual(Math.max(level, 232));
    }
    expect(fitRanks(LINE_PRESETS[0]!.goal, 30)).toEqual(LINE_PRESETS[0]!.goal);
  });

  it("stilarterne ligger i den rigtige linje og kræver deres trin", () => {
    for (const id of LINE_IDS) expect(LINE_ABILITIES[id].length).toBeGreaterThanOrEqual(8);
    for (const model of CHARACTER_MODELS) {
      const lines = linesOf(model);
      expect(lines).toHaveLength(4);
      expect(presetsOf(model)).toHaveLength(3);
      // Én krydsstil for hvert par af linjer.
      expect(crossesOf(model).map((id) => [...ABILITIES[id].cross!].sort().join("+")).sort()).toEqual(lines.flatMap((a, i) => lines.slice(i + 1).map((b) => [a, b].sort().join("+"))).sort());
      for (const id of crossesOf(model)) expect(lineTitle(ranks(Object.fromEntries(ABILITIES[id].cross!.map((l) => [l, 15]))))).not.toBe(LINES[ABILITIES[id].cross![0]].title);
    }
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
    expect(linesFor("knight", 30, "paladin", undefined)).toEqual({ ranks: ranks({ light: 30 }), found: [] });
    // Hver gammel vej beholder alle sine evner.
    for (const a of Object.values(ABILITIES)) if (a.spec) expect(knownAbilities(LINES[a.line!].model, a.level, a.spec), a.id).toContain(a.id);
    // En linje eller en vej fra en anden klasse gør intet.
    expect(ranksProblem("knight", ranks({ blades: 5 }), 30)).toMatch(/klasse/);
    expect(linesFor("knight", 30, "holy", undefined).ranks).toEqual(ranks({}));
    const weapon = (spec: "assassin" | null) => characterStats("rogue", 30, NO_ATTRIBUTES, NO_STATS, { armed: true }, spec).weaponPower;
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
    const c: OpeningContext = { ...noEnemy, reactionAgo: Infinity, used: null, usedKind: null, usedAgo: Infinity, health: 1, allyHealth: 1 };
    const scream = ABILITIES.choked_scream.opening;
    expect(openingMet(scream, { ...c, venoms: 1 })).toBe(false);
    expect(openingMet(scream, { ...c, angle: Math.PI })).toBe(false);
    expect(openingMet(scream, { ...c, venoms: 1, angle: Math.PI })).toBe(true);
    expect(openingMet(ABILITIES.cross_cut.opening, { ...c, last: "stab", lastAgo: 5.3 })).toBe(false);
    expect(openingMet(ABILITIES.cross_cut.opening, { ...c, last: "stab", lastAgo: 5.3 }, 0.5)).toBe(true);
    expect(openingLeft(ABILITIES.cross_cut.opening, { ...c, last: "stab", lastAgo: 2 })).toBe(3);
    expect(openingLeft(scream, c)).toBe(Infinity);
  });

  it("evnernes data hænger sammen", () => {
    for (const a of Object.values(ABILITIES)) {
      const statuses = (a.apply ?? []).map((x) => STATUSES[x.status]);
      if (statuses.some((s) => s.tick || s.absorb || s.thorns)) expect(a.statusPower, a.id).toBeDefined();
      expect(a.power[0]).toBeLessThanOrEqual(a.power[1]);
      // En kæde følger efter noget i samme klasse, og dens knap er klassens egen eller linjens.
      for (const o of a.opening ?? []) {
        const before = o.kind === "chain" ? o.after : o.kind === "after" ? o.ability : null;
        if (before) expect(classOfAbility(before), a.id).toBe(classOfAbility(a.id));
      }
      if (a.on) expect(ABILITIES[a.on].on, a.id).toBeUndefined();
      if (needsEnemy(a.opening)) expect(a.range > 0 || a.target === "area", a.id).toBe(true);
    }
  });

  it("gåderne kan løses med det, man har på trin 15", () => {
    expect(Object.keys(CROSS_DEEDS).sort()).toEqual(CROSS_ABILITIES.filter((id) => classOfAbility(id) !== "rogue").sort());
    for (const [id, deed] of Object.entries(CROSS_DEEDS) as Array<[AbilityId, { line: LineId; when: readonly StyleOpening[] }]>) {
      const cross = ABILITIES[id].cross!;
      expect(cross, id).toContain(deed.line);
      const known = knownAbilities(classOfAbility(id), 30, null, { ranks: ranks(Object.fromEntries(cross.map((l) => [l, 15]))), found: [] }).map((k) => ABILITIES[k]);
      for (const o of deed.when) {
        const source = (a: AbilityDef) =>
          o.kind === "chain" ? a.id === o.after : o.kind === "after" ? a.id === o.ability : o.kind === "mended" ? a.kind === "heal" : o.kind === "mark" ? !!a.apply?.some((x) => STATUSES[x.status].mark === o.mark) : true;
        expect(known.some(source), `${id}: ${o.kind}`).toBe(true);
      }
      expect(known.some((a) => a.line === deed.line && (!a.opening || a.opening.every((o) => o.kind === "reaction"))), id).toBe(true);
    }
  });

  it("bonusserne følger trinnene og det, man har i hænderne", () => {
    const sword = { armed: true, shield: true };
    const big = { armed: true, twoHanded: true };
    expect(linePassive(ranks({ shield: 30 }), sword)).toMatchObject({ block: 0.12, armor: 10, health: 1.15 });
    expect(linePassive(ranks({ shield: 30 }), big).block).toBe(0);
    expect(linePassive(ranks({ greatsword: 30 }), big).weapon).toBeCloseTo(1.15);
    expect(linePassive(ranks({ greatsword: 30 }), sword).weapon).toBe(1);
    expect(linePassive(ranks({ fire: 15, tide: 30 }), big).spell).toBeCloseTo(1.15 * 0.95);
    // Stavens mester slår med visdom; uden træning slår han som før.
    const hit = (staff: number) => characterStats("priest", 30, NO_ATTRIBUTES, NO_STATS, big, null, { ranks: ranks({ staff }), found: [] });
    expect(hit(30).weaponPower).toBeGreaterThan(hit(0).weaponPower * 1.3);
    expect(autoWeapon("wood_staff")).toBeNull();
    expect(autoWeapon("wood_staff", true)?.kind).toBe("melee");
  });
});
