import { describe, expect, it } from "vitest";
import { DEFAULT_QUESTS } from "./npc/quests";
import { DEFAULT_NPCS } from "./npc/npcs";
import {
  HOUSE_ENVOYS,
  HOUSE_IDS,
  WORLD_NOTES_MAX,
  HOUSE_OF_FACTION,
  HOSTILE_BELOW,
  MAX_STRENGTH,
  emptyHouseData,
  emptyWorldState,
  enemiesOf,
  houseKillHits,
  houseSwitchCost,
  relationKey,
  relationOf,
  sanitizeHouseData,
  sanitizeWorldState,
  warPhase,
} from "./houses";
import { isFactionId } from "./factions";

describe("husene", () => {
  it("alle fire huse er fjender fra start, og krigen er åben", () => {
    const w = emptyWorldState();
    for (const a of HOUSE_IDS) for (const b of HOUSE_IDS) if (a !== b) expect(relationOf(w, a, b)).toBeLessThan(0);
    expect(relationOf(w, "drageordenen", "drageordenen")).toBe(100);
    expect(warPhase(w)).toBe("open_war");
    expect(relationKey("tyvenes_lav", "drageordenen")).toBe(relationKey("drageordenen", "tyvenes_lav"));
  });

  it("et drab forringer omdømmet hos huset og forbedrer det hos dets fjender", () => {
    const w = emptyWorldState();
    const hits = Object.fromEntries(houseKillHits(w, "vampyrkulten", 10));
    expect(hits.vampyrkulten).toBe(-10);
    expect(hits.lysets_kamp).toBe(5);
    expect(hits.drageordenen).toBe(5);
    // Tyvenes forhold til vampyrerne (−40) er ikke fjendtligt nok.
    expect(relationOf(w, "vampyrkulten", "tyvenes_lav")).toBeGreaterThanOrEqual(HOSTILE_BELOW);
    expect(hits.tyvenes_lav).toBeUndefined();
    expect(enemiesOf(w, "vampyrkulten").sort()).toEqual(["drageordenen", "lysets_kamp"]);
  });

  it("gemt tilstand renses: ugyldige værdier erstattes, grænser holdes", () => {
    const w = sanitizeWorldState({ relations: { [relationKey("drageordenen", "lysets_kamp")]: 500 }, strength: { drageordenen: 1000, vampyrkulten: "x" }, counters: { quests: 7.9, kills: { other: -3, drageordenen: 4 } } });
    expect(relationOf(w, "drageordenen", "lysets_kamp")).toBe(100);
    expect(w.strength.drageordenen).toBe(MAX_STRENGTH);
    expect(w.strength.vampyrkulten).toBe(50);
    expect(w.counters.quests).toBe(7);
    expect(w.counters.kills.other).toBe(0);
    expect(w.counters.kills.drageordenen).toBe(4);
    expect(sanitizeWorldState(null)).toEqual(emptyWorldState());
    const d = sanitizeHouseData({ house: "lysets_kamp", rep: { lysets_kamp: 99999, drageordenen: "x" } });
    expect(d.house).toBe("lysets_kamp");
    expect(d.rep.lysets_kamp).toBe(2000);
    expect(d.rep.drageordenen).toBe(0);
    expect(sanitizeHouseData({ house: "ukendt" })).toEqual(emptyHouseData());
  });

  it("skift af hus koster mindst 50 sølv og vokser med niveauet", () => {
    expect(houseSwitchCost(1)).toBe(5000);
    expect(houseSwitchCost(10)).toBe(20_000);
  });

  it("udsendingene, fraktionerne og huskvestene hænger sammen", () => {
    for (const f of Object.keys(HOUSE_OF_FACTION)) expect(isFactionId(f)).toBe(true);
    const npcIds = new Set(DEFAULT_NPCS.map((n) => n.id));
    for (const [npc, house] of Object.entries(HOUSE_ENVOYS)) {
      expect(npcIds.has(npc), npc).toBe(true);
      const quest = DEFAULT_QUESTS.find((q) => q.giver === npc);
      expect(quest?.rewards.houses?.[house], npc).toBeGreaterThan(0);
    }
    expect(new Set(Object.values(HOUSE_ENVOYS)).size).toBe(HOUSE_IDS.length);
  });
});

describe("huskeliste", () => {
  it("gemmes og renses: kun tekst, højst seks noter, kortet ned", () => {
    const st = sanitizeWorldState({ notes: ["  a  ", 5, "", ...Array.from({ length: 9 }, (_, i) => `n${i}`), "x".repeat(500)] });
    expect(st.notes[0]).toEqual({ text: "a", kind: "tråd" });
    expect(st.notes.length).toBeLessThanOrEqual(WORLD_NOTES_MAX);
    expect(sanitizeWorldState({}).notes).toEqual([]);
    expect(sanitizeWorldState({ notes: ["x".repeat(500)] }).notes[0]!.text.length).toBe(240);
  });
});
