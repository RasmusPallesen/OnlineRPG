import { describe, expect, it } from "vitest";
import { FLODDAL_EVENTS, dayName, solarPhase } from "@onlinerpg/shared";
import { MemoryStore } from "../data/memoryStore";
import { TownEvents } from "./TownEvents";
import { WorldService, chooseWorldSession } from "./WorldService";
import type { PlayerSpot } from "./gmBus";

const MIN = 60_000;
/** Et tidspunkt (verdens døgn), hvor det er dag eller nat. */
const at = (night: boolean) => {
  for (let d = 100; d < 101; d += 0.01) if ((dayName(solarPhase(d)) === "nat") === night) return d;
  throw new Error("fandt ikke tidspunktet");
};

async function setup(level: number, night = false, zone = "valley") {
  const store = new MemoryStore();
  const world = await WorldService.open(store, await chooseWorldSession(store, "continue"));
  const clock = { now: 1_000_000_000_000 };
  const players = [{ zone, level }] as unknown as PlayerSpot[];
  return { world, clock, players, events: new TownEvents(world, () => players, () => at(night), () => 0, () => clock.now) };
}

describe("Floddals faste begivenheder", () => {
  it("vælger efter spillernes niveau og tiden på døgnet", async () => {
    const ids = async (level: number, night: boolean) => (await setup(level, night)).events.candidates().map((e) => e.event.id);
    expect(await ids(1, false)).toEqual(["floddal_rottesvaerm"]);
    expect(await ids(8, false)).toEqual(["floddal_bjoernen", "klanslag_vejen"]);
    expect(await ids(8, true)).toEqual(["floddal_de_doede", "floddal_lygtedans", "klanslag_vejen"]);
    expect((await setup(3, false, "start")).events.candidates()).toEqual([]);
  });

  it("holder pause, gentager sig ikke og skriver ikke i dagbogen", async () => {
    const { world, clock, events } = await setup(4);
    const log = JSON.stringify(world.state.log);
    expect(events.tick()).toBeNull();
    clock.now += 3 * MIN;
    const first = events.tick();
    expect(first?.zone).toBe("valley");
    clock.now += MIN;
    expect(events.tick()).toBeNull();
    clock.now = first!.endsAt + 9 * MIN;
    world.tick(clock.now);
    expect(events.tick()).toBeNull();
    clock.now += 2 * MIN;
    const second = events.tick();
    expect(second).not.toBeNull();
    expect(second!.id).not.toBe(first!.id);
    expect(JSON.stringify(world.state.log)).toBe(log);
    expect(FLODDAL_EVENTS.every((e) => e.event.routine)).toBe(true);
  });

  it("går på skift mellem niveautrinnene, også når de fleste er på ét af dem", async () => {
    const { world, clock, players, events } = await setup(2);
    for (let i = 0; i < 6; i++) players.push({ zone: "valley", level: 2 } as PlayerSpot);
    players.push({ zone: "valley", level: 13 } as PlayerSpot);
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      clock.now += 40 * MIN;
      world.tick(clock.now);
      seen.push(events.tick()!.id);
    }
    expect(seen).toContain("floddal_rottesvaerm");
    expect(seen.some((id) => id.startsWith("ork_") || id.startsWith("klanslag_"))).toBe(true);
  });
});
