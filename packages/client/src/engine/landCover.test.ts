import { describe, expect, it } from "vitest";
import { MONSTER_CAMPS, ZONES, buildHeightGrid, pieceFootprint } from "@onlinerpg/shared";
import { CHUNK_SIZE, PLANT_KINDS, cacheCover, createBlockers, createCover, gridHeight, pathWear, scatterChunk, type PlantLand } from "./landCover";
import { chunkDistance } from "./plantField";

const zone = ZONES.start;
const layout = zone.layout();
const height = gridHeight(buildHeightGrid(zone.size, zone.segments, zone.height), zone.size, zone.segments);
const worn = [...zone.camps];
const land: PlantLand = {
  size: zone.size,
  height,
  cover: cacheCover(zone.size, createCover(height, layout, worn)),
  paving: (x, z) => Math.hypot(x, z) - 10.5,
  blocked: createBlockers(layout),
};
const range = zone.size / 2 / CHUNK_SIZE;
const everything = (kind: (typeof PLANT_KINDS)[number]) => {
  const out = [];
  for (let cz = -range; cz < range; cz++) for (let cx = -range; cx < range; cx++) out.push(...scatterChunk(kind, cx, cz, land));
  return out;
};
const all = new Map(PLANT_KINDS.map((k) => [k, everything(k)]));

describe("landets dække", () => {
  it("højden følger terrænets gitter", () => {
    for (const [x, z] of [[-60, 32], [48, -10], [0, 70]] as const) expect(height(x, z)).toBeCloseTo(zone.height(x, z), 4);
  });

  it("alle værdier ligger mellem 0 og 1", () => {
    for (let x = -99; x < 100; x += 7) for (let z = -99; z < 100; z += 7) for (const v of land.cover(x, z)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("jorden er trådt ned i lejrene og ved stierne", () => {
    for (const c of MONSTER_CAMPS) expect(land.cover(c.x, c.z)[3], c.id).toBeGreaterThan(0.4);
    expect(pathWear(0)).toBeGreaterThan(0.8);
    expect(pathWear(3)).toBe(0);
  });
});

describe("spredning af planter", () => {
  it("samme felt giver samme planter, og nabofelter overlapper ikke", () => {
    expect(scatterChunk("short", 1, 1, land)).toEqual(scatterChunk("short", 1, 1, land));
    for (const p of scatterChunk("short", -2, 1, land)) {
      expect(Math.floor(p.x / CHUNK_SIZE)).toBe(-2);
      expect(Math.floor(p.z / CHUNK_SIZE)).toBe(1);
    }
  });

  it("alle arter findes, og antallet holder sig inden for budgettet", () => {
    const count = Object.fromEntries([...all].map(([k, v]) => [k, v.length]));
    for (const k of PLANT_KINDS) expect(count[k], JSON.stringify(count)).toBeGreaterThan(300);
    expect(count.short! + count.tall!, JSON.stringify(count)).toBeLessThan(210_000);
  });

  it("intet gror i huse, på brosten eller på klippevægge, og alt står på jorden", () => {
    const houses = layout.flatMap((p) => (p.kind === "village" ? [pieceFootprint(p)] : [])).filter((f) => f !== null);
    for (const [kind, spots] of all) for (const p of spots) {
      if (land.paving(p.x, p.z) < 0.35) throw new Error(`${kind} på pladsen`);
      if (houses.some((h) => Math.hypot(h.x - p.x, h.z - p.z) < Math.min(h.halfX, h.halfZ))) throw new Error(`${kind} i et hus`);
      if (kind !== "stone" && p.y > 13) throw new Error(`${kind} på fjeldet`);
      if (Math.abs(p.y - height(p.x, p.z)) > 1e-6) throw new Error(`${kind} svæver`);
    }
  });

  it("de første halvdel af et felts planter dækker hele feltet (færre på afstand)", () => {
    const spots = scatterChunk("short", 2, 1, land);
    const half = spots.slice(0, spots.length / 2);
    for (let q = 0; q < 4; q++) {
      const inQuarter = (p: { x: number; z: number }) => (p.x > 50 ? 1 : 0) + (p.z > 30 ? 2 : 0) === q;
      expect(half.filter(inQuarter).length / spots.filter(inQuarter).length).toBeGreaterThan(0.35);
    }
  });

  it("afstanden til et felt er 0 inde i det og måles til kanten udenfor", () => {
    expect(chunkDistance(10, 10, 0, 0)).toBe(0);
    expect(chunkDistance(-5, 10, 0, 0)).toBe(5);
    expect(chunkDistance(23, 24, 0, 0)).toBe(5);
  });
});
