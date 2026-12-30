import { describe, expect, it } from "vitest";
import { CHARACTER_MODELS } from "../constants";
import { ABILITIES, ACTION_BAR_SLOTS, CLASS_ABILITIES, SPEC_ABILITIES, SPEC_SHARED, knownAbilities, sanitizeBar } from "./abilities";
import { characterStats, NO_ATTRIBUTES } from "./attributes";
import { SPECS, SPEC_LEVEL, respecCost, sanitizeSpec, specsFor, type SpecId } from "./specs";
import { STATUSES } from "./statuses";

describe("specialiseringer", () => {
  it("hver klasse har to, og hver har en evne hvert andet niveau fra 10 til 30", () => {
    for (const model of CHARACTER_MODELS) {
      const specs = specsFor(model);
      expect(specs).toHaveLength(2);
      for (const spec of specs) {
        const abilities = SPEC_ABILITIES[spec.id];
        expect(abilities).toHaveLength(11);
        expect(abilities.map((id) => ABILITIES[id].level)).toEqual([10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30]);
        for (const id of abilities) expect(ABILITIES[id].spec).toBe(spec.id);
      }
    }
  });

  it("alle evner og statuser hænger sammen, og linjen har plads til alt", () => {
    for (const ability of Object.values(ABILITIES)) {
      for (const app of ability.apply ?? []) expect(STATUSES[app.status], ability.id).toBeDefined();
      const status = (ability.apply ?? []).map((a) => STATUSES[a.status]);
      if (status.some((s) => s.tick || s.absorb)) expect(ability.statusPower, ability.id).toBeDefined();
      expect(ability.power[0]).toBeLessThanOrEqual(ability.power[1]);
    }
    for (const model of CHARACTER_MODELS) {
      for (const spec of specsFor(model)) {
        const shared = SPEC_SHARED[spec.id]?.length ?? 0;
        expect(knownAbilities(model, 20, spec.id).length).toBe(CLASS_ABILITIES[model].length + 6 + shared);
        expect(knownAbilities(model, 30, spec.id).length).toBe(CLASS_ABILITIES[model].length + 11 + shared);
      }
      expect(knownAbilities(model, 9, null).length).toBe(CLASS_ABILITIES[model].filter((id) => ABILITIES[id].level <= 9).length);
    }
  });

  it("kun en gyldig specialisering for klassen og niveauet accepteres", () => {
    expect(sanitizeSpec("paladin", "knight", SPEC_LEVEL)).toBe("paladin");
    expect(sanitizeSpec("paladin", "knight", SPEC_LEVEL - 1)).toBeNull();
    expect(sanitizeSpec("paladin", "mage", 20)).toBeNull();
    expect(sanitizeSpec("fup", "knight", 20)).toBeNull();
    expect(sanitizeSpec(null, "knight", 20)).toBeNull();
  });

  it("det første valg er gratis, et skifte koster efter niveau", () => {
    expect(respecCost(12, null)).toBe(0);
    expect(respecCost(12, "paladin")).toBeGreaterThan(respecCost(10, "paladin"));
  });

  it("passiverne ændrer de afledte værdier", () => {
    const base = characterStats("knight", 12, NO_ATTRIBUTES, { str: 0, res: 0, agi: 0, int: 0, wis: 0, cha: 0, power: 0, armor: 0, health: 0 }, true);
    const warden = characterStats("knight", 12, NO_ATTRIBUTES, { str: 0, res: 0, agi: 0, int: 0, wis: 0, cha: 0, power: 0, armor: 0, health: 0 }, true, "warden");
    expect(warden.maxHp).toBeGreaterThan(base.maxHp);
    expect(warden.armor).toBe(base.armor + (SPECS.warden.passive.armor ?? 0));
    // En specialisering fra en anden klasse gør intet.
    const wrong = characterStats("knight", 12, NO_ATTRIBUTES, { str: 0, res: 0, agi: 0, int: 0, wis: 0, cha: 0, power: 0, armor: 0, health: 0 }, true, "holy" as SpecId);
    expect(wrong.maxHp).toBe(base.maxHp);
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
