import { describe, expect, it } from "vitest";
import { CASTLE_FLOOR_IDS, CASTLE_LEVELS, CASTLE_FLOORS, CASTLE_SIZE, CASTLE_STAIRS, castleArrival, castleRoom, type CastleDoor, type CastleRoom, type Rect } from "./castle";
import { MAX_LEVEL } from "../combat/stats";
import { ZONE_IDS } from "./zones";

const HALF = CASTLE_SIZE / 2 - 2; // 2 m til zonens kant
const overlap = (a: Rect, b: Rect) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1e-6 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 1e-6;
const inside = (inner: Rect, outer: Rect) => inner.x0 >= outer.x0 && inner.x1 <= outer.x1 && inner.z0 >= outer.z0 && inner.z1 <= outer.z1;

/** Dørens åbning ligger på den fælles kant mellem to rum (eller på ydervæggen for en port). */
function doorFits(d: CastleDoor, a: CastleRoom, b: CastleRoom | undefined): boolean {
  const [lo, hi] = [Math.min(d.from, d.to), Math.max(d.from, d.to)];
  const edge = (r: CastleRoom): [number, number, number, number] => (d.axis === "x" ? [r.z0, r.z1, r.x0, r.x1] : [r.x0, r.x1, r.z0, r.z1]);
  const [a0, a1, aLo, aHi] = edge(a);
  const onA = Math.abs(a0 - d.at) < 1e-6 || Math.abs(a1 - d.at) < 1e-6;
  if (!onA || lo < aLo - 1e-6 || hi > aHi + 1e-6) return false;
  if (!b) return true;
  const [b0, b1, bLo, bHi] = edge(b);
  const onB = Math.abs(b0 - d.at) < 1e-6 || Math.abs(b1 - d.at) < 1e-6;
  return onB && lo >= bLo - 1e-6 && hi <= bHi + 1e-6;
}

describe("Vampyrfyrstens slot (layout)", () => {
  it("har fire niveauer i stigende rækkefølge og er endnu ikke en spilbar zone", () => {
    expect(CASTLE_FLOOR_IDS.map((id) => CASTLE_FLOORS[id].level)).toEqual([-1, 0, 1, 2]);
    for (const id of CASTLE_FLOOR_IDS) expect((ZONE_IDS as readonly string[]).includes(id)).toBe(false);
  });

  it("etagerne op dækker 14-20 uden huller, kælderen er slutspillet 20-25, og bossen er over slottets fjender", () => {
    // Stueetagen, førstesalen og andensalen ligger i forlængelse af hinanden; fangekælderen er en sidegren (6.98).
    const ranges = (["ground", "first", "second"] as const).map((id) => CASTLE_FLOORS[id].levelRange);
    expect(ranges.at(-1)![1]).toBe(CASTLE_LEVELS.max);
    for (const [i, r] of ranges.entries()) {
      expect(r[0]).toBeLessThanOrEqual(r[1]);
      if (i > 0) expect(r[0]).toBe(ranges[i - 1]![1]); // næste etage starter, hvor den forrige slap
    }
    expect(CASTLE_FLOORS.dungeon.levelRange).toEqual([CASTLE_LEVELS.max, CASTLE_LEVELS.boss]);
    expect(CASTLE_LEVELS.boss).toBe(25);
    expect(CASTLE_LEVELS.boss).toBeGreaterThan(CASTLE_LEVELS.max);
    expect(CASTLE_LEVELS.boss).toBeLessThanOrEqual(MAX_LEVEL);
  });

  it("har de rum, designet kræver", () => {
    const names = (id: (typeof CASTLE_FLOOR_IDS)[number]) => CASTLE_FLOORS[id].rooms.map((r) => r.name).join("|");
    expect(names("dungeon")).toMatch(/Celle S1/);
    expect(names("dungeon")).toMatch(/Torturkammeret/);
    for (const n of ["Vestibulen", "Biblioteket", "Gildesalen", "Køkkenet"]) expect(names("ground")).toContain(n);
    for (const n of ["Sovekammer I", "Opholdsstuen", "Laboratoriet"]) expect(names("first")).toContain(n);
    expect(names("second")).toContain("Den hellige hal");
    expect(names("second")).toContain("Tronsalen");
    expect(names("second")).toContain("De hemmelige gemakker");
    expect(CASTLE_FLOORS.first.rooms.filter((r) => r.id.startsWith("first_bed")).length).toBeGreaterThanOrEqual(2);
  });

  for (const id of CASTLE_FLOOR_IDS) {
    const floor = CASTLE_FLOORS[id];
    describe(floor.name, () => {
      it("rummene ligger i zonen og overlapper ikke hinanden eller åbningerne", () => {
        const ids = new Set<string>();
        for (const r of floor.rooms) {
          expect(ids.has(r.id), r.id).toBe(false);
          ids.add(r.id);
          expect(r.x0).toBeLessThan(r.x1);
          expect(r.z0).toBeLessThan(r.z1);
          expect(Math.min(r.x0, r.z0)).toBeGreaterThanOrEqual(-HALF);
          expect(Math.max(r.x1, r.z1)).toBeLessThanOrEqual(HALF);
        }
        for (const [i, a] of floor.rooms.entries()) {
          for (const b of floor.rooms.slice(i + 1)) expect(overlap(a, b), `${a.id} / ${b.id}`).toBe(false);
          for (const v of floor.voids) expect(overlap(a, v), `${a.id} / åbning`).toBe(false);
        }
      });

      it("hver dør ligger på den fælles væg mellem de to rum den forbinder", () => {
        for (const d of floor.doors) {
          const a = floor.rooms.find((r) => r.id === d.a);
          const b = d.b ? floor.rooms.find((r) => r.id === d.b) : undefined;
          expect(a, d.a).toBeDefined();
          if (d.b) expect(b, d.b).toBeDefined();
          expect(doorFits(d, a!, b), `${d.a} → ${d.b}`).toBe(true);
          expect(Math.abs(d.to - d.from)).toBeGreaterThanOrEqual(1.5); // også en skjult dør kan passeres
        }
      });

      it("alle rum kan nås uden skjulte døre fra et indgangsrum (trappe eller port)", () => {
        const entry = new Set<string>();
        for (const s of CASTLE_STAIRS) {
          if (s.from === id) entry.add(s.roomFrom);
          if (s.to === id) entry.add(s.roomTo);
        }
        for (const d of floor.doors) if (d.b === null) entry.add(d.a);
        expect(entry.size).toBeGreaterThan(0);
        const open = floor.doors.filter((d) => d.kind !== "secret" && d.b);
        const seen = new Set<string>([...entry]);
        for (let again = true; again; ) {
          again = false;
          for (const d of open) {
            if (seen.has(d.a) !== seen.has(d.b!)) {
              seen.add(d.a);
              seen.add(d.b!);
              again = true;
            }
          }
        }
        const secretOnly = new Set(floor.doors.filter((d) => d.kind === "secret").map((d) => d.b));
        for (const r of floor.rooms) {
          if (secretOnly.has(r.id)) expect(seen.has(r.id), `${r.id} skal kun nås gennem den skjulte dør`).toBe(false);
          else expect(seen.has(r.id), `${r.id} kan ikke nås`).toBe(true);
        }
      });
    });
  }

  it("trapperne har samme grundflade i rum på begge niveauer", () => {
    expect(CASTLE_STAIRS).toHaveLength(3);
    const levels = (f: string) => CASTLE_FLOORS[f as keyof typeof CASTLE_FLOORS].level;
    for (const s of CASTLE_STAIRS) {
      expect(Math.abs(levels(s.from) - levels(s.to))).toBe(1);
      const a = castleRoom(s.from, s.roomFrom);
      const b = castleRoom(s.to, s.roomTo);
      expect(a, s.roomFrom).toBeDefined();
      expect(b, s.roomTo).toBeDefined();
      expect(inside(s.rect, a!), `${s.id} i ${s.roomFrom}`).toBe(true);
      expect(inside(s.rect, b!), `${s.id} i ${s.roomTo}`).toBe(true);
      const arrival = castleArrival(s.to, s.id);
      expect(arrival.x).toBeGreaterThan(s.rect.x0);
      expect(arrival.x).toBeLessThan(s.rect.x1);
    }
    // Alle fire niveauer hænger sammen via trapperne.
    const linked = new Set<string>(["ground"]);
    for (let again = true; again; ) {
      again = false;
      for (const s of CASTLE_STAIRS) {
        if (linked.has(s.from) !== linked.has(s.to)) {
          linked.add(s.from);
          linked.add(s.to);
          again = true;
        }
      }
    }
    expect([...linked].sort()).toEqual([...CASTLE_FLOOR_IDS].sort());
  });

  it("indgangen er porten i stueetagen, og man starter indenfor i rummet med porten", () => {
    const gate = CASTLE_FLOORS.ground.doors.find((d) => d.b === null);
    expect(gate?.kind).toBe("gate");
    const start = castleArrival("ground");
    const gatehouse = castleRoom("ground", gate!.a)!;
    expect(start.x).toBeGreaterThan(gatehouse.x0);
    expect(start.x).toBeLessThan(gatehouse.x1);
    expect(start.z).toBeGreaterThan(gatehouse.z0);
    expect(start.z).toBeLessThan(gatehouse.z1);
  });

  it("slottet har mindst 12 rum pr. etage og mindst 60 i alt", () => {
    const counts = CASTLE_FLOOR_IDS.map((id) => CASTLE_FLOORS[id].rooms.length);
    expect(counts.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(60);
    for (const [i, c] of counts.entries()) expect(c, CASTLE_FLOOR_IDS[i]).toBeGreaterThanOrEqual(12);
  });

  it("de indholdsrige rum fra vampyrfortællingerne findes", () => {
    const all = CASTLE_FLOOR_IDS.flatMap((id) => CASTLE_FLOORS[id].rooms.map((r) => r.name)).join("|");
    for (const n of ["Slotskapellet", "Portrætgalleriet", "Spejlsalen", "Brudenes kamre", "Urtårnet", "Musiksalen", "Badekammeret", "Katakombegangen", "Ossuariet", "Sorgens hjerte", "Skatkammeret", "Mausoleet"]) {
      expect(all, n).toContain(n);
    }
  });
});
