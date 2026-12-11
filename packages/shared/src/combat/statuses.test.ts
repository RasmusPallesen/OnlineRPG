import { describe, expect, it } from "vitest";
import { StatusSet, decodeStatuses } from "./statuses";

describe("statuseffekter", () => {
  it("lægger sammen som multiplikatorer og udløber", () => {
    const s = new StatusSet();
    s.apply("shield_wall", 0, "a");
    s.apply("protected", 0, "a");
    expect(s.taken).toBeCloseTo(0.6 * 0.75);
    expect(s.expire(8.5)).toBe(true);
    expect(s.has("shield_wall")).toBe(false);
    expect(s.has("protected")).toBe(true);
  });

  it("rustningsbrud og svækkelser i samme familie tæller kun med den stærkeste", () => {
    const s = new StatusSet();
    s.apply("sundered", 0, "a");
    s.apply("vulnerable", 0, "b");
    s.apply("death_mark", 0, "c");
    expect(s.taken).toBeCloseTo(1.25);
    s.apply("hexed", 0, "a");
    s.apply("blinded", 0, "a");
    expect(s.dealt).toBeCloseTo(0.5);
    // Uden for familien ganges der stadig sammen.
    s.apply("protected", 0, "a");
    expect(s.taken).toBeCloseTo(1.25 * 0.75);
  });

  it("fornyelse beholder den stærkeste værdi og den længste tid", () => {
    const s = new StatusSet();
    s.apply("burning", 0, "a", 6);
    s.apply("burning", 5, "a", 4);
    expect(s.list()[0]).toMatchObject({ value: 6, until: 17 });
  });

  it("giver tik hvert andet sekund og kun så længe den varer", () => {
    const s = new StatusSet();
    s.apply("bleeding", 0, "a", 5);
    expect(s.dueTicks(1.9)).toHaveLength(0);
    expect(s.dueTicks(2)).toHaveLength(1);
    expect(s.dueTicks(100)).toHaveLength(5);
  });

  it("skjolde optager skade og forsvinder, når de er brugt", () => {
    const s = new StatusSet();
    s.apply("barrier", 0, "a", 20);
    expect(s.absorb(15)).toBe(0);
    expect(s.absorb(15)).toBe(10);
    expect(s.has("barrier")).toBe(false);
  });

  it("bedøvelse og undvigelse afspejles", () => {
    const s = new StatusSet();
    expect(s.stunned).toBe(false);
    s.apply("stunned", 0, "a");
    s.apply("evasion", 0, "a");
    expect(s.stunned).toBe(true);
    expect(s.dodge).toBeCloseTo(0.35);
  });

  it("kodes til netværket og læses igen", () => {
    const s = new StatusSet();
    s.apply("slowed", 0, "a");
    s.apply("enraged", 0, "a");
    expect(decodeStatuses(s.encode(1))).toEqual([
      { id: "slowed", left: 3 },
      { id: "enraged", left: 9 },
    ]);
    expect(decodeStatuses("")).toEqual([]);
    expect(decodeStatuses("fup:3")).toEqual([]);
  });
});
