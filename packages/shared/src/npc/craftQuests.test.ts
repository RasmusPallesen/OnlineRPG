import { describe, expect, it } from "vitest";
import { MONSTERS } from "../combat/monsters";
import { BENCH_RECIPES, CRAFTS, CRAFT_IDS, MATERIALS, RARE_IDS, WORKSHOPS, benchTask, familyOf, harvest, plantsAround, workshopAt } from "../crafting";
import { createNavigation } from "../world/navgrid";
import { FLODDAL_SPAWN } from "../world/valley";
import { ZONES } from "../world/zones";
import { CRAFT_QUESTS } from "./craftQuests";
import { NPCS } from "./npcs";
import { MAX_ACTIVE_QUESTS, QuestLog, questKind } from "./questLog";
import { QUESTS } from "./quests";

const nav = createNavigation(ZONES.valley.layout(), ZONES.valley);

describe("fagenes mestre og quests", () => {
  it("hvert værksted har en mester lige ved siden af, og man kan gå hen til det", () => {
    for (const w of WORKSHOPS) {
      const m = NPCS[w.master]!;
      expect(m, w.master).toBeDefined();
      expect(Math.hypot(m.x - w.x, m.z - w.z), w.master).toBeLessThan(12);
      expect(Math.hypot(m.x - w.x, m.z - w.z), w.master).toBeGreaterThan(1.2);
      expect(workshopAt(w)?.shop.craft).toBe(w.craft);
      // Man skal kunne stå tæt nok på, og der skal være en vej dertil inde fra byen.
      const spots = Array.from({ length: 16 }, (_, i) => ({ x: w.x + Math.cos(i * 0.4) * 2, z: w.z + Math.sin(i * 0.4) * 2 })).filter((p) => !nav.isBlocked(p.x, p.z));
      expect(spots.length, w.craft).toBeGreaterThan(3);
      const d = Math.hypot(FLODDAL_SPAWN.x - w.x, FLODDAL_SPAWN.z - w.z);
      const from = d > 45 ? { x: w.x + ((FLODDAL_SPAWN.x - w.x) / d) * 45, z: w.z + ((FLODDAL_SPAWN.z - w.z) / d) * 45 } : FLODDAL_SPAWN;
      expect(nav.isBlocked(from.x, from.z) || spots.some((p) => nav.findPath(from, p) !== null), w.craft).toBe(true);
    }
    expect(new Set(WORKSHOPS.map((w) => w.craft)).size).toBe(CRAFT_IDS.length - 1);
  }, 60_000);

  it("hver quest kan klares, og jagten giver det sjældne, familien har", () => {
    for (const q of CRAFT_QUESTS) {
      expect(q.id.startsWith("fag_")).toBe(true);
      expect(NPCS[q.giver]?.zone, q.id).toBe("valley");
      if (q.requires) expect(QUESTS[q.requires]!.level, q.id).toBeLessThanOrEqual(q.level);
      for (const id of Object.keys(q.rewards.materials ?? {})) expect(MATERIALS[id as keyof typeof MATERIALS], `${q.id}: ${id}`).toBeDefined();
      for (const o of q.objectives) {
        if (o.type === "kill") expect(MONSTERS[o.monster]!.level - q.level, q.id).toBeLessThanOrEqual(1);
        if (o.type === "craft") {
          expect(CRAFTS[o.craft]).toBeDefined();
          const known = BENCH_RECIPES.filter((r) => r.craft === o.craft);
          if (o.recipe) expect(known.some((r) => r.id === o.recipe), q.id).toBe(true);
          // Alkymiens sværhed ligger i virkningen, ikke i opskriften.
          if (o.level && known.length > 1) expect(known.some((r) => benchTask(r, r.bases[0]) >= o.level!), q.id).toBe(true);
        }
      }
    }
    const given = new Set(CRAFT_QUESTS.flatMap((q) => Object.keys(q.rewards.materials ?? {})));
    expect(RARE_IDS.filter((id) => given.has(id)).length).toBeGreaterThanOrEqual(6);
  });

  it("råvaren til hver første quest kan hentes i Dalen", () => {
    const got = new Set<string>(["copper", "quartz"]); // fra årerne
    for (const m of Object.values(MONSTERS)) for (const id of Object.keys(harvest(m, m.level, () => 0).haul)) got.add(id);
    for (let i = 0; i < 40; i++) for (const kind of ["trees", "herbs"] as const) for (const p of plantsAround({ x: FLODDAL_SPAWN.x + (i % 7) * 60 - 180, z: FLODDAL_SPAWN.z + Math.floor(i / 7) * 60 - 180 }, kind, 1)) got.add(p.yields);
    for (const q of CRAFT_QUESTS) for (const o of q.objectives) if (o.type === "material") expect(got.has(o.material), `${q.id}: ${o.material}`).toBe(true);
    for (const m of Object.values(MONSTERS)) expect(familyOf(m), m.kind).toBeTruthy();
  });

  it("et håndværk tæller kun, når sværhed, opskrift og kvalitet er høj nok", () => {
    const log = new QuestLog({ active: {}, done: [] });
    for (const id of ["fag_malm", "fag_foerste_jern"]) log.done.add(id);
    expect(log.accept("fag_smedesvend", 10)).toBeNull();
    expect(log.onCraft("smithing", "sword", 12, 1)).toEqual([]);
    expect(log.onCraft("smithing", "sword", 3, 3)).toEqual([]);
    expect(log.onCraft("tailoring", "robe", 12, 3)).toEqual([]);
    expect(log.onCraft("smithing", "sword", 8, 2)).toEqual(["fag_smedesvend"]);
    expect(log.isComplete("fag_smedesvend", { count: () => 0 })).toBe(true);
  });

  it("materialer tælles i posen", () => {
    const log = new QuestLog({ active: {}, done: [] });
    log.accept("fag_skind", 5);
    expect(log.isComplete("fag_skind", { count: () => 0, material: () => 3 })).toBe(false);
    expect(log.isComplete("fag_skind", { count: () => 0, material: () => 4 })).toBe(true);
  });
});

describe("fagquests er deres egen slags", () => {
  const free = (kind: string) => Object.values(QUESTS).filter((q) => questKind(q.id) === kind);
  it("de to slags har hver deres pladser i questloggen", () => {
    const fill = (kind: string) => Object.fromEntries(free(kind).slice(0, MAX_ACTIVE_QUESTS).map((q) => [q.id, []]));
    const story = new QuestLog({ active: fill("story"), done: [] });
    expect(story.accept("fag_malm", 30)).toBeNull();
    expect(story.activeOf("craft")).toEqual(["fag_malm"]);
    expect(story.activeOf("story")).toHaveLength(MAX_ACTIVE_QUESTS);

    const craft = new QuestLog({ active: fill("craft"), done: [] });
    const first = free("story").find((q) => new QuestLog({ active: {}, done: [] }).accept(q.id, 30) === null)!;
    expect(craft.accept(first.id, 30)).toBeNull();
  });
  it("hver slags er fuld for sig og tælles for sig", () => {
    const crafts = free("craft");
    expect(crafts).toHaveLength(CRAFT_QUESTS.length);
    const roots = crafts.filter((q) => !q.requires);
    const others = crafts.filter((q) => q.requires).slice(0, MAX_ACTIVE_QUESTS);
    const log = new QuestLog({ active: Object.fromEntries(others.map((q) => [q.id, []])), done: [] });
    expect(log.accept(roots[0]!.id, 30)).toBe("full_craft");
    log.complete(others[0]!.id);
    expect(log.doneOf("craft")).toBe(1);
    expect(log.doneOf("story")).toBe(0);
    expect(log.accept(roots[0]!.id, 30)).toBeNull();
  });
});
