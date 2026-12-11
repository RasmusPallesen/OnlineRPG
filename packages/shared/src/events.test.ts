import { describe, expect, it } from "vitest";
import { EVENT_MAX_BONUS, EVENT_MAX_TOTAL_BONUS, eventModifiers, publicEvents, sanitizeEvents, type ActiveEvent } from "./events";
import { buildGmBatch } from "./generated";
import { SPAWNS } from "./content";

const near = Object.values(SPAWNS).find((s) => s.enabled && s.zone === "start")!.id;

const ev = (over: Partial<ActiveEvent> = {}): ActiveEvent => ({
  id: "gm1_ev_a", name: "Belejring", description: "", zone: "start", x: 0, z: 0, minutes: 30, xpBonus: 0.2, goldBonus: 0.1,
  startNews: "s", endNews: "e", spawn: null, startsAt: 1000, endsAt: 2000, ...over,
});

describe("begivenheder", () => {
  it("faktorer lægges sammen i zonen, har et loft og ophører, når tiden er gået", () => {
    expect(eventModifiers([ev()], "start", 1500)).toEqual({ xp: 1.2, gold: 1.1 });
    expect(eventModifiers([ev()], "crypt", 1500)).toEqual({ xp: 1, gold: 1 });
    expect(eventModifiers([ev()], "start", 2000)).toEqual({ xp: 1, gold: 1 });
    const two = eventModifiers([ev({ xpBonus: 0.5 }), ev({ id: "b", xpBonus: 0.5 })], "start", 1500);
    expect(two.xp).toBe(1 + EVENT_MAX_TOTAL_BONUS);
  });

  it("det gemte renses, og spillerne ser ikke stedet", () => {
    expect(sanitizeEvents("x")).toEqual([]);
    expect(sanitizeEvents([{ id: 5 }, { id: "a", zone: "ingen", startsAt: 1, endsAt: 2, x: 0, z: 0 }])).toEqual([]);
    const ok = sanitizeEvents([{ ...ev(), xpBonus: 9 }]);
    expect(ok[0]!.xpBonus).toBe(EVENT_MAX_BONUS);
    const pub = publicEvents([ev()], 1000)[0]!;
    expect(pub).toMatchObject({ name: "Belejring", left: 1 });
    expect(pub).not.toHaveProperty("x");
  });

  it("buildGmBatch: begivenheden begrænses (varighed, bonus, bølge) og kræver et kendt sted", () => {
    const { batch, warnings } = buildGmBatch(
      { events: [{ key: "belejring", name: "Belejringen", near, minutes: 9999, xpBonus: 5, goldBonus: -1, wave: { monster: "skeleton_warrior", count: 99 } }, { key: "b2", near, name: "to" }] },
      3,
    );
    expect(batch.events).toHaveLength(1); // højst én pr. kald
    const e = batch.events![0]!;
    expect(e.id).toBe("gm3_ev_belejring");
    expect(e.minutes).toBe(120);
    expect(e.xpBonus).toBe(EVENT_MAX_BONUS);
    expect(e.goldBonus).toBe(0);
    expect(e.spawn!.members[0]).toEqual({ kind: "skeleton_warrior", count: 6 });
    expect(warnings).toEqual([]);

    const bad = buildGmBatch({ events: [{ key: "x1", near: "findes_ikke", name: "N" }] }, 3);
    expect(bad.batch.events).toBeUndefined();
    // Elite- og sjældne monstre må ikke være bølge; begivenheden består (uden bølge).
    const elite = buildGmBatch({ events: [{ key: "x2", near, name: "N", wave: { monster: "skeleton_king", count: 2 } }] }, 3);
    expect(elite.batch.events![0]!.spawn).toBeNull();
    expect(elite.warnings.join(" ")).toContain("bølge");
  });
});
