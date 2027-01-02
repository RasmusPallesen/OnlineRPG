import { beforeAll, describe, expect, it } from "vitest";
import {
  EXPOSED_SECONDS,
  MONSTERS,
  NO_ATTRIBUTES,
  SIM_DT,
  ZonePhysics,
  ZoneState,
  emptyQuestLog,
  inHeavyArea,
  loadRapier,
  starterInventory,
  terrainHeight,
  type CharacterModel,
  type CombatEvent,
  type HeavyEvent,
} from "@onlinerpg/shared";
import { MIGRATIONS } from "../data/postgresStore";
import { ZoneWorld } from "./ZoneWorld";

/** Tunge angreb med varsel (6.149), prøvet på Grashk Jernkæbe. */

let physics: ZonePhysics;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  physics = new ZonePhysics(await loadRapier());
});

const CAMP = { x: 0, z: 46 };

function setup(model: CharacterModel = "knight") {
  const heavy: HeavyEvent[] = [];
  const combat: CombatEvent[] = [];
  let seed = 7;
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "start" }),
    {
      combat: (e) => combat.push(e), heavy: (e) => heavy.push(e), xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {},
      notice: () => {}, cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    [{ kind: "orc_warlord", ...CAMP, rotY: 0 }],
    () => (seed = (seed * 16807) % 2147483647) / 2147483647,
  );
  const p = world.addPlayer(
    "p",
    { name: "p", model, level: 15, xp: 0, inventory: starterInventory(model), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null },
    { x: CAMP.x, y: terrainHeight(CAMP.x, CAMP.z + 2.5), z: CAMP.z + 2.5, rotY: Math.PI },
  );
  p.state.maxHp = p.state.hp = 1_000_000;
  const boss = [...world.monstersById.values()][0]!;
  const until = (done: () => boolean, max = 30) => {
    for (let t = 0; t < max; t += SIM_DT) {
      if (done()) return true;
      world.tick();
    }
    return done();
  };
  const seconds = (s: number) => until(() => false, s);
  const moveTo = (x: number, z: number) => p.body.setPosition(x, terrainHeight(x, z) + 0.05, z);
  return { world, p, boss, heavy, combat, until, seconds, moveTo };
}

describe("tunge angreb med varsel", () => {
  it("feltet er en vifte foran monstret eller en hel cirkel", () => {
    const at = { x: 0, z: 0, rotY: 0 };
    expect(inHeavyArea({ radius: 5, angle: 110 }, at, { x: 0, z: 4 })).toBe(true);
    expect(inHeavyArea({ radius: 5, angle: 110 }, at, { x: 4, z: 0.5 })).toBe(false);
    expect(inHeavyArea({ radius: 5, angle: 110 }, at, { x: 0, z: -3 })).toBe(false);
    expect(inHeavyArea({ radius: 5, angle: 360 }, at, { x: 0, z: -3 })).toBe(true);
    expect(inHeavyArea({ radius: 5, angle: 360 }, at, { x: 0, z: 6 })).toBe(false);
    // Hen over ±180 grader.
    expect(inHeavyArea({ radius: 5, angle: 60 }, { ...at, rotY: Math.PI }, { x: -0.5, z: -4 })).toBe(true);
  });

  it("varsler først, og rammer den, der bliver stående", () => {
    const t = setup();
    expect(t.until(() => t.heavy.length > 0)).toBe(true);
    const { start } = t.heavy[0]!;
    expect(start?.name).toBe("Kløver");
    const before = t.combat.length;
    t.seconds(start!.windup - 0.1);
    // Under varslet slår han ikke.
    expect(t.combat.slice(before).filter((e) => e.s === t.boss.id)).toEqual([]);
    t.seconds(0.2);
    expect(t.heavy[1]).toEqual({ m: t.boss.id, p: "hit" });
    const hit = t.combat.find((e) => e.h === "Kløver")!;
    expect(hit.t).toBe("p");
    expect(hit.v).toBeGreaterThan(MONSTERS.orc_warlord!.damage[1]);
    expect(t.boss.statuses.stunned).toBe(false);
  });

  it("går man ud af feltet, rammer han forbi og er blottet et øjeblik", () => {
    const t = setup();
    t.until(() => t.heavy.length > 0);
    // Om bag ham.
    t.moveTo(CAMP.x, t.boss.body.state.z - 2.5);
    t.until(() => t.heavy.length > 1);
    expect(t.heavy[1]).toEqual({ m: t.boss.id, p: "hit", miss: true });
    expect(t.combat.some((e) => e.h)).toBe(false);
    expect(t.boss.statuses.taken).toBeCloseTo(1.3);
    const n = t.combat.length;
    t.seconds(EXPOSED_SECONDS - 0.2);
    expect(t.combat.length).toBe(n);
    t.seconds(0.5);
    expect(t.boss.statuses.stunned).toBe(false);
  });

  it.each([
    ["knight", "shield_bash"],
    ["barbarian", "war_cry"],
    ["rogue", "kidney_shot"],
    ["rogue", "garrote"],
    ["mage", "deep_freeze"],
    ["priest", "turn_undead"],
  ] as const)("%s afbryder det med %s", (model, ability) => {
    const t = setup(model);
    t.until(() => t.heavy.length > 0);
    t.p.state.resource = t.p.state.maxResource;
    if (ability === "kidney_shot") t.p.combo = 3;
    expect(t.world.useAbility("p", ability, t.boss.id)).toBeNull();
    expect(t.heavy[1]).toEqual({ m: t.boss.id, p: "stop", by: "p" });
    expect(t.boss.heavy).toBeNull();
    t.seconds(2);
    expect(t.combat.some((e) => e.h)).toBe(false);
    expect(t.boss.statuses.taken).toBeGreaterThan(1.29);
  });

  it("almindelig skade afbryder ikke, og et dødt monster slår ikke", () => {
    const t = setup();
    t.until(() => t.heavy.length > 0);
    t.world.useAbility("p", "slash", t.boss.id);
    expect(t.boss.heavy).not.toBeNull();
    t.boss.takeDamage(1e6, "p", t.world.time);
    t.seconds(3);
    expect(t.heavy).toHaveLength(1);
  });

  it("Jordknuser kommer først, når han er såret, og angrebene skiftes", () => {
    const t = setup();
    t.seconds(40);
    // Hans tilkaldte jerngardister har deres eget stød; her tæller kun høvdingens.
    const names = () => t.heavy.flatMap((e) => (e.start && e.m === t.boss.id ? [e.start.name] : []));
    expect(names().length).toBeGreaterThan(1);
    expect(new Set(names())).toEqual(new Set(["Kløver"]));
    t.boss.state.hp = Math.round(t.boss.state.maxHp * 0.5);
    t.heavy.length = 0;
    t.seconds(40);
    expect(new Set(names())).toEqual(new Set(["Kløver", "Jordknuser"]));
    expect(t.p.statuses.speed).toBeLessThanOrEqual(1);
  });

  it("migrationerne giver databasen det samme som startdataene", () => {
    // En senere migration kan rette en tidligere, så de lægges sammen i rækkefølge.
    const seen = new Map<string, object>();
    for (const sql of MIGRATIONS.flat()) {
      const m = typeof sql === "string" && /set traits = coalesce\(traits, '\{\}'::jsonb\) \|\| '(\{.*\})'::jsonb where id in \((.*)\)/.exec(sql);
      if (!m) continue;
      for (const id of m[2]!.split(", ").map((k) => k.slice(1, -1))) {
        seen.set(id, { ...seen.get(id), ...JSON.parse(m[1]!.replaceAll("''", "'")) });
      }
    }
    for (const [id, traits] of seen) expect(MONSTERS[id]?.traits, id).toMatchObject(traits);
    // Og omvendt: alle med forstand, formularer eller bjælke i startdataene er med. De nye i 6.155, 6.160, 6.189, 6.197 og 6.200 kommer som nye rækker.
    const fresh = /^(rare_)?(orc_(lieutenant|smith|matriarch|archer|ironguard|bloodshaman|champion)|barnas_.*|humbai_.*|copse_wolf|dusk_wolf|mast_boar|forest_guard|bone_scribe|kings_hird|nameless_king|mad_(wanderer|woodcutter|howler)|moonsick|half_turned|nearly_turned|(wild|raven|edge)_werewolf|(raven|edge)_vampire_bat|(old_)?forest_demon)$/;
    for (const def of Object.values(MONSTERS)) {
      const { mind, support, poise } = def.traits ?? {};
      if ((mind || support || poise) && !fresh.test(def.kind)) expect(seen.has(def.kind), def.kind).toBe(true);
    }
  });
});
