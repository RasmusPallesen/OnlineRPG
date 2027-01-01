import { describe, expect, it } from "vitest";
import { sanitizeBar } from "../combat/abilities";
import { barItem, fitsBar, itemOfBar, stackForBar } from "./barItems";

describe("genstande på handlingslinjen", () => {
  it("drikke og måltider kan ligge der, udstyr og skrammel kan ikke", () => {
    expect(fitsBar("minor_potion")).toBe(true);
    expect(fitsBar("dish_feast")).toBe(true);
    expect(fitsBar("worn_sword")).toBe(false);
    expect(itemOfBar(barItem("dish_feast"))).toBe("dish_feast");
    expect(itemOfBar("item:worn_sword")).toBeNull();
    expect(itemOfBar("item:findes_ikke")).toBeNull();
    expect(itemOfBar("stab")).toBeNull();
  });

  it("en gemt linje beholder dem, hver højst én gang", () => {
    const bar = sanitizeBar(["stab", "item:minor_potion", "item:minor_potion", "item:worn_sword", "item:dish_feast"], "rogue", 5, null)!;
    expect(bar.slice(0, 5)).toEqual(["stab", "item:minor_potion", null, null, "item:dish_feast"]);
  });

  it("den bedste kvalitet bruges først, og så den mindste stak", () => {
    const fine = { q: 2 as const, by: "Ask" };
    const bag = [{ id: "dish_feast", n: 1 }, null, { id: "dish_feast", n: 4, made: fine }, { id: "dish_feast", n: 2, made: fine }, { id: "potion", n: 1 }];
    expect(stackForBar(bag, "dish_feast")).toBe(3);
    expect(stackForBar(bag, "potion")).toBe(4);
    expect(stackForBar(bag, "minor_potion")).toBe(-1);
  });
});
