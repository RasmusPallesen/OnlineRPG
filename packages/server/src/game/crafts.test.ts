import { beforeAll, describe, expect, it } from "vitest";
import {
  BENCH_RECIPES, FLODDAL, ITEMS, MATERIALS, SILVER, MATERIAL_IDS, NO_ATTRIBUTES, SIM_DT, WORKSHOPS, ZONES, ZonePhysics, ZoneState, benchCost, emptyQuestLog, loadRapier, plantsAround, sanitizeInventory, sanitizeSkills, sellPrice, starterInventory, workshopOf,
  type BenchCraft, type CharacterModel, type CombatEvent, type MonsterSpawnPoint, type WorkSnapshot,
} from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  physics = new ZonePhysics(await loadRapier(), ZONES.valley);
});

/** En åben eng langt fra byen. */
const FIELD = { x: 500, z: 100 };
const spawn = (kind: string): MonsterSpawnPoint[] => [{ kind, ...FIELD, rotY: 0 } as MonsterSpawnPoint];

function setup(model: CharacterModel = "knight", level = 20, random: () => number = () => 0.5, spawns: MonsterSpawnPoint[] = []) {
  const notices: string[] = [];
  const lines: string[] = [];
  const works: (WorkSnapshot | null)[] = [];
  const combat: CombatEvent[] = [];
  const nothing = () => {};
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "valley" }),
    {
      combat: (e) => combat.push(e), xp: nothing, announce: nothing, inventory: nothing, loot: nothing, received: nothing, cast: nothing, chat: (_ids, text) => lines.push(text),
      notice: (_id, text) => notices.push(text), quests: nothing, attributes: nothing, factions: nothing, transfer: nothing,
      work: (_id, w) => works.push(w), workEvent: nothing,
    },
    spawns,
    random,
  );
  const join = (id: string) => {
    const q = world.addPlayer(id, { name: id === "a" ? "Asta" : "Bo", model, level, xp: 0, inventory: starterInventory(model), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null, respawnPoint: null }, null);
    q.lastCombatAt = -100;
    return q;
  };
  const p = join("a");
  const wait = (s: number) => {
    for (let i = 0; i < s / SIM_DT; i++) world.tick();
  };
  const stand = (at: { x: number; z: number }, who = p) => {
    who.body.setPosition(at.x, physics.heightAt(at.x, at.z) + 0.05, at.z);
    who.syncFromBody();
  };
  const go = (a: unknown) => {
    wait(1.6);
    world.crafting.action("a", a);
  };
  const at = (craft: BenchCraft) => {
    const w = workshopOf(craft)!;
    stand({ x: w.x + 1.5, z: w.z + 1.5 });
  };
  const rich = () => {
    for (const id of MATERIAL_IDS) p.inventory.pouch[id] = 60;
  };
  /** Gør et arbejde færdigt med de greb, der må bruges lige nu. */
  const finish = (choose: (acts: { id: string; aim?: boolean }[], step: number, w: WorkSnapshot) => [string, number[]?]) => {
    for (let i = 0; i < 60; i++) {
      const w = works.at(-1);
      if (!w || w.result) return w?.result;
      const [act, aim] = choose(w.bench!.acts, i, w);
      go({ op: "act", act, aim });
    }
    throw new Error(`arbejdet blev aldrig færdigt: ${JSON.stringify(works.at(-1)?.bench?.acts)} ${notices.at(-1)}`);
  };
  const foe = () => [...world.monstersById.values()][0]!;
  const hit = (ability = "slash") => {
    const m = foe();
    stand({ x: m.body.state.x - 1.6, z: m.body.state.z });
    p.body.state.rotY = Math.PI / 2;
    p.syncFromBody();
    p.cooldowns.clear();
    p.gcdUntil = 0;
    p.state.resource = p.state.maxResource;
    return world.useAbility("a", ability, m.id);
  };
  const use = (i: number) => {
    const n = notices.length;
    world.inventoryAction("a", { op: "use", i });
    return notices[n];
  };
  return { world, p, foe, hit, use, join, wait, stand, go, at, rich, finish, notices, lines, works, combat };
}
const cycle = (acts: { id: string; aim?: boolean }[], step: number): [string, number[]?] => {
  const a = acts[step % acts.length]!;
  return [a.id, a.aim ? [(step * 3) % 10, (step * 5) % 7] : undefined];
};

describe("arbejdsbordene", () => {
  it("alle opskrifter kan begyndes og gøres færdige, og kassen med materialer går op", () => {
    for (const recipe of BENCH_RECIPES) {
      const s = setup("knight", 25);
      s.world.crafting.setLevel("a", recipe.craft, 25, 3);
      s.rich();
      s.p.inventory.bag[5] = { id: "steel_sword", n: 1 };
      s.at(recipe.craft);
      s.go({ op: "begin", craft: recipe.craft, recipe: recipe.id, ...(recipe.bases[0] ? { base: recipe.bases[0] } : {}), target: 5, rune: { when: "hit", what: "ember", power: 1 }, ability: "slash", mod: "light" });
      expect(s.works.at(-1)?.bench?.recipe, `${recipe.craft}:${recipe.id} ${s.notices.at(-1)}`).toBeDefined();
      for (const id of Object.keys(recipe.extra)) expect(s.p.inventory.pouch[id as "thread"], recipe.id).toBeLessThan(60);
      expect(s.finish(cycle), recipe.id).toBeDefined();
      expect(s.p.skills.crafts![recipe.craft]!.xp).toBeGreaterThan(0);
    }
  }, 60_000);

  it("en rune og en sten bliver siddende på genstanden, også når den er gemt", () => {
    let i = 0;
    const s = setup("knight", 25, () => (i = (i * 7 + 3) % 97) / 97);
    s.world.crafting.setLevel("a", "runecraft", 25, 5);
    s.world.crafting.setLevel("a", "jewelcrafting", 25, 5);
    s.rich();
    s.p.inventory.bag[5] = { id: "steel_sword", n: 1 };
    s.at("runecraft");
    for (let n = 0; n < 8 && !s.p.inventory.bag[5]!.made?.rune; n++) {
      s.go({ op: "begin", craft: "runecraft", recipe: "rune", target: 5, rune: { when: "hit", what: "ember", power: 2 } });
      s.finish((acts, step) => [acts.some((a) => a.id === "bind") && step > 4 ? "bind" : (["careful", "deep", "breathe"][step % 3] as string)]);
    }
    expect(s.p.inventory.bag[5]!.made?.rune).toMatchObject({ when: "hit", what: "ember", power: 2, by: "Asta" });
    s.at("jewelcrafting");
    for (let n = 0; n < 8 && !s.p.inventory.bag[5]!.made?.gem; n++) {
      s.go({ op: "begin", craft: "jewelcrafting", recipe: "inset", base: "garnet", target: 5 });
      s.finish((acts, step) => [step < 2 ? "fine" : step === 2 && acts.some((a) => a.id === "polish") ? "polish" : "done"]);
    }
    expect(s.p.inventory.bag[5]!.made?.gem?.id).toBe("garnet");
    const saved = sanitizeInventory(JSON.parse(JSON.stringify(s.p.inventory)), "knight");
    expect(saved.bag[5]).toEqual(JSON.parse(JSON.stringify(s.p.inventory.bag[5])));
  }, 30_000);

  it("kræver det rigtige sted, niveau og gyldige valg", () => {
    const s = setup();
    s.rich();
    s.at("tailoring");
    s.go({ op: "begin", craft: "woodworking", recipe: "haft", base: "pine" });
    expect(s.notices.at(-1)).toContain("Hallas høvlebænk");
    s.go({ op: "begin", craft: "tailoring", recipe: "pack", base: "linen" });
    expect(s.notices.at(-1)).toContain("kræver skrædderi");
    for (const bad of [{ craft: "tailoring", recipe: "gloves", base: "iron" }, { craft: "tailoring", recipe: "__proto__", base: "linen" }, { craft: "mining", recipe: "gloves" }, { craft: "constructor" }]) s.go({ op: "begin", ...bad });
    expect(s.works).toHaveLength(0);
    s.at("runecraft");
    s.world.crafting.setLevel("a", "runecraft", 20, 3);
    s.go({ op: "begin", craft: "runecraft", recipe: "rune", target: 5, rune: { when: "hit", what: "ember", power: 1 } });
    expect(s.notices.at(-1)).toContain("Læg det udstyr");
    s.p.inventory.bag[5] = { id: "steel_sword", n: 1 };
    s.go({ op: "begin", craft: "runecraft", recipe: "rune", target: 5, rune: { when: "hit", what: "ember", power: 3 } });
    expect(s.notices.at(-1)).toContain("sjældent grundstof");
    expect(s.p.inventory.pouch.ink).toBe(60);
  });
});

describe("sankning og bytte fra fjender", () => {
  it("man sanker en urt og et træ, og de skal gro igen", () => {
    const s = setup();
    for (const kind of ["herbs", "trees"] as const) {
      const plant = [0, 80, 160, 240, 320].flatMap((d) => plantsAround({ x: FLODDAL.x + d, z: FLODDAL.z + 150 }, kind, 1)).find((q) => q.level === 1 && plantsAround(q, "herbs", 1).concat(plantsAround(q, "trees", 1)).every((o) => o.key === q.key || Math.hypot(o.x - q.x, o.z - q.z) > 7))!;
      expect(plant, kind).toBeDefined();
      s.stand({ x: plant.x + 0.8, z: plant.z });
      s.go({ op: "gather" });
      expect(s.works.at(-1)?.gather, s.notices.at(-1)).toBeDefined();
      s.wait(3);
      expect(s.works.at(-1)).toBeNull();
      const n = s.p.inventory.pouch[plant.yields]!;
      expect(n).toBeGreaterThan(0);
      s.go({ op: "gather" });
      s.wait(3);
      expect(s.p.inventory.pouch[plant.yields]).toBe(n);
    }
  });

  it("et nedlagt dyr giver materialer, og skrammel kan skilles ad", () => {
    const s = setup("knight", 12, () => 0, spawn("stag"));
    const stag = s.foe();
    stag.takeDamage(stag.state.hp - 1, "a", s.world.time);
    expect(s.hit()).toBeNull();
    expect(stag.alive).toBe(false);
    expect(s.p.inventory.pouch.hide).toBeGreaterThan(0);
    expect(s.p.inventory.pouch.wild_heart).toBe(1);
    s.p.inventory.bag[6] = { id: "spider_silk", n: 3 };
    s.go({ op: "salvage", i: 6 });
    expect(s.p.inventory.bag[6]).toBeNull();
    expect(s.p.inventory.pouch.silk).toBe(3);
  });
});

describe("mad, bryg og runer i brug", () => {
  it("mad og bryg giver stats et stykke tid, og de overlever at blive gemt", () => {
    const s = setup();
    const before = s.p.stats.health;
    s.p.inventory.bag[5] = { id: "dish_porridge", n: 2, made: { q: 3, by: "Asta" } };
    expect(s.use(5)).toBeUndefined();
    expect(s.p.stats.health).toBeGreaterThan(before);
    expect(s.p.inventory.bag[5]!.n).toBe(1);
    expect(sanitizeSkills(JSON.parse(JSON.stringify(s.p.skills))).tonics?.food?.id).toBe("dish_porridge");
    s.p.skills.tonics!.food!.until = Date.now() - 1;
    s.wait(1.5);
    expect(s.p.stats.health).toBe(before);
    expect(s.notices.at(-1)).toContain("virker ikke længere");
    s.p.lastCombatAt = s.world.time;
    expect(s.use(5)).toContain("kamp");
  });

  it("en rune slår til i kamp, men ikke hele tiden", () => {
    const s = setup("knight", 20, () => 0.1, spawn("grey_bear"));
    s.p.inventory.made.mainHand = { q: 1, by: "", rune: { when: "hit", what: "ember", power: 2, wild: 0, q: 2, by: "Asta" } };
    s.p.applyEquipment();
    expect(s.p.runes).toHaveLength(1);
    expect(s.hit()).toBeNull();
    expect(s.combat.filter((e) => e.a === "rune")).toHaveLength(1);
    expect(s.combat.find((e) => e.a === "rune")!.v).toBeGreaterThan(5);
    s.wait(1);
    expect(s.combat.filter((e) => e.a === "rune").length).toBe(1);
  });

  it("en omskrevet evne koster mindre, og den kan glemmes igen", () => {
    const s = setup("mage", 20);
    s.stand(FLODDAL);
    const cost = () => {
      s.p.state.resource = s.p.state.maxResource;
      s.world.useAbility("a", "arcane_intellect", "");
      const used = s.p.state.maxResource - s.p.state.resource;
      s.p.cooldowns.clear();
      s.wait(1.6);
      return used;
    };
    const normal = cost();
    expect(normal).toBeGreaterThan(0);
    s.p.skills.formulas = { arcane_intellect: { mod: "light", q: 2, wild: 0 } };
    expect(cost()).toBeLessThan(normal);
    s.go({ op: "forget", ability: "arcane_intellect" });
    expect(s.p.skills.formulas).toEqual({});
  });
});

describe("handel og quests", () => {
  it("ingen køber en vare hos en mester og sælger det færdige med gevinst", () => {
    expect(WORKSHOPS).toHaveLength(7);
    for (const r of BENCH_RECIPES) {
      for (const base of r.bases.length ? r.bases : [null]) {
        const cost = Object.entries(benchCost(r, base));
        if (!r.item || !cost.every(([id]) => MATERIALS[id as "thread"].price)) continue;
        const paid = cost.reduce((n, [id, k]) => n + MATERIALS[id as "thread"].price! * k!, 0);
        expect(sellPrice(ITEMS[r.item]!.value, 60) * r.count, `${r.id} ${base}`).toBeLessThanOrEqual(paid * SILVER);
      }
    }
  });

  it("en mester tager materialet og betaler med materialer", () => {
    const s = setup();
    s.p.quests.accept("fag_skind", 20);
    s.p.inventory.pouch.hide = 6;
    const w = workshopOf("tailoring")!;
    s.stand({ x: w.x, z: w.z });
    s.world.questAction("a", { op: "turnIn", q: "fag_skind", npc: "hedvig" });
    expect(s.p.inventory.pouch).toMatchObject({ hide: 2, linen: 5, thread: 4 });
  });
});
