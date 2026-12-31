import { describe, expect, it } from "vitest";
import { coinParts, coinText, questCoins } from "./coins";
import { sanitizeInventory } from "./items/inventory";
import { NPCS, shopEntries } from "./npc/npcs";
import { ITEMS } from "./items/items";

describe("mønter", () => {
  it("deler et beløb i platin, guld, sølv og kobber", () => {
    expect(coinParts(3_120_407).map((p) => p.n)).toEqual([3, 12, 4, 7]);
    expect(coinText(3_120_407)).toBe("3 platin, 12 guld, 4 sølv og 7 kobber");
    expect(coinText(20_000)).toBe("2 guld");
    expect(coinText(0)).toBe("0 kobber");
    expect(questCoins({ gold: 15 })).toBe(900);
  });

  it("en gammel pung får samme værdi i de nye mønter, og kun én gang", () => {
    const old = { gold: 1520, bag: [], equipment: {}, keys: [], bags: [] };
    const now = sanitizeInventory(old, "mage");
    expect(coinText(now.copper)).toBe("15 guld og 20 sølv");
    expect("gold" in now).toBe(false);
    expect(sanitizeInventory(JSON.parse(JSON.stringify(now)), "mage").copper).toBe(now.copper);
    expect(sanitizeInventory({ ...old, copper: 7 }, "mage").copper).toBe(7);
  });

  it("ingen handelsmand sælger sjældent eller episk udstyr, heller ikke fra gamle rækker i databasen", () => {
    for (const npc of Object.values(NPCS)) for (const { item } of shopEntries(npc)) if (ITEMS[item]!.kind === "equipment") expect(["common", "uncommon"], item).toContain(ITEMS[item]!.rarity);
    expect(shopEntries({ ...NPCS.eirlin!, shopLocked: [{ item: "aurora_mantle", requires: [] }] }).map((e) => e.item)).not.toContain("aurora_mantle");
  });
});
