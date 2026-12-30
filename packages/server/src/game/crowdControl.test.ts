import { beforeAll, describe, expect, it } from "vitest";
import {
  KOS_BELOW,
  MONSTERS,
  NO_ATTRIBUTES,
  SIM_DT,
  ZonePhysics,
  ZoneState,
  emptyQuestLog,
  loadRapier,
  starterInventory,
  terrainHeight,
  type CharacterModel,
  type CombatEvent,
  type MonsterKind,
} from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  physics = new ZonePhysics(await loadRapier());
});

/** Fast tilfældighed, så testene ikke afhænger af terningkast. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const CAMP = { x: 0, z: 46 };
const at = (dx: number, dz: number) => {
  const x = CAMP.x + dx;
  const z = CAMP.z + dz;
  return { x, y: terrainHeight(x, z), z, rotY: 0 };
};

function setup(monsters: Array<{ kind: MonsterKind; dx: number; dz: number }>) {
  const combat: CombatEvent[] = [];
  const chat: string[] = [];
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "start" }),
    {
      combat: (e) => combat.push(e), xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {},
      notice: () => {}, cast: () => {}, chat: (_ids, t) => chat.push(t), quests: () => {}, attributes: () => {}, factions: () => {},
      transfer: () => {},
    },
    monsters.map((m) => ({ kind: m.kind, x: CAMP.x + m.dx, z: CAMP.z + m.dz, rotY: 0 })),
    seeded(7),
  );
  const seconds = (s: number) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) world.tick();
  };
  const player = (model: CharacterModel, level: number, dz = 0) =>
    world.addPlayer("p", { name: "p", model, level, xp: 0, inventory: starterInventory(model), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null }, at(0, dz));
  const mobs = () => [...world.monstersById.values()];
  return { world, combat, chat, seconds, player, mobs };
}

describe("social aggro", () => {
  it("naboer af samme fraktion kommer til hjælp, men ikke dem, der er langt væk eller af en anden fraktion", () => {
    const t = setup([
      { kind: "skeleton_minion", dx: 0, dz: 0 },
      { kind: "skeleton_minion", dx: 8, dz: 0 },
      { kind: "skeleton_minion", dx: 40, dz: 0 },
      { kind: "skeleton_knight", dx: -8, dz: 0 },
    ]);
    t.player("mage", 3, 14);
    const [a, near, far, other] = t.mobs();
    expect(t.world.useAbility("p", "firebolt", a!.id)).toBeNull();
    t.seconds(0.2);
    expect(a!.ai).toBe("chase");
    expect(near!.ai).toBe("chase");
    expect(near!.aggro.has("p")).toBe(true);
    expect(far!.ai).toBe("idle");
    expect(other!.ai).toBe("idle");
  });

  it("monstre ignorerer en spiller, de er venlige med (men forsvarer sig, når de angribes)", () => {
    const t = setup([{ kind: "skeleton_minion", dx: 0, dz: 0 }]);
    const p = t.player("mage", 3, 4);
    p.standings.kryptens_dode = KOS_BELOW + 50;
    t.seconds(2);
    expect(t.mobs()[0]!.ai).toBe("idle");
    expect(t.world.useAbility("p", "firebolt", t.mobs()[0]!.id)).toBeNull();
    t.seconds(0.2);
    expect(t.mobs()[0]!.ai).toBe("chase");
  });
});

describe("faktioner", () => {
  it("et drab forringer anseelsen hos monstrets fraktion og forbedrer den hos dens fjender", () => {
    const t = setup([{ kind: "skeleton_minion", dx: 0, dz: 0 }]);
    const p = t.player("knight", 5, 2);
    const before = { ...p.standings };
    for (let i = 0; i < 60 && t.mobs()[0]!.alive; i++) {
      t.world.useAbility("p", "slash", t.mobs()[0]!.id);
      t.seconds(1);
    }
    expect(t.mobs()[0]!.alive).toBe(false);
    expect(p.standings.kryptens_dode).toBe(before.kryptens_dode - 10);
    expect(p.standings.lindevang).toBeGreaterThan(before.lindevang);
    expect(p.standings.askefyrstens_horde).toBe(before.askefyrstens_horde);
    expect(t.chat.join(" ")).toContain("Kryptens døde");
  });
});

describe("crowd control", () => {
  it("hypnose holder et monster i ro, indtil det tager skade", () => {
    const t = setup([{ kind: "skeleton_warrior", dx: 0, dz: 0 }]);
    t.player("mage", 7, 6);
    const m = t.mobs()[0]!;
    expect(t.world.useAbility("p", "hypnosis", m.id)).toBeNull();
    t.seconds(2);
    expect(m.statuses.has("mesmerized")).toBe(true);
    const start = { x: m.body.state.x, z: m.body.state.z };
    t.combat.length = 0;
    t.seconds(5);
    expect(Math.hypot(m.body.state.x - start.x, m.body.state.z - start.z)).toBeLessThan(0.5);
    expect(t.combat.some((e) => e.s === m.id && e.k === "damage")).toBe(false);
    m.takeDamage(3, "p", t.world.time);
    expect(m.statuses.has("mesmerized")).toBe(false);
  });

  it("skræk får monstret til at flygte, rodfæstelse holder det på stedet, og eliter modstår", () => {
    const t = setup([
      { kind: "skeleton_warrior", dx: 0, dz: 0 },
      { kind: "skeleton_captain", dx: 13, dz: 8 },
    ]);
    t.player("priest", 15, 8);
    const [m, boss] = t.mobs();
    const p = t.world.playersById.get("p")!;
    const gap = () => Math.hypot(m!.body.state.x - p.body.state.x, m!.body.state.z - p.body.state.z);
    t.seconds(3);
    const d0 = gap();
    expect(t.world.useAbility("p", "turn_undead", m!.id)).toBeNull();
    t.seconds(3);
    expect(m!.statuses.feared).toBe(true);
    expect(gap()).toBeGreaterThan(d0 + 4);
    t.seconds(6);
    expect(m!.statuses.feared).toBe(false);

    t.seconds(12);
    // Kaptajnen render frit rundt og kan stå bag noget, så præsten går hen til ham, fra en ny side hver gang.
    let cast: string | null = "sight";
    for (let i = 0; i < 8 && cast !== null; i++) {
      const b = boss!.body.state;
      const [x, z] = [b.x + 3 * Math.cos((i * Math.PI) / 4), b.z + 3 * Math.sin((i * Math.PI) / 4)];
      p.body.setPosition(x, terrainHeight(x, z) + 0.05, z);
      cast = t.world.useAbility("p", "turn_undead", boss!.id);
    }
    expect(cast).toBeNull();
    expect(t.combat.some((e) => e.t === boss!.id && e.k === "resist")).toBe(true);
    expect(boss!.statuses.feared).toBe(false);
    expect(MONSTERS.skeleton_captain!.elite).toBe(true);
  });

  it("rodfæstelse binder et monster, og kvælertag gør en skytte tavs", () => {
    const t = setup([{ kind: "skeleton_warrior", dx: 0, dz: 0 }]);
    t.player("mage", 9, 12);
    const m = t.mobs()[0]!;
    expect(t.world.useAbility("p", "entangle", m.id)).toBeNull();
    t.seconds(0.2);
    expect(m.statuses.rooted).toBe(true);
    const x = m.body.state.z;
    t.seconds(4);
    expect(Math.abs(m.body.state.z - x)).toBeLessThan(0.5);

    const u = setup([{ kind: "skeleton_rogue", dx: 0, dz: 0 }]);
    u.world.addPlayer("p", { name: "p", model: "rogue", level: 7, xp: 0, inventory: starterInventory("rogue"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null }, at(0, 2.5));
    const r = u.mobs()[0]!;
    expect(u.world.useAbility("p", "garrote", r.id)).toBeNull();
    u.seconds(0.2);
    expect(r.statuses.silenced).toBe(true);
    // Tavs skytte kan ikke skyde: spilleren går væk, så den ikke slår med hænderne.
    u.world.playersById.get("p")!.body.setPosition(at(0, 9).x, at(0, 9).y, at(0, 9).z);
    u.combat.length = 0;
    u.seconds(5);
    expect(u.combat.some((e) => e.s === r.id)).toBe(false);
  });
});
