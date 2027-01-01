import { describe, expect, it } from "vitest";
import { CHARACTER_MODELS } from "../constants";
import { CLASS_ABILITIES, ABILITIES } from "./abilities";
import {
  CLASSES,
  NO_ATTRIBUTES,
  MAGE_COST_FACTOR,
  abilityCost,
  attributePoints,
  characterStats,
  charmDiscount,
  classAttributes,
  sanitizeAttributes,
  spendPoints,
} from "./attributes";
import { NO_STATS } from "../items/items";
import { buyPrice, sellPrice } from "../npc/npcs";

describe("attributter", () => {
  it("klasserne vokser i deres hovedattributter", () => {
    expect(classAttributes("knight", 1)).toEqual(CLASSES.knight.base);
    expect(classAttributes("knight", 5).str).toBe(14);
    // Halve point samles op over to niveauer.
    expect(classAttributes("mage", 2).int).toBe(14);
    expect(classAttributes("mage", 3).int).toBe(16);
  });

  it("liv, energi og mana", () => {
    const knight = characterStats("knight", 1, NO_ATTRIBUTES, NO_STATS, { armed: true });
    expect(knight).toMatchObject({ maxHp: 100, resource: "energy", maxResource: 100, weaponPower: 1 });
    const mage = characterStats("mage", 1, NO_ATTRIBUTES, NO_STATS, { armed: true });
    expect(mage).toMatchObject({ resource: "mana", maxResource: 157 });
    // Præsten får mana fra visdom, ikke intelligens.
    const priest = characterStats("priest", 1, { ...NO_ATTRIBUTES, int: 5 }, NO_STATS, { armed: true });
    const wiser = characterStats("priest", 1, { ...NO_ATTRIBUTES, wis: 5 }, NO_STATS, { armed: true });
    expect(priest.maxResource).toBe(157);
    expect(wiser.maxResource).toBe(202);
    expect(wiser.spellPower).toBeGreaterThan(priest.spellPower);
  });

  it("agilitet giver undvigelse og (med våben) parering, med et loft", () => {
    const armed = characterStats("rogue", 1, NO_ATTRIBUTES, NO_STATS, { armed: true });
    expect(armed.dodge).toBeCloseTo(0.12);
    expect(armed.parry).toBeCloseTo(0.084);
    expect(characterStats("rogue", 1, NO_ATTRIBUTES, NO_STATS, { armed: false }).parry).toBe(0);
    const nimble = characterStats("rogue", 20, { ...NO_ATTRIBUTES, agi: 57 }, NO_STATS, { armed: true });
    expect(nimble.dodge).toBe(0.25);
    expect(nimble.parry).toBe(0.2);
  });

  it("charme giver bedre priser", () => {
    expect(charmDiscount(0)).toBe(0);
    expect(charmDiscount(100)).toBe(0.3);
    expect(buyPrice(10)).toBe(4000);
    expect(buyPrice(10, 20)).toBe(2800);
    expect(sellPrice(10)).toBe(500);
    expect(sellPrice(10, 20)).toBe(650);
  });

  it("frie point: 3 pr. niveau, kun gyldige attributter", () => {
    expect(attributePoints(1)).toBe(0);
    expect(attributePoints(4)).toBe(9);
    expect(spendPoints(NO_ATTRIBUTES, { str: 2 }, 1)).toBe("points");
    expect(spendPoints(NO_ATTRIBUTES, { str: 2, cha: 1 }, 2)).toMatchObject({ str: 2, cha: 1 });
    expect(spendPoints(NO_ATTRIBUTES, { str: 1.5 }, 2)).toBe("invalid");
    expect(spendPoints(NO_ATTRIBUTES, { luck: 1 }, 2)).toBe("invalid");
    expect(spendPoints(NO_ATTRIBUTES, {}, 2)).toBe("invalid");
  });

  it("renser gemte point og nulstiller, hvis der er brugt for mange", () => {
    expect(sanitizeAttributes(null, 3)).toEqual(NO_ATTRIBUTES);
    expect(sanitizeAttributes({ str: 2, res: -1, agi: "x" }, 3)).toEqual({ ...NO_ATTRIBUTES, str: 2 });
    expect(sanitizeAttributes({ str: 9 }, 2)).toEqual(NO_ATTRIBUTES);
  });

  it("alle klasser har evner med en pris (raseri-grundangrebet er gratis)", () => {
    for (const model of CHARACTER_MODELS) {
      for (const id of CLASS_ABILITIES[model]) expect(ABILITIES[id].cost).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("evnepriser", () => {
  it("manapriser stiger med niveauet, energi og raseri ikke", () => {
    // Magikeren betaler et tillæg (MAGE_COST_FACTOR); præsten ikke.
    expect(abilityCost(ABILITIES.firebolt, "mage", 1)).toBe(Math.round(ABILITIES.firebolt.cost * MAGE_COST_FACTOR));
    expect(abilityCost(ABILITIES.holy_light, "priest", 1)).toBe(ABILITIES.holy_light.cost);
    expect(abilityCost(ABILITIES.firebolt, "mage", 10)).toBeGreaterThan(abilityCost(ABILITIES.firebolt, "mage", 1));
    expect(abilityCost(ABILITIES.holy_light, "priest", 10)).toBeGreaterThan(abilityCost(ABILITIES.holy_light, "priest", 5));
    expect(abilityCost(ABILITIES.slash, "knight", 15)).toBe(ABILITIES.slash.cost);
    expect(abilityCost(ABILITIES.cleave, "barbarian", 15)).toBe(ABILITIES.cleave.cost);
  });

  it("manapuljen vokser hurtigere end priserne uden point i INT", () => {
    const gear = { ...NO_ATTRIBUTES, armor: 0, health: 0, power: 0 };
    const pool = (level: number) => characterStats("mage", level, NO_ATTRIBUTES, gear, { armed: true }).maxResource;
    expect(pool(10) / abilityCost(ABILITIES.firebolt, "mage", 10)).toBeGreaterThanOrEqual(pool(1) / abilityCost(ABILITIES.firebolt, "mage", 1));
  });
});
