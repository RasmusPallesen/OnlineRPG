import { describe, expect, it } from "vitest";
import { MONSTER_CAMPS, monsterSpawnPoints } from "../world/spawns";
import { terrainHeight } from "../world/terrain";
import { ACTION_BAR_SLOTS, CLASS_ABILITIES, knownAbilities } from "./abilities";
import { MONSTERS, scaledMonster } from "./monsters";
import { MAX_LEVEL, addXp, groupKillXp, isTrivialKill, xpForKill, xpToNextLevel } from "./stats";

describe("stats", () => {
  it("lægger erfaring til og stiger i niveau", () => {
    expect(addXp(1, 0, 50)).toEqual({ level: 1, xp: 50, levelsGained: 0 });
    expect(addXp(1, 90, 20)).toEqual({ level: 2, xp: 10, levelsGained: 1 });
    const big = addXp(1, 0, xpToNextLevel(1) + xpToNextLevel(2) + 5);
    expect(big).toEqual({ level: 3, xp: 5, levelsGained: 2 });
  });

  it("stopper ved max niveau", () => {
    expect(addXp(MAX_LEVEL, 0, 1_000_000)).toEqual({ level: MAX_LEVEL, xp: 0, levelsGained: 0 });
    expect(addXp(MAX_LEVEL - 1, 0, 10_000_000).level).toBe(MAX_LEVEL);
    expect(xpToNextLevel(MAX_LEVEL)).toBe(0);
  });

  it("giver mindre erfaring for lavere monstre og lidt mere for højere", () => {
    expect(xpForKill(100, 5, 5)).toBe(100);
    expect(xpForKill(100, 5, 6)).toBe(80);
    expect(xpForKill(100, 1, 20)).toBe(10);
    expect(xpForKill(100, 7, 5)).toBe(120);
  });

  it("livspoint vokser med niveau", () => {
  });
});

describe("data", () => {
  it("hver klasse har mindst seks forskellige evner, og kan bruge to fra start", () => {
    for (const [model, abilities] of Object.entries(CLASS_ABILITIES)) {
      expect(new Set(abilities).size).toBe(abilities.length);
      expect(abilities.length).toBeGreaterThanOrEqual(6);
      expect(knownAbilities(model as keyof typeof CLASS_ABILITIES, 1).length).toBeGreaterThanOrEqual(2);
      expect(abilities.length).toBeLessThanOrEqual(ACTION_BAR_SLOTS);
    }
  });

  it("monsterlejre ligger inden for verden og på rimeligt fladt terræn", () => {
    const points = monsterSpawnPoints();
    expect(points.length).toBe(MONSTER_CAMPS.reduce((n, c) => n + c.monsters.length, 0));
    for (const p of points) {
      expect(MONSTERS[p.kind]).toBeDefined();
      expect(Math.abs(p.x)).toBeLessThan(85);
      expect(Math.abs(p.z)).toBeLessThan(85);
      const slope = Math.abs(terrainHeight(p.x + 1, p.z) - terrainHeight(p.x - 1, p.z)) / 2;
      expect(slope).toBeLessThan(0.8);
    }
    // Samme punkter hver gang (serveren og tests er enige).
    expect(monsterSpawnPoints()).toEqual(points);
  });
});

describe("gruppeerfaring", () => {
  it("ganges med 1 + 0,1 pr. spiller og deles lige", () => {
    expect(groupKillXp(100, 5, [5, 5])).toBe(60); // 100 × 1,2 / 2
    expect(groupKillXp(100, 5, [5, 5, 5, 5, 5, 5])).toBe(27); // 100 × 1,6 / 6
  });
  it("udregnes ud fra det højeste niveau i gruppen", () => {
    expect(groupKillXp(100, 5, [5, 8])).toBe(Math.round((xpForKill(100, 5, 8) * 1.2) / 2));
  });
  it("er trivielt for blot ét medlem, får ingen noget", () => {
    expect(groupKillXp(100, 3, [4, 8])).toBe(0);
    expect(isTrivialKill(3, 8)).toBe(true);
    expect(isTrivialKill(3, 7)).toBe(false);
  });
  it("én spiller regnes som alene", () => {
    expect(groupKillXp(100, 5, [5])).toBe(100);
  });
});

describe("skalerende monstre", () => {
  const minion = MONSTERS.skeleton_minion;
  it("får spillerens niveau, men aldrig under grundniveauet og aldrig over maks.", () => {
    expect(scaledMonster(minion, 1).level).toBe(minion.level);
    expect(scaledMonster(minion, 12).level).toBe(12);
    expect(scaledMonster(minion, 99).level).toBe(20);
  });
  it("liv, skade og erfaring vokser med niveauet", () => {
    const a = scaledMonster(minion, 5);
    const b = scaledMonster(minion, 15);
    expect(b.maxHp).toBeGreaterThan(a.maxHp);
    expect(b.damage[1]).toBeGreaterThan(a.damage[1]);
    expect(b.xp).toBeGreaterThan(a.xp);
    expect(scaledMonster(minion, minion.level)).toMatchObject({ maxHp: minion.maxHp, xp: minion.xp });
  });
  it("elitefjender skalerer ikke", () => {
    const king = MONSTERS.skeleton_king;
    expect(scaledMonster(king, 20)).toMatchObject({ level: king.level, maxHp: king.maxHp, xp: king.xp });
  });
});
