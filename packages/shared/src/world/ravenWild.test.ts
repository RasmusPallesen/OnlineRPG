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
import { RAVEN_AREAS, coastDistance, ravenArea, ravenRoad, ravenShore } from "./ravenwood";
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
      for (const time of ["day", "night"]) expect(rows.filter((r) => r.when?.time === time).length, `${area.id} ${time}`).toBeGreaterThanOrEqual(4);
      expect(rows.some((r) => r.when?.time === "dusk"), `${area.id} skumring`).toBe(true);
      // Krybskytter og grævlinger fra Skovbrynet strejfer ét niveau ind i Den Tavse Skov.
      for (const r of rows) for (const { kind } of r.members) if (MONSTERS[kind]!.level < area.level[0] - 1 || MONSTERS[kind]!.level > area.level[1]) wrong.push(`${r.id}: ${kind}`);
    }
    expect(wrong).toEqual([]);
    expect(new Set(RAVEN_WILD_SPAWNS.map((r) => r.id)).size).toBe(RAVEN_WILD_SPAWNS.length);
  });

  it("de døde, de bidte og lygtemændene kommer om natten; krybskytter, bjørne, gobliner og grævlinger er der om dagen", () => {
    const out = (days: number) => [...new Set(RAVEN_WILD_SPAWNS.filter((r) => spawnActive(r.when, days)).flatMap((r) => r.members.map((m) => m.kind)))];
    const [day, night] = [out(200.5), out(200)];
    const always = new Set(RAVEN_WILD_SPAWNS.filter((r) => !r.when).flatMap((r) => r.members.map((m) => m.kind)));
    expect([...always].sort()).toEqual(["forest_demon", "old_forest_demon", "shore_crab", "stone_crab"]);
    const factions = (kinds: string[]) => new Set(kinds.filter((k) => !always.has(k)).map((k) => MONSTERS[k]!.faction));
    expect(factions(day)).toEqual(new Set(["fredlose", "dalens_dyr"]));
    expect(factions(night.filter((k) => !k.endsWith("_bat")))).toEqual(new Set(["de_rastlose", "vampyrhoffet"]));
    // Flagermusene (6.201) flyver fra skumringen og natten igennem, men aldrig om dagen.
    const bats = (kinds: string[]) => kinds.filter((k) => k.endsWith("_bat")).sort();
    expect(bats(day)).toEqual([]);
    expect(bats(night)).toEqual(["corpse_bat", "dwarf_bat", "edge_vampire_bat", "forest_bat", "raven_vampire_bat"]);
    expect(bats(out(200.8))).toEqual(bats(night));
    for (const model of ["badger", "goblin", "frost_bear_brown", "human_male"]) expect(day.some((k) => MONSTERS[k]!.model === model), model).toBe(true);
    expect(night.filter((k) => MONSTERS[k]!.traits?.turns)).toHaveLength(3);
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

  it("yderst i skoven er de smittede kun gale; dem, der kan forvandle sig, bor længere inde, dæmonerne dybest og krabberne på stranden", () => {
    const homes = (test: (kind: string) => boolean) => new Set(RAVEN_WILD_SPAWNS.filter((r) => r.members.some((m) => test(m.kind))).map((r) => RAVEN_AREAS.find((a) => r.id.startsWith(`ravenwood_${a.id}_`))!.id));
    expect(homes((k) => k.startsWith("mad_"))).toEqual(new Set(["skovbrynet", "den_tavse_skov"]));
    expect(homes((k) => !!MONSTERS[k]!.traits?.turns)).toEqual(new Set(["sortemosen", "den_navnloese_by", "ravnebakken", "granlien", "kanten"]));
    expect(homes((k) => k.endsWith("forest_demon"))).toEqual(new Set(["ravnebakken", "granlien", "kanten"]));
    const mad = RAVEN_DWELLERS.filter((m) => m.kind.startsWith("mad_")).map((m) => m.level);
    expect(Math.max(...mad)).toBeLessThan(Math.min(...RAVEN_DWELLERS.filter((m) => m.traits?.turns).map((m) => m.level)));
    const beach = RAVEN_WILD_SPAWNS.filter((r) => r.members.some((m) => m.kind.endsWith("_crab")));
    expect(beach.length).toBeGreaterThanOrEqual(6);
    for (const r of beach) for (const [x, z] of r.territory!.route) expect(coastDistance(x, z), r.id).toBeLessThan(25);
    // Vampyrflagermusene er de farligste af flagermusene.
    const hit = (k: string) => MONSTERS[k]!.damage[1] / MONSTERS[k]!.level;
    for (const v of ["raven_vampire_bat", "edge_vampire_bat"]) for (const k of ["dwarf_bat", "forest_bat", "corpse_bat"]) expect(hit(v)).toBeGreaterThan(hit(k));
  });

  it("de smittede længere inde bliver til en varulv på deres eget niveau, også efter en tur i databasen", () => {
    for (const m of RAVEN_DWELLERS.filter((d) => d.traits?.turns)) {
      const wolf = MONSTERS[m.traits!.turns!.into]!;
      expect(wolf, m.kind).toMatchObject({ model: "werewolf", level: m.level, faction: m.faction });
      expect(m.traits!.turns!.moon).toBe(true);
      // Ulven er den hårdeste kamp og giver mest.
      expect(wolf.xp).toBeGreaterThan(m.xp);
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
          if (ravenRoad(x, z) < (!r.when || r.when.time === "day" ? sight : 4)) bad.push(`${r.id} når vejen`);
          if (people.some((p) => Math.hypot(p.x - x, p.z - z) < sight + 10)) bad.push(`${r.id} når folk`);
          if (Math.hypot(SKOV_SPAWN.x - x, SKOV_SPAWN.z - z) < sight + 25) bad.push(`${r.id} når hjemstenen`);
        }
      });
    }
    expect([...new Set(bad)]).toEqual([]);
  }, 180_000);
});
