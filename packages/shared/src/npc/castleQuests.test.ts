import { describe, expect, it } from "vitest";
import { MONSTERS } from "../combat/monsters";
import { LOOT_TABLES } from "../items/loot";
import { ITEMS } from "../items/items";
import { CASTLE_FLOORS } from "../world/castle";
import { NavGrid } from "../world/navgrid";
import { ZONES } from "../world/zones";
import { NPCS } from "./npcs";
import { QUESTS } from "./quests";

const castle = ZONES.castle_ground;
const nav = new NavGrid(castle.layout(), castle);
const npcs = Object.values(NPCS).filter((n) => n.zone === "castle_ground");
// Aksels "Ebbes spor" (niveau 20) hører til fangekælderen (dungeonQuests.test.ts).
const quests = Object.values(QUESTS).filter((q) => NPCS[q.giver]?.zone === "castle_ground" && q.level < 20);
const campKinds = new Set(castle.camps.flatMap((c) => c.monsters));
const dropsFrom = (item: string) => [...campKinds].filter((k) => LOOT_TABLES[k]?.entries.some((e) => e.items.includes(item)));

describe("slottets NPC'er og quests (stueetagen)", () => {
  it("der er NPC'er i Portbygningen, de står frit og indendørs, og de har quests", () => {
    expect(npcs.length).toBeGreaterThanOrEqual(2);
    const gatehouse = CASTLE_FLOORS.ground.rooms.find((r) => r.id === "ground_gatehouse")!;
    for (const n of npcs) {
      expect(n.faction, n.id).toBe("hedevogterne");
      expect(n.x, n.id).toBeGreaterThan(gatehouse.x0);
      expect(n.x, n.id).toBeLessThan(gatehouse.x1);
      expect(n.z, n.id).toBeGreaterThan(gatehouse.z0);
      expect(n.z, n.id).toBeLessThan(gatehouse.z1);
      expect(nav.isBlocked(n.x, n.z), `${n.id} står frit`).toBe(false);
      expect(quests.some((q) => q.giver === n.id), `${n.id} har en quest`).toBe(true);
    }
  });

  it("hver quest kan klares: målene findes i slottet, og niveauet passer til fjenderne", () => {
    expect(quests.length).toBeGreaterThanOrEqual(6);
    for (const q of quests) {
      expect(q.level, q.id).toBeGreaterThanOrEqual(12);
      expect(q.level, q.id).toBeLessThanOrEqual(16);
      if (q.requires) expect(QUESTS[q.requires], `${q.id} kræver ${q.requires}`).toBeDefined();
      for (const o of q.objectives) {
        if (o.type === "kill") expect(campKinds.has(o.monster), `${q.id}: ${o.monster} står i en lejr`).toBe(true);
        if (o.type === "collect") expect(dropsFrom(o.item).length, `${q.id}: ${o.item} falder fra en lejr-fjende`).toBeGreaterThan(0);
        if (o.type === "visit") {
          expect(o.zone).toBe("castle_ground");
          expect(nav.isBlocked(o.x, o.z), `${q.id}: ${o.label} er frit`).toBe(false);
        }
      }
      for (const id of q.rewards.choose ?? []) expect(ITEMS[id], `${q.id}: ${id}`).toBeDefined();
      expect(q.rewards.choose === undefined || (q.rewards.choose.length >= 2 && q.rewards.choose.length <= 4), q.id).toBe(true);
    }
  });

  it("antallene kan nås: der er nok fjender i lejrene til hvert drabsmål", () => {
    for (const q of quests) {
      for (const o of q.objectives) {
        if (o.type !== "kill") continue;
        const stand = castle.camps.reduce((n, c) => n + c.monsters.filter((m) => m === o.monster).length, 0);
        expect(stand, `${q.id}: ${o.monster}`).toBeGreaterThanOrEqual(Math.min(o.count, 2));
        expect(MONSTERS[o.monster]!.faction).toBe("vampyrhoffet");
      }
    }
  });
});
