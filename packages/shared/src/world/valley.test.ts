import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHARACTER, CharacterBody, EMPTY_INPUT, SIM_DT, type MoveInput } from "../movement/character";
import { ZonePhysics, loadRapier } from "../movement/physics";
import { DEFAULT_GATES, gateZone } from "../progression";
import { NavGrid, NavTiles } from "./navgrid";
import {
  FLODDAL,
  FLODDAL_BRIDGE,
  LAKE_JETTY,
  VALLEY_LAKE,
  VALLEY_ROADS,
  VALLEY_SIZE,
  VALLEY_TILE,
  WATERMILL,
  lakeDistance,
  roadDistance,
  shoreDistance,
  valleyForest,
  valleyHeight,
  valleyRapids,
  valleyTile,
  valleyWater,
  valleyWaters,
} from "./valley";
import { ZONES } from "./zones";

const valley = ZONES.valley;
const layout = valley.layout();
const nav = new NavTiles(layout, valley);
const gate = (id: string) => DEFAULT_GATES.find((g) => g.id === id)!;

describe("dalen", () => {
  it("er 5 x 5 km, og en port fører hver vej til Lindevang", () => {
    expect(VALLEY_SIZE).toBeGreaterThanOrEqual(5000);
    const start = new NavGrid(ZONES.start.layout(), ZONES.start);
    const pass = gate("valley_pass");
    const exit = gate("valley_exit");
    expect([gateZone(pass), pass.toZone, gateZone(exit), exit.toZone]).toEqual(["start", "valley", "valley", "start"]);
    expect(start.isBlocked(pass.x, pass.z)).toBe(false);
    expect(start.isBlocked(exit.toX, exit.toZ)).toBe(false);
    expect(start.findPath({ x: 0, z: 0 }, { x: pass.x, z: pass.z })).not.toBeNull();
    expect(nav.isBlocked(exit.x, exit.z)).toBe(false);
    expect(nav.isBlocked(pass.toX, pass.toZ)).toBe(false);
  });

  it("floden er mellem 5 og 20 m bred og løber altid nedad mod vest", () => {
    const { river } = valleyWaters();
    let last = Infinity;
    const widths: number[] = [];
    for (let x = -2300; x <= 2300; x += 20) {
      const hit = river.near(x, river.centerAt(x), 30)!;
      expect(hit.level).toBeLessThanOrEqual(last + 1e-6);
      last = hit.level;
      widths.push(hit.half * 2);
    }
    expect(Math.max(...widths)).toBeLessThanOrEqual(20);
    expect(Math.min(...widths)).toBeGreaterThan(5);
    expect(Math.max(...widths) - Math.min(...widths)).toBeGreaterThan(6);
  });

  it("skovsøen i syd er dyb, og nordøst ligger højt over dalen", () => {
    expect(VALLEY_LAKE.z).toBeLessThan(-1000);
    expect(valleyWater(VALLEY_LAKE.x, VALLEY_LAKE.z)! - valleyHeight(VALLEY_LAKE.x, VALLEY_LAKE.z)).toBeGreaterThan(10);
    expect(valleyHeight(-1900, 1900)).toBeGreaterThan(valleyHeight(FLODDAL.x, FLODDAL.z) + 200);
  });

  it("man kan gå ad alle veje: intet stykke er for stejlt", () => {
    for (const road of VALLEY_ROADS) {
      let steep = 0;
      let count = 0;
      for (let i = 1; i < road.points.length; i++) {
        const [ax, az] = road.points[i - 1]!;
        const [bx, bz] = road.points[i]!;
        const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 24));
        for (let k = 0; k < n; k++) {
          const x = ax + ((bx - ax) * k) / n;
          const z = az + ((bz - az) * k) / n;
          const slope = Math.hypot(valleyHeight(x + 1, z) - valleyHeight(x - 1, z), valleyHeight(x, z + 1) - valleyHeight(x, z - 1)) / 2;
          count++;
          if (slope > 0.8) steep++;
        }
      }
      expect(steep, `${road.id}: ${steep} af ${count}`).toBe(0);
    }
  });

  it("skoven skifter mellem tæt skov, let skov og åbent land, og alle fem træer findes", () => {
    let dense = 0;
    let open = 0;
    let all = 0;
    for (let x = -1900; x <= 1900; x += 95)
      for (let z = -1900; z <= 1500; z += 95) {
        const f = valleyForest(x, z);
        all++;
        if (f > 0.6) dense++;
        if (f < 0.15) open++;
      }
    expect(dense / all).toBeGreaterThan(0.2);
    expect(open / all).toBeGreaterThan(0.2);
    const seen: Record<string, number> = {};
    for (let tx = -30; tx < 30; tx += 3)
      for (let tz = -30; tz < 30; tz += 3)
        for (const p of valleyTile(tx, tz)) {
          if (p.kind !== "tree") continue;
          seen[p.species!] = (seen[p.species!] ?? 0) + 1;
          expect(valleyWater(p.x, p.z)).toBeNull();
          expect(roadDistance(p.x, p.z)).toBeGreaterThan(0);
          if (p.species === "willow") expect(Math.min(shoreDistance(p.x, p.z), lakeDistance(p.x, p.z))).toBeLessThan(40);
        }
    expect(seen.oak! + seen.beech!).toBeGreaterThan((seen.spruce! + seen.pine!) * 4);
    for (const s of ["willow", "spruce", "pine"]) expect(seen[s], s).toBeGreaterThan(0);
    expect(valleyTile(3, 5)).toEqual(valleyTile(3, 5));
  });

  it("Floddal har kirke, smedje, guild house, vandmølle og 5 til 8 huse, og man kan gå rundt i byen", () => {
    const models = layout.flatMap((p) => (p.kind === "village" ? [p.model] : []));
    for (const m of ["church", "blacksmith", "guildhall", "watermill"]) expect(models).toContain(m);
    const homes = models.filter((m) => m.startsWith("home_")).length;
    expect(homes).toBeGreaterThanOrEqual(5);
    expect(homes).toBeLessThanOrEqual(8);
    const near = (p: { x: number; z: number }) => Math.hypot(p.x - FLODDAL.x, p.z - FLODDAL.z) < 110;
    const town = new NavGrid(layout.filter(near), valley, { x: FLODDAL.x, z: FLODDAL.z, size: 200 });
    // Møllen står ved floden, og hver bygning kan nås fra torvet.
    expect(shoreDistance(WATERMILL.x, WATERMILL.z)).toBeLessThan(15);
    for (const p of layout) {
      if (p.kind !== "village" || !/church|blacksmith|guildhall|watermill|home_/.test(p.model)) continue;
      const reach = [5, 7, 9, 11].some((r) => {
        const door = { x: p.x + Math.sin(p.rotY) * r, z: p.z + Math.cos(p.rotY) * r };
        return !town.isBlocked(door.x, door.z) && town.findPath(valley.spawn, door) !== null;
      });
      expect(reach, p.model).toBe(true);
    }
  });
});

describe("dalens kollision", () => {
  let physics: ZonePhysics;
  beforeAll(async () => {
    physics = new ZonePhysics(await loadRapier(), valley);
  });
  afterAll(() => physics.dispose());
  const run = (body: CharacterBody, input: Partial<MoveInput>, seconds: number) => {
    const full = { ...EMPTY_INPUT, ...input };
    for (let t = 0; t < seconds; t += SIM_DT) body.step(full);
  };

  it("man falder ikke gennem jorden, når man løber fra felt til felt", () => {
    const body = new CharacterBody(physics, 2212, -85);
    run(body, {}, 0.5);
    for (let i = 0; i < 30; i++) {
      run(body, { forward: 1, yaw: -Math.PI / 2 }, 1);
      expect(Math.abs(body.state.y - valleyHeight(body.state.x, body.state.z))).toBeLessThan(1.5);
    }
    expect(2212 - body.state.x).toBeGreaterThan(VALLEY_TILE);
    body.dispose();
  });

  it("man svømmer i den dybe sø, langsommere end på land, og kommer op igen", () => {
    const level = valleyWater(VALLEY_LAKE.x, VALLEY_LAKE.z)!;
    const body = new CharacterBody(physics, VALLEY_LAKE.x, VALLEY_LAKE.z);
    run(body, {}, 9);
    expect(level - body.state.y).toBeCloseTo(CHARACTER.swimDepth, 1);
    expect(body.state.grounded).toBe(true);
    const x = body.state.x;
    run(body, { forward: 1, yaw: Math.PI / 2 }, 2);
    expect(body.state.x - x).toBeGreaterThan(3);
    expect(body.state.x - x).toBeLessThan(8);
    run(body, { forward: 1, yaw: Math.PI / 2 }, 60);
    expect(valleyWater(body.state.x, body.state.z)).toBeNull();
    body.dispose();
  });

  it("serveren og klienten regner ens i vandet, også når de har bygget forskellige felter", async () => {
    const other = new ZonePhysics(await loadRapier(), valley);
    const { x, z } = VALLEY_LAKE;
    const server = new CharacterBody(physics, x, z);
    run(server, { forward: 1, yaw: 1 }, 3);
    const client = new CharacterBody(other, 0, 0);
    client.applyState(server.state);
    run(server, { forward: 1, yaw: 1 }, 2);
    run(client, { forward: 1, yaw: 1 }, 2);
    for (const k of ["x", "y", "z"] as const) expect(client.state[k]).toBeCloseTo(server.state[k], 5);
    server.dispose();
    client.dispose();
    other.dispose();
  });

  it("broen og bådebroen bærer", () => {
    for (const b of [FLODDAL_BRIDGE, LAKE_JETTY]) {
      const hit = physics.castRayStatic({ x: b.x, y: 400, z: b.z }, { x: 0, y: -1, z: 0 }, 400);
      expect(400 - hit!).toBeGreaterThan(valleyWater(b.x, b.z)!);
    }
  });
});

describe("flodens fald", () => {
  it("falder i trin i klipperne og er rolig i engene, og kampestenene ligger i fossen", () => {
    const { river } = valleyWaters();
    const drops: number[] = [];
    for (let u = -1500; u < -1300; u += 4) drops.push(river.levelAt(u) - river.levelAt(u + 4));
    const flat = drops.filter((d) => d < 0.35).length / drops.length;
    expect(flat).toBeGreaterThan(0.3);
    expect(Math.max(...drops)).toBeGreaterThan(1.5);
    expect(valleyRapids(river.point(-1450).x, river.point(-1450).z)).toBeGreaterThan(0.5);
    expect(valleyRapids(FLODDAL_BRIDGE.x, FLODDAL_BRIDGE.z)).toBeLessThan(0.05);
    const near = (u: number) => {
      const p = river.point(u);
      return valleyTile(Math.floor(p.x / VALLEY_TILE), Math.floor(p.z / VALLEY_TILE)).filter((r) => r.kind === "rock" && shoreDistance(r.x, r.z) < 0).length;
    };
    expect(near(-1490) + near(-1430) + near(-1370)).toBeGreaterThan(near(430) + near(490) + near(550));
  });
});

it("bækken løber ud i floden i samme højde", () => {
  const { river, brook } = valleyWaters();
  const end = brook.point(brook.to - 8);
  expect(brook.levelAt(brook.to - 8)).toBeCloseTo(river.near(end.x, end.z, 30)!.level, 1);
});
