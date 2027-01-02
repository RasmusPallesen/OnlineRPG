import { describe, expect, it } from "vitest";
import { ITEMS } from "../items/items";
import { NPC_LOOKS } from "../npc/floddalNpcs";
import { NPCS } from "../npc/npcs";
import { TRADE_CAMP_NPCS } from "../npc/tradeCampNpcs";
import { RESPAWN_POINTS, nearestHomestone, respawnSpot } from "../respawn";
import { MONSTERS } from "../combat/monsters";
import { THINGS } from "./floddal";
import { createNavigation } from "./navgrid";
import { monsterSpawnPoints } from "./spawns";
import { CAMP_LAMPS, CAMP_PLACED, CAMP_THINGS, CAMP_TREES, TRADE_CAMP, TRADE_CAMP_ENTRANCE, TRADE_CAMP_PATH, campPoint, tradeCampDistance } from "./tradeCamp";
import { FLODDAL_SPAWN, VALLEY_ROADS, VALLEY_TILE, northEast, roadDistance, shoreDistance, valleyHeight, valleyTile } from "./valley";
import { ZONES } from "./zones";

const valley = ZONES.valley;
const nav = createNavigation(valley.layout(), valley);

describe("Karavanepladsen", () => {
  it("ligger ved vejen et godt stykke mod nordøst fra Floddal, på næsten fladt og tørt land", () => {
    const road = VALLEY_ROADS.find((r) => r.id === "flodvejen")!.points;
    const nearest = (p: { x: number; z: number }) => road.reduce((best, [x, z], i) => (Math.hypot(x - p.x, z - p.z) < Math.hypot(road[best]![0] - p.x, road[best]![1] - p.z) ? i : best), 0);
    let along = 0;
    for (let i = nearest(FLODDAL_SPAWN) + 1; i <= nearest(TRADE_CAMP_ENTRANCE); i++) along += Math.hypot(road[i]![0] - road[i - 1]![0], road[i]![1] - road[i - 1]![1]);
    expect(along).toBeGreaterThan(1800);
    expect(along).toBeLessThan(3000);
    expect(northEast(TRADE_CAMP.x, TRADE_CAMP.z)).toBeGreaterThan(northEast(FLODDAL_SPAWN.x, FLODDAL_SPAWN.z) + 1000);
    const heights: number[] = [];
    for (let a = -26; a <= 26; a += 2) for (let b = -26; b <= 26; b += 2) {
      const p = campPoint(a, b);
      if (Math.hypot(a, b) <= 26) heights.push(valleyHeight(p.x, p.z));
      expect(shoreDistance(p.x, p.z)).toBeGreaterThan(15);
    }
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(2);
    // Stien når helt ud til flodvejen.
    expect(Math.min(...road.map(([x, z]) => Math.hypot(x - TRADE_CAMP_PATH[0]![0], z - TRADE_CAMP_PATH[0]![1])))).toBeLessThan(6);
  });

  it("tingene står ikke oven i hinanden eller på stien, og skoven holder sig væk", () => {
    const size = (kind: string) => ({ ...THINGS, ...CAMP_THINGS })[kind as keyof typeof THINGS];
    const rects = CAMP_PLACED.filter(([kind]) => kind !== "pavilion").map(([kind, a, b, [fa, fb]]) => {
      const l = Math.hypot(fa, fb);
      return { name: `${kind} ${a},${b}`, a, b, ha: size(kind)[0] / 2, hb: size(kind)[2] / 2, c: fb / l, s: -fa / l };
    });
    for (const [a, b] of CAMP_LAMPS) rects.push({ name: `lygte ${a},${b}`, a, b, ha: 0.1, hb: 0.1, c: 1, s: 0 });
    for (const [sp, a, b] of CAMP_TREES) rects.push({ name: sp, a, b, ha: 0.6, hb: 0.6, c: 1, s: 0 });
    type Rect = (typeof rects)[number];
    const apart = (p: Rect, q: Rect) =>
      [[p.c, p.s], [-p.s, p.c], [q.c, q.s], [-q.s, q.c]].some(([x, y]) => {
        const reach = (r: Rect) => r.ha * Math.abs(r.c * x! + r.s * y!) + r.hb * Math.abs(-r.s * x! + r.c * y!);
        return Math.abs((p.a - q.a) * x! + (p.b - q.b) * y!) > reach(p) + reach(q) - 0.05;
      });
    const clash: string[] = [];
    rects.forEach((p, i) => rects.slice(i + 1).forEach((q) => apart(p, q) || clash.push(`${p.name} / ${q.name}`)));
    expect(clash).toEqual([]);
    for (const r of rects) if (r.name !== "campfire 0,0" && r.b < -9) expect(Math.abs(r.a), r.name).toBeGreaterThan(2);
    const [tx, tz] = [Math.floor(TRADE_CAMP.x / VALLEY_TILE), Math.floor(TRADE_CAMP.z / VALLEY_TILE)];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of valleyTile(tx + i, tz + j)) expect(tradeCampDistance(p.x, p.z)).toBeGreaterThan(30);
  });

  it("de handlende står frit, kan nås fra vejen og sælger rigtige varer", () => {
    for (const n of TRADE_CAMP_NPCS) {
      expect(NPCS[n.id], n.id).toBeDefined();
      expect(NPC_LOOKS[n.id], n.id).toBeDefined();
      expect(nav.isBlocked(n.x, n.z), n.id).toBe(false);
      expect(nav.findPath(TRADE_CAMP_ENTRANCE, n), n.id).not.toBeNull();
      for (const id of [...(n.shop ?? []), ...Object.values(n.equipment)]) expect(ITEMS[id!]?.level, `${n.id}: ${id}`).toBeLessThanOrEqual(8);
    }
    expect(TRADE_CAMP_NPCS.filter((n) => n.shop).length).toBeGreaterThanOrEqual(4);
  }, 60_000);
});

describe("hjemstenene", () => {
  it("der er en i Floddal, en på Karavanepladsen og en hos Skovvagten, og man genopstår frit og trygt ved dem", () => {
    expect(RESPAWN_POINTS.map((r) => r.id)).toEqual(["floddal", "karavanepladsen", "skovvagten"]);
    for (const r of RESPAWN_POINTS.filter((p) => p.zone === "valley")) {
      expect(roadDistance(r.x, r.z), r.id).toBeGreaterThan(0);
      for (let i = 0; i < 12; i++)
        for (const k of [0, 0.5, 1]) {
          const p = { x: r.spot.x + Math.cos(i) * r.spot.radius * k, z: r.spot.z + Math.sin(i) * r.spot.radius * k };
          expect(nav.isBlocked(p.x, p.z), `${r.id} ${i}`).toBe(false);
        }
      expect(nav.findPath(r.spot, { x: r.x + (r.spot.x - r.x) * 0.4, z: r.z + (r.spot.z - r.z) * 0.4 }), r.id).not.toBeNull();
      expect(nearestHomestone({ x: r.x + 2, z: r.z }, "valley")?.id).toBe(r.id);
      for (const p of monsterSpawnPoints(valley.camps)) expect(Math.hypot(p.x - r.spot.x, p.z - r.spot.z)).toBeGreaterThan(MONSTERS[p.kind]!.aggroRadius + 10);
    }
    expect(nearestHomestone(RESPAWN_POINTS[0]!, "start")).toBeNull();
  });

  it("valget gælder kun i stenens egen zone", () => {
    expect(respawnSpot("karavanepladsen", "valley")).toEqual(RESPAWN_POINTS[1]!.spot);
    expect(respawnSpot("karavanepladsen", "crypt")).toBeNull();
    expect(respawnSpot(null, "valley")).toBeNull();
    expect(respawnSpot("findes_ikke", "valley")).toBeNull();
  });
});
