import { describe, expect, it } from "vitest";
import { MONSTERS } from "../combat/monsters";
import { FACTIONS, KOS_BELOW, REFUSE_BELOW, baseStandings, killHits, shiftStanding, standingLevel } from "../factions";
import { LOOT_TABLES } from "../items/loot";
import { ITEMS } from "../items/items";
import { FROST_LAKES, forestDensity, frostIce } from "../world/frost";
import { NavGrid } from "../world/navgrid";
import { monsterSpawnPoints } from "../world/spawns";
import { ZONES } from "../world/zones";
import { NPCS, npcWilling } from "./npcs";
import { QUESTS } from "./quests";

const frost = ZONES.frost;
const nav = new NavGrid(frost.layout(), frost);
const npcs = Object.values(NPCS).filter((n) => n.zone === "frost");
const quests = Object.values(QUESTS).filter((q) => NPCS[q.giver]?.zone === "frost");
const campKinds = new Set(frost.camps.flatMap((c) => c.monsters));
const dropsFrom = (item: string) => [...campKinds].filter((k) => LOOT_TABLES[k]?.entries.some((e) => e.items.includes(item)));

describe("frostplateauets beboere", () => {
  it("lejrene har niveau 15-25, ligger på plateauet og ikke på isen", () => {
    expect(frost.camps.length).toBeGreaterThanOrEqual(12);
    for (const p of monsterSpawnPoints(frost.camps)) {
      const m = MONSTERS[p.kind];
      expect(m, p.kind).toBeDefined();
      expect(m!.level, p.kind).toBeGreaterThanOrEqual(15);
      expect(m!.level, p.kind).toBeLessThanOrEqual(25);
      expect(Math.abs(p.x)).toBeLessThan(frost.size / 2 - 30);
      expect(Math.abs(p.z)).toBeLessThan(frost.size / 2 - 20);
      expect(frostIce(p.x, p.z), `${p.kind} står ikke på isen`).toBe(0);
    }
    // Rimlygterne holder til ved søerne, bjørnene og ånderne i skoven.
    for (const p of monsterSpawnPoints(frost.camps).filter((q) => q.kind === "frost_wisp")) {
      const shore = Math.min(...FROST_LAKES.map((l) => Math.hypot(p.x - l.x, p.z - l.z) - l.r));
      const woods = forestDensity(p.x, p.z);
      expect(shore < 12 || woods > 0.5, `rimlygte ved (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`).toBe(true);
    }
  });

  it("alle tre slags beboere findes, og hver har sin fraktion", () => {
    const factions = new Set([...campKinds].map((k) => MONSTERS[k]!.faction));
    expect([...factions].sort()).toEqual(["frostaanderne", "frostalferne", "plateauets_dyr"]);
    for (const kind of ["frostalf_mage", "frostalf_priest", "frostalf_rimemage", "frostalf_tidemage", "frostalf_lightwarden", "frostalf_judge"]) {
      expect(campKinds.has(kind), kind).toBe(true);
      const look = kind === "frostalf_priest" || kind === "frostalf_lightwarden" || kind === "frostalf_judge" ? "priest" : "mage";
      expect(MONSTERS[kind]!.models, `${kind} findes som mand og kvinde`).toEqual(
        expect.arrayContaining([`frostalf_${look}_male`, `frostalf_${look}_female`]),
      );
    }
    // Kaninen og elgen angriber aldrig selv; bjørnen gør.
    expect(MONSTERS.snow_hare!.aggroRadius).toBe(0);
    expect(MONSTERS.elk!.aggroRadius).toBe(0);
    expect(MONSTERS.frost_bear!.aggroRadius).toBeGreaterThan(0);
  });

  it("frostalferne er neutrale, angriber efter 3 drab og nægter handel og quests efter 19", () => {
    expect(FACTIONS.frostalferne.base).toBeGreaterThanOrEqual(KOS_BELOW);
    const s = baseStandings();
    const ylvara = NPCS.ylvara!;
    const progress = { standing: (id: keyof typeof s) => s[id] } as Parameters<typeof npcWilling>[1];
    let kills = 0;
    while (s.frostalferne >= KOS_BELOW) {
      for (const [id, delta] of killHits("frostalferne")) shiftStanding(s, id, delta);
      kills++;
    }
    expect(kills).toBe(3);
    expect(npcWilling(ylvara, progress)).toBe(true);
    while (s.frostalferne > REFUSE_BELOW) {
      for (const [id, delta] of killHits("frostalferne")) shiftStanding(s, id, delta);
      kills++;
    }
    expect(kills).toBe(19);
    expect(npcWilling(ylvara, progress)).toBe(false);
    // Frostånderne er alfernes fjender: et drab på en ånd hjælper lidt.
    expect(killHits("frostaanderne")).toContainEqual(["frostalferne", 5]);
    expect(standingLevel(FACTIONS.frostalferne.base)).toBe("indifferent");
  });

  it("alfernes NPC'er står frit i Alfelunden og har quests eller en butik", () => {
    expect(npcs.map((n) => n.id).sort()).toEqual(["eirlin", "thalion", "ylvara"]);
    for (const n of npcs) {
      expect(n.faction, n.id).toBe("frostalferne");
      expect(Math.hypot(n.x + 62, n.z + 38), `${n.id} i Alfelunden`).toBeLessThan(10);
      expect(nav.isBlocked(n.x, n.z), `${n.id} står frit`).toBe(false);
      expect(quests.some((q) => q.giver === n.id), `${n.id} har en quest`).toBe(true);
    }
    const shop = NPCS.eirlin!;
    for (const id of [...(shop.shop ?? []), ...(shop.shopLocked ?? []).map((l) => l.item)]) expect(ITEMS[id], id).toBeDefined();
  });

  it("hver quest kan klares: målene findes på plateauet, og niveauet passer", () => {
    expect(quests.length).toBeGreaterThanOrEqual(12);
    for (const q of quests) {
      expect(q.level, q.id).toBeGreaterThanOrEqual(15);
      expect(q.level, q.id).toBeLessThanOrEqual(25);
      if (q.requires) expect(QUESTS[q.requires], `${q.id} kræver ${q.requires}`).toBeDefined();
      for (const o of q.objectives) {
        if (o.type === "kill") expect(campKinds.has(o.monster), `${q.id}: ${o.monster} står i en lejr`).toBe(true);
        if (o.type === "collect") expect(dropsFrom(o.item).length, `${q.id}: ${o.item} falder fra en fjende`).toBeGreaterThan(0);
        if (o.type === "talk") expect(NPCS[o.npc], `${q.id}: ${o.npc}`).toBeDefined();
        if (o.type === "visit") expect(o.zone).toBe("frost");
      }
      for (const id of q.rewards.choose ?? []) expect(ITEMS[id], `${q.id}: ${id}`).toBeDefined();
      for (const id of Object.values(q.rewards.classItem ?? {})) expect(ITEMS[id!], `${q.id}: ${id}`).toBeDefined();
      expect(q.rewards.factions?.frostalferne ?? 0, `${q.id} giver anseelse hos alferne`).toBeGreaterThan(0);
    }
  });

  it("alt bytte og udstyr findes, og hvert væsen har en tabel", () => {
    for (const kind of [...campKinds, "rare_frost_spirit", "rare_frost_bear"]) {
      const table = LOOT_TABLES[kind];
      expect(table, kind).toBeDefined();
      for (const e of table!.entries) for (const id of e.items) expect(ITEMS[id], `${kind}: ${id}`).toBeDefined();
    }
  });
});
