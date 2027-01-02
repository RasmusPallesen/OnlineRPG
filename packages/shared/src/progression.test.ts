import { describe, expect, it } from "vitest";
import { sanitizeContent, defaultContent, type RawContent } from "./content";
import { Inventory, starterInventory } from "./items/inventory";
import { rollLoot } from "./items/loot";
import { QuestLog } from "./npc/questLog";
import { npcAvailable, NPCS } from "./npc/npcs";
import { GATES, describeRequirement, meets, nearestGate, unmet, type Progress } from "./progression";

const progress = (p: Partial<{ level: number; done: string[]; keys: string[] }> = {}): Progress => ({
  level: p.level ?? 1,
  questDone: (q) => (p.done ?? []).includes(q),
  hasKey: (k) => (p.keys ?? []).includes(k),
  standing: () => 0,
});

describe("krav", () => {
  it("alle krav skal være opfyldt", () => {
    const reqs = GATES.crypt_entrance!.requires;
    expect(meets(reqs, progress({ level: 5 }))).toBe(false);
    expect(unmet(reqs, progress({ level: 5 })).map((r) => r.type)).toEqual(["key"]);
    expect(meets(reqs, progress({ level: 4, keys: ["crypt_key"] }))).toBe(true);
  });

  it("beskriver krav på dansk", () => {
    expect(describeRequirement({ type: "key", item: "crypt_key" })).toBe("Nøgle: Kryptnøgle");
    expect(describeRequirement({ type: "level", level: 4 })).toBe("Niveau 4");
    expect(describeRequirement({ type: "quest", quest: "captains_key" })).toBe("Quest: Kaptajnens nøgle");
  });

  it("finder porten tæt på", () => {
    expect(nearestGate({ x: -34, z: -36 })?.id).toBe("crypt_entrance");
    expect(nearestGate({ x: 0, z: 0 })).toBeUndefined();
  });
});

describe("nøglering", () => {
  it("nøgler lægges på ringen og fylder intet i tasken", () => {
    const inv = new Inventory(starterInventory("knight"), "knight");
    const bagBefore = JSON.stringify(inv.bag);
    expect(inv.add("crypt_key", 1)).toBe(0);
    expect(inv.add("crypt_key", 1)).toBe(0);
    expect(inv.keys).toEqual(["crypt_key"]);
    expect(JSON.stringify(inv.bag)).toBe(bagBefore);
    expect(inv.hasKey("crypt_key")).toBe(true);
  });

  it("nøgler kommer med, når tasken er fuld, og overlever gemning", () => {
    const inv = new Inventory(starterInventory("mage"), "mage");
    for (let i = 0; i < inv.bag.length; i++) inv.bag[i] ??= { id: "bone", n: 1 };
    expect(inv.fits([{ id: "crypt_key", n: 1 }])).toBe(true);
    inv.add("kings_seal", 1);
    const copy = new Inventory(JSON.parse(JSON.stringify(inv.toJSON())), "mage");
    expect(copy.keys).toEqual(["kings_seal"]);
  });

  it("ugyldige nøgler i en gemt figur fjernes", () => {
    const data = { ...starterInventory("rogue"), keys: ["crypt_key", "bone", "findes_ikke", "crypt_key"] };
    expect(new Inventory(data, "rogue").keys).toEqual(["crypt_key"]);
  });
});

describe("quests, NPC'er og bytte med krav", () => {
  const items = { count: () => 0 };

  it("en quest kan kræve en nøgle", () => {
    const log = new QuestLog({ active: {}, done: ["skeleton_plague", "dark_magic", "captains_key"] });
    expect(log.status("crypt_cleansing", 5, items)).toBe("locked");
    expect(log.status("crypt_cleansing", 5, items, (k) => k === "crypt_key")).toBe("available");
  });

  it("en NPC dukker først op, når kravet er opfyldt", () => {
    const eira = NPCS.eira!;
    expect(npcAvailable(eira, progress())).toBe(false);
    expect(npcAvailable(eira, progress({ done: ["crypt_cleansing"] }))).toBe(true);
    expect(npcAvailable(NPCS.ingrid!, progress())).toBe(true);
  });

  it("en linje i byttet kan kræve en quest", () => {
    const always = () => 0;
    const without = rollLoot("skeleton_king", "knight", always, progress());
    expect(without.items.map((s) => s.id)).not.toContain("bone_plate");
    const withQuest = rollLoot("skeleton_king", "knight", always, progress({ done: ["crypt_cleansing"] }));
    expect(withQuest.items.map((s) => s.id)).toContain("bone_plate_plate");
    // Uden fremskridt (fx ældre kald) springes krævede linjer over.
    expect(rollLoot("skeleton_king", "knight", always).items.map((s) => s.id)).not.toContain("bone_plate");
  });
});

describe("indhold med krav", () => {
  const raw = (): RawContent => JSON.parse(JSON.stringify(defaultContent())) as RawContent;

  it("ugyldige krav fjerner kun rækken", () => {
    const r = raw();
    (r.gates[0] as { requires: unknown }).requires = [{ type: "key", item: "bone" }];
    (r.npcs.find((n) => (n as { id: string }).id === "eira") as { requires: unknown }).requires = [{ type: "hat" }];
    const { content, warnings } = sanitizeContent(r);
    expect(content.gates.map((g) => g.id)).not.toContain("crypt_entrance");
    expect(content.npcs.some((n) => n.id === "eira")).toBe(false);
    expect(warnings.length).toBeGreaterThanOrEqual(2);
  });

  it("en quest kan ikke kræve en quest, der står efter den", () => {
    const r = raw();
    const quest = r.quests.find((q) => (q as { id: string }).id === "bones_for_the_forge") as { requirements: unknown };
    quest.requirements = [{ type: "quest", quest: "kings_end" }];
    const { content } = sanitizeContent(r);
    expect(content.quests.some((q) => q.id === "bones_for_the_forge")).toBe(false);
  });
});
