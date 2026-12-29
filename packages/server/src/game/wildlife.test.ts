import { beforeAll, describe, expect, it } from "vitest";
import { NO_ATTRIBUTES, SIM_DT, ZONES, ZonePhysics, ZoneState, emptyQuestLog, loadRapier, starterInventory, type CombatEvent, type SpawnRow } from "@onlinerpg/shared";
import type { PlayerEntity } from "./PlayerEntity";
import { ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  physics = new ZonePhysics(await loadRapier(), ZONES.start);
});

const row = (id: string, x: number, z: number, kind: string, count = 1, over: Partial<SpawnRow> = {}): SpawnRow => ({
  id, zone: "start", x, z, radius: 2, mode: "fixed", members: [{ kind, count }], max: count, jitter: 0, enabled: true, ...over,
});

const NIGHT = 100; // midnat om foråret
const DAY = 100.5;
const WINTER_NIGHT = 10;

function world(rows: SpawnRow[], days: number | null = null) {
  const combat: CombatEvent[] = [];
  const w = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "start" }),
    {
      combat: (e: CombatEvent) => combat.push(e), xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, notice: () => {},
      cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    rows,
  );
  const clock = { days };
  w.days = () => clock.days;
  const seconds = (s: number) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) w.tick();
  };
  const alive = () => [...w.monstersById.values()].filter((m) => m.alive);
  const move = (p: PlayerEntity, x: number, z: number) => p.body.setPosition(x, physics.heightAt(x, z) + 0.05, z);
  const join = (x: number, z: number) => {
    const p = w.addPlayer("p", { name: "p", model: "knight", level: 20, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null }, null);
    move(p, x, z);
    return p;
  };
  return { w, clock, combat, seconds, alive, join, move };
}

describe("dyr efter døgnet og årstiden", () => {
  it("nattens væsner går, når det bliver dag, og kommer igen om natten", () => {
    const t = world([row("nat", 0, 46, "goblin", 3, { when: { time: "night" } }), row("altid", 30, 46, "wild_boar", 2)], NIGHT);
    t.seconds(3);
    expect(t.alive()).toHaveLength(5);
    t.clock.days = DAY;
    t.seconds(3);
    expect(t.alive().map((m) => m.spawn.kind)).toEqual(["wild_boar", "wild_boar"]);
    expect(t.w.spawnStatus().find((s) => s.id === "nat")!.nextIn).toBeNull();
    t.clock.days = NIGHT;
    t.seconds(3);
    expect(t.alive()).toHaveLength(5);
  });

  it("årstiden og tiden på døgnet skal begge passe", () => {
    const t = world([row("vinter", 0, 46, "farm_nisse", 2, { when: { time: "night", seasons: ["vinter"] } })], NIGHT);
    t.seconds(3);
    expect(t.alive()).toHaveLength(0);
    t.clock.days = WINTER_NIGHT;
    t.seconds(3);
    expect(t.alive()).toHaveLength(2);
  });

  it("ingen forsvinder eller dukker op lige foran en spiller", () => {
    const t = world([row("nat", 0, 46, "farm_nisse", 2, { when: { time: "night" } })], NIGHT);
    const p = t.join(0, 30);
    t.seconds(3);
    expect(t.alive()).toHaveLength(2);
    t.clock.days = DAY;
    t.seconds(6);
    expect(t.alive()).toHaveLength(2);
    t.move(p, 0, -50);
    t.seconds(3);
    expect(t.alive()).toHaveLength(0);
    t.move(p, 0, 30);
    t.clock.days = NIGHT;
    t.seconds(6);
    expect(t.alive()).toHaveLength(0);
    t.move(p, 0, -50);
    t.seconds(3);
    expect(t.alive()).toHaveLength(2);
  });
});

describe("sky dyr og rovdyr", () => {
  it("rådyr stikker af for en spiller og tager flokken med, men går hjem igen", () => {
    const t = world([row("raadyr", 0, 46, "roe_deer", 3)]);
    const p = t.join(0, 34);
    const from = t.alive().map((m) => Math.hypot(m.body.state.x - p.body.state.x, m.body.state.z - p.body.state.z));
    t.seconds(3);
    t.alive().forEach((m, i) => expect(Math.hypot(m.body.state.x - p.body.state.x, m.body.state.z - p.body.state.z)).toBeGreaterThan(from[i]! + 5));
    expect(t.combat).toHaveLength(0);
    t.move(p, 0, -50);
    t.seconds(60);
    for (const m of t.alive()) expect(Math.hypot(m.body.state.x - m.spawn.x, m.body.state.z - m.spawn.z)).toBeLessThan(18);
  });

  it("ulve jager og nedlægger et rådyr, men ikke et vildsvin", () => {
    const t = world([row("ulve", 0, 46, "grey_wolf", 3), row("raadyr", 6, 50, "roe_deer", 1, { respawn: 600 }), row("svin", -6, 50, "wild_boar", 1)]);
    t.seconds(60);
    expect(t.alive().some((m) => m.spawn.kind === "roe_deer")).toBe(false);
    expect(t.alive().find((m) => m.spawn.kind === "wild_boar")!.state.hp).toBe(t.alive().find((m) => m.spawn.kind === "wild_boar")!.state.maxHp);
  });

  it("en ramt hind løber først og slår derefter fra sig; kronhjorten viger ikke", () => {
    const t = world([row("hind", 0, 46, "red_deer"), row("hjort", 30, 46, "stag")]);
    const p = t.join(0, -50);
    t.seconds(0.2);
    const [hind, hjort] = t.alive();
    for (const m of [hind!, hjort!]) {
      const s = { ...m.body.state };
      t.move(p, s.x, s.z - 3);
      m.takeDamage(5, p.id, t.w.time);
      t.seconds(1.5);
      const moved = Math.hypot(m.body.state.x - s.x, m.body.state.z - s.z);
      if (m === hind) expect(moved).toBeGreaterThan(4);
      else expect(moved).toBeLessThan(4);
    }
  });
});
