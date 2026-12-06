import { describe, expect, it } from "vitest";
import { generateLayout } from "./layout";
import { NavGrid, type Point2 } from "./navgrid";
import { VILLAGE } from "./village";

const nav = new NavGrid(generateLayout());
const length = (from: Point2, path: Point2[]) =>
  path.reduce((sum, p, i) => sum + Math.hypot(p.x - (i ? path[i - 1]! : from).x, p.z - (i ? path[i - 1]! : from).z), 0);

describe("NavGrid", () => {
  it("husene er blokeret, pladsen er fri", () => {
    for (const p of VILLAGE.filter((v) => ["tavern", "church", "market"].includes(v.model))) {
      expect(nav.isBlocked(p.x, p.z)).toBe(true);
    }
    expect(nav.isBlocked(0, 0)).toBe(false);
    expect(nav.isBlocked(3, -4)).toBe(false);
  });

  it("finder vej uden om kroen", () => {
    const tavern = VILLAGE.find((v) => v.model === "tavern")!;
    const from = { x: tavern.x - 7, z: tavern.z };
    const to = { x: tavern.x + 7, z: tavern.z };
    expect(nav.clearLine(from, to)).toBe(false);
    const path = nav.findPath(from, to)!;
    expect(path).not.toBeNull();
    expect(path.at(-1)).toEqual(to);
    // Hvert stykke af vejen er frit, og omvejen er rimelig.
    let prev = from;
    for (const p of path) {
      expect(nav.clearLine(prev, p)).toBe(true);
      prev = p;
    }
    expect(length(from, path)).toBeLessThan(30);
  });

  it("går direkte, når der er frit", () => {
    expect(nav.clearLine({ x: -3, z: -3 }, { x: 4, z: 5 })).toBe(true);
    expect(nav.findPath({ x: -3, z: -3 }, { x: 4, z: 5 })).toEqual([{ x: 4, z: 5 }]);
  });

  it("kommer gennem hegnets åbning fra skeletlejren", () => {
    const path = nav.findPath({ x: 8, z: 40 }, { x: 8, z: 20 })!;
    expect(path).not.toBeNull();
    // Vejen går gennem åbningen midt i hegnet.
    expect(path.some((p) => Math.abs(p.x) < 4 && Math.abs(p.z - 30) < 3)).toBe(true);
  });
});
