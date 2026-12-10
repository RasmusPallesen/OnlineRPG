import { beforeAll, describe, expect, it } from "vitest";
import {
  MIN_RANGED_DISTANCE,
  NO_ATTRIBUTES,
  SIM_DT,
  ZonePhysics,
  ZoneState,
  emptyQuestLog,
  loadRapier,
  starterInventory,
  terrainHeight,
  weaponOf,
  type CharacterModel,
  type CombatEvent,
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
const at = (dx: number, dz: number) => {
  const x = CAMP.x + dx;
  const z = CAMP.z + dz;
  return { x, y: terrainHeight(x, z), z, rotY: 0 };
};

/** Et monster ved lejren og en spiller `distance` meter fra det. */
function setup(kind: MonsterKind, model: CharacterModel, distance: number, level = 5) {
  const combat: CombatEvent[] = [];
  const notices: string[] = [];
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "start" }),
    {
      combat: (e) => combat.push(e), xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {},
      notice: (_id, text) => notices.push(text), cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {},
      transfer: () => {},
    },
    [{ kind, x: CAMP.x, z: CAMP.z, rotY: 0 }],
    seeded(11),
  );
  const seconds = (s: number) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) world.tick();
  };
  const p = world.addPlayer("p", { name: "p", model, level, xp: 0, inventory: starterInventory(model), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null }, at(0, distance));
  const monster = [...world.monstersById.values()][0]!;
  /** Binder monstret til pladsen, så afstanden ikke ændrer sig under testen. */
  const root = () => monster.statuses.apply("rooted", world.time, "p", 0, 600);
  const autos = () => combat.filter((e) => e.s === "p" && e.a === "auto");
  const equip = (main: string, off?: string) => {
    p.inventory.equipment.mainHand = main;
    if (off) p.inventory.equipment.offHand = off;
    else delete p.inventory.equipment.offHand;
    p.applyEquipment();
  };
  return { world, combat, notices, seconds, p, monster, autos, equip, root };
}

describe("auto-angreb", () => {
  it("slår med våbnets hastighed, når målet er inden for rækkevidde", () => {
    const t = setup("skeleton_minion", "knight", 2.5);
    expect(t.world.setAutoAttack("p", t.monster.id)).toBeNull();
    expect(t.p.state.auto).toBe(t.monster.id);
    t.seconds(7);
    const speed = weaponOf("worn_sword")!.speed;
    const n = t.autos().length;
    expect(n).toBeGreaterThanOrEqual(2);
    expect(n).toBeLessThanOrEqual(Math.ceil(7 / speed));
    expect(t.autos().every((e) => e.k === "damage" && e.v > 0)).toBe(true);
  });

  it("slår ikke uden for rækkevidde, og uden at være slået til", () => {
    const far = setup("skeleton_minion", "knight", 12);
    far.root();
    far.seconds(6);
    expect(far.autos().length).toBe(0);

    const off = setup("skeleton_minion", "knight", 2.5);
    off.seconds(6);
    expect(off.autos().length).toBe(0);
  });

  it("en evne tager auto-angrebets plads: der kommer ikke et slag lige efter", () => {
    const t = setup("skeleton_warrior", "knight", 2.5, 8);
    t.world.setAutoAttack("p", t.monster.id);
    t.seconds(3.2);
    const before = t.autos().length;
    expect(before).toBeGreaterThan(0);
    expect(t.world.useAbility("p", "slash", t.monster.id)).toBeNull();
    // Mindre end et våbenslag efter evnen: intet automatisk slag.
    t.seconds(weaponOf("worn_sword")!.speed - 0.4);
    expect(t.autos().length).toBe(before);
    t.seconds(1.2);
    expect(t.autos().length).toBe(before + 1);
  });

  it("en nærkampsevne slår auto-angreb til, og auto-angrebet slutter, når målet dør eller man selv dør", () => {
    const t = setup("skeleton_minion", "knight", 2.5, 8);
    expect(t.p.state.auto).toBe("");
    expect(t.world.useAbility("p", "slash", t.monster.id)).toBeNull();
    expect(t.p.state.auto).toBe(t.monster.id);
    t.monster.takeDamage(10000, "p", t.world.time);
    t.seconds(0.2);
    expect(t.p.state.auto).toBe("");

    const u = setup("skeleton_minion", "knight", 2.5);
    u.world.setAutoAttack("p", u.monster.id);
    expect(u.world.setAutoAttack("p", "")).toBeNull();
    expect(u.p.state.auto).toBe("");
  });

  it("en stav har intet auto-angreb", () => {
    const t = setup("skeleton_minion", "mage", 2.5);
    expect(t.world.setAutoAttack("p", t.monster.id)).toBe("weapon");
  });

  it("uden våben slås der med næverne", () => {
    const t = setup("skeleton_minion", "knight", 2.5);
    t.equip("", undefined);
    delete t.p.inventory.equipment.mainHand;
    t.p.applyEquipment();
    expect(t.world.setAutoAttack("p", t.monster.id)).toBeNull();
    t.seconds(4);
    expect(t.autos().length).toBeGreaterThan(0);
  });
});

describe("skydevåben", () => {
  it("skyder på afstand, men ikke på mål, der er for tæt på", () => {
    const near = setup("skeleton_warrior", "rogue", 2.5);
    near.equip("light_crossbow");
    expect(near.world.setAutoAttack("p", near.monster.id)).toBeNull();
    near.root();
    near.seconds(5);
    expect(near.autos().length).toBe(0);
    expect(near.notices.some((n) => n.includes("For tæt"))).toBe(true);

    const far = setup("skeleton_warrior", "rogue", 9);
    far.equip("light_crossbow");
    far.root();
    far.world.setAutoAttack("p", far.monster.id);
    far.seconds(6);
    expect(far.autos().length).toBeGreaterThan(0);
  });

  it("nærkampsevner kan ikke bruges med et skydevåben i hånden", () => {
    const t = setup("skeleton_warrior", "rogue", 2.5, 8);
    t.equip("light_crossbow");
    expect(t.world.useAbility("p", "stab", t.monster.id)).toBe("weapon");
    t.equip("worn_knife", "worn_offhand_knife");
    expect(t.world.useAbility("p", "stab", t.monster.id)).toBeNull();
  });
});

describe("skytter i nærkamp", () => {
  it("skifter til hænder, når en spiller kommer for tæt på, og tilbage på afstand", () => {
    const t = setup("skeleton_rogue", "knight", MIN_RANGED_DISTANCE + 6);
    const m = t.monster;
    expect(m.shooter).toBe(true);
    t.world.useAbility("p", "slash", m.id);
    m.takeDamage(1, "p", t.world.time);
    t.seconds(1);
    expect(m.meleeMode).toBe(false);
    expect(t.combat.filter((e) => e.s === m.id).every((e) => !e.m)).toBe(true);

    // Spilleren går helt tæt på.
    t.p.body.setPosition?.(at(0, 1.5).x, at(0, 1.5).y, at(0, 1.5).z);
    t.seconds(2.5);
    expect(m.meleeMode).toBe(true);
    expect(m.state.mainHand).toBe("");
    expect(m.attackRange).toBeLessThan(MIN_RANGED_DISTANCE);
    const closeHits = t.combat.filter((e) => e.s === m.id && e.m);
    expect(closeHits.length).toBeGreaterThan(0);
  });

  it("bruger et nærkampsvåben i den anden hånd, hvis den har et", () => {
    const t = setup("skeleton_rogue", "knight", 2);
    const m = t.monster;
    delete m.gear.offHand;
    expect(m.closeWeapon).toBeNull();
    m.gear.offHand = "sharp_offhand_knife";
    expect(m.closeWeapon).toBe("sharp_offhand_knife");
    // Et skjold er ikke et våben.
    m.gear.offHand = "small_bone_shield";
    expect(m.closeWeapon).toBeNull();
  });
});
