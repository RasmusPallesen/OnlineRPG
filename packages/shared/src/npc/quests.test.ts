import { describe, expect, it } from "vitest";
import { ITEMS } from "../items/items";
import { MONSTERS } from "../combat/monsters";
import { NPCS } from "./npcs";
import { QUESTS, rewardItems } from "./quests";
import { QuestLog, sanitizeQuestLog } from "./questLog";

describe("quests", () => {
  it("alle quests peger på NPC'er, monstre og genstande, der findes", () => {
    for (const q of Object.values(QUESTS)) {
      expect(NPCS[q.giver]).toBeDefined();
      if (q.requires) expect(QUESTS[q.requires]).toBeDefined();
      for (const o of q.objectives) {
        if (o.type === "kill") expect(MONSTERS[o.monster]).toBeDefined();
        else if (o.type === "collect") expect(ITEMS[o.item]).toBeDefined();
      }
      for (const model of ["knight", "barbarian", "mage", "rogue"] as const) {
        for (const s of rewardItems(q.rewards, model)) expect(ITEMS[s.id]).toBeDefined();
      }
    }
    for (const npc of Object.values(NPCS)) for (const id of npc.shop ?? []) expect(ITEMS[id]).toBeDefined();
  });

  it("en gemt questlog renses for ukendte quests og umulige tal", () => {
    const log = sanitizeQuestLog({
      active: { dark_magic: [99, 7], findes_ikke: [1], skeleton_plague: ["x"] },
      done: ["skeleton_plague", "skeleton_plague", "findes_ikke"],
    });
    expect(log).toEqual({ active: { dark_magic: [3, 0] }, done: ["skeleton_plague"] });
    expect(sanitizeQuestLog(null)).toEqual({ active: {}, done: [] });
  });

  it("collect-mål tælles i tasken, kill-mål i loggen", () => {
    const log = new QuestLog({ active: {}, done: ["skeleton_plague"] });
    const items = { n: 0, count: (id: string) => (id === "dark_crystal" ? items.n : 0) };
    expect(log.status("dark_magic", 3, items)).toBe("locked");
    expect(log.status("dark_magic", 4, items)).toBe("available");
    expect(log.accept("dark_magic", 4)).toBeNull();
    for (let i = 0; i < 5; i++) log.onKill("skeleton_mage");
    items.n = 2;
    expect(log.progress("dark_magic", items)).toEqual([3, 2]);
    expect(log.status("dark_magic", 4, items)).toBe("active");
    items.n = 6;
    expect(log.status("dark_magic", 4, items)).toBe("ready");
  });
});
