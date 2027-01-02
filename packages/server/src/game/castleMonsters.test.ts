import { beforeAll, describe, expect, it } from "vitest";
import {
  MONSTERS,
  NO_ATTRIBUTES,
  SIM_DT,
  STATUSES,
  ZonePhysics,
  ZoneState,
  emptyQuestLog,
  ferocity,
  loadRapier,
  overpowers,
  starterInventory,
  terrainHeight,
  type MonsterKind,
} from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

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

function setup(kinds: MonsterKind[]) {
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "start" }),
    {
      combat: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {},
      notice: () => {}, cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    kinds.map((kind, i) => ({ kind, x: CAMP.x + i * 20, z: CAMP.z, rotY: 0 })),
    seeded(7),
  );
  const p = world.addPlayer(
    "p",
    { name: "p", model: "knight", level: 20, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null },
    { x: CAMP.x, y: terrainHeight(CAMP.x, CAMP.z + 5), z: CAMP.z + 5, rotY: 0 },
  );
  const seconds = (s: number) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) world.tick();
  };
  return { world, p, seconds, mobs: [...world.monstersById.values()] };
}

describe("slottets væsner", () => {
  it("de fem familier findes i hoffets fraktion på de rette niveauer", () => {
    const kinds = ["vampire_thrall", "vampire_bride", "vampire_alchemist", "vampire_guard", "vampire_librarian", "gargoyle", "werewolf", "bat", "giant_bat", "spider", "spider_weaver"];
    for (const k of kinds) {
      const m = MONSTERS[k]!;
      expect(m, k).toBeDefined();
      expect(m.faction, k).toBe("vampyrhoffet");
      expect(m.level, k).toBeGreaterThanOrEqual(14);
      expect(m.level, k).toBeLessThanOrEqual(16);
    }
    expect(MONSTERS.vampire_librarian!.elite).toBe(true);
    expect(MONSTERS.gargoyle!.speed).toBeLessThan(1);
    expect(MONSTERS.gargoyle!.maxHp).toBeGreaterThan(MONSTERS.werewolf!.maxHp);
  });

  it("blodsug helbreder monstret for en andel af skaden", () => {
    const t = setup(["vampire_thrall"]);
    const m = t.mobs[0]!;
    const def = MONSTERS.vampire_thrall!;
    const original = def.leech;
    def.leech = 1;
    try {
      m.state.hp = 10;
      for (let i = 0; i < 40 && m.state.hp === 10; i++) t.world.monsterAttack(m, t.p);
      expect(m.state.hp).toBeGreaterThan(10);
      expect(m.state.hp).toBeLessThanOrEqual(m.state.maxHp);
    } finally {
      def.leech = original;
    }
  });

  it("uden blodsug helbredes monstret ikke", () => {
    const t = setup(["werewolf"]);
    const m = t.mobs[0]!;
    m.state.hp = 10;
    for (let i = 0; i < 20; i++) t.world.monsterAttack(m, t.p);
    expect(m.state.hp).toBe(10);
  });

  it("blødning fra en varulv tikker og tager liv af spilleren, uden at rustning dæmper den", () => {
    const t = setup(["werewolf"]);
    const def = MONSTERS.werewolf!;
    const original = def.onHit;
    def.onHit = { status: "bleeding", chance: 1, duration: 10, value: 7 };
    try {
      for (let i = 0; i < 40 && !t.p.statuses.has("bleeding"); i++) t.world.monsterAttack(t.mobs[0]!, t.p);
      expect(t.p.statuses.has("bleeding")).toBe(true);
      // Fjern monstret, så blødningen er den eneste skadekilde. Livet fyldes igen af hvilen, så tikkene tælles i kampbeskederne.
      t.world.monstersById.clear();
      const hits: number[] = [];
      const events = (t.world as unknown as { events: { combat: (e: { a: string; v: number }) => void } }).events;
      events.combat = (e) => {
        if (e.a === "bleeding") hits.push(e.v);
      };
      t.seconds(6.5);
      // Blødningen følger slagets styrke mod netop denne spiller (6.199).
      const tick = Math.round(7 * ferocity(def) * overpowers(def, t.p.state.level));
      expect(hits).toEqual([tick, tick, tick]);
    } finally {
      def.onHit = original;
    }
  });

  it("gift uden skadeværdi gør ingen skade", () => {
    const t = setup(["spider"]);
    const def = MONSTERS.spider!;
    const original = def.onHit;
    def.onHit = { status: "poisoned", chance: 1, duration: 10 };
    try {
      for (let i = 0; i < 40 && !t.p.statuses.has("poisoned"); i++) t.world.monsterAttack(t.mobs[0]!, t.p);
      t.world.monstersById.clear();
      const hits: number[] = [];
      const events = (t.world as unknown as { events: { combat: (e: { a: string; v: number }) => void } }).events;
      events.combat = (e) => {
        if (e.a === "poisoned") hits.push(e.v);
      };
      t.seconds(5);
      expect(hits).toEqual([]);
    } finally {
      def.onHit = original;
    }
  });
});
