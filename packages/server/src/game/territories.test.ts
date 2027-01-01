import { beforeAll, describe, expect, it } from "vitest";
import { MONSTERS, NO_ATTRIBUTES, SIM_DT, ZONES, ZonePhysics, ZoneState, emptyQuestLog, loadRapier, starterInventory, type SpawnRow, type TacticEvent, type Territory } from "@onlinerpg/shared";
import type { MonsterEntity } from "./MonsterEntity";
import type { PlayerEntity } from "./PlayerEntity";
import { ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  physics = new ZonePhysics(await loadRapier(), ZONES.start);
});

/** En rundtur på engen nord for Lindevang; spilleren står i midten, hvor intet andet er sagt. */
const ROUTE: Territory["route"] = [[-25, 40], [25, 40], [25, 62], [-25, 62]];
const row = (kind: string, count: number, territory: Territory): SpawnRow => ({
  id: "revir", zone: "start", x: 0, z: 46, radius: 2, mode: "fixed", members: [{ kind, count }], max: count, jitter: 0, enabled: true, respawn: 5, territory,
});

function world(rows: SpawnRow[]) {
  const tactics: TacticEvent[] = [];
  const none = () => {};
  const w = new ZoneWorld(physics, new ZoneState({ zoneId: "start" }), {
    combat: none, xp: none, announce: none, inventory: none, loot: none, received: none, notice: none, cast: none, chat: none, quests: none, attributes: none,
    factions: none, transfer: none, tactic: (e: TacticEvent) => tactics.push(e),
  }, rows);
  const seconds = (s: number, each?: () => void) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) {
      w.tick();
      if (i % 20 === 0) each?.();
    }
  };
  const alive = () => [...w.monstersById.values()].filter((m) => m.alive);
  const move = (p: PlayerEntity, x: number, z: number) => p.body.setPosition(x, physics.heightAt(x, z) + 0.05, z);
  const join = (x: number, z: number, level = 20) => {
    const p = w.addPlayer("p", { name: "p", model: "knight", level, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null }, null);
    move(p, x, z);
    return p;
  };
  return { w, tactics, seconds, alive, join, move };
}
const gap = (a: MonsterEntity, b: MonsterEntity) => Math.hypot(a.body.state.x - b.body.state.x, a.body.state.z - b.body.state.z);
const spread = (all: MonsterEntity[]) => Math.max(...all.flatMap((a) => all.map((b) => gap(a, b))));
const toRoute = (m: MonsterEntity) => Math.min(...ROUTE.map(([ax, az], i) => {
  const [bx, bz] = ROUTE[(i + 1) % ROUTE.length]!;
  const { x, z } = m.body.state;
  const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
  return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t);
}));

describe("dyrenes revirer", () => {
  it("en flok følges ad rundt i reviret", () => {
    const t = world([row("roe_deer", 5, { route: ROUTE, together: true, restless: true })]);
    t.join(0, 105);
    t.seconds(3);
    expect(t.alive()).toHaveLength(5);
    const seen = new Set<string>();
    const spreads: number[] = [];
    t.seconds(75, () => {
      const lead = t.alive()[0]!;
      seen.add(`${lead.body.state.x > 0}${lead.body.state.z > 51}`);
      spreads.push(spread(t.alive()));
    });
    expect(seen.size).toBeGreaterThanOrEqual(3);
    expect(Math.max(...spreads)).toBeLessThan(24);
    for (const m of t.alive()) expect(toRoute(m)).toBeLessThan(7);
  });

  it("de enlige dyr deler reviret mellem sig", () => {
    const t = world([row("wild_boar", 3, { route: ROUTE, restless: true })]);
    t.join(0, 105);
    t.seconds(20);
    const boars = t.alive();
    expect(boars).toHaveLength(3);
    // En flok på tre ville stå inden for en halv snes meter.
    expect(spread(boars)).toBeGreaterThan(25);
  });

  it("uden spillere går turen videre, og flokken er et andet sted, når nogen kommer", () => {
    const t = world([row("roe_deer", 4, { route: [[-40, 12], [40, 12], [40, 58], [-40, 58]], together: true, restless: true })]);
    t.seconds(2);
    const before = t.alive().map((m) => ({ x: m.body.state.x, z: m.body.state.z }));
    t.seconds(40);
    // Ingen ser det, så ingen går: dyrene står, hvor de stod.
    t.alive().forEach((m, i) => expect(Math.hypot(m.body.state.x - before[i]!.x, m.body.state.z - before[i]!.z)).toBeLessThan(6));
    const [first] = t.alive();
    t.join(0, -110);
    t.seconds(3);
    expect(Math.hypot(first!.body.state.x - before[0]!.x, first!.body.state.z - before[0]!.z)).toBeGreaterThan(30);
    expect(spread(t.alive())).toBeLessThan(16);
  });

  it("dyret truer en fremmed og angriber, hvis man bliver", () => {
    const t = world([row("wild_boar", 1, { route: [[0, 46], [1, 46], [1, 47]] })]);
    const p = t.join(0, 80);
    t.seconds(2);
    const [boar] = t.alive();
    const warn = MONSTERS.wild_boar!.traits!.territorial!.radius;
    const near = (d: number) => t.move(p, boar!.body.state.x, boar!.body.state.z + d);
    near(warn - 0.7);
    t.seconds(2);
    expect(t.tactics.filter((e) => e.p === "threat")).toHaveLength(1);
    expect(p.state.hp).toBe(p.state.maxHp);
    // Går man, bliver det ved truslen.
    near(warn + 12);
    t.seconds(8);
    expect(boar!.busy).toBe(false);
    near(warn - 0.7);
    t.seconds(9);
    expect(p.state.hp).toBeLessThan(p.state.maxHp);
  });

  it("ellepigerne danser i ring med ansigtet indad", () => {
    const t = world([row("ellepige", 7, { route: [], dance: 1.9 })]);
    const p = t.join(0, 70);
    t.seconds(4);
    const angle = (m: MonsterEntity) => Math.atan2(m.body.state.x, m.body.state.z - 46);
    const before = t.alive().map(angle);
    expect(before).toHaveLength(7);
    t.seconds(3);
    t.alive().forEach((m, i) => {
      const { x, z, rotY } = m.body.state;
      expect(Math.hypot(x, z - 46)).toBeCloseTo(1.9, 0);
      expect(Math.sin(rotY) * -x + Math.cos(rotY) * (46 - z)).toBeGreaterThan(1.6);
      const turned = (angle(m) - before[i]! + Math.PI * 4) % (Math.PI * 2);
      expect(turned).toBeGreaterThan(0.9);
      expect(turned).toBeLessThan(1.7);
    });
    // De passer sig selv, også når man går helt hen til dem.
    t.move(p, 0, 49.5);
    t.seconds(4);
    expect(p.state.hp).toBe(p.state.maxHp);
  });

  it("nattens væsner kan gå og komme igen, uden at reviret går i stykker", () => {
    const t = world([{ ...row("will_o_wisp", 3, { route: ROUTE, restless: true }), when: { time: "night" } }]);
    let days = 100;
    t.w.days = () => days;
    t.seconds(3);
    expect(t.alive()).toHaveLength(3);
    days = 100.5;
    t.seconds(3);
    expect(t.alive()).toHaveLength(0);
    t.join(0, 130);
    t.seconds(3);
    days = 101;
    t.seconds(10);
    expect(t.alive()).toHaveLength(3);
  });

  it("er hele flokken død, kommer den igen, hvor ingen står", () => {
    const t = world([row("roe_deer", 3, { route: ROUTE, together: true })]);
    const p = t.join(0, 105);
    t.seconds(2);
    for (const m of t.alive()) m.takeDamage(1e6, "p", t.w.time);
    expect(t.alive()).toHaveLength(0);
    t.move(p, 0, 51);
    t.seconds(20);
    // Hele rundturen er inden for synsvidde: ingen fødes foran spilleren.
    expect(t.alive()).toHaveLength(0);
    t.move(p, 0, 130);
    t.seconds(8);
    expect(t.alive()).toHaveLength(3);
  });
});
