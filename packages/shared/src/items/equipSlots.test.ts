import { describe, expect, it } from "vitest";
import { BAG_SIZE, Inventory, sanitizeInventory } from "./inventory";
import { EQUIP_SLOTS, GEAR_SLOTS, ITEM_SLOTS, equipTarget, fitsSlot, slotsFor, type ItemDef } from "./items";
import { registerGeneratedItems, sanitizeGeneratedItems } from "./generatedItems";

/** Prøvegenstande til de nye pladser (der findes endnu ingen i spillets katalog). */
const test = (id: string, slot: ItemDef["slot"]): ItemDef => ({ id, name: id, rarity: "common", kind: "equipment", slot, level: 1, stack: 1, value: 1, stats: { armor: 1 } });
registerGeneratedItems([test("test_ring", "finger"), test("test_ring_b", "finger"), test("test_earring", "ear"), test("test_cloak", "back"), test("test_boots", "feet")]);

const empty = () => ({ copper: 0, bag: Array.from({ length: BAG_SIZE }, () => null), equipment: {}, keys: [], bags: [] });

describe("udstyrspladser", () => {
  it("equipTarget siger, hvor en genstand kommer, og hvad den erstatter (tooltippens sammenligning)", () => {
    expect(equipTarget("test_ring", {})).toEqual({ slot: "finger1", off: [] });
    expect(equipTarget("test_ring", { finger1: "test_ring_b" })).toEqual({ slot: "finger2", off: [] });
    expect(equipTarget("test_ring", { finger1: "test_ring_b", finger2: "test_ring_b" })).toEqual({ slot: "finger1", off: ["finger1"] });
    // Et tohåndsvåben tager også skjoldet af.
    expect(equipTarget("greatsword", { mainHand: "worn_greataxe", offHand: "wooden_shield" })).toEqual({ slot: "mainHand", off: ["mainHand", "offHand"] });
    expect(equipTarget("test_ring", {}, "head")).toBeNull();
    expect(equipTarget("ukendt", {})).toBeNull();
  });

  it("har en plads til hver kropsdel og to til ringe og øreringe", () => {
    expect(EQUIP_SLOTS).toHaveLength(17);
    expect(new Set(EQUIP_SLOTS).size).toBe(EQUIP_SLOTS.length);
    expect(slotsFor("finger")).toEqual(["finger1", "finger2"]);
    expect(slotsFor("ear")).toEqual(["ear1", "ear2"]);
    // Hver plads kan fyldes af præcis én slags genstand.
    for (const slot of EQUIP_SLOTS) expect(ITEM_SLOTS.filter((s) => slotsFor(s).includes(slot)), slot).toHaveLength(1);
    for (const slot of GEAR_SLOTS) expect(EQUIP_SLOTS).toContain(slot);
  });

  it("ringe kommer i den første ledige finger og kan vælge plads", () => {
    const inv = new Inventory(empty(), "knight");
    inv.bag[0] = { id: "test_ring", n: 1 };
    inv.bag[1] = { id: "test_ring_b", n: 1 };
    expect(inv.equip(0, 1)).toBeNull();
    expect(inv.equip(1, 1)).toBeNull();
    expect(inv.equipment).toMatchObject({ finger1: "test_ring", finger2: "test_ring_b" });
    // En tredje ring uden valgt plads skifter den første ud.
    inv.bag[2] = { id: "test_ring", n: 1 };
    expect(inv.equip(2, 1)).toBeNull();
    expect(inv.bag[2]).toEqual({ id: "test_ring", n: 1 });
    // Med valgt plads skiftes den anden ud; en ring passer ikke i øret.
    expect(inv.equip(2, 1, "ear1")).toBe("slot");
    expect(inv.equip(2, 1, "finger2")).toBeNull();
    expect(inv.equipment.finger2).toBe("test_ring");
    expect(inv.bag[2]).toEqual({ id: "test_ring_b", n: 1 });
  });

  it("de nye pladser tæller med i bonusserne og overlever en gemning", () => {
    const inv = new Inventory(empty(), "rogue");
    ["test_earring", "test_earring", "test_cloak", "test_boots"].forEach((id, i) => (inv.bag[i] = { id, n: 1 }));
    for (let i = 0; i < 4; i++) expect(inv.equip(i, 1)).toBeNull();
    expect(inv.equipment).toMatchObject({ ear1: "test_earring", ear2: "test_earring", back: "test_cloak", feet: "test_boots" });
    expect(inv.stats().armor).toBe(4);
    const saved = sanitizeInventory(JSON.parse(JSON.stringify(inv.toJSON())), "rogue");
    expect(saved.equipment).toEqual(inv.equipment);
    expect(inv.unequip("ear2")).toBeNull();
    expect(inv.equipment.ear2).toBeUndefined();
  });

  it("gamle gemte figurer (kun fem pladser) indlæses uændret, og forkerte pladser fjernes", () => {
    const old = { ...empty(), equipment: { mainHand: "worn_sword", head: "knight_helmet" } };
    expect(sanitizeInventory(old, "knight").equipment).toEqual({ mainHand: "worn_sword", head: "knight_helmet" });
    const wrong = { ...empty(), equipment: { finger1: "test_earring", ear1: "test_earring", feet: "test_cloak", ring: "test_ring" } };
    expect(sanitizeInventory(wrong, "knight").equipment).toEqual({ ear1: "test_earring" });
    expect(fitsSlot({ slot: "finger" }, "finger2")).toBe(true);
  });

  it("spilmesterens genstande kan bruge de nye slags pladser, men ikke de nummererede", () => {
    const raw = [
      { id: "gm_ring", name: "Ring", rarity: "rare", slot: "finger" },
      { id: "gm_bad", name: "Ring", rarity: "rare", slot: "finger1" },
    ];
    expect(sanitizeGeneratedItems(raw).map((i) => i.slot)).toEqual(["finger"]);
  });
});

describe("udstyr til de nye pladser", () => {
  it("hvert trin har én genstand til hver ny slags plads, og trinene bliver bedre", async () => {
    const { ACCESSORY_TIERS, DEFAULT_LOOT_TABLES, accessoryLoot } = await import("./loot");
    const { ITEMS } = await import("./items");
    const newSlots = ITEM_SLOTS.filter((s) => !GEAR_SLOTS.some((g) => g === s));
    expect(newSlots).toHaveLength(10);
    let previous = 0;
    for (const tier of ACCESSORY_TIERS) {
      const defs = tier.items.map((id) => ITEMS[id]);
      for (const [i, def] of defs.entries()) expect(def, tier.items[i]).toBeDefined();
      expect(defs.map((d) => d!.slot).sort()).toEqual([...newSlots].sort());
      const level = Math.min(...defs.map((d) => d!.level));
      expect(level).toBeGreaterThan(previous);
      previous = level;
    }
    expect(accessoryLoot(3).items).toContain("copper_ring");
    expect(accessoryLoot(16).items).toContain("ash_ring");
    expect(accessoryLoot(7, true).chance).toBeCloseTo(0.08);
    // Alle monstre i startdata kan tabe dem, undtagen dyrene, nisserne og byernes vagter.
    const { DEFAULT_MONSTERS } = await import("../combat/monsterSeed");
    const { DEFAULT_NPCS } = await import("../npc/npcs");
    const animals = new Set(DEFAULT_MONSTERS.filter((m) => m.faction === "plateauets_dyr" || m.faction === "dalens_dyr" || m.faction === "nisserne").map((m) => m.kind));
    const guards = new Set(DEFAULT_NPCS.map((n) => n.guard).concat("lindevang_guard"));
    expect(animals.size).toBeGreaterThan(0);
    for (const [kind, table] of Object.entries(DEFAULT_LOOT_TABLES)) {
      if (animals.has(kind) || guards.has(kind)) continue;
      expect(table.entries.some((e) => e.items.includes("copper_ring") || e.items.includes("silver_ring") || e.items.includes("ash_ring")), kind).toBe(true);
    }
  });
});
