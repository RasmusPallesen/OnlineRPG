import { describe, expect, it } from "vitest";
import { MONSTERS } from "./combat/monsters";
import { SPAWNS } from "./content";
import { QUESTS } from "./npc/quests";
import { ITEMS } from "./items/items";
import { LOOT_TABLES, MONSTER_GEAR } from "./items/loot";
import { itemBudget, buildGmBatch, registerGenerated, GM_MAX_RELATION_STEP } from "./generated";
import { parseChat } from "./chat";

const spawnId = Object.values(SPAWNS).find((s) => s.enabled && s.zone === "start")!.id;

const answer = () => ({
  news: ["Drageordenen samler sig ved krypten.", "  ", "x".repeat(500)],
  relations: [
    { a: "drageordenen", b: "vampyrkulten", delta: 99 },
    { a: "lysets_kamp", b: "lysets_kamp", delta: 5 },
    { a: "ukendt", b: "tyvenes_lav", delta: 5 },
  ],
  items: [
    { key: "askeklinge", name: "Askeklinge", description: "Varm endnu.", base: "steel_sword", level: 6, rarity: "rare", stats: { power: 900, armor: 50 } },
    { key: "uden_base", name: "Ingenting", base: "findes_ikke", level: 3 },
  ],
  monsters: [
    {
      key: "askevogter", name: "Askevogter", template: "skeleton_warrior", level: 6, faction: "askefyrstens_horde", power: 5, scale: 9, near: spawnId, count: 9,
      loot: { gold: [5, 99999], items: [{ id: "askeklinge", chance: 1 }, { id: "potion", chance: 0.5 }] },
      gear: { mainHand: "askeklinge", head: "askeklinge" },
    },
    { key: "kongen", name: "Ny konge", template: "skeleton_king", level: 5, near: spawnId },
    { key: "intet_sted", name: "Fejl", template: "skeleton_warrior", level: 5, near: "findes_ikke" },
  ],
  quests: [
    { key: "jagt", name: "Jagten på vogteren", giver: "ser_vigdis", level: 6, kill: { monster: "askevogter", count: 99 }, rewards: { xp: 99999, gold: 99999, items: [{ id: "askeklinge", n: 1 }], houses: { drageordenen: 9999 } } },
    { key: "uden_giver", name: "Fejl", giver: "ingen", level: 3, kill: { monster: "skeleton_minion", count: 3 } },
  ],
});

describe("spilmesterens indhold", () => {
  it("bygger et gyldigt, afgrænset sæt ud fra svaret og afviser resten", () => {
    const { batch, warnings } = buildGmBatch(answer(), 7);
    expect(batch.news).toHaveLength(2);
    expect(batch.news[1]).toHaveLength(200);
    // Kun den ene gyldige forholdsændring, og højst ±10.
    expect(batch.relations).toEqual([{ a: "drageordenen", b: "vampyrkulten", delta: GM_MAX_RELATION_STEP }]);

    const [item] = batch.content.items;
    expect(item!.id).toBe("gm7_askeklinge");
    expect(item).toMatchObject({ slot: "mainHand", rarity: "rare", level: 6, kind: "equipment" });
    expect(item!.visual).toEqual(ITEMS.steel_sword!.visual);
    const weight = (item!.stats!.power ?? 0) + (item!.stats!.armor ?? 0);
    expect(weight).toBeLessThanOrEqual(itemBudget(6, "rare"));
    expect(item!.stats!.power!).toBeGreaterThan(0);

    expect(batch.content.monsters.map((m) => m.kind)).toEqual(["gm7_askevogter"]);
    const m = batch.content.monsters[0]!;
    const t = MONSTERS.skeleton_warrior!;
    expect(m).toMatchObject({ level: 6, faction: "askefyrstens_horde", model: "skeleton_warrior", attackAnimation: t.attackAnimation });
    expect(m.maxHp).toBeGreaterThan(t.maxHp);
    expect(m.scale).toBeLessThanOrEqual(1.6);
    expect(m.elite).toBeUndefined();
    // Bytte inden for rammerne: guld højst 25 pr. niveau, sjældent udstyr højst 10 %.
    const loot = batch.content.loot[0]!;
    expect(loot.gold[1]).toBeLessThanOrEqual(150);
    expect(loot.entries.find((e) => e.items[0] === "gm7_askeklinge")!.chance).toBeLessThanOrEqual(0.1);
    // Våbenet sidder kun på en plads, der passer (hovedet afvises).
    expect(batch.content.gear.map((g) => g.slot)).toEqual(["mainHand"]);
    const spawn = batch.content.spawns[0]!;
    expect(spawn).toMatchObject({ id: "gm7_askevogter", zone: SPAWNS[spawnId]!.zone, enabled: true });
    expect(spawn.members[0]!.count).toBeLessThanOrEqual(4);

    const q = batch.content.quests[0]!;
    expect(q.id).toBe("gm7_q_jagt");
    expect(q.objectives[0]).toEqual({ type: "kill", monster: "gm7_askevogter", count: 12 });
    expect(q.rewards.xp).toBeLessThanOrEqual(25 * 36 + 100);
    expect(q.rewards.gold).toBeLessThanOrEqual(20 * 6 + 20);
    expect(q.rewards.houses!.drageordenen).toBe(200);
    expect(batch.content.quests).toHaveLength(1);
    expect(warnings.join("\n")).toContain("over budgettet");
  });

  it("lægges ind i spillets data, og ugyldigt svar giver intet", () => {
    const { batch } = buildGmBatch(answer(), 8);
    registerGenerated(batch.content);
    expect(ITEMS.gm8_askeklinge).toBeDefined();
    expect(MONSTERS.gm8_askevogter!.name).toBe("Askevogter");
    expect(LOOT_TABLES.gm8_askevogter).toBeDefined();
    expect(MONSTER_GEAR.gm8_askevogter![0]!.slot).toBe("mainHand");
    expect(QUESTS.gm8_q_jagt).toBeDefined();
    expect(SPAWNS.gm8_askevogter).toBeDefined();

    const empty = buildGmBatch("ikke et objekt", 9).batch;
    expect(empty.news).toEqual([]);
    expect(empty.content.monsters).toEqual([]);
    expect(buildGmBatch({ monsters: "nej", items: 5, quests: null }, 9).batch.content.items).toEqual([]);
  });

  it("/ai kendes af chatten", () => {
    expect(parseChat("/ai")).toEqual({ kind: "ai" });
  });
});
