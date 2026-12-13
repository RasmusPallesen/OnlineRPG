import { beforeAll, describe, expect, it } from "vitest";
import { NO_ATTRIBUTES, SIM_DT, ZonePhysics, ZoneState, emptyQuestLog, loadRapier, starterInventory, terrainHeight, parseChat } from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  physics = new ZonePhysics(await loadRapier());
});

function setup() {
  let s = 7;
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "start" }),
    {
      combat: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {},
      notice: () => {}, cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    [{ kind: "skeleton_warrior", x: 0, z: 46, rotY: 0 }],
    () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32),
  );
  const p = world.addPlayer(
    "p",
    { name: "p", model: "knight", level: 20, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null },
    { x: 0, y: terrainHeight(0, 49), z: 49, rotY: 0 },
  );
  const seconds = (n: number) => {
    for (let i = 0; i < Math.round(n / SIM_DT); i++) world.tick();
  };
  return { world, p, seconds, mob: [...world.monstersById.values()][0]! };
}

describe("usynlighed (administrator)", () => {
  it("/usynlig kendes som kommando", () => {
    expect(parseChat("/usynlig")).toEqual({ kind: "invisible" });
  });

  it("en synlig spiller nær monstret vækker det", () => {
    const { p, mob, seconds } = setup();
    seconds(1);
    expect(mob.aggro.has(p.id)).toBe(true);
  });

  it("en usynlig spiller bliver ikke opdaget, og et jagende monster giver slip", () => {
    const a = setup();
    a.seconds(1);
    expect(a.mob.aggro.has(a.p.id)).toBe(true);
    a.p.state.invisible = true;
    a.world.releaseMonsters(a.p.id);
    a.seconds(3);
    expect(a.mob.aggro.has(a.p.id)).toBe(false);

    const b = setup();
    b.p.state.invisible = true;
    b.seconds(3);
    expect(b.mob.aggro.has(b.p.id)).toBe(false);
  });
});
