import { MONSTERS, PACT_EVENTS, THREAT_START, emptyWorldState } from "@onlinerpg/shared";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryStore } from "../data/memoryStore";
import { TownEvents } from "./TownEvents";
import { WorldService } from "./WorldService";
import { onGmApplied, onGmEventEnded, type PlayerSpot } from "./gmBus";

const player = (level: number, zone = "valley"): PlayerSpot => ({ zone, level, x: 0, z: 0 });
const off: Array<() => void> = [];
afterEach(() => off.splice(0).forEach((f) => f()));
const setup = () => {
  const world = new WorldService(new MemoryStore(), { id: 1, label: "Prøve", createdAt: 0 } as never, emptyWorldState());
  const news: string[] = [];
  off.push(onGmApplied((e) => news.push(...e.news)));
  return { world, news };
};

describe("goblinernes trussel på serveren", () => {
  it("vokser kun, mens nogen i Dalen kan gøre noget ved den", () => {
    const { world } = setup();
    world.goblinTime(10, [player(3), player(20, "start")]);
    expect(world.state.goblins.threat).toBe(THREAT_START);
    world.goblinTime(10, [player(9)]);
    expect(world.state.goblins.threat).toBeGreaterThan(THREAT_START);
    const before = world.state.goblins.threat;
    world.goblinKill(MONSTERS.barnas_warrior!);
    expect(world.state.goblins.threat).toBeLessThan(before);
    world.quest("goblin_heksene");
    expect(world.state.goblins.threat).toBeLessThan(before - 5);
  });

  it("jo flere der jager, jo mindre flytter hvert drab, og den, der holder op, tæller ikke længere", () => {
    const { world } = setup();
    const humbai = MONSTERS.humbai_spear!;
    const step = (who: string[], now: number) => {
      const before = world.state.goblins.threat;
      world.goblinKill(humbai, who, now);
      return world.state.goblins.threat - before;
    };
    const alone = step(["a"], 0);
    expect(step(["a"], 1000)).toBeCloseTo(alone);
    const many = step(["b", "c", "d", "e"], 2000);
    expect(many).toBeCloseTo(alone / 3.4);
    // Fem, der hver fælder en, når stadig længere end én.
    expect(many * 5).toBeGreaterThan(alone);
    expect(step(["a"], 2000 + 11 * 60_000)).toBeCloseTo(alone);
  });

  it("pagten meldes til alle, angrebene begynder med det samme, og de slutter, når den er brudt", () => {
    const { world, news } = setup();
    const at = 1_000_000;
    const events = new TownEvents(world, () => [player(12)], () => 0.5, () => 0.99, () => at);
    expect(events.candidates().some((e) => PACT_EVENTS.includes(e))).toBe(false);
    world.setGoblins("start");
    expect(news.join()).toContain("GOBLINPAGTEN");
    expect(events.candidates().every((e) => PACT_EVENTS.includes(e))).toBe(true);
    const ended: string[] = [];
    off.push(onGmEventEnded((e) => ended.push(e.id)));
    const attack = PACT_EVENTS[1]!.event;
    world.startEvent(attack);
    world.setGoblins("end");
    expect(ended).toEqual([attack.id]);
    expect(world.summary().goblins).toMatchObject({ pact: null, stage: 0 });
    expect(news.join()).toContain("brudt");
  });

  it("begyndere får stadig byens almindelige begivenheder under pagten", () => {
    const { world } = setup();
    world.setGoblins("start");
    const events = new TownEvents(world, () => [player(2)], () => 0.5);
    expect(events.candidates().length).toBeGreaterThan(0);
    expect(events.candidates().some((e) => PACT_EVENTS.includes(e))).toBe(false);
  });
});
