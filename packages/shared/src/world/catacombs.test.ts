import { describe, expect, it } from "vitest";
import { MONSTERS } from "../combat/monsters";
import { ITEMS } from "../items/items";
import { LOOT_TABLES } from "../items/loot";
import { DEFAULT_GATES, gateZone } from "../progression";
import { CATACOMBS_CAMPS, CATACOMBS_LEVELS, catacombsHeight } from "./catacombs";
import { DOOR_THICK, doorOutside, doorsIn, type DoorDef } from "./doors";
import { NavGrid, createNavigation } from "./navgrid";
import { monsterSpawnPoints, type MonsterCamp } from "./spawns";
import { ZONES } from "./zones";

const zone = ZONES.catacombs;
const doors = doorsIn("catacombs");
const points = (camps: readonly MonsterCamp[]) => monsterSpawnPoints(camps);
const spot = (p: { x: number; z: number }) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`;

/** Gitteret med dørene som mure, undtagen dem man har nøglen til. */
function navWith(keys: ReadonlySet<string>): NavGrid {
  const shut = doors.filter((d) => d.key && !keys.has(d.key));
  const blocks = shut.map((d) => ({ kind: "block" as const, x: d.x, y: catacombsHeight(d.x, d.z), z: d.z, rotY: d.rotY, sx: d.width, sy: d.height, sz: DOOR_THICK }));
  return new NavGrid([...zone.layout(), ...blocks], zone);
}

/** Alt, man kan gå til fra ankomsten (flodfyldning på gitteret, uden stifinderens loft over skridt). */
function reach(nav: NavGrid): (p: { x: number; z: number }) => boolean {
  const key = (x: number, z: number) => `${x},${z}`;
  const seen = new Set([key(0, -89)]);
  const queue: Array<[number, number]> = [[0, -89]];
  for (let q = queue.pop(); q; q = queue.pop()) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [x, z] = [q[0] + dx, q[1] + dz];
      if (seen.has(key(x, z)) || nav.isBlocked(x, z) || nav.isBlocked(q[0] + dx / 2, q[1] + dz / 2)) continue;
      // Et skridt er kun et skridt, hvis stien ikke går uden om noget.
      const path = nav.findPath({ x: q[0], z: q[1] }, { x, z });
      if (!path || path.some((s) => Math.hypot(s.x - x, s.z - z) > 3)) continue;
      seen.add(key(x, z));
      queue.push([x, z]);
    }
  }
  return (p) => [0, 1, -1].some((dx) => [0, 1, -1].some((dz) => seen.has(key(Math.round(p.x) + dx, Math.round(p.z) + dz))));
}

describe("krypten under klosteret", () => {
  const nav = createNavigation(zone.layout(), zone);

  it("alle spawnpunkter står frit i et rum, på det rigtige niveau", () => {
    for (const p of points(CATACOMBS_CAMPS)) {
      expect(nav.isBlocked(p.x, p.z), `${p.kind} ved ${spot(p)}`).toBe(false);
      expect(MONSTERS[p.kind]!.level, p.kind).toBeGreaterThanOrEqual(10);
      expect(MONSTERS[p.kind]!.level, p.kind).toBeLessThanOrEqual(15);
    }
  });

  it("fjenderne står ikke oven i hinanden", () => {
    const all = points(CATACOMBS_CAMPS);
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.kind} ved ${spot(a)}`).toBeGreaterThan(0.9);
  });

  it("ingen fjender kan se ankomsten", () => {
    for (const p of points(CATACOMBS_CAMPS)) {
      expect(Math.hypot(p.x - zone.spawn.x, p.z - zone.spawn.z), p.kind).toBeGreaterThan(MONSTERS[p.kind]!.aggroRadius + zone.spawn.radius);
    }
  });

  it("nøglen til hvert rum findes i rummene før, og man kan nå kongen", () => {
    const keys = new Set<string>();
    const met = new Set<string>();
    const order: number[] = [];
    for (let round = 0; round < 12; round++) {
      const can = reach(navWith(keys));
      const fresh = points(CATACOMBS_CAMPS).filter((p) => !met.has(`${p.kind}${spot(p)}`) && can(p));
      if (fresh.length === 0) break;
      for (const p of fresh) {
        met.add(`${p.kind}${spot(p)}`);
        for (const e of LOOT_TABLES[p.kind]!.entries) if (e.chance === 1) for (const i of e.items) if (ITEMS[i]!.kind === "key") keys.add(i);
      }
      order.push(Math.max(...fresh.map((p) => MONSTERS[p.kind]!.level)));
    }
    expect(met.size).toBe(points(CATACOMBS_CAMPS).length);
    // Forkammer, Stenkreds, gange, Benhus og kælder, Kulen og kapellet, hallen, gravhøjen.
    expect(order).toEqual([10, 10, 11, 13, 14, 14, 15]);
  }, 60_000);

  it("dørene sidder i åbninger, og ydersiden vender mod den, der kommer udefra", () => {
    const nextTo = (d: DoorDef, out: number) => ({ x: d.x + Math.sin(d.rotY) * out, z: d.z + Math.cos(d.rotY) * out });
    for (const d of doors) {
      expect(nav.isBlocked(d.x, d.z), d.id).toBe(false);
      for (const s of [1.5, -1.5]) expect(nav.isBlocked(nextTo(d, s).x, nextTo(d, s).z), `${d.id} ${s}`).toBe(false);
      expect(doorOutside(d, nextTo(d, 1))).toBe(true);
      // Karmen på begge sider er mur.
      for (const s of [1, -1]) {
        const a = s * (d.width / 2 + 0.6);
        expect(nav.isBlocked(d.x + Math.cos(d.rotY) * a, d.z - Math.sin(d.rotY) * a), `${d.id} karm`).toBe(true);
      }
    }
  });

  it("Kulens bund nås ad rampen, og portene står frit", () => {
    expect(catacombsHeight(0, 3)).toBe(CATACOMBS_LEVELS.deep);
    expect(catacombsHeight(17, 4)).toBe(CATACOMBS_LEVELS.main);
    expect(nav.findPath({ x: 10, z: 19.5 }, { x: 0, z: 0 })).not.toBeNull();
    const gates = DEFAULT_GATES.filter((g) => gateZone(g) === "catacombs" || g.toZone === "catacombs");
    expect(gates.map((g) => g.id)).toEqual(["catacombs_entrance", "catacombs_exit", "catacombs_king_exit"]);
    for (const g of gates) {
      if (gateZone(g) === "catacombs") expect(nav.isBlocked(g.x, g.z), g.id).toBe(false);
      else expect(nav.isBlocked(g.toX, g.toZ), g.id).toBe(false);
    }
    const half = zone.size / 2 - 4;
    for (const p of zone.layout()) expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThan(half);
  });

  it("der er hvælv over hele krypten, højt nok til at gå under, og dyngerne spærrer ikke", () => {
    const blocks = zone.layout().filter((p) => p.kind === "block");
    const vaults = blocks.filter((p) => p.part === "ceiling");
    const canGo = reach(navWith(new Set(doors.flatMap((d) => (d.key ? [d.key] : [])))));
    let walked = 0;
    for (let x = -100; x <= 100; x += 2)
      for (let z = -100; z <= 100; z += 2) {
        if (!canGo({ x, z })) continue;
        walked++;
        const over = vaults.filter((v) => Math.abs(x - v.x) <= v.sx / 2 && Math.abs(z - v.z) <= v.sz / 2);
        expect(over.length, `${x},${z}`).toBeGreaterThan(0);
        for (const v of over) expect(v.y - catacombsHeight(x, z), `${x},${z}`).toBeGreaterThanOrEqual(4);
      }
    expect(walked).toBeGreaterThan(1000);
    for (const r of blocks.filter((p) => p.part === "rubble")) {
      for (const p of points(CATACOMBS_CAMPS)) expect(Math.hypot(p.x - r.x, p.z - r.z), spot(p)).toBeGreaterThan(r.sx / 2 + 0.4);
      for (const d of doors) expect(Math.hypot(d.x - r.x, d.z - r.z), d.id).toBeGreaterThan(r.sx / 2 + 1.5);
    }
  });
});
