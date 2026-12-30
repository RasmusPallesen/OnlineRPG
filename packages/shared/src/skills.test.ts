import { describe, expect, it } from "vitest";
import { MAX_SKILL, canRead, canTrack, directionTo, emptySkills, maxMapSize, MAP_SIZE, sanitizeSkills, skillCap, skillFraction, skillValue, skillXp, trackXp, trackingRange, trainSkill } from "./skills";

describe("færdigheder", () => {
  it("tal og øvelse passer sammen hele vejen", () => {
    for (let v = 1; v <= MAX_SKILL; v++) {
      expect(skillValue(skillXp(v))).toBe(v);
      if (v > 1) expect(skillValue(skillXp(v) - 1)).toBe(v - 1);
    }
    expect(skillFraction(skillXp(7))).toBe(0);
    expect(skillFraction(skillXp(MAX_SKILL))).toBe(1);
  });

  it("loftet følger niveauet, og øvelse over loftet går tabt", () => {
    expect([5, 10, 30].map(skillCap)).toEqual([25, 40, 100]);
    const { tracking } = emptySkills();
    expect(trainSkill(tracking, 1, 5)).toBeNull();
    expect(trainSkill(tracking, 100_000, 5)).toBe(25);
    expect(trainSkill(tracking, 50, 5)).toBeNull();
    expect(tracking.xp).toBe(skillXp(25));
  });

  it("gemte værdier renses", () => {
    expect(sanitizeSkills(null)).toEqual(emptySkills());
    expect(sanitizeSkills({ tracking: { xp: -4, seen: "fup" }, andet: 3 })).toEqual(emptySkills());
    expect(sanitizeSkills({ tracking: { xp: 12.7, seen: ["ulv", 3, "ulv"] } })).toEqual({ tracking: { xp: 12, seen: ["ulv"] } });
    expect(skillValue(sanitizeSkills({ tracking: { xp: 1e9 } }).tracking.xp)).toBe(MAX_SKILL);
  });
});

describe("sporing", () => {
  it("er for Skyggen fra niveau 5, begge hendes veje og præsten på vejen Straf", () => {
    expect(canTrack("rogue", 4, null)).toBe(false);
    expect(canTrack("rogue", 5, null)).toBe(true);
    expect(canTrack("rogue", 12, "assassin")).toBe(true);
    expect(canTrack("rogue", 12, "marksman")).toBe(true);
    expect(canTrack("priest", 12, "retribution")).toBe(true);
    expect(canTrack("priest", 12, "holy")).toBe(false);
    expect(canTrack("priest", 9, null)).toBe(false);
    expect(canTrack("knight", 30, "warden")).toBe(false);
  });

  it("når længere og giver et større kort, jo bedre man er", () => {
    expect(trackingRange(1)).toBe(62);
    expect(trackingRange(100)).toBe(300);
    expect(trackingRange(100, true)).toBe(450);
    expect(maxMapSize(null)).toBe(MAP_SIZE);
    expect(maxMapSize(1)).toBeGreaterThan(MAP_SIZE);
    expect(maxMapSize(100)).toBe(500);
    expect(canRead(29, "strength")).toBe(false);
    expect(canRead(30, "strength")).toBe(true);
  });

  it("en ny art lærer mest, og svage kendte spor intet", () => {
    const wolf = { kind: "ulv", level: 5 };
    expect(trackXp(wolf, 20, [])).toBe(5);
    expect(trackXp(wolf, 6, ["ulv"])).toBe(1);
    expect(trackXp({ ...wolf, elite: true }, 6, ["ulv"])).toBe(3);
    expect(trackXp(wolf, 20, ["ulv"])).toBe(0);
  });

  it("kender verdenshjørnerne: nord er +z og øst -x", () => {
    const me = { x: 0, z: 0 };
    expect(directionTo(me, { x: 0, z: 9 })).toBe("nord");
    expect(directionTo(me, { x: -9, z: 0 })).toBe("øst");
    expect(directionTo(me, { x: 9, z: -9 })).toBe("sydvest");
    expect(directionTo(me, { x: 0, z: -9 })).toBe("syd");
  });
});
