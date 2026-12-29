import { describe, expect, it } from "vitest";
import {
  CHAT_CATEGORY_IDS,
  LIMITS,
  categoryOf,
  colorFor,
  defaultWindows,
  fitWindow,
  newWindow,
  removeWindow,
  sanitizeWindows,
  updateWindow,
  upgradeV1,
} from "./chatSettings";

const VIEW = { w: 1280, h: 720 };
const fresh = () => defaultWindows(VIEW.w, VIEW.h);

describe("chatindstillinger", () => {
  it("hver linje hører til præcis én slags, også kampens forskellige linjer", () => {
    expect(categoryOf({ channel: "say" })).toBe("say");
    expect(categoryOf({ channel: "tell" })).toBe("tell");
    expect(categoryOf({ channel: "combat", tone: "out" })).toBe("combatOut");
    expect(categoryOf({ channel: "combat", tone: "in" })).toBe("combatIn");
    expect(categoryOf({ channel: "combat", tone: "heal" })).toBe("combatHeal");
    expect(categoryOf({ channel: "combat" })).toBe("combatInfo");
  });

  it("erfaring, bytte, nye evner og anseelse har hver sit filter, uanset kanal", () => {
    expect(categoryOf({ channel: "combat", tone: "info", topic: "xp" })).toBe("xp");
    expect(categoryOf({ channel: "combat", tone: "info", topic: "loot" })).toBe("loot");
    expect(categoryOf({ channel: "combat", tone: "info", topic: "skill" })).toBe("skill");
    expect(categoryOf({ channel: "system", topic: "faction" })).toBe("faction");
    expect(categoryOf({ channel: "system", topic: "ukendt" as never })).toBe("system");
  });

  it("en gammel opsætning viser det samme som før, og egne farver følger med", () => {
    const old = [
      { id: "a", name: "Chat", input: true, categories: ["say", "system"], colors: {} },
      { id: "b", name: "Kamp", categories: ["combatOut", "combatInfo"], colors: { combatInfo: "#123456" } },
      { id: "c", name: "Tale", categories: ["say"], colors: {} },
    ];
    const [chat, combat, talk] = sanitizeWindows(upgradeV1(old), VIEW.w, VIEW.h);
    expect(chat!.categories).toEqual(["say", "system", "faction"]);
    expect(combat!.categories).toEqual(["combatOut", "combatInfo", "xp", "loot", "skill"]);
    expect(combat!.colors).toEqual({ combatInfo: "#123456", xp: "#123456", loot: "#123456", skill: "#123456" });
    expect(talk!.categories).toEqual(["say"]);
    expect(sanitizeWindows(upgradeV1(null), VIEW.w, VIEW.h)).toEqual(fresh());
    expect(sanitizeWindows(upgradeV1([null, { id: "x", categories: "rod", colors: 7 }]), VIEW.w, VIEW.h)).toHaveLength(1);
  });

  it("standard er Chat og Kamp, og alle slags vises et sted", () => {
    const [chat, combat] = fresh();
    expect(chat!.input).toBe(true);
    expect([...chat!.categories, ...combat!.categories].sort()).toEqual([...CHAT_CATEGORY_IDS].sort());
  });

  it("farven er vinduets egen, ellers grundfarven (kun for tale), ellers standard", () => {
    const win = { ...fresh()[0]!, textColor: "#112233", colors: { tell: "#abcdef" } };
    expect(colorFor(win, "tell")).toBe("#abcdef");
    expect(colorFor(win, "say")).toBe("#112233");
    expect(colorFor(win, "group")).toBe("#7fd0ff");
  });

  it("renser ødelagt eller gammelt lager", () => {
    expect(sanitizeWindows(null, VIEW.w, VIEW.h)).toEqual(fresh());
    expect(sanitizeWindows("rod", VIEW.w, VIEW.h)).toEqual(fresh());
    expect(sanitizeWindows([], VIEW.w, VIEW.h)).toEqual(fresh());
    const [win] = sanitizeWindows(
      [{ id: "a", name: "  Et meget langt navn der ikke kan være her  ", x: -50, y: 9999, w: 5, h: 99999, fontSize: 500, textColor: "rød",
         background: 7, categories: ["say", "findes_ikke", "say"], colors: { say: "#ABCDEF", tell: "javascript:1" } }],
      VIEW.w,
      VIEW.h,
    );
    expect(win!.name.length).toBeLessThanOrEqual(LIMITS.name);
    expect(win!.fontSize).toBe(LIMITS.maxFont);
    expect(win!.textColor).toBeNull();
    expect(win!.background).toBe(1);
    expect(win!.categories).toEqual(["say"]);
    expect(win!.colors).toEqual({ say: "#abcdef" });
    expect(win!.w).toBe(LIMITS.minW);
    expect(win!.h).toBeLessThanOrEqual(VIEW.h);
    expect(win!.x).toBe(0);
    expect(win!.y).toBeLessThanOrEqual(VIEW.h - 28);
    expect(win!.input).toBe(true); // mindst ét vindue skal kunne skrive
  });

  it("maks. seks vinduer, og id'erne er unikke", () => {
    const many = Array.from({ length: 10 }, () => ({ id: "samme", name: "x", input: true }));
    const windows = sanitizeWindows(many, VIEW.w, VIEW.h);
    expect(windows).toHaveLength(LIMITS.windows);
    expect(new Set(windows.map((w) => w.id)).size).toBe(LIMITS.windows);
  });

  it("et vindue holdes på skærmen, også når skærmen bliver mindre", () => {
    const win = { ...fresh()[0]!, x: 1000, y: 600, w: 500, h: 300 };
    const small = fitWindow(win, 600, 400);
    expect(small.x + small.w).toBeLessThanOrEqual(600);
    expect(small.y).toBeLessThanOrEqual(400 - 28);
  });

  it("nye vinduer får eget navn og eget id", () => {
    const windows = fresh();
    const a = newWindow(windows, VIEW.w, VIEW.h);
    const b = newWindow([...windows, a], VIEW.w, VIEW.h);
    expect(new Set([...windows, a, b].map((w) => w.id)).size).toBe(4);
    expect(a.name).not.toBe(b.name);
    expect(a.input).toBe(false);
  });

  it("omdøbning, skrift og filter ændrer kun det ene vindue; navnet kortes", () => {
    const windows = fresh();
    const next = updateWindow(windows, "w2", { name: "x".repeat(60), fontSize: 20, categories: ["combatOut"] }, VIEW.w, VIEW.h);
    expect(next[0]).toEqual(windows[0]);
    expect(next[1]).toMatchObject({ fontSize: 20, categories: ["combatOut"] });
    expect(next[1]!.name).toHaveLength(LIMITS.name);
  });

  it("det sidste skrivefelt kan ikke slås fra, og det sidste vindue kan ikke slettes", () => {
    const windows = fresh();
    expect(updateWindow(windows, "w1", { input: false }, VIEW.w, VIEW.h)[0]!.input).toBe(true);
    expect(updateWindow(windows, "w2", { input: true }, VIEW.w, VIEW.h)[1]!.input).toBe(true);
    const onlyOne = removeWindow(windows, "w2");
    expect(onlyOne).toHaveLength(1);
    expect(removeWindow(onlyOne, "w1")).toHaveLength(1);
    // Slettes vinduet med skrivefeltet, overtager det næste det.
    expect(removeWindow(windows, "w1")[0]).toMatchObject({ id: "w2", input: true });
  });
});
