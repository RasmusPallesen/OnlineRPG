import { describe, expect, it } from "vitest";
import { BAG_SIZE, Inventory, sanitizeInventory, starterInventory } from "./inventory";
import { ITEMS, armorReduction } from "./items";
import { LOOT_TABLES, MONSTER_GEAR, rollMonsterGear } from "./loot";

const empty = () => ({ gold: 0, bag: Array.from({ length: BAG_SIZE }, () => null), equipment: {}, keys: [] });

describe("Inventory", () => {
  it("fylder stakke op før nye pladser", () => {
    const inv = new Inventory(empty(), "knight");
    expect(inv.add("bone", 15)).toBe(0);
    expect(inv.add("bone", 10)).toBe(0);
    expect(inv.bag[0]).toEqual({ id: "bone", n: 20 });
    expect(inv.bag[1]).toEqual({ id: "bone", n: 5 });
    expect(inv.count("bone")).toBe(25);
  });

  it("siger fra, når tasken er fuld", () => {
    const inv = new Inventory(empty(), "knight");
    expect(inv.add("chainmail", BAG_SIZE + 2)).toBe(2);
    expect(inv.add("bone", 1)).toBe(1);
  });

  it("tager udstyr på og lægger det gamle i tasken", () => {
    const inv = new Inventory(starterInventory("knight"), "knight");
    inv.bag[3] = { id: "steel_sword", n: 1 };
    expect(inv.equip(3, 2)).toBe("level");
    expect(inv.equip(3, 3)).toBeNull();
    expect(inv.equipment.mainHand).toBe("steel_sword");
    expect(inv.bag[3]).toEqual({ id: "worn_sword", n: 1 });
  });

  it("afviser udstyr til andre klasser", () => {
    const inv = new Inventory(empty(), "mage");
    inv.bag[0] = { id: "steel_sword", n: 1 };
    expect(inv.equip(0, 10)).toBe("class");
    inv.bag[1] = { id: "bone", n: 1 };
    expect(inv.equip(1, 10)).toBe("slot");
  });

  it("et tohåndsvåben kræver plads til skjoldet", () => {
    const inv = new Inventory(starterInventory("knight"), "knight");
    for (let i = 0; i < BAG_SIZE; i++) inv.bag[i] = { id: "bone", n: 1 };
    inv.bag[0] = { id: "greatsword", n: 1 };
    expect(inv.equip(0, 5)).toBe("full");
    expect(inv.equipment.mainHand).toBe("worn_sword");
    inv.bag[1] = null;
    expect(inv.equip(0, 5)).toBeNull();
    expect(inv.equipment).toMatchObject({ mainHand: "greatsword" });
    expect(inv.equipment.offHand).toBeUndefined();
    // Et skjold på igen tager tohåndsvåbnet af.
    const shield = inv.bag.findIndex((s) => s?.id === "wooden_shield");
    expect(inv.equip(shield, 5)).toBeNull();
    expect(inv.equipment.mainHand).toBeUndefined();
    expect(inv.equipment.offHand).toBe("wooden_shield");
    expect(inv.count("greatsword")).toBe(1);
  });

  it("flytter, slår sammen og tager af", () => {
    const inv = new Inventory(empty(), "knight");
    inv.bag[0] = { id: "bone", n: 15 };
    inv.bag[1] = { id: "bone", n: 10 };
    expect(inv.move(1, 0)).toBeNull();
    expect(inv.bag[0]).toEqual({ id: "bone", n: 20 });
    expect(inv.bag[1]).toEqual({ id: "bone", n: 5 });
    expect(inv.move(1, 7)).toBeNull();
    expect(inv.bag[7]).toEqual({ id: "bone", n: 5 });
    inv.equipment.head = "leather_cap";
    expect(inv.unequip("head", 4)).toBeNull();
    expect(inv.bag[4]).toEqual({ id: "leather_cap", n: 1 });
  });

  it("retter en ødelagt gemt taske", () => {
    const fixed = sanitizeInventory(
      {
        gold: -5,
        bag: [{ id: "findes-ikke", n: 1 }, { id: "bone", n: 999 }, { id: "bone", n: 0 }],
        equipment: { head: "steel_sword", mainHand: "greatsword", offHand: "wooden_shield" },
      },
      "knight",
    );
    expect(fixed.gold).toBe(0);
    expect(fixed.bag).toHaveLength(BAG_SIZE);
    expect(fixed.bag.slice(0, 3)).toEqual([null, { id: "bone", n: 20 }, null]);
    expect(fixed.equipment).toEqual({ mainHand: "greatsword" });
    expect(sanitizeInventory(null, "mage")).toEqual(starterInventory("mage"));
  });
});

describe("items og bytte", () => {
  it("alle genstande i bytte- og udstyrstabellerne findes og passer til pladsen", () => {
    for (const table of Object.values(LOOT_TABLES)) {
      for (const entry of table.entries) for (const id of entry.items) expect(ITEMS[id], id).toBeDefined();
    }
    for (const rolls of Object.values(MONSTER_GEAR)) {
      for (const roll of rolls) for (const [id] of roll.items) expect(ITEMS[id]?.slot, id).toBe(roll.slot);
    }
  });

  it("alt udstyr kan ses på den, der bærer det", () => {
    for (const item of Object.values(ITEMS)) {
      if (item.kind !== "equipment") continue;
      const v = item.visual;
      expect(v, item.id).toBeDefined();
      // Våben, skjolde og hatte er modeller; bryst og ben farver kroppen.
      const isBody = item.slot === "chest" || item.slot === "legs";
      expect(isBody ? "tint" in v! : "model" in v!, item.id).toBe(true);
    }
  });

  it("udstyr har en plads, og startudstyret kan bruges af klassen", () => {
    for (const item of Object.values(ITEMS)) {
      if (item.kind === "equipment") expect(item.slot, item.id).toBeDefined();
    }
    for (const model of ["knight", "barbarian", "mage", "rogue"] as const) {
      const inv = starterInventory(model);
      for (const id of Object.values(inv.equipment)) {
        const classes = ITEMS[id!]!.classes;
        expect(!classes || classes.includes(model), id).toBe(true);
      }
    }
  });

  it("et monster med tohåndsvåben har ikke noget i venstre hånd", () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    let twoHanded = 0;
    for (let i = 0; i < 2000; i++) {
      const gear = rollMonsterGear("skeleton_warrior", random);
      if (gear.mainHand && ITEMS[gear.mainHand]!.twoHanded) {
        twoHanded++;
        expect(gear.offHand).toBeUndefined();
      }
    }
    expect(twoHanded).toBeGreaterThan(0);
  });

  it("de fleste skeletkrigere har intet våben, men nogle har", () => {
    let seed = 3;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const armed = Array.from({ length: 1000 }, () => rollMonsterGear("skeleton_minion", random).mainHand).filter(Boolean);
    expect(armed.length).toBeGreaterThan(300);
    expect(armed.length).toBeLessThan(500);
  });

  it("rustning mindsker skade, men aldrig mere end 75 %", () => {
    expect(armorReduction(0)).toBe(0);
    expect(armorReduction(50)).toBeCloseTo(0.5);
    expect(armorReduction(10_000)).toBe(0.75);
  });
});
