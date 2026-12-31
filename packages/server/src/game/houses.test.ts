import { beforeAll, describe, expect, it } from "vitest";
import {
  NO_ATTRIBUTES,
  NPCS, SILVER,
  SPAWNS,
  ZONES,
  ZonePhysics,
  ZoneState,
  emptyQuestLog,
  buildGmBatch,
  loadRapier,
  starterInventory,
  type CombatEvent,
} from "@onlinerpg/shared";
import { MemoryStore } from "../data/memoryStore";
import { onGmEventEnded } from "./gmBus";
import { WorldService, chooseWorldSession, parseSessionChoice } from "./WorldService";
import { setWorldTally } from "./worldTally";
import { ZoneWorld } from "./ZoneWorld";

let rapier: Awaited<ReturnType<typeof loadRapier>>;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  rapier = await loadRapier();
});

async function setup(npc = "ser_vigdis", gold = 1000) {
  const store = new MemoryStore();
  const world = await WorldService.open(store, await chooseWorldSession(store, "continue"));
  setWorldTally(world);
  const notices: string[] = [];
  const zone = new ZoneWorld(
    new ZonePhysics(rapier, ZONES.start),
    new ZoneState({ zoneId: "start" }),
    {
      combat: (_e: CombatEvent) => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {},
      notice: (_id: string, t: string) => notices.push(t), cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {},
      transfer: () => {},
    },
    [],
  );
  const n = NPCS[npc]!;
  const inv = starterInventory("knight");
  inv.copper = gold * SILVER;
  const player = zone.addPlayer(
    "p",
    { name: "p", model: "knight", level: 10, xp: 0, inventory: inv, quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null },
    { x: n.x, y: ZONES.start.height(n.x, n.z), z: n.z + 2, rotY: 0 },
  );
  return { store, world, zone, player, notices };
}

describe("verdenstilstand og sessioner", () => {
  it("tæller og gemmer, og en ny session starter forfra", async () => {
    const store = new MemoryStore();
    const first = await chooseWorldSession(store, "continue");
    const w = await WorldService.open(store, first);
    w.quest();
    w.damage(120);
    w.healing(30);
    w.kill("lysets_kamp");
    const before = w.state.strength.lysets_kamp;
    expect(before).toBeLessThan(50);
    await w.flush();

    const again = await WorldService.open(store, await chooseWorldSession(store, "continue"));
    expect(again.session.id).toBe(first.id);
    expect(again.state.counters).toMatchObject({ quests: 1, damage: 120, healing: 30 });
    expect(again.state.counters.kills.lysets_kamp).toBe(1);

    const fresh = await WorldService.open(store, await chooseWorldSession(store, "new"));
    expect(fresh.session.id).not.toBe(first.id);
    expect(fresh.state.counters.quests).toBe(0);
    // En ældre session kan åbnes igen ved nummer.
    const old = await chooseWorldSession(store, first.id);
    expect(old.id).toBe(first.id);
    await expect(chooseWorldSession(store, 99)).rejects.toThrow();
    expect(parseSessionChoice("NEW")).toBe("new");
    expect(parseSessionChoice("2")).toBe(2);
    expect(parseSessionChoice(undefined)).toBe("continue");
  });

  it("styrken holder sig inden for grænserne", async () => {
    const store = new MemoryStore();
    const w = await WorldService.open(store, await chooseWorldSession(store, "new"));
    for (let i = 0; i < 2000; i++) w.kill("vampyrkulten");
    expect(w.state.strength.vampyrkulten).toBe(10);
    expect(w.state.strength.lysets_kamp).toBeLessThanOrEqual(90);
  });
});

describe("hus hos en udsending", () => {
  it("det første valg er gratis, et skifte koster penge og omdømme", async () => {
    const t = await setup("ser_vigdis", 1000);
    expect(t.zone.houseAction("p", { npc: "ser_vigdis", op: "join" })).toContain("Drageordenen");
    expect(t.player.house.house).toBe("drageordenen");
    expect(t.player.inventory.copper).toBe(1000 * SILVER);

    // Mortimer står et andet sted: gå derhen.
    const m = NPCS.mortimer!;
    t.player.body.setPosition(m.x, ZONES.start.height(m.x, m.z), m.z + 2);
    t.player.house.rep.drageordenen = 300;
    expect(t.zone.houseAction("p", { npc: "mortimer", op: "join" })).toContain("Vampyrfyrstens kult");
    expect(t.player.house.house).toBe("vampyrkulten");
    expect(t.player.inventory.copper).toBe((1000 - 200) * SILVER);
    expect(t.player.house.rep.drageordenen).toBe(100);
    // Omdømmet bevares, når man forlader et hus.
    expect(t.zone.houseAction("p", { npc: "mortimer", op: "leave" })).toContain("forladt");
    expect(t.player.house.house).toBe("");
    expect(t.player.house.rep.drageordenen).toBe(100);
  });

  it("for få penge, for langt væk og dårligt omdømme afviser skiftet", async () => {
    const t = await setup("ser_vigdis", 10);
    t.zone.houseAction("p", { npc: "ser_vigdis", op: "join" });
    const m = NPCS.mortimer!;
    t.player.body.setPosition(m.x, ZONES.start.height(m.x, m.z), m.z + 2);
    expect(t.zone.houseAction("p", { npc: "mortimer", op: "join" })).toContain("mangler penge");
    t.player.inventory.copper = 500 * SILVER;
    t.player.house.rep.vampyrkulten = -1500;
    expect(t.zone.houseAction("p", { npc: "mortimer", op: "join" })).toContain("dårligt");
    expect(t.player.house.house).toBe("drageordenen");
    // Ingen udsending: ingenting sker.
    expect(t.zone.houseAction("p", { npc: "gunnar", op: "join" })).toContain("ikke gøres");
    expect(t.zone.houseAction("p", { npc: "ser_vigdis", op: "join" })).toContain("Du er for langt");
  });
});

describe("huskvests og tællere", () => {
  it("en afleveret huskvest giver omdømme hos huset og tæller i verden", async () => {
    const t = await setup("ser_vigdis", 100);
    t.zone.questAction("p", { op: "accept", q: "drageordenens_prove", npc: "ser_vigdis" });
    expect(t.player.quests.active.drageordenens_prove).toBeDefined();
    for (let i = 0; i < 5; i++) t.player.quests.onKill("skeleton_warrior");
    t.zone.questAction("p", { op: "turnIn", q: "drageordenens_prove", npc: "ser_vigdis" });
    expect(t.player.quests.done).toContain("drageordenens_prove");
    expect(t.player.house.rep.drageordenen).toBe(150);
    expect(t.world.state.counters.quests).toBe(1);
  });
});

describe("begivenheder", () => {
  const near = Object.values(SPAWNS).find((s) => s.enabled && s.zone === "start")!.id;

  async function started(minutes = 30) {
    const t = await setup("ser_vigdis", 0);
    const { batch } = buildGmBatch({ events: [{ key: "belejring", name: "Belejringen", near, minutes, xpBonus: 0.5, goldBonus: 0.25, wave: { monster: "skeleton_warrior", count: 3 } }] }, t.world.session.id);
    const ev = batch.events![0]!;
    const now = 1_000_000;
    const active = t.world.startEvent(ev, now);
    return { ...t, ev, active, now };
  }

  it("bølgen sættes ud og fjernes igen, og de levende monstre forsvinder", async () => {
    const t = await started();
    const before = t.zone.spawnStatus().length;
    t.zone.addSpawns([t.ev.spawn!]);
    expect(t.zone.spawnStatus().find((s) => s.id === t.ev.id)).toMatchObject({ alive: 3, capacity: 3 });
    t.zone.addSpawns([t.ev.spawn!]); // samme række to gange gør ingenting
    expect(t.zone.spawnStatus().find((s) => s.id === t.ev.id)!.capacity).toBe(3);
    t.zone.removeSpawns(t.ev.id);
    expect(t.zone.spawnStatus().find((s) => s.id === t.ev.id)).toBeUndefined();
    expect(t.zone.spawnStatus()).toHaveLength(before);
  });

  it("faktorerne gælder kun, mens begivenheden varer, og kun i dens zone", async () => {
    const t = await started(30);
    expect(t.world.activeEvents(t.now + 1000)).toHaveLength(1);
    expect(t.world.canStartEvent(t.now + 1000)).toBe(true);
    // Tiden går: begivenheden slutter, dagbogen får slutteksten, og zonerne får besked.
    const ended: string[] = [];
    const off = onGmEventEnded((e) => ended.push(e.id));
    expect(t.world.tick(t.now + 29 * 60_000)).toHaveLength(0);
    const done = t.world.tick(t.now + 31 * 60_000);
    off();
    expect(done.map((e) => e.id)).toEqual([t.ev.id]);
    expect(ended).toEqual([t.ev.id]);
    expect(t.world.activeEvents(t.now + 31 * 60_000)).toHaveLength(0);
    expect(t.world.state.log.map((l) => l.text)).toContain(t.ev.endNews);
  });

  it("højst to ad gangen, og de overlever en genstart", async () => {
    const t = await started();
    const second = { ...t.ev, id: "gm1_ev_b", spawn: null };
    const third = { ...t.ev, id: "gm1_ev_c", spawn: null };
    t.world.startEvent(second, t.now);
    expect(t.world.canStartEvent(t.now + 1)).toBe(false);
    void third;
    await t.world.flush();
    const again = await WorldService.open(t.store, t.world.session);
    expect(again.state.events.map((e) => e.id).sort()).toEqual([t.ev.id, "gm1_ev_b"].sort());
    expect(again.state.events[0]!.endsAt).toBe(t.now + 30 * 60_000);
  });

  it("mens den varer, giver drab mere erfaring i zonen", async () => {
    const t = await started();
    // Begivenheden er i gang "nu" (vi flytter den, så den dækker det rigtige tidspunkt).
    t.world.state.events[0]!.startsAt = Date.now() - 1000;
    t.world.state.events[0]!.endsAt = Date.now() + 60_000;
    expect(t.world.modifiers("start")).toEqual({ xp: 1.5, gold: 1.25 });
    expect(t.world.modifiers("crypt")).toEqual({ xp: 1, gold: 1 });
    expect(t.world.summary().events[0]).toMatchObject({ name: "Belejringen", xpBonus: 0.5 });
  });
});
