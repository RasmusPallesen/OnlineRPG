import { beforeAll, describe, expect, it } from "vitest";
import { SIM_DT, ZONES, ZonePhysics, ZoneState, factionsAtWar, emptyWorldState, loadRapier, type CombatEvent, type SpawnRow } from "@onlinerpg/shared";
import { MemoryStore } from "../data/memoryStore";
import { WorldService, chooseWorldSession } from "./WorldService";
import { setWorldTally } from "./worldTally";
import { ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  physics = new ZonePhysics(await loadRapier(), ZONES.start);
});

const row = (id: string, x: number, kind: string, count = 1): SpawnRow => ({
  id, zone: "start", x, z: 46, radius: 1, mode: "fixed", members: [{ kind, count }], max: count, jitter: 0, enabled: true,
});

async function world(rows: SpawnRow[]) {
  const store = new MemoryStore();
  const svc = await WorldService.open(store, await chooseWorldSession(store, "new"));
  setWorldTally(svc);
  const combat: CombatEvent[] = [];
  const xp: unknown[] = [];
  const w = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "start" }),
    {
      combat: (e: CombatEvent) => combat.push(e), xp: (...a: unknown[]) => xp.push(a), announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, notice: () => {},
      cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
    },
    rows,
  );
  const seconds = (s: number) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) w.tick();
  };
  return { w, svc, combat, xp, seconds };
}

describe("fraktionskrig mellem monstre", () => {
  it("regel: kun fraktioner, der hører til hvert sit hus, og hvis forhold er under -50", () => {
    const s = emptyWorldState();
    expect(factionsAtWar("kryptens_dode", "askefyrstens_horde", s)).toBe(true); // vampyrkult mod drageorden (-70)
    expect(factionsAtWar("kryptens_dode", "kryptens_dode", s)).toBe(false);
    expect(factionsAtWar("kryptens_dode", "lindevang", s)).toBe(false); // ingen hus
    s.relations["drageordenen|vampyrkulten"] = 0;
    expect(factionsAtWar("kryptens_dode", "askefyrstens_horde", s)).toBe(false);
  });

  it("fjendtlige monstre slås, den ene dør, og ingen får erfaring eller bytte", async () => {
    // To krigere ved siden af hinanden: Kryptens døde mod Askefyrstens horde.
    const t = await world([row("a", 0, "skeleton_warrior"), row("b", 6, "skeleton_knight")]);
    const kinds = () => [...t.w.monstersById.values()].map((m) => `${m.def.kind}:${m.alive ? "i live" : "død"}`);
    expect(kinds()).toEqual(["skeleton_warrior:i live", "skeleton_knight:i live"]);
    t.seconds(120);
    expect(t.combat.some((e) => e.a === "attack" && e.k === "damage")).toBe(true);
    const dead = [...t.w.monstersById.values()].filter((m) => !m.alive).length + t.combat.filter((e) => e.kill).length;
    expect(dead).toBeGreaterThan(0);
    // Kampen sker mellem monstre: ingen spillere, ingen erfaring.
    expect(t.xp).toEqual([]);
    expect(t.combat.every((e) => e.s.startsWith("mob:") && e.t.startsWith("mob:"))).toBe(true);
  });

  it("monstre af samme fraktion eller i fred slår ikke hinanden", async () => {
    const same = await world([row("a", 0, "skeleton_warrior"), row("b", 6, "skeleton_minion")]);
    same.seconds(60);
    expect(same.combat).toEqual([]);

    const peace = await world([row("a", 0, "skeleton_warrior"), row("b", 6, "skeleton_knight")]);
    peace.svc.state.relations["drageordenen|vampyrkulten"] = 20;
    peace.seconds(60);
    expect(peace.combat).toEqual([]);
  });

  it("er et monster for langt væk, mærker det intet", async () => {
    const far = await world([row("a", -60, "skeleton_warrior"), row("b", 60, "skeleton_knight")]);
    far.seconds(30);
    expect(far.combat).toEqual([]);
  });
});
