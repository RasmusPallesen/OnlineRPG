import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ABILITIES,
  GLOBAL_COOLDOWN,
  MONSTERS,
  MONSTER_CORPSE_SECONDS,
  MONSTER_RESPAWN_SECONDS,
  RESPAWN_DELAY_SECONDS,
  SIM_DT,
  ZonePhysics,
  ZoneState,
  loadRapier,
  terrainHeight,
  xpToNextLevel,
  type CombatEvent,
  type MonsterKind,
  type XpEvent,
} from "@onlinerpg/shared";
import { SPAWN_RADIUS, ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  physics = new ZonePhysics(await loadRapier());
});

/** Et fladt område nord for startpladsen (samme sted som lejren "nord"). */
const CAMP = { x: 0, z: 46 };
const at = (dx: number, dz: number) => {
  const x = CAMP.x + dx;
  const z = CAMP.z + dz;
  return { x, y: terrainHeight(x, z), z, rotY: 0 };
};

describe("ZoneWorld", () => {
  let world: ZoneWorld;
  let combat: CombatEvent[];
  let xp: Array<[string, XpEvent]>;
  let announcements: string[];

  const create = (kind: MonsterKind = "skeleton_minion") => {
    world?.dispose();
    combat = [];
    xp = [];
    announcements = [];
    world = new ZoneWorld(
      physics,
      new ZoneState({ zoneId: "test" }),
      {
        combat: (e) => combat.push(e),
        xp: (id, e) => xp.push([id, e]),
        announce: (t) => announcements.push(t),
      },
      [{ kind, x: CAMP.x, z: CAMP.z, rotY: 0 }],
      () => 0.5,
    );
    return world;
  };
  const seconds = (s: number) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) world.tick();
  };
  const monster = () => [...world.monstersById.values()][0]!;
  const addPlayer = (id: string, pos: ReturnType<typeof at>, level = 1, model: "knight" | "mage" = "knight") =>
    world.addPlayer(id, { name: id, model, level, xp: 0 }, pos);

  beforeEach(() => create());

  it("spawner monstre i state", () => {
    expect(world.state.monsters.size).toBe(1);
    const m = monster();
    expect(m.state).toMatchObject({ kind: "skeleton_minion", hp: MONSTERS.skeleton_minion.maxHp, dead: false });
  });

  it("et monster opdager en nær spiller, løber hen og angriber", () => {
    const p = addPlayer("a", at(6, 0));
    seconds(4);
    expect(monster().ai).toBe("chase");
    expect(monster().state.target).toBe("a");
    expect(combat.some((e) => e.s === monster().id && e.t === "a" && e.k === "damage")).toBe(true);
    expect(p.state.hp).toBeLessThan(p.state.maxHp);
  });

  it("ignorerer spillere uden for aggro-radius", () => {
    addPlayer("a", at(25, 0));
    seconds(3);
    expect(monster().ai).toBe("idle");
    expect(combat).toEqual([]);
  });

  it("afviser evner uden for rækkevidde, uden mål, i nedkøling og fra andre klasser", () => {
    addPlayer("a", at(20, 0));
    const id = monster().id;
    expect(world.useAbility("a", "slash", id)).toBe("range");
    expect(world.useAbility("a", "slash", "mob:findes-ikke")).toBe("target");
    expect(world.useAbility("a", "firebolt", id)).toBe("unknown");
    expect(world.useAbility("a", "second_wind", "")).toBeNull();
    // Den fælles nedkøling gælder alle evner.
    expect(world.useAbility("a", "slash", id)).toBe("cooldown");
  });

  it("dræber et monster, giver erfaring og genopliver det senere", () => {
    const p = addPlayer("a", at(0, 2.5));
    const m = monster();
    let guard = 0;
    while (m.alive && guard++ < 100) {
      expect(world.useAbility("a", "slash", m.id)).toBeNull();
      seconds(GLOBAL_COOLDOWN);
    }
    expect(m.alive).toBe(false);
    expect(m.state.dead).toBe(true);
    expect(combat.at(-1)).toMatchObject({ s: "a", t: m.id, kill: true });
    expect(xp).toEqual([["a", { gained: MONSTERS.skeleton_minion.xp, from: "Skeletlakaj" }]]);
    expect(p.state.xp).toBe(MONSTERS.skeleton_minion.xp);
    // Liget ligger lidt, forsvinder, og et nyt monster dukker op.
    expect(world.useAbility("a", "slash", m.id)).toBe("target");
    seconds(MONSTER_CORPSE_SECONDS + 0.1);
    expect(world.state.monsters.size).toBe(0);
    seconds(MONSTER_RESPAWN_SECONDS - MONSTER_CORPSE_SECONDS);
    expect(world.state.monsters.size).toBe(1);
    expect(monster().id).not.toBe(m.id);
  });

  it("stiger i niveau og får fulde livspoint", () => {
    const p = addPlayer("a", at(0, 2.5));
    p.state.xp = xpToNextLevel(1) - 1;
    p.state.hp = 10;
    const m = monster();
    m.state.hp = 1;
    expect(world.useAbility("a", "slash", m.id)).toBeNull();
    expect(p.state.level).toBe(2);
    expect(p.state.hp).toBe(p.state.maxHp);
    expect(p.state.maxHp).toBe(120);
    expect(xp[0]![1].levelUp).toBe(2);
    expect(announcements).toContain("a er nu niveau 2!");
  });

  it("en spiller kan dø og genopstå ved startpladsen", () => {
    const p = addPlayer("a", at(2, 0));
    p.state.hp = 1;
    for (let i = 0; i < 600 && !p.state.dead; i++) world.tick();
    expect(p.state.dead).toBe(true);
    expect(p.state.hp).toBe(0);
    expect(announcements).toContain("a blev dræbt af Skeletlakaj.");
    // Monstret mister interessen og går hjem.
    seconds(0.5);
    expect(monster().state.target).toBe("");
    // En død spiller kan hverken bruge evner eller bevæge sig.
    expect(world.useAbility("a", "second_wind", "")).toBe("dead");
    const before = { ...p.body.state };
    world.receiveInput("a", { inputs: [[1, 1, 0, 0, 0]] });
    seconds(0.1);
    expect(Math.hypot(p.body.state.x - before.x, p.body.state.z - before.z)).toBeLessThan(0.01);
    // Genopstå kræver lidt ventetid.
    expect(world.respawn("a")).toBe(false);
    seconds(RESPAWN_DELAY_SECONDS - 0.5);
    expect(world.respawn("a")).toBe(true);
    expect(p.state).toMatchObject({ dead: false, hp: p.state.maxHp });
    expect(Math.hypot(p.state.x, p.state.z)).toBeLessThanOrEqual(SPAWN_RADIUS + 0.01);
  });

  it("et monster der trækkes for langt væk, går hjem og bliver helbredt", () => {
    const p = addPlayer("a", at(0, 20), 1, "mage");
    const m = monster();
    expect(world.useAbility("a", "firebolt", m.id)).toBeNull();
    expect(m.ai).toBe("chase");
    expect(m.state.hp).toBeLessThan(m.state.maxHp);
    // Spilleren "teleporterer" langt væk; monstret følger efter, til snoren er strakt.
    p.body.setPosition(CAMP.x, terrainHeight(CAMP.x, CAMP.z - 60) + 0.1, CAMP.z - 60);
    seconds(12);
    expect(["return", "idle"]).toContain(m.ai);
    expect(m.state.hp).toBe(m.state.maxHp);
    expect(m.threat.size).toBe(0);
  });

  it("et monster der går hjem, kan ikke angribes", () => {
    addPlayer("a", at(0, 20), 1, "mage");
    const m = monster();
    m.ai = "return";
    expect(world.useAbility("a", "firebolt", m.id)).toBe("target");
  });

  it("helbredelse kan ikke gå over max", () => {
    const p = addPlayer("a", at(30, 0));
    p.state.hp = p.state.maxHp - 5;
    expect(world.useAbility("a", "second_wind", "")).toBeNull();
    expect(p.state.hp).toBe(p.state.maxHp);
    expect(combat.at(-1)).toMatchObject({ a: "second_wind", v: 5, k: "heal" });
    expect(ABILITIES.second_wind.cooldown).toBeGreaterThan(0);
  });

  it("en fjernet spiller glemmes af monstrene", () => {
    addPlayer("a", at(4, 0));
    seconds(1);
    expect(monster().threat.has("a")).toBe(true);
    world.removePlayer("a");
    expect(monster().threat.has("a")).toBe(false);
    expect(world.state.players.size).toBe(0);
  });
});
