import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ABILITIES,
  MIN_RANGED_DISTANCE,
  NO_ATTRIBUTES,
  isRangedAbility,
  NPCS,
  SIM_DT,
  ZonePhysics,
  ZoneState,
  emptyQuestLog,
  emptySkills,
  knownAbilities,
  loadRapier,
  noRanks,
  starterInventory,
  terrainHeight,
  type AbilityId,
  type CombatEvent,
  type LineRanks,
  type SpecId,
} from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";
import { isSparring } from "./training";

let physics: ZonePhysics;
beforeAll(async () => {
  physics = new ZonePhysics(await loadRapier());
});

const at = (x: number, z: number, rotY = 0) => ({ x, y: terrainHeight(x, z), z, rotY });
const CAMP = { x: 0, z: 46 };

describe("Skyggens linjer", () => {
  let world: ZoneWorld;
  let combat: CombatEvent[];
  let notices: string[];
  let roll = 0.5;

  beforeEach(() => {
    combat = [];
    notices = [];
    roll = 0.5;
    world = new ZoneWorld(
      physics,
      new ZoneState({ zoneId: "start" }),
      {
        combat: (e) => combat.push(e), notice: (_id, text) => notices.push(text),
        xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, cast: () => {}, spell: () => {},
        chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
      },
      // Hvert monster vender mod +z (rotY 0), og spillerne står foran det, hvis ikke andet er sagt.
      [0, 1.5, 3].map((dx) => ({ kind: "skeleton_minion", x: CAMP.x + dx, z: CAMP.z, rotY: 0 })),
      () => roll,
    );
    for (const m of world.monstersById.values()) m.state.hp = m.state.maxHp = 100000;
  });

  const add = (ranks: Partial<LineRanks>, found: AbilityId[] = [], opts: { level?: number; pos?: ReturnType<typeof at>; spec?: SpecId | null; copper?: number } = {}) => {
    const p = world.addPlayer("r", {
      name: "Skygge", model: "rogue", level: opts.level ?? 30, xp: 0, inventory: starterInventory("rogue"), quests: emptyQuestLog(),
      attributes: { ...NO_ATTRIBUTES }, spec: opts.spec ?? null, actionBar: null,
      skills: { ...emptySkills(), ...(opts.spec ? {} : { lines: { ranks: { ...noRanks(), ...ranks }, found } }) },
    }, opts.pos ?? at(CAMP.x, CAMP.z + 2, Math.PI));
    p.inventory.copper = opts.copper ?? 0;
    return p;
  };
  const foes = () => [...world.monstersById.values()];
  /** Bruger en evne uden at vente på nedkøling og energi. */
  const use = (id: AbilityId, target = foes()[0]!.id) => {
    const p = world.playersById.get("r")!;
    p.gcdUntil = 0;
    p.cooldowns.clear();
    p.state.resource = p.state.maxResource;
    return world.useAbility("r", id, target);
  };
  const lastUsed = () => combat.filter((e) => e.s === "r" && e.a !== "auto").at(-1)?.a;

  it("kæden: hvert hug åbner for det næste, og uden åbning bruger knappen det almindelige stik", () => {
    add({ blades: 30 });
    expect(use("cross_cut")).toBeNull();
    expect(lastUsed()).toBe("stab");
    for (const id of ["cross_cut", "hamstring_cut", "double_thrust"] as const) {
      expect(use(id)).toBeNull();
      expect(lastUsed()).toBe(id);
    }
    // Kæden lukker igen efter nogle sekunder.
    use("stab");
    world.time += 6;
    use("cross_cut");
    expect(lastUsed()).toBe("stab");
  });

  it("en stilart kræver sit trin i linjen", () => {
    add({ blades: 6 });
    expect(use("riposte")).toBe("level");
    expect(use("ambush")).toBe("level");
  });

  it("svarstik kræver, at man lige har undveget, og bruger åbningen op", () => {
    const p = add({ blades: 7 });
    expect(use("riposte")).toBe("opening");
    roll = 0;
    world.monsterAttack(foes()[0]!, p);
    expect(combat.at(-1)?.k).toBe("dodge");
    roll = 0.5;
    expect(use("riposte")).toBeNull();
    expect(use("riposte")).toBe("opening");
  });

  it("flankesnit kræver, at man ikke står foran målet", () => {
    add({ blades: 14 });
    expect(use("flank_cut")).toBe("opening");
    foes()[0]!.body.state.rotY = Math.PI / 2;
    expect(use("flank_cut")).toBeNull();
  });

  it("gift åbner for giftbid, og kongedød bliver stærkere af hver gift", () => {
    const p = add({ venom: 30 });
    expect(use("venom_bite")).toBe("opening");
    const finish = () => {
      p.combo = 1;
      use("kings_death");
      return combat.findLast((e) => e.a === "kings_death")!.v;
    };
    const clean = finish();
    use("poison_dagger");
    use("numbing_poison");
    expect(finish() / clean).toBeCloseTo(1.4, 1);
    expect(use("venom_bite")).toBeNull();
    expect(foes()[0]!.statuses.dealt).toBe(0.8);
  });

  it("venstre hånd slår med halv kraft, men kun hos en, der har trænet klinger", () => {
    const swing = (p: ReturnType<typeof add>) => {
      combat.length = 0;
      p.inventory.equipment.mainHand = "dusk_dagger";
      p.inventory.equipment.offHand = "dusk_offhand_dagger";
      p.applyEquipment();
      world.setAutoAttack("r", foes()[0]!.id);
      for (let i = 0; i < 4 / SIM_DT; i++) world.tick();
      return combat.filter((e) => e.a === "auto" && e.s === "r");
    };
    const trained = swing(add({ blades: 30 }));
    const off = trained.filter((e) => e.o);
    expect(off.length).toBeGreaterThan(0);
    expect(off[0]!.v / trained.find((e) => !e.o)!.v).toBeCloseTo(0.5, 1);
    world.removePlayer("r");
    expect(swing(add({ gloom: 30 })).some((e) => e.o)).toBe(false);
  });

  it("kast og skud kræver afstand, men det gør formularer og spring ikke", () => {
    const p = add({ marks: 30 });
    expect(use("throw_knife")).toBe("close");
    expect(use("aimed_shot")).toBe("close");
    expect(p.cast).toBeNull();
    expect(use("stab")).toBeNull();
    p.body.state.z = CAMP.z + MIN_RANGED_DISTANCE + 1;
    expect(use("aimed_shot")).toBeNull();
    // Når fjenden frem, mens man sigter, bliver skuddet affyret alligevel.
    p.body.state.z = CAMP.z + 2;
    for (let i = 0; i < 2.5 / SIM_DT; i++) world.tick();
    expect(combat.some((e) => e.a === "aimed_shot")).toBe(true);
    const ranged = Object.values(ABILITIES).filter(isRangedAbility).map((a) => a.id);
    expect(ranged).toContain("shield_throw");
    for (const id of ["firebolt", "smite", "shadowstep", "pounce", "throw_pull"] as const) expect(ranged).not.toContain(id);
  });

  it("utrænede linjer slår lavere, men aldrig højere", () => {
    roll = 0;
    add({ gloom: 30 });
    use("ambush");
    const full = combat.findLast((e) => e.a === "ambush")!.v;
    world.removePlayer("r");
    add({ gloom: 10 });
    use("ambush");
    const weak = combat.findLast((e) => e.a === "ambush")!.v;
    expect(weak).toBeLessThan(full * 0.75);
    expect(weak).toBeGreaterThan(full * 0.55);
  });

  describe("gåderne", () => {
    it("tvillingebid findes ved at hugge i et mål med to gifte, og giften slår så igennem på én gang", () => {
      const p = add({ blades: 15, venom: 15 });
      use("poison_dagger");
      use("numbing_poison");
      expect(use("twin_bite")).toBe("level");
      use("stab");
      use("cross_cut");
      expect(p.skills.lines!.found).toEqual(["twin_bite"]);
      expect(notices.at(-1)).toMatch(/Tvillingebid/);
      expect(use("twin_bite")).toBeNull();
      const m = foes()[0]!;
      expect(m.statuses.has("poisoned")).toBe(false);
      expect(m.statuses.has("numbed")).toBe(true);
    });

    it("dobbeltskygge findes ved at slå bagfra lige efter en undvigelse", () => {
      const p = add({ blades: 15, gloom: 15 }, [], { pos: at(CAMP.x, CAMP.z - 2) });
      use("stab");
      expect(p.skills.lines!.found).toEqual([]);
      world.training.reacted(p);
      use("stab");
      expect(p.skills.lines!.found).toEqual(["double_shadow"]);
      // Den flytter en om bag målet, så herfra lander man foran det.
      world.training.reacted(p);
      expect(use("double_shadow")).toBeNull();
      expect(p.body.state.z).toBeGreaterThan(CAMP.z);
    });

    it("kast og træk findes ved at følge kniven ind", () => {
      const p = add({ blades: 15, marks: 15 }, [], { pos: at(CAMP.x, CAMP.z + 6) });
      expect(use("throw_knife")).toBeNull();
      p.body.state.z = CAMP.z + 2;
      use("stab");
      expect(p.skills.lines!.found).toEqual(["throw_pull"]);
      expect(use("throw_pull")).toBe("opening");
    });

    it("kvalt skrig findes med kvælertag bagfra på en forgiftet", () => {
      const p = add({ venom: 15, gloom: 15 }, [], { pos: at(CAMP.x, CAMP.z - 2) });
      use("garrote");
      expect(p.skills.lines!.found).toEqual([]);
      use("poison_dagger");
      use("garrote");
      expect(p.skills.lines!.found).toEqual(["choked_scream"]);
      expect(use("choked_scream")).toBeNull();
      expect(foes()[0]!.statuses.silenced).toBe(true);
    });

    it("giftsky findes, når tre er forgiftede på én gang, og breder sig", () => {
      const p = add({ venom: 15, marks: 15 });
      for (const m of foes().slice(0, 2)) use("poison_dagger", m.id);
      expect(p.skills.lines!.found).toEqual([]);
      use("poison_dagger", foes()[2]!.id);
      expect(p.skills.lines!.found).toEqual(["poison_cloud"]);
    });

    it("skud fra mørket findes på lang afstand af en, der intet aner", () => {
      const p = add({ gloom: 15, marks: 15 }, [], { pos: at(CAMP.x, CAMP.z + 18.5) });
      use("throw_knife");
      expect(p.skills.lines!.found).toEqual(["shadow_shot"]);
    });

    it("kræver, at begge linjer er på 15", () => {
      const p = add({ blades: 15, venom: 14 });
      use("poison_dagger");
      use("numbing_poison");
      use("stab");
      use("cross_cut");
      expect(p.skills.lines!.found).toEqual([]);
    });
  });

  describe("hos træneren", () => {
    const t = NPCS.torvald!;
    const here = at(t.x + 1, t.z);
    const ask = (op: string, ranks: Partial<LineRanks> = {}) => world.training.request(world.playersById.get("r")!, { op, npc: "torvald", ranks: { ...noRanks(), ...ranks } });

    it("nye trin er gratis, og at træne om koster først efter niveau 15", () => {
      const p = add({}, [], { pos: here, level: 16 });
      expect(ask("learn", { blades: 17 })).toMatch(/højere end dit niveau/);
      expect(ask("learn", { blades: 16, venom: 16 })).toMatch(/point nok/);
      expect(ask("learn", { blades: 10 })).toMatch(/Klingemester/);
      expect(ask("learn", { blades: 9 })).toMatch(/mangler penge/);
      p.inventory.copper = 100000;
      expect(ask("learn", { venom: 16 })).toMatch(/Giftblander/);
      expect(p.inventory.copper).toBe(100000 - 16 * 25 * 100);
      expect(knownAbilities("rogue", 16, null, p.skills.lines)).toContain("venom_flask");
    });

    it("er gratis til og med niveau 15", () => {
      const p = add({ blades: 15 }, [], { pos: here, level: 15 });
      expect(ask("learn", { venom: 15 })).toMatch(/Giftblander/);
      expect(p.lines!.ranks.blades).toBe(0);
    });

    it("kræver en træner i nærheden", () => {
      add({});
      expect(ask("learn", { blades: 1 })).toMatch(/for langt/);
      expect(world.training.request(world.playersById.get("r")!, { op: "learn", npc: "ingrid", ranks: noRanks() })).toMatch(/ikke læres/);
    });

    it("prøven gemmer intet, gælder kun øvelsesfægterne og slutter, når man går", () => {
      world.startSparring();
      const partners = foes().filter(isSparring);
      expect(partners.length).toBe(3);
      const p = add({ gloom: 30 }, [], { pos: here });
      expect(ask("try", { venom: 30 })).toMatch(/øvelsesfægterne/);
      const next = partners[0]!.body.state;
      p.body.setPosition(next.x + 1.5, next.y, next.z);
      expect(use("corroding_poison", partners[0]!.id)).toBeNull();
      expect(use("ambush", partners[0]!.id)).toBe("level");
      expect(p.skills.lines!.ranks.gloom).toBe(30);
      // Et rigtigt monster kan ikke rammes imens.
      const real = foes()[0]!;
      real.body.setPosition(next.x + 1, next.y, next.z);
      expect(use("stab", real.id)).toBe("target");
      p.body.setPosition(CAMP.x, 0, CAMP.z + 2);
      world.tick();
      expect(p.trial).toBeNull();
      expect(use("corroding_poison")).toBe("level");
    });

    it("en øvelsesfægter kan hverken falde eller dræbe nogen og begynder forfra bagefter", () => {
      world.startSparring();
      const m = foes().find(isSparring)!;
      const s = m.body.state;
      const p = add({ gloom: 30 }, [], { pos: at(s.x + 1.5, s.z) });
      m.state.hp = 5;
      expect(use("ambush", m.id)).toBeNull();
      expect(m.alive).toBe(true);
      p.state.hp = 1;
      world.monsterAttack(m, p);
      expect(p.state.hp).toBe(1);
      p.state.auto = "";
      const { x, z } = s;
      for (let i = 0; i < 10 / SIM_DT; i++) world.tick();
      expect([m.state.hp, m.state.target, Math.hypot(s.x - x, s.z - z) < 0.01]).toEqual([m.state.maxHp, "", true]);
    });
  });

  it("en gammel snigmorder får linjen Mørke og resten af pointene fri", () => {
    const p = add({}, [], { spec: "assassin", level: 20 });
    expect(p.skills.lines).toEqual({ ranks: { ...noRanks(), gloom: 20 }, found: [] });
    expect(p.spec).toBe("assassin");
    expect(p.state.spec).toBe("");
  });
});
