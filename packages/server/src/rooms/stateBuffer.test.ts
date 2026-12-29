import { Encoder } from "@colyseus/schema";
import { MAX_PLAYERS_PER_ZONE, NO_ATTRIBUTES, ZONES, ZonePhysics, ZoneState, emptyQuestLog, loadRapier, starterInventory } from "@onlinerpg/shared";
import { afterEach, expect, it, vi } from "vitest";
import { ZoneWorld } from "../game/ZoneWorld";
import "./ZoneRoom"; // sætter Encoder.BUFFER_SIZE

afterEach(() => vi.restoreAllMocks());

it("Dalen om natten med fuldt hus kan være i bufferen uden 'buffer overflow'", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const state = new ZoneState({ zoneId: "valley" });
  const encoder = new Encoder(state);
  const none = () => {};
  const world = new ZoneWorld(new ZonePhysics(await loadRapier(), ZONES.valley), state, {
    combat: none, xp: none, announce: none, inventory: none, loot: none, received: none, notice: none,
    cast: none, chat: none, quests: none, attributes: none, factions: none, transfer: none,
  });
  // Midnat: nattens væsner er fremme, så der er flest i zonen.
  world.days = () => 100;
  for (let i = 0; i < 60; i++) world.tick();
  for (let i = 0; i < MAX_PLAYERS_PER_ZONE; i++) {
    world.addPlayer(`spiller-${i}`, { name: `Spillernavn ${i}`, model: "knight", level: 20, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null }, null);
  }

  const bytes = encoder.encodeAll().length;
  expect(state.monsters.size).toBeGreaterThan(300);
  expect(bytes).toBeGreaterThan(16 * 1024); // standarden, der ikke slog til
  expect(bytes).toBeLessThan(Encoder.BUFFER_SIZE);
  expect(warn.mock.calls.flat().join("\n")).not.toContain("buffer overflow");
}, 60_000);
