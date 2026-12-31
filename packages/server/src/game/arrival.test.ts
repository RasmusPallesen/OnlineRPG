import { beforeAll, describe, expect, it } from "vitest";
import { ARRIVAL_GRACE_S, NO_ATTRIBUTES, SIM_DT, ZonePhysics, ZoneState, emptyQuestLog, encodeInput, loadRapier, starterInventory, terrainHeight } from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  physics = new ZonePhysics(await loadRapier());
});

/** En spiller tre meter fra en skeletkriger, mens klienten endnu indlæser scenen. */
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
  world.arrive(p.id);
  const mob = [...world.monstersById.values()][0]!;
  const seconds = (n: number) => {
    for (let i = 0; i < Math.round(n / SIM_DT); i++) world.tick();
  };
  return { world, p, seconds, hunted: () => mob.aggro.has(p.id) };
}

describe("ankomst, mens klienten indlæser scenen (6.168)", () => {
  it("monstrene lader spilleren være, til klienten er klar", () => {
    const { world, p, seconds, hunted } = setup();
    seconds(5);
    expect(hunted()).toBe(false);
    world.arrived(p.id);
    seconds(1);
    expect(hunted()).toBe(true);
  });

  it("freden varer højst ARRIVAL_GRACE_S", () => {
    const { seconds, hunted } = setup();
    seconds(ARRIVAL_GRACE_S - 1);
    expect(hunted()).toBe(false);
    seconds(2);
    expect(hunted()).toBe(true);
  });

  it("bevægelse og evner afslutter den, men at stå stille gør ikke", () => {
    const input = { forward: 0, strafe: 0, yaw: 0, jump: false, walk: false };
    const a = setup();
    a.world.receiveInput(a.p.id, { inputs: [encodeInput({ ...input, seq: 1 })] });
    a.seconds(1);
    expect(a.hunted()).toBe(false);
    a.world.receiveInput(a.p.id, { inputs: [encodeInput({ ...input, seq: 2, strafe: 1 })] });
    a.seconds(1);
    expect(a.hunted()).toBe(true);

    const b = setup();
    b.world.useAbility(b.p.id, "slash", "");
    expect(b.p.arrivingUntil).toBe(-Infinity);
  });
});
