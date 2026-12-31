import { beforeAll, describe, expect, it } from "vitest";
import {
  BOSS_GEAR_REST_MS, CHARACTER_MODELS, FIRST_WIN_CHOICES, ITEMS, MONSTERS, NO_ATTRIBUTES, ZONES, ZonePhysics, ZoneState, bossEpicChance, bossRest, emptyQuestLog, firstWinChoices, isBoss, loadRapier, rollBossEpic, rollLoot,
  sanitizeSkills, starterInventory, terrainHeight, type Progress,
} from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

const open: Progress = { level: 30, questDone: () => true, hasKey: () => true, standing: () => 2000 };
const seeded = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;

let rapier: Awaited<ReturnType<typeof loadRapier>>;
beforeAll(async () => {
  rapier = await loadRapier();
});

/** En zone med én boss, som `level`-spilleren kan fælde igen og igen. */
function arena(kind: string, level: number, random = () => 0.99) {
  const chats: string[] = [];
  const physics = new ZonePhysics(rapier, ZONES.start);
  const none = () => {};
  const world = new ZoneWorld(
    physics,
    new ZoneState(),
    { combat: none, xp: none, announce: none, inventory: none, loot: none, received: none, cast: none, notice: none, chat: (_ids: readonly string[], text: string) => void chats.push(text), quests: none, attributes: none, factions: none, transfer: none } as never,
    [],
    random,
  );
  const spot = { x: 0, y: terrainHeight(0, 6), z: 6, rotY: 0 };
  const p = world.addPlayer("a", { name: "Asta", model: "knight", level, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null }, spot);
  const drops = (): string[] => {
    const monster = { id: `m${Math.random()}`, def: MONSTERS[kind]!, gear: {}, spawn: { kind }, threat: new Map([["a", 1]]) };
    // Kun byttet prøves her; selve kampen har sine egne tests.
    (world as unknown as { dropLoot(m: unknown, p: unknown, gear: boolean): void }).dropLoot(monster, p, true);
    const bag = (world as unknown as { loot: Map<string, Map<string, { items: Array<{ id: string }> }>> }).loot.get(monster.id)?.get("a");
    return (bag?.items ?? []).map((s) => s.id).filter((id) => ITEMS[id]!.kind === "equipment");
  };
  return { world, p, chats, drops };
}

describe("bossernes udstyr (6.165)", () => {
  it("første sejr giver et valg mellem tre sjældne ting, og kun én kan tages", () => {
    const { world, p, drops } = arena("skeleton_warlord", 12);
    drops();
    const choice = p.skills.bosses!.skeleton_warlord!.choice!;
    expect(new Set(choice).size).toBe(FIRST_WIN_CHOICES);
    for (const id of choice) expect(ITEMS[id]!.rarity).toBe("rare");
    // Valget overlever en gemt figur.
    expect(sanitizeSkills(JSON.parse(JSON.stringify(p.skills))).bosses!.skeleton_warlord!.choice).toEqual(choice);
    world.chooseBossGear("a", { boss: "skeleton_warlord", i: 7 });
    world.chooseBossGear("a", { boss: "__proto__", i: 0 });
    world.chooseBossGear("a", null);
    expect(p.skills.bosses!.skeleton_warlord!.choice).toEqual(choice);
    world.chooseBossGear("a", { boss: "skeleton_warlord", i: 1 });
    world.chooseBossGear("a", { boss: "skeleton_warlord", i: 0 });
    expect(choice.map((id) => p.inventory.count(id))).toEqual([0, 1, 0]);
    expect(p.skills.bosses!.skeleton_warlord!.choice).toBeUndefined();
  });

  it("er tasken fuld, venter valget", () => {
    const { world, p, drops } = arena("skeleton_warlord", 12);
    drops();
    for (let i = 0; i < p.inventory.bag.length; i++) p.inventory.bag[i] = { id: "bone", n: 20 };
    world.chooseBossGear("a", { boss: "skeleton_warlord", i: 0 });
    expect(p.skills.bosses!.skeleton_warlord!.choice).toHaveLength(FIRST_WIN_CHOICES);
  });

  it("samme boss giver kun udstyr én gang i døgnet, og chancen vokser for hvert forsøg", () => {
    // 0 vinder alle slag: der er altid udstyr, når det er tilladt.
    const { p, chats, drops } = arena("skeleton_warlord", 12, () => 0);
    expect(drops().some((id) => ITEMS[id]!.rarity === "epic")).toBe(true);
    expect(drops()).toEqual([]);
    expect(chats.at(-1)).toContain("ikke mere udstyr til dig i dag");
    p.skills.bosses!.skeleton_warlord!.at -= BOSS_GEAR_REST_MS;
    expect(drops().length).toBeGreaterThan(0);

    const unlucky = arena("skeleton_warlord", 12);
    for (let i = 0; i < 3; i++) {
      unlucky.drops();
      unlucky.p.skills.bosses!.skeleton_warlord!.at -= BOSS_GEAR_REST_MS;
    }
    expect(unlucky.p.skills.bosses!.skeleton_warlord!.tries).toBe(3);
    expect(bossEpicChance(3)).toBeCloseTo(0.07);
    expect(bossRest({ at: 1000, tries: 0 }, 1000)).toBe(BOSS_GEAR_REST_MS);
  });

  it("en triviel fjende giver intet magisk udstyr, og en triviel boss intet episk", () => {
    const { drops } = arena("skeleton_warlord", 25, () => 0);
    expect(drops().every((id) => ITEMS[id]!.rarity === "common")).toBe(true);
    const random = seeded(5);
    for (let i = 0; i < 3000; i++)
      for (const s of rollLoot("rare_knight", "knight", random, undefined, "rare", "plain").items) if (ITEMS[s.id]!.kind === "equipment") expect(ITEMS[s.id]!.rarity).toBe("common");
  });

  it("i snit går der omkring ti sejre mellem to episke ting", () => {
    const random = seeded(11);
    let tries = 0;
    let kills = 0;
    let found = 0;
    while (found < 2000) {
      kills++;
      if (rollBossEpic("orc_warlord", "knight", {}, open, tries, random).item) (tries = 0), found++;
      else tries++;
    }
    expect(kills / found).toBeGreaterThan(8);
    expect(kills / found).toBeLessThan(12);
  });

  it("alle bosser har mindst én sjælden ting at vælge til hver klasse, fra niveau 5 og op tre", () => {
    for (const def of Object.values(MONSTERS).filter(isBoss))
      for (const model of CHARACTER_MODELS) {
        const ids = firstWinChoices(def, model, open, new Set(), seeded(3));
        expect(ids.length, `${def.kind} ${model}: ${ids.join(", ")}`).toBeGreaterThanOrEqual(def.level >= 5 ? 3 : 1);
        for (const id of ids) expect(!ITEMS[id]!.classes || ITEMS[id]!.classes!.includes(model)).toBe(true);
      }
  });
});
