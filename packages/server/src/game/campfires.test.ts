import { beforeAll, describe, expect, it } from "vitest";
import {
  CAMPFIRE_EMBERS, CAMPFIRE_HITS, CAMPFIRE_MAX, CAMPFIRE_START, FLODDAL_SPAWN, NO_ATTRIBUTES, RESPAWN_DELAY_SECONDS, RESPAWN_POINTS, SIM_DT, ZONES, ZonePhysics, ZoneState,
  emptyQuestLog, loadRapier, starterInventory, type CharacterModel, type MonsterSpawnPoint,
} from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  physics = new ZonePhysics(await loadRapier(), ZONES.valley);
});
/** En åben eng langt fra byen. */
const FIELD = { x: 500, z: 100 };
const away = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);

function setup(spawns: MonsterSpawnPoint[] = [], random = 0.1) {
  const notices: string[] = [];
  const homes: string[] = [];
  const nothing = () => {};
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "valley" }),
    {
      combat: nothing, xp: nothing, announce: nothing, inventory: nothing, loot: nothing, received: nothing, cast: nothing, chat: nothing,
      notice: (_id, text) => notices.push(text), quests: nothing, attributes: nothing, factions: nothing, transfer: nothing, home: (id) => homes.push(id),
    },
    spawns,
    () => random,
  );
  const join = (name: string, model: CharacterModel = "knight", wood = 10) => {
    const p = world.addPlayer(name, { name, model, level: 5, xp: 0, inventory: starterInventory(model), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null, respawnPoint: null }, null);
    p.lastCombatAt = -100;
    p.inventory.add("firewood", wood);
    world.teleport(name, FIELD.x, FIELD.z);
    return p;
  };
  const die = (id: string) => {
    const p = world.player(id)!;
    p.state.hp = 0;
    p.state.dead = true;
    p.diedAt = world.time;
  };
  const wait = (s: number) => {
    for (let i = 0; i < s / SIM_DT; i++) world.tick();
  };
  const use = (id: string) => {
    const p = world.player(id)!;
    world.inventoryAction(id, { op: "use", i: p.inventory.bag.findIndex((s) => s?.id === "firewood") });
  };
  const fires = () => [...world.state.campfires.values()];
  return { world, join, die, wait, use, fires, notices, homes };
}

describe("lejrbål", () => {
  it("koster tre stykker brænde, og mere brænde holder det i live", () => {
    const { join, use, fires, wait } = setup();
    const p = join("Asta");
    use("Asta");
    expect(p.inventory.count("firewood")).toBe(7);
    expect(fires()).toHaveLength(1);
    expect(fires()[0]).toMatchObject({ owner: "Asta", fuel: CAMPFIRE_START, hp: CAMPFIRE_HITS });
    wait(60);
    expect(fires()[0]!.fuel).toBeLessThanOrEqual(CAMPFIRE_START - 55);
    use("Asta");
    expect(p.inventory.count("firewood")).toBe(6);
    expect(fires()[0]!.fuel).toBeGreaterThan(CAMPFIRE_START + 200);
    for (let i = 0; i < 6; i++) use("Asta");
    expect(fires()).toHaveLength(1);
    expect(fires()[0]!.fuel).toBeLessThanOrEqual(CAMPFIRE_MAX);
    expect(p.inventory.count("firewood")).toBeGreaterThan(0);
  });

  it("kræver brænde nok og kan ikke tændes midt i en kamp", () => {
    const { world, join, use, fires, notices } = setup();
    const p = join("Asta", "knight", 2);
    use("Asta");
    expect(notices.at(-1)).toContain("3 stykker");
    p.inventory.add("firewood", 3);
    p.lastCombatAt = world.time;
    use("Asta");
    expect(notices.at(-1)).toContain("kamp");
    expect(fires()).toHaveLength(0);
  });

  it("bliver til gløder, kan pustes op igen og forsvinder til sidst", () => {
    const { world, join, use, fires, wait } = setup();
    const p = join("Asta");
    use("Asta");
    wait(CAMPFIRE_START + 5);
    expect(fires()[0]!.fuel).toBe(0);
    expect(world.campfires.homeId(p)).toBeNull();
    use("Asta");
    expect(fires()[0]!.fuel).toBeGreaterThan(0);
    expect(world.campfires.homeId(p)).not.toBeNull();
    wait(300 + CAMPFIRE_EMBERS + 5);
    expect(fires()).toHaveLength(0);
  });

  it("man genopstår ved bålet, og ellers ved hjemstenen eller startpladsen", () => {
    const { world, join, use, die, wait, fires } = setup();
    const p = join("Asta");
    use("Asta");
    const fire = { x: fires()[0]!.x, z: fires()[0]!.z };
    world.teleport("Asta", FIELD.x + 200, FIELD.z);
    die("Asta");
    expect(away(world.savePosition(p), fire)).toBeLessThan(3);
    wait(RESPAWN_DELAY_SECONDS + 0.2);
    expect(world.respawn("Asta")).toBe(true);
    expect(away(p.state, fire)).toBeGreaterThan(1.5);
    expect(away(p.state, fire)).toBeLessThan(3);
    // En hjemsten vælger bålet fra.
    const stone = RESPAWN_POINTS[1]!;
    world.teleport("Asta", stone.x + 1.5, stone.z);
    expect(world.setHome("Asta", { point: stone.id })).toBe(true);
    expect(world.campfires.homeId(p)).toBeNull();
    die("Asta");
    wait(RESPAWN_DELAY_SECONDS + 0.2);
    world.respawn("Asta");
    expect(away(p.state, stone.spot)).toBeLessThan(3);
  });

  it("andre kan vælge bålet, og et nyt bål slukker ens gamle", () => {
    const { world, join, use, die, wait, fires, homes } = setup();
    join("Asta");
    const b = join("Bo");
    use("Asta");
    const id = [...world.state.campfires.keys()][0]!;
    world.useCampfire("Bo", { fire: id, act: "home" });
    expect(world.campfires.homeId(b)).toBe(id);
    for (const bad of [null, {}, { fire: 3, act: "home" }, { fire: id, act: "burn" }]) world.useCampfire("Bo", bad);
    world.teleport("Asta", FIELD.x + 60, FIELD.z);
    homes.length = 0;
    use("Asta");
    expect(fires()).toHaveLength(1);
    expect(world.campfires.homeId(b)).toBeNull();
    expect(homes).toContain("Bo");
    die("Bo");
    wait(RESPAWN_DELAY_SECONDS + 0.2);
    world.respawn("Bo");
    expect(away(b.state, FLODDAL_SPAWN)).toBeLessThan(8);
  });

  it("overlever, at zonen tømmes, men brænder imens", () => {
    const one = setup();
    one.join("Asta");
    one.use("Asta");
    one.world.campfires.sleep(1000);
    const two = setup();
    two.world.campfires.wake(1000 + 120_000);
    expect(two.fires()[0]!.fuel).toBe(CAMPFIRE_START - 120);
    expect(two.world.campfires.homeId(two.join("Asta"))).not.toBeNull();
    two.world.campfires.sleep(0);
    const three = setup();
    three.world.campfires.wake(3_600_000);
    expect(three.fires()).toHaveLength(0);
  });

  it("lokker en røver til, som tramper det ud", () => {
    const { world, join, use, wait, fires, notices, homes } = setup([{ kind: "crow_robber", x: FIELD.x + 18, z: FIELD.z, rotY: 0 }]);
    const p = join("Asta");
    use("Asta");
    // Ejeren er gået, men ikke længere, end at zonens monstre er vågne.
    world.teleport("Asta", FIELD.x - 100, FIELD.z);
    homes.length = 0;
    wait(75);
    expect(fires()).toHaveLength(0);
    expect(world.campfires.homeId(p)).toBeNull();
    expect(homes).toContain("Asta");
    expect(notices.at(-1)).toContain("trampet dit lejrbål ud");
    // Bagefter går den hjem.
    wait(30);
    expect(away([...world.monstersById.values()][0]!.body.state, { x: FIELD.x + 18, z: FIELD.z })).toBeLessThan(6);
  });

  it("holder bjørnen væk fra den, der sidder ved det", () => {
    const bear = [{ kind: "brown_bear", x: FIELD.x + 7, z: FIELD.z, rotY: 0 }];
    const cold = setup(bear);
    cold.join("Asta");
    cold.wait(10);
    expect([...cold.world.monstersById.values()][0]!.ai).toBe("chase");
    const warm = setup(bear);
    warm.world.isNight = () => false;
    const p = warm.join("Asta");
    warm.use("Asta");
    warm.wait(12);
    const m = [...warm.world.monstersById.values()][0]!;
    expect(m.ai).toBe("idle");
    expect(away(m.body.state, warm.fires()[0]!)).toBeGreaterThan(8);
    // Slår man på den, slår den igen.
    m.takeDamage(1, p.id, warm.world.time);
    warm.wait(1);
    expect(m.ai).toBe("chase");
  });
});

describe("lysende kugle", () => {
  it.each(["mage", "priest"] as const)("%s tænder og slukker den", (model) => {
    const { world, join, wait } = setup();
    const p = join("Lys", model);
    expect(world.useAbility("Lys", "light_orb", "")).toBeNull();
    wait(2);
    expect(p.state.statuses).toContain("light_orb");
    wait(6);
    expect(world.useAbility("Lys", "light_orb", "")).toBeNull();
    wait(2);
    expect(p.state.statuses).not.toContain("light_orb");
  });
});
