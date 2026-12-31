import { describe, expect, it } from "vitest";
import { MONSTERS, type MonsterDef } from "../combat/monsters";
import { questXp, xpForKill, xpToNextLevel } from "../combat/stats";
import { defaultContent, sanitizeContent } from "../content";
import { ITEMS } from "../items/items";
import { LOOT_TABLES } from "../items/loot";
import { GATES, gateZone } from "../progression";
import { FLODDAL_CAMPS } from "../world/floddalCamps";
import { FLODDAL_EVENTS } from "../world/floddalEvents";
import { createNavigation } from "../world/navgrid";
import { monsterSpawnPoints, spawnSlots } from "../world/spawns";
import { FLODDAL_SPAWN, roadDistance, toTown, valleyWater } from "../world/valley";
import { NEW_CHARACTER_ZONE, ZONES } from "../world/zones";
import { CRAFT_QUESTS } from "./craftQuests";
import { FLODDAL_NPCS, NPC_LOOKS } from "./floddalNpcs";
import { FLODDAL_QUESTS } from "./floddalQuests";
import { NPCS } from "./npcs";
import { QUESTS } from "./quests";

const valley = ZONES.valley;
const nav = createNavigation(valley.layout(), valley);
const points = monsterSpawnPoints(FLODDAL_CAMPS);
const kinds = new Set(FLODDAL_CAMPS.flatMap((c) => c.monsters));
const drops = (item: string) => [...kinds].filter((k) => LOOT_TABLES[k]?.entries.some((e) => e.items.includes(item)));
const dry = (x: number, z: number) => (valleyWater(x, z) ?? -Infinity) < valley.height(x, z) + 0.2;
const worth = (m: MonsterDef, level: number) => xpForKill(m.xp, m.level, level);
const where = (p: { x: number; z: number }) => toTown(p.x, p.z).map(Math.round).join(",");

describe("Floddal som startzone", () => {
  it("nye figurer begynder i Dalen, og alt indhold kommer gennem rensningen", () => {
    expect(NEW_CHARACTER_ZONE).toBe("valley");
    const { content, warnings } = sanitizeContent(defaultContent());
    expect(warnings).toEqual([]);
    for (const q of FLODDAL_QUESTS) expect(content.quests.find((c) => c.id === q.id), q.id).toEqual(JSON.parse(JSON.stringify(q)));
  });

  it("monstrene er niveau 1-10, står frit på land og har bytte", () => {
    const bad: string[] = [];
    for (const p of points) {
      const m = MONSTERS[p.kind]!;
      expect(m, p.kind).toBeDefined();
      expect(m.level).toBeLessThanOrEqual(10);
      expect(LOOT_TABLES[p.kind], p.kind).toBeDefined();
      if (!dry(p.x, p.z)) bad.push(`${p.kind} i vandet ${where(p)}`);
      if (nav.isBlocked(p.x, p.z)) bad.push(`${p.kind} spærret ${where(p)}`);
    }
    expect(bad).toEqual([]);
    expect(new Set([...kinds].map((k) => MONSTERS[k]!.level))).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
  }, 60_000);

  it("byen, vejene og holdepladserne er trygge: ingen ser en der fra sin lejr", () => {
    const safe = [FLODDAL_SPAWN, ...FLODDAL_NPCS, ...Object.values(GATES).filter((g) => gateZone(g) === "valley")];
    const bad: string[] = [];
    for (const p of points) {
      const reach = MONSTERS[p.kind]!.aggroRadius + 3;
      for (const s of safe) if (Math.hypot(s.x - p.x, s.z - p.z) < reach) bad.push(`${p.kind} ved ${"id" in s ? s.id : "startstedet"}`);
      // Kirkegården og klosteret har egne stier ind til de døde.
      if (!["restless_dead", "cloister_monk", "cloister_guard", "black_abbot"].includes(p.kind) && roadDistance(p.x, p.z) < reach - 3) bad.push(`${p.kind} ${where(p)} når vejen`);
    }
    expect(bad).toEqual([]);
  });

  it("NPC'erne står frit, i nærheden af andre, og har noget at byde på", () => {
    const bad: string[] = [];
    for (const n of FLODDAL_NPCS) {
      expect(NPCS[n.id]).toBeDefined();
      expect(NPC_LOOKS[n.id], n.id).toBeDefined();
      if (nav.isBlocked(n.x, n.z)) bad.push(`${n.id} spærret ${where(n)}`);
      if (!dry(n.x, n.z)) bad.push(`${n.id} i vandet`);
      const talks = [...FLODDAL_QUESTS, ...CRAFT_QUESTS].some((q) => q.giver === n.id || q.objectives.some((o) => o.type === "talk" && o.npc === n.id));
      if (!talks && !n.shop && !n.trainer && !n.bank) bad.push(`${n.id} har intet`);
      for (const id of [...(n.shop ?? []), ...Object.values(n.equipment)]) expect(ITEMS[id!], `${n.id}: ${id}`).toBeDefined();
    }
    for (const [i, a] of FLODDAL_NPCS.entries()) for (const b of FLODDAL_NPCS.slice(i + 1)) if (Math.hypot(a.x - b.x, a.z - b.z) < 1.8) bad.push(`${a.id} oven i ${b.id}`);
    expect(bad).toEqual([]);
  }, 60_000);

  it("man kan gå til byens NPC'er og til hver lejr", () => {
    const reach = (a: { x: number; z: number }, b: { x: number; z: number }) => {
      let at = a;
      // Vejfinderen kigger 70-80 m frem ad gangen; her er det nok, at der er en vej i det sidste stykke.
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d > 45) at = { x: b.x + ((a.x - b.x) / d) * 45, z: b.z + ((a.z - b.z) / d) * 45 };
      return nav.isBlocked(at.x, at.z) || nav.findPath(at, b) !== null;
    };
    // Bankøren står bag skranken; man skal kunne nå hen foran den.
    const front = (n: (typeof FLODDAL_NPCS)[number]) => (n.bank ? { x: n.x + Math.sin(n.rotY) * 2.6, z: n.z + Math.cos(n.rotY) * 2.6 } : n);
    const bad = [
      ...FLODDAL_NPCS.filter((n) => n.id !== "lambert" && !reach(FLODDAL_SPAWN, front(n))).map((n) => n.id),
      ...FLODDAL_CAMPS.filter((c) => !monsterSpawnPoints([c]).some((p) => reach(FLODDAL_SPAWN, p))).map((c) => c.id),
    ];
    expect(bad).toEqual([]);
  }, 60_000);

  it("hver quest kan klares i Dalen, og der er nok af det, man skal finde", () => {
    for (const q of FLODDAL_QUESTS) {
      expect(NPCS[q.giver]?.zone, q.id).toBe("valley");
      expect(q.level).toBeLessThanOrEqual(10);
      if (q.requires) expect(QUESTS[q.requires]!.level, q.id).toBeLessThanOrEqual(q.level);
      for (const o of q.objectives) {
        if (o.type === "kill") {
          expect(kinds.has(o.monster), `${q.id}: ${o.monster}`).toBe(true);
          expect(MONSTERS[o.monster]!.level - q.level, `${q.id}: ${o.monster}`).toBeLessThanOrEqual(1);
        }
        if (o.type === "collect") expect(drops(o.item).length, `${q.id}: ${o.item}`).toBeGreaterThan(0);
        if (o.type === "visit") {
          expect(dry(o.x, o.z), `${q.id}: ${o.label}`).toBe(true);
          expect(points.every((p) => Math.hypot(p.x - o.x, p.z - o.z) > o.radius), `${q.id}: ${o.label}`).toBe(true);
        }
      }
      for (const id of [...(q.rewards.choose ?? []), ...Object.values(q.rewards.classItem ?? {}), ...(q.rewards.items ?? []).map((i) => i.id)]) {
        expect(ITEMS[id!], `${q.id}: ${id}`).toBeDefined();
        // Belønningen kan bruges nu eller om højst to niveauer.
        expect(ITEMS[id!]!.level, `${q.id}: ${id}`).toBeLessThanOrEqual(q.level + 2);
      }
    }
  });

  it("questene bærer en ny spiller til niveau 9 uden meget ekstra jagt", () => {
    let [level, xp, extra] = [1, 0, 0];
    const gain = (n: number) => {
      xp += n;
      while (xp >= xpToNextLevel(level)) xp -= xpToNextLevel(level++);
    };
    const log: string[] = [];
    for (const q of FLODDAL_QUESTS) {
      while (level < q.level) {
        extra++;
        gain(worth(MONSTERS[[...kinds].find((k) => MONSTERS[k]!.level === level && !MONSTERS[k]!.elite) ?? "field_rat"]!, level));
      }
      for (const o of q.objectives) {
        if (o.type === "kill") for (let i = 0; i < o.count; i++) gain(worth(MONSTERS[o.monster]!, level));
        // Genstande falder fra halvdelen; nogle af drabene er dem, questen alligevel beder om.
        if (o.type === "collect") for (let i = 0; i < o.count / 2; i++) gain(worth(MONSTERS[drops(o.item)[0]!]!, level));
      }
      gain(questXp(q.rewards));
      log.push(`${q.id} (${q.level}) -> ${level}`);
    }
    expect(level, log.join("\n")).toBeGreaterThanOrEqual(9);
    expect(level, log.join("\n")).toBeLessThanOrEqual(10);
    expect(extra, log.join("\n")).toBeLessThanOrEqual(12);
  });

  it("begivenhederne dækker alle niveauer dag og nat og står frit uden for startstedet", () => {
    for (const time of ["day", "night"] as const)
      for (let level = 1; level <= 9; level++)
        expect(FLODDAL_EVENTS.some((e) => (e.when === "any" || e.when === time) && level >= e.levels[0] && level <= e.levels[1]), `niveau ${level}, ${time}`).toBe(true);
    const bad: string[] = [];
    for (const { event, levels } of FLODDAL_EVENTS) {
      expect(event.spawn!.max).toBeLessThanOrEqual(6);
      expect(event.minutes).toBeGreaterThanOrEqual(10);
      for (const { point: p } of spawnSlots(event.spawn!)) {
        expect(MONSTERS[p.kind]!.level).toBeLessThanOrEqual(levels[1]);
        if (nav.isBlocked(p.x, p.z) || !dry(p.x, p.z)) bad.push(`${event.id} ${p.kind} ${where(p)}`);
        for (const n of [FLODDAL_SPAWN, ...FLODDAL_NPCS]) if (Math.hypot(n.x - p.x, n.z - p.z) < MONSTERS[p.kind]!.aggroRadius) bad.push(`${event.id} for tæt på ${"id" in n ? n.id : "startstedet"}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
