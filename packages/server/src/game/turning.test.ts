import { beforeAll, describe, expect, it } from "vitest";
import { MONSTERS, NO_ATTRIBUTES, SIM_DT, ZonePhysics, ZoneState, emptyQuestLog, loadRapier, starterInventory, terrainHeight } from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  physics = new ZonePhysics(await loadRapier());
});

/** 1. og 15. i en måned kl. 23: fuldmåne og nymåne. */
const [FULL, NEW] = [30.96, 44.96];

function setup(days: number = FULL) {
  const said: string[] = [];
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "start" }),
    {
      combat: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {},
      notice: () => {}, cast: () => {}, chat: () => {}, tactic: (m) => m.text && said.push(m.text), quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    [{ kind: "moonsick", x: 0, z: 46, rotY: 0 }],
    () => 0.5,
  );
  world.days = () => days;
  const p = world.addPlayer(
    "p",
    { name: "p", model: "knight", level: 15, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null },
    { x: 0, y: terrainHeight(0, 49), z: 49, rotY: 0 },
  );
  p.state.maxHp = p.state.hp = 1e6;
  const seconds = (s: number) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) world.tick();
  };
  return { world, p, seconds, said, mob: [...world.monstersById.values()][0]! };
}

describe("de smittede i Ravneskoven (6.201, 6.203)", () => {
  it("bliver til en varulv ved halvt liv, beholder andelen af livet og holder fast i fjenden", () => {
    const t = setup();
    t.seconds(2);
    expect(t.mob.state.target).toBe("p");
    t.mob.state.hp = Math.round(t.mob.state.maxHp * 0.55);
    t.seconds(0.2);
    expect(t.mob.def.kind).toBe("moonsick");
    t.mob.state.hp = Math.round(t.mob.state.maxHp * 0.45);
    t.seconds(0.2);
    expect(t.mob.def.kind).toBe("wild_werewolf");
    expect(t.mob.state).toMatchObject({ kind: "wild_werewolf", level: 15, target: "p" });
    expect(t.mob.state.hp / t.mob.state.maxHp).toBeCloseTo(0.45, 1);
    expect(t.said.some((l) => MONSTERS.moonsick!.traits!.turns!.say.some((s) => l.includes(s)))).toBe(true);
  });

  it("kan kun forvandle sig, når månen er fuld eller næsten fuld", () => {
    const turned = (days: number) => {
      const t = setup(days);
      t.seconds(1);
      t.mob.state.hp = Math.round(t.mob.state.maxHp * 0.3);
      t.seconds(0.5);
      return t.mob.def.kind === "wild_werewolf";
    };
    expect(turned(NEW)).toBe(false);
    expect([26, 28, 29, 30, 33].map((d) => turned(d + 0.9))).toEqual([false, true, true, true, false]);
  });

  it("bliver menneske igen, når den er hjemme og i fred", () => {
    const t = setup();
    t.seconds(1);
    t.mob.state.hp = Math.round(t.mob.state.maxHp * 0.3);
    t.seconds(0.5);
    expect(t.mob.def.kind).toBe("wild_werewolf");
    t.world.removePlayer("p");
    t.seconds(25);
    expect(t.mob.state).toMatchObject({ kind: "moonsick", target: "" });
    expect(t.mob.state.hp).toBe(t.mob.state.maxHp);
  });
});
