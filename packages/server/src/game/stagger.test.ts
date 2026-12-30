import { beforeAll, describe, expect, it } from "vitest";
import {
  ABILITIES, ITEMS, NO_ATTRIBUTES, SIM_DT, STAGGER_REST_SECONDS, STAGGER_SECONDS, ZonePhysics, ZoneState, emptyQuestLog, loadRapier, monsterStaggerChance, staggerChance,
  starterInventory, terrainHeight, type CharacterModel, type CombatEvent, type HeavyEvent, type SpecId, type TacticEvent,
} from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

/** Stagger (6.157): tunge slag får målet til at vakle et øjeblik, men aldrig to gange i træk. */

let physics: ZonePhysics;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  physics = new ZonePhysics(await loadRapier());
});

const CAMP = { x: 0, z: 46 };
const TWO_HANDED = Object.values(ITEMS).find((i) => i.twoHanded && i.slot === "mainHand" && /sword|axe/.test(i.id))!.id;

/** `luck` er det næste terningkast: 0 rammer altid, og 0,99 aldrig. */
function setup(kind: string, model: CharacterModel = "barbarian", spec: SpecId | null = "beast") {
  const combat: CombatEvent[] = [];
  const heavy: HeavyEvent[] = [];
  const tactic: TacticEvent[] = [];
  const dice = { luck: 0.99 };
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "start" }),
    {
      combat: (e) => combat.push(e), heavy: (e) => heavy.push(e), tactic: (e) => tactic.push(e), xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {},
      notice: () => {}, cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    [{ kind, ...CAMP, rotY: 0 }],
    () => dice.luck,
  );
  const p = world.addPlayer(
    "p",
    { name: "p", model, level: 20, xp: 0, inventory: starterInventory(model), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec, actionBar: null },
    { x: CAMP.x, y: terrainHeight(CAMP.x, CAMP.z + 2), z: CAMP.z + 2, rotY: Math.PI },
  );
  p.state.maxHp = p.state.hp = 1_000_000;
  const m = [...world.monstersById.values()][0]!;
  m.state.maxHp = m.state.hp = 1_000_000;
  m.engage("p", 1);
  const seconds = (s: number, each?: () => void) => {
    for (let t = 0; t < s; t += SIM_DT) world.tick(), each?.();
  };
  const use = (id: string) => {
    p.state.resource = p.state.maxResource;
    return world.useAbility("p", id, m.id);
  };
  const staggers = (target: string) => combat.filter((e) => e.g && e.t === target);
  return { world, p, m, combat, heavy, tactic, dice, seconds, use, staggers };
}

describe("chancen", () => {
  it("følger våbnet, ryggen og evnen", () => {
    expect(staggerChance(TWO_HANDED, null, false)).toBeGreaterThan(staggerChance("steel_sword", null, false));
    expect(staggerChance("steel_sword", null, true)).toBeCloseTo(2 * staggerChance("steel_sword", null, false));
    expect(staggerChance("steel_sword", ABILITIES.killing_blow, false)).toBe(1);
    // Et slag, der selv bedøver, og bare næver gør det ikke.
    expect(staggerChance("steel_sword", ABILITIES.shield_bash, true)).toBe(0);
    expect(staggerChance("", null, true)).toBe(0);
    expect(monsterStaggerChance("steel_sword", false, true)).toBe(0);
    expect(monsterStaggerChance(TWO_HANDED, false, false)).toBeGreaterThan(0);
  });
});

describe("monstre vakler", () => {
  it("af et tungt slag, og så står de fast i en pause, uanset hvor mange slag der falder", () => {
    const t = setup("skeleton_warrior");
    t.dice.luck = 0;
    expect(t.use("killing_blow")).toBeNull();
    expect(t.staggers(t.m.id)).toHaveLength(1);
    expect(t.m.statuses.has("staggered")).toBe(true);
    const at = { ...t.m.body.state };
    t.seconds(STAGGER_SECONDS - 0.1);
    expect(Math.hypot(t.m.body.state.x - at.x, t.m.body.state.z - at.z)).toBeLessThan(0.05);
    expect(t.combat.some((e) => e.s === t.m.id)).toBe(false);
    // Et helt minut med held i hvert eneste slag: der er altid mindst pausen imellem.
    const times: number[] = [];
    let was = true;
    t.seconds(60, () => {
      t.use("axe_chop");
      t.use("killing_blow");
      const now = t.m.statuses.has("staggered");
      if (now && !was) times.push(t.world.time);
      was = now;
    });
    expect(times.length).toBeGreaterThan(3);
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(STAGGER_SECONDS + STAGGER_REST_SECONDS - 0.05);
  });

  it("en shaman, der vakler, mister sin formular", () => {
    const t = setup("orc_shaman");
    for (let i = 0; i < 900 && !t.m.casting; i++) t.world.tick();
    expect(t.m.casting).not.toBeNull();
    t.p.body.setPosition(t.m.body.state.x, terrainHeight(t.m.body.state.x, t.m.body.state.z + 2) + 0.05, t.m.body.state.z + 2);
    t.p.statuses.clear();
    t.dice.luck = 0;
    expect(t.use("killing_blow")).toBeNull();
    expect(t.m.casting).toBeNull();
    expect(t.tactic.some((e) => e.p === "stop" && e.by === "p")).toBe(true);
    expect(t.m.statuses.has("staggered")).toBe(true);
  });

  it("en boss med knæk-bjælke står fast, men mister af den", () => {
    const t = setup("orc_warlord");
    const before = t.m.poise;
    expect(t.use("killing_blow")).toBeNull();
    expect(t.staggers(t.m.id)).toHaveLength(0);
    expect(before - t.m.poise).toBeGreaterThan(0.09);
  });
});

describe("spilleren vakler", () => {
  it("af et tungt slag, han ikke kom væk fra, og er derefter fri for mere", () => {
    const t = setup("orc_warlord");
    for (let i = 0; i < 1200 && !t.heavy.some((e) => e.p === "hit"); i++) t.world.tick();
    const [hit] = t.staggers("p");
    expect(hit?.h).toBe("Kløver");
    expect(t.p.statuses.has("staggered")).toBe(true);
    expect(t.world.useAbility("p", "axe_chop", t.m.id)).toBe("stunned");
    t.seconds(STAGGER_SECONDS + 0.1);
    expect(t.p.statuses.stunned).toBe(false);
    // Alle slag har held, og alligevel går der mindst pausen, før den næste kommer.
    t.dice.luck = 0.05;
    const n = t.staggers("p").length;
    t.seconds(STAGGER_REST_SECONDS - 0.3);
    expect(t.staggers("p")).toHaveLength(n);
  });

  it("ikke bag Skjoldmur", () => {
    const t = setup("orc_warlord", "knight", null);
    for (let i = 0; i < 1200 && !t.m.heavy; i++) t.world.tick();
    expect(t.use("shield_wall")).toBeNull();
    for (let i = 0; i < 1200 && !t.heavy.some((e) => e.p === "hit"); i++) t.world.tick();
    expect(t.combat.some((e) => e.h)).toBe(true);
    expect(t.staggers("p")).toHaveLength(0);
  });
});
