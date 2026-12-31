import { describe, expect, it } from "vitest";
import { BANK_SIZE, Bank, sanitizeBank } from "./bank";
import { BAG_SIZE, Inventory, MAX_COPPER, type InventoryData, type ItemStack } from "./inventory";

const person = (bag: Array<ItemStack | null> = [], more: Partial<InventoryData> = {}) =>
  new Inventory({ copper: 0, bag, equipment: {}, keys: [], bags: [], ...more }, "knight");
const made = { q: "fine" } as never;

/** Alt, hvad der findes i boksen og taskerne tilsammen, så intet kan fordobles eller blive væk. */
function total(bank: Bank, ...people: Inventory[]): Record<string, number> {
  const out: Record<string, number> = { copper: bank.copper };
  const add = (s: ItemStack | null) => s && (out[s.id] = (out[s.id] ?? 0) + s.n);
  for (const s of bank.slots) {
    add(s);
    s?.contents?.forEach(add);
  }
  for (const p of people) {
    out.copper! += p.copper;
    p.bag.forEach(add);
    for (const b of p.bags) add({ id: b, n: 1 });
  }
  return out;
}

describe("bankboksen (6.167)", () => {
  it("sætter mønter ind, og en anden figur kan hæve dem", () => {
    const bank = new Bank();
    const [a, b] = [person([], { copper: 5000 }), person()];
    expect(bank.act(a, { op: "deposit", copper: 3000 })).toBeNull();
    expect(bank.act(b, { op: "withdraw", copper: 1000 })).toBeNull();
    expect([bank.copper, a.copper, b.copper]).toEqual([2000, 2000, 1000]);
    expect(bank.act(a, { op: "deposit", copper: 2001 })).toBe("purse");
    expect(bank.act(b, { op: "withdraw", copper: 2001 })).toBe("bank");
    for (const copper of [0, -5, 1.5, NaN, Infinity, "7", null, undefined]) for (const op of ["deposit", "withdraw"]) expect(bank.act(a, { op, copper })).toBe("invalid");
    bank.copper = MAX_COPPER;
    expect(bank.act(a, { op: "deposit", copper: 1 })).toBe("vault");
    expect([bank.copper, a.copper]).toEqual([MAX_COPPER, 2000]);
  });

  it("lægger stakke oven i hinanden og tager en del ud igen", () => {
    const bank = new Bank();
    const inv = person([{ id: "bone", n: 15 }, { id: "bone", n: 12 }]);
    bank.act(inv, { op: "put", i: 0 });
    expect(bank.act(inv, { op: "put", i: 1, n: 10 })).toBeNull();
    expect(bank.slots.slice(0, 2)).toEqual([{ id: "bone", n: 20 }, { id: "bone", n: 5 }]);
    expect(inv.count("bone")).toBe(2);
    expect(bank.act(inv, { op: "take", i: 0, n: 3, to: 7 })).toBeNull();
    expect(inv.bag[7]).toEqual({ id: "bone", n: 3 });
    expect(bank.slots[0]).toEqual({ id: "bone", n: 17 });
    expect(total(bank, inv)).toEqual({ copper: 0, bone: 27 });
  });

  it("en brugt fakkel beholder sin brændetid", () => {
    const bank = new Bank();
    const inv = person([{ id: "torch", n: 1, burn: 40 }, { id: "torch", n: 2 }]);
    bank.act(inv, { op: "put", i: 0 });
    bank.act(inv, { op: "put", i: 1 });
    expect(bank.slots.slice(0, 2)).toEqual([{ id: "torch", n: 1, burn: 40 }, { id: "torch", n: 2 }]);
    bank.act(inv, { op: "take", i: 0 });
    expect(inv.bag[0]).toEqual({ id: "torch", n: 1, burn: 40 });
  });

  it("en rygsæk går i banken med alt, hvad der er i den, og på ryggen af en anden", () => {
    const bank = new Bank();
    const bag: Array<ItemStack | null> = Array.from({ length: BAG_SIZE + 6 + 8 }, () => null);
    bag[0] = { id: "bone", n: 1 };
    bag[BAG_SIZE + 2] = { id: "minor_potion", n: 4 };
    bag[BAG_SIZE + 6] = { id: "steel_sword", n: 1 };
    const a = person(bag, { bags: ["cloth_pouch", "leather_pack"] });
    const before = total(bank, a);
    expect(bank.act(a, { op: "putBag", bag: 0 })).toBeNull();
    expect(a.bags).toEqual(["leather_pack"]);
    expect(a.bag).toHaveLength(BAG_SIZE + 8);
    expect(a.bag[BAG_SIZE]).toEqual({ id: "steel_sword", n: 1 });
    expect(bank.slots[0]?.contents?.[2]).toEqual({ id: "minor_potion", n: 4 });

    const b = person();
    expect(bank.act(b, { op: "take", i: 0 })).toBeNull();
    expect(b.bags).toEqual(["cloth_pouch"]);
    expect(b.bag[BAG_SIZE + 2]).toEqual({ id: "minor_potion", n: 4 });
    expect(bank.slots[0]).toBeNull();
    expect(total(bank, a, b)).toEqual(before);
  });

  it("med fire rygsække på kan man stadig tage tingene ud én for én", () => {
    const bank = new Bank({ slots: [{ id: "cloth_pouch", n: 1, contents: [null, { id: "bone", n: 5 }] }] });
    const full = person([], { bags: ["cloth_pouch", "cloth_pouch", "cloth_pouch", "cloth_pouch"] });
    expect(bank.act(full, { op: "take", i: 0 })).toBe("bags");
    expect(bank.act(full, { op: "take", i: 0, inner: 1, n: 2 })).toBeNull();
    expect(bank.slots[0]?.contents?.[1]).toEqual({ id: "bone", n: 3 });
    expect(bank.act(full, { op: "take", i: 0, inner: 1 })).toBeNull();
    // Tømt er den en almindelig taske, som kan ligge i en anden.
    expect(bank.slots[0]).toEqual({ id: "cloth_pouch", n: 1 });
    expect(bank.act(full, { op: "take", i: 0 })).toBeNull();
    expect(full.count("cloth_pouch")).toBe(1);
  });

  it("er der fuldt, sker der ingenting", () => {
    const bank = new Bank({ slots: Array.from({ length: BANK_SIZE }, () => ({ id: "steel_sword", n: 1 })) });
    const inv = person(Array.from({ length: BAG_SIZE + 6 }, () => ({ id: "chainmail", n: 1 })), { bags: ["cloth_pouch"] });
    const before = JSON.stringify([bank, inv]);
    expect(bank.act(inv, { op: "put", i: 0 })).toBe("bankFull");
    expect(bank.act(inv, { op: "putBag", bag: 0 })).toBe("bankFull");
    expect(bank.act(inv, { op: "take", i: 0 })).toBe("bagFull");
    expect(JSON.stringify([bank, inv])).toBe(before);
  });

  it("vrøvl fra klienten ændrer intet", () => {
    const bank = new Bank({ copper: 5, slots: [{ id: "cloth_pouch", n: 1, contents: [{ id: "bone", n: 5 }] }, { id: "bone", n: 2 }] });
    const inv = person([{ id: "bone", n: 3 }], { copper: 5, bags: ["cloth_pouch"] });
    const before = JSON.stringify([bank, inv]);
    const odd = [-1, 999, 1.5, NaN, "0", null, {}, []];
    for (const v of odd) {
      for (const a of [
        { op: "put", i: v }, { op: "put", i: 0, n: v === 999 ? 0 : v }, { op: "take", i: v }, { op: "take", i: 1, n: v === 999 ? 0 : v }, { op: "take", i: 0, inner: v }, { op: "take", i: 1, inner: 0 },
        { op: "move", from: v, to: 1 }, { op: "move", from: 1, to: v }, { op: "putBag", bag: v }, { op: "takeBag", i: v }, { op: v }, { op: "takeBag", i: 1 },
      ])
        expect(bank.act(inv, a), JSON.stringify(a)).toBe("invalid");
    }
    expect(JSON.stringify([bank, inv])).toBe(before);
  });

  it("intet fordobles eller forsvinder i 3000 tilfældige flytninger", () => {
    let seed = 7;
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648), Math.floor((seed / 2147483648) * n));
    const bank = new Bank({ copper: 500, slots: [{ id: "hiker_pack", n: 1, contents: [{ id: "bone", n: 7 }] }] });
    const people = [
      person([{ id: "bone", n: 18 }, { id: "minor_potion", n: 20 }, { id: "torch", n: 1, burn: 9 }, { id: "leather_pack", n: 1 }], { copper: 900, bags: ["cloth_pouch"] }),
      person([{ id: "steel_sword", n: 1, made }, { id: "bone", n: 20 }, { id: "bone", n: 20 }], { bags: ["cloth_pouch", "leather_pack"] }),
    ];
    const before = total(bank, ...people);
    const ops = ["put", "take", "move", "putBag", "takeBag", "deposit", "withdraw"];
    for (let k = 0; k < 3000; k++) {
      const some = (n: number) => (rnd(2) ? rnd(n) : undefined);
      bank.act(people[rnd(2)]!, { op: ops[rnd(ops.length)], i: rnd(12), n: some(9), to: some(12), inner: rnd(4) ? undefined : rnd(10), from: rnd(12), bag: rnd(3), copper: rnd(400) });
    }
    expect(total(bank, ...people)).toEqual(before);
    for (const s of bank.slots) expect(!s?.contents || s.contents.some(Boolean)).toBe(true);
    // Det gemte er det samme, når det læses igen.
    expect(sanitizeBank(JSON.parse(JSON.stringify(bank)))).toEqual(bank.toJSON());
  });
});
