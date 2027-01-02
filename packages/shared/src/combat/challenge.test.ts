import { describe, expect, it } from "vitest";
import { MONSTERS, SPARRING_KIND } from "./monsters";
import { LEVEL_GAP, LEVEL_GAP_MAX, ferocity, outmatched, overpowers, toughness } from "./challenge";

const foe = (level: number, elite = false, maxHp = 30 * level, hit = 3 * level) => ({ kind: "test", level, elite, maxHp, damage: [hit, hit] as [number, number] });

describe("sværhedsgrad (6.199)", () => {
  it("de første niveauer er uændrede, og derfra vokser liv og skade med monstrets niveau", () => {
    for (const level of [1, 2]) expect([toughness(foe(level)), ferocity(foe(level))]).toEqual([1, 1]);
    for (let level = 3; level <= 30; level++) {
      expect(toughness(foe(level))).toBeGreaterThan(toughness(foe(level - 1)));
      expect(ferocity(foe(level))).toBeGreaterThan(ferocity(foe(level - 1)));
    }
  });

  it("ingen boss fra niveau 10 er meget sejere eller svagere, end niveauet siger, og ingen slår urimeligt hårdt", () => {
    for (const m of Object.values(MONSTERS).filter((d) => d.elite && d.level >= 10)) {
      const health = (m.maxHp * toughness(m)) / m.level ** 2;
      expect(health, m.kind).toBeGreaterThanOrEqual(54.9);
      expect(health, m.kind).toBeLessThanOrEqual(75.1);
      expect((((m.damage[0] + m.damage[1]) / 2) * ferocity(m)) / m.level, m.kind).toBeLessThanOrEqual(11.01);
    }
  });

  it("niveauforskellen tæller kun opad og har et loft", () => {
    for (const elite of [false, true]) {
      const step = elite ? LEVEL_GAP.boss : LEVEL_GAP.ordinary;
      for (const level of [5, 10]) expect([outmatched(foe(level, elite), 10), overpowers(foe(level, elite), 10)]).toEqual([1, 1]);
      expect(outmatched(foe(12, elite), 10)).toBeCloseTo(1 - 2 * step);
      expect(overpowers(foe(12, elite), 10)).toBeCloseTo(1 + 2 * step);
      expect(outmatched(foe(30, elite), 1)).toBeCloseTo(1 - LEVEL_GAP_MAX * step);
    }
  });

  it("øvelsesfægteren er, som den var", () => {
    expect([toughness(MONSTERS[SPARRING_KIND]!), ferocity(MONSTERS[SPARRING_KIND]!)]).toEqual([1, 1]);
  });
});
