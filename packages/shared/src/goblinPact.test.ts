import { describe, expect, it } from "vitest";
import { MONSTERS } from "./combat/monsters";
import { monstersHostile } from "./combat/hostility";
import {
  PACT_FRIEND, QUEST_SHIFT, THREAT_AFTER_PACT, THREAT_START, attacksOnSight, emptyGoblinState, inTruce, killShift, sanitizeGoblinState, shiftGoblins,
} from "./goblinPact";
import { emptyWorldState, sanitizeWorldState } from "./houses";
import { QUESTS } from "./npc/quests";

const m = (kind: string) => MONSTERS[kind]!;
const war = emptyWorldState();
const pact = { ...emptyWorldState(), goblins: { ...emptyGoblinState(), pact: 100 } };

describe("goblinernes fælles trussel", () => {
  it("fortæller om trinnene én gang, slutter pagten ved 100 og begynder forfra, når den er brudt", () => {
    const s = emptyGoblinState();
    expect(s.threat).toBe(THREAT_START);
    expect(shiftGoblins(s, 25)).toBe("stage1");
    expect(shiftGoblins(s, -10)).toBeNull();
    expect(shiftGoblins(s, 10)).toBeNull();
    expect(shiftGoblins(s, 30)).toBe("stage2");
    expect(shiftGoblins(s, -60)).toBe("calm");
    expect(shiftGoblins(s, 200)).toBe("pact");
    expect(s).toMatchObject({ pact: 100, pacts: 1 });
    expect(shiftGoblins(s, -99)).toBeNull();
    expect(shiftGoblins(s, -1)).toBe("broken");
    expect(s).toMatchObject({ pact: null, stage: 0, threat: THREAT_AFTER_PACT });
  });

  it("drab på Barnas holder truslen nede, og drab på Humbai driver den op; under pagten slider begge på den", () => {
    expect(killShift(m("barnas_warrior"), false)).toBeLessThan(killShift(m("goblin"), false));
    expect(killShift(m("humbai_spear"), false)).toBeGreaterThan(0);
    for (const k of ["goblin_raider", "humbai_spear", "barnas_chief"]) expect(killShift(m(k), true)).toBeLessThan(0);
    expect(killShift(m("barnas_chief"), true)).toBeLessThan(killShift(m("barnas_tollmaster"), true));
    expect(killShift(m("orc_warrior"), true)).toBeGreaterThan(0);
    for (const k of ["grey_wolf", "orc_warrior"]) expect(killShift(m(k), false)).toBe(0);
    for (const id of Object.keys(QUEST_SHIFT)) expect(QUESTS[id], id).toBeDefined();
  });

  it("Barnas og Humbai slås, til pagten er sluttet; så slås de sammen mod orkerne", () => {
    const pair = (a: string, b: string, state: typeof war) => monstersHostile(m(a), m(b), state);
    expect(pair("goblin_raider", "humbai_spear", war)).toBe(true);
    expect(pair("goblin_raider", "humbai_spear", pact)).toBe(false);
    expect(monstersHostile(m("goblin_raider"), m("humbai_spear"), null)).toBe(true);
    for (const g of ["goblin_raider", "humbai_spear"]) {
      expect(pair(g, "orc_warrior", war)).toBe(false);
      expect(pair(g, "orc_warrior", pact)).toBe(true);
    }
    // Våbenhvilen: Karavanepladsens vagter og orkerne lader hinanden være, men ikke Jernborgens folk.
    expect(pair("caravan_guard", "orc_warrior", war)).toBe(true);
    expect(pair("caravan_guard", "orc_warrior", pact)).toBe(false);
    expect(pair("caravan_guard", "goblin_raider", pact)).toBe(true);
    expect(pair("caravan_guard", "orc_ironguard", pact)).toBe(true);
    expect(inTruce(m("orc_lieutenant"), pact)).toBe(false);
  });

  it("Humbai lader fremmede være i fredstid og kun venner under pagten; orkerne angriber ikke spillere", () => {
    expect(attacksOnSight(m("humbai_spear"), 0, war)).toBe(false);
    expect(attacksOnSight(m("humbai_spear"), -200, war)).toBe(true);
    expect(attacksOnSight(m("humbai_spear"), 0, pact)).toBe(true);
    expect(attacksOnSight(m("humbai_spear"), PACT_FRIEND, pact)).toBe(false);
    expect(attacksOnSight(m("humbai_leader"), 0, pact)).toBe(false);
    expect(attacksOnSight(m("orc_warrior"), -1000, war)).toBe(true);
    expect(attacksOnSight(m("orc_warrior"), -1000, pact)).toBe(false);
    expect(attacksOnSight(m("goblin_raider"), -1000, pact)).toBe(true);
  });

  it("en gemt tilstand læses, og en gammel uden goblinerne får startværdien", () => {
    expect(sanitizeWorldState({}).goblins).toEqual(emptyGoblinState());
    expect(sanitizeWorldState(JSON.parse(JSON.stringify(pact))).goblins).toEqual(pact.goblins);
    expect(sanitizeGoblinState({ threat: 900, pact: -4, stage: 7 })).toMatchObject({ threat: 100, pact: null, stage: 0 });
  });
});
