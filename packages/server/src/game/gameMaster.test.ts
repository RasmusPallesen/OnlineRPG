import { describe, expect, it } from "vitest";
import { SPAWNS, ITEMS } from "@onlinerpg/shared";
import { MemoryStore } from "../data/memoryStore";
import { GameMaster, GM_DEFAULTS, extractJson, isGmAdmin, loadGeneratedContent } from "./GameMaster";
import { onGmApplied, onlineSnapshot, registerPlayerProbe } from "./gmBus";
import { WorldService, chooseWorldSession } from "./WorldService";

const spawnId = Object.values(SPAWNS).find((s) => s.enabled && s.zone === "start")!.id;

async function setup(answer: string | (() => Promise<string>), minGapMs = 0) {
  const store = new MemoryStore();
  const world = await WorldService.open(store, await chooseWorldSession(store, "new"));
  const prompts: string[] = [];
  const gm = new GameMaster(
    store,
    world,
    () => ({ count: 2, maxLevel: 6, avgLevel: 5 }),
    async (prompt) => {
      prompts.push(prompt);
      return typeof answer === "string" ? answer : answer();
    },
    { ...GM_DEFAULTS, minGapMs },
  );
  return { store, world, gm, prompts };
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
    expect(p).toContain('"maxLevel":6');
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
    release("{}");
    await running;
  });

  it("tæller spillere fra zonerne", () => {
    const off = registerPlayerProbe(() => [3, 7]);
    const snap = onlineSnapshot();
    off();
    expect(snap).toEqual({ count: 2, maxLevel: 7, avgLevel: 5 });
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
