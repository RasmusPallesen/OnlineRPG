import { describe, expect, it } from "vitest";
import { MONSTERS, NPCS, RESPAWN_POINTS, ZONES, campfireProblem, fireMood } from ".";

const mood = (kind: string) => fireMood(MONSTERS[kind]!);

describe("lejrbål", () => {
  it("lokker røvere, orker og udøde til og holder dyr og frostånder væk", () => {
    for (const kind of ["crow_robber", "orc_warrior", "restless_dead", "skeleton_warrior"]) expect(mood(kind), kind).toBe("drawn");
    for (const kind of ["brown_bear", "field_rat", "frost_spirit"]) expect(mood(kind), kind).toBe("wary");
    // Bosser og vagter bliver, hvor de er.
    for (const kind of ["orc_warlord", "lindevang_guard"]) expect(mood(kind), kind).toBeNull();
  });

  it("kan kun tændes i det fri og ikke oven i folk, sten eller andre bål", () => {
    const at = { x: 500, z: 100 };
    expect(campfireProblem(ZONES.valley, at, [], [])).toBeNull();
    expect(campfireProblem(ZONES.crypt, { x: 0, z: 0 }, [], [])).toContain("luft");
    expect(campfireProblem(ZONES.valley, at, [{ x: 503, z: 100 }], [])).toContain("folk");
    expect(campfireProblem(ZONES.valley, at, [], [{ x: 505, z: 105 }])).toContain("allerede");
    expect(campfireProblem(ZONES.valley, RESPAWN_POINTS[1]!, [], [])).toContain("hjemsten");
  });

  it("kan ikke tændes i vand", () => {
    const { water, height, half } = { half: 2400, ...ZONES.valley };
    let wet: { x: number; z: number } | null = null;
    for (let x = -half; x < half && !wet; x += 40) for (let z = -half; z < half; z += 40) if ((water?.(x, z) ?? -Infinity) > height(x, z) + 1) wet = { x, z };
    expect(campfireProblem(ZONES.valley, wet!, [], [])).toContain("vand");
  });

  it("alle, der sælger fakler, sælger også brænde", () => {
    const sellers = Object.values(NPCS).filter((n) => n.shop?.includes("torch"));
    expect(sellers.length).toBeGreaterThan(2);
    for (const n of sellers) expect(n.shop, n.id).toContain("firewood");
  });
});
