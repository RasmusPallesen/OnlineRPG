import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHARACTER, CharacterBody, EMPTY_INPUT, SIM_DT, type MoveInput } from "../movement/character";
import { ZonePhysics, loadRapier } from "../movement/physics";
import { DEFAULT_GATES, gateZone } from "../progression";
import { trunkRadius } from "./layout";
import { NavGrid, NavTiles } from "./navgrid";
import {
  FLODDAL,
  buildingPlace,
  fencePieces,
  fieldAt,
  toTown,
  townPoint,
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
  valleyForestAge,
  valleyHeight,
  valleyRapids,
  valleyTile,
  valleyWater,
  valleyWaters,
} from "./valley";
import * as FloddalPlan from "./floddal";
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
  }, 60_000);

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

  it("træernes størrelse varierer, og der er områder med gammel skov", () => {
    const scales: number[] = [];
    let [grove, groveOld, other, otherOld] = [0, 0, 0, 0];
    for (let tx = -30; tx < 30; tx += 2)
      for (let tz = -30; tz < 30; tz += 2)
        for (const p of valleyTile(tx, tz)) {
          if (p.kind !== "tree") continue;
          if (p.old) {
            expect(trunkRadius(p)).toBeGreaterThan(0.6);
            expect(roadDistance(p.x, p.z)).toBeGreaterThan(4);
          } else scales.push(p.scale);
          if (valleyForestAge(p.x, p.z) > 0.8) (grove++, (groveOld += p.old ? 1 : 0));
          else if (valleyForestAge(p.x, p.z) === 0) (other++, (otherOld += p.old ? 1 : 0));
        }
    scales.sort((a, b) => a - b);
    expect(scales[Math.floor(scales.length * 0.95)]! / scales[Math.floor(scales.length * 0.05)]!).toBeGreaterThan(2);
    expect(grove / (grove + other)).toBeGreaterThan(0.08);
    expect(groveOld / grove).toBeGreaterThan(0.12);
    expect(otherOld / other).toBeGreaterThan(0.003);
    expect(otherOld / other).toBeLessThan(0.03);
  });

  const { BUILDINGS, BARNS, FIELDS, LAMPS, PLACED, STREETS, THINGS, TREES, buildingBoxes, doorX, fieldEdge } = FloddalPlan;

  it("Floddal har ca. 30 bygninger, og døren i hver af dem kan nås fra torvet", () => {
    expect(BUILDINGS.length).toBeGreaterThanOrEqual(28);
    expect(BUILDINGS.length).toBeLessThanOrEqual(33);
    expect(new Set(BUILDINGS.map((b) => b.id)).size).toBe(BUILDINGS.length);
    for (const kind of ["church", "smithy", "guildhall", "mill", "inn", "bakery", "market", "gate"]) expect(BUILDINGS.some((b) => b.kind === kind), kind).toBe(true);
    const near = (p: { x: number; z: number }) => Math.hypot(p.x - FLODDAL.x, p.z - FLODDAL.z) < 125;
    const town = new NavGrid(layout.filter(near), valley, { x: FLODDAL.x, z: FLODDAL.z, size: 230 });
    expect(shoreDistance(WATERMILL.x, WATERMILL.z)).toBeLessThan(15);
    for (const b of BUILDINGS) {
      const at = buildingPlace(b);
      const out = b.kind === "church" ? 15.5 : b.d / 2 + (b.porch ?? 0) + 1.2;
      const [c, k, x] = [Math.cos(at.rotY), Math.sin(at.rotY), doorX(b)];
      const door = { x: at.x + k * out + c * x, z: at.z + c * out - k * x };
      expect(town.isBlocked(door.x, door.z), `døren: ${b.id}`).toBe(false);
      expect(town.findPath(valley.spawn, door), b.id).not.toBeNull();
    }
    // Gaderne er frie, og der er plads under byporten.
    for (const s of STREETS)
      for (let i = 1; i < s.points.length; i++)
        for (let k = 0; k <= 20; k++) {
          const a = s.points[i - 1]![0] + ((s.points[i]![0] - s.points[i - 1]![0]) * k) / 20;
          const b = s.points[i - 1]![1] + ((s.points[i]![1] - s.points[i - 1]![1]) * k) / 20;
          const p = townPoint(a, b);
          if (Math.hypot(a, b) > 4 && Math.hypot(a, b) < 105) expect(town.isBlocked(p.x, p.z), `${s.id} ${a.toFixed()},${b.toFixed()}`).toBe(false);
        }
  }, 60_000);

  it("husene, tingene og træerne står ikke oven i hinanden eller på gaderne", () => {
    type Rect = { name: string; a: number; b: number; ha: number; hb: number; c: number; s: number };
    const rects: Rect[] = [];
    const add = (name: string, a: number, b: number, turn: number, sx: number, sz: number) => rects.push({ name, a, b, ha: sx / 2, hb: sz / 2, c: Math.cos(turn), s: Math.sin(turn) });
    for (const b of [...BUILDINGS, ...BARNS]) {
      const [fa, fb] = b.face;
      buildingBoxes(b).forEach((q, i) => {
        if (q.y > 0) return;
        add(`${b.id}#${i}`, b.a - fb * q.x + fa * q.z, b.b + fa * q.x + fb * q.z, Math.atan2(fa, fb), q.sx, q.sz);
      });
    }
    // Under tag må der gerne stå noget; de andre ting skal have deres egen plads.
    for (const [kind, a, b, turn] of PLACED) add(`${kind} ${a},${b}`, a, b, -turn, THINGS[kind][0], THINGS[kind][2]);
    for (const [sp, a, b] of TREES) add(sp, a, b, 0, 1, 1);
    for (const [a, b] of LAMPS) add("lygte", a, b, 0, 0.2, 0.2);
    // To drejede rektangler er fri af hinanden, hvis en af deres fire akser skiller dem.
    const apart = (p: Rect, q: Rect) =>
      [[p.c, p.s], [-p.s, p.c], [q.c, q.s], [-q.s, q.c]].some(([x, y]) => {
        const reach = (r: Rect) => r.ha * Math.abs(r.c * x! + r.s * y!) + r.hb * Math.abs(-r.s * x! + r.c * y!);
        return Math.abs((p.a - q.a) * x! + (p.b - q.b) * y!) > reach(p) + reach(q) - 0.05;
      });
    const clash: string[] = [];
    rects.forEach((p, i) => {
      for (const q of rects.slice(i + 1)) if (p.name.split("#")[0] !== q.name.split("#")[0] && !apart(p, q)) clash.push(`${p.name} / ${q.name}`);
    });
    expect(clash).toEqual([]);
    // Intet hegn spærrer en vej.
    for (const f of fencePieces())
      for (const k of [-0.5, 0, 0.5]) {
        const [x, z] = [f.x + Math.cos(f.rotY) * f.length * k, f.z - Math.sin(f.rotY) * f.length * k];
        expect(roadDistance(x, z), `hegn ${toTown(x, z).map((v) => v.toFixed())}`).toBeGreaterThan(0.2);
      }
    // Kun bådene må ligge helt nede ved vandet.
    for (const [kind, a, b] of PLACED) {
      const p = townPoint(a, b);
      if (kind !== "boat") expect(shoreDistance(p.x, p.z), `${kind} ${a},${b}`).toBeGreaterThan(3);
    }
  });

  it("der er fem marker med hver sin afgrøde i passende afstand af byen, og tre lader", () => {
    expect(new Set(FIELDS.map((f) => f.crop)).size).toBe(5);
    expect(BARNS.length).toBeGreaterThanOrEqual(2);
    for (const f of FIELDS) {
      const p = townPoint(f.a, f.b);
      expect(fieldAt(p.x, p.z)?.crop).toBe(f.crop);
      const off = Math.min(...BUILDINGS.map((b) => Math.max(Math.abs(b.a - f.a) - f.ha, Math.abs(b.b - f.b) - f.hb)));
      expect(off, f.id).toBeGreaterThan(20);
      expect(off, f.id).toBeLessThan(220);
      for (let a = f.a - f.ha - 2; a <= f.a + f.ha + 2; a += 4)
        for (let b = f.b - f.hb - 2; b <= f.b + f.hb + 2; b += 4) {
          const q = townPoint(a, b);
          expect(valleyForest(q.x, q.z), f.id).toBeLessThan(0.05);
          expect(shoreDistance(q.x, q.z), f.id).toBeGreaterThan(3);
          expect(roadDistance(q.x, q.z), `${f.id} ${a},${b}`).toBeGreaterThan(0);
        }
    }
    for (const b of BARNS) for (const f of FIELDS) expect(fieldEdge(f, b.a, b.b)).toBeGreaterThan(8);
    for (const b of BARNS) {
      const at = buildingPlace(b);
      for (const [dx, dz] of [[6, 6], [-6, 6], [6, -6], [-6, -6]] as const) expect(valleyHeight(at.x + dx, at.z + dz)).toBeCloseTo(at.y, 0);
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
