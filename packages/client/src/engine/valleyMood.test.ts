import { FLODDAL, VALLEY_LAKE } from "@onlinerpg/shared";
import { describe, expect, it } from "vitest";
import { landTint } from "./valleyMaps";
import { moteAmounts, type PlaceMood } from "./valleyMood";

const place = (m: Partial<PlaceMood>): PlaceMood => ({ forest: 0, meadow: 0, water: 0, highland: 0, ...m });
const clear = { rain: 0, wind: 0.1, cover: 0.1 };

describe("stemningen i Dalen", () => {
  it("ildfluer kommer kun om natten i tørt vejr", () => {
    const lake = place({ water: 1, forest: 0.6 });
    expect(moteAmounts(lake, 0, clear).fireflies).toBeGreaterThan(0.5);
    expect(moteAmounts(lake, 1, clear).fireflies).toBe(0);
    expect(moteAmounts(lake, 0, { ...clear, rain: 0.8 }).fireflies).toBe(0);
  });

  it("frøuld hører til på engen, blade i skoven, og regn vasker luften ren", () => {
    const meadow = moteAmounts(place({ meadow: 1 }), 1, clear);
    const forest = moteAmounts(place({ forest: 1 }), 1, clear);
    expect(meadow.seeds).toBeGreaterThan(forest.seeds);
    expect(forest.leaves).toBeGreaterThan(meadow.leaves);
    expect(moteAmounts(place({ forest: 1 }), 0, clear).leaves).toBe(0);
    expect(moteAmounts(place({ meadow: 1 }), 1, { ...clear, rain: 0.8 }).pollen).toBe(0);
  });

  it("farvemasken skifter fra sted til sted, men er ens hver gang og holder sig i nærheden af 1", () => {
    const seen = new Set<string>();
    for (const [cx, cz] of [[FLODDAL.x, FLODDAL.z], [VALLEY_LAKE.x, VALLEY_LAKE.z]] as const)
      for (let i = 0; i < 40; i++) {
        const t = landTint(cx + i * 37, cz + i * 23, 0, 0, 0);
        expect(landTint(cx + i * 37, cz + i * 23, 0, 0, 0)).toEqual(t);
        for (const c of t) {
          expect(c).toBeGreaterThan(0.4);
          expect(c).toBeLessThan(1.8);
        }
        seen.add(t.map((c) => c.toFixed(2)).join());
      }
    expect(seen.size).toBeGreaterThan(40);
  });
});
