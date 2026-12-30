import { describe, expect, it } from "vitest";
import { MONSTERS, baseKind, rareVariantOf } from "../combat/monsters";
import { ITEMS } from "../items/items";
import { LOOT_TABLES } from "../items/loot";
import { PACT_EVENTS, PACT_EVENT_PREFIX } from "../world/goblinEvents";
import { GOBLIN_CAMPS, GOBLIN_SITES, GOBLIN_THINGS, goblinSite } from "../world/goblins";
import { createNavigation } from "../world/navgrid";
import { ORC_THINGS } from "../world/orcs";
import { monsterSpawnPoints, spawnSlots } from "../world/spawns";
import { FLODDAL, VALLEY_ROADS, farmDistance, roadDistance, shoreDistance, townPoint, valleyHeight } from "../world/valley";
import { ZONES } from "../world/zones";
import { GOBLIN_NPCS } from "./goblinNpcs";
import { GOBLIN_QUESTS } from "./goblinQuests";
import { NPCS } from "./npcs";
import { QUESTS } from "./quests";

const valley = ZONES.valley;
const nav = createNavigation(valley.layout(), valley);
const points = monsterSpawnPoints(GOBLIN_CAMPS);
const kinds = new Set(GOBLIN_CAMPS.flatMap((c) => c.monsters));
const drops = (item: string) => [...kinds].filter((k) => LOOT_TABLES[k]?.entries.some((e) => e.items.includes(item)));
const where = (p: { x: number; z: number }) => `${Math.round(p.x)},${Math.round(p.z)}`;
const sizes = { ...ORC_THINGS, ...GOBLIN_THINGS } as Record<string, readonly [number, number, number]>;
/** Er der en vej det sidste stykke ind fra `from`? */
const reach = (from: { x: number; z: number }, to: { x: number; z: number }, step = 40) => {
  const d = Math.hypot(to.x - from.x, to.z - from.z);
  const at = d > step ? { x: to.x + ((from.x - to.x) / d) * step, z: to.z + ((from.z - to.z) / d) * step } : from;
  return nav.isBlocked(at.x, at.z) || nav.findPath(at, to) !== null;
};

describe("goblinerne i Dalens nordvestlige hjørne", () => {
  it("handelsvejen går fra Floddal til Barnasborg, er fri hele vejen og ikke for stejl", () => {
    const road = VALLEY_ROADS.find((r) => r.id === "handelsvejen")!.points;
    const [start, end] = [road[0]!, road[road.length - 1]!];
    expect(Math.hypot(start[0] - FLODDAL.x, start[1] - FLODDAL.z)).toBeLessThan(200);
    const fort = goblinSite("barnasborg");
    expect(Math.hypot(end[0] - fort.x, end[1] - fort.z)).toBeLessThan(45);
    const bad: string[] = [];
    road.forEach(([x, z], i) => {
      if (nav.isBlocked(x, z)) bad.push(`spærret ${where({ x, z })}`);
      if (shoreDistance(x, z) < 3) bad.push(`vand ${where({ x, z })}`);
      const p = road[i - 1];
      if (p && Math.abs(valleyHeight(x, z) - valleyHeight(...p)) / Math.hypot(x - p[0], z - p[1]) > 0.3) bad.push(`stejl ${where({ x, z })}`);
    });
    expect(bad).toEqual([]);
    expect(nav.findPath({ x: end[0], z: end[1] }, { x: fort.x, z: fort.z - 6 })).not.toBeNull();
  }, 60_000);

  it("monstrene står frit på tørt land og kan nås, og folkene kan man komme hen til i fred", () => {
    const bad: string[] = [];
    expect(Math.min(...[...kinds].map((k) => MONSTERS[k]!.level))).toBe(8);
    for (const p of points) {
      expect(LOOT_TABLES[p.kind], p.kind).toBeDefined();
      if (nav.isBlocked(p.x, p.z)) bad.push(`${p.kind} spærret ${where(p)}`);
      if (shoreDistance(p.x, p.z) < 3) bad.push(`${p.kind} i vandet ${where(p)}`);
      if (farmDistance(p.x, p.z) < 60) bad.push(`${p.kind} ved markerne ${where(p)}`);
    }
    for (const c of GOBLIN_CAMPS) {
      // Barnasborg har kun én åbning, og den vender mod sydøst.
      const inside = c.id === "goblin_borgen" || c.id === "goblin_barnas";
      const from = inside ? { x: goblinSite("barnasborg").x - 14, z: goblinSite("barnasborg").z - 34 } : { x: c.x, z: c.z - 60 };
      if (!monsterSpawnPoints([c]).every((p) => reach(from, p, 60))) bad.push(`${c.id} kan ikke nås`);
    }
    for (const n of GOBLIN_NPCS) {
      if (nav.isBlocked(n.x, n.z)) bad.push(`${n.id} står i noget`);
      if (!reach({ x: n.x, z: n.z - 40 }, n)) bad.push(`${n.id} kan ikke nås`);
      if (points.some((p) => MONSTERS[p.kind]!.faction === "goblinerne" && Math.hypot(p.x - n.x, p.z - n.z) < 80)) bad.push(`${n.id} har Barnas for tæt på`);
      if (n.guard) expect(MONSTERS[n.guard]?.traits?.guard, n.id).toBe(true);
    }
    expect(bad).toEqual([]);
  }, 60_000);

  it("tingene spærrer ikke vejen og hælder ikke", () => {
    const bad: string[] = [];
    for (const s of GOBLIN_SITES)
      for (const [kind, dx, dz] of s.things) {
        const p = { x: s.x + dx, z: s.z + dz };
        const [w, h] = sizes[kind] ?? [1, 1];
        if (shoreDistance(p.x, p.z) < 2) bad.push(`${s.id}: ${kind} i vandet`);
        if (h > 0 && roadDistance(p.x, p.z) < 0.6 + Math.min(1, w / 2)) bad.push(`${s.id}: ${kind} på vejen`);
        if (h === 0) continue;
        const y = [-1, 1].flatMap((i) => [-1, 1].map((j) => valleyHeight(p.x + (i * w) / 2, p.z + (j * w) / 2)));
        if (Math.max(...y) - Math.min(...y) > 1.5) bad.push(`${s.id}: ${kind} hælder`);
      }
    expect(bad).toEqual([]);
  });

  it("hver quest kan klares, og belønningen passer til niveauet", () => {
    for (const q of GOBLIN_QUESTS) {
      expect(NPCS[q.giver]?.zone, q.id).toBe("valley");
      if (q.requires) expect(QUESTS[q.requires]!.level, q.id).toBeLessThanOrEqual(q.level);
      for (const o of q.objectives) {
        if (o.type === "talk") expect(NPCS[o.npc], o.npc).toBeDefined();
        if (o.type === "kill") {
          expect(kinds.has(o.monster), `${q.id}: ${o.monster}`).toBe(true);
          expect(MONSTERS[o.monster]!.level - q.level, `${q.id}: ${o.monster}`).toBeLessThanOrEqual(1);
          expect(MONSTERS[o.monster]!.faction, q.id).toBe("goblinerne");
        }
        if (o.type === "collect") expect(drops(o.item).length, `${q.id}: ${o.item}`).toBeGreaterThan(0);
        if (o.type === "visit") {
          expect(points.every((p) => Math.hypot(p.x - o.x, p.z - o.z) > o.radius + MONSTERS[p.kind]!.aggroRadius), `${q.id}: ${o.label}`).toBe(true);
          expect([0, 4, 8].some((r) => reach({ x: o.x, z: o.z - 40 }, { x: o.x + r, z: o.z })), `${q.id}: ${o.label}`).toBe(true);
        }
      }
      for (const id of [...(q.rewards.choose ?? []), ...(q.rewards.items ?? []).map((i) => i.id)]) expect(ITEMS[id]!.level, `${q.id}: ${id}`).toBeLessThanOrEqual(q.level + 1);
    }
  });

  it("anseelsen fra Zirkas første quests er nok til at få den sidste", () => {
    const need = QUESTS.goblin_barnas!.requirements!.find((r) => r.type === "faction")!;
    const got = ["goblin_sporet", "goblin_tilliden", "goblin_fanerne"].reduce((n, id) => n + (QUESTS[id]!.rewards.factions?.humbai ?? 0), 0);
    expect(got).toBeGreaterThanOrEqual((need as { min: number }).min);
  });

  it("alle almindelige gobliner har en sjælden slægtning, der er stærkere og taber noget særligt", () => {
    for (const k of kinds) {
      const m = MONSTERS[k]!;
      if (m.elite) continue;
      const rare = MONSTERS[rareVariantOf(k)!]!;
      expect(rare?.rare && baseKind(rare.kind) === k, k).toBe(true);
      expect(rare.level).toBe(m.level + 1);
      expect(LOOT_TABLES[rare.kind]!.entries.some((e) => e.chance === 1), k).toBe(true);
    }
  });

  it("pagtens angreb dækker niveau 7-20, står frit og når hverken byen eller markerne", () => {
    const bad: string[] = [];
    for (let l = 7; l <= 20; l++) if (!PACT_EVENTS.some((e) => l >= e.levels[0] && l <= e.levels[1])) bad.push(`intet for niveau ${l}`);
    for (const { event, levels } of PACT_EVENTS) {
      expect(event.id.startsWith(PACT_EVENT_PREFIX)).toBe(true);
      for (const { point: p } of spawnSlots(event.spawn!)) {
        const { level, aggroRadius } = MONSTERS[p.kind]!;
        if (level > levels[1] || level < 7) bad.push(`${event.id}: ${p.kind}`);
        if (nav.isBlocked(p.x, p.z)) bad.push(`${event.id} ${p.kind} spærret ${where(p)}`);
        if (farmDistance(p.x, p.z) < aggroRadius + 2) bad.push(`${event.id} ${p.kind} når markerne ${where(p)} ${farmDistance(p.x, p.z).toFixed(0)}`);
        const square = townPoint(0, 0);
        if (Math.hypot(p.x - square.x, p.z - square.z) < 150) bad.push(`${event.id} ${p.kind} for tæt på torvet`);
      }
    }
    expect(bad).toEqual([]);
  });
});
