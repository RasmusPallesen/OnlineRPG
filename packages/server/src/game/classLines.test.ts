import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  ABILITIES,
  CHARACTER_MODELS,
  CROSS_ABILITIES,
  CROSS_DEEDS,
  CROSS_RANK,
  LINE_ABILITIES,
  NO_ATTRIBUTES,
  SIM_DT,
  STATUSES,
  ZonePhysics,
  ZoneState,
  classOfAbility,
  emptyQuestLog,
  emptySkills,
  knownAbilities,
  linesOf,
  loadRapier,
  noRanks,
  starterInventory,
  terrainHeight,
  type AbilityId,
  type CharacterModel,
  type CombatEvent,
  type LineRanks,
  type StatusId,
  type StyleOpening,
} from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

/** Linjerne for Ridder, Barbar, Magiker og Præst på serveren (6.187). Skyggens står i training.test.ts. */

let physics: ZonePhysics;
beforeAll(async () => {
  physics = new ZonePhysics(await loadRapier());
});

const CAMP = { x: 0, z: 46 };
const NEW_MODELS = CHARACTER_MODELS.filter((m) => m !== "rogue");

describe("de fire andre klassers linjer", () => {
  let world: ZoneWorld;
  let combat: CombatEvent[];
  let roll: number;

  const setup = (model: CharacterModel, ranks: Partial<LineRanks>, opts: { found?: AbilityId[]; dz?: number; level?: number } = {}) => {
    world?.dispose();
    combat = [];
    roll = 0.5;
    world = new ZoneWorld(
      physics,
      new ZoneState({ zoneId: "test" }),
      {
        combat: (e) => combat.push(e), notice: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, cast: () => {}, spell: () => {},
        chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
      },
      [0, 1.5].map((dx) => ({ kind: "skeleton_minion", x: CAMP.x + dx, z: CAMP.z, rotY: 0 })),
      () => roll,
      { membersOf: () => ["p", "q"] },
    );
    for (const m of world.monstersById.values()) m.state.hp = m.state.maxHp = 1_000_000;
    const z = CAMP.z + (opts.dz ?? 2.5);
    const at = { x: CAMP.x, y: terrainHeight(CAMP.x, z), z, rotY: Math.PI };
    const init = { level: opts.level ?? 30, xp: 0, quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null };
    const p = world.addPlayer("p", { ...init, name: "p", model, inventory: starterInventory(model), skills: { ...emptySkills(), lines: { ranks: { ...noRanks(), ...ranks }, found: opts.found ?? [] } } }, at);
    p.state.maxHp = p.state.hp = 100_000;
    return p;
  };
  afterEach(() => world.dispose());

  const foe = () => [...world.monstersById.values()][0]!;
  const ready = () => {
    const p = world.playersById.get("p")!;
    p.gcdUntil = 0;
    p.cooldowns.clear();
    p.state.resource = p.state.maxResource;
  };
  /** Bruger evnen og venter på dens casttid. */
  const use = (id: AbilityId, target = foe().id) => {
    ready();
    const result = world.useAbility("p", id, target);
    for (let t = 0; result === null && t < (ABILITIES[id].cast ?? 0) + 0.1; t += SIM_DT) world.tick();
    return result;
  };
  /** Gør det, åbningen kræver. */
  const open = (openings: readonly StyleOpening[]) => {
    const p = world.playersById.get("p")!;
    const m = foe();
    for (const o of openings) {
      if (o.kind === "chain") p.lastStrike = { ability: o.after, target: m.id, at: world.time };
      else if (o.kind === "reaction") world.training.reacted(p);
      else if (o.kind === "after") p.lastUsed = { ability: o.ability, at: world.time };
      else if (o.kind === "mended") p.lastUsed = { ability: p.model === "priest" ? "holy_light" : "second_wind", at: world.time };
      else if (o.kind === "wounded" || o.kind === "hurt") p.state.hp = Math.round(p.state.maxHp * o.below * 0.9);
      else if (o.kind === "side") m.body.state.rotY = Math.PI / 2;
      else if (o.kind === "mark") m.statuses.apply(Object.values(STATUSES).find((s) => s.mark === o.mark && !s.stun)!.id as StatusId, world.time, "p", 1);
    }
  };

  it("hver evne kan bruges, når dens åbning står der, og ikke før", { timeout: 20_000 }, () => {
    for (const model of NEW_MODELS) {
      for (const id of [...linesOf(model).flatMap((l) => LINE_ABILITIES[l]), ...CROSS_ABILITIES.filter((c) => classOfAbility(c) === model)]) {
        const a = ABILITIES[id];
        if (a.spec) continue; // de gamle vejes evner prøves i abilities.test.ts
        const ranks = a.line ? { [a.line]: 30 } : Object.fromEntries(a.cross!.map((l) => [l, CROSS_RANK]));
        const p = setup(model, ranks, { found: a.cross ? [id] : [], dz: a.range > 4 ? 6 : 2.5 });
        if (a.opening && !a.on) expect(use(id), `${id} uden åbning`).toBe("opening");
        open(a.opening ?? []);
        expect(use(id), id).toBeNull();
        expect(p.lastUsed?.ability, id).toBe(id);
        if (a.power[1] > 0) expect(combat.some((e) => e.a === id && e.k === a.kind), id).toBe(true);
        for (const x of a.apply ?? []) expect((x.to === "target" && a.target === "enemy") || (a.kind === "damage" && x.to === "target") ? foe().statuses.has(x.status) : p.statuses.has(x.status), `${id}: ${x.status}`).toBe(true);
      }
    }
  });

  it("hver gåde løses af det, den beskriver, når begge linjer er på 15", { timeout: 20_000 }, () => {
    for (const [id, deed] of Object.entries(CROSS_DEEDS) as Array<[AbilityId, (typeof CROSS_DEEDS)[AbilityId] & {}]>) {
      const model = classOfAbility(id);
      const [a, b] = ABILITIES[id].cross!;
      const solve = (other: number) => {
        const p = setup(model, { [a]: a === deed.line ? CROSS_RANK : other, [b]: b === deed.line ? CROSS_RANK : other });
        const tool = knownAbilities(model, 30, null, p.skills.lines).find((k) => ABILITIES[k].line === deed.line && !ABILITIES[k].opening && !ABILITIES[k].cast)!;
        if (ABILITIES[tool].range > 4) p.body.setPosition(CAMP.x, terrainHeight(CAMP.x, CAMP.z + 6), CAMP.z + 6);
        open(deed.when);
        expect(use(tool), `${id} med ${tool}`).toBeNull();
        return p.skills.lines!.found;
      };
      expect(solve(CROSS_RANK), id).toContain(id);
      expect(solve(CROSS_RANK - 1), id).not.toContain(id);
    }
  });

  it("en makkers mærke tæller lige så meget som ens eget", () => {
    setup("mage", { frost: 30 }, { dz: 8 });
    expect(use("shatter")).toBe("opening");
    foe().statuses.apply("chilled", world.time, "q");
    expect(use("shatter")).toBeNull();
  });

  it("et bedøvet eller vaklende mål er ude af balance lidt længere end selve bedøvelsen", () => {
    setup("knight", { sword: 30 });
    expect(use("masters_cut")).toBe("opening");
    expect(use("shield_bash")).toBeNull();
    for (let t = 0; t < 4; t += SIM_DT) world.tick();
    expect(foe().statuses.stunned).toBe(false);
    expect(use("masters_cut")).toBeNull();
  });

  it("skjoldet griber slaget helt og åbner for reaktionerne", () => {
    const p = setup("knight", { shield: 15, light: 15 }, { found: ["mirror_light"] });
    roll = p.character.dodge + p.character.parry + 0.01;
    world.monsterAttack(foe(), p);
    expect(combat.at(-1)?.k).toBe("block");
    p.state.hp = 50_000;
    roll = 0.5;
    expect(use("mirror_light")).toBeNull();
    expect(p.state.hp).toBeGreaterThan(50_000);
    // Uden skjold griber man ingenting.
    delete p.inventory.equipment.offHand;
    p.applyEquipment();
    expect(p.character.block).toBe(0);
  });

  it("staven slår selv hos den, der har trænet den, og følger op på kæden", () => {
    setup("priest", { life: 30 });
    expect(world.setAutoAttack("p", foe().id)).toBe("weapon");
    setup("priest", { staff: 30 });
    expect(world.setAutoAttack("p", foe().id)).toBeNull();
    for (let t = 0; t < 4; t += SIM_DT) world.tick();
    expect(combat.some((e) => e.a === "auto" && e.s === "p")).toBe(true);
    for (const id of ["staff_strike", "sweep", "hammer_fall"] as const) expect(use(id)).toBeNull();
    expect(combat.findLast((e) => e.s === "p" && e.a !== "auto")?.a).toBe("hammer_fall");
  });

  it("to økser slår med venstre, og blødninger bliver stærkere af Vildskab", () => {
    const p = setup("barbarian", { twinaxe: 30 });
    p.inventory.equipment.mainHand = "hand_axe";
    p.inventory.equipment.offHand = "offhand_axe";
    p.applyEquipment();
    world.setAutoAttack("p", foe().id);
    for (let t = 0; t < 6; t += SIM_DT) world.tick();
    expect(combat.some((e) => e.o)).toBe(true);
    const bleed = (wild: number) => {
      setup("barbarian", { wild, twinaxe: 7 });
      open([{ kind: "chain", after: "double_chop" }]);
      use("twist_cut");
      return foe().statuses.list().find((s) => s.id === "bleeding")!.value;
    };
    // Hvert tik er et helt tal, så forholdet passer kun på nær afrundingen.
    expect(Math.abs(bleed(30) - bleed(0) * 1.45)).toBeLessThan(1.3);
  });

  it("manarov giver mana tilbage, og værnets skjolde holder til mere", () => {
    const p = setup("mage", { arcane: 30 }, { dz: 8 });
    use("arcane_dart");
    ready();
    p.state.resource = 10;
    expect(world.useAbility("p", "mana_leech", foe().id)).toBeNull();
    expect(p.state.resource).toBeGreaterThan(10);
    const shield = (ward: number) => {
      const q = setup("priest", { ward }, { dz: 8 });
      use("faith_shield", "p");
      return q.statuses.list().find((s) => s.id === "faith_shield")!.value;
    };
    expect(shield(30) / shield(1)).toBeCloseTo((1.3 * 1.07) / (1.01 * (1 + 0.07 / 30)), 1);
  });
});
