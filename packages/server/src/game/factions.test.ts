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
  type ZoneId,
} from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

let rapier: Awaited<ReturnType<typeof loadRapier>>;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  rapier = await loadRapier();
});

function setup(zone: ZoneId, npc: string) {
  const notices: string[] = [];
  const chat: Array<{ text: string; topic?: string }> = [];
  const world = new ZoneWorld(
    new ZonePhysics(rapier, ZONES[zone]),
    new ZoneState({ zoneId: zone }),
    {
      combat: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {},
      notice: (_id, t) => notices.push(t), cast: () => {}, chat: (_ids, text, topic) => chat.push({ text, topic }), quests: () => {}, attributes: () => {}, factions: () => {},
      transfer: () => {},
    },
    [],
  );
  const n = NPCS[npc]!;
  const player = world.addPlayer(
    "p",
    { name: "p", model: "knight", level: 10, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null },
    { x: n.x, y: ZONES[zone].height(n.x, n.z), z: n.z + 2, rotY: 0 },
  );
  return { world, notices, chat, player };
}

describe("fraktioner og Hedevogterne", () => {
  it("quests kan kræve anseelse, og dårlig anseelse får NPC'en til at vende sig bort", () => {
    const t = setup("wastes", "sigrun");
    t.world.questAction("p", { op: "accept", q: "nekromantens_krystaller", npc: "sigrun" });
    expect(t.player.quests.active.nekromantens_krystaller).toBeUndefined();

    t.player.standings.hedevogterne = 150;
    t.world.questAction("p", { op: "accept", q: "nekromantens_krystaller", npc: "sigrun" });
    expect(t.player.quests.active.nekromantens_krystaller).toBeDefined();

    t.player.standings.hedevogterne = -800;
    t.notices.length = 0;
    t.world.questAction("p", { op: "abandon", q: "nekromantens_krystaller", npc: "sigrun" });
    t.world.questAction("p", { op: "accept", q: "snigskytterne", npc: "rolf" });
    expect(t.player.quests.active.snigskytterne).toBeUndefined();
  });

  it("en NPC fra en anden zone kan ikke tales med", () => {
    const t = setup("start", "ingrid");
    t.notices.length = 0;
    t.world.questAction("p", { op: "accept", q: "skeleton_plague", npc: "hedda" });
    expect(t.notices.join(" ")).toContain("Det kan du ikke");
  });

  it("en afleveret quest giver anseelse", () => {
    const t = setup("wastes", "hedda");
    t.world.questAction("p", { op: "accept", q: "hedevagt", npc: "hedda" });
    expect(t.player.quests.active.hedevagt).toBeDefined();
    const before = t.player.standings.hedevogterne;
    t.player.quests.active.hedevagt = [6];
    t.world.questAction("p", { op: "turnIn", q: "hedevagt", npc: "hedda" });
    expect(t.player.quests.done.has("hedevagt")).toBe(true);
    expect(t.player.standings.hedevogterne).toBe(before + 150);
    // Linjen har emnet "faction", så chatvinduerne kan filtrere på den.
    expect(t.chat.filter((c) => c.text.includes("anseelse")).map((c) => c.topic)).toEqual(["faction"]);
  });
});
