import { describe, expect, it } from "vitest";
import { MONSTERS, SPARRING_KIND } from "./monsters";
import { levelPowerMultiplier } from "./stats";
import { LEVEL_GAP, LEVEL_GAP_MAX, ferocity, hardiness, outmatched, overpowers } from "./challenge";

const foe = (level: number, elite = false, maxHp = 30 * level, hit = 3 * level) => ({ kind: "test", level, elite, maxHp, damage: [hit, hit] as [number, number] });

describe("sværhedsgrad (6.199)", () => {
  it("de første niveauer er uændrede, og derfra vokser skaden med monstrets niveau", () => {
    for (const level of [1, 2]) expect(ferocity(foe(level))).toBe(1);
    for (let level = 3; level <= 30; level++) expect(ferocity(foe(level))).toBeGreaterThan(ferocity(foe(level - 1)));
  });

  it("spillerens egne tal falder aldrig, når man stiger", () => {
    for (let level = 2; level <= 30; level++) expect(levelPowerMultiplier(level)).toBeGreaterThan(levelPowerMultiplier(level - 1));
  });

  it("kun bosser er hårdføre, og fra niveau 10 passer det til deres niveau; ingen slår urimeligt hårdt", () => {
    expect(hardiness(foe(20))).toBe(1);
    for (const m of Object.values(MONSTERS).filter((d) => d.elite && d.level >= 10)) {
      expect((m.maxHp * hardiness(m)) / m.level, m.kind).toBeGreaterThanOrEqual(264.9);
      if (hardiness(m) > 1) expect((m.maxHp * hardiness(m)) / m.level, m.kind).toBeLessThanOrEqual(320.1);
      expect((((m.damage[0] + m.damage[1]) / 2) * ferocity(m)) / m.level, m.kind).toBeLessThanOrEqual(11.01);
    }
  });

  it("niveauforskellen tæller kun opad og har et loft", () => {
    for (const elite of [false, true]) {
      const step = elite ? LEVEL_GAP.boss : LEVEL_GAP.ordinary;
      for (const level of [5, 10]) expect(outmatched(foe(level, elite), 10) * hardiness(foe(level, elite)) * overpowers(foe(level, elite), 10)).toBeCloseTo(1);
      expect(outmatched(foe(12, elite), 10) * hardiness(foe(12, elite))).toBeCloseTo(1 - 2 * step);
      expect(overpowers(foe(12, elite), 10)).toBeCloseTo(1 + 2 * step);
      expect(outmatched(foe(30, elite), 1) * hardiness(foe(30, elite))).toBeCloseTo(1 - LEVEL_GAP_MAX * step);
    }
  });

  it("øvelsesfægteren er, som den var", () => {
    expect([hardiness(MONSTERS[SPARRING_KIND]!), ferocity(MONSTERS[SPARRING_KIND]!)]).toEqual([1, 1]);
  });
});
