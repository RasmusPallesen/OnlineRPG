import { describe, expect, it } from "vitest";
import { BAG_SIZE, Inventory, sanitizeInventory, starterInventory, withoutConjured } from "./inventory";
import { ITEMS, MAX_TORCH_BURN } from "./items";

const empty = () => ({ copper: 0, bag: Array.from({ length: BAG_SIZE }, () => null), equipment: {}, keys: [], bags: [] });

describe("fakler", () => {
  it("en frisk fakkel brænder 10 minutter i venstre hånd og er væk, når den er brændt ud", () => {
    const inv = new Inventory(empty(), "knight");
    inv.add("torch", 3);
    expect(inv.bag[0]).toEqual({ id: "torch", n: 3 });
    expect(inv.equip(0, 1)).toBeNull();
    // Kun én fakkel tages fra stakken.
    expect(inv.bag[0]).toEqual({ id: "torch", n: 2 });
    expect(inv.equipment.offHand).toBe("torch");
    expect(inv.torch).toBe(ITEMS.torch!.burn);
    expect(inv.toJSON().torch).toBe(600);
    expect(inv.burnTorch(599)).toBeNull();
    expect(inv.burnTorch(2)).toBe("torch");
    expect(inv.equipment.offHand).toBeUndefined();
    expect(inv.toJSON().torch).toBeUndefined();
  });

  it("en brugt fakkel husker sin tid i tasken og stables ikke med friske", () => {
    const inv = new Inventory(empty(), "knight");
    inv.add("torch", 2);
    inv.equip(0, 1);
    inv.burnTorch(200);
    expect(inv.unequip("offHand")).toBeNull();
    const used = inv.bag.findIndex((s) => s?.burn !== undefined);
    expect(inv.bag[used]).toEqual({ id: "torch", n: 1, burn: 400 });
    expect(inv.move(used, 0)).toBeNull();
    // Byttet plads i stedet for at slå stakkene sammen.
    expect(inv.bag[0]).toEqual({ id: "torch", n: 1, burn: 400 });
    inv.add("torch", 1);
    expect(inv.count("torch")).toBe(3);
    expect(inv.equip(0, 1)).toBeNull();
    expect(inv.torch).toBe(400);
  });

  it("begklude forlænger faklen i hånden op til loftet", () => {
    const inv = new Inventory(empty(), "knight");
    inv.add("torch", 1);
    inv.equip(0, 1);
    expect(inv.fuelTorch(300)).toBe(true);
    expect(inv.torch).toBe(900);
    for (let i = 0; i < 5; i++) inv.fuelTorch(300);
    expect(inv.torch).toBe(MAX_TORCH_BURN);
    expect(inv.fuelTorch(300)).toBe(false);
  });

  it("kan holdes sammen med en stav, men ikke med et tohåndssværd", () => {
    const mage = new Inventory(starterInventory("mage"), "mage");
    mage.add("torch", 1);
    expect(mage.equip(mage.bag.findIndex((s) => s?.id === "torch"), 1)).toBeNull();
    expect(mage.equipment.mainHand).toBe("apprentice_staff");
    expect(mage.equipment.offHand).toBe("torch");

    const knight = new Inventory(empty(), "knight");
    knight.add("greatsword", 1);
    knight.add("torch", 1);
    knight.equip(0, 10);
    expect(knight.equip(knight.bag.findIndex((s) => s?.id === "torch"), 10)).toBeNull();
    expect(knight.equipment.mainHand).toBeUndefined();
    expect(knight.count("greatsword")).toBe(1);
  });

  it("den fremmanede fakkel skubber bogen ned i tasken og forsvinder, når den tages af eller man logger ud", () => {
    const inv = new Inventory(empty(), "mage");
    inv.add("spellbook", 1);
    inv.equip(0, 5);
    expect(inv.conjure("conjured_torch")).toBeNull();
    expect(inv.equipment.offHand).toBe("conjured_torch");
    expect(inv.count("spellbook")).toBe(1);
    expect(inv.torch).toBe(600);
    // Ikke med begklude.
    expect(inv.fuelTorch(300)).toBe(false);
    const saved = withoutConjured(inv.toJSON());
    expect(saved.equipment.offHand).toBeUndefined();
    expect(saved.torch).toBeUndefined();
    // Gennem en port følger den med.
    expect(sanitizeInventory(inv.toJSON(), "mage").equipment.offHand).toBe("conjured_torch");
    expect(inv.unequip("offHand")).toBeNull();
    expect(inv.equipment.offHand).toBeUndefined();
    expect(inv.bag.some((s) => s?.id === "conjured_torch")).toBe(false);
  });

  it("rydder op i gemte fakler", () => {
    const raw = { ...empty(), bag: [{ id: "torch", n: 4, burn: 99 }, { id: "conjured_torch", n: 1 }, { id: "torch", n: 1, burn: 0 }], equipment: { offHand: "torch" }, torch: 50 };
    const clean = sanitizeInventory(raw, "knight");
    expect(clean.bag[0]).toEqual({ id: "torch", n: 1, burn: 99 });
    expect(clean.bag[1]).toBeNull();
    expect(clean.bag[2]).toBeNull();
    expect(clean.torch).toBe(50);
    expect(sanitizeInventory({ ...raw, torch: undefined }, "knight").torch).toBe(600);
  });
});
