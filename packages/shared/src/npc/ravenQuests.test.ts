import { describe, expect, it } from "vitest";
import { MONSTERS, baseKind, rareVariantOf } from "../combat/monsters";
import { ITEMS } from "../items/items";
import { LOOT_TABLES } from "../items/loot";
import { createNavigation } from "../world/navgrid";
import { LUMBER_TRACKS, OLD_OAKS, SKOV_CAMP, SKOV_SPAWN } from "../world/ravenCamp";
import { RAVEN_SPAWNS } from "../world/ravenSpawns";
import { ravenArea, ravenRoad, ravenShore } from "../world/ravenwood";
import { sanitizeTerritory, spawnActive, spawnSlots } from "../world/spawns";
import { ZONES } from "../world/zones";
import { NPC_LOOKS } from "./floddalNpcs";
import { DEFAULT_NPCS, NPCS, npcZone } from "./npcs";
import { DEFAULT_QUESTS, QUESTS, objectiveLabel } from "./quests";
import { RAVEN_NPCS } from "./ravenNpcs";
import { RAVEN_QUESTS } from "./ravenQuests";
import { TOWNSFOLK } from "./townsfolk";

const zone = ZONES.ravenwood;
const nav = createNavigation(zone.layout(), zone);
type Point = { x: number; z: number };
const where = (p: Point) => `${Math.round(p.x)},${Math.round(p.z)}`;
const line = (a: Point, b: Point) => {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  return Array.from({ length: Math.ceil(d) + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / Math.ceil(d || 1), z: a.z + ((b.z - a.z) * i) / Math.ceil(d || 1) }));
};
const day = RAVEN_SPAWNS.filter((r) => r.when?.time !== "night");
const night = RAVEN_SPAWNS.filter((r) => r.when?.time === "night");
const visits = RAVEN_QUESTS.flatMap((q) => q.objectives.flatMap((o) => (o.type === "visit" ? [{ q, o }] : [])));

describe("Skovbrynets folk", () => {
  it("står frit i lejren og på tømmerpladsen, har et ansigt og et navn for sig selv, og har noget at byde på", () => {
    for (const n of RAVEN_NPCS) {
      expect(npcZone(NPCS[n.id]!), n.id).toBe("ravenwood");
      expect(NPC_LOOKS[n.id], n.id).toBeDefined();
      expect(DEFAULT_NPCS.filter((o) => o.id === n.id || o.name === n.name), n.id).toHaveLength(1);
      expect(TOWNSFOLK.some((f) => f.id === n.id), n.id).toBe(false);
      expect(nav.isBlocked(n.x, n.z), n.id).toBe(false);
      for (const id of [...(n.shop ?? []), ...Object.values(n.equipment)]) expect(ITEMS[id!], `${n.id}: ${id}`).toBeDefined();
      const talks = RAVEN_QUESTS.some((q) => q.giver === n.id || q.objectives.some((o) => o.type === "talk" && o.npc === n.id));
      expect(talks || !!n.shop || !!n.guard, n.id).toBe(true);
      if (n.guard) expect(MONSTERS[n.guard], n.id).toMatchObject({ faction: n.faction, traits: { guard: true } });
    }
    for (const [i, a] of RAVEN_NPCS.entries()) for (const b of RAVEN_NPCS.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.id} ${b.id}`).toBeGreaterThan(1.8);
  });

  it("man kan gå hen til dem alle fra hjemstenen", () => {
    for (const n of RAVEN_NPCS) if (Math.hypot(n.x - SKOV_CAMP.x, n.z - SKOV_CAMP.z) < 40) expect(nav.findPath(SKOV_SPAWN, n), n.id).not.toBeNull();
    const yard = { x: -1172, z: -431 };
    for (const n of RAVEN_NPCS) if (Math.hypot(n.x - yard.x, n.z - yard.z) < 50) expect(nav.findPath(yard, n), n.id).not.toBeNull();
  });
});

describe("Skovbrynets dyr", () => {
  it("er niveau 12-13 (hjortene er bytte), har bytte og en sjælden slægtning, og der er mørke ulve om natten og skovulve om dagen", () => {
    for (const r of RAVEN_SPAWNS)
      for (const { kind } of r.members) {
        const m = MONSTERS[kind]!;
        expect(LOOT_TABLES[kind], kind).toBeDefined();
        if (kind === "red_deer" || kind === "stag" || kind === "lumber_nisse") continue;
        expect([12, 13], kind).toContain(m.level);
        expect(baseKind(rareVariantOf(kind)!)).toBe(kind);
        expect(LOOT_TABLES[rareVariantOf(kind)!]).toBeDefined();
      }
    const out = (days: number) => new Set(RAVEN_SPAWNS.filter((r) => spawnActive(r.when, days)).flatMap((r) => r.members.map((m) => m.kind)));
    expect([out(200.5).has("copse_wolf"), out(200.5).has("dusk_wolf"), out(200.5).has("lumber_nisse")]).toEqual([true, false, false]);
    expect([out(200).has("copse_wolf"), out(200).has("dusk_wolf"), out(200).has("lumber_nisse")]).toEqual([false, true, true]);
    expect(new Set(RAVEN_SPAWNS.map((r) => r.id)).size).toBe(RAVEN_SPAWNS.length);
  });

  it("går rundture, der er frie og tørre hele vejen og ligger i Skovbrynet", () => {
    const bad: string[] = [];
    for (const r of RAVEN_SPAWNS) {
      const route = (r.territory?.route ?? []).map(([x, z]) => ({ x, z }));
      if (r.territory) expect(sanitizeTerritory(r.territory), r.id).toEqual(r.territory);
      for (const { point } of spawnSlots(r)) if (!r.territory && nav.isBlocked(point.x, point.z)) bad.push(`${r.id} ${where(point)}`);
      route.forEach((a, i) => {
        if (!["skovbrynet", "den_tavse_skov"].includes(ravenArea(a.x, a.z).id)) bad.push(`${r.id} uden for Skovbrynet ${where(a)}`);
        for (const p of line(a, route[(i + 1) % route.length]!)) if (nav.isBlocked(p.x, p.z) || ravenShore(p.x, p.z) < 2) return void bad.push(`${r.id} spærret ${where(p)}`);
      });
    }
    expect(bad).toEqual([]);
  }, 60_000);

  it("om dagen er vejen, lejren og det, questene sender folk hen til, uden for rovdyrenes rækkevidde", () => {
    const bad: string[] = [];
    for (const r of day)
      for (const [i, [x, z]] of (r.territory?.route ?? []).entries()) {
        const sight = Math.max(...r.members.map((m) => MONSTERS[m.kind]!.aggroRadius));
        if (sight === 0) continue;
        const next = r.territory!.route[(i + 1) % r.territory!.route.length]!;
        for (const p of line({ x, z }, { x: next[0], z: next[1] })) {
          if (ravenRoad(p.x, p.z) < sight) bad.push(`${r.id} når vejen ${where(p)}`);
          for (const n of RAVEN_NPCS) if (Math.hypot(n.x - p.x, n.z - p.z) < sight + 15) bad.push(`${r.id} når ${n.id}`);
          for (const { q, o } of visits) if (Math.hypot(o.x - p.x, o.z - p.z) < o.radius + sight) bad.push(`${r.id} når ${q.id}: ${o.label}`);
        }
      }
    expect([...new Set(bad)]).toEqual([]);
  });

  it("om natten går ulvene helt op til gærdet, men hjemstenen er tryg", () => {
    const camp = night.find((r) => r.id === "ravenwood_nat_lejren")!.territory!.route.map(([x, z]) => ({ x, z }));
    const near = camp.flatMap((a, i) => line(a, camp[(i + 1) % camp.length]!));
    const d = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.z - q.z);
    expect(Math.min(...near.map((p) => d(p, SKOV_CAMP)))).toBeLessThan(60);
    expect(Math.min(...near.map((p) => d(p, SKOV_SPAWN)))).toBeGreaterThan(MONSTERS.dusk_wolf!.aggroRadius + 15);
  });
});

describe("Skovbrynets quests", () => {
  it("kan gives, nås og klares i Ravneskoven, og belønningen passer til niveauet", () => {
    const kinds = new Set(RAVEN_SPAWNS.flatMap((r) => r.members.map((m) => m.kind)));
    const given = new Set(RAVEN_QUESTS.flatMap((q) => q.rewards.items?.map((i) => i.id) ?? []));
    for (const q of RAVEN_QUESTS) {
      expect(DEFAULT_QUESTS.filter((o) => o.id === q.id), q.id).toHaveLength(1);
      expect(npcZone(NPCS[q.giver]!), q.id).toBe("ravenwood");
      expect([12, 13], q.id).toContain(q.level);
      if (q.requires) expect(QUESTS[q.requires]!.level, q.id).toBeLessThanOrEqual(q.level);
      for (const o of q.objectives) {
        if (o.type === "kill") expect(kinds.has(o.monster), `${q.id}: ${o.monster}`).toBe(true);
        if (o.type === "collect") expect(given.has(o.item) || [...kinds].some((k) => LOOT_TABLES[k]!.entries.some((e) => e.items.includes(o.item))), `${q.id}: ${o.item}`).toBe(true);
        if (o.type === "talk") expect(npcZone(NPCS[o.npc]!), q.id).toBe("ravenwood");
      }
      for (const id of [...(q.rewards.choose ?? []), ...(q.rewards.items ?? []).map((i) => i.id)]) expect(ITEMS[id]!.level, `${q.id}: ${id}`).toBeLessThanOrEqual(q.level + 1);
    }
  });

  it("stederne har noget at fortælle, og man kan stå der", () => {
    for (const { q, o } of visits) {
      expect(o.found!.length, q.id).toBeGreaterThan(40);
      expect(objectiveLabel(o)).toContain(o.label);
      const free = Array.from({ length: 24 }, (_, i) => ({ x: o.x + Math.cos(i * 0.26) * o.radius * 0.85, z: o.z + Math.sin(i * 0.26) * o.radius * 0.85 })).filter((p) => !nav.isBlocked(p.x, p.z));
      expect(free.length, `${q.id}: ${o.label}`).toBeGreaterThan(7);
    }
    expect(visits.filter(({ o }) => OLD_OAKS.some((k) => k.x === o.x && k.z === o.z)).length).toBeGreaterThanOrEqual(6);
    expect(visits.some(({ o }) => o.x === LUMBER_TRACKS[2].x)).toBe(true);
  });

  it("mindst halvdelen er andet end at slå ihjel og samle", () => {
    const fights = RAVEN_QUESTS.filter((q) => q.objectives.some((o) => o.type === "kill" || (o.type === "collect" && o.item !== "raven_letter")));
    expect(fights.length * 2).toBeLessThan(RAVEN_QUESTS.length);
  });

  it("valgene udelukker hinanden begge veje", () => {
    for (const [a, b] of [["skov_braend", "skov_gem"], ["skov_salt", "skov_maerker"]] as const) {
      expect(QUESTS[a]!.requirements).toContainEqual({ type: "quest_not", quest: b });
      expect(QUESTS[b]!.requirements).toContainEqual({ type: "quest_not", quest: a });
    }
  });
});
