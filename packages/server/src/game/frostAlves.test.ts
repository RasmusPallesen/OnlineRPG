import { beforeAll, describe, expect, it } from "vitest";
import {
  NO_ATTRIBUTES,
  SIM_DT,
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

function setup(monsters: Array<{ kind: MonsterKind; dx: number }>) {
  const chat: string[] = [];
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "start" }),
    {
      combat: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {},
      notice: () => {}, cast: () => {}, chat: (_ids, t) => chat.push(t), quests: () => {}, attributes: () => {}, factions: () => {},
      transfer: () => {},
    },
    monsters.map((m) => ({ kind: m.kind, x: CAMP.x + m.dx, z: CAMP.z, rotY: 0 })),
    seeded(11),
  );
  const p = world.addPlayer(
    "p",
    { name: "p", model: "knight", level: 30, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null },
    { x: CAMP.x, y: terrainHeight(CAMP.x, CAMP.z + 3), z: CAMP.z + 3, rotY: 0 },
  );
  const seconds = (s: number) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) world.tick();
  };
  return { world, p, chat, seconds, mobs: () => [...world.monstersById.values()] };
}

describe("frostalferne (neutrale)", () => {
  it("lader en fremmed i fred, men kalder hinanden til hjælp, når en af dem angribes", () => {
    const t = setup([{ kind: "frostalf_mage", dx: 0 }, { kind: "frostalf_priest", dx: 8 }, { kind: "frost_wisp", dx: -60 }]);
    t.seconds(3);
    const [mage, priest] = t.mobs();
    expect(mage!.ai).toBe("idle");
    expect(priest!.ai).toBe("idle");
    expect(t.world.useAbility("p", "slash", mage!.id)).toBeNull();
    t.seconds(0.3);
    expect(mage!.ai).toBe("chase");
    expect(priest!.ai).toBe("chase");
  });

  it("et drab koster 40 anseelse, så tre drab gør dem fjendtlige", () => {
    const t = setup([{ kind: "frostalf_mage", dx: 0 }, { kind: "frostalf_mage", dx: 2 }, { kind: "frostalf_mage", dx: -2 }]);
    t.mobs().forEach((alf, i) => {
      alf.state.hp = 1;
      expect(t.world.useAbility("p", "slash", alf.id), `alf ${i}`).toBeNull();
      t.seconds(1);
      expect(alf.alive).toBe(false);
      expect(t.p.standings.frostalferne).toBe(-40 * (i + 1));
    });
    expect(t.p.standings.frostalferne).toBeLessThan(-100);
    expect(t.chat.join(" ")).toContain("Frostalferne");
  });

  it("dyrene: kaninen og elgen angriber ikke selv, bjørnen gør", () => {
    const t = setup([{ kind: "snow_hare", dx: 0 }, { kind: "elk", dx: 2 }, { kind: "frost_bear", dx: -4 }]);
    t.seconds(3);
    const [hare, elk, bear] = t.mobs();
    expect(hare!.ai).toBe("idle");
    expect(elk!.ai).toBe("idle");
    expect(bear!.ai).toBe("chase");
    // Bjørnen kalder ikke på elgen, men en angrebet elg kalder på flokken.
    t.seconds(1);
    expect(elk!.ai).toBe("idle");
  });
});
