import { beforeAll, describe, expect, it } from "vitest";
import {
  CONTROL_REST_SECONDS, MINDS, MONSTERS, NO_ATTRIBUTES, SIM_DT, ZonePhysics, ZoneState, barks, emptyQuestLog, loadRapier, mindOf, starterInventory, terrainHeight,
  type CharacterModel, type CombatEvent, type HeavyEvent, type TacticEvent,
} from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";
import { assignSlots, ringSlots, wrap } from "./tactics";
import type { MonsterEntity } from "./MonsterEntity";

/** Monstrenes samarbejde (6.151) og bosskampen (6.152). */

let physics: ZonePhysics;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  physics = new ZonePhysics(await loadRapier());
});

const CAMP = { x: 0, z: 46 };

function setup(kinds: Array<[kind: string, dx: number, dz: number]>, model: CharacterModel = "knight", level = 15) {
  const combat: CombatEvent[] = [];
  const heavy: HeavyEvent[] = [];
  const tactic: TacticEvent[] = [];
  const said: string[] = [];
  let seed = 7;
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "start" }),
    {
      combat: (e) => combat.push(e), heavy: (e) => heavy.push(e), tactic: (e) => tactic.push(e), xp: () => {}, announce: (t) => said.push(t), inventory: () => {}, loot: () => {}, received: () => {},
      notice: () => {}, cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    kinds.map(([kind, dx, dz]) => ({ kind, x: CAMP.x + dx, z: CAMP.z + dz, rotY: 0 })),
    () => (seed = (seed * 16807) % 2147483647) / 2147483647,
  );
  const p = world.addPlayer(
    "p",
    { name: "p", model, level, xp: 0, inventory: starterInventory(model), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null },
    { x: CAMP.x, y: terrainHeight(CAMP.x, CAMP.z), z: CAMP.z, rotY: 0 },
  );
  p.state.maxHp = p.state.hp = 60_000;
  const mobs = [...world.monstersById.values()];
  for (const m of mobs) m.engage("p", 1);
  const until = (done: () => boolean, max = 30) => {
    for (let t = 0; t < max; t += SIM_DT) {
      if (done()) return true;
      world.tick();
    }
    return done();
  };
  const seconds = (s: number) => until(() => false, s);
  const at = (m: MonsterEntity) => Math.atan2(m.body.state.x - p.body.state.x, m.body.state.z - p.body.state.z);
  const far = (m: MonsterEntity) => Math.hypot(m.body.state.x - p.body.state.x, m.body.state.z - p.body.state.z);
  /** Den største vinkel mellem to af dem, set fra spilleren (grader). */
  const spread = (some = mobs) => Math.max(...some.flatMap((a) => some.map((b) => Math.abs(wrap(at(a) - at(b)))))) * (180 / Math.PI);
  return { world, p, mobs, combat, heavy, tactic, said, until, seconds, at, far, spread };
}

const row = (kind: string, n: number): Array<[string, number, number]> => Array.from({ length: n }, (_, i) => [kind, (i - (n - 1) / 2) * 1.5, 7]);

describe("forstand", () => {
  it("dyr, røvere og soldater tænker forskelligt", () => {
    expect(mindOf(MONSTERS.wild_boar!)).toBe("beast");
    expect(mindOf(MONSTERS.grey_wolf!)).toBe("pack");
    expect(mindOf(MONSTERS.zombie!)).toBe("mindless");
    expect(mindOf(MONSTERS.goblin!)).toBe("cunning");
    expect(mindOf(MONSTERS.orc_warrior!)).toBe("trained");
  });

  it("kun dem med forstand råber til hinanden", () => {
    expect(barks(MONSTERS.wild_boar!, "surround")).toEqual([]);
    expect(barks(MONSTERS.orc_warrior!, "surround").length).toBeGreaterThan(0);
  });

  it("alle formularer til gruppen kan afbrydes: de har casttid", () => {
    for (const m of Object.values(MONSTERS)) for (const s of m.traits?.support ?? []) expect(s.cast, `${m.kind} ${s.name}`).toBeGreaterThanOrEqual(1);
  });

  it("hver får den nærmeste plads, og ingen deler", () => {
    const slots = ringSlots(4);
    const given = assignSlots([0.1, 1.4, 3, -1.5], slots);
    expect(new Set(given).size).toBe(4);
    expect(Math.abs(wrap(given[2]! - Math.PI))).toBeLessThan(0.01);
  });
});

describe("opstilling", () => {
  it("tre orker omringer spilleren, men tre vildsvin kommer forfra", () => {
    const orcs = setup(row("orc_warrior", 3));
    orcs.seconds(9);
    expect(orcs.spread()).toBeGreaterThan(95);
    for (const m of orcs.mobs) expect(orcs.far(m)).toBeLessThan(4);
    expect(orcs.tactic.some((e) => e.p === "say")).toBe(true);

    const bears = setup(row("brown_bear", 3));
    bears.seconds(9);
    expect(bears.spread()).toBeLessThan(110);
    // Men de står ikke oven i hinanden.
    expect(bears.spread()).toBeGreaterThan(40);
  });

  it("i en ulveflok bider nogle, mens resten kredser og springer ind", () => {
    const t = setup(row("grey_wolf", 3));
    t.seconds(4);
    const waiting = () => t.mobs.filter((m) => t.world.tactics.planFor(m)?.press === false);
    expect(waiting()).toHaveLength(1);
    const first = waiting()[0]!;
    const turns = new Set<string>();
    t.until(() => (waiting().forEach((m) => turns.add(m.id)), false), 14);
    expect(turns.size).toBe(3);
    expect(turns.has(first.id)).toBe(true);
    for (const m of t.mobs) expect(t.combat.some((e) => e.s === m.id)).toBe(true);
  });

  it("i ryggen kan man ikke parere eller undvige", () => {
    const t = setup([["orc_warrior", 0, -2]]);
    t.p.character = { ...t.p.character, dodge: 0.6, parry: 0.4 };
    t.seconds(12);
    expect(t.combat.filter((e) => e.t === "p" && (e.k === "dodge" || e.k === "parry"))).toEqual([]);
    expect(t.combat.filter((e) => e.a === "attack" && e.k === "damage").length).toBeGreaterThan(2);
    t.combat.length = 0;
    t.p.body.applyState({ ...t.p.body.state, rotY: Math.PI });
    t.seconds(12);
    expect(t.combat.filter((e) => e.a === "attack" && e.k === "damage")).toEqual([]);
  });

  it("en magiker træder tilbage, når man står oven i ham", () => {
    const t = setup([["orc_shaman", 0, 3]]);
    expect(t.until(() => t.far(t.mobs[0]!) > 5.5, 5)).toBe(true);
  });
});

describe("støtte og kontrol", () => {
  it("sejdmanden heler den sårede, og helbredelsen kan afbrydes", () => {
    const run = (interrupt: boolean) => {
      const t = setup([["orc_warrior", 0, 3], ["orc_shaman", 0, 12]]);
      const [warrior, shaman] = t.mobs as [MonsterEntity, MonsterEntity];
      warrior.state.hp = Math.round(warrior.state.maxHp * 0.5);
      expect(t.until(() => t.tactic.some((e) => e.p === "cast" && e.kind === "heal"), 6)).toBe(true);
      if (interrupt) {
        t.p.body.setPosition(shaman.body.state.x, shaman.body.state.y, shaman.body.state.z - 1.5);
        t.p.state.resource = t.p.state.maxResource;
        expect(t.world.useAbility("p", "shield_bash", shaman.id)).toBeNull();
        expect(t.tactic.at(-1)).toMatchObject({ m: shaman.id, p: "stop", kind: "heal", by: "p" });
      }
      const from = t.tactic.length;
      t.seconds(2.6);
      return { t, healed: t.combat.some((e) => e.k === "heal" && e.t === warrior.id), from };
    };
    expect(run(false).healed).toBe(true);
    expect(run(true).healed).toBe(false);
  });

  it("en spiller kan holdes fast, men ikke igen lige bagefter", () => {
    const t = setup([["orc_shaman", -3, 11], ["orc_shaman", 3, 11], ["orc_shaman", 0, 13]]);
    const held: number[] = [];
    let was = false;
    t.until(() => {
      const now = t.p.statuses.rooted;
      if (now && !was) held.push(t.world.time);
      was = now;
      return false;
    }, 45);
    expect(held.length).toBeGreaterThan(1);
    for (let i = 1; i < held.length; i++) expect(held[i]! - held[i - 1]!).toBeGreaterThan(CONTROL_REST_SECONDS);
  });

  it("er man fastholdt, kan man ikke gå, men godt slå", () => {
    const t = setup([["orc_warrior", 0, 2]]);
    t.p.statuses.apply("rooted", t.world.time, "x", 0, 5);
    expect(t.p.statuses.moveScale).toBe(0);
    expect(t.world.useAbility("p", "slash", t.mobs[0]!.id)).toBeNull();
    t.p.statuses.apply("stunned", t.world.time, "x", 0, 2);
    t.seconds(1.5);
    expect(t.world.useAbility("p", "slash", t.mobs[0]!.id)).toBe("stunned");
  });

  it("er man tavs, kan man ikke kaste formularer", () => {
    const t = setup([["orc_warrior", 0, 6]], "mage");
    t.p.statuses.apply("silenced", t.world.time, "x", 0, 3);
    expect(t.world.useAbility("p", "firebolt", t.mobs[0]!.id)).toBe("silenced");
  });

  it("en såret goblin henter hjælp, og et vildsvin bliver stående", () => {
    const t = setup([["goblin", 0, 3], ["goblin", 0, 24]]);
    const [near, away] = t.mobs as [MonsterEntity, MonsterEntity];
    away.forget("p");
    away.ai = "idle";
    // Den anden ser ikke spilleren selv.
    t.seconds(1);
    expect(away.ai).toBe("idle");
    near.state.hp = Math.floor(near.state.maxHp * 0.2);
    expect(t.until(() => away.ai === "chase", 8)).toBe(true);
    expect(MINDS[mindOf(MONSTERS.wild_boar!)].flees).toBe(false);
  });

  it("falder lederen, taber hans folk modet", () => {
    const t = setup([["orc_warlord", 0, 3], ["orc_warrior", 2, 4]]);
    const [boss, warrior] = t.mobs as [MonsterEntity, MonsterEntity];
    t.seconds(1);
    boss.state.hp = 1;
    t.p.state.resource = t.p.state.maxResource;
    t.until(() => (t.world.useAbility("p", "slash", boss.id), !boss.alive), 10);
    expect(boss.alive).toBe(false);
    expect(warrior.statuses.has("daunted")).toBe(true);
  });
});

describe("stormløb", () => {
  it("vildsvinet varsler en bane og løber den igennem", () => {
    const t = setup([["wild_boar", 0, 9]]);
    const boar = t.mobs[0]!;
    expect(t.until(() => t.heavy.length > 0, 3)).toBe(true);
    expect(t.heavy[0]!.start).toMatchObject({ name: "Stormløb", charge: true, width: 2 });
    const from = boar.body.state.z;
    t.p.body.setPosition(CAMP.x + 4, terrainHeight(CAMP.x + 4, CAMP.z), CAMP.z);
    t.until(() => t.heavy.length > 1, 3);
    expect(t.heavy[1]).toMatchObject({ p: "hit", miss: true });
    t.seconds(0.8);
    expect(from - boar.body.state.z).toBeGreaterThan(9);
    expect(boar.statuses.has("exposed")).toBe(true);
  });
});

describe("Grashk som boss", () => {
  it("råber, tilkalder orker og bliver vild til sidst", () => {
    const t = setup([["orc_warlord", 0, 3]]);
    const boss = t.mobs[0]!;
    t.seconds(0.5);
    expect(t.said).toHaveLength(1);
    boss.state.hp = Math.floor(boss.state.maxHp * 0.65);
    t.seconds(0.5);
    expect(t.world.summonsAlive(boss)).toBe(2);
    boss.state.hp = Math.floor(boss.state.maxHp * 0.4);
    t.seconds(0.5);
    expect(t.world.summonsAlive(boss)).toBe(3);
    boss.state.hp = Math.floor(boss.state.maxHp * 0.18);
    t.seconds(0.5);
    expect(boss.statuses.has("madness")).toBe(true);
    expect(t.until(() => t.heavy.some((e) => e.start?.name === "Bjergets fald"), 15)).toBe(true);
  });

  it("knækker, når bjælken er tom, og får den tilbage bagefter", () => {
    const t = setup([["orc_warlord", 0, 3]]);
    const boss = t.mobs[0]!;
    const { share, seconds } = MONSTERS.orc_warlord!.traits!.poise!;
    boss.takeDamage(Math.round(boss.state.maxHp * share * 0.5), "p", t.world.time);
    expect(boss.state.poise).toBeCloseTo(50, -1);
    boss.takeDamage(Math.round(boss.state.maxHp * share * 0.6), "p", t.world.time);
    t.seconds(0.2);
    expect(t.tactic.some((e) => e.p === "break" && e.d === seconds)).toBe(true);
    expect(boss.statuses.stunned).toBe(true);
    // Mens han er blottet, slider man ikke på den næste.
    boss.takeDamage(200, "p", t.world.time);
    t.seconds(seconds);
    expect(boss.statuses.stunned).toBe(false);
    expect(boss.state.poise).toBe(100);
  });
});
