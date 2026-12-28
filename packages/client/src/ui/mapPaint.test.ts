import { describe, expect, it } from "vitest";
import { CASTLE_FLOORS, FROST_LAKES, VALLEY_LAKE, VALLEY_ROADS, ZONES, ZONE_IDS, valleyWaters, type CastleFloorId } from "@onlinerpg/shared";
import { groundColor, hillShade, insideMask, propShape } from "./mapPaint";

const none = () => 100;

describe("minimappets farver", () => {
  it("kan males i alle zoner", () => {
    for (const id of ZONE_IDS) {
      const zone = ZONES[id];
      const color = groundColor(zone, zone.layout(), none);
      for (let i = -4; i <= 4; i++) {
        const p = (i / 4.1) * (zone.size / 2);
        for (const c of color(p, -p, zone.height(p, -p), 0.2, 1)) expect(Number.isFinite(c)).toBe(true);
      }
    }
  });

  it.each(["castle_ground", "castle_dungeon"] as const)("%s: alle rum er inde, og alt udenfor er mørkt", (id) => {
    const zone = ZONES[id];
    const inside = insideMask(zone.size, zone.layout());
    const floor = CASTLE_FLOORS[id.replace("castle_", "") as CastleFloorId];
    for (const r of floor.rooms) expect(inside((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2), r.id).toBe(true);
    expect(inside(zone.size / 2 - 1, zone.size / 2 - 1)).toBe(false);
  });

  it("krypten: startpladsen og lejrene er inde, hjørnerne er ikke", () => {
    const zone = ZONES.crypt;
    const inside = insideMask(zone.size, zone.layout());
    expect(inside(zone.spawn.x, zone.spawn.z)).toBe(true);
    for (const c of zone.camps) expect(inside(c.x, c.z), c.id).toBe(true);
    expect(inside(-zone.size / 2 + 1, zone.size / 2 - 1)).toBe(false);
  });

  it("dalen: flod, sø og veje kan ses, også når hele dalen er på kortet", () => {
    const zone = ZONES.valley;
    const color = groundColor(zone, [], none);
    const water = color(VALLEY_LAKE.x, VALLEY_LAKE.z, 0, 0, 1);
    const river = valleyWaters().river.point(300);
    const [rx, rz] = VALLEY_ROADS[0]!.points[40]!;
    for (const texel of [0.25, 1, 16]) {
      expect(color(river.x, river.z, 0, 0, texel)).toEqual(water);
      expect(color(rx, rz, 0, 0, texel)).not.toEqual(water);
    }
    // En pixel på 16 m rammer sjældent midten af en vej på 3 m; den skal vises alligevel.
    expect(color(rx + 5, rz, 0, 0, 16)).toEqual(color(rx, rz, 0, 0, 16));
  });

  it("frostplateauet viser isen", () => {
    const color = groundColor(ZONES.frost, [], none);
    const ice = FROST_LAKES.map((l) => color(l.x, l.z, 0, 0, 1));
    expect(new Set(ice.map(String)).size).toBe(1);
  });

  it("lægger lys på bakker, der vender mod nordvest", () => {
    expect(hillShade(0, 0)).toBe(1);
    expect(hillShade(-0.3, -0.3)).toBeGreaterThan(1);
    expect(hillShade(0.3, 0.3)).toBeLessThan(1);
  });

  it("tegner mure og huse, men ikke loft og overliggere", () => {
    const dungeon = ZONES.castle_dungeon;
    for (const p of dungeon.layout()) if (p.kind === "block" && (p.part === "ceiling" || p.part === "lintel")) expect(propShape(p, dungeon)).toBeNull();
    const houses = ZONES.valley.layout().map((p) => propShape(p, ZONES.valley)).filter((s) => s?.kind === "box" && s.outline);
    expect(houses.length).toBeGreaterThanOrEqual(12);
  });
});
