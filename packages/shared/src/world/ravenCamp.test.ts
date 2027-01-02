import { describe, expect, it } from "vitest";
import { createNavigation } from "./navgrid";
import { LUMBER_TRACKS, LUMBER_YARD, OLD_OAKS, RAVEN_LAMPS, RAVEN_PLACES, RAVEN_POST, SKOV_CAMP, SKOV_HOMESTONE, SKOV_SPAWN } from "./ravenCamp";
import { RAVEN_AREAS, ravenArea, ravenHeight, ravenRoad, ravenShore } from "./ravenwood";
import { ZONES } from "./zones";
import { RESPAWN_POINTS, respawnSpot } from "../respawn";

const zone = ZONES.ravenwood;
const nav = createNavigation(zone.layout(), zone);
const where = (p: { x: number; z: number }) => `${Math.round(p.x)},${Math.round(p.z)}`;

describe("Skovbrynets steder", () => {
  it("tingene står ikke oven i hinanden eller på vejen ind", () => {
    const rects = RAVEN_PLACES.flatMap(({ spots }) => spots).filter((s) => s.kind !== "laundry").map((s) => ({ name: `${s.kind} ${where(s)}`, x: s.x, z: s.z, hx: s.size[0] / 2, hz: s.size[2] / 2, c: Math.cos(s.rotY), s: Math.sin(s.rotY), fence: s.kind === "stockade" }));
    for (const l of RAVEN_LAMPS) rects.push({ name: `lygte ${where(l)}`, x: l.x, z: l.z, hx: 0.15, hz: 0.15, c: 1, s: 0, fence: false });
    type Rect = (typeof rects)[number];
    const apart = (p: Rect, q: Rect) =>
      [[p.c, -p.s], [p.s, p.c], [q.c, -q.s], [q.s, q.c]].some(([x, z]) => {
        const reach = (r: Rect) => r.hx * Math.abs(r.c * x! - r.s * z!) + r.hz * Math.abs(r.s * x! + r.c * z!);
        return Math.abs((p.x - q.x) * x! + (p.z - q.z) * z!) > reach(p) + reach(q) - 0.05;
      });
    const clash: string[] = [];
    rects.forEach((p, i) => rects.slice(i + 1).forEach((q) => (p.fence && q.fence) || apart(p, q) || clash.push(`${p.name} / ${q.name}`)));
    for (const r of rects) if (ravenRoad(r.x, r.z) < Math.min(r.hx, r.hz)) clash.push(`${r.name} på vejen`);
    expect(clash).toEqual([]);
  });

  it("de to pladser er næsten flade, og gærdet har kun lågen som vej ind", () => {
    for (const c of [SKOV_CAMP, LUMBER_YARD]) {
      const h: number[] = [];
      for (let dx = -26; dx <= 26; dx += 2) for (let dz = -26; dz <= 26; dz += 2) if (Math.hypot(dx, dz) <= 26) h.push(ravenHeight(c.x + dx, c.z + dz));
      expect(Math.max(...h) - Math.min(...h), where(c)).toBeLessThan(3);
    }
    let way = 0;
    for (let i = 0; i < 360; i++) {
      const a = (i / 180) * Math.PI;
      if (![29.4, 29.8, 30.2].some((r) => nav.isBlocked(SKOV_CAMP.x + Math.sin(a) * r, SKOV_CAMP.z + Math.cos(a) * r))) {
        way++;
        expect(Math.abs(i - 225), `hul i gærdet ved ${i}°`).toBeLessThan(12);
      }
    }
    expect(way).toBeGreaterThan(6);
  });

  it("man kan gå fra vejen til hjemstenen, og herfra til tømmerpladsen, egene, sporene og milepælen", () => {
    const road = { x: -1170, z: -215 };
    expect(nav.findPath(road, SKOV_SPAWN)).not.toBeNull();
    for (const p of [SKOV_SPAWN, ...LUMBER_TRACKS]) expect(nav.isBlocked(p.x, p.z), where(p)).toBe(false);
    for (const p of [...OLD_OAKS, RAVEN_POST, LUMBER_TRACKS[2]!]) {
      const near = Array.from({ length: 12 }, (_, i) => ({ x: p.x + Math.cos(i * 0.5236) * 4.5, z: p.z + Math.sin(i * 0.5236) * 4.5 }));
      expect(near.filter((q) => !nav.isBlocked(q.x, q.z)).length, where(p)).toBeGreaterThan(6);
      expect(ravenShore(p.x, p.z), where(p)).toBeGreaterThan(5);
      expect(ravenRoad(p.x, p.z), where(p)).toBeGreaterThan(0.5);
    }
    // Milepælen står ved vejen, hvor Skovbrynet hører op.
    expect(ravenRoad(RAVEN_POST.x, RAVEN_POST.z)).toBeLessThan(4);
    for (const p of [SKOV_CAMP, LUMBER_YARD, ...OLD_OAKS]) expect(ravenArea(p.x, p.z), where(p)).toBe(RAVEN_AREAS[0]);
  });

  it("hjemstenen virker i Ravneskoven", () => {
    const r = RESPAWN_POINTS.find((p) => p.id === "skovvagten")!;
    expect(r).toMatchObject({ zone: "ravenwood", ...SKOV_HOMESTONE });
    expect(Math.hypot(r.x - r.spot.x, r.z - r.spot.z)).toBeLessThan(8);
    expect(respawnSpot("skovvagten", "ravenwood")).toEqual(r.spot);
    for (let i = 0; i < 12; i++) expect(nav.isBlocked(r.spot.x + Math.cos(i) * 1.5, r.spot.z + Math.sin(i) * 1.5), String(i)).toBe(false);
  });
});
