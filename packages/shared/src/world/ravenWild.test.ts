import { describe, expect, it } from "vitest";
import { MONSTERS, baseKind, rareVariantOf } from "../combat/monsters";
import { RAVEN_DWELLERS } from "../combat/ravenDwellers";
import { sanitizeContent, defaultContent } from "../content";
import { ITEMS } from "../items/items";
import { LOOT_TABLES, MONSTER_GEAR } from "../items/loot";
import { NPCS, npcZone } from "../npc/npcs";
import { createNavigation } from "./navgrid";
import { SKOV_SPAWN } from "./ravenCamp";
import { RAVEN_WILD_SPAWNS } from "./ravenWild";
import { RAVEN_AREAS, ravenArea, ravenRoad, ravenShore } from "./ravenwood";
import { sanitizeTerritory, spawnActive } from "./spawns";
import { ZONES } from "./zones";

const zone = ZONES.ravenwood;
const nav = createNavigation(zone.layout(), zone);
const people = Object.values(NPCS).filter((n) => npcZone(n) === "ravenwood");
const sightOf = (kind: string) => Math.max(MONSTERS[kind]!.aggroRadius, MONSTERS[kind]!.traits?.territorial?.radius ?? 0);

describe("Ravneskovens beboere", () => {
  it("hver egn har sine egne om dagen og om natten, og niveauerne følger egnen", () => {
    const wrong: string[] = [];
    for (const area of RAVEN_AREAS) {
      const rows = RAVEN_WILD_SPAWNS.filter((r) => r.id.startsWith(`ravenwood_${area.id}_`));
      for (const time of ["day", "night"]) expect(rows.filter((r) => r.when!.time === time).length, `${area.id} ${time}`).toBeGreaterThanOrEqual(4);
      // Krybskytter og grævlinger fra Skovbrynet strejfer ét niveau ind i Den Tavse Skov.
      for (const r of rows) for (const { kind } of r.members) if (MONSTERS[kind]!.level < area.level[0] - 1 || MONSTERS[kind]!.level > area.level[1]) wrong.push(`${r.id}: ${kind}`);
    }
    expect(wrong).toEqual([]);
    expect(new Set(RAVEN_WILD_SPAWNS.map((r) => r.id)).size).toBe(RAVEN_WILD_SPAWNS.length);
  });

  it("de døde, de bidte og lygtemændene kommer om natten; krybskytter, bjørne, gobliner og grævlinger er der om dagen", () => {
    const out = (days: number) => [...new Set(RAVEN_WILD_SPAWNS.filter((r) => spawnActive(r.when, days)).flatMap((r) => r.members.map((m) => m.kind)))];
    const [day, night] = [out(200.5), out(200)];
    expect(new Set(day.map((k) => MONSTERS[k]!.faction))).toEqual(new Set(["fredlose", "dalens_dyr"]));
    expect(new Set(night.map((k) => MONSTERS[k]!.faction))).toEqual(new Set(["de_rastlose", "vampyrhoffet"]));
    for (const model of ["badger", "goblin", "frost_bear_brown", "human_male"]) expect(day.some((k) => MONSTERS[k]!.model === model), model).toBe(true);
    expect(night.filter((k) => MONSTERS[k]!.traits?.turns)).toHaveLength(4);
    expect(night.filter((k) => k.endsWith("_light"))).toHaveLength(4);
    // Alle arter bruges: enten i skoven, som sjælden slægtning eller som det, en bidt bliver til.
    const into = [...day, ...night].map((k) => MONSTERS[k]!.traits?.turns?.into);
    for (const m of RAVEN_DWELLERS) expect(m.rare || day.includes(m.kind) || night.includes(m.kind) || into.includes(m.kind), m.kind).toBe(true);
  });

  it("alle har bytte, og de, der slår med våben, har et", () => {
    for (const m of RAVEN_DWELLERS) {
      expect(LOOT_TABLES[m.kind], m.kind).toBeDefined();
      for (const e of LOOT_TABLES[m.kind]!.entries) for (const id of e.items) expect(ITEMS[id], `${m.kind}: ${id}`).toBeDefined();
      if (m.rareVariant) expect(baseKind(rareVariantOf(m.kind)!)).toBe(m.kind);
      for (const g of MONSTER_GEAR[m.kind] ?? []) for (const [id] of g.items) expect(ITEMS[id], `${m.kind}: ${id}`).toBeDefined();
      if (/Chop|Ranged/.test(m.attackAnimation)) expect(!!m.classes || MONSTER_GEAR[m.kind]?.some((g) => g.slot === "mainHand"), m.kind).toBe(true);
    }
  });

  it("de bidte bliver til en varulv på deres eget niveau, også efter en tur i databasen", () => {
    for (const m of RAVEN_DWELLERS.filter((d) => d.traits?.turns)) {
      const wolf = MONSTERS[m.traits!.turns!.into]!;
      expect(wolf, m.kind).toMatchObject({ model: "werewolf", level: m.level, faction: m.faction });
      // Det er ulven, man får erfaring for.
      expect(wolf.xp).toBeGreaterThan(m.xp * 2);
    }
    const clean = sanitizeContent(defaultContent()).content;
    for (const m of RAVEN_DWELLERS) expect(clean.monsters.find((d) => d.kind === m.kind)?.traits, m.kind).toEqual(m.traits);
  });

  it("rundturene er frie og tørre, vejen er fri om dagen, og lejren er tryg hele døgnet", () => {
    const bad: string[] = [];
    for (const r of RAVEN_WILD_SPAWNS) {
      expect(sanitizeTerritory(r.territory), r.id).toEqual(r.territory);
      const sight = Math.max(...r.members.map((m) => sightOf(m.kind)));
      const route = r.territory!.route;
      route.forEach(([ax, az], i) => {
        const [bx, bz] = route[(i + 1) % route.length]!;
        if (!r.id.startsWith(`ravenwood_${ravenArea(ax, az).id}_`)) bad.push(`${r.id} uden for egnen`);
        const n = Math.ceil(Math.hypot(bx - ax, bz - az));
        for (let k = 0; k <= n; k++) {
          const [x, z] = [ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n];
          if (nav.isBlocked(x, z) || ravenShore(x, z) < 2) bad.push(`${r.id} spærret`);
          if (ravenRoad(x, z) < (r.when!.time === "day" ? sight : 4)) bad.push(`${r.id} når vejen`);
          if (people.some((p) => Math.hypot(p.x - x, p.z - z) < sight + 10)) bad.push(`${r.id} når folk`);
          if (Math.hypot(SKOV_SPAWN.x - x, SKOV_SPAWN.z - z) < sight + 25) bad.push(`${r.id} når hjemstenen`);
        }
      });
    }
    expect([...new Set(bad)]).toEqual([]);
  }, 180_000);
});
