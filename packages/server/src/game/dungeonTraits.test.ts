import { beforeAll, describe, expect, it } from "vitest";
import {
  MONSTERS,
  NO_ATTRIBUTES,
  SIM_DT,
  ZonePhysics,
  ZoneState,
  emptyQuestLog,
  loadRapier,
  starterInventory,
  terrainHeight,
  type MonsterSpawnPoint,
  ZONES,
  NavGrid,
} from "@onlinerpg/shared";
import { MemoryStore } from "../data/memoryStore";
import { WorldService, chooseWorldSession } from "./WorldService";
import { setWorldTally } from "./worldTally";
import { ZoneWorld } from "./ZoneWorld";
import type { MonsterEntity } from "./MonsterEntity";

/** Fangekælderens særlige evner (6.99): sover skjult, kædetræk, Stamfaderens faser og natten. */

let physics: ZonePhysics;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  physics = new ZonePhysics(await loadRapier());
});

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const CAMP = { x: 0, z: 46 };

function setup(points: Array<Omit<MonsterSpawnPoint, "rotY">>, playerAt: { x: number; z: number }) {
  const said: string[] = [];
  const notices: string[] = [];
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "start" }),
    {
      combat: () => {}, xp: () => {}, announce: (t) => said.push(t), inventory: () => {}, loot: () => {}, received: () => {},
      notice: (_id, t) => notices.push(t), cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    points.map((p) => ({ ...p, rotY: 0 })),
    seeded(11),
  );
  const p = world.addPlayer(
    "p",
    { name: "p", model: "knight", level: 25, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null },
    { x: playerAt.x, y: terrainHeight(playerAt.x, playerAt.z), z: playerAt.z, rotY: 0 },
  );
  // Spilleren skal overleve kampene i testen.
  p.state.maxHp = 1_000_000;
  p.state.hp = 1_000_000;
  const seconds = (s: number) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) world.tick();
  };
  const moveTo = (x: number, z: number) => p.body.setPosition(x, terrainHeight(x, z) + 0.05, z);
  const of = (kind: string) => [...world.monstersById.values()].filter((m) => m.spawn.kind === kind || m.def.kind === kind);
  return { world, p, seconds, moveTo, of, said, notices };
}

const dist = (m: MonsterEntity, p: { body: { state: { x: number; z: number } } }) =>
  Math.hypot(m.body.state.x - p.body.state.x, m.body.state.z - p.body.state.z);

describe("fangekælderens særlige evner (6.99)", () => {
  it("slægtens ridder sover skjult og kan ikke rammes, til man står tæt på", () => {
    const t = setup([{ kind: "kin_knight", ...CAMP }], { x: CAMP.x, z: CAMP.z + 6 });
    const knight = t.of("kin_knight")[0]!;
    t.seconds(1);
    expect(knight.state.hidden).toBe(true);
    expect(knight.evading).toBe(true);
    expect(knight.ai).toBe("idle");
    t.moveTo(CAMP.x, CAMP.z + 2);
    t.seconds(0.5);
    expect(knight.state.hidden).toBe(false);
    expect(knight.ai).toBe("chase");
  });

  it("Jomfruen råber, når hun springer ud", () => {
    const t = setup([{ kind: "iron_maiden", ...CAMP }], { x: CAMP.x, z: CAMP.z + 2 });
    t.seconds(0.2);
    expect(t.of("iron_maiden")[0]!.state.hidden).toBe(false);
    expect(t.said.some((s) => s.includes("jernjomfru"))).toBe(true);
  });

  it("Fangevogteren trækker et mål på afstand hen foran sig og holder det fast", () => {
    const t = setup([{ kind: "the_warden", ...CAMP }], { x: CAMP.x, z: CAMP.z + 10 });
    const warden = t.of("the_warden")[0]!;
    t.seconds(0.3);
    expect(dist(warden, t.p)).toBeLessThan(3);
    expect(t.p.statuses.rooted).toBe(true);
    expect(t.notices.some((n) => n.includes("kæde"))).toBe(true);
  });

  it("Stamfaderen vækker ridderne, opløses i en sværm og koger til sidst over", () => {
    const t = setup(
      [
        { kind: "progenitor", ...CAMP },
        { kind: "kin_knight", x: CAMP.x - 7, z: CAMP.z - 4 },
        { kind: "kin_knight", x: CAMP.x + 7, z: CAMP.z - 4 },
      ],
      { x: CAMP.x, z: CAMP.z + 10 },
    );
    const boss = t.of("progenitor")[0]!;
    t.seconds(0.3);
    // Fase 1: ridderne vågner og går efter spilleren.
    expect(boss.ai).toBe("chase");
    for (const k of t.of("kin_knight")) {
      expect(k.state.hidden).toBe(false);
      expect(k.ai).toBe("chase");
    }
    // Fase 2: under 60 % opløses han, og seks flagermus kommer.
    boss.state.hp = Math.round(boss.state.maxHp * 0.55);
    t.seconds(0.2);
    expect(boss.state.hidden).toBe(true);
    expect(boss.evading).toBe(true);
    const bats = t.of("blood_bat");
    expect(bats).toHaveLength(6);
    expect(bats.every((b) => b.summonedBy === boss)).toBe(true);
    // Når sværmen er død, samler han sig igen nær sin plads.
    for (const b of bats) b.takeDamage(100_000, "p", t.world.time);
    t.seconds(0.2);
    expect(boss.state.hidden).toBe(false);
    expect(Math.hypot(boss.body.state.x - CAMP.x, boss.body.state.z - CAMP.z)).toBeLessThanOrEqual(8.5);
    // Fase 3: under 30 % får han Det gamle blod, og tågen rammer den, der står tæt på.
    boss.state.hp = Math.round(boss.state.maxHp * 0.25);
    t.moveTo(boss.body.state.x, boss.body.state.z + 2);
    t.seconds(1.2);
    expect(boss.statuses.has("old_blood")).toBe(true);
    expect(t.p.statuses.has("blood_mist")).toBe(true);
  });

  it("giver Stamfaderen op, forsvinder sværmen, og faserne begynder forfra", () => {
    const t = setup([{ kind: "progenitor", ...CAMP }], { x: CAMP.x, z: CAMP.z + 10 });
    const boss = t.of("progenitor")[0]!;
    t.seconds(0.3);
    boss.state.hp = Math.round(boss.state.maxHp * 0.55);
    t.seconds(0.2);
    expect(t.of("blood_bat").filter((b) => b.alive)).toHaveLength(6);
    t.world.removePlayer("p");
    t.seconds(0.5);
    expect(t.of("blood_bat")).toHaveLength(0);
    expect(boss.phase).toBe(-1);
    expect(boss.state.hidden).toBe(false);
  });

  it("Stamfaderen ligger kun i sarkofagen om natten", () => {
    const t = setup([{ kind: "progenitor", ...CAMP }], { x: CAMP.x + 60, z: CAMP.z });
    let night = false;
    t.world.isNight = () => night;
    t.seconds(6);
    expect(t.of("progenitor")).toHaveLength(0);
    night = true;
    t.seconds(6);
    expect(t.of("progenitor")).toHaveLength(1);
    expect(t.said.some((s) => s.includes("sarkofag"))).toBe(true);
  });

  it("evnerne står i data", () => {
    expect(MONSTERS.progenitor!.traits?.phases?.map((p) => p.at)).toEqual([1, 0.6, 0.3]);
    expect(MONSTERS[MONSTERS.progenitor!.traits!.phases![1]!.summon!.kind]).toBeDefined();
    expect(MONSTERS.the_warden!.traits?.pull).toBeDefined();
  });
});

describe("fangekælderen uden spillere (6.100)", () => {
  it("monstrene vandrer ikke ind i murene, og de glemte fanger lades i fred af hoffet og slægten", async () => {
    const store = new MemoryStore();
    setWorldTally(await WorldService.open(store, await chooseWorldSession(store, "new")));
    const zone = ZONES.castle_dungeon;
    const world = new ZoneWorld(
      new ZonePhysics(await loadRapier(), zone),
      new ZoneState({ zoneId: zone.id }),
      {
        combat: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {},
        notice: () => {}, cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
      },
      undefined,
      seeded(5),
    );
    // Uden spillere: kun vandring og fraktionskrigen mellem hoffet og slægten.
    for (let i = 0; i < Math.round(45 / SIM_DT); i++) world.tick();
    const nav = new NavGrid(zone.layout(), zone);
    // Et monster, der skubber mod en mur, står inde i murens luft (blokerede celler) til alle sider.
    const stuck = [...world.monstersById.values()].filter((m) => {
      if (!m.alive || m.hidden) return false;
      const { x, z } = m.body.state;
      return [[0, 0.35], [0.35, 0], [0, -0.35], [-0.35, 0]].every(([dx, dz]) => nav.isBlocked(x + dx!, z + dz!));
    });
    expect(stuck.map((m) => `${m.spawn.kind} (${m.body.state.x.toFixed(1)}, ${m.body.state.z.toFixed(1)})`)).toEqual([]);
    const prisoners = [...world.monstersById.values()].filter((m) => m.spawn.kind === "forgotten_prisoner");
    expect(prisoners.length).toBeGreaterThan(0);
    expect(prisoners.every((m) => m.alive && m.state.hp === m.state.maxHp)).toBe(true);
    world.dispose();
  }, 60_000);
});
