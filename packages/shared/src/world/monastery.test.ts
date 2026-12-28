import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CharacterBody, EMPTY_INPUT, SIM_DT } from "../movement/character";
import { ZonePhysics, loadRapier } from "../movement/physics";
import { CATACOMB_DEPTH, CATACOMB_GATE, CATACOMB_STAIR, GRAVES, GRAVEYARD_GATE, MONASTERY, MONASTERY_PATHS, MONASTERY_WALLS, monasteryDistance, monasteryLocal, monasteryPoint, monasterySolid } from "./monastery";
import { NavGrid } from "./navgrid";
import { VALLEY_LAKE, VALLEY_TILE, lakeDistance, valleyHeight, valleyTile, valleyWaters } from "./valley";
import { ZONES } from "./zones";

const valley = ZONES.valley;
const layout = valley.layout();
const floor = valleyWaters().monastery;

describe("det forladte kloster", () => {
  it("ligger syd for skovsøen, højt over vandet og på fladt gulv", () => {
    expect(MONASTERY.z).toBeLessThan(VALLEY_LAKE.z);
    expect(lakeDistance(MONASTERY.x, MONASTERY.z)).toBeGreaterThan(80);
    expect(floor).toBeGreaterThan(valleyWaters().lake + 10);
    for (const [e, n] of [[-19, 0], [27, 0], [12, 13], [-6, -20], [14, -31], [-17, -40]] as const) {
      const p = monasteryPoint(e, n);
      expect(Math.abs(valleyHeight(p.x, p.z) - floor)).toBeLessThan(0.15);
      const back = monasteryLocal(p.x, p.z);
      expect([back.e, back.n]).toEqual([expect.closeTo(e, 6), expect.closeTo(n, 6)]);
    }
  });

  it("man kan gå fra stien til alteret, klostergården, salene, tårnet og dødslygten", () => {
    const near = layout.filter((p) => Math.hypot(p.x - MONASTERY.x, p.z - MONASTERY.z) < 80);
    const nav = new NavGrid(near, valley, { x: MONASTERY.x, z: MONASTERY.z, size: 150 });
    const start = monasteryPoint(...MONASTERY_PATHS.front[2]);
    const goals = { alter: [22.5, 0], gården: [-3, -14], kapitelsal: [9, -18], spisesal: [-6, -34], "trappens fod": [13.1, -13], "døren ved trappen": [9.4, -12.4], tårn: [-16, 10], dødslygte: [6, 30.6], mausoleum: [20.5, 39] } as const;
    for (const [name, [e, n]] of Object.entries(goals)) {
      const p = monasteryPoint(e, n);
      expect(nav.isBlocked(p.x, p.z), name).toBe(false);
      expect(nav.findPath(start, p), name).not.toBeNull();
    }
  });

  it("skoven og stenene holder sig uden for murene, og gravene ligger på kirkegården", () => {
    const [tx, tz] = [Math.floor(MONASTERY.x / VALLEY_TILE), Math.floor(MONASTERY.z / VALLEY_TILE)];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const p of valleyTile(tx + i, tz + j)) expect(monasteryDistance(p.x, p.z)).toBeGreaterThan(5);
    expect(GRAVES.length).toBeGreaterThan(45);
    for (const g of GRAVES) expect(g.n > 17.5 && g.n < 45.5 && g.e > -12.5 && g.e < 32.5).toBe(true);
    // Porten står åben, og murene kender deres egne sten.
    const gate = monasteryPoint(GRAVEYARD_GATE.e, GRAVEYARD_GATE.n);
    const wall = monasteryPoint(-13, 40);
    expect(monasterySolid(gate.x, gate.z)).toBe(false);
    expect(monasterySolid(wall.x, wall.z)).toBe(true);
  });

  it("murenes åbninger ligger inden for muren og overlapper ikke", () => {
    for (const w of MONASTERY_WALLS) {
      const length = Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]);
      expect(w.top.at(-1)![0], w.id).toBeCloseTo(length, 0);
      const all = [...(w.openings ?? [])];
      for (const [i, a] of all.entries()) {
        expect(a.s - a.w / 2, w.id).toBeGreaterThanOrEqual(0);
        expect(a.s + a.w / 2, w.id).toBeLessThanOrEqual(length);
        for (const b of all.slice(i + 1)) expect(Math.abs(a.s - b.s) >= (a.w + b.w) / 2 || a.top <= b.sill || b.top <= a.sill, `${w.id} ${a.s} ${b.s}`).toBe(true);
      }
    }
  });

  describe("kollision", () => {
    let physics: ZonePhysics;
    beforeAll(async () => {
      physics = new ZonePhysics(await loadRapier(), valley);
    });
    afterAll(() => physics.dispose());

    /** Går mod øst (langs kirken) i nogle sekunder og svarer med, hvor langt man nåede. */
    const east = (e: number, n: number, seconds: number) => {
      const p = monasteryPoint(e, n);
      const body = new CharacterBody(physics, p.x, p.z);
      const q = monasteryPoint(e + 1, n);
      const yaw = Math.atan2(q.x - p.x, q.z - p.z);
      for (let t = 0; t < seconds; t += SIM_DT) body.step({ ...EMPTY_INPUT, forward: 1, yaw });
      const at = monasteryLocal(body.state.x, body.state.z);
      body.dispose();
      return at;
    };

    /** Går mod nord (dir 1) eller syd (-1) fra (e, n) og svarer med stedet og højden over gulvet. */
    const along = (e: number, n: number, dir: 1 | -1, seconds: number, y?: number) => {
      const p = monasteryPoint(e, n);
      const body = new CharacterBody(physics, p.x, p.z);
      if (y !== undefined) body.setPosition(p.x, floor + y, p.z);
      const q = monasteryPoint(e, n + dir);
      const yaw = Math.atan2(q.x - p.x, q.z - p.z);
      for (let t = 0; t < seconds; t += SIM_DT) body.step({ ...EMPTY_INPUT, forward: 1, yaw });
      const at = { ...monasteryLocal(body.state.x, body.state.z), h: body.state.y - floor, grounded: body.state.grounded };
      body.dispose();
      return at;
    };

    it("man går ned ad trappen til den låste port og op igen", () => {
      const down = along(CATACOMB_GATE.e, CATACOMB_STAIR.n1 + 2, -1, 4);
      expect(down.h).toBeCloseTo(-CATACOMB_DEPTH, 1);
      expect(down.n).toBeGreaterThan(CATACOMB_GATE.n);
      expect(down.n).toBeLessThan(CATACOMB_STAIR.n0);
      const up = along(CATACOMB_GATE.e, CATACOMB_GATE.n + 0.6, 1, 4);
      expect(up.h).toBeCloseTo(0, 1);
      expect(up.n).toBeGreaterThan(CATACOMB_STAIR.n1);
    });

    it("gulvet rundt om trappen bærer, også hvor terrænets gitter er sænket", () => {
      for (let e = 8.8; e <= 15.2; e += 0.4)
        for (let n = -13; n <= -1; n += 0.4) {
          const p = monasteryPoint(e, n);
          const hit = physics.castRayStatic({ x: p.x, y: floor + 2, z: p.z }, { x: 0, y: -1, z: 0 }, 9);
          const wanted = valley.height(p.x, p.z) - floor;
          // Muren og kanten om hullet stikker op; ingen steder er der et hul, man kan falde i.
          expect(2 - hit!, `${e.toFixed(1)}, ${n.toFixed(1)}`).toBeGreaterThan(wanted - 0.13);
        }
      // Langs ydersiden, hvor kasserne slutter, er der ingen kant.
      for (let e = 4; e < 24; e += 0.5)
        for (const n of [-22, -20.5, -19.5, -16, -1.5, -0.5]) {
          const p = monasteryPoint(e, n);
          const hit = physics.castRayStatic({ x: p.x, y: floor + 0.3, z: p.z }, { x: 0, y: -1, z: 0 }, 9);
          expect(0.3 - hit!, `${e}, ${n}`).toBeGreaterThan(-0.1);
        }
    });

    it("man går ind ad vestportalen, men ikke gennem muren", () => {
      expect(east(-26, 0, 3).e).toBeGreaterThan(-16);
      expect(east(-26, 5.8, 3).e).toBeLessThan(-20);
    });
  });
});
