import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ABILITIES,
  GLOBAL_COOLDOWN,
  MONSTERS,
  MONSTER_CORPSE_SECONDS,
  MONSTER_LOOT_CORPSE_SECONDS,
  MONSTER_RESPAWN_SECONDS,
  RESPAWN_DELAY_SECONDS,
  SIM_DT,
  ZonePhysics,
  ZoneState,
  loadRapier,
  starterInventory,
  terrainHeight,
  xpToNextLevel,
  type CombatEvent,
  type InventoryData,
  type LootAvailable,
  type MonsterKind,
  type Received,
  type XpEvent,
} from "@onlinerpg/shared";
import { SPAWN_RADIUS, ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  physics = new ZonePhysics(await loadRapier());
});

/** Et fladt område nord for startpladsen (samme sted som lejren "nord"). */
const CAMP = { x: 0, z: 46 };
const at = (dx: number, dz: number) => {
  const x = CAMP.x + dx;
  const z = CAMP.z + dz;
  return { x, y: terrainHeight(x, z), z, rotY: 0 };
};

describe("ZoneWorld", () => {
  let world: ZoneWorld;
  let combat: CombatEvent[];
  let xp: Array<[string, XpEvent]>;
  let announcements: string[];
  let loot: Array<[string, LootAvailable]>;
  let received: Array<[string, Received]>;
  let notices: string[];

  const create = (kind: MonsterKind = "skeleton_minion", random = () => 0.5) => {
    world?.dispose();
    combat = [];
    xp = [];
    announcements = [];
    loot = [];
    received = [];
    notices = [];
    world = new ZoneWorld(
      physics,
      new ZoneState({ zoneId: "test" }),
      {
        combat: (e) => combat.push(e),
        xp: (id, e) => xp.push([id, e]),
        announce: (t) => announcements.push(t),
        inventory: () => {},
        loot: (id, e) => loot.push([id, e]),
        received: (id, e) => received.push([id, e]),
        notice: (_id, t) => notices.push(t),
      },
      [{ kind, x: CAMP.x, z: CAMP.z, rotY: 0 }],
      random,
    );
    return world;
  };
  const seconds = (s: number) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) world.tick();
  };
  const monster = () => [...world.monstersById.values()][0]!;
  const addPlayer = (
    id: string,
    pos: ReturnType<typeof at>,
    level = 1,
    model: "knight" | "mage" = "knight",
    inventory: InventoryData = starterInventory(model),
  ) => world.addPlayer(id, { name: id, model, level, xp: 0, inventory }, pos);
  const kill = (playerId: string) => {
    const m = monster();
    let guard = 0;
    while (m.alive && guard++ < 100) {
      expect(world.useAbility(playerId, "slash", m.id)).toBeNull();
      seconds(GLOBAL_COOLDOWN);
    }
    return m;
  };

  beforeEach(() => create());

  it("spawner monstre i state", () => {
    expect(world.state.monsters.size).toBe(1);
    const m = monster();
    expect(m.state).toMatchObject({ kind: "skeleton_minion", hp: MONSTERS.skeleton_minion.maxHp, dead: false });
  });

  it("et monster opdager en nær spiller, løber hen og angriber", () => {
    const p = addPlayer("a", at(6, 0));
    seconds(4);
    expect(monster().ai).toBe("chase");
    expect(monster().state.target).toBe("a");
    expect(combat.some((e) => e.s === monster().id && e.t === "a" && e.k === "damage")).toBe(true);
    expect(p.state.hp).toBeLessThan(p.state.maxHp);
  });

  it("ignorerer spillere uden for aggro-radius", () => {
    addPlayer("a", at(25, 0));
    seconds(3);
    expect(monster().ai).toBe("idle");
    expect(combat).toEqual([]);
  });

  it("afviser evner uden for rækkevidde, uden mål, i nedkøling og fra andre klasser", () => {
    addPlayer("a", at(20, 0));
    const id = monster().id;
    expect(world.useAbility("a", "slash", id)).toBe("range");
    expect(world.useAbility("a", "slash", "mob:findes-ikke")).toBe("target");
    expect(world.useAbility("a", "firebolt", id)).toBe("unknown");
    expect(world.useAbility("a", "second_wind", "")).toBeNull();
    // Den fælles nedkøling gælder alle evner.
    expect(world.useAbility("a", "slash", id)).toBe("cooldown");
  });

  it("dræber et monster, giver erfaring og genopliver det senere", () => {
    const p = addPlayer("a", at(0, 2.5));
    const m = monster();
    let guard = 0;
    while (m.alive && guard++ < 100) {
      expect(world.useAbility("a", "slash", m.id)).toBeNull();
      seconds(GLOBAL_COOLDOWN);
    }
    expect(m.alive).toBe(false);
    expect(m.state.dead).toBe(true);
    expect(combat.at(-1)).toMatchObject({ s: "a", t: m.id, kill: true });
    expect(xp).toEqual([["a", { gained: MONSTERS.skeleton_minion.xp, from: "Skeletlakaj" }]]);
    expect(p.state.xp).toBe(MONSTERS.skeleton_minion.xp);
    expect(world.useAbility("a", "slash", m.id)).toBe("target");
    // Byttet samles op; derefter ligger liget lidt, forsvinder, og et nyt monster dukker op.
    expect(loot).toEqual([["a", { m: m.id, available: true }]]);
    world.takeLoot("a", m.id);
    expect(received[0]![1].gold).toBeGreaterThan(0);
    expect(loot.at(-1)).toEqual(["a", { m: m.id, available: false }]);
    seconds(MONSTER_CORPSE_SECONDS + 0.1);
    expect(world.state.monsters.size).toBe(0);
    seconds(MONSTER_RESPAWN_SECONDS - MONSTER_CORPSE_SECONDS);
    expect(world.state.monsters.size).toBe(1);
    expect(monster().id).not.toBe(m.id);
  });

  it("stiger i niveau og får fulde livspoint", () => {
    const p = addPlayer("a", at(0, 2.5));
    p.state.xp = xpToNextLevel(1) - 1;
    p.state.hp = 10;
    const m = monster();
    m.state.hp = 1;
    expect(world.useAbility("a", "slash", m.id)).toBeNull();
    expect(p.state.level).toBe(2);
    expect(p.state.hp).toBe(p.state.maxHp);
    expect(p.state.maxHp).toBe(120);
    expect(xp[0]![1].levelUp).toBe(2);
    expect(announcements).toContain("a er nu niveau 2!");
  });

  it("en spiller kan dø og genopstå ved startpladsen", () => {
    const p = addPlayer("a", at(2, 0));
    p.state.hp = 1;
    for (let i = 0; i < 600 && !p.state.dead; i++) world.tick();
    expect(p.state.dead).toBe(true);
    expect(p.state.hp).toBe(0);
    expect(announcements).toContain("a blev dræbt af Skeletlakaj.");
    // Monstret mister interessen og går hjem.
    seconds(0.5);
    expect(monster().state.target).toBe("");
    // En død spiller kan hverken bruge evner eller bevæge sig.
    expect(world.useAbility("a", "second_wind", "")).toBe("dead");
    const before = { ...p.body.state };
    world.receiveInput("a", { inputs: [[1, 1, 0, 0, 0]] });
    seconds(0.1);
    expect(Math.hypot(p.body.state.x - before.x, p.body.state.z - before.z)).toBeLessThan(0.01);
    // Genopstå kræver lidt ventetid.
    expect(world.respawn("a")).toBe(false);
    seconds(RESPAWN_DELAY_SECONDS - 0.5);
    expect(world.respawn("a")).toBe(true);
    expect(p.state).toMatchObject({ dead: false, hp: p.state.maxHp });
    expect(Math.hypot(p.state.x, p.state.z)).toBeLessThanOrEqual(SPAWN_RADIUS + 0.01);
  });

  it("et monster der trækkes for langt væk, går hjem og bliver helbredt", () => {
    const p = addPlayer("a", at(0, 20), 1, "mage");
    const m = monster();
    expect(world.useAbility("a", "firebolt", m.id)).toBeNull();
    expect(m.ai).toBe("chase");
    expect(m.state.hp).toBeLessThan(m.state.maxHp);
    // Spilleren "teleporterer" langt væk; monstret følger efter, til snoren er strakt.
    p.body.setPosition(CAMP.x, terrainHeight(CAMP.x, CAMP.z - 60) + 0.1, CAMP.z - 60);
    seconds(12);
    expect(["return", "idle"]).toContain(m.ai);
    expect(m.state.hp).toBe(m.state.maxHp);
    expect(m.threat.size).toBe(0);
  });

  it("et monster der går hjem, kan ikke angribes", () => {
    addPlayer("a", at(0, 20), 1, "mage");
    const m = monster();
    m.ai = "return";
    expect(world.useAbility("a", "firebolt", m.id)).toBe("target");
  });

  it("helbredelse kan ikke gå over max", () => {
    const p = addPlayer("a", at(30, 0));
    p.state.hp = p.state.maxHp - 5;
    expect(world.useAbility("a", "second_wind", "")).toBeNull();
    expect(p.state.hp).toBe(p.state.maxHp);
    expect(combat.at(-1)).toMatchObject({ a: "second_wind", v: 5, k: "heal" });
    expect(ABILITIES.second_wind.cooldown).toBeGreaterThan(0);
  });

  it("en fjernet spiller glemmes af monstrene", () => {
    addPlayer("a", at(4, 0));
    seconds(1);
    expect(monster().threat.has("a")).toBe(true);
    world.removePlayer("a");
    expect(monster().threat.has("a")).toBe(false);
    expect(world.state.players.size).toBe(0);
  });

  it("et lig med bytte bliver liggende, også når et nyt monster dukker op", () => {
    addPlayer("a", at(0, 2.5));
    const m = kill("a");
    seconds(MONSTER_RESPAWN_SECONDS);
    expect(world.state.monsters.size).toBe(2);
    expect(world.state.monsters.get(m.id)?.dead).toBe(true);
    seconds(MONSTER_LOOT_CORPSE_SECONDS - MONSTER_RESPAWN_SECONDS + 0.1);
    expect(world.state.monsters.has(m.id)).toBe(false);
    world.takeLoot("a", m.id);
    expect(notices).toContain("Der er intet at samle op.");
  });

  it("bytte kræver at man står tæt på, og kun ens eget bytte kan tages", () => {
    const p = addPlayer("a", at(0, 2.5));
    addPlayer("b", at(30, 0));
    const m = kill("a");
    world.takeLoot("b", m.id);
    expect(notices).toEqual(["Der er intet at samle op."]);
    p.body.setPosition(CAMP.x + 20, terrainHeight(CAMP.x + 20, CAMP.z) + 0.05, CAMP.z);
    p.syncFromBody();
    world.takeLoot("a", m.id);
    expect(notices.at(-1)).toBe("For langt væk.");
    expect(p.inventory.gold).toBe(0);
  });

  it("et monster bærer sit udstyr synligt og taber det, når det dør", () => {
    // random = 0 fylder alle pladser med det første i tabellen.
    create("skeleton_minion", () => 0);
    const m = monster();
    expect(m.state).toMatchObject({ mainHand: "bone_blade", offHand: "small_bone_shield", head: "leather_cap" });
    expect(m.state.maxHp).toBe(MONSTERS.skeleton_minion.maxHp + m.stats.health);
    const p = addPlayer("a", at(0, 2.5), 5);
    kill("a");
    world.takeLoot("a", m.id);
    for (const id of ["bone_blade", "small_bone_shield", "leather_cap", "padded_vest", "cloth_trousers"]) {
      expect(p.inventory.count(id), id).toBe(1);
    }
    // Det samlede udstyr forsvinder fra liget.
    expect(m.state).toMatchObject({ mainHand: "", offHand: "", head: "", chest: "", legs: "" });
  });

  it("udstyret går til den, der gjorde mest skade; resten får kun eget bytte", () => {
    create("skeleton_minion", () => 0);
    const a = addPlayer("a", at(0, 2.5), 5);
    const b = addPlayer("b", at(0, -2.5), 5, "mage");
    const m = monster();
    expect(world.useAbility("b", "firebolt", m.id)).toBeNull();
    kill("a");
    world.takeLoot("a", m.id);
    world.takeLoot("b", m.id);
    expect(a.inventory.count("bone_blade")).toBe(1);
    expect(b.inventory.count("bone_blade")).toBe(0);
    expect(b.inventory.gold).toBeGreaterThan(0);
  });

  it("det der ikke er plads til i tasken, bliver på liget", () => {
    create("skeleton_minion", () => 0);
    const full: InventoryData = {
      gold: 0,
      bag: Array.from({ length: 20 }, () => ({ id: "dark_crystal", n: 20 })),
      equipment: {},
    };
    const p = addPlayer("a", at(0, 2.5), 5, "knight", full);
    const m = kill("a");
    world.takeLoot("a", m.id);
    expect(p.inventory.gold).toBe(1);
    expect(notices).toContain("Din taske er fuld.");
    expect(loot.at(-1)).toEqual(["a", { m: m.id, available: true }]);
    expect(m.state.mainHand).toBe("bone_blade");
    for (let i = 0; i < 8; i++) p.inventory.take(i, 20);
    world.takeLoot("a", m.id);
    expect(loot.at(-1)).toEqual(["a", { m: m.id, available: false }]);
    expect(p.inventory.count("bone_blade")).toBe(1);
    expect(p.inventory.count("bone")).toBe(1);
    expect(p.inventory.count("minor_potion")).toBe(1);
  });

  it("et ubevæbnet skelet slår svagere end et med våben", () => {
    const hit = (armed: boolean) => {
      create("skeleton_minion");
      if (armed) monster().gear.mainHand = "bone_blade";
      addPlayer("a", at(2, 0));
      seconds(4);
      return combat.find((e) => e.t === "a" && e.k === "damage")!.v;
    };
    expect(hit(false)).toBeLessThan(hit(true));
  });

  it("en spiller uden våben slår svagere med nærkampsevner", () => {
    const hit = (armed: boolean) => {
      create("skeleton_minion");
      const inventory = starterInventory("knight");
      if (!armed) inventory.equipment = {};
      addPlayer("a", at(2, 0), 1, "knight", inventory);
      expect(world.useAbility("a", "slash", monster().id)).toBeNull();
      return combat.find((e) => e.s === "a" && e.k === "damage")!.v;
    };
    expect(hit(false)).toBeLessThan(hit(true));
  });

  it("udstyr giver livspoint, rustning og skade", () => {
    const inventory = starterInventory("knight");
    inventory.bag[1] = { id: "bone_plate", n: 1 };
    const p = addPlayer("a", at(30, 0), 5, "knight", inventory);
    const before = { maxHp: p.state.maxHp, armor: p.stats.armor };
    world.inventoryAction("a", { op: "equip", i: 1 });
    expect(p.state.maxHp).toBe(before.maxHp + 20);
    expect(p.stats.armor).toBe(before.armor + 14);
    // For lavt niveau.
    p.inventory.bag[2] = { id: "greatsword", n: 1 };
    p.state.level = 4;
    world.inventoryAction("a", { op: "equip", i: 2 });
    expect(notices).toEqual(["Dit niveau er for lavt."]);
    // Tohåndsvåben tager skjoldet af.
    p.state.level = 5;
    world.inventoryAction("a", { op: "equip", i: 2 });
    expect(p.inventory.equipment).toMatchObject({ mainHand: "greatsword" });
    expect(p.inventory.equipment.offHand).toBeUndefined();
    expect(p.state.mainHand).toBe("greatsword");
    expect(p.state.offHand).toBe("");
    expect(p.inventory.count("wooden_shield")).toBe(1);
    expect(p.inventory.count("worn_sword")).toBe(1);
  });

  it("rustning mindsker skaden fra monstre", () => {
    const naked: InventoryData = { gold: 0, bag: [], equipment: {} };
    const armored: InventoryData = { gold: 0, bag: [], equipment: { chest: "bone_plate", legs: "bone_greaves" } };
    const damageTo = (inventory: InventoryData) => {
      create("skeleton_warrior");
      addPlayer("a", at(3, 0), 5, "knight", inventory);
      seconds(5);
      return combat.find((e) => e.t === "a" && e.k === "damage")!.v;
    };
    expect(damageTo(armored)).toBeLessThan(damageTo(naked));
  });

  it("en drik helbreder og har nedkøling", () => {
    const p = addPlayer("a", at(30, 0));
    p.state.hp = 20;
    world.inventoryAction("a", { op: "use", i: 0 });
    expect(p.state.hp).toBe(65);
    expect(p.inventory.count("minor_potion")).toBe(2);
    expect(combat.at(-1)).toMatchObject({ s: "a", t: "a", a: "item", k: "heal", v: 45 });
    world.inventoryAction("a", { op: "use", i: 0 });
    expect(notices).toEqual(["Ikke klar endnu."]);
    expect(p.inventory.count("minor_potion")).toBe(2);
  });
});
