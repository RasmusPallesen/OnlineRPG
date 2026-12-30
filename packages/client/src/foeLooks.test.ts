import { describe, expect, it } from "vitest";
import { MONSTERS } from "@onlinerpg/shared";
import { foePerson } from "./foeLooks";
import { GEAR, type GearSlot } from "./human/gear";

const CLASSES = ["knight", "barbarian", "rogue", "mage", "priest", undefined] as const;
const KINDS = ["crow_smuggler", "vagabond", "vagabond_woman", "forgotten_prisoner"];
const everyone = KINDS.flatMap((kind) => CLASSES.flatMap((cls) => Array.from({ length: 60 }, (_, i) => foePerson(MONSTERS[kind]!, `m${i}`, cls))));

describe("fjendernes tøj", () => {
  it("alle stykker findes, og ingen går i en rustning, de ikke bærer", () => {
    for (const { clothes } of everyone)
      for (const [slot, worn] of Object.entries(clothes)) {
        expect(GEAR[slot as GearSlot], slot).toHaveProperty(worn.style);
        expect(worn.style).not.toMatch(/plade|ring|hjelm|pig/);
      }
  });

  it("samme id giver samme tøj, og en lejr er blandet", () => {
    const camp = Array.from({ length: 8 }, (_, i) => JSON.stringify(foePerson(MONSTERS.crow_smuggler!, `m${i}`, "rogue").clothes));
    expect(JSON.stringify(foePerson(MONSTERS.crow_smuggler!, "m0", "rogue").clothes)).toBe(camp[0]);
    expect(new Set(camp).size).toBeGreaterThan(5);
  });
});
