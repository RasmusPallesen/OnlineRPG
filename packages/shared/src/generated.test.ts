import { describe, expect, it } from "vitest";
import { MONSTERS } from "./combat/monsters";
import { SPAWNS } from "./content";
import { QUESTS } from "./npc/quests";
import { ITEMS } from "./items/items";
import { LOOT_TABLES, MONSTER_GEAR } from "./items/loot";
import { itemBudget, buildGmBatch, registerGenerated, GM_MAX_RELATION_STEP } from "./generated";
import { applyTweaks, buildTweaks } from "./tweaks";
import { NPCS } from "./npc/npcs";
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


describe("steder, NPC'er og justeringer", () => {
  const near = Object.values(SPAWNS).find((r) => r.enabled && r.zone === "start")!.id;

  it("steder: et nyt sted kan bruges som anker af NPC'er og monstre i samme svar, og højst to pr. kald", () => {
    const { batch, warnings } = buildGmBatch(
      {
        places: [
          { key: "kapel", name: "Det falske kapel", kind: "shrine", near, description: "Her hviskes der." },
          { key: "vad", name: "Ravnevadet", kind: "ford", near },
          { key: "tre", name: "For meget", near },
        ],
        npcs: [{ key: "skriver", name: "Aldrik", title: "Flygtet skriver", model: "mage", near: "kapel", greeting: "Skynd dig, de kommer." }],
        monsters: [{ key: "vagt", name: "Kapellets vagt", template: "skeleton_warrior", level: 4, near: "kapel", count: 1 }],
      },
      21,
    );
    expect(batch.content.places.map((p) => p.id)).toEqual(["gm21_p_kapel", "gm21_p_vad"]);
    expect(batch.content.places[0]).toMatchObject({ name: "Det falske kapel", kind: "shrine", zone: "start" });
    const kapel = batch.content.places[0]!;
    const npc = batch.content.npcs[0]!;
    expect(npc.id).toBe("gm21_n_skriver");
    expect(Math.hypot(npc.x - kapel.x, npc.z - kapel.z)).toBeLessThan(6);
    const mon = batch.content.spawns.find((s) => s.id === "gm21_vagt")!;
    expect(Math.hypot(mon.x - kapel.x, mon.z - kapel.z)).toBeLessThan(12);
    expect(warnings).toEqual([]);
  });

  it("NPC'er: ugyldig model, hilsen eller sted fjernes, og en NPC kan give quests", () => {
    const bad = buildGmBatch({ npcs: [{ key: "x1", name: "N", title: "T", model: "drage", near, greeting: "hej" }, { key: "x2", name: "N", model: "mage", near: "findes_ikke", greeting: "hej" }, { key: "x3", name: "N", model: "mage", near }] }, 22);
    expect(bad.batch.content.npcs).toEqual([]);
    expect(bad.warnings.length).toBeGreaterThanOrEqual(2);

    const ok = buildGmBatch(
      {
        npcs: [{ key: "ven", name: "Ven", title: "Rejsende", model: "knight", near, greeting: "Goddag.", shop: ["potion", "findes_ikke", "heavy_sword_x"], equipment: { mainHand: "steel_sword", head: "steel_sword" } }],
        quests: [{ key: "bud", name: "Bud", giver: "ven", level: 3, kill: { monster: "skeleton_minion", count: 2 }, rewards: { xp: 10 } }],
      },
      23,
    );
    const npc = ok.batch.content.npcs[0]!;
    expect(npc.shop).toEqual(["potion"]);
    expect(npc.equipment).toEqual({ mainHand: "steel_sword" }); // forkert plads fjernes
    expect(ok.batch.content.quests[0]!.giver).toBe("gm23_n_ven");
  });

  it("justeringer regnes fra det originale og stakker ikke; elite har snævrere rammer", () => {
    const base = MONSTERS.vagabond!;
    const hp0 = base.maxHp;
    const t1 = buildTweaks([{ target: "monster", id: "vagabond", hp: 9, damage: 0.1 }]);
    expect(t1).toEqual([{ target: "monster", id: "vagabond", hp: 1.5, damage: 0.7 }]);
    applyTweaks(t1);
    expect(MONSTERS.vagabond!.maxHp).toBe(Math.round(hp0 * 1.5));
    applyTweaks(buildTweaks([{ target: "monster", id: "vagabond", hp: 1.5 }]));
    expect(MONSTERS.vagabond!.maxHp).toBe(Math.round(hp0 * 1.5)); // ikke 2,25
    applyTweaks([{ target: "monster", id: "vagabond", hp: 1.2 }]);
    expect(MONSTERS.vagabond!.maxHp).toBe(Math.round(hp0 * 1.2));
    expect(MONSTERS.vagabond!.damage[0]).toBe(Math.max(1, Math.round(base.damage[0] * 0.7))); // tidligere skadefaktor bevares
    applyTweaks([{ target: "monster", id: "vagabond", hp: 1, damage: 1 }]); // faktor 1 = tilbage
    expect(MONSTERS.vagabond!.maxHp).toBe(hp0);

    expect(buildTweaks([{ target: "monster", id: "skeleton_king", hp: 5 }])[0]).toMatchObject({ hp: 1.25 });
    expect(buildTweaks([{ target: "monster", id: "findes_ikke", hp: 1.2 }, { target: "npc", id: "ingrid" }])).toEqual([]);
    const ing = NPCS.ingrid!;
    applyTweaks(buildTweaks([{ target: "npc", id: "ingrid", greeting: "  Vær på vagt.  " }]));
    expect(NPCS.ingrid!.greeting).toBe("Vær på vagt.");
    expect(NPCS.ingrid!.title).toBe(ing.title);
  });
});

describe("butiksjusteringer", () => {
  const bertil = () => NPCS.bertil!;
  it("pris, nye varer og fjernede varer regnes fra den oprindelige butik og kan nulstilles", () => {
    const shop0 = [...bertil().shop!];
    const out = buildTweaks([{ target: "npc", id: "bertil", priceFactor: 9, addItems: ["steel_sword", "findes_ikke", "dragon_crown"], removeItems: [shop0[0], "ikke_i_butikken"] }]);
    expect(out).toHaveLength(1);
    const t = out[0] as { priceFactor: number; addItems: string[]; removeItems: string[] };
    expect(t.priceFactor).toBe(1.25);
    expect(t.removeItems).toEqual([shop0[0]]);
    applyTweaks(out);
    expect(bertil().priceFactor).toBe(1.25);
    expect(bertil().shop).not.toContain(shop0[0]);
    for (const i of t.addItems) expect(bertil().shop).toContain(i);
    // en ny justering erstatter varelisterne (ingen stakning), og prisfaktor 1 nulstiller
    applyTweaks(buildTweaks([{ target: "npc", id: "bertil", priceFactor: 1, addItems: [], removeItems: [] }]));
    expect(bertil().priceFactor).toBeUndefined();
    expect(bertil().shop).toEqual(shop0);
  });
  it("en NPC uden butik kan ikke få priser eller varer, og butikken kan ikke tømmes", () => {
    const warns: string[] = [];
    expect(buildTweaks([{ target: "npc", id: "ingrid", priceFactor: 1.2 }], (m) => warns.push(m))).toEqual([]);
    expect(warns).toHaveLength(1);
    const all = [...bertil().shop!];
    expect(buildTweaks([{ target: "npc", id: "bertil", removeItems: all.slice(0, 3), greeting: "Hej." }])[0]).not.toHaveProperty("removeItems", all);
  });
});

describe("kreative questbelønninger", () => {
  it("klassebelønning, anseelse og egne episke genstande; for høje eller uegnede fjernes", () => {
    const { batch, warnings } = buildGmBatch(
      {
        items: [
          { key: "sverd", name: "Kapellets sværd", base: "steel_sword", level: 5, rarity: "rare", stats: { power: 9 } },
          { key: "stav", name: "Kapellets stav", base: "wand", level: 5, rarity: "rare", stats: { int: 6 } },
          { key: "krone", name: "Kronen", base: "steel_sword", level: 14, rarity: "epic", stats: { power: 30 } },
        ],
        quests: [
          {
            key: "kapel",
            name: "Kapellets vagt",
            giver: "ingrid",
            level: 4,
            kill: { monster: "skeleton_warrior", count: 3 },
            rewards: { xp: 50, gold: 10, items: [{ id: "krone" }], classItem: { knight: "sverd", mage: "stav", rogue: "sverd", barbarian: "findes_ikke", ukendt: "sverd" }, factions: { hedevogterne: 999, lindevang: -20, fredlose: 0 } },
          },
        ],
      },
      31,
    );
    const q = batch.content.quests[0]!;
    expect(q.rewards.items).toBeUndefined(); // kronen er niveau 14: for høj til en quest på niveau 4
    expect(q.rewards.classItem).toEqual({ knight: "gm31_sverd", mage: "gm31_stav" }); // sværdet er kun til riddere; resten er ugyldigt
    expect(q.rewards.factions).toEqual({ hedevogterne: 150, lindevang: -20, fredlose: 0 });
    expect(warnings.some((w) => w.includes("for høj"))).toBe(true);
    expect(warnings.some((w) => w.includes("kan ikke bruges"))).toBe(true);
  });
});

describe("valg mellem belønninger og questtråde", () => {
  it("et valg skal have mindst to gyldige genstande; en quest kan følge efter en anden (også i samme svar)", () => {
    const { batch, warnings } = buildGmBatch(
      {
        items: [
          { key: "klinge", name: "A", base: "steel_sword", level: 4, rarity: "rare", stats: { power: 9 } },
          { key: "stav", name: "B", base: "wand", level: 4, rarity: "rare", stats: { int: 5 } },
        ],
        quests: [
          { key: "foerste", name: "Første", giver: "ingrid", level: 2, kill: { monster: "skeleton_warrior", count: 2 }, rewards: { choose: ["klinge", "stav", "findes_ikke"] } },
          { key: "anden", name: "Anden", giver: "gunnar", level: 1, after: "foerste", kill: { monster: "skeleton_warrior", count: 2 }, rewards: { choose: ["klinge"] } },
        ],
      },
      41,
    );
    const [first, second] = batch.content.quests;
    expect(first!.rewards.choose).toEqual(["gm41_klinge", "gm41_stav"]);
    expect(second!.rewards.choose).toBeUndefined();
    expect(warnings.some((w) => w.includes("mindst to"))).toBe(true);
    expect(second!.requires).toBe("gm41_q_foerste");
    expect(second!.level).toBeGreaterThanOrEqual(first!.level); // en tråd bliver aldrig lettere
  });

  it("en tråd kan fortsætte en eksisterende quest, men ikke en ukendt, og ikke i det uendelige", () => {
    const one = (after: string) => buildGmBatch({ quests: [{ key: "ny", name: "Ny", giver: "ingrid", level: 5, after, kill: { monster: "skeleton_warrior", count: 2 } }] }, 42);
    expect(one("dark_magic").batch.content.quests[0]!.requires).toBe("dark_magic");
    const bad = one("findes_ikke");
    expect(bad.batch.content.quests[0]!.requires).toBeUndefined();
    expect(bad.warnings.some((w) => w.includes("tråd"))).toBe(true);
  });
});

describe("quest-mål: aflever, tal med, besøg", () => {
  const base = { name: "Ny", giver: "ingrid", level: 3, summary: "s", offer: "o", progress: "p", complete: "c" };

  it("tager mod flere mål, og fjerner dem, der ikke kan lade sig gøre", () => {
    const { batch, warnings } = buildGmBatch(
      {
        relics: [{ key: "sigil", name: "Askesigil", description: "Kold.", icon: "crystal" }, { key: "x", name: "For kort nøgle" }],
        monsters: [{ key: "askevogter", name: "Askevogter", template: "skeleton_warrior", level: 6, near: spawnId, loot: { items: [{ id: "sigil", chance: 1 }] } }],
        quests: [
          {
            ...base,
            key: "traad",
            objectives: [
              { type: "collect", item: "sigil", count: 99 },
              { type: "talk", npc: "gunnar", text: "Sig det til smeden." },
              { type: "talk", npc: "ingrid", text: "Til sig selv" },
              { type: "collect", item: "potion", count: 2 },
              { type: "visit", near: spawnId, label: "Lejren", radius: 99 },
              { type: "kill", monster: "skeleton_warrior" },
            ],
          },
          { ...base, key: "tom", objectives: [{ type: "talk", npc: "findes_ikke", text: "?" }] },
        ],
      },
      51,
    );
    expect(batch.content.items.find((i) => i.id === "gm51_r_sigil")).toMatchObject({ kind: "junk", icon: "crystal", stack: 20 });
    expect(batch.content.items).toHaveLength(1);
    const q = batch.content.quests;
    expect(q).toHaveLength(1);
    // Højst tre mål; "potion" kan ikke samles (ikke en samleting), og Ingrid kan ikke tale med sig selv.
    expect(q[0]!.objectives).toEqual([
      { type: "collect", item: "gm51_r_sigil", count: 8 },
      { type: "talk", npc: "gunnar", text: "Sig det til smeden.", count: 1 },
      { type: "visit", zone: SPAWNS[spawnId]!.zone, x: expect.any(Number), z: expect.any(Number), radius: 20, label: "Lejren", count: 1 },
    ]);
    expect(warnings.some((w) => w.includes("tal med") || w.includes("anden kendt NPC"))).toBe(true);
  });

  it("en samleting, som ingen taber, afvises", () => {
    const { batch } = buildGmBatch(
      { relics: [{ key: "ensom", name: "Ensom ting", icon: "bone" }], quests: [{ ...base, key: "q", objectives: [{ type: "collect", item: "ensom" }] }] },
      52,
    );
    expect(batch.content.quests).toHaveLength(0);
  });
});

describe("spilmesterens loft på niveau 25", () => {
  const monster = (template: string, level: number) =>
    buildGmBatch({ monsters: [{ key: "vogter", name: "Vogter", template, level, near: spawnId }] }, 40).batch.content.monsters[0]!;

  it("skaber til niveau 25, men ikke højere", () => {
    expect(monster("frost_bear", 25).level).toBe(25);
    expect(monster("frost_bear", 40).level).toBe(25);
  });

  it("enhver skabelon bliver på niveau 25 en almindelig fjende, og styrken falder aldrig med niveauet", () => {
    for (const t of Object.values(MONSTERS).filter((m) => !m.elite && !m.rare && !m.kind.startsWith("gm"))) {
      const [low, mid, high] = [14, 20, 25].map((l) => monster(t.kind, l));
      // Vagter og udsendinge har meget liv i forvejen og beholder det.
      expect(high!.maxHp, t.kind).toBeLessThanOrEqual(Math.max(2000, t.maxHp));
      expect(high!.damage[1] / t.attackInterval, t.kind).toBeLessThan(75);
      expect(high!.maxHp, t.kind).toBeGreaterThanOrEqual(mid!.maxHp);
      expect(mid!.maxHp, t.kind).toBeGreaterThanOrEqual(low!.maxHp);
    }
  }, 20_000); // hver skabelon bygges tre gange; på CI tager det over 5 sekunder

  it("en episk genstand på niveau 25 er højst en tredjedel over den bedste håndlavede", () => {
    const WEIGHT: Record<string, number> = { power: 1, armor: 1, health: 0.15 };
    const best = Math.max(...Object.values(ITEMS).filter((i) => i.kind === "equipment" && i.level <= 25 && !i.id.startsWith("gm")).map((i) => Object.entries(i.stats ?? {}).reduce((s, [k, v]) => s + v * (WEIGHT[k] ?? 1.5), 0)));
    expect(itemBudget(25, "epic")).toBeGreaterThan(best);
    expect(itemBudget(25, "epic")).toBeLessThan(best * 1.34);
    expect(itemBudget(14, "epic")).toBeCloseTo((4 + 2.2 * 14) * 2.4); // op til 14 er alt som før
  });
});
