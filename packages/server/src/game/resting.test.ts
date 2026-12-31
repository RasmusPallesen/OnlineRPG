import { beforeAll, describe, expect, it } from "vitest";
import { NO_ATTRIBUTES, ZONES, ZonePhysics, ZoneState, emptyQuestLog, loadRapier, starterInventory } from "@onlinerpg/shared";
import { REST_CALM, ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  physics = new ZonePhysics(await loadRapier(), ZONES.valley);
});

/** Én rotte ved Floddal og en spiller `away` meter fra den. */
function scene(away: number) {
  const none = () => {};
  const w = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "valley" }),
    {
      combat: none, xp: none, announce: none, inventory: none, loot: none, received: none, notice: none,
      cast: none, chat: none, quests: none, attributes: none, factions: none, transfer: none,
    },
    [{ kind: "field_rat", x: 1711, z: -217, rotY: 0 }],
  );
  const p = w.addPlayer("p", { name: "p", model: "knight", level: 20, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null }, null);
  const x = 1711 + away;
  p.body.setPosition(x, physics.heightAt(x, -217), -217);
  const rat = [...w.monstersById.values()][0]!;
  let updates = 0;
  const update = rat.update.bind(rat);
  rat.update = (...args) => {
    updates++;
    update(...args);
  };
  return { w, rat, updates: () => updates };
}

describe("monstre i en stor zone hviler, når ingen er i nærheden", () => {
  it("et fredeligt monster regnes kun, når en spiller er inden for REST_CALM", () => {
    const near = scene(REST_CALM - 10);
    near.w.tick();
    expect(near.updates()).toBe(1);
    const far = scene(REST_CALM + 10);
    far.rat.state.locomotion = "walk";
    far.w.tick();
    expect(far.updates()).toBe(0);
    // Klienten kan stadig se det: det må ikke gå på stedet.
    expect(far.rat.state.locomotion).toBe("idle");
  });

  it("et monster på flugt regnes, så længe det kan ses", () => {
    const t = scene(REST_CALM + 60);
    Object.defineProperty(t.rat, "busy", { get: () => true });
    t.w.tick();
    expect(t.updates()).toBe(1);
  });
});
