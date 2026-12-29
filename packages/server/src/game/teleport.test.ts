import { beforeAll, describe, expect, it } from "vitest";
import {
  CHARACTER,
  EMPTY_INPUT,
  FLODDAL,
  NO_ATTRIBUTES,
  SIM_DT,
  VALLEY_LAKE,
  ZONES,
  ZonePhysics,
  ZoneState,
  emptyQuestLog,
  loadRapier,
  parseChat,
  starterInventory,
  type ZoneId,
} from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

let zones: Partial<Record<ZoneId, ZonePhysics>>;
beforeAll(async () => {
  const rapier = await loadRapier();
  zones = { start: new ZonePhysics(rapier), valley: new ZonePhysics(rapier, ZONES.valley) };
});

function setup(zone: "start" | "valley", spawns: ConstructorParameters<typeof ZoneWorld>[3] = []) {
  const physics = zones[zone]!;
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: zone }),
    {
      combat: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {},
      notice: () => {}, cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    spawns,
    () => 0.5,
  );
  const p = world.addPlayer(
    "p",
    { name: "p", model: "knight", level: 20, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null },
    null,
  );
  /** Lader figuren stå stille i nogle sekunder. */
  const stand = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / SIM_DT); i++) p.body.step(EMPTY_INPUT);
  };
  return { world, physics, p, stand };
}

describe("/gå x z", () => {
  it("koordinater kan skrives på flere måder, og zoner virker som før", () => {
    const to = { kind: "teleport", x: 1811, z: -123.5 };
    for (const text of ["/gå 1811 -123.5", "/gå 1811,-123.5", "/gå (1811, -123.5)", "/gå x 1811 z -123.5", "/gå x=1811, z=-123.5", "/tp 1811 -123.5"]) expect(parseChat(text), text).toEqual(to);
    expect(parseChat("/gå floddal")).toEqual({ kind: "goto", zone: "valley" });
    expect(parseChat("/gå")).toEqual({ kind: "goto", zone: null });
    for (const text of ["/gå 50", "/gå 1 2 3", "/gå 10,5 20", "/gå 5 nord"]) expect(parseChat(text).kind, text).toBe("error");
  });

  it("flytter spilleren på tværs af den store dal og sætter figuren på jorden", () => {
    const { world, p, physics, stand } = setup("valley");
    for (const [x, z] of [[-1500, 1200], [2000, -2000], [FLODDAL.x, FLODDAL.z]] as const) {
      world.teleport("p", x, z);
      expect(Math.hypot(p.state.x - x, p.state.z - z)).toBeLessThanOrEqual(25);
      const before = { ...p.body.state };
      stand(1);
      expect(p.body.state.y).toBeCloseTo(physics.heightAt(p.body.state.x, p.body.state.z), 0);
      expect(Math.hypot(p.body.state.x - before.x, p.body.state.z - before.z)).toBeLessThan(1);
    }
  });

  it("lander i overfladen af dybt vand, ikke på bunden", () => {
    const { world, p } = setup("valley");
    world.teleport("p", VALLEY_LAKE.x, VALLEY_LAKE.z);
    const surface = ZONES.valley.water!(VALLEY_LAKE.x, VALLEY_LAKE.z)!;
    expect(p.state.y).toBeCloseTo(surface - CHARACTER.swimDepth, 0);
  });

  it("finder den nærmeste frie plads, når der står noget", () => {
    const { world, p, physics } = setup("start");
    const tree = physics.layout.find((o) => o.kind === "tree" && Math.hypot(o.x, o.z) < 80)!;
    expect(world.teleport("p", tree.x, tree.z)).toContain("ikke plads");
    const d = Math.hypot(p.state.x - tree.x, p.state.z - tree.z);
    expect(d).toBeGreaterThan(0.3);
    expect(d).toBeLessThan(6);
    expect(physics.overlapsStatic(p.body.state, CHARACTER.radius, CHARACTER.halfHeight)).toBe(false);
  });

  it("afviser punkter uden for zonen og døde spillere", () => {
    const { world, p } = setup("start");
    const from = { x: p.state.x, z: p.state.z };
    expect(world.teleport("p", 99999, 0)).toContain("uden for Lindevang");
    p.state.dead = true;
    expect(world.teleport("p", 10, 10)).toContain("død");
    expect({ x: p.state.x, z: p.state.z }).toEqual(from);
  });
});

describe("monstre i en stor zone", () => {
  it("hviler, til en spiller kommer i nærheden", () => {
    const { world, p } = setup("valley", [{ kind: "brown_bear", x: FLODDAL.x - 600, z: FLODDAL.z + 200, rotY: 0 }]);
    const bear = [...world.monstersById.values()][0]!;
    let updates = 0;
    const update = bear.update.bind(bear);
    bear.update = (...args) => {
      updates++;
      update(...args);
    };
    world.teleport("p", FLODDAL.x, FLODDAL.z);
    for (let i = 0; i < 20; i++) world.tick();
    expect(updates).toBe(0);
    world.teleport("p", bear.body.state.x + 60, bear.body.state.z);
    expect(Math.abs(p.state.x - bear.body.state.x)).toBeLessThan(100);
    for (let i = 0; i < 20; i++) world.tick();
    expect(updates).toBe(20);
  });
});
