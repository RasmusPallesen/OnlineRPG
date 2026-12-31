import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SPAWNS, ITEMS, PLACES, NPCS } from "@onlinerpg/shared";
import { MemoryStore } from "../data/memoryStore";
import { GameMaster, GM_DAILY_CAP, GM_DEFAULTS, extractJson, isGmAdmin, loadGeneratedContent } from "./GameMaster";
import { BIBLE_MAX_CHARS, loadBible } from "./gmBible";
import { onGmApplied, onGmUndone, onlineSnapshot, registerPlayerProbe, type PlayerSpot } from "./gmBus";
import { WorldService, chooseWorldSession } from "./WorldService";

const spawnId = Object.values(SPAWNS).find((s) => s.enabled && s.zone === "start")!.id;

async function setup(answer: string | (() => Promise<string>), minGapMs = 0, spots: PlayerSpot[] = [], killDelayMs = 0) {
  const clock = { now: Date.now() };
  const store = new MemoryStore();
  const world = await WorldService.open(store, await chooseWorldSession(store, "new"));
  const prompts: string[] = [];
  const systems: string[] = [];
  const gm = new GameMaster(
    store,
    world,
    () => ({ count: spots.length || 2, maxLevel: 6, avgLevel: 5, players: spots }),
    async (prompt, system) => {
      prompts.push(prompt);
      systems.push(system);
      return typeof answer === "string" ? answer : answer();
    },
    { ...GM_DEFAULTS, minGapMs, killDelayMs, now: () => clock.now },
  );
  return { store, world, gm, prompts, systems, clock };
}

describe("spilmesteren", () => {
  it("finder JSON i svar med kodeblok og tekst omkring", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Her er det: {"a":2} tak')).toEqual({ a: 2 });
    expect(extractJson("ingen json")).toBeUndefined();
    expect(extractJson("[1,2]")).toBeUndefined();
  });

  it("anvender et gyldigt svar: forhold, dagbog, indhold, gemmer og giver zonerne besked", async () => {
    const t = await setup(
      JSON.stringify({
        news: ["Et rygte fra heden."],
        relations: [{ a: "drageordenen", b: "lysets_kamp", delta: -8 }],
        items: [{ key: "natklinge", name: "Natklinge", base: "steel_sword", level: 5, rarity: "uncommon", stats: { power: 8 } }],
        monsters: [{ key: "natvogter", name: "Natvogter", template: "skeleton_warrior", level: 5, near: spawnId, count: 2 }],
      }),
    );
    const heard: string[][] = [];
    const off = onGmApplied((ev) => heard.push([...ev.news, ...ev.content.spawns.map((s) => s.id)]));
    const before = t.world.state.relations["drageordenen|lysets_kamp"]!;
    const r = await t.gm.run("manual", "raspal");
    off();
    expect(r.ok).toBe(true);
    expect(r.lines.join("\n")).toContain("Nyt monster: Natvogter");
    expect(t.world.state.relations["drageordenen|lysets_kamp"]).toBe(before - 8);
    expect(t.world.state.log.map((e) => e.text).join("|")).toContain("Et rygte fra heden.");
    expect(heard).toEqual([["Et rygte fra heden.", `gm${t.world.session.id}_natvogter`]]);
    expect(ITEMS[`gm${t.world.session.id}_natklinge`]).toBeDefined();

    // Gemt pr. session og kan indlæses igen (nu uden at ændre noget, da alt allerede er registreret).
    const runs = await t.store.listGmRuns();
    expect(runs).toHaveLength(1);
    expect(runs[0]!.sessionId).toBe(t.world.session.id);
    const loaded = await loadGeneratedContent(t.store, t.world.session.id);
    expect(loaded.items).toBe(1);
    expect(loaded.content.monsters.map((m) => m.name)).toEqual(["Natvogter"]);
    // En anden session ser ikke monstrene, men genstandene er der stadig.
    const other = await loadGeneratedContent(t.store, t.world.session.id + 1);
    expect(other.content.monsters).toEqual([]);
    expect(other.items).toBe(1);
  });

  it("rapporten viser dagbog, kald og hvor det skabte monster står", async () => {
    const t = await setup(
      JSON.stringify({
        news: ["Et rygte fra heden."],
        monsters: [{ key: "natvogter", name: "Natvogter", template: "skeleton_warrior", level: 5, near: spawnId, count: 2 }],
      }),
    );
    await t.gm.run("manual", "raspal");
    const rep = await t.gm.report();
    expect(rep.session).toBe(t.world.session.id);
    expect(rep.log.map((e) => e.text).join("|")).toContain("Et rygte fra heden.");
    expect(rep.runs).toHaveLength(1);
    expect(rep.runs[0]!.reason).toBe("manual:raspal");
    expect(rep.runs[0]!.monsters[0]).toMatchObject({ name: "Natvogter", level: 5 });
    expect(rep.runs[0]!.monsters[0]!.place).toMatch(/^Lindevang: /);
    expect(rep.places).toHaveLength(1);
    expect(rep.places[0]).toMatchObject({ name: "Natvogter", zone: "start", count: 2 });
    expect(rep.places[0]!.place).not.toBe("");
    // Kvitteringen i chatten siger også, hvor monsteret står.
    const again = await setup(JSON.stringify({ monsters: [{ key: "kviksolv", name: "Kviksolv", template: "skeleton_warrior", level: 4, near: spawnId }] }));
    expect((await again.gm.run("manual")).lines.join("\n")).toMatch(/Nyt monster: Kviksolv \(niveau 4\) – Lindevang: /);
  });

  it("prompten indeholder kun tal, ids og kataloget (ingen spillernavne)", async () => {
    const t = await setup("{}");
    await t.gm.run("manual");
    const p = t.prompts[0]!;
    expect(p).toContain('"playersOnline":2');
    expect(p).toContain("skeleton_warrior");
    expect(p).toContain(spawnId);
    expect(p).not.toContain("raspal");
  });

  it("ugyldigt svar eller fejl ændrer intet, og kald holder pause og kører ikke samtidigt", async () => {
    const bad = await setup("det her er ikke json");
    expect((await bad.gm.run("manual")).ok).toBe(false);
    expect(await bad.store.listGmRuns()).toEqual([]);

    const fail = await setup(async () => {
      throw new Error("login udløbet");
    });
    expect((await fail.gm.run("manual")).lines.join(" ")).toContain("login udløbet");

    const empty = await setup("{}", 60_000);
    const first = await empty.gm.run("manual");
    expect(first.lines[0]).toContain("ændrede ingenting");
    expect((await empty.gm.run("manual")).lines[0]).toContain("hviler");
    expect(await empty.store.listGmRuns()).toEqual([]);

    let release: (v: string) => void = () => {};
    const slow = await setup(() => new Promise<string>((res) => (release = res)));
    const running = slow.gm.run("manual");
    expect((await slow.gm.run("manual")).lines[0]).toContain("allerede i gang");
    await new Promise((r) => setTimeout(r, 20)); // prompten bygges asynkront; vent til kaldet er i gang
    release("{}");
    await running;
  });

  it("tæller spillere fra zonerne", () => {
    const off = registerPlayerProbe(() => [{ zone: "start", level: 3, x: 0, z: 0 }, { zone: "start", level: 7, x: 5, z: 5 }]);
    const snap = onlineSnapshot();
    off();
    expect(snap).toMatchObject({ count: 2, maxLevel: 7, avgLevel: 5 });
  });
});

describe("GM-konti", () => {
  it("standard er raspal, og listen kan sættes (store og små bogstaver er ligegyldige)", () => {
    expect(isGmAdmin("raspal", undefined)).toBe(true);
    expect(isGmAdmin("Raspal", undefined)).toBe(true);
    expect(isGmAdmin("andre", undefined)).toBe(false);
    expect(isGmAdmin("anna", "raspal, Anna")).toBe(true);
    expect(isGmAdmin("raspal", "anna")).toBe(false);
  });
});

describe("bibel og hukommelse", () => {
  it("bibelen læses fra .md-filer i rækkefølge, og mangler den, er den tom", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bible-"));
    fs.writeFileSync(path.join(dir, "02-b.md"), "Anden");
    fs.writeFileSync(path.join(dir, "01-a.md"), "Første");
    fs.writeFileSync(path.join(dir, "noter.txt"), "ikke med");
    const text = loadBible([dir]);
    expect(text.indexOf("Første")).toBeLessThan(text.indexOf("Anden"));
    expect(text).not.toContain("ikke med");
    expect(loadBible([path.join(dir, "findes-ikke")])).toBe("");
    fs.writeFileSync(path.join(dir, "03-stor.md"), "x".repeat(BIBLE_MAX_CHARS * 2));
    expect(loadBible([dir]).length).toBeLessThanOrEqual(BIBLE_MAX_CHARS);
    fs.rmSync(dir, { recursive: true });
  });

  it("den medfølgende bibel findes og er på dansk", () => {
    const text = loadBible([path.resolve(__dirname, "../../gm")]);
    expect(text).toContain("Lindevang");
    expect(text).toContain("Drageordenen");
    expect(text.length).toBeGreaterThan(2000);
  });

  it("huskelisten gemmes, vises i næste prompt sammen med de seneste kald, og kan erstattes", async () => {
    const t = await setup(JSON.stringify({ news: ["Første rygte."], notes: ["Ordenen samler riddere ved gravhøjen.", "Lavet sælger i det skjulte."] }), 0);
    await t.gm.run("manual");
    expect(t.world.notes.map((n) => n.text)).toEqual(["Ordenen samler riddere ved gravhøjen.", "Lavet sælger i det skjulte."]);
    expect(t.prompts[0]).toContain('"notes":[]');
    await t.gm.run("manual");
    // Andet kald ser både noterne og det første kald.
    expect(t.prompts[1]).toContain("Ordenen samler riddere");
    expect(t.prompts[1]).toContain("Første rygte.");
    expect(t.systems[1]).toContain("# BIBLE");
    expect((await t.gm.report()).notes).toHaveLength(2);
    const view = (await t.gm.report()).runs[0]!;
    expect(view.notes).toHaveLength(2);
  });

  it("uden notes-feltet beholdes huskelisten; en tom liste rydder den", async () => {
    const t = await setup(JSON.stringify({ news: ["Intet nyt."] }), 0);
    t.world.setNotes([{ text: "Gammel plan.", kind: "plan" }]);
    await t.gm.run("manual");
    expect(t.world.notes.map((n) => n.text)).toEqual(["Gammel plan."]);
    const clear = await setup(JSON.stringify({ notes: [] }), 0);
    clear.world.setNotes([{ text: "Gammel plan.", kind: "plan" }]);
    const r = await clear.gm.run("manual");
    expect(clear.world.notes).toEqual([]);
    expect(r.lines.join(" ")).toContain("huskeliste");
  });
});

describe("begivenheder fra spilmesteren", () => {
  const answer = (key: string) =>
    JSON.stringify({ events: [{ key, name: `Belejring ${key}`, near: spawnId, minutes: 40, startNews: `Start ${key}`, endNews: `Slut ${key}`, xpBonus: 0.2, wave: { monster: "skeleton_warrior", count: 2 } }] });

  it("en begivenhed sættes i gang, meldes til zonerne, vises i rapporten og næste prompt – og højst to ad gangen", async () => {
    let n = 0;
    const t = await setup(() => Promise.resolve(answer(`e${n++}`)), 0);
    const heard: Array<{ news: string[]; events: string[] }> = [];
    const off = onGmApplied((ev) => heard.push({ news: ev.news, events: (ev.events ?? []).map((e) => e.id) }));
    const r1 = await t.gm.run("manual");
    off();
    expect(r1.lines.join("\n")).toMatch(/Begivenhed: Belejring e0 \(40 min\) – Lindevang: .*bølge: 2× /);
    expect(heard[0]!.news).toContain("Start e0");
    expect(heard[0]!.events).toHaveLength(1);
    expect(t.world.activeEvents()).toHaveLength(1);
    expect(t.world.state.log.map((l) => l.text)).toContain("Start e0");

    const rep = await t.gm.report();
    expect(rep.events[0]).toMatchObject({ name: "Belejring e0", xpBonus: 0.2 });
    expect(rep.events[0]!.wave).toContain("2×");
    expect(rep.runs[0]!.events[0]).toMatchObject({ name: "Belejring e0", minutes: 40 });

    await t.gm.run("manual");
    expect(t.prompts[1]).toContain("activeEvents");
    expect(t.prompts[1]).toContain("Belejring e0");
    expect(t.world.activeEvents()).toHaveLength(2);

    const r3 = await t.gm.run("manual");
    expect(t.world.activeEvents()).toHaveLength(2);
    expect(r3.lines.join(" ")).toContain("sprunget over");
  });
});

describe("fraktionskamp via begivenhed", () => {
  it("en bølge af fjendtlig fraktion ved en lejr melder, hvem der kæmper mod hvem", async () => {
    const t = await setup(
      JSON.stringify({ events: [{ key: "ordenen", name: "Ordenen marcherer", near: "start_gravhøj", minutes: 30, wave: { monster: "skeleton_knight", count: 2 } }] }),
    );
    const r = await t.gm.run("manual");
    expect(r.lines.join("\n")).toContain("Kamp ventes: Askefyrstens horde mod Kryptens døde");
    expect(t.prompts[0]).toContain("factionsAtWar");
    expect(t.prompts[0]).toContain("kryptens_dode");

    const calm = await setup(
      JSON.stringify({ events: [{ key: "dode", name: "De døde samles", near: "start_gravhøj", minutes: 30, wave: { monster: "skeleton_minion", count: 2 } }] }),
    );
    expect((await calm.gm.run("manual")).lines.join("\n")).not.toContain("Kamp ventes");
  });

  it("noter har type og udløb: udløbne forsvinder, et overskredet løfte bliver", async () => {
    const t = await setup(JSON.stringify({ notes: [{ text: "Ravnen kommer.", kind: "hemmelighed", days: 3 }, { text: "Jeg lovede en belønning.", kind: "løfte", days: 1 }, "Løs tråd."] }), 0);
    await t.gm.run("manual");
    expect(t.world.notes.map((n) => n.kind)).toEqual(["hemmelighed", "løfte", "tråd"]);
    expect(t.world.notes[0]!.until).toBeGreaterThan(Date.now());
    const later = Date.now() + 5 * 86_400_000;
    expect(t.world.pruneNotes(later)).toBe(1);
    expect(t.world.notes.map((n) => n.text)).toEqual(["Jeg lovede en belønning.", "Løs tråd."]);
    await t.gm.run("manual");
    expect(t.prompts[1]).toContain('"kind":"tråd"');
    const view = (await t.gm.report()).notes;
    expect(view.map((n) => n.kind)).toContain("løfte");
  });

  it("fortællebuer: starter i kapitel 1, rykker højst ét kapitel pr. kald og afsluttes", async () => {
    const arc = (chapter: number, extra: object = {}) => JSON.stringify({ arcs: [{ key: "nekromanten", title: "Nekromantens rejse", chapters: 3, chapter, summary: `Kapitel ${chapter}.`, next: "Mere.", ...extra }] });
    let answer = arc(3);
    const t = await setup(() => Promise.resolve(answer), 0);
    await t.gm.run("manual");
    expect(t.world.arcs[0]).toMatchObject({ id: "nekromanten", chapter: 1, done: false }); // en ny bue starter altid i kapitel 1
    answer = arc(3);
    await t.gm.run("manual");
    expect(t.world.arcs[0]!.chapter).toBe(2); // højst ét skridt
    answer = arc(1);
    await t.gm.run("manual");
    expect(t.world.arcs[0]!.chapter).toBe(2); // aldrig tilbage
    expect(t.prompts[2]).toContain("Nekromantens rejse");
    answer = arc(3, { done: true });
    const r = await t.gm.run("manual");
    expect(t.world.arcs[0]).toMatchObject({ chapter: 3, done: true });
    expect(r.lines.join(" ")).toContain("afsluttet");
    // en afsluttet bue ændres ikke
    answer = arc(3, { summary: "Ændret." });
    await t.gm.run("manual");
    expect(t.world.arcs[0]!.summary).not.toBe("Ændret.");
    expect((await t.gm.report()).arcs[0]).toMatchObject({ title: "Nekromantens rejse", done: true });
  });

  it("højst tre buer kører samtidig", async () => {
    const t = await setup(JSON.stringify({ arcs: [{ key: "a1", title: "A", chapters: 2, chapter: 1, summary: "x" }, { key: "a2", title: "B", chapters: 2, chapter: 1, summary: "x" }] }), 0);
    await t.gm.run("manual");
    t.world.applyArcs([{ id: "a3", title: "C", chapters: 2, chapter: 1, summary: "x", next: "", done: false }]);
    const warned: string[] = [];
    t.world.applyArcs([{ id: "a4", title: "D", chapters: 2, chapter: 1, summary: "x", next: "", done: false }], (m) => warned.push(m));
    expect(t.world.arcs.map((a) => a.id)).toEqual(["a1", "a2", "a3"]);
    expect(warned).toHaveLength(1);
  });

  it("spilmesteren ser spillerne som tal og steder (aldrig navne), også døde og færdige quests", async () => {
    const spots: PlayerSpot[] = [{ zone: "start", level: 3, x: 0, z: 0 }, { zone: "start", level: 6, x: 4, z: 4 }, { zone: "crypt", level: 9, x: 0, z: 0 }];
    const t = await setup("{}", 0, spots);
    t.world.death("start", 10, 10);
    t.world.death("start", 10, 10);
    t.world.quest("rotter_i_kaelderen");
    await t.gm.run("manual");
    const ctx = JSON.parse(t.prompts[0]!.slice(t.prompts[0]!.indexOf("{"))) as { players: { online: number; byZone: Array<{ count: number }>; levelBands: Record<string, number>; deaths: Array<{ count: number }>; questsDone: unknown[] } };
    expect(ctx.players.online).toBe(3);
    expect(ctx.players.byZone.map((z) => z.count).sort()).toEqual([1, 2]);
    expect(ctx.players.levelBands).toEqual({ "1-4": 1, "5-8": 1, "9-12": 1 });
    expect(ctx.players.deaths[0]!.count).toBe(2);
    expect(ctx.players.questsDone).toHaveLength(1);
    await t.gm.run("manual"); // tællingen er nulstillet
    const ctx2 = JSON.parse(t.prompts[1]!.slice(t.prompts[1]!.indexOf("{"))) as { players: { deaths: unknown[] } };
    expect(ctx2.players.deaths).toEqual([]);
  });

  it("døgnloftet: over loftet droppes det skabte, men nyheder bliver", async () => {
    const t = await setup(
      JSON.stringify({ news: ["Et rygte."], monsters: [{ key: "natvogter", name: "Natvogter", template: "skeleton_warrior", level: 5, near: spawnId, count: 1 }] }),
      0,
    );
    await t.store.saveGmRun(t.world.session.id, "timer", { content: { monsters: Array.from({ length: GM_DAILY_CAP }, () => ({})) } });
    const r = await t.gm.run("manual");
    expect(r.lines.join(" ")).toContain("Døgnloftet");
    expect(t.world.state.log.map((e) => e.text).join("|")).toContain("Et rygte.");
    const runs = await t.store.listGmRuns();
    expect((runs[1]!.content as { content: { monsters: unknown[] } }).content.monsters).toEqual([]);
    expect(t.prompts[0]).toContain('"remaining":0');
  });

  it("fortryd tager kaldets monstre, steder og NPC'er ud og frigiver døgnloftet", async () => {
    const t = await setup(
      JSON.stringify({
        places: [{ key: "kapel", name: "Det falske kapel", kind: "shrine", near: spawnId }],
        npcs: [{ key: "skriver", name: "Aldrik", title: "Skriver", model: "mage", near: "kapel", greeting: "Hej." }],
        monsters: [{ key: "vagt", name: "Vagt", template: "skeleton_warrior", level: 4, near: "kapel", count: 1 }],
        notes: ["Behold mig."],
      }),
      0,
    );
    const sid = t.world.session.id;
    const undone: string[][] = [];
    const off = onGmUndone((e) => undone.push(e.spawnIds));
    await t.gm.run("manual");
    expect(PLACES[`gm${sid}_p_kapel`]).toBeDefined();
    expect(NPCS[`gm${sid}_n_skriver`]).toBeDefined();
    expect(SPAWNS[`gm${sid}_vagt`]).toBeDefined();
    const runId = (await t.store.listGmRuns())[0]!.id;
    expect(await t.gm.undo(999, "raspal")).toContain("findes ikke");
    expect(await t.gm.undo(runId, "raspal")).toContain("fortrudt");
    off();
    expect(PLACES[`gm${sid}_p_kapel`]).toBeUndefined();
    expect(NPCS[`gm${sid}_n_skriver`]).toBeUndefined();
    expect(SPAWNS[`gm${sid}_vagt`]).toBeUndefined();
    expect(undone).toEqual([[`gm${sid}_vagt`]]);
    expect(await t.gm.undo(runId, "raspal")).toContain("allerede");
    expect(t.world.notes).toHaveLength(1); // noter røres ikke
    const rep = await t.gm.report();
    expect(rep.budget.used).toBe(0);
    expect(rep.runs[0]!.undone).toBe(true);
    expect(rep.landmarks).toEqual([]);
    // et genstart springer det fortrudte over
    const loaded = await loadGeneratedContent(t.store, sid);
    expect(loaded.content.monsters).toEqual([]);
  });

  it("noter og buer kan slettes fra G-skærmen", async () => {
    const t = await setup(JSON.stringify({ notes: ["a", "b"], arcs: [{ key: "bue", title: "En bue", chapters: 2, chapter: 1, summary: "x" }] }), 0);
    await t.gm.run("manual");
    expect(await t.gm.deleteNote(0)).toContain("slettet");
    expect(t.world.notes.map((n) => n.text)).toEqual(["b"]);
    expect(await t.gm.deleteNote(5)).toBe("");
    expect(await t.gm.deleteArc(0)).toContain("slettet");
    expect(t.world.arcs).toEqual([]);
  });

  it("forecast vises i rapporten og i næste prompt; to tekst-kald i træk giver en opfordring til at skabe noget", async () => {
    const t = await setup(JSON.stringify({ news: ["Der siges, at ridderne samles."], forecast: "Næste kald: ridderlejr ved gravhøjen." }), 0);
    await t.gm.run("manual");
    expect(t.prompts[0]).toContain('"callsInARowWithOnlyRumours":0');
    await t.gm.run("manual");
    expect(t.prompts[1]).toContain("promisedNext");
    expect(t.prompts[1]).toContain("ridderlejr ved gravhøjen");
    expect(t.prompts[1]).toContain('"callsInARowWithOnlyRumours":1');
    await t.gm.run("manual");
    expect(t.prompts[2]).toContain('"callsInARowWithOnlyRumours":2');
    expect(t.prompts[2]).toContain("Make something players can find");
    expect((await t.gm.report()).runs[0]!.forecast).toContain("ridderlejr");
  });

  const spot = (level: number, zone = "valley"): PlayerSpot => ({ zone, level, x: 0, z: 0 });
  const MIN = 60_000;

  it("vigtige drab samles til næste kald; et af spilmesterens egne monstre må fremskynde det, højst en gang i timen", async () => {
    // Ét niveautrin: et kald i timen, og før tid tidligst efter 30 minutter.
    const t = await setup(JSON.stringify({ news: ["Ridderens fald mærkes."] }), 0, [spot(5)], 2 * MIN);
    const at = async (minutes: number) => {
      t.clock.now = start + minutes * MIN;
      await t.gm.tick();
      return t.prompts.length;
    };
    const start = t.clock.now;
    t.gm.start();
    try {
      t.world.notableKill("Den navnløse ridder", "start", 0, 0, 2);
      expect(t.world.state.log.at(-1)!.text).toContain("2 spillere");
      expect(await at(59)).toBe(0);
      expect(await at(60)).toBe(1);
      expect(t.prompts[0]).toContain("Den navnløse ridder");
      expect((await t.store.listGmRuns()).at(-1)!.reason).toBe("timer");
      t.world.notableKill("Natvogter", "valley", 0, 0, 1, true);
      expect(await at(63)).toBe(1);
      expect(await at(90)).toBe(2);
      expect((await t.store.listGmRuns()).at(-1)!.reason).toBe("kill");
      t.world.notableKill("Natvogter", "valley", 0, 0, 1, true);
      expect(await at(125)).toBe(2);
      expect(await at(150)).toBe(3);
    } finally {
      t.gm.stop();
    }
  });

  it("flere niveautrin giver flere kald, men aldrig flere end to i timen, uanset antallet af spillere", async () => {
    const calls = async (spots: PlayerSpot[]) => {
      const t = await setup("{}", 0, spots, 0);
      const start = t.clock.now;
      t.gm.start();
      for (let m = 0; m <= 240; m++) {
        t.clock.now = start + m * MIN;
        await t.gm.tick();
      }
      t.gm.stop();
      return t.prompts.length;
    };
    expect(await calls([spot(3)])).toBe(4);
    expect(await calls(Array.from({ length: 20 }, () => spot(3)))).toBe(4);
    expect(await calls([spot(3), spot(7)])).toBe(6);
    expect(await calls(Array.from({ length: 40 }, (_, i) => spot(1 + (i % 16))))).toBe(8);
  });

  it("kalder ikke, når døgnets ting er brugt, eller lige når den første spiller logger på", async () => {
    const spots: PlayerSpot[] = [];
    const t = await setup("{}", 0, spots, 0);
    (t.gm as unknown as { online: () => unknown }).online = () => ({ count: spots.length, maxLevel: 0, avgLevel: 0, players: spots });
    const start = t.clock.now;
    t.gm.start();
    t.clock.now = start + 300 * MIN;
    await t.gm.tick();
    spots.push(spot(3));
    t.clock.now += MIN;
    await t.gm.tick();
    expect(t.prompts).toHaveLength(0);
    await t.store.saveGmRun(t.world.session.id, "timer", { content: { monsters: Array.from({ length: GM_DAILY_CAP }, () => ({})) } });
    t.clock.now += 300 * MIN;
    await t.gm.tick();
    t.gm.stop();
    expect(t.prompts).toHaveLength(0);
  });

  it("kaldene går på skift mellem niveautrinnene, og kataloget følger med", async () => {
    // 5 på 1-4, 6 på 5-8, 5 på 9-12 og 4 på 13-16.
    const spots = Array.from({ length: 20 }, (_, i) => spot(1 + Math.round((i * 14) / 19)));
    const t = await setup(JSON.stringify({ news: ["Et rygte."] }), 0, spots);
    const ctx = (i: number) => JSON.parse(t.prompts[i]!.slice(t.prompts[i]!.indexOf("{"))) as { focus: Array<{ zone: string; makeLevels: number[] }>; limits: { thisCall: number }; catalog: { spawns: object; monsters: Record<string, string[]> }; worldInfo: { otherZones: unknown[] } };
    await t.gm.run("manual");
    await t.gm.run("manual");
    const seen = [ctx(0), ctx(1)].flatMap((c) => c.focus.map((f) => f.makeLevels.join("-")));
    expect(new Set(seen).size).toBe(4);
    expect(ctx(0).limits.thisCall).toBe(4);
    expect(Object.keys(ctx(0).catalog.spawns)).toEqual(["valley"]);
    expect(ctx(0).worldInfo.otherZones.length).toBeGreaterThan(2);
    const levels = Object.values(ctx(0).catalog.monsters).flat().map((m) => Number(m.split(", ").at(-1)));
    expect(Math.max(...levels)).toBeLessThan(20);
    expect(t.prompts[0]!.length).toBeLessThan(40_000);
    expect((await t.gm.report()).runs[0]!.focus![0]).toMatch(/^Dalen niv\. \d+-\d+$/);
  });

  it("for mange ting i ét svar: de første beholdes, og questen mister kun de genstande, der ikke var plads til", async () => {
    const item = (key: string) => ({ key, name: key, base: "steel_sword", level: 4, rarity: "uncommon" });
    const t = await setup(
      JSON.stringify({
        monsters: [{ key: "vagt", name: "Vagt", template: "skeleton_warrior", level: 4, near: spawnId }, { key: "spejder", name: "Spejder", template: "skeleton_warrior", level: 4, near: spawnId }],
        items: ["en", "to", "tre"].map(item),
        npcs: [{ key: "skriver", name: "Aldrik", title: "Skriver", model: "mage", near: spawnId, greeting: "Hej." }],
        quests: [{ key: "opgave", name: "Opgave", giver: "skriver", level: 4, objectives: [{ type: "kill", monster: "vagt", count: 2 }], rewards: { xp: 10, gold: 1, choose: ["en", "to"] } }],
      }),
    );
    const r = await t.gm.run("manual");
    expect(r.lines.join("\n")).toContain("Loftet for kaldet er 4 ting: 3 af 7");
    const { content } = (await t.store.listGmRuns())[0]!.content as { content: { monsters: unknown[]; npcs: unknown[]; items: unknown[]; quests: Array<{ rewards: object }> } };
    expect([content.monsters.length, content.quests.length, content.npcs.length, content.items.length]).toEqual([2, 1, 1, 0]);
    expect(content.quests[0]!.rewards).not.toHaveProperty("choose");
  });
});
