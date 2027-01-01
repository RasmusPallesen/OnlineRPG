import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ABILITIES,
  GLOBAL_COOLDOWN,
  NO_ATTRIBUTES,
  NPCS,
  SPECS,
  SPEC_ABILITIES,
  respecCost,
  SIM_DT,
  ZonePhysics,
  ZoneState,
  emptyQuestLog,
  loadRapier,
  starterInventory,
  terrainHeight,
  type CastEvent,
  type CharacterModel,
  type SpecId,
  type CombatEvent,
  type SpellEvent,
  isRangedAbility,
} from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  physics = new ZonePhysics(await loadRapier());
});

const CAMP = { x: 0, z: 46 };
const at = (dx: number, dz: number) => {
  const x = CAMP.x + dx;
  const z = CAMP.z + dz;
  return { x, y: terrainHeight(x, z), z, rotY: 0 };
};

describe("evner", () => {
  let world: ZoneWorld;
  let combat: CombatEvent[];
  let casts: CastEvent[];
  let spells: SpellEvent[];
  let groupOf: Record<string, string[]>;

  const create = (monsters = 1) => {
    // (kaldere der vil have seje monstre, kalder sturdy() bagefter)
    world?.dispose();
    combat = [];
    casts = [];
    spells = [];
    groupOf = {};
    world = new ZoneWorld(
      physics,
      new ZoneState({ zoneId: "test" }),
      {
        combat: (e) => combat.push(e),
        xp: () => {},
        announce: () => {},
        inventory: () => {},
        loot: () => {},
        received: () => {},
        notice: () => {},
        cast: (_id, e) => casts.push(e),
        spell: (e) => spells.push(e),
        chat: () => {},
        quests: () => {},
        attributes: () => {}, factions: () => {}, transfer: () => {},
      },
      Array.from({ length: monsters }, (_, i) => ({ kind: "skeleton_minion" as const, x: CAMP.x + i * 1.5, z: CAMP.z, rotY: 0 })),
      () => 0.5,
      { membersOf: (id) => groupOf[id] ?? [] },
    );
  };
  /** Gør monstrene seje, så evner kan afprøves uden at de dør. */
  const sturdy = () => {
    for (const m of world.monstersById.values()) {
      m.state.maxHp = 100000;
      m.state.hp = 100000;
    }
  };
  const seconds = (s: number) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) world.tick();
  };
  const mobs = () => [...world.monstersById.values()];
  const add = (id: string, model: CharacterModel, pos: ReturnType<typeof at>, level = 10, spec: SpecId | null = null) =>
    world.addPlayer(
      id,
      { name: id, model, level, xp: 0, inventory: starterInventory(model), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec, actionBar: null },
      pos,
    );
  /** Lader fælles og egen nedkøling løbe ud. */
  const ready = () => seconds(GLOBAL_COOLDOWN + 0.2);

  beforeEach(() => {
    create();
    sturdy();
  });

  it("magikeren fremmaner en fakkel i venstre hånd, der brænder ud efter 10 minutter", () => {
    const p = add("m", "mage", at(0, 8));
    expect(world.useAbility("m", "conjure_torch", "")).toBeNull();
    seconds(1.6);
    expect(p.inventory.equipment.offHand).toBe("conjured_torch");
    expect(p.state.offHand).toBe("conjured_torch");
    // Staven bliver i højre hånd.
    expect(p.state.mainHand).toBe("apprentice_staff");
    seconds(600);
    expect(p.inventory.equipment.offHand).toBeUndefined();
    expect(p.state.offHand).toBe("");
  });

  it("den fremmanede fakkel kræver plads i tasken til det, der sidder i venstre hånd", () => {
    const p = add("m", "mage", at(0, 8));
    p.inventory.add("spellbook", 1);
    p.inventory.equip(p.inventory.bag.findIndex((s) => s?.id === "spellbook"), 10);
    p.inventory.add("bone", 1000);
    expect(world.useAbility("m", "conjure_torch", "")).toBe("full");
  });

  it("evner kræver det rigtige niveau", () => {
    add("a", "knight", at(0, 2.5), 1);
    expect(world.useAbility("a", "shield_wall", "")).toBe("level");
    expect(world.useAbility("a", "slash", mobs()[0]!.id)).toBeNull();
  });

  it("skjoldslag bedøver, så monstret ikke slår", () => {
    const p = add("a", "knight", at(0, 2.5));
    const m = mobs()[0]!;
    expect(world.useAbility("a", "shield_bash", m.id)).toBeNull();
    expect(m.statuses.stunned).toBe(true);
    expect(m.state.statuses).toContain("stunned");
    const hp = p.state.hp;
    seconds(1.5);
    expect(p.state.hp).toBe(hp);
    seconds(2);
    expect(m.statuses.stunned).toBe(false);
    expect(p.state.hp).toBeLessThan(hp);
  });

  it("udfordring tvinger monstret over på ridderen, selv om en anden gør mere skade", () => {
    const knight = add("k", "knight", at(0, 2.5));
    const mage = add("m", "mage", at(0, 6));
    const m = mobs()[0]!;
    world.useAbility("m", "firebolt", m.id);
    world.useAbility("m", "firebolt", m.id);
    seconds(1.5);
    expect(m.state.target).toBe("m");
    expect(world.useAbility("k", "challenge", m.id)).toBeNull();
    seconds(0.5);
    expect(m.state.target).toBe("k");
    expect(knight.state.hp).toBeLessThanOrEqual(knight.state.maxHp);
    expect(mage.alive).toBe(true);
    // Erfaringen følger stadig skaden, ikke trusselsfaktoren.
    expect(m.threat.get("k") ?? 0).toBe(0);
    expect(m.threat.get("m") ?? 0).toBeGreaterThan(0);
  });

  it("barbaren bygger raseri op af at slå, og hvirvelhug rammer alle omkring", () => {
    create(3);
    sturdy();
    const p = add("b", "barbarian", at(0.5, 2.5));
    expect(p.state.resource).toBe(0);
    expect(world.useAbility("b", "cleave", mobs()[0]!.id)).toBe("resource");
    expect(world.useAbility("b", "axe_chop", mobs()[0]!.id)).toBeNull();
    expect(p.state.resource).toBe(ABILITIES.axe_chop.gain);
    p.state.resource = 50;
    ready();
    expect(world.useAbility("b", "cleave", "")).toBeNull();
    const hit = combat.filter((e) => e.a === "cleave" && e.k === "damage");
    expect(hit.length).toBeGreaterThanOrEqual(2);
    expect(p.state.resource).toBeGreaterThanOrEqual(50 - ABILITIES.cleave.cost + (ABILITIES.cleave.gain ?? 0));
  });

  it("raseri vokser af at blive ramt og falder uden for kamp", () => {
    const p = add("b", "barbarian", at(0, 1.5));
    const m = mobs()[0]!;
    world.monsterAttack(m, p);
    expect(p.state.resource).toBeGreaterThan(0);
    // Ud af syne og ude af kamp: raseriet forsvinder.
    p.body.setPosition(CAMP.x + 80, terrainHeight(CAMP.x + 80, CAMP.z), CAMP.z);
    p.state.resource = 40;
    seconds(30);
    expect(p.state.resource).toBeLessThan(40);
  });

  it("skyggen bruger kombinationspoint på afslutninger", () => {
    const p = add("r", "rogue", at(0, 2.2));
    const m = mobs()[0]!;
    expect(world.useAbility("r", "eviscerate", m.id)).toBe("combo");
    world.useAbility("r", "stab", m.id);
    ready();
    world.useAbility("r", "stab", m.id);
    expect(p.state.combo).toBe(2);
    ready();
    expect(world.useAbility("r", "eviscerate", m.id)).toBeNull();
    expect(p.state.combo).toBe(0);
    const hit = combat.filter((e) => e.a === "eviscerate")[0]!;
    // To punkter giver 1,5 gange grundskaden.
    const single = ABILITIES.eviscerate.power;
    expect(hit.v).toBeGreaterThanOrEqual(Math.round(single[0] * 1.2));
  });

  it("kombinationspoint forsvinder efter et stykke tid", () => {
    const p = add("r", "rogue", at(0, 2.2));
    world.useAbility("r", "stab", mobs()[0]!.id);
    expect(p.state.combo).toBe(1);
    seconds(11);
    expect(p.state.combo).toBe(0);
  });

  it("blødning giver skade over tid, og dræber monstret hvis det er svagt nok", () => {
    const p = add("r", "rogue", at(0, 2.2));
    const m = mobs()[0]!;
    world.useAbility("r", "stab", m.id);
    ready();
    world.useAbility("r", "rend", m.id);
    const before = m.state.hp;
    seconds(4.1);
    expect(m.state.hp).toBeLessThan(before);
    expect(combat.some((e) => e.a === "bleeding" && e.k === "damage")).toBe(true);
    expect(p.state.combo).toBe(0);
  });

  it("frostlanse har casttid og afbrydes af bevægelse", () => {
    const p = add("m", "mage", at(0, 10));
    const m = mobs()[0]!;
    expect(world.useAbility("m", "frost_lance", m.id)).toBeNull();
    expect(casts.at(-1)).toMatchObject({ a: "frost_lance", d: 1.5 });
    expect(world.useAbility("m", "firebolt", m.id)).toBe("busy");
    seconds(1);
    expect(combat.some((e) => e.a === "frost_lance")).toBe(false);
    seconds(0.6);
    expect(combat.some((e) => e.a === "frost_lance" && e.k === "damage")).toBe(true);
    expect(m.statuses.has("slowed")).toBe(true);
    expect(p.state.resource).toBeLessThan(p.state.maxResource);

    ready();
    seconds(1);
    expect(world.useAbility("m", "frost_lance", m.id)).toBeNull();
    world.receiveInput("m", { inputs: [[1, 1, 0, 0, 0]] });
    seconds(0.1);
    expect(casts.at(-1)).toMatchObject({ a: "frost_lance", d: 0 });
    expect(p.cast).toBeNull();
  });

  it("effektbeskeder: cast, affyring med de ramte og afbrudt cast", () => {
    add("m", "mage", at(0, 10));
    const m = mobs()[0]!;
    expect(world.useAbility("m", "frost_lance", m.id)).toBeNull();
    expect(spells.at(-1)).toEqual({ s: "m", a: "frost_lance", p: "cast", d: 1.5 });
    seconds(1.6);
    expect(spells.at(-1)).toEqual({ s: "m", a: "frost_lance", p: "fire", t: [m.id] });

    ready();
    expect(world.useAbility("m", "mend", "")).toBeNull();
    expect(spells.at(-1)).toMatchObject({ s: "m", a: "mend", p: "fire", t: ["m"] });

    ready();
    seconds(1);
    expect(world.useAbility("m", "frost_lance", m.id)).toBeNull();
    world.receiveInput("m", { inputs: [[1, 1, 0, 0, 0]] });
    seconds(0.1);
    expect(spells.at(-1)).toEqual({ s: "m", a: "frost_lance", p: "stop" });
  });

  it("assist: gavnlige evner med et monster som mål rammer dets offer, hvis det er en makker", () => {
    const priest = add("p", "priest", at(0, 8));
    const knight = add("k", "knight", at(0, 4));
    const m = mobs()[0]!;
    m.state.target = "k";
    knight.state.hp = 10;
    groupOf.p = ["p", "k"];
    groupOf.k = ["p", "k"];
    expect(world.useAbility("p", "holy_light", m.id)).toBeNull();
    seconds(1.7);
    expect(knight.state.hp).toBeGreaterThan(10);
    expect(combat.some((e) => e.a === "holy_light" && e.t === "k" && e.k === "heal")).toBe(true);
    expect(priest.state.hp).toBe(priest.state.maxHp);
  });

  it("assist: ikke i gruppe (eller offeret er en fremmed) ender evnen på en selv", () => {
    const priest = add("p", "priest", at(0, 8));
    const knight = add("k", "knight", at(0, 4));
    const m = mobs()[0]!;
    m.state.target = "k";
    knight.state.hp = 10;
    priest.state.hp = priest.state.maxHp - 20;
    ready();
    expect(world.useAbility("p", "holy_light", m.id)).toBeNull();
    seconds(1.7);
    expect(knight.state.hp).toBeLessThanOrEqual(10);
    expect(priest.state.hp).toBeGreaterThan(priest.state.maxHp - 20);
  });

  it("støtte: knust rustning, svækkelse og fastfrysning virker på monstre", () => {
    const barb = add("b", "barbarian", at(0, 2.5), 10);
    const mage = add("m", "mage", at(0, 8), 10);
    const fill = () => {
      barb.state.resource = barb.state.maxResource;
      mage.state.resource = mage.state.maxResource;
    };
    fill();
    const m = mobs()[0]!;
    expect(world.useAbility("b", "sunder", m.id)).toBeNull();
    expect(m.statuses.has("sundered")).toBe(true);
    expect(m.statuses.taken).toBeCloseTo(1.15);
    fill();
    expect(world.useAbility("m", "vulnerability", m.id)).toBeNull();
    expect(m.statuses.taken).toBeCloseTo(1.15);
    ready();
    fill();
    expect(world.useAbility("m", "deep_freeze", m.id)).toBeNull();
    expect(m.statuses.stunned).toBe(true);
    ready();
    fill();
    expect(world.useAbility("b", "hamstring", m.id)).toBeNull();
    expect(m.statuses.has("slowed")).toBe(true);
  });

  it("rens fjerner skadelige statuser, og skjoldkreds og mod rammer hele gruppen", () => {
    const priest = add("p", "priest", at(0, 8));
    const knight = add("k", "knight", at(0, 4));
    groupOf.p = ["p", "k"];
    groupOf.k = ["p", "k"];
    knight.statuses.apply("burning", world.time, "x", 3);
    knight.statuses.apply("protected", world.time, "x");
    expect(world.useAbility("p", "cleanse", "k")).toBeNull();
    expect(knight.statuses.has("burning")).toBe(false);
    expect(knight.statuses.has("protected")).toBe(true);

    ready();
    expect(world.useAbility("k", "aegis", "")).toBeNull();
    expect(priest.statuses.has("aegis")).toBe(true);
    expect(knight.statuses.has("aegis")).toBe(true);
    expect(priest.statuses.absorb(1000)).toBeLessThan(1000);

    ready();
    expect(world.useAbility("k", "courage", "")).toBeNull();
    expect(priest.statuses.has("courage")).toBe(true);
    ready();
    expect(world.useAbility("p", "blessing_might", "")).toBeNull();
    expect(knight.statuses.has("blessing_might")).toBe(true);
  });

  it("røgbomben sænker og blænder alle omkring skyggen", () => {
    create(2);
    sturdy();
    add("r", "rogue", at(0.5, 2.5), 10);
    expect(world.useAbility("r", "smoke_bomb", "")).toBeNull();
    for (const m of mobs()) {
      expect(m.statuses.has("slowed")).toBe(true);
      expect(m.statuses.has("blinded")).toBe(true);
    }
  });

  it("setTarget gemmer kun gyldige mål", () => {
    const p = add("a", "knight", at(0, 2.5));
    world.setTarget("a", mobs()[0]!.id);
    expect(p.state.target).toBe(mobs()[0]!.id);
    world.setTarget("a", "findes-ikke");
    expect(p.state.target).toBe("");
  });

  it("præsten heler en makker med casttid, og barrieren optager monsterets slag", () => {
    const priest = add("p", "priest", at(0, 8));
    const knight = add("k", "knight", at(0, 4));
    knight.state.hp = 10;
    // Uden mål heler man sig selv; med et mål heler man en makker.
    expect(world.useAbility("p", "holy_light", "k")).toBeNull();
    seconds(1.7);
    expect(knight.state.hp).toBeGreaterThan(10);
    expect(combat.some((e) => e.a === "holy_light" && e.t === "k" && e.k === "heal")).toBe(true);
    expect(priest.state.hp).toBe(priest.state.maxHp);

    ready();
    expect(world.useAbility("p", "faith_shield", "k")).toBeNull();
    expect(knight.statuses.has("faith_shield")).toBe(true);
    const hp = knight.state.hp;
    world.monsterAttack(mobs()[0]!, knight);
    expect(knight.state.hp).toBe(hp);
    expect(combat.at(-1)).toMatchObject({ k: "absorb", t: "k" });
  });

  it("helbredelse for langt væk afvises, og bøn heler gruppen i nærheden", () => {
    add("p", "priest", at(0, 8));
    const near = add("k", "knight", at(2, 8));
    const far = add("f", "knight", at(0, 60));
    groupOf = { p: ["p", "k", "f"], k: ["p", "k", "f"], f: ["p", "k", "f"] };
    expect(world.useAbility("p", "holy_light", "f")).toBe("range");
    near.state.hp = 5;
    far.state.hp = 5;
    expect(world.useAbility("p", "prayer", "")).toBeNull();
    seconds(2.6);
    expect(near.state.hp).toBeGreaterThan(5);
    expect(combat.some((e) => e.t === "f" && e.a === "prayer")).toBe(false);
    expect(combat.some((e) => e.t === "k" && e.a === "prayer")).toBe(true);
  });

  it("fornyelse heler over tid", () => {
    const p = add("p", "priest", at(0, 8));
    p.state.hp = 5;
    expect(world.useAbility("p", "renew", "")).toBeNull();
    seconds(6.1);
    expect(combat.filter((e) => e.a === "renewing").length).toBeGreaterThanOrEqual(2);
    expect(p.state.hp).toBeGreaterThan(5);
  });

  it("ildstorm rammer målet og dem omkring det", () => {
    create(3);
    sturdy();
    add("m", "mage", at(0, 12));
    expect(world.useAbility("m", "firestorm", mobs()[0]!.id)).toBeNull();
    seconds(2.6);
    const hits = new Set(combat.filter((e) => e.a === "firestorm" && e.k === "damage").map((e) => e.t));
    expect(hits.size).toBe(3);
  });

  it("helbredelse giver trussel på monstre der kæmper mod den helbredte", () => {
    const priest = add("p", "priest", at(0, 8));
    const knight = add("k", "knight", at(0, 2.5));
    const m = mobs()[0]!;
    world.useAbility("k", "slash", m.id);
    knight.state.hp = 20;
    world.useAbility("p", "holy_light", "k");
    seconds(1.7);
    expect(m.aggro.get("p") ?? 0).toBeGreaterThan(0);
    // Men præsten får ikke belønning for skade, hun ikke har gjort.
    expect(m.threat.get("p") ?? 0).toBe(0);
    expect(priest.alive).toBe(true);
  });

  it("raseri (buff) giver mere skade, krigsråb svækker og provokerer", () => {
    const b = add("b", "barbarian", at(0, 2.5));
    const m = mobs()[0]!;
    b.state.resource = 100;
    const base = (() => {
      world.useAbility("b", "bloodthirst", m.id);
      return combat.filter((e) => e.a === "bloodthirst").at(-1)!.v;
    })();
    ready();
    seconds(8);
    expect(world.useAbility("b", "enrage", "")).toBeNull();
    ready();
    world.useAbility("b", "bloodthirst", m.id);
    expect(combat.filter((e) => e.a === "bloodthirst").at(-1)!.v).toBeGreaterThan(base);
    ready();
    expect(world.useAbility("b", "war_cry", "")).toBeNull();
    expect(m.statuses.has("war_cry")).toBe(true);
    expect(m.state.target).toBe("b");
  });

  it("hast får en makker til at løbe hurtigere, og serveren bruger den", () => {
    add("p", "priest", at(0, 8), 10);
    const k = add("k", "knight", at(2, 8), 10);
    const run = () => {
      const x0 = k.body.state.x, z0 = k.body.state.z;
      world.receiveInput("k", { inputs: Array.from({ length: 10 }, (_, i) => [k.lastReceivedSeq + 1 + i, 1, 0, 0, 0]) });
      seconds(0.5);
      return Math.hypot(k.body.state.x - x0, k.body.state.z - z0);
    };
    const normal = run();
    expect(world.useAbility("p", "swiftness", "k")).toBeNull();
    expect(k.statuses.has("swiftness")).toBe(true);
    expect(run()).toBeGreaterThan(normal * 1.2);
  });

  it("død fjerner statuser, cast og kombinationspoint", () => {
    const p = add("m", "mage", at(0, 10));
    p.statuses.apply("enraged", 0, "m");
    world.useAbility("m", "firestorm", mobs()[0]!.id);
    expect(p.cast).not.toBeNull();
    p.state.hp = 1;
    world.monsterAttack(mobs()[0]!, p);
    expect(p.state.dead).toBe(true);
    expect(p.cast).toBeNull();
    expect(p.statuses.size).toBe(0);
  });

  describe("specialisering", () => {
    const nearTrainer = () => {
      const t = NPCS.torvald!;
      return { x: t.x + 1, y: terrainHeight(t.x + 1, t.z), z: t.z, rotY: 0 };
    };

    it("det første valg er gratis, og et skifte koster penge", () => {
      const p = add("a", "knight", nearTrainer(), 10);
      p.inventory.copper = 0;
      expect(world.chooseSpec("a", { npc: "torvald", spec: "mage" })).toMatch(/passer ikke/);
      expect(world.chooseSpec("a", { npc: "torvald", spec: "paladin" })).toMatch(/Paladin/);
      expect(p.spec).toBe("paladin");
      expect(p.state.spec).toBe("paladin");
      expect(world.chooseSpec("a", { npc: "torvald", spec: "warden" })).toMatch(/mangler penge/);
      p.inventory.copper = respecCost(10, "paladin");
      expect(world.chooseSpec("a", { npc: "torvald", spec: "warden" })).toMatch(/Vagtridder/);
      expect(p.inventory.copper).toBe(0);
      expect(world.chooseSpec("a", { npc: "torvald", spec: "warden" })).toMatch(/allerede/);
    });

    it("kræver niveau 10, en træner og at man står tæt på", () => {
      const low = add("a", "knight", nearTrainer(), 9);
      expect(world.chooseSpec("a", { npc: "torvald", spec: "paladin" })).toMatch(/niveau 10/);
      expect(low.spec).toBeNull();
      add("b", "knight", at(0, 5), 10);
      expect(world.chooseSpec("b", { npc: "torvald", spec: "paladin" })).toMatch(/for langt/);
      expect(world.chooseSpec("b", { npc: "ingrid", spec: "paladin" })).toMatch(/ikke læres/);
    });

    it("evner fra en specialisering kan kun bruges med den, og passiven virker", () => {
      const plain = add("a", "mage", at(0, 10), 12);
      expect(world.useAbility("a", "meteor", "")).toBe("unknown");
      const spec = add("b", "mage", at(1, 10), 12, "battlemage");
      expect(spec.character.spellPower).toBeCloseTo(plain.character.spellPower * (SPECS.battlemage.passive.spell ?? 1));
      expect(world.useAbility("b", "meteor", mobs()[0]!.id)).toBeNull();
      expect(world.useAbility("b", "arcane_blast", "")).toBe("busy");
    });

    it("specialiseringens evner kommer ved niveau 10, 12 og 14", () => {
      const p = add("a", "mage", at(0, 10), 11, "wavemage");
      expect(world.useAbility("a", "tidal_shield", "")).toBeNull();
      expect(world.useAbility("a", "mana_surge", "")).toBe("level");
      expect(world.useAbility("a", "clarity", "")).toBe("level");
      expect(p.statuses.has("barrier")).toBe(true);
    });

    it("dræberhug gør dobbelt skade mod en næsten død fjende", () => {
      add("a", "barbarian", at(0, 2.5), 12, "beast");
      const m = mobs()[0]!;
      const a = world.playersById.get("a")!;
      a.state.resource = 100;
      world.useAbility("a", "killing_blow", m.id);
      const full = combat.filter((e) => e.a === "killing_blow").at(-1)!.v;
      m.state.hp = Math.round(m.state.maxHp * 0.2);
      seconds(9);
      a.state.resource = 100;
      world.useAbility("a", "killing_blow", m.id);
      expect(combat.filter((e) => e.a === "killing_blow").at(-1)!.v).toBeGreaterThan(full * 1.5);
    });

    it("mana-bølge giver en makker mana, og Lysets kilde heler hele gruppen over tid", () => {
      add("w", "mage", at(0, 10), 12, "wavemage");
      const k = add("k", "knight", at(2, 10), 12);
      k.state.resource = 0;
      expect(world.useAbility("w", "mana_surge", "k")).toBeNull();
      expect(k.state.resource).toBeGreaterThan(20);

      add("h", "priest", at(-2, 10), 12, "holy");
      k.state.hp = 5;
      groupOf = { h: ["h", "k"], k: ["h", "k"] };
      expect(world.useAbility("h", "fountain", "")).toBeNull();
      seconds(2.1 + 6.1);
      expect(combat.filter((e) => e.a === "renewing" && e.t === "k").length).toBeGreaterThanOrEqual(2);
    });
  });
  describe("specialiseringer til niveau 30", () => {
    // Mange evner efter hinanden: på CI (sammen med de tunge zonetests) tager den over 5 sekunder.
    it("alle spec-evner kan bruges på niveau 30", { timeout: 20_000 }, () => {
      for (const spec of Object.keys(SPECS) as SpecId[]) {
        for (const id of SPEC_ABILITIES[spec]) {
          create(2);
          sturdy();
          // Kast og skud kræver lidt afstand (6.178).
          const p = add("p", SPECS[spec].model, at(0, isRangedAbility(ABILITIES[id]) ? 6 : 2.5), 30, spec);
          p.state.resource = p.state.maxResource;
          if (ABILITIES[id].finisher) p.combo = p.state.combo = 3;
          expect(world.useAbility("p", id, mobs()[0]!.id), `${spec}/${id}`).toBeNull();
          seconds(5);
          expect(p.alive, `${spec}/${id}`).toBe(true);
        }
      }
    });

    it("rovdyrsspring lander foran målet, skyggeskridt om bag det", () => {
      sturdy();
      const m = mobs()[0]!;
      const b = add("b", "barbarian", at(0, 15), 30, "beast");
      expect(world.useAbility("b", "pounce", m.id)).toBeNull();
      const d = Math.hypot(b.body.state.x - m.body.state.x, b.body.state.z - m.body.state.z);
      expect(d).toBeLessThan(2.5);
      expect(b.body.state.z).toBeGreaterThan(m.body.state.z);
      const r = add("r", "rogue", at(0, 15), 30, "assassin");
      r.state.resource = r.state.maxResource;
      expect(world.useAbility("r", "shadowstep", m.id)).toBeNull();
      // Om bag: på den anden side af monstret.
      expect(r.body.state.z).toBeLessThan(m.body.state.z);
      expect(r.combo).toBe(1);
    });

    it("blink flytter fremad, tilbagespring baglæns", () => {
      const g = add("g", "mage", at(0, 20), 30, "battlemage");
      const z0 = g.body.state.z;
      expect(world.useAbility("g", "blink", "")).toBeNull();
      // rotY 0 vender mod +z.
      expect(g.body.state.z - z0).toBeGreaterThan(8);
      const s = add("s", "rogue", at(4, 20), 30, "marksman");
      const sz = s.body.state.z;
      expect(world.useAbility("s", "disengage", "")).toBeNull();
      expect(sz - s.body.state.z).toBeGreaterThan(6);
    });

    it("forsvind får monstret til at glemme en, men skaden tæller stadig", () => {
      sturdy();
      const m = mobs()[0]!;
      const r = add("r", "rogue", at(0, 2.5), 30, "assassin");
      world.useAbility("r", "stab", m.id);
      expect(m.aggro.has("r")).toBe(true);
      ready();
      expect(world.useAbility("r", "vanish", "")).toBeNull();
      expect(m.aggro.has("r")).toBe(false);
      expect(m.threat.get("r") ?? 0).toBeGreaterThan(0);
    });

    it("strømskjold slår igen på monstret, der rammer makkeren", () => {
      sturdy();
      const m = mobs()[0]!;
      add("w", "mage", at(0, 10), 30, "wavemage");
      const k = add("k", "knight", at(0, 2.5), 30);
      expect(world.useAbility("w", "current_shield", "k")).toBeNull();
      const before = m.state.hp;
      world.monsterAttack(m, k);
      const hit = combat.find((e) => e.a === "current_shield" && e.t === m.id);
      expect(hit?.s).toBe("w");
      expect(m.state.hp).toBeLessThan(before);
      expect(m.threat.get("w") ?? 0).toBeGreaterThan(0);
    });

    it("strømmens hast og tidevandets kraft gør makkerens våben hurtigere og stærkere", () => {
      add("w", "mage", at(0, 10), 30, "wavemage");
      const k = add("k", "knight", at(0, 2.5), 30);
      expect(k.statuses.haste).toBe(1);
      expect(world.useAbility("w", "current_haste", "k")).toBeNull();
      expect(k.statuses.haste).toBeCloseTo(1 / 1.2);
      ready();
      expect(world.useAbility("w", "tide_strength", "k")).toBeNull();
      expect(k.statuses.weapon).toBeCloseTo(1.15);
    });

    it("lysets kæde heler målet og makkere tæt på det, livsbånd også en selv", () => {
      const h = add("h", "priest", at(0, 20), 30, "holy");
      const a = add("a", "knight", at(0, 5), 30);
      const b = add("b", "knight", at(3, 5), 30);
      groupOf = { h: ["a", "b"], a: ["h", "b"], b: ["h", "a"] };
      for (const p of [h, a, b]) p.state.hp = 10;
      expect(world.useAbility("h", "chain_light", "a")).toBeNull();
      seconds(1.6);
      expect(a.state.hp).toBeGreaterThan(10);
      expect(b.state.hp).toBeGreaterThan(10);
      expect(combat.some((e) => e.a === "chain_light" && e.t === "h")).toBe(false);
      ready();
      h.state.resource = h.state.maxResource;
      expect(world.useAbility("h", "life_bond", "a")).toBeNull();
      expect(h.state.hp).toBeGreaterThan(10);
    });

    it("vogterens ed vender makkerens angriber mod ridderen", () => {
      sturdy();
      const m = mobs()[0]!;
      add("v", "knight", at(0, 8), 30, "warden");
      add("p", "priest", at(0, 2.5), 30);
      m.taunt("p", 1);
      expect(m.state.target).toBe("p");
      expect(world.useAbility("v", "guardian_oath", "p")).toBeNull();
      expect(m.state.target).toBe("v");
    });

    it("lysets dom skader fjender og giver gruppen helbredelse over tid", () => {
      sturdy();
      const p = add("p", "knight", at(0, 2.5), 30, "paladin");
      const a = add("a", "priest", at(0, 8), 30);
      groupOf = { p: ["a"], a: ["p"] };
      p.state.resource = p.state.maxResource;
      expect(world.useAbility("p", "lights_verdict", "")).toBeNull();
      expect(combat.some((e) => e.a === "lights_verdict" && e.k === "damage")).toBe(true);
      expect(a.statuses.has("renewing")).toBe(true);
      expect(p.statuses.has("renewing")).toBe(true);
    });
  });
});
