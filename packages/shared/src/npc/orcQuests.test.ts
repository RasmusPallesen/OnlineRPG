import { describe, expect, it } from "vitest";
import { MONSTERS, baseKind, rareVariantOf } from "../combat/monsters";
import { questXp, xpForKill, xpToNextLevel } from "../combat/stats";
import { ITEMS } from "../items/items";
import { LOOT_TABLES } from "../items/loot";
import { FLODDAL_CAMPS } from "../world/floddalCamps";
import { createNavigation } from "../world/navgrid";
import { ORC_CAMPS } from "../world/orcCamps";
import { ORC_EVENTS } from "../world/orcEvents";
import { ORC_FIRES, ORC_SITES, ORC_THINGS } from "../world/orcs";
import { monsterSpawnPoints, spawnSlots } from "../world/spawns";
import { TRADE_CAMP, TRADE_CAMP_ENTRANCE } from "../world/tradeCamp";
import { roadDistance, shoreDistance, valleyHeight } from "../world/valley";
import { ZONES } from "../world/zones";
import { ORC_QUESTS } from "./orcQuests";
import { NPCS } from "./npcs";
import { QUESTS } from "./quests";
import { TRADE_CAMP_NPCS } from "./tradeCampNpcs";

const valley = ZONES.valley;
const nav = createNavigation(valley.layout(), valley);
const points = monsterSpawnPoints(ORC_CAMPS);
const kinds = new Set(ORC_CAMPS.flatMap((c) => c.monsters));
const drops = (item: string) => [...kinds].filter((k) => LOOT_TABLES[k]?.entries.some((e) => e.items.includes(item)));
const where = (p: { x: number; z: number }) => `${Math.round(p.x)},${Math.round(p.z)}`;
/** Er der en vej det sidste stykke fra lejren? */
const reach = (a: { x: number; z: number }, b: { x: number; z: number }) => {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const at = d > 45 ? { x: b.x + ((a.x - b.x) / d) * 45, z: b.z + ((a.z - b.z) / d) * 45 } : a;
  return nav.isBlocked(at.x, at.z) || nav.findPath(at, b) !== null;
};

describe("orkerne og egnen omkring Karavanepladsen", () => {
  it("monstrene er niveau 10-20, står frit på tørt land og kan nås", () => {
    expect(new Set([...kinds].map((k) => MONSTERS[k]!.level))).toEqual(new Set([10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]));
    const bad: string[] = [];
    for (const p of points) {
      expect(LOOT_TABLES[p.kind], p.kind).toBeDefined();
      if (nav.isBlocked(p.x, p.z)) bad.push(`${p.kind} spærret ${where(p)}`);
      if (shoreDistance(p.x, p.z) < 3) bad.push(`${p.kind} i vandet ${where(p)}`);
    }
    for (const c of ORC_CAMPS) if (!monsterSpawnPoints([c]).every((p) => reach(TRADE_CAMP_ENTRANCE, p))) bad.push(`${c.id} kan ikke nås`);
    expect(bad).toEqual([]);
  }, 60_000);

  it("Karavanepladsen og vejen er trygge", () => {
    const bad: string[] = [];
    for (const p of points) {
      const sight = MONSTERS[p.kind]!.aggroRadius;
      if (roadDistance(p.x, p.z) < sight) bad.push(`${p.kind} når vejen ${where(p)}`);
      for (const s of [TRADE_CAMP, ...TRADE_CAMP_NPCS]) if (Math.hypot(s.x - p.x, s.z - p.z) < sight + 40) bad.push(`${p.kind} for tæt på lejren ${where(p)}`);
    }
    expect(bad).toEqual([]);
  });

  it("orkernes ting står på land og spærrer ikke vejen, og sporene bliver tættere mod passet", () => {
    const bad: string[] = [];
    for (const s of ORC_SITES)
      for (const [kind, dx, dz] of s.things) {
        const p = { x: s.x + dx, z: s.z + dz };
        if (shoreDistance(p.x, p.z) < 2) bad.push(`${s.id}: ${kind} i vandet`);
        if (kind in ORC_THINGS && roadDistance(p.x, p.z) < 0.6 + Math.min(1, ORC_THINGS[kind as keyof typeof ORC_THINGS][0] / 2) && s.id !== "skredet") bad.push(`${s.id}: ${kind} på vejen`);
        // Et telt på en stejl skrænt ville svæve i den ene side.
        const [w] = kind in ORC_THINGS ? ORC_THINGS[kind as keyof typeof ORC_THINGS] : [1];
        const h = [-1, 1].flatMap((i) => [-1, 1].map((j) => valleyHeight(p.x + (i * w) / 2, p.z + (j * w) / 2)));
        if (Math.max(...h) - Math.min(...h) > 1.5) bad.push(`${s.id}: ${kind} hælder ${(Math.max(...h) - Math.min(...h)).toFixed(1)} m`);
      }
    expect(bad).toEqual([]);
    expect(ORC_FIRES.length).toBeGreaterThan(4);
  });

  it("hver quest kan klares, og belønningen passer til niveauet", () => {
    for (const q of ORC_QUESTS) {
      expect(NPCS[q.giver]?.zone, q.id).toBe("valley");
      expect(q.level).toBeGreaterThanOrEqual(10);
      if (q.requires) expect(QUESTS[q.requires]!.level, q.id).toBeLessThanOrEqual(q.level);
      for (const o of q.objectives) {
        if (o.type === "talk") expect(NPCS[o.npc], o.npc).toBeDefined();
        if (o.type === "kill") {
          expect(kinds.has(o.monster), `${q.id}: ${o.monster}`).toBe(true);
          expect(MONSTERS[o.monster]!.level - q.level, `${q.id}: ${o.monster}`).toBeLessThanOrEqual(1);
        }
        if (o.type === "collect") expect(drops(o.item).length, `${q.id}: ${o.item}`).toBeGreaterThan(0);
        if (o.type === "visit") {
          expect(points.every((p) => Math.hypot(p.x - o.x, p.z - o.z) > o.radius + MONSTERS[p.kind]!.aggroRadius), `${q.id}: ${o.label}`).toBe(true);
          expect(reach(TRADE_CAMP_ENTRANCE, o) || [3, 5, 7].some((r) => reach(TRADE_CAMP_ENTRANCE, { x: o.x + r, z: o.z + r })), `${q.id}: ${o.label}`).toBe(true);
        }
      }
      for (const id of [...(q.rewards.choose ?? []), ...Object.values(q.rewards.classItem ?? {}), ...(q.rewards.items ?? []).map((i) => i.id)]) expect(ITEMS[id!]!.level, `${q.id}: ${id}`).toBeLessThanOrEqual(q.level + 1);
    }
  }, 60_000);

  it("questene fører fra niveau 10 til 19-20; resten kommer fra jagt og egnens andre quests (6.165)", () => {
    let [level, xp, extra] = [10, 0, 0];
    const gain = (n: number) => {
      xp += n;
      while (xp >= xpToNextLevel(level)) xp -= xpToNextLevel(level++);
    };
    const worth = (k: string) => xpForKill(MONSTERS[k]!.xp, MONSTERS[k]!.level, level);
    const log: string[] = [];
    for (const q of [...ORC_QUESTS].sort((a, b) => a.level - b.level)) {
      while (level < q.level) {
        extra++;
        gain(worth([...kinds].find((k) => (MONSTERS[k]!.level === level || MONSTERS[k]!.level === level + 1) && !MONSTERS[k]!.elite)!));
      }
      for (const o of q.objectives) {
        if (o.type === "kill") for (let i = 0; i < o.count; i++) gain(worth(o.monster));
        if (o.type === "collect") for (let i = 0; i < o.count / 2; i++) gain(worth(drops(o.item)[0]!));
      }
      gain(questXp(q.rewards));
      log.push(`${q.id} (${q.level}) -> ${level}`);
    }
    log.push(`ekstra: ${extra}`);
    expect(level, log.join("\n")).toBeGreaterThanOrEqual(19);
    expect(level, log.join("\n")).toBeLessThanOrEqual(20);
    expect(extra, log.join("\n")).toBeGreaterThan(150);
    expect(extra, log.join("\n")).toBeLessThanOrEqual(280);
  });

  it("alle almindelige monstre i Dalen har en meget sjælden slægtning, der er stærkere og taber noget særligt", () => {
    for (const k of new Set([...FLODDAL_CAMPS, ...ORC_CAMPS].flatMap((c) => c.monsters))) {
      const m = MONSTERS[k]!;
      if (m.elite) continue;
      const rare = MONSTERS[rareVariantOf(k)!];
      expect(rare, k).toBeDefined();
      expect(rare!.rare && baseKind(rare!.kind) === k).toBe(true);
      expect(rare!.level).toBe(m.level + 1);
      expect(rare!.maxHp).toBeGreaterThan(m.maxHp * 1.8);
      expect(LOOT_TABLES[rare!.kind]!.entries.some((e) => e.chance === 1), k).toBe(true);
      if (m.rareChance === undefined) continue;
      expect(m.rareChance).toBeLessThanOrEqual(0.02);
    }
  });

  it("begivenhederne dækker niveau 10-15 dag og nat og står frit uden for lejren", () => {
    const bad: string[] = [];
    for (const when of ["day", "night"] as const)
      for (let l = 10; l <= 15; l++) if (!ORC_EVENTS.some((e) => (e.when === "any" || e.when === when) && l >= e.levels[0] && l <= e.levels[1])) bad.push(`intet for niveau ${l}, ${when}`);
    for (const { event, levels } of ORC_EVENTS)
      for (const { point: p } of spawnSlots(event.spawn!)) {
        expect(MONSTERS[p.kind]!.level).toBeLessThanOrEqual(levels[1]);
        if (nav.isBlocked(p.x, p.z) || shoreDistance(p.x, p.z) < 2) bad.push(`${event.id} ${p.kind} ${where(p)}`);
        if (Math.hypot(p.x - TRADE_CAMP.x, p.z - TRADE_CAMP.z) < MONSTERS[p.kind]!.aggroRadius + 32) bad.push(`${event.id} når lejren`);
      }
    expect(bad).toEqual([]);
  });
});
