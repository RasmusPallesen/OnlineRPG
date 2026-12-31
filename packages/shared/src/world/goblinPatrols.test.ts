import { describe, expect, it } from "vitest";
import { MONSTERS } from "../combat/monsters";
import { NPCS, npcZone } from "../npc/npcs";
import { CLAN_EVENTS } from "./goblinEvents";
import { PATROL_PLACES, PATROL_SPAWNS } from "./goblinPatrols";
import { createNavigation } from "./navgrid";
import { sanitizeTerritory } from "./spawns";
import { FLODDAL, farmDistance, shoreDistance } from "./valley";
import { ZONES } from "./zones";

const nav = createNavigation(ZONES.valley.layout(), ZONES.valley);
const people = Object.values(NPCS).filter((n) => npcZone(n) === "valley");
/** Herfra ser man på Tingstenen i en quest; der må ingen gå forbi og angribe. */
const VIEW = { x: 1150, z: 1455 };

describe("goblinklanernes patruljer (6.166)", () => {
  it("hver patrulje har en rute, og begge klaner går både alene og på de omstridte ruter", () => {
    const wanted = PATROL_PLACES.reduce((n, p) => n + (p.barnas ? 1 : 0) + (p.humbai ? 1 : 0), 0);
    expect(PATROL_SPAWNS.length).toBe(wanted);
    expect(PATROL_PLACES.filter((p) => p.barnas && p.humbai).length).toBeGreaterThanOrEqual(6);
    for (const r of PATROL_SPAWNS) expect(sanitizeTerritory(r.territory), r.id).toEqual(r.territory);
  });

  it("ruterne er frie og tørre og går uden om byen, markerne, folk og udsigten ved Tingstenen", () => {
    const bad: string[] = [];
    for (const r of PATROL_SPAWNS) {
      const route = r.territory!.route;
      const sight = Math.max(...r.members.map((m) => MONSTERS[m.kind]!.aggroRadius));
      route.forEach(([ax, az], i) => {
        const [bx, bz] = route[(i + 1) % route.length]!;
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3));
        for (let k = 0; k < n; k++) {
          const [x, z] = [ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n];
          const where = `${r.id} ${Math.round(x)},${Math.round(z)}`;
          if (nav.isBlocked(x, z)) bad.push(`spærret ${where}`);
          if (shoreDistance(x, z) < 3) bad.push(`vand ${where}`);
          if (farmDistance(x, z) < 60) bad.push(`mark ${where}`);
          if (Math.hypot(x - FLODDAL.x, z - FLODDAL.z) < 600) bad.push(`byen ${where}`);
          if (Math.hypot(x - VIEW.x, z - VIEW.z) < 14 + sight) bad.push(`udsigten ${where}`);
          for (const p of people) if (Math.hypot(x - p.x, z - p.z) < 40) bad.push(`${p.id} ${where}`);
        }
      });
    }
    expect(bad).toEqual([]);
  }, 60_000);

  it("klanslagene ligger på fri grund uden for udsigten", () => {
    for (const { event } of CLAN_EVENTS) {
      expect(nav.isBlocked(event.x, event.z), event.id).toBe(false);
      expect(Math.hypot(event.x - VIEW.x, event.z - VIEW.z), event.id).toBeGreaterThan(40);
    }
  });
});
