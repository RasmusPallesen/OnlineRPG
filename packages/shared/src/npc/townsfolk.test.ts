import { describe, expect, it } from "vitest";
import { TRADE_CAMP_ENTRANCE } from "../world/tradeCamp";
import { ZONES } from "../world/zones";
import { createNavigation } from "../world/navgrid";
import { daysOf } from "../world/calendar";
import { VALLEY_ROADS, toTown, townPoint, valleyWater } from "../world/valley";
import { FLODDAL_NPCS } from "./floddalNpcs";
import { FEAST_PLACES, FOLK_PLACES, PATROLS, TOWNSFOLK, folkGround, folkHome, folkLine, folkPlan, folkPlans, isFeast, patrolDistance, patrolLoop, type FolkPlace } from "./townsfolk";
import { alongWalk, townPath, townWalkEdges, type Walk } from "./townWalks";

const at = (day: number, month: number, hour: number) => daysOf({ day, month, year: 3 }) + hour / 24;
const show = (p: Walk) => toTown(p.x, p.z).map((v) => v.toFixed(1)).join(",");
const blockedOf = () => {
  const nav = createNavigation(ZONES.valley.layout(), ZONES.valley);
  // Tættere på end monstrene: folk er smalle og går langs med ting. Kun faste ting (ikke stejle bredder) tæller.
  return (p: Walk) => nav.isBlocked(p.x, p.z);
};
/** Skridt på 0,5 m langs en vej. */
const steps = (points: readonly Walk[]) => {
  const out: Walk[] = [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5));
    for (let k = 0; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return out;
};

describe("Floddals folk", () => {
  it("steder, runder og veje er fri af huse, ting og vand", () => {
    const blocked = blockedOf();
    const bad = new Set<string>();
    const onBridge = (p: Walk) => { const [a, b] = toTown(p.x, p.z); return Math.abs(a) < 1.9 && b < -46 && b > -78.5; };
    const wrong = (p: Walk) => !onBridge(p) && (blocked(p) || (valleyWater(p.x, p.z) ?? -99) > folkGround(p.x, p.z));
    const near = (e: readonly [Walk, Walk]) => e.every((p) => { const [a, b] = toTown(p.x, p.z); return Math.abs(a) < 230 && Math.abs(b) < 180; });
    for (const e of townWalkEdges()) if (near(e)) for (const p of steps(e)) if (wrong(p)) bad.add(`gade ${show(p)}`);
    const places: Array<[string, FolkPlace]> = [...Object.entries(FOLK_PLACES), ...FEAST_PLACES.map((p, i) => [`fest${i}`, p] as [string, FolkPlace])];
    for (const [id, p] of places) {
      if (p.inside) continue;
      const stand = p.seat ? p.via![0]! : p;
      if (wrong(stand)) bad.add(`${id} selv ${show(stand)}`);
      const path = townPath(townPoint(0, -20), p.seat ? stand : p);
      const last = path.slice(-2);
      if (last.length === 2) for (const q of steps(p.via && !p.seat ? [...path.slice(-p.via.length - 2)] : last)) if (wrong(q)) bad.add(`${id} vej ind ${show(q)}`);
      for (const n of FLODDAL_NPCS) if (Math.hypot(n.x - stand.x, n.z - stand.z) < 0.9) bad.add(`${id} står oven i ${n.id}`);
    }
    for (const id of Object.keys(PATROLS) as Array<keyof typeof PATROLS>) if (id !== "karavane") for (const q of steps(patrolLoop(id).points)) if (wrong(q)) bad.add(`runde ${id} ${show(q)}`);
    expect([...bad]).toEqual([]);
  }, 60_000);

  it("alle finder hjem ad gaderne", () => {
    for (const f of TOWNSFOLK) {
      const home = folkHome(f);
      const path = townPath(home, FOLK_PLACES.port_inde);
      const all = [home, ...path];
      expect(all.length, f.id).toBeGreaterThan(2);
      let long = 0;
      for (let i = 1; i < all.length; i++) long += Math.hypot(all[i]!.x - all[i - 1]!.x, all[i]!.z - all[i - 1]!.z);
      expect(long, f.id).toBeLessThan(700);
      expect(alongWalk(all, long + 5)).toMatchObject({ x: FOLK_PLACES.port_inde.x });
    }
  });

  it("der er liv om dagen, flere vagter om natten, og årstiden kan ses", () => {
    const out = (d: number, wet = false) => TOWNSFOLK.filter((f) => !f.guard && !folkPlan(f, d, wet).place?.inside).length;
    const guards = (d: number) => TOWNSFOLK.filter((f) => f.guard && !folkPlan(f, d).place?.inside).length;
    for (const month of [1, 4, 7, 10]) {
      expect(guards(at(10, month, 12)), `vagter ved middag i ${month}`).toBe(2);
      expect(guards(at(10, month, 0)), `vagter ved midnat i ${month}`).toBe(8);
      expect(out(at(10, month, 11)), `folk ude i ${month}`).toBeGreaterThanOrEqual(12);
      expect(out(at(10, month, 3))).toBeLessThanOrEqual(4);
    }
    expect(out(at(10, 7, 16))).toBeGreaterThan(out(at(10, 1, 16)));
    expect(out(at(10, 7, 11), true)).toBeLessThan(out(at(10, 7, 11)) / 2);
    const ole = TOWNSFOLK.find((f) => f.id === "ole")!;
    expect([4, 7, 10, 1].map((m) => folkPlan(ole, at(10, m, 10)).place && (folkPlan(ole, at(10, m, 10)) as { act: string }).act)).toEqual(["sow", "hoe", expect.stringMatching(/scythe/), expect.stringMatching(/rake|carry/)]);
  });

  it("vagterne rykker ud, byen fester, og ingen mangler ord", () => {
    const d = at(10, 7, 1);
    const spots = TOWNSFOLK.filter((f) => f.guard).map((f) => folkPlan(f, d, false, "floddal_krageangreb").place!);
    expect(new Set(spots.map(show)).size).toBe(spots.length);
    for (const p of spots) expect(Math.hypot(p.x - spots[0]!.x, p.z - spots[0]!.z)).toBeLessThan(8);
    expect(isFeast(at(23, 6, 20))).toBe(true);
    expect(isFeast(at(23, 6, 12))).toBe(false);
    const dancing = TOWNSFOLK.map((f) => folkPlan(f, at(23, 6, 20))).filter((p) => p.key === "fest");
    expect(dancing.length).toBeGreaterThan(12);
    expect(new Set(dancing.map((p) => show(p.place!))).size).toBe(dancing.length);
    for (const f of TOWNSFOLK) for (const when of [d, at(5, 1, 12)]) for (const r of [0, 0.5, 0.999]) expect(folkLine(f, when, false, r).length).toBeGreaterThan(0);
  });

  it("to kan ikke stå samme sted på samme tid, og runderne går i ring", () => {
    const both = new Set<string>();
    const spots = new Set<string>();
    const blocked = blockedOf();
    for (const month of [1, 4, 7, 10])
      for (let h = 0; h < 24; h += 0.5) {
        const seen = new Map<string, string>();
        for (const [id, plan] of folkPlans(at(12, month, h))) {
          const p = plan.place;
          if (!p || p.inside) continue;
          if (seen.has(show(p))) both.add(`${id} og ${seen.get(show(p))} måned ${month} kl. ${h}`);
          seen.set(show(p), id);
          if (plan.key.includes("/") && !p.seat && !spots.has(show(p))) {
            spots.add(show(p));
            if (blocked(p)) both.add(`${id} spærret ved siden af, ${show(p)} ${plan.key} måned ${month} kl. ${h}`);
          }
        }
      }
    expect([...both]).toEqual([]);
    const f = TOWNSFOLK.find((g) => g.id === "holger")!;
    const { length } = patrolLoop("storgade");
    expect(length).toBeGreaterThan(300);
    expect(patrolDistance(f, "storgade", 1, 10) - patrolDistance(f, "storgade", 1, 0)).toBeCloseTo(10, 3);
    expect(VALLEY_ROADS.length).toBeGreaterThan(5);
  }, 60_000);

  it("lader karavanen gå helt frem til Karavanepladsen", () => {
    const points = patrolLoop("karavane").points;
    expect(Math.min(...points.map((p) => Math.hypot(p.x - TRADE_CAMP_ENTRANCE.x, p.z - TRADE_CAMP_ENTRANCE.z)))).toBeLessThan(2);
  });
});
