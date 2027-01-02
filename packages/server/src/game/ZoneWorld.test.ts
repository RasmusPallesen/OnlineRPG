import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ABILITIES,
  abilityCost,
  GLOBAL_COOLDOWN,
  MONSTERS,
  MONSTER_CORPSE_SECONDS,
  MONSTER_LOOT_CORPSE_SECONDS,
  MONSTER_RESPAWN_SECONDS,
  RESPAWN_DELAY_SECONDS,
  SIM_DT,
  ZONES,
  ZonePhysics,
  type ZoneId,
  ZoneState,
  loadRapier,
  starterInventory,
  terrainHeight,
  VILLAGE,
  NPCS,
  QUESTS,
  rewardChoices,
  GATES,
  gateZone,
  ITEMS,
  buyPrice,
  priceFactor,
  sellPrice,
  emptyQuestLog,
  NO_ATTRIBUTES,
  xpToNextLevel,
  xpForKill,
  type CombatEvent,
  type InventoryData,
  type LootAvailable,
  type QuestLogData,
  type MonsterKind,
  baseKind,
  RARE_SPAWN_CHANCE,
  type Received,
  type XpEvent,
} from "@onlinerpg/shared";
import { SPAWN_RADIUS, ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
let crypt: ZonePhysics;
beforeAll(async () => {
  // Ingen tilfældige sjældne varianter i de øvrige tests.
  ZoneWorld.rareSpawnChance = 0;
  const rapier = await loadRapier();
  physics = new ZonePhysics(rapier);
  crypt = new ZonePhysics(rapier, ZONES.crypt);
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
  let chats: Array<[string, string]>;
  let groupOf: Record<string, string[]> = {};
  let transfers: Array<[string, ZoneId, { x: number; z: number; rotY: number }]> = [];

  /** `zone` kan være kryptens fysik; så er der ingen monstre (kun porte og bevægelse afprøves). */
  const create = (kind: MonsterKind = "skeleton_minion", random = () => 0.5, zone: ZonePhysics = physics) => {
    world?.dispose();
    combat = [];
    xp = [];
    announcements = [];
    loot = [];
    received = [];
    notices = [];
    chats = [];
    groupOf = {};
    transfers = [];
    world = new ZoneWorld(
      zone,
      new ZoneState({ zoneId: zone.zone.id }),
      {
        combat: (e) => combat.push(e),
        xp: (id, e) => xp.push([id, e]),
        announce: (t) => announcements.push(t),
        inventory: () => {},
        loot: (id, e) => loot.push([id, e]),
        received: (id, e) => received.push([id, e]),
        notice: (_id, t) => notices.push(t),
        cast: () => {},
        chat: (ids, t) => chats.push([ids.join(","), t]),
        quests: () => {},
        attributes: () => {}, factions: () => {},
        transfer: (id, to, pos) => transfers.push([id, to, pos]),
      },
      zone === physics ? [{ kind, x: CAMP.x, z: CAMP.z, rotY: 0 }] : [],
      random,
      { membersOf: (id) => groupOf[id] ?? [] },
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
    quests: QuestLogData = emptyQuestLog(),
  ) => world.addPlayer(id, { name: id, model, level, xp: 0, inventory, quests, attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null }, pos);
  const kill = (playerId: string) => {
    const m = monster();
    let guard = 0;
    while (m.alive && guard++ < 100) {
      // Testene handler om, hvad drabet giver, ikke om raseriet rækker.
      const s = world.playersById.get(playerId)!.state;
      s.resource = s.maxResource;
      expect(world.useAbility(playerId, "slash", m.id)).toBeNull();
      seconds(GLOBAL_COOLDOWN);
    }
    return m;
  };

  beforeEach(() => create());

  it("spawner monstre i state", () => {
    expect(world.state.monsters.size).toBe(1);
    const m = monster();
    expect(m.state).toMatchObject({ kind: "skeleton_minion", hp: MONSTERS.skeleton_minion!.maxHp, dead: false });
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
    const p = addPlayer("a", at(20, 0));
    p.state.level = 3;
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
    expect(xp).toEqual([["a", { gained: xpForKill(MONSTERS.skeleton_minion!.xp, 1, 1), from: "Skeletlakaj" }]]);
    expect(p.state.xp).toBe(xpForKill(MONSTERS.skeleton_minion!.xp, 1, 1));
    expect(world.useAbility("a", "slash", m.id)).toBe("target");
    // Byttet samles op; derefter ligger liget lidt, forsvinder, og et nyt monster dukker op.
    expect(loot).toEqual([["a", { m: m.id, available: true }]]);
    world.takeLoot("a", m.id);
    expect(received[0]![1].copper).toBeGreaterThan(0);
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
    // 60 + 14 pr. niveau + 4 pr. resiliens (ridderen har 10 + 1 på niveau 2).
    expect(p.state.maxHp).toBe(118);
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
    const p = addPlayer("a", at(30, 0), 3);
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
    expect(p.inventory.copper).toBe(0);
  });

  it("en plads kan føde en sjælden variant, som er sejere, annonceres og tæller som sin slægtning", () => {
    create("skeleton_minion");
    addPlayer("a", at(0, 2.5), 5);
    const first = kill("a");
    ZoneWorld.rareSpawnChance = 1;
    seconds(MONSTER_RESPAWN_SECONDS + 1);
    expect(first.alive).toBe(false);
    const rare = [...world.monstersById.values()].at(-1)!;
    expect(rare.state.kind).toBe("rare_minion");
    expect(rare.def.rare).toBe(true);
    expect(rare.def.maxHp).toBeGreaterThan(MONSTERS.skeleton_minion!.maxHp * 2);
    expect(announcements.some((t) => t.includes(MONSTERS.rare_minion!.name))).toBe(true);
    ZoneWorld.rareSpawnChance = 0;
    expect(baseKind("rare_minion")).toBe("skeleton_minion");
    expect(baseKind("skeleton_king")).toBe("skeleton_king");
  });

  it("uden held er der ingen sjældne varianter (chancen er under 1 %)", () => {
    expect(RARE_SPAWN_CHANCE).toBeLessThan(0.01);
    create("skeleton_minion");
    expect(monster().state.kind).toBe("skeleton_minion");
  });

  it("et monster bærer sit udstyr synligt og taber det, når det dør", () => {
    // random = 0 fylder alle pladser med det første i tabellen.
    create("skeleton_minion", () => 0);
    const m = monster();
    expect(m.state).toMatchObject({ mainHand: "bone_blade", offHand: "small_bone_shield", head: "leather_cap" });
    expect(m.state.maxHp).toBe(MONSTERS.skeleton_minion!.maxHp + m.stats.health);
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
    expect(b.inventory.copper).toBeGreaterThan(0);
  });

  it("det der ikke er plads til i tasken, bliver på liget", () => {
    create("skeleton_minion", () => 0);
    const full: InventoryData = {
      copper: 0,
      bag: Array.from({ length: 20 }, () => ({ id: "dark_crystal", n: 20 })),
      equipment: {},
      keys: [], bags: [],
    };
    const p = addPlayer("a", at(0, 2.5), 5, "knight", full);
    const m = kill("a");
    world.takeLoot("a", m.id);
    expect(p.inventory.copper).toBe(35); // 1 sølv × 0,35
    expect(notices).toContain("Din taske er fuld.");
    expect(loot.at(-1)).toEqual(["a", { m: m.id, available: true }]);
    expect(m.state.mainHand).toBe("bone_blade");
    // Ni ting: skelettets udstyr, knogle, drik, pose og en genstand til de nye pladser (random = 0 rammer alt).
    for (let i = 0; i < 9; i++) p.inventory.take(i, 20);
    world.takeLoot("a", m.id);
    expect(loot.at(-1)).toEqual(["a", { m: m.id, available: false }]);
    expect(p.inventory.count("cloth_mask")).toBe(1);
    expect(p.inventory.count("bone_blade")).toBe(1);
    expect(p.inventory.count("bone")).toBe(1);
    expect(p.inventory.count("minor_potion")).toBe(1);
  });

  it("et ubevæbnet skelet slår svagere end et med våben", () => {
    const hit = (armed: boolean) => {
      create("skeleton_minion", () => 0.99);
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

  it("et monster finder vej uden om et hus", () => {
    const tavern = VILLAGE.find((v) => v.model === "tavern")!;
    world?.dispose();
    combat = [];
    world = new ZoneWorld(
      physics,
      new ZoneState({ zoneId: "test" }),
      { combat: (e) => combat.push(e), xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, notice: () => {}, chat: () => {}, cast: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {} },
      [{ kind: "skeleton_minion", x: tavern.x - 7, z: tavern.z, rotY: 0 }],
      () => 0.5,
    );
    const p = { x: tavern.x + 6, z: tavern.z };
    addPlayer("a", { x: p.x, y: terrainHeight(p.x, p.z), z: p.z, rotY: 0 });
    // Spilleren kan ikke ses gennem huset; monstret bliver ramt og går efter ham.
    monster().takeDamage(1, "a", world.time);
    seconds(8);
    const m = monster().body.state;
    expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeLessThan(2.5);
    expect(combat.some((e) => e.t === "a" && e.k === "damage")).toBe(true);
  });

  it("udstyr giver livspoint, rustning og skade", () => {
    const inventory = starterInventory("knight");
    inventory.bag[1] = { id: "bone_plate", n: 1 };
    const p = addPlayer("a", at(30, 0), 5, "knight", inventory);
    const before = { maxHp: p.state.maxHp, armor: p.stats.armor };
    world.inventoryAction("a", { op: "equip", i: 1 });
    // +20 liv og +3 resiliens (4 liv pr. point).
    expect(p.state.maxHp).toBe(before.maxHp + 20 + 3 * 4);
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
    const naked: InventoryData = { copper: 0, bag: [], equipment: {}, keys: [], bags: [] };
    const armored: InventoryData = { copper: 0, bag: [], equipment: { chest: "bone_plate", legs: "bone_greaves" }, keys: [], bags: [] };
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

  // --- Landsbyen, quests og handel ---

  const atNpc = (id: string) => {
    const npc = NPCS[id]!;
    const x = npc.x + Math.sin(npc.rotY) * 1.5;
    const z = npc.z + Math.cos(npc.rotY) * 1.5;
    return { x, y: terrainHeight(x, z), z, rotY: 0 };
  };

  it("en figur gemt et sted, hvor der nu står et hus, starter ved startpladsen", () => {
    const tavern = VILLAGE.find((v) => v.model === "tavern")!;
    const p = addPlayer("a", { x: tavern.x, y: 0, z: tavern.z, rotY: 0 });
    expect(Math.hypot(p.body.state.x, p.body.state.z)).toBeLessThanOrEqual(SPAWN_RADIUS + 0.01);
    const q = addPlayer("b", at(30, 0));
    expect(q.body.state.x).toBeCloseTo(CAMP.x + 30);
  });

  it("en kill-quest: tag imod, nedkæmp, aflevér og få belønningen", () => {
    const p = addPlayer("a", atNpc("ingrid"), 5);
    world.questAction("a", { op: "accept", q: "skeleton_plague", npc: "ingrid" });
    expect(p.quests.active.skeleton_plague).toEqual([0]);
    // For tidligt at aflevere.
    world.questAction("a", { op: "turnIn", q: "skeleton_plague", npc: "ingrid" });
    expect(notices.at(-1)).toBe("Du er ikke færdig endnu.");

    for (let i = 0; i < 6; i++) {
      seconds(MONSTER_RESPAWN_SECONDS + 1);
      const alive = [...world.monstersById.values()].find((m) => m.alive)!;
      const m = alive.body.state;
      p.body.setPosition(m.x + 2, m.y + 0.05, m.z);
      p.state.hp = p.state.maxHp;
      while (alive.alive) {
        expect(world.useAbility("a", "slash", alive.id)).toBeNull();
        seconds(GLOBAL_COOLDOWN);
      }
    }
    expect(p.quests.active.skeleton_plague).toEqual([6]);
    // Aflevering kræver, at man står ved Ingrid.
    world.questAction("a", { op: "turnIn", q: "skeleton_plague", npc: "ingrid" });
    expect(notices.at(-1)).toBe("Du er for langt fra Ingrid.");

    const pos = atNpc("ingrid");
    p.body.setPosition(pos.x, pos.y + 0.05, pos.z);
    const gold = p.inventory.copper;
    const potions = p.inventory.count("minor_potion");
    xp = [];
    world.questAction("a", { op: "turnIn", q: "skeleton_plague", npc: "ingrid" });
    expect(p.quests.done.has("skeleton_plague")).toBe(true);
    expect(p.quests.active.skeleton_plague).toBeUndefined();
    expect(p.inventory.copper).toBe(gold + 900);
    expect(p.inventory.count("minor_potion")).toBe(potions + 2);
    expect(xp.at(-1)?.[1]).toMatchObject({ gained: 160, from: "Skeletplagen" });
    // Den kan ikke tages igen.
    world.questAction("a", { op: "accept", q: "skeleton_plague", npc: "ingrid" });
    expect(notices.at(-1)).toBe("Den har du allerede klaret.");
  });

  it("tal-med- og besøgs-mål: beskeden afleveres hos den rigtige NPC, og stedet nås ved at stå der", () => {
    QUESTS.test_traad = {
      id: "test_traad",
      name: "Tråden",
      giver: "ingrid",
      level: 1,
      offer: "o",
      progress: "p",
      complete: "c",
      summary: "s",
      objectives: [
        { type: "talk", npc: "gunnar", text: "Hils fra Ingrid.", count: 1 },
        { type: "visit", zone: "start", x: 0, z: 0, radius: 4, label: "Pladsen", count: 1 },
      ],
      rewards: { xp: 10, gold: 1 },
    };
    try {
      const p = addPlayer("a", atNpc("ingrid"), 1);
      world.questAction("a", { op: "accept", q: "test_traad", npc: "ingrid" });
      // Forkert NPC eller for langt væk: intet sker.
      world.questAction("a", { op: "talk", q: "test_traad", npc: "ingrid" });
      expect(p.quests.active.test_traad).toEqual([0, 0]);
      world.questAction("a", { op: "talk", q: "test_traad", npc: "gunnar" });
      expect(p.quests.active.test_traad).toEqual([0, 0]);
      // Ved Gunnar: beskeden gives.
      const g = atNpc("gunnar");
      p.body.state.x = g.x;
      p.body.state.z = g.z;
      world.questAction("a", { op: "talk", q: "test_traad", npc: "gunnar" });
      expect(p.quests.active.test_traad).toEqual([1, 0]);
      expect(p.quests.status("test_traad", 1, p.inventory)).not.toBe("ready");
      // Stedet nås ved at stå inden for radius (kigges efter hvert halve sekund).
      p.body.state.x = 40;
      p.body.state.z = 40;
      seconds(1);
      expect(p.quests.active.test_traad).toEqual([1, 0]);
      p.body.state.x = 1;
      p.body.state.z = 1;
      seconds(1);
      expect(p.quests.active.test_traad).toEqual([1, 1]);
      expect(p.quests.status("test_traad", 1, p.inventory)).toBe("ready");
    } finally {
      delete QUESTS.test_traad;
    }
  });

  it("en collect-quest tager knoglerne og giver et våben til klassen", () => {
    const p = addPlayer("a", atNpc("gunnar"), 1, "mage");
    world.questAction("a", { op: "accept", q: "bones_for_the_forge", npc: "gunnar" });
    expect(notices.at(-1)).toBe("Dit niveau er for lavt.");
    p.state.level = 2;
    world.questAction("a", { op: "accept", q: "bones_for_the_forge", npc: "gunnar" });
    // Forkert NPC.
    world.questAction("a", { op: "turnIn", q: "bones_for_the_forge", npc: "ingrid" });
    expect(p.quests.active.bones_for_the_forge).toBeDefined();
    p.inventory.add("bone", 11);
    expect(p.quests.status("bones_for_the_forge", 2, p.inventory)).toBe("ready");
    world.questAction("a", { op: "turnIn", q: "bones_for_the_forge", npc: "gunnar" });
    expect(p.quests.done.has("bones_for_the_forge")).toBe(true);
    expect(p.inventory.count("bone")).toBe(3);
    expect(p.inventory.count("wand")).toBe(1);
  });

  it("en quest med valg: afleveringen kræver et gyldigt valg, og man får kun den valgte", () => {
    const original = QUESTS.bones_for_the_forge!;
    (QUESTS as Record<string, typeof original>).bones_for_the_forge = { ...original, rewards: { ...original.rewards, classItem: undefined, choose: ["potion", "minor_potion", "holy_rod", "wand"] } };
    try {
      const p = addPlayer("a", atNpc("gunnar"), 2, "mage");
      world.questAction("a", { op: "accept", q: "bones_for_the_forge", npc: "gunnar" });
      p.inventory.add("bone", 8);
      // holy_rod er kun til præster og vises ikke for en magiker.
      expect(rewardChoices(QUESTS.bones_for_the_forge!.rewards, "mage")).toEqual(["potion", "minor_potion", "wand"]);
      world.questAction("a", { op: "turnIn", q: "bones_for_the_forge", npc: "gunnar" });
      expect(notices.at(-1)).toBe("Vælg en belønning først.");
      world.questAction("a", { op: "turnIn", q: "bones_for_the_forge", npc: "gunnar", choice: 7 });
      expect(notices.at(-1)).toBe("Vælg en belønning først.");
      expect(p.quests.done.has("bones_for_the_forge")).toBe(false);
      const potions = p.inventory.count("potion");
      const minor = p.inventory.count("minor_potion");
      world.questAction("a", { op: "turnIn", q: "bones_for_the_forge", npc: "gunnar", choice: 0 });
      expect(p.quests.done.has("bones_for_the_forge")).toBe(true);
      expect(p.inventory.count("potion")).toBe(potions + 1);
      expect(p.inventory.count("minor_potion")).toBe(minor);
      expect(p.inventory.count("wand")).toBe(0);
    } finally {
      (QUESTS as Record<string, typeof original>).bones_for_the_forge = original;
    }
  });

  it("en quest kræver den forrige, og man kan opgive den", () => {
    const p = addPlayer("a", atNpc("halvard"), 5);
    world.questAction("a", { op: "accept", q: "dark_magic", npc: "halvard" });
    expect(notices.at(-1)).toBe("Den quest kan du ikke få endnu.");
    p.quests.done.add("skeleton_plague");
    world.questAction("a", { op: "accept", q: "dark_magic", npc: "halvard" });
    expect(p.quests.active.dark_magic).toEqual([0, 0]);
    world.questAction("a", { op: "abandon", q: "dark_magic" });
    expect(p.quests.active.dark_magic).toBeUndefined();
  });

  it("handelsmanden sælger og køber, men ikke det man skal bruge til en quest", () => {
    const p = addPlayer("a", atNpc("bertil"));
    const potions = p.inventory.count("minor_potion");
    world.shopAction("a", { op: "buy", npc: "bertil", item: "minor_potion" });
    expect(notices.at(-1)).toBe("Du har ikke penge nok.");
    p.inventory.copper = 2000;
    world.shopAction("a", { op: "buy", npc: "bertil", item: "minor_potion", n: 2 });
    expect(p.inventory.count("minor_potion")).toBe(potions + 2);
    const charm = p.character.attributes.cha;
    expect(p.inventory.copper).toBe(2000 - Math.round(buyPrice(2 * ITEMS.minor_potion!.value, charm) * priceFactor(p.standings.lindevang)));
    // Han sælger ikke sværd.
    world.shopAction("a", { op: "buy", npc: "bertil", item: "greatsword" });
    expect(notices.at(-1)).toBe("Den har han ikke.");

    p.inventory.add("dark_crystal", 3);
    const i = p.inventory.bag.findIndex((s) => s?.id === "dark_crystal");
    const gold = p.inventory.copper;
    world.shopAction("a", { op: "sell", npc: "bertil", i });
    expect(p.inventory.count("dark_crystal")).toBe(0);
    expect(p.inventory.copper).toBe(gold + sellPrice(3 * ITEMS.dark_crystal!.value, charm));

    p.inventory.add("bone", 2);
    p.state.level = 2;
    p.quests.accept("bones_for_the_forge", 2);
    world.shopAction("a", { op: "sell", npc: "bertil", i: p.inventory.bag.findIndex((s) => s?.id === "bone") });
    expect(notices.at(-1)).toBe("Den skal du bruge til en quest.");
    expect(p.inventory.count("bone")).toBe(2);

    // For langt væk.
    p.body.setPosition(0, 0.05, 0);
    world.shopAction("a", { op: "buy", npc: "bertil", item: "minor_potion" });
    expect(notices.at(-1)).toBe("Du er for langt fra Bertil.");
  });

  it("evner koster energi, og uden energi kan man ikke bruge dem", () => {
    const p = addPlayer("a", at(0, 2.5));
    const m = monster();
    expect(p.state).toMatchObject({ resource: 100, maxResource: 100 });
    expect(world.useAbility("a", "slash", m.id)).toBeNull();
    expect(p.state.resource).toBe(100 - ABILITIES.slash.cost);
    seconds(GLOBAL_COOLDOWN);
    p.state.resource = ABILITIES.shield_bash.cost - 1;
    expect(world.useAbility("a", "shield_bash", m.id)).toBe("resource");
    // Energien kommer hurtigt igen.
    seconds(1);
    expect(world.useAbility("a", "shield_bash", m.id)).toBeNull();
  });

  it("magikeren bruger mana, som afhænger af intelligens", () => {
    const p = addPlayer("a", at(0, 10), 1, "mage");
    // 40 + 9 pr. intelligens (13, +1 fra den spidse hat).
    expect(p.state).toMatchObject({ resource: 166, maxResource: 166 });
    expect(world.useAbility("a", "firebolt", monster().id)).toBeNull();
    expect(p.state.resource).toBe(166 - abilityCost(ABILITIES.firebolt, "mage", 1));
  });

  it("agilitet giver undvigelse og parering", () => {
    create("skeleton_minion", () => 0.01);
    const p = addPlayer("a", at(1.5, 0));
    const m = monster();
    world.monsterAttack(m, p);
    expect(combat.at(-1)).toMatchObject({ t: "a", k: "dodge", v: 0 });
    expect(p.state.hp).toBe(p.state.maxHp);
    // Uden våben kan man ikke parere: chancen er kun undvigelse.
    p.inventory.unequip("mainHand");
    p.applyEquipment();
    expect(p.character.parry).toBe(0);
    expect(p.character.dodge).toBeCloseTo(0.06);
  });

  it("frie point kan fordeles og gør figuren stærkere", () => {
    const p = addPlayer("a", at(30, 0), 3);
    const hp = p.state.maxHp;
    world.spendPoints("a", { res: 4, cha: 2 });
    expect(p.spent).toMatchObject({ res: 4, cha: 2 });
    expect(p.state.maxHp).toBe(hp + 16);
    // Niveau 3 giver 6 point; de er brugt.
    world.spendPoints("a", { str: 1 });
    expect(notices.at(-1)).toBe("Du har ikke så mange point.");
    world.spendPoints("a", { str: -1 });
    world.spendPoints("a", { magic: 1 });
    expect(notices.at(-1)).toBe("Det kan du ikke.");
    expect(p.spent.str).toBe(0);
  });
  describe("progression", () => {
    const gateSpot = (id: string) => {
      const g = GATES[id]!;
      return { x: g.x, y: ZONES[gateZone(g)].height(g.x, g.z), z: g.z, rotY: 0 };
    };
    const withKey = (key: string, model: "knight" | "mage" = "knight"): InventoryData => ({
      ...starterInventory(model),
      keys: [key],
    });

    it("porten er låst uden nøgle og giver en forklaring", () => {
      const p = addPlayer("a", gateSpot("crypt_entrance"), 5);
      world.useGate("a", { gate: "crypt_entrance" });
      expect(notices.at(-1)).toContain("Nøgle: Kryptnøgle");
      expect(p.body.state.x).toBeCloseTo(GATES.crypt_entrance!.x);
    });

    it("porten kræver også niveau", () => {
      addPlayer("a", gateSpot("crypt_entrance"), 3, "knight", withKey("crypt_key"));
      world.useGate("a", { gate: "crypt_entrance" });
      expect(notices.at(-1)).toContain("Niveau 4");
    });

    it("med nøgle og niveau sendes spilleren videre til kryptens rum, og nøglen bliver", () => {
      const p = addPlayer("a", gateSpot("crypt_entrance"), 5, "knight", withKey("crypt_key"));
      world.useGate("a", { gate: "crypt_entrance" });
      const gate = GATES.crypt_entrance!;
      expect(transfers).toEqual([["a", "crypt", { x: gate.toX, y: 0, z: gate.toZ, rotY: gate.toRotY }]]);
      expect(p.inventory.hasKey("crypt_key")).toBe(true);
      // Kun én overgang, selvom porten bruges igen, før rummet er forladt.
      world.useGate("a", { gate: "crypt_entrance" });
      expect(transfers).toHaveLength(1);
    });

    it("en port i krypten findes ikke i startzonen", () => {
      addPlayer("a", gateSpot("crypt_exit"), 5);
      world.useGate("a", { gate: "crypt_exit" });
      expect(transfers).toHaveLength(0);
    });

    it("ud af krypten fører til startzonen", () => {
      create("skeleton_minion", () => 0.5, crypt);
      addPlayer("a", gateSpot("crypt_exit"), 5);
      world.useGate("a", { gate: "crypt_exit" });
      expect(transfers[0]![1]).toBe("start");
    });

    it("man skal stå ved porten", () => {
      addPlayer("a", at(0, 0), 5, "knight", withKey("crypt_key"));
      world.useGate("a", { gate: "crypt_entrance" });
      expect(notices.at(-1)).toMatch(/for langt/);
    });

    it("kongens sal åbner først, når krypten er renset", () => {
      create("skeleton_minion", () => 0.5, crypt);
      const p = addPlayer("a", gateSpot("crypt_inner"), 6);
      world.useGate("a", { gate: "crypt_inner" });
      expect(p.body.state.z).toBeCloseTo(GATES.crypt_inner!.z);
      const done: QuestLogData = { active: {}, done: ["crypt_cleansing"] };
      world.removePlayer("a");
      const q = addPlayer("b", gateSpot("crypt_inner"), 6, "knight", starterInventory("knight"), done);
      world.useGate("b", { gate: "crypt_inner" });
      expect(q.body.state.z).toBeCloseTo(GATES.crypt_inner!.toZ);
    });

    it("quest-belønningen kryptnøglen havner på nøgleringen, ikke i tasken", () => {
      const p = addPlayer("a", at(0, 0), 5);
      const quest = QUESTS.captains_key!;
      const npc = NPCS[quest.giver]!;
      p.body.setPosition(npc.x, terrainHeight(npc.x, npc.z), npc.z);
      p.syncFromBody();
      p.quests.done.add("skeleton_plague");
      p.quests.done.add("dark_magic");
      world.questAction("a", { op: "accept", q: quest.id, npc: npc.id });
      p.quests.active[quest.id] = [1];
      world.questAction("a", { op: "turnIn", q: quest.id, npc: npc.id });
      expect(p.inventory.hasKey("crypt_key")).toBe(true);
      expect(p.inventory.count("crypt_key")).toBe(0);
    });

    it("en skjult NPC kan hverken tales med eller handle", () => {
      const p = addPlayer("a", at(0, 0), 5);
      const eira = NPCS.eira!;
      p.body.setPosition(eira.x, terrainHeight(eira.x, eira.z), eira.z);
      p.syncFromBody();
      p.inventory.copper = 100_000;
      world.shopAction("a", { op: "buy", npc: "eira", item: "potion" });
      expect(p.inventory.copper).toBe(100_000);
      p.quests.done.add("crypt_cleansing");
      world.shopAction("a", { op: "buy", npc: "eira", item: "potion" });
      expect(p.inventory.copper).toBeLessThan(100_000);
    });

    it("sjældent udstyr er ikke til salg, og Eira giver kongens rustning for krystaller", () => {
      const p = addPlayer("a", at(0, 0), 6);
      const eira = NPCS.eira!;
      p.body.setPosition(eira.x, terrainHeight(eira.x, eira.z), eira.z);
      p.syncFromBody();
      p.quests.done.add("crypt_cleansing");
      p.inventory.copper = 1_000_000;
      p.inventory.add("dark_crystal", 8);
      world.shopAction("a", { op: "buy", npc: "eira", item: "bone_plate" });
      expect(notices.at(-1)).toBe("Den har han ikke.");
      p.state.level = 7;
      world.questAction("a", { op: "accept", q: "kongens_rustning", npc: "eira" });
      expect(p.quests.active.kongens_rustning).toBeUndefined();
      p.inventory.add("kings_seal", 1);
      world.questAction("a", { op: "accept", q: "kongens_rustning", npc: "eira" });
      world.questAction("a", { op: "turnIn", q: "kongens_rustning", npc: "eira", choice: 0 });
      // Ridderen får brynjen i sin egen type (6.198).
      expect(p.inventory.count("bone_plate_plate")).toBe(1);
      expect(p.inventory.count("dark_crystal")).toBe(0);
    });

    it("kongen giver sit segl, og kun den der har renset krypten får udstyret", () => {
      create("skeleton_king", () => 0);
      const p = addPlayer("a", at(0, 2.5), 10, "knight", starterInventory("knight"), { active: {}, done: ["crypt_cleansing"] });
      p.state.maxHp = 99999;
      p.state.hp = 99999;
      const m = monster();
      m.state.hp = 1;
      expect(world.useAbility("a", "slash", m.id)).toBeNull();
      seconds(1);
      expect(m.alive).toBe(false);
      world.takeLoot("a", m.id);
      expect(p.inventory.hasKey("kings_seal")).toBe(true);
    });
  });
  describe("gruppe", () => {
    const group = (...ids: string[]) => {
      for (const id of ids) groupOf[id] = ids;
    };

    const gained = (id: string) => xp.filter(([who]) => who === id).map(([, e]) => e.gained);
    /** Et slag, der ikke dræber, så spilleren har været med. */
    const poke = (id: string) => (world as unknown as { wound(m: unknown, id: string, n: number): boolean }).wound(monster(), id, 1);

    it("alle, der var med i kampen, får fuld erfaring, også i gruppe", () => {
      create("skeleton_warrior");
      const ids = ["a", "b", "c", "d", "e", "f"];
      ids.forEach((id, i) => addPlayer(id, at(i * 0.5, 2.5), 3));
      group("a", "b", "c", "d", "e");
      ids.forEach(poke);
      kill("a");
      for (const id of ids) expect(gained(id)).toEqual([48]);
      expect(xp.find(([who]) => who === "b")![1].group).toBe(5);
    });

    it("et gruppemedlem i kamp ved siden af får en tiendedel, og et, der bare står der, får intet", () => {
      create("skeleton_warrior", () => 0);
      addPlayer("a", at(0, 2.5), 3);
      const b = addPlayer("b", at(1, 3), 3);
      addPlayer("c", at(-1, 3), 3);
      group("a", "b", "c");
      b.lastAbilityAt = world.time;
      kill("a");
      expect(gained("a")).toEqual([48]);
      expect(gained("b")).toEqual([5]);
      expect(gained("c")).toEqual([]);
      world.takeLoot("c", monster().id);
      expect(received.some(([who]) => who === "c")).toBe(false);
    });

    it("en fremmed, som monstret kun har set, får intet; en, der har helet, får sin del", () => {
      create("skeleton_warrior");
      addPlayer("a", at(0, 2.5), 3);
      addPlayer("b", at(1, 3), 3);
      addPlayer("c", at(-1, 3), 3);
      monster().engage("b", 0);
      monster().engage("c", 4);
      kill("a");
      expect(gained("b")).toEqual([]);
      expect(gained("c")).toEqual([48]);
    });

    it("drabet tæller for questen hos alle i gruppen, der har den (også dem der ikke slog)", () => {
      create("skeleton_minion");
      const withQuest: QuestLogData = { active: { skeleton_plague: [0] }, done: [] };
      addPlayer("a", at(0, 2.5), 2);
      const b = addPlayer("b", at(1, 3), 2, "knight", starterInventory("knight"), withQuest);
      const c = addPlayer("c", at(-1, 3), 2);
      group("a", "b", "c");
      kill("a");
      expect(b.quests.active.skeleton_plague).toEqual([1]);
      expect(c.quests.active.skeleton_plague).toBeUndefined();
    });

    it("en spiller alene får stadig fuld erfaring", () => {
      create("skeleton_warrior");
      addPlayer("a", at(0, 2.5), 3);
      kill("a");
      expect(xp[0]![1]).toMatchObject({ gained: 48 });
      expect(xp[0]![1].group).toBeUndefined();
    });

    it("et medlem langt væk deler ikke", () => {
      create("skeleton_warrior");
      addPlayer("a", at(0, 2.5), 3);
      // Et frit sted langt væk (ikke inde i et træ).
      let far = at(75, 0);
      for (let dz = 0; physics.overlapsStatic(far, 0.5, 1); dz += 2) far = at(75, dz);
      addPlayer("b", far, 3);
      group("a", "b");
      kill("a");
      expect(xp.filter(([who]) => who === "b")).toHaveLength(0);
      expect(xp.find(([who]) => who === "a")![1].gained).toBe(48);
    });

    it("hver, der var med, finder sine egne mønter", () => {
      create("skeleton_warrior", () => 0); // mønter: mindst 3 sølv × 0,35 = 105 kobber
      addPlayer("a", at(0, 2.5), 3);
      addPlayer("b", at(1, 3), 3);
      group("a", "b");
      poke("b");
      kill("a");
      world.takeLoot("a", monster().id);
      world.takeLoot("b", monster().id);
      for (const id of ["a", "b"]) expect(received.find(([who]) => who === id)?.[1].copper).toBe(105);
    });

    it("udstyr af kvalitet rulles der om, og kun vinderen får det", () => {
      create("skeleton_warrior", () => 0);
      addPlayer("a", at(0, 2.5), 3);
      addPlayer("b", at(1, 3), 3);
      group("a", "b");
      const gear = monster().gear;
      const rare = Object.values(gear).filter((id) => id && ITEMS[id]!.rarity !== "common");
      poke("b");
      kill("a");
      expect(rare.length).toBeGreaterThan(0);
      expect(chats.some(([, t]) => t.startsWith("Rul om"))).toBe(true);
      world.takeLoot("a", monster().id);
      world.takeLoot("b", monster().id);
      for (const id of rare) {
        const owners = ["a", "b"].filter((who) => world.playersById.get(who)!.inventory.count(id!) > 0);
        expect(owners).toHaveLength(1);
      }
    });
  });

  describe("tilpasset antallet af spillere (6.170)", () => {
    const hit = (id: string, n = 1) => (world as unknown as { wound(m: unknown, id: string, n: number): boolean }).wound(monster(), id, n);

    it("en boss' liv følger dem, der kæmper, og andelen bevares", () => {
      create("skeleton_warlord");
      const boss = monster();
      const base = boss.state.maxHp;
      const level = boss.def.level;
      addPlayer("a", at(0, 2.5), level);
      hit("a", Math.round(base / 2));
      expect(boss.state.maxHp).toBe(base);
      const share = boss.state.hp / base;
      addPlayer("b", at(1, 2.5), level);
      hit("b", 0);
      expect(boss.state.maxHp).toBe(Math.round(base * 1.6));
      expect(boss.state.hp / boss.state.maxHp).toBeCloseTo(share, 2);
      // En, der er alt for lav, gør den ikke sejere.
      addPlayer("c", at(-1, 2.5), Math.max(1, level - 5));
      hit("c", 0);
      expect(boss.state.maxHp).toBe(Math.round(base * 1.6));
      world.removePlayer("b");
      seconds(1.1);
      expect(boss.state.maxHp).toBe(base);
    });

    it("et almindeligt monster ændrer sig ikke", () => {
      create("skeleton_warrior");
      const before = monster().state.maxHp;
      for (const id of ["a", "b", "c"]) addPlayer(id, at(0, 2.5), 3), hit(id);
      expect(monster().state.maxHp).toBe(before);
    });
  });
});
