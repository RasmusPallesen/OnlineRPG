import { beforeAll, describe, expect, it } from "vitest";
import {
  NO_ATTRIBUTES,
  NPCS,
  ZONES,
  ZonePhysics,
  ZoneState,
  emptyQuestLog,
  loadRapier,
  starterInventory,
  type CombatEvent,
} from "@onlinerpg/shared";
import { MemoryStore } from "../data/memoryStore";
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
  inv.gold = gold;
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
  it("det første valg er gratis, et skifte koster guld og omdømme", async () => {
    const t = await setup("ser_vigdis", 1000);
    expect(t.zone.houseAction("p", { npc: "ser_vigdis", op: "join" })).toContain("Drageordenen");
    expect(t.player.house.house).toBe("drageordenen");
    expect(t.player.inventory.gold).toBe(1000);

    // Mortimer står et andet sted: gå derhen.
    const m = NPCS.mortimer!;
    t.player.body.setPosition(m.x, ZONES.start.height(m.x, m.z), m.z + 2);
    t.player.house.rep.drageordenen = 300;
    expect(t.zone.houseAction("p", { npc: "mortimer", op: "join" })).toContain("Vampyrfyrstens kult");
    expect(t.player.house.house).toBe("vampyrkulten");
    expect(t.player.inventory.gold).toBe(1000 - 200);
    expect(t.player.house.rep.drageordenen).toBe(100);
    // Omdømmet bevares, når man forlader et hus.
    expect(t.zone.houseAction("p", { npc: "mortimer", op: "leave" })).toContain("forladt");
    expect(t.player.house.house).toBe("");
    expect(t.player.house.rep.drageordenen).toBe(100);
  });

  it("for lidt guld, for langt væk og dårligt omdømme afviser skiftet", async () => {
    const t = await setup("ser_vigdis", 10);
    t.zone.houseAction("p", { npc: "ser_vigdis", op: "join" });
    const m = NPCS.mortimer!;
    t.player.body.setPosition(m.x, ZONES.start.height(m.x, m.z), m.z + 2);
    expect(t.zone.houseAction("p", { npc: "mortimer", op: "join" })).toContain("mangler guld");
    t.player.inventory.gold = 500;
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
