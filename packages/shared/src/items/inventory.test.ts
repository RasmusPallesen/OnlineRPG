import { describe, expect, it } from "vitest";
import { BAG_SIZE, MAX_EXTRA_BAGS, Inventory, sanitizeInventory, starterInventory } from "./inventory";
import { GEAR_SLOTS, ITEMS, MAX_STACK, armorReduction } from "./items";
import { CLASS_GEAR, LOOT_TABLES, MONSTER_GEAR, carriedGearDrops, gearDrops, rollMonsterGear } from "./loot";
import { CHARACTER_MODELS } from "../constants";
import { MONSTERS, classedMonster } from "../combat/monsters";

const empty = () => ({ copper: 0, bag: Array.from({ length: BAG_SIZE }, () => null), equipment: {}, keys: [], bags: [] });

describe("Inventory", () => {
  it("stabler alt, der kan stables, til 20 i én plads", () => {
    expect(MAX_STACK).toBe(20);
    for (const def of Object.values(ITEMS)) expect([1, MAX_STACK]).toContain(def.stack);
    const inv = new Inventory({ ...starterInventory("knight"), bag: Array.from({ length: BAG_SIZE }, () => null) }, "knight");
    expect(inv.add("minor_potion", 25)).toBe(0);
    expect(inv.bag[0]).toEqual({ id: "minor_potion", n: 20 });
    expect(inv.bag[1]).toEqual({ id: "minor_potion", n: 5 });
  });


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
    expect(fixed.copper).toBe(0);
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
      // Starttøjet farver med vilje ikke klassernes faste figurer, som allerede har tøj på.
      if (item.id.startsWith("simple_")) {
        expect(v, item.id).toBeUndefined();
        continue;
      }
      expect(v, item.id).toBeDefined();
      // Våben, skjolde og hatte er modeller; bryst og ben farver kroppen. De nye pladser (ringe, kapper …)
      // ses endnu ikke på figuren: deres farve bruges kun til ikonet.
      const isBody = item.slot === "chest" || item.slot === "legs" || !GEAR_SLOTS.some((s) => s === item.slot);
      expect(isBody ? "tint" in v! : "model" in v!, item.id).toBe(true);
    }
  });

  it("alle klasser starter i tøj uden værdier, og præsten beholder sin kåbe", () => {
    for (const model of ["knight", "barbarian", "mage", "rogue", "priest"] as const) {
      const { equipment } = starterInventory(model);
      expect(equipment, model).toMatchObject({ chest: model === "priest" ? "novice_robe" : "simple_shirt", legs: "simple_trousers", feet: "simple_shoes" });
    }
    for (const id of ["simple_shirt", "simple_trousers", "simple_shoes"]) expect(ITEMS[id]!.stats, id).toBeUndefined();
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

  it("de fleste lakajer har intet våben, men nogle har (almindeligt 12 %, sjældnere udstyr sjældnere)", () => {
    let seed = 3;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const armed = Array.from({ length: 1000 }, () => rollMonsterGear("skeleton_minion", random).mainHand).filter(Boolean);
    expect(armed.length).toBeGreaterThan(20);
    expect(armed.length).toBeLessThan(120);
    // Det almindelige bæres oftere end det usædvanlige.
    expect(armed.filter((id) => ITEMS[id!]!.rarity === "common").length).toBeGreaterThan(armed.filter((id) => ITEMS[id!]!.rarity !== "common").length);
  });

  it("rustning mindsker skade, men aldrig mere end 75 %", () => {
    expect(armorReduction(0)).toBe(0);
    expect(armorReduction(50)).toBeCloseTo(0.5);
    expect(armorReduction(10_000)).toBe(0.75);
  });
});

describe("rygsække", () => {
  const withBag = (id: string) => {
    const inv = new Inventory(empty(), "knight");
    inv.bag[0] = { id, n: 1 };
    return inv;
  };

  it("en monteret rygsæk giver flere pladser", () => {
    const inv = withBag("leather_pack");
    expect(inv.mountBag(0)).toBeNull();
    expect(inv.bags).toEqual(["leather_pack"]);
    expect(inv.bag).toHaveLength(BAG_SIZE + 8);
    expect(inv.bag[0]).toBeNull();
    expect(inv.add("chainmail", BAG_SIZE + 8)).toBe(0);
  });

  it("kun almindelige rygsække kan monteres, og højst MAX_EXTRA_BAGS", () => {
    const inv = withBag("bone");
    expect(inv.mountBag(0)).toBe("invalid");
    for (let i = 0; i < MAX_EXTRA_BAGS; i++) {
      inv.bag[i] = { id: "cloth_pouch", n: 1 };
      expect(inv.mountBag(i)).toBeNull();
    }
    inv.bag[0] = { id: "cloth_pouch", n: 1 };
    expect(inv.mountBag(0)).toBe("bags");
  });

  it("ved aftagning flyttes indholdet, og er der ikke plads, sker intet", () => {
    const inv = withBag("cloth_pouch");
    inv.mountBag(0);
    for (let i = 0; i < inv.bag.length; i++) inv.bag[i] = { id: "chainmail", n: 1 };
    expect(inv.unmountBag(0)).toBe("full");
    expect(inv.bags).toHaveLength(1);
    expect(inv.bag).toHaveLength(BAG_SIZE + 6);
    inv.bag[0] = null;
    inv.bag[1] = null;
    for (let i = BAG_SIZE; i < BAG_SIZE + 6; i++) inv.bag[i] = null;
    inv.bag[BAG_SIZE + 5] = { id: "bone", n: 3 };
    expect(inv.unmountBag(0)).toBeNull();
    expect(inv.bag).toHaveLength(BAG_SIZE);
    expect(inv.count("bone")).toBe(3);
    expect(inv.count("cloth_pouch")).toBe(1);
  });

  it("gemmes og læses tilbage; gamle gemte tasker uden rygsække virker stadig", () => {
    const inv = withBag("hiker_pack");
    inv.mountBag(0);
    const back = new Inventory(inv.toJSON(), "knight");
    expect(back.bags).toEqual(["hiker_pack"]);
    expect(back.bag).toHaveLength(BAG_SIZE + 10);
    const legacy = sanitizeInventory({ gold: 1, bag: [{ id: "bone", n: 2 }], equipment: {}, keys: [] }, "knight");
    expect(legacy.bags).toEqual([]);
    expect(legacy.bag).toHaveLength(BAG_SIZE);
    expect(sanitizeInventory({ ...empty(), bags: ["bone", "x", "cloth_pouch"] }, "knight").bags).toEqual(["cloth_pouch"]);
  });
});

describe("bærechance og drop for udstyr", () => {
  it("udstyr på en tilfældig plads falder altid, fast udstyr følger sjælden-chancen", () => {
    const random = () => 0.99;
    expect(carriedGearDrops("skeleton_warrior", "mainHand", "steel_sword", random)).toBe(true);
    expect(carriedGearDrops("skeleton_captain", "mainHand", "bone_blade", random)).toBe(false);
  });

  it("almindeligt udstyr bæres højst 25 %, sjældent langt sjældnere", () => {
    let s = 5;
    const random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const n = 4000;
    let heads = 0;
    for (let i = 0; i < n; i++) if (rollMonsterGear("skeleton_minion", random).head) heads++;
    expect(heads / n).toBeLessThan(0.13); // lædercasket: slot-chance 10 % er loftet
    let swords = 0;
    for (let i = 0; i < n; i++) if (rollMonsterGear("skeleton_knight", random).mainHand) swords++;
    expect(swords / n).toBeLessThan(0.12); // usædvanligt og sjældent
  });

});

describe("dropchance for udstyr", () => {
  it("usædvanligt og sjældent udstyr falder sjældnere end almindeligt", () => {
    const trials = 4000;
    const rate = (id: string) => {
      let n = 0;
      let s = 1;
      const random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
      for (let i = 0; i < trials; i++) if (gearDrops(id, random)) n++;
      return n / trials;
    };
    expect(rate("worn_sword")).toBeGreaterThan(0.35);
    expect(rate("worn_sword")).toBeLessThan(0.45);
    expect(rate("steel_sword")).toBeLessThan(0.04);
    expect(rate("steel_sword")).toBeGreaterThan(0.005);
    expect(rate("greatsword")).toBeLessThan(0.01);
  });
});

describe("Menneskemonstre med klasse", () => {
  it("hver klasse bærer kun udstyr, der findes og passer til klassen", () => {
    for (const cls of CHARACTER_MODELS) {
      for (const roll of CLASS_GEAR[cls]) {
        for (const [id] of roll.items) {
          const def = ITEMS[id];
          expect(def, id).toBeDefined();
          expect(def!.slot, id).toBe(roll.slot);
          if (def!.classes) expect(def!.classes, id).toContain(cls);
        }
      }
    }
  });

  it("klassen bestemmer udstyret og angrebet", () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const mage = rollMonsterGear("vagabond", random, "mage");
    expect(ITEMS[mage.mainHand!]!.classes).toContain("mage");
    const base = MONSTERS.vagabond!;
    expect(base.classes).toEqual(expect.arrayContaining([...CHARACTER_MODELS]));
    expect(classedMonster(base, "mage").projectile).toBe("fire");
    expect(classedMonster(base, "priest").projectile).toBe("holy");
    expect(classedMonster(base, "rogue").attackRange).toBeGreaterThan(10);
    expect(classedMonster(base, "knight").projectile).toBeUndefined();
    // En klasse monstret ikke kan have, ændrer intet.
    expect(classedMonster(MONSTERS.skeleton_mage!, "knight")).toBe(MONSTERS.skeleton_mage);
  });
});
