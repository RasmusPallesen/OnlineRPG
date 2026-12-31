import { describe, expect, it } from "vitest";
import { byNeed, callAllowance, callInterval, playerGroups, targetLevels } from "./gmFocus";

const HOUR = 3600_000;
const spots = (...levels: number[]) => levels.map((level) => ({ zone: "valley", level }));

describe("hvem spilmesterens kald er til", () => {
  it("deler spillerne i niveautrin for hver zone", () => {
    const g = playerGroups([...spots(1, 4, 5), { zone: "start", level: 2 }]);
    expect(g.map((x) => [x.key, x.players, x.levels])).toEqual([["valley:1", 2, [1, 4]], ["valley:5", 1, [5, 5]], ["start:1", 1, [2, 2]]]);
  });

  it("de mange går først, men den ene kommer også til", () => {
    const groups = playerGroups(spots(2, 2, 2, 2, 10));
    const served = new Map<string, number>();
    const turns: string[] = [];
    for (let t = 1; t <= 12; t++) {
      const first = byNeed(groups, served, t * HOUR)[0]!.key;
      served.set(first, t * HOUR);
      turns.push(first);
    }
    expect(turns[0]).toBe("valley:1");
    const lone = turns.filter((k) => k === "valley:9").length;
    expect(lone).toBeGreaterThan(1);
    expect(lone).toBeLessThan(6);
  });

  it("et trin, spilmesteren ikke kan lave noget til, kommer sidst", () => {
    expect(byNeed(playerGroups(spots(28, 28, 28, 3)), new Map(), HOUR)[0]!.key).toBe("valley:1");
    expect(targetLevels(playerGroups(spots(28))[0]!)).toEqual([25, 25]);
    expect(targetLevels(playerGroups(spots(6, 8))[0]!)).toEqual([5, 10]);
  });

  it("tempo og antal ting", () => {
    expect([0, 1, 2, 3, 9].map((n) => callInterval(n, 30))).toEqual([60, 60, 40, 30, 30]);
    expect([24, 12, 5, 1, 0, -3].map(callAllowance)).toEqual([4, 3, 2, 1, 0, 0]);
  });
});
