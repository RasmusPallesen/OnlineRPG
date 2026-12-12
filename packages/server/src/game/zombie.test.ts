import { beforeAll, describe, expect, it } from "vitest";
import {
  MONSTERS,
  NO_ATTRIBUTES,
  SIM_DT,
  STATUSES,
  ZonePhysics,
  ZoneState,
  emptyQuestLog,
  loadRapier,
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

describe("zombien", () => {
  it("findes som almindeligt monster med fast, lav fart og en pest-status", () => {
    const z = MONSTERS.zombie!;
    expect(z.level).toBe(4);
    expect(z.elite).toBeFalsy();
    expect(z.rare).toBeFalsy();
    expect(z.speed).toBeLessThan(1);
    expect(z.onHit?.status).toBe("plague");
    expect(STATUSES.plague.harmful).toBe(true);
    expect(z.maxHp).toBeGreaterThan(MONSTERS.skeleton_minion!.maxHp);
  });

  it("er langsommere end et skelet, når den forfølger en spiller", () => {
    const t = setup(["zombie", "skeleton_warrior"]);
    // Begge står samme afstand fra spilleren (zombien ved x 0, skeletkrigeren ved x 20 → flyt spilleren imellem er ikke nødvendigt: mål tilbagelagt vej).
    const [zombie, skeleton] = t.mobs;
    zombie!.engage("p", 10);
    skeleton!.engage("p", 10);
    const z0 = { x: zombie!.body.state.x, z: zombie!.body.state.z };
    const s0 = { x: skeleton!.body.state.x, z: skeleton!.body.state.z };
    t.seconds(1.5);
    const zd = Math.hypot(zombie!.body.state.x - z0.x, zombie!.body.state.z - z0.z);
    const sd = Math.hypot(skeleton!.body.state.x - s0.x, skeleton!.body.state.z - s0.z);
    expect(sd).toBeGreaterThan(0);
    expect(zd).toBeLessThan(sd);
  });

  it("et ramt angreb kan give pest, som sænker spillerens skade og fart", () => {
    const t = setup(["zombie"]);
    const zombie = t.mobs[0]!;
    const def = MONSTERS.zombie!;
    const original = def.onHit;
    def.onHit = { status: "plague", chance: 1 };
    try {
      expect(t.p.statuses.speed).toBe(1);
      // Gentag, til et angreb rammer (spilleren kan undvige).
      for (let i = 0; i < 40 && t.p.statuses.speed === 1; i++) t.world.monsterAttack(zombie, t.p);
      expect(t.p.statuses.speed).toBeLessThan(1);
      expect(t.p.statuses.dealt).toBeLessThan(1);
      expect(t.p.state.statuses).toContain("plague");
    } finally {
      def.onHit = original;
    }
  });

  it("uden chance rammer angrebet uden at give pest", () => {
    const t = setup(["zombie"]);
    const def = MONSTERS.zombie!;
    const original = def.onHit;
    def.onHit = { status: "plague", chance: 0 };
    try {
      for (let i = 0; i < 20; i++) t.world.monsterAttack(t.mobs[0]!, t.p);
      expect(t.p.statuses.speed).toBe(1);
    } finally {
      def.onHit = original;
    }
  });
});
