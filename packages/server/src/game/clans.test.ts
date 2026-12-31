import { beforeAll, describe, expect, it } from "vitest";
import {
  CLAN_EVENTS, NO_ATTRIBUTES, PATROL_PLACES, PATROL_SPAWNS, SIM_DT, ZONES, ZonePhysics, ZoneState, clansFight, defaultContent, emptyQuestLog, emptyWorldState, goblinSite, loadRapier, starterInventory,
  type CombatEvent, type SpawnRow, type TacticEvent,
} from "@onlinerpg/shared";
import { MemoryStore } from "../data/memoryStore";
import { WorldService } from "./WorldService";
import { setWorldTally } from "./worldTally";
import { ZoneWorld } from "./ZoneWorld";

let valley: ZonePhysics;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  valley = new ZonePhysics(await loadRapier(), ZONES.valley);
});

/** Dalen med de givne rækker og en usynlig tilskuer. Svarer med antal slag mellem klanerne i hvert halve minut. */
function watch(rows: readonly SpawnRow[], x: number, z: number, minutes: number) {
  const combat: CombatEvent[] = [];
  const cries: string[] = [];
  const none = () => {};
  const w = new ZoneWorld(valley, new ZoneState({ zoneId: "valley" }), {
    combat: (e: CombatEvent) => combat.push(e), xp: none, announce: none, inventory: none, loot: none, received: none, notice: none, cast: none, chat: none, quests: none, attributes: none,
    factions: none, transfer: none, tactic: (e: TacticEvent) => e.p === "threat" && cries.push(e.text ?? ""),
  }, rows);
  const p = w.addPlayer("p", { name: "p", model: "knight", level: 20, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null }, null);
  p.state.invisible = true;
  p.body.setPosition(x, valley.heightAt(x, z) + 0.05, z);
  const halves: number[] = [];
  for (let h = 0; h < minutes * 2; h++) {
    let hits = 0;
    for (let i = 0; i < Math.round(30 / SIM_DT); i++) {
      w.tick();
      for (const e of combat.splice(0)) {
        const [a, b] = [w.monstersById.get(e.s), w.monstersById.get(e.t)];
        if (e.k === "damage" && a && b && clansFight(a.def, b.def)) hits++;
      }
    }
    halves.push(hits);
  }
  return { halves, cries };
}
const rows = defaultContent().spawns;

describe("goblinklanerne slås (6.165)", () => {
  it("i grænselandet er der kamp næsten hele tiden", () => {
    const { x, z } = goblinSite("tingstenen");
    const { halves, cries } = watch(rows.filter((r) => r.id.startsWith("valley_goblin_graensen")), x, z - 45, 5);
    expect(halves[0]).toBeGreaterThan(0);
    expect(halves.filter((n) => n > 0).length).toBeGreaterThanOrEqual(8);
    expect(cries.length).toBeGreaterThan(0);
  }, 60_000);

  it("på en omstridt rute støder patruljerne sammen igen og igen", () => {
    for (const p of PATROL_PLACES.filter((q) => q.barnas && q.humbai)) {
      const own = PATROL_SPAWNS.filter((r) => r.id.startsWith(`valley_gobpat_${p.id}_`));
      const { halves } = watch(own, p.x, p.z, 4);
      expect(halves.some((n) => n > 0), p.id).toBe(true);
    }
  }, 120_000);

  it("under pagten holder de fred med hinanden", () => {
    const world = new WorldService(new MemoryStore(), { id: 1, label: "Prøve", createdAt: 0 } as never, emptyWorldState());
    world.state.goblins.pact = 90;
    setWorldTally(world);
    const { x, z } = goblinSite("tingstenen");
    const { halves } = watch(rows.filter((r) => r.id.startsWith("valley_goblin_graensen")), x, z - 45, 1);
    setWorldTally(null);
    expect(halves).toEqual([0, 0]);
  }, 30_000);

  it("i klanslagene går de løs med det samme", () => {
    for (const { event } of CLAN_EVENTS) {
      const { halves } = watch([event.spawn!], event.x, event.z - 40, 1);
      expect(halves[0], event.id).toBeGreaterThan(0);
    }
  }, 60_000);
});
