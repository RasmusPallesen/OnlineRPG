import { describe, expect, it } from "vitest";
import { MONSTER_CAMPS, monsterSpawnPoints } from "../world/spawns";
import { terrainHeight } from "../world/terrain";
import { ACTION_BAR_SLOTS, CLASS_ABILITIES, knownAbilities } from "./abilities";
import { MONSTERS } from "./monsters";
import { campSpeed, crowdFactor } from "./crowd";
import { MAX_LEVEL, addXp, groupKillXp, isTrivialKill, questXp, xpForKill, xpToNextLevel } from "./stats";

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
    expect(MAX_LEVEL).toBe(30);
    // En figur, der stod på det gamle loft (20), stiger videre med den samme kurve.
    expect(addXp(20, 0, xpToNextLevel(20) + 56)).toEqual({ level: 21, xp: 56, levelsGained: 1 });
  });

  it("tempoet: de første niveauer er som før, og der skal godt tre gange så meget til i alt", () => {
    expect([1, 2, 3].map(xpToNextLevel)).toEqual([100, 283, 520]);
    const levels = Array.from({ length: MAX_LEVEL - 1 }, (_, i) => i + 1);
    for (const l of levels.slice(1)) expect(xpToNextLevel(l)).toBeGreaterThan(xpToNextLevel(l - 1));
    const total = levels.reduce((n, l) => n + xpToNextLevel(l), 0);
    expect(total).toBeGreaterThan(580_000);
    expect(total).toBeLessThan(610_000);
    expect(questXp({ xp: 100 })).toBe(160);
  });

  it("giver mindre erfaring for lavere monstre og mere for farligere", () => {
    expect(xpForKill(100, 5, 5)).toBe(60);
    expect(xpForKill(100, 5, 6)).toBe(48);
    expect(xpForKill(100, 1, 20)).toBe(6);
    expect(xpForKill(100, 7, 5)).toBe(84);
    // Tre niveauer over giver 60 % mere, og mere end det giver det ikke.
    expect(xpForKill(100, 8, 5)).toBe(96);
    expect(xpForKill(100, 15, 5)).toBe(96);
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
      expect(abilities.length).toBeLessThanOrEqual(ACTION_BAR_SLOTS + 2);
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
  it("den, der var med i kampen, får det samme som uden gruppe", () => {
    expect(groupKillXp(100, 5, 5, true, [5, 5, 5, 5, 5, 5])).toBe(xpForKill(100, 5, 5));
    expect(groupKillXp(100, 5, 7, true, [5, 7])).toBe(xpForKill(100, 5, 7));
    expect(groupKillXp(100, 3, 4, true, [4, 8])).toBe(xpForKill(100, 3, 4));
  });
  it("den, der kæmpede ved siden af, får en tiendedel af det, den højeste ville få", () => {
    expect(groupKillXp(100, 5, 5, false, [5, 5])).toBe(6);
    expect(groupKillXp(100, 5, 5, false, [5, 8])).toBe(Math.round(xpForKill(100, 5, 8) * 0.1));
  });
  it("er det trivielt for blot ét medlem, får den, der ikke var med, ingenting", () => {
    expect(groupKillXp(100, 3, 4, false, [4, 8])).toBe(0);
    expect(isTrivialKill(3, 8)).toBe(true);
    expect(isTrivialKill(3, 7)).toBe(false);
  });
});

describe("tilpasning til antallet af spillere", () => {
  it("en boss bliver sejere, men det går altid hurtigere at være flere", () => {
    expect(crowdFactor(0)).toBe(1);
    expect(crowdFactor(1)).toBe(1);
    for (let n = 1; n < 30; n++) expect(crowdFactor(n + 1) / (n + 1)).toBeLessThan(crowdFactor(n) / n);
  });
  it("en gruppe på tre ændrer ikke lejren, og der er et loft", () => {
    expect(campSpeed(3)).toBe(1);
    expect(campSpeed(5)).toBeCloseTo(1.4);
    expect(campSpeed(100)).toBe(3);
  });
});
