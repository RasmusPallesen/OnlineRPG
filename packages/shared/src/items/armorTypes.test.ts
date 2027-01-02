import { describe, expect, it } from "vitest";
import { CHARACTER_MODELS, type CharacterModel } from "../constants";
import { NPCS, shopEntries, type NpcDef } from "../npc/npcs";
import { QUESTS, rewardChoices, rewardItems } from "../npc/quests";
import { ARMOR_CLASSES, ARMOR_SLOTS, ARMOR_TYPES, armorFamily, isArmorSlot, wearable, type ArmorType } from "./armorTypes";
import { sanitizeGeneratedItems } from "./generatedItems";
import { refitArmor, starterInventory } from "./inventory";
import { ITEMS, armorReduction, equipProblem, versionsFor } from "./items";
import { LOOT_TABLES, canLoot, rollLoot } from "./loot";

const armor = Object.values(ITEMS).filter((i) => i.kind === "equipment" && isArmorSlot(i.slot));
const total = (prefix: string) => armor.filter((i) => i.id.startsWith(prefix)).reduce((n, i) => n + (i.stats?.armor ?? 0), 0);

describe("de fem rustningstyper (6.198)", () => {
  it("hver klasse bærer de typer, den skal", () => {
    const expected: Record<CharacterModel, ArmorType[]> = {
      knight: ["cloth", "leather", "bone", "mail", "plate"], rogue: ["cloth", "leather", "bone", "mail"], priest: ["cloth", "leather", "bone"], barbarian: ["cloth", "leather"], mage: ["cloth"],
    };
    for (const m of CHARACTER_MODELS) expect(wearable(m), m).toEqual(expected[m]);
  });

  it("al rustning har en type, og klasserne følger den (bæltespændet passer til alle)", () => {
    for (const i of armor) {
      if (i.id === "forged_buckle") continue;
      expect(i.armorType, i.id).toBeDefined();
      for (const m of CHARACTER_MODELS) expect(equipProblem(i, m, 50), `${i.id} ${m}`).toBe(ARMOR_CLASSES[i.armorType!].includes(m) ? null : "class");
    }
  });

  it("tungere rustning beskytter bedre på alle trin, og lettere giver mere kraft", () => {
    for (const set of ["orcset", "rimeset", "giantset", "bloodset"]) {
      const sums = ARMOR_TYPES.map((t) => armorReduction(total(`${set}_${t}_`)));
      expect([...sums].sort((a, b) => a - b), set).toEqual(sums);
      expect(new Set(sums).size, set).toBe(5);
    }
    for (const i of armor) {
      const family = armorFamily(i.id);
      if (!family || Object.keys(family).length < 5) continue;
      const stats = ARMOR_TYPES.map((t) => ITEMS[family[t]!]!.stats!);
      for (let n = 1; n < 5; n++) {
        expect(stats[n]!.armor!, i.id).toBeGreaterThanOrEqual(stats[n - 1]!.armor!);
        expect(stats[n]!.power ?? 0, i.id).toBeLessThanOrEqual(stats[n - 1]!.power ?? 0);
      }
    }
  });

  it("alle klasser har rustning i egen type til alle pladser på niveau 8, 12 og 16", () => {
    for (const m of CHARACTER_MODELS)
      for (const level of [8, 12, 16])
        for (const slot of ARMOR_SLOTS) expect(armor.some((i) => i.slot === slot && i.level <= level && i.level >= level - 6 && versionsFor(i.id, m).includes(i.id)), `${m} ${slot} ${level}`).toBe(true);
  });

  it("bytte, belønninger og handlende giver klassens egne udgaver", () => {
    const entry = { chance: 1, items: ["ash_plate"] };
    LOOT_TABLES.test_armor = { gold: [0, 0], entries: [entry] };
    try {
      const got = (m: CharacterModel) => new Set(Array.from({ length: 200 }, (_, n) => { let call = 0; return rollLoot("test_armor", m, () => (call++ === 2 ? (n % 10) / 10 : 0)).items.map((i) => ITEMS[i.id]!.armorType); }).flat());
      expect([...got("mage")]).toEqual(["cloth"]);
      expect([...got("barbarian")]).toEqual(["leather"]);
      expect(got("rogue")).toEqual(new Set(["leather", "mail", "bone"]));
      expect(canLoot("test_armor", "ash_plate_cloth", "mage")).toBe(true);
      expect(canLoot("test_armor", "ash_plate", "mage")).toBe(false);
    } finally {
      delete LOOT_TABLES.test_armor;
    }
    expect(rewardItems({ xp: 0, gold: 0, items: [{ id: "ash_crown", n: 1 }] }, "mage")).toEqual([{ id: "ash_crown_cloth", n: 1 }]);
    expect(rewardChoices({ xp: 0, gold: 0, choose: ["bone_plate", "bone_greaves"] }, "barbarian")).toEqual(["bone_plate_leather", "bone_greaves_leather"]);
    const npc = { shop: ["potion", "wight_mail"] } as unknown as NpcDef;
    expect(shopEntries(npc, "priest").map((e) => e.item)).toEqual(["potion", "wight_mail_cloth", "wight_mail_bone"]);
  });

  it("alle quests og handlende i spillet giver hver klasse rustning, den kan bære", () => {
    for (const m of CHARACTER_MODELS) {
      for (const q of Object.values(QUESTS)) for (const id of [...rewardItems(q.rewards, m).map((i) => i.id), ...rewardChoices(q.rewards, m)]) if (ITEMS[id]!.armorType) expect(equipProblem(ITEMS[id]!, m, 50), `${q.id} ${m} ${id}`).toBeNull();
      for (const npc of Object.values(NPCS)) for (const { item } of shopEntries(npc, m)) if (armorFamily(item)) expect(equipProblem(ITEMS[item]!, m, 50), `${npc.id} ${m} ${item}`).toBeNull();
    }
  });

  it("det, klassen ikke længere må bære, byttes eller lægges i tasken", () => {
    const inv = starterInventory("mage");
    inv.equipment.chest = "ash_plate";
    inv.equipment.head = "forged_helm";
    inv.made = { head: { q: 3, by: "Brand" } as never };
    const { inventory, swapped, bagged } = refitArmor(inv, "mage");
    expect(inventory.equipment.chest).toBe("ash_plate_cloth");
    expect(inventory.equipment.head).toBeUndefined();
    expect(inventory.bag).toContainEqual({ id: "forged_helm", n: 1, made: { q: 3, by: "Brand" } });
    expect(inventory.made).toEqual({});
    expect([swapped.length, bagged.length]).toEqual([1, 1]);
    expect(refitArmor(inventory, "mage")).toEqual({ inventory, swapped: [], bagged: [] });
    // Fuld taske: den bliver siddende.
    const full = { ...inv, bag: inv.bag.map(() => ({ id: "potion", n: 1 })) };
    expect(refitArmor(full, "mage").inventory.equipment.head).toBe("forged_helm");
    // Skyggen får den tungeste, den kan bære.
    expect(refitArmor({ ...starterInventory("rogue"), equipment: { chest: "ash_plate" } }, "rogue").inventory.equipment.chest).toBe("ash_plate_mail");
  });

  it("spilmesterens gamle rustninger får en type", () => {
    const old = { id: "gm1_x", name: "X", rarity: "rare", kind: "equipment", slot: "chest", level: 10, value: 1, stats: { armor: 5 } };
    const [like, robe] = sanitizeGeneratedItems([{ ...old, visual: ITEMS.ash_plate!.visual }, { ...old, classes: ["mage", "priest"] }]);
    expect(like).toMatchObject({ armorType: "plate", classes: ["knight"] });
    expect(robe).toMatchObject({ armorType: "cloth", suits: ["mage", "priest"] });
    expect(robe!.classes).toBeUndefined();
  });
});
