import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CharacterBody, EMPTY_INPUT, SIM_DT } from "../movement/character";
import { ZonePhysics, loadRapier } from "../movement/physics";
import { DEFAULT_GATES, gateZone } from "../progression";
import { trunkRadius } from "./layout";
import { NavTiles } from "./navgrid";
import { BROOK_BRIDGE, RAVEN_AREAS, RAVEN_BRIDGE, RAVEN_CASTLE, RAVEN_POOLS, RAVEN_ROADS, RAVEN_SITES, RAVEN_SIZE, RAVEN_TILE, castlePoint, coastDistance, ravenArea, ravenForest, ravenHeight, ravenLane, ravenRoad, ravenRoadMarks, ravenTile, ravenWater, ravenWaters } from "./ravenwood";
import { ZONES } from "./zones";

const zone = ZONES.ravenwood;
const layout = zone.layout();
const nav = new NavTiles(layout, zone);
const main = RAVEN_ROADS[0]!.points;
const gate = (id: string) => DEFAULT_GATES.find((g) => g.id === id)!;
/** Er stedet på en af broerne? */
const onBridge = (x: number, z: number) => [RAVEN_BRIDGE, BROOK_BRIDGE].some((b) => Math.hypot(x - b.x, z - b.z) < b.length / 2 + 2);

describe("Ravneskoven", () => {
  it("er 3 x 3 km, og portene fører til og fra Dalen", () => {
    expect(RAVEN_SIZE).toBe(3072);
    const [into, out] = [gate("ravenwood_entrance"), gate("ravenwood_exit")];
    expect([gateZone(into), into.toZone, gateZone(out), out.toZone]).toEqual(["valley", "ravenwood", "ravenwood", "valley"]);
    expect(into.requires).toEqual([{ type: "level", level: 12 }]);
    for (const p of [{ x: into.toX, z: into.toZ }, out, zone.spawn]) expect(nav.isBlocked(p.x, p.z)).toBe(false);
    const valley = new NavTiles(ZONES.valley.layout(), ZONES.valley);
    for (const p of [into, { x: out.toX, z: out.toZ }]) expect(valley.isBlocked(p.x, p.z)).toBe(false);
  });

  it("vejen stiger ca. 350 m fra porten til slottet og er aldrig for stejl", () => {
    expect(main.at(-1)![2] - main[0]![2]).toBeGreaterThan(340);
    for (const { id, points } of RAVEN_ROADS)
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1]!, points[i]!];
        expect(Math.abs(b[2] - a[2]) / Math.hypot(b[0] - a[0], b[1] - a[1]), `${id} ${b}`).toBeLessThan(0.17);
        if (!onBridge(b[0], b[1])) expect(Math.abs(ravenHeight(b[0], b[1]) - b[2]), `${id} ${b}`).toBeLessThan(0.6);
      }
  });

  it("man går gennem alle syv områder i rækkefølge", () => {
    for (const a of RAVEN_AREAS) expect(ravenArea(a.x, a.z).id).toBe(a.id);
    const seen = [...new Set(main.map(([x, z]) => ravenArea(x, z).id))];
    expect(seen.filter((id) => id !== "sortemosen")).toEqual(["skovbrynet", "den_tavse_skov", "den_navnloese_by", "ravnebakken", "granlien", "kanten"]);
  });

  it("vandet løber nedad, og broerne ligger over det", () => {
    const { river, brook } = ravenWaters();
    for (const s of [river, brook]) for (let u = s.from + 4; u <= s.to; u += 4) expect(s.levelAt(u)).toBeLessThanOrEqual(s.levelAt(u - 4) + 0.05);
    expect(river.levelAt(river.to)).toBeCloseTo(0, 1);
    expect(RAVEN_BRIDGE.y - ravenWater(RAVEN_BRIDGE.x, RAVEN_BRIDGE.z)!).toBeGreaterThan(18);
    expect(BROOK_BRIDGE.y - ravenWater(BROOK_BRIDGE.x, BROOK_BRIDGE.z)!).toBeGreaterThan(1);
    for (const p of RAVEN_POOLS) expect(ravenWater(p.x, p.z)! - ravenHeight(p.x, p.z)).toBeGreaterThan(1.5);
    expect(ravenWater(1500, -600)).toBe(0);
  });

  it("slottet står højt over åen og havet på jævn grund", () => {
    for (const [dx, dz] of [[-40, -28], [40, -28], [-40, 28], [40, 28], [0, 36]] as const) {
      const p = castlePoint(dx, dz);
      expect(Math.abs(ravenHeight(p.x, p.z) - RAVEN_CASTLE.y)).toBeLessThan(1);
    }
    expect(RAVEN_CASTLE.y - ravenWaters().river.levelAt(RAVEN_CASTLE.x)).toBeGreaterThan(150);
    // Fronten vender mod enden af vejen.
    const end = main.at(-1)!;
    const front = castlePoint(0, RAVEN_CASTLE.wall.hz);
    expect(Math.hypot(end[0] - front.x, end[1] - front.z)).toBeLessThan(50);
  });

  it("skoven er ens hver gang, fri af veje og vand, og hvert område har sine træer", () => {
    const count: Record<string, Record<string, number>> = {};
    for (let tx = -22; tx < 22; tx += 2)
      for (let tz = -22; tz < 22; tz += 2)
        for (const p of ravenTile(tx, tz)) {
          if (p.kind !== "tree") continue;
          expect(ravenWater(p.x, p.z)).toBeNull();
          expect(ravenRoad(p.x, p.z) - trunkRadius(p)).toBeGreaterThan(0.3);
          const own = (count[ravenArea(p.x, p.z).id] ??= {});
          own[p.species!] = (own[p.species!] ?? 0) + 1;
        }
    const most = (id: string) => Object.entries(count[id]!).sort((a, b) => b[1] - a[1])[0]![0];
    expect([most("skovbrynet"), most("den_tavse_skov"), most("sortemosen"), most("ravnebakken"), most("granlien")]).toEqual(["beech", "oak", "snag", "snag", "spruce"]);
    expect(ravenTile(3, -5)).toEqual(ravenTile(3, -5));
    for (const s of Object.values(RAVEN_SITES)) expect(ravenForest(s.x, s.z)).toBeLessThan(0.05);
    expect(coastDistance(-1000, 0)).toBeGreaterThan(1000);
  });
});

describe("Ravneskovens kollision", () => {
  let physics: ZonePhysics;
  beforeAll(async () => {
    physics = new ZonePhysics(await loadRapier(), zone);
  });
  afterAll(() => physics.dispose());

  it("man kan løbe ad alle vejene, også hen over broerne", () => {
    for (const { id, points } of RAVEN_ROADS) {
      const body = new CharacterBody(physics, points[0]![0], points[0]![1]);
      let t = 0;
      for (const [x, z, y] of points.slice(1)) {
        const until = t + 12;
        while (Math.hypot(body.state.x - x, body.state.z - z) > 1.6) {
          body.step({ ...EMPTY_INPUT, forward: 1, yaw: Math.atan2(x - body.state.x, z - body.state.z) });
          t += SIM_DT;
          expect(t, `${id}: sidder fast på vej mod ${x.toFixed()},${z.toFixed()}, står i ${body.state.x.toFixed()},${body.state.z.toFixed()}`).toBeLessThan(until);
        }
        expect(Math.abs(body.state.y - y), `${id} ${x.toFixed()},${z.toFixed()}`).toBeLessThan(1.6);
      }
      body.dispose();
    }
  }, 120_000);

  it("felterne dækker hele zonen", () => {
    expect(RAVEN_SIZE % RAVEN_TILE).toBe(0);
  });

  it("har en strand uden trin, også hvor bækken og åen løber ud", () => {
    let worst = 0;
    for (let z = -1500; z < 1500; z += 3) {
      let [lo, hi] = [-1500, 2400];
      for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) / 2;
        if (coastDistance(mid, z) > 0) lo = mid;
        else hi = mid;
      }
      // Fra vandkanten og 30 m ud må havbunden ikke springe.
      for (let s = 0; s < 30; s += 1) worst = Math.max(worst, Math.abs(ravenHeight(lo + s, z) - ravenHeight(lo + s + 1, z)));
    }
    expect(worst).toBeLessThan(0.45);
  });

  it("sætter milesten og skilte ved siden af Skovvejen, aldrig på en vej", () => {
    const marks = ravenRoadMarks();
    expect(marks.filter((m) => m.kind === "signpost")).toHaveLength(RAVEN_ROADS.length - 1);
    expect(marks.filter((m) => m.kind === "milestone").length).toBeGreaterThan(8);
    for (const m of marks) {
      expect(ravenRoad(m.x, m.z)).toBeGreaterThan(0.4);
      expect(ravenLane(m.x, m.z).edge).toBeLessThan(8);
    }
  });

  it("ved, hvilken side af midten man er på", () => {
    const { points } = RAVEN_ROADS[0]!;
    const [a, b] = [points[40]!, points[41]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [nx, nz] = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    const at = (k: number) => ravenLane((a[0] + b[0]) / 2 + nx * k, (a[1] + b[1]) / 2 + nz * k).side;
    expect(at(1)).toBeCloseTo(1, 1);
    expect(at(-1)).toBeCloseTo(-1, 1);
  });
});
