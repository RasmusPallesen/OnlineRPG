import { describe, expect, it } from "vitest";
import { sanitizeAppearance } from "../appearance";
import type { CharacterModel } from "../constants";
import { foeAppearance, foeSex, isHumanFoe } from "./foePeople";
import { MONSTERS, monsterModelFor } from "./monsters";

const ids = Array.from({ length: 600 }, (_, i) => `m${i + 1}`);
const smuggler = MONSTERS.crow_smuggler!;
const men = (cls: CharacterModel) => ids.filter((id) => foeSex(smuggler, id, cls) === "male").length / ids.length;
const height = (cls: CharacterModel, sex: string) => {
  const all = ids.map((id) => foeAppearance(smuggler, id, cls)).filter((a) => a.sex === sex);
  return all.reduce((n, a) => n + a.shape.height!, 0) / all.length;
};

describe("menneskelige fjender", () => {
  it("kun rigtige mennesker er med", () => {
    for (const kind of ["crow_smuggler", "vagabond", "vagabond_woman", "forgotten_prisoner", "road_sellsword"]) expect(isHumanFoe(MONSTERS[kind]!), kind).toBe(true);
    for (const kind of ["skeleton_mage", "frostalf_mage", "vampire_thrall", "zombie"]) expect(isHumanFoe(MONSTERS[kind]!), kind).toBe(false);
  });

  it("samme id giver samme person, og naboer er forskellige", () => {
    expect(foeAppearance(smuggler, "m7", "rogue")).toEqual(foeAppearance(smuggler, "m7", "rogue"));
    const camp = ids.slice(0, 60).map((id) => JSON.stringify(foeAppearance(smuggler, id, "rogue")));
    expect(new Set(camp).size).toBe(60);
  });

  it("er altid et gyldigt udseende", () => {
    for (const cls of ["knight", "barbarian", "rogue", "mage", "priest", undefined] as const)
      for (const id of ids.slice(0, 80)) {
        const a = foeAppearance(MONSTERS.forgotten_prisoner!, id, cls), clean = sanitizeAppearance(a)!;
        expect({ ...a, shape: { ...a.shape, ...clean.shape } }).toEqual({ ...clean, shape: a.shape });
      }
  });

  it("klassen påvirker køn og størrelse", () => {
    expect(men("barbarian")).toBeGreaterThan(0.72);
    expect(men("barbarian")).toBeGreaterThan(men("rogue") + 0.15);
    expect(men("priest")).toBeLessThan(0.45);
    for (const sex of ["male", "female"]) {
      expect(height("barbarian", sex)).toBeGreaterThan(height("knight", sex) + 0.05);
      expect(height("knight", sex)).toBeGreaterThan(height("rogue", sex) + 0.05);
    }
  });

  it("navnet bestemmer kønnet, når arten kun har ét", () => {
    for (const id of ids.slice(0, 50)) {
      expect(foeSex(MONSTERS.vagabond!, id, "priest")).toBe("male");
      expect(foeSex(MONSTERS.vagabond_woman!, id, "barbarian")).toBe("female");
      expect(foeSex(MONSTERS.rare_crow_smuggler!, id, "rogue")).toBe("male");
    }
  });

  it("modellen (og dermed stemmen) følger kønnet", () => {
    for (const id of ids.slice(0, 50)) expect(monsterModelFor(smuggler, id, "knight")).toBe(`human_${foeSex(smuggler, id, "knight")}`);
  });
});
