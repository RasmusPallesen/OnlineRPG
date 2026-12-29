import { beforeAll, describe, expect, it } from "vitest";
import { FLODDAL_SPAWN, NO_ATTRIBUTES, RESPAWN_DELAY_SECONDS, RESPAWN_POINTS, SIM_DT, ZONES, ZonePhysics, ZoneState, emptyQuestLog, loadRapier, starterInventory } from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  physics = new ZonePhysics(await loadRapier(), ZONES.valley);
});
const [town, camp] = [RESPAWN_POINTS[0]!, RESPAWN_POINTS[1]!];
const away = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);

function setup(respawnPoint: string | null = null) {
  const notices: string[] = [];
  const nothing = () => {};
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "valley" }),
    {
      combat: nothing, xp: nothing, announce: nothing, inventory: nothing, loot: nothing, received: nothing, cast: nothing, chat: nothing,
      notice: (_id, text) => notices.push(text), quests: nothing, attributes: nothing, factions: nothing, transfer: nothing,
    },
    [],
    () => 0.5,
  );
  const p = world.addPlayer("p", { name: "p", model: "knight", level: 5, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null, respawnPoint }, null);
  const die = () => {
    p.state.hp = 0;
    p.state.dead = true;
    p.diedAt = world.time;
  };
  const wait = (s: number) => {
    for (let i = 0; i < s / SIM_DT; i++) world.tick();
  };
  return { world, p, notices, die, wait };
}

describe("hjemstenene", () => {
  it("man vælger den sten, man står ved, og genopstår dér", () => {
    const { world, p, notices, die, wait } = setup();
    world.teleport("p", camp.x + 1.5, camp.z);
    expect(world.setHome("p", { point: camp.id })).toBe(true);
    expect(p.respawnPoint).toBe(camp.id);
    expect(notices).toEqual(["Du genopstår nu på Karavanepladsen."]);
    world.teleport("p", 500, 100);
    die();
    expect(away(world.savePosition(p), camp.spot)).toBeLessThan(0.1);
    wait(RESPAWN_DELAY_SECONDS + 0.2);
    expect(world.respawn("p")).toBe(true);
    expect(away(p.state, camp.spot)).toBeLessThanOrEqual(camp.spot.radius);
    expect(p.state.hp).toBe(p.state.maxHp);
    // Og tilbage til Floddal igen.
    world.teleport("p", town.x + 1.5, town.z);
    expect(world.setHome("p", { point: town.id })).toBe(true);
    die();
    wait(RESPAWN_DELAY_SECONDS + 0.2);
    world.respawn("p");
    expect(away(p.state, FLODDAL_SPAWN)).toBeLessThanOrEqual(town.spot.radius);
  });

  it("man kan ikke vælge en sten på afstand, som død eller med et forkert id", () => {
    const { world, p, die } = setup();
    expect(world.setHome("p", { point: camp.id })).toBe(false);
    world.teleport("p", camp.x + 1.5, camp.z);
    for (const payload of [null, {}, { point: 7 }, { point: town.id }, { point: "crypt" }]) expect(world.setHome("p", payload)).toBe(false);
    die();
    expect(world.setHome("p", { point: camp.id })).toBe(false);
    expect(p.respawnPoint).toBeNull();
  });

  it("et gemt valg huskes, og uden valg er det torvet i Floddal", () => {
    for (const [saved, spot] of [[camp.id, camp.spot], [null, FLODDAL_SPAWN]] as const) {
      const { world, p, die, wait } = setup(saved);
      die();
      wait(RESPAWN_DELAY_SECONDS + 0.2);
      world.respawn("p");
      expect(away(p.state, spot)).toBeLessThanOrEqual(3);
    }
  });
});
