import { ITEMS } from "@onlinerpg/shared";
import { describe, expect, it } from "vitest";
import { GEAR, type GearSlot } from "./gear";
import { wornGear } from "./wear";

describe("spillets genstande på en konfigureret figur", () => {
  it("alt synligt udstyr har en stil, der findes", () => {
    const slots = Object.keys(GEAR) as GearSlot[];
    let seen = 0;
    for (const item of Object.values(ITEMS)) {
      const slot = slots.find((s) => s === item.slot);
      if (!slot) continue;
      const { gear, hat } = wornGear({ [slot]: item.id });
      expect(gear[slot], item.id).toBeDefined();
      if (!hat) expect(Object.keys(GEAR[slot]), item.id).toContain(gear[slot]!.style);
      seen++;
    }
    expect(seen).toBeGreaterThan(40);
  });
  it("våben hører ikke til tøjet", () => {
    expect(wornGear({ mainHand: "worn_sword", offHand: "wooden_shield", head: "knight_helmet" })).toEqual({ gear: { head: { style: "ridderhjelm" } }, hat: false });
  });
  it("tomme og ukendte pladser giver intet", () => {
    expect(wornGear({ chest: "", legs: "findes_ikke" })).toEqual({ gear: {}, hat: false });
  });
});
