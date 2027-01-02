import { describe, expect, it } from "vitest";
import { MONSTERS, baseKind, rareVariantOf } from "../combat/monsters";
import { ITEMS } from "../items/items";
import { LOOT_TABLES } from "../items/loot";
import { NPCS } from "../npc/npcs";
import { FLODDAL_CAMPS } from "./floddalCamps";
import { createNavigation } from "./navgrid";
import { GOBLIN_CAMPS } from "./goblins";
import { ORC_CAMPS } from "./orcCamps";
import { SEASONS, seasonOf } from "./season";
import { sanitizeTerritory, sanitizeWhen, spawnActive, spawnSlots, type SpawnRow } from "./spawns";
import { FLODDAL, VALLEY_LAKE, farmDistance, roadDistance, shoreDistance, valleyHeight, valleyWater } from "./valley";
import { WILDLIFE_SPAWNS } from "./wildlife";
import { ZONES } from "./zones";

const valley = ZONES.valley;
const nav = createNavigation(valley.layout(), valley);
const slots = WILDLIFE_SPAWNS.flatMap((row) => spawnSlots(row).map(({ point }) => ({ row, ...point, def: MONSTERS[point.kind]! })));
/** De steder, dyrene kommer: pladserne, eller punkterne på rundturen for dem, der har et revir. */
const visited = WILDLIFE_SPAWNS.flatMap((row) => {
  const route = row.territory?.route ?? [];
  if (route.length === 0) return slots.filter((s) => s.row === row);
  return route.flatMap(([x, z]) => row.members.map((m) => ({ row, x, z, kind: m.kind, def: MONSTERS[m.kind]! })));
});
const kindsIn = (rows: readonly SpawnRow[]) => new Set(rows.flatMap((r) => r.members.map((m) => m.kind)));
const at = (s: { row: SpawnRow; kind: string; x: number; z: number }) => `${s.row.id} ${s.kind} ${Math.round(s.x)},${Math.round(s.z)}`;
/** En dag og en nat midt i hver årstid. */
const moment = (season: string, night: boolean) => {
  for (let d = 0; d < 360; d++) if (seasonOf(d) === season && seasonOf(d + 30) === season) return d + 30 + (night ? 0 : 0.5);
  throw new Error(season);
};
const active = (season: string, night: boolean) => kindsIn(WILDLIFE_SPAWNS.filter((r) => spawnActive(r.when, moment(season, night))));

describe("Dalens vilde natur", () => {
  it("alle pladser er tørre og frie og ligger uden for vejens og folks rækkevidde", () => {
    const bad: string[] = [];
    const people = [...Object.values(NPCS).filter((n) => n.zone === "valley"), valley.spawn];
    for (const s of visited) {
      const sight = s.def.faction === "nisserne" ? 0 : s.def.aggroRadius;
      if (shoreDistance(s.x, s.z) < 2 || (valleyWater(s.x, s.z) ?? -Infinity) > valleyHeight(s.x, s.z) + 0.3) bad.push(`${at(s)} i vandet`);
      if (roadDistance(s.x, s.z) < sight + 2) bad.push(`${at(s)} når vejen`);
      if (sight > 0 && farmDistance(s.x, s.z) < sight) bad.push(`${at(s)} når markerne`);
      for (const p of people) if (Math.hypot(p.x - s.x, p.z - s.z) < sight + 20) bad.push(`${at(s)} for tæt på folk`);
    }
    expect(bad).toEqual([]);
  });

  it("pladserne og rundturene er ikke spærret af træer, sten eller skrænter", () => {
    // Navigationen regnes ud i vinduer (op til 0,2 s hver), så her tages alle faste pladser og hver tredje rundtur;
    // scriptet, der lægger rundturene, har tjekket hvert stykke af dem alle.
    const bad: string[] = [];
    WILDLIFE_SPAWNS.forEach((row, i) => {
      const route = row.territory?.route ?? [];
      if (route.length > 0 && i % 3 !== 0) return;
      const points = route.length > 0 ? [{ x: route[0]![0], z: route[0]![1] }] : slots.filter((s) => s.row === row);
      for (const p of points) if (nav.isBlocked(p.x, p.z)) bad.push(`${row.id} ${p.x},${p.z}`);
    });
    expect(bad).toEqual([]);
  }, 120_000);

  it("dyrene står ikke oven i questenes lejre", () => {
    const bad = WILDLIFE_SPAWNS.filter((r) => [...FLODDAL_CAMPS, ...ORC_CAMPS, ...GOBLIN_CAMPS].some((c) => Math.hypot(c.x - r.x, c.z - r.z) < c.radius + r.radius)).map((r) => r.id);
    expect(bad).toEqual([]);
    expect(new Set(WILDLIFE_SPAWNS.map((r) => r.id)).size).toBe(WILDLIFE_SPAWNS.length);
  });

  it("rundturene er lukkede, hænger sammen og holder sig fra orkernes fort og stien derop", () => {
    const bad: string[] = [];
    for (const row of WILDLIFE_SPAWNS) {
      const { route = [], dance } = row.territory ?? {};
      if (route.length === 0) continue;
      expect(dance).toBeUndefined();
      if (route.length < 3) bad.push(`${row.id} har kun ${route.length} punkter`);
      route.forEach(([x, z], i) => {
        const [nx, nz] = route[(i + 1) % route.length]!;
        if (Math.hypot(nx - x, nz - z) > 75) bad.push(`${row.id} springer ved ${x},${z}`);
        if (Math.hypot(x + 1325, z - 2070) < 220) bad.push(`${row.id} når fortet`);
      });
      if (JSON.stringify(sanitizeTerritory(row.territory)) !== JSON.stringify(row.territory)) bad.push(`${row.id} ændres af sanitizeTerritory`);
    }
    expect(bad).toEqual([]);
  });

  it("ulve, hjorte og danserne er i flok; bjørne, vildsvin, slanger og lys går alene", () => {
    for (const row of WILDLIFE_SPAWNS) {
      if (!row.territory) continue;
      const kind = row.members[0]!.kind;
      if (/wolf|deer|^stag/.test(kind)) expect(row.territory.together, row.id).toBe(true);
      if (/bear|wild_boar|tusker|viper|wisp/.test(kind)) expect(row.territory.together, row.id).toBeUndefined();
      if (/wisp/.test(kind)) expect(row.territory.restless, row.id).toBe(true);
    }
    const rings = WILDLIFE_SPAWNS.filter((r) => r.territory?.dance);
    expect(rings.length).toBeGreaterThanOrEqual(6);
    for (const r of rings) {
      expect(r.members).toEqual([{ kind: "ellepige", count: 7 }]);
      expect(r.when).toEqual({ time: "night" });
      expect(MONSTERS.ellepige!.traits?.dances).toBe(true);
    }
  });

  it("de fleste dyr har et revir, og der er dyr langs hele vejen gennem Dalen", () => {
    const animals = WILDLIFE_SPAWNS.reduce((n, r) => n + r.max!, 0);
    const roaming = WILDLIFE_SPAWNS.reduce((n, r) => n + (r.territory ? r.max! : 0), 0);
    expect(roaming).toBeGreaterThan(650);
    expect(roaming / animals).toBeGreaterThan(0.9);
  });

  it("niveauet stiger med afstanden fra Floddal", () => {
    const bad: string[] = [];
    for (const s of slots) {
      const d = Math.hypot(s.x - FLODDAL.x, s.z - FLODDAL.z);
      const [lo, hi] = d < 700 ? [2, 9] : d < 1950 ? [3, 11] : [6, 12];
      if (s.def.level < lo || s.def.level > hi) bad.push(`${at(s)} niveau ${s.def.level}, ${Math.round(d)} m`);
      // Tæt på byen er alt, der selv går til angreb, højst niveau 6; kun vinterens ulve er en undtagelse.
      if (d < 450 && s.def.aggroRadius > 0 && s.def.level > 6 && s.kind !== "winter_wolf" && s.def.faction !== "nisserne") bad.push(`${at(s)} for stærk ved byen`);
    }
    expect(bad).toEqual([]);
  });

  it("slangerne ligger ved vandet, og skovsøen har sine egne", () => {
    const snakes = slots.filter((s) => s.def.model?.startsWith("viper"));
    expect(snakes.length).toBeGreaterThan(30);
    expect(snakes.filter((s) => shoreDistance(s.x, s.z) > 24).map(at)).toEqual([]);
    expect(snakes.filter((s) => Math.hypot(s.x - VALLEY_LAKE.x, s.z - VALLEY_LAKE.z) < VALLEY_LAKE.r + 30).length).toBeGreaterThan(8);
  });

  it("natten og årstiderne bestemmer, hvem der er ude", () => {
    const all = SEASONS.map((s) => [s, active(s, false), active(s, true)] as const);
    for (const [season, day, night] of all) {
      for (const k of ["cold_wisp", "goblin", "farm_nisse", "forest_nisse"]) {
        expect(day.has(k), `${k} om dagen, ${season}`).toBe(false);
        expect(night.has(k), `${k} om natten, ${season}`).toBe(true);
      }
      for (const k of ["roe_deer", "grey_wolf", "wild_boar"]) expect(day.has(k) && night.has(k), `${k}, ${season}`).toBe(true);
      expect(day.has("viper"), `hugorm, ${season}`).toBe(season !== "vinter");
      expect(night.has("viper")).toBe(false);
      expect(day.has("brown_bear"), `bjørn, ${season}`).toBe(season !== "vinter");
      expect(day.has("winter_wolf"), `vinterulv, ${season}`).toBe(season === "vinter");
      expect(day.has("rut_stag"), `brunst, ${season}`).toBe(season === "efterår");
      expect(day.has("piglet"), `grisling, ${season}`).toBe(season === "forår" || season === "sommer");
    }
  });

  it("uden ur er alle ude, og en ugyldig tid fra databasen afvises", () => {
    expect(spawnActive({ time: "night", seasons: ["vinter"] }, null)).toBe(true);
    expect(sanitizeWhen({ time: "night", seasons: ["vinter", "vinter"] })).toEqual({ time: "night", seasons: ["vinter"] });
    expect(sanitizeWhen({ time: "dusk" })).toEqual({ time: "dusk" });
    for (const bad of [null, "nat", [], { time: "aften" }, { seasons: [] }, { seasons: ["jul"] }]) expect(sanitizeWhen(bad)).toBeNull();
  });

  it("alle har bytte, og alle på nær grislinge og høvdingen har en meget sjælden slægtning", () => {
    for (const k of kindsIn(WILDLIFE_SPAWNS)) {
      expect(LOOT_TABLES[k], k).toBeDefined();
      for (const e of LOOT_TABLES[k]!.entries) for (const id of e.items) expect(ITEMS[id], `${k}: ${id}`).toBeDefined();
      const m = MONSTERS[k]!;
      if (m.elite || k === "piglet") continue;
      const rare = MONSTERS[rareVariantOf(k)!]!;
      expect(rare?.rare && baseKind(rare.kind) === k, k).toBe(true);
      expect(rare.level, k).toBe(m.level + 1);
      expect(LOOT_TABLES[rare.kind]!.entries.some((e) => e.chance === 1), k).toBe(true);
    }
  });

  it("ulvene jager kun dyr, der findes, og hver ulveflok har bytte i nærheden", () => {
    for (const k of kindsIn(WILDLIFE_SPAWNS)) for (const prey of MONSTERS[k]!.traits?.hunts ?? []) expect(MONSTERS[prey], prey).toBeDefined();
    for (const id of ["midt", "nord", "soevejen"]) {
      const [wolves, prey] = ["ulve", "bytte"].map((n) => WILDLIFE_SPAWNS.find((r) => r.id === `valley_vild_${n}_${id}`)!);
      expect(Math.hypot(wolves!.x - prey!.x, wolves!.z - prey!.z), id).toBeLessThan(40);
    }
  });
});
