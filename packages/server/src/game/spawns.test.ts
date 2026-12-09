import { beforeAll, describe, expect, it } from "vitest";
import { CHARACTER_MODELS, ITEMS, SIM_DT, VAGABOND_SPAWNS, ZONES, ZonePhysics, ZoneState, loadRapier, type SpawnRow } from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  physics = new ZonePhysics(await loadRapier(), ZONES.start);
});

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const row = (over: Partial<SpawnRow>): SpawnRow => ({
  id: "t", zone: "start", x: 0, z: 46, radius: 6, mode: "fixed", members: [{ kind: "skeleton_minion", count: 3 }], max: 3, jitter: 0, enabled: true, ...over,
});

function world(rows: SpawnRow[]) {
  const w = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "start" }),
    {
      combat: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, notice: () => {},
      cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    rows,
    seeded(3),
  );
  const seconds = (s: number) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) w.tick();
  };
  const kill = (n: number) => {
    for (const m of [...w.monstersById.values()].filter((x) => x.alive).slice(0, n)) m.takeDamage(99999, "x", w.time);
  };
  return { w, seconds, kill };
}

describe("spawn-rækker", () => {
  it("en gruppe holdes på sit antal, og hver række har sin egen respawn-tid", () => {
    const t = world([row({ id: "hurtig", respawn: 10 }), row({ id: "langsom", x: 30, respawn: 60 })]);
    expect(t.w.spawnStatus().map((s) => [s.id, s.alive, s.capacity])).toEqual([["hurtig", 3, 3], ["langsom", 3, 3]]);
    t.kill(6);
    t.seconds(1);
    const after = Object.fromEntries(t.w.spawnStatus().map((s) => [s.id, s]));
    expect(after.hurtig!.alive).toBe(0);
    expect(after.hurtig!.nextIn).toBeGreaterThan(8);
    t.seconds(12);
    const mid = Object.fromEntries(t.w.spawnStatus().map((s) => [s.id, s.alive]));
    expect(mid).toEqual({ hurtig: 3, langsom: 0 });
    t.seconds(50);
    expect(t.w.spawnStatus().every((s) => s.alive === s.capacity)).toBe(true);
  });

  it("jitter spreder respawn-tiderne i en gruppe", () => {
    const t = world([row({ respawn: 20, jitter: 0.5, members: [{ kind: "skeleton_minion", count: 6 }] })]);
    t.kill(6);
    t.seconds(1);
    const back: number[] = [];
    for (let s = 0; s < 40; s++) {
      const before = t.w.spawnStatus()[0]!.alive;
      t.seconds(1);
      const now = t.w.spawnStatus()[0]!.alive;
      for (let k = before; k < now; k++) back.push(s);
    }
    expect(back).toHaveLength(6);
    expect(Math.max(...back) - Math.min(...back)).toBeGreaterThanOrEqual(3);
    expect(Math.min(...back)).toBeGreaterThanOrEqual(9);
    expect(Math.max(...back)).toBeLessThanOrEqual(31);
  });

  it("en tilfældig række har højst `max` monstre og trækker arter efter vægt", () => {
    const t = world([row({ mode: "random", max: 4, members: [{ kind: "skeleton_minion", count: 9 }, { kind: "skeleton_warrior", count: 1 }], respawn: 5 })]);
    const counts = { skeleton_minion: 0, skeleton_warrior: 0 } as Record<string, number>;
    for (let round = 0; round < 25; round++) {
      expect(t.w.monstersById.size).toBeLessThanOrEqual(4 + 4); // levende + lig, der endnu ikke er ryddet
      expect(t.w.spawnStatus()[0]!.capacity).toBe(4);
      for (const m of t.w.monstersById.values()) if (m.alive) counts[m.state.kind] = (counts[m.state.kind] ?? 0) + 1;
      t.kill(4);
      t.seconds(6);
    }
    expect(counts.skeleton_minion!).toBeGreaterThan(counts.skeleton_warrior! * 3);
    expect(counts.skeleton_warrior!).toBeGreaterThan(0);
  });

  it("en enkelt monsterpunkt (uden række) opfører sig som før", () => {
    const w = new ZoneWorld(
      physics,
      new ZoneState({ zoneId: "start" }),
      { combat: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, notice: () => {}, cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {} },
      [{ kind: "skeleton_minion", x: 0, z: 46, rotY: 0 }],
    );
    expect(w.spawnStatus()).toHaveLength(1);
    expect(w.monstersById.size).toBe(1);
  });

  it("landstrygerne fødes som en tilfældig klasse med klassens angreb og udstyr", () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({ ...VAGABOND_SPAWNS[0]!, id: `l${i}`, x: -40 + (i % 6) * 3, z: 20 + Math.floor(i / 6) * 3 }));
    const t = world(rows);
    const monsters = [...t.w.monstersById.values()];
    expect(monsters).toHaveLength(30);
    const seen = new Set(monsters.map((m) => m.state.cls));
    for (const cls of seen) expect(CHARACTER_MODELS).toContain(cls);
    expect(seen.size).toBeGreaterThan(2);
    expect(new Set(monsters.map((m) => m.state.kind))).toEqual(new Set(["vagabond", "vagabond_woman"]));
    for (const m of monsters) {
      expect(m.state.level).toBe(10);
      const weapon = ITEMS[m.state.mainHand];
      expect(weapon?.classes ?? [m.state.cls]).toContain(m.state.cls);
      if (m.state.cls === "mage") expect(m.def.projectile).toBe("fire");
      if (m.state.cls === "knight") expect(m.def.attackRange).toBeLessThan(4);
    }
  });
});
