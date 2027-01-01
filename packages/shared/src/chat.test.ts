import { describe, expect, it } from "vitest";
import { parseChat } from "./chat";

describe("parseChat", () => {
  it("almindelig tekst er tale til zonen", () => {
    expect(parseChat("goddag alle")).toEqual({ kind: "say", text: "goddag alle" });
    expect(parseChat("/s hej")).toEqual({ kind: "say", text: "hej" });
  });
  it("/t og aliasser giver private beskeder", () => {
    expect(parseChat("/t Anna kom her")).toEqual({ kind: "tell", to: "Anna", text: "kom her" });
    expect(parseChat("/w Anna hej")).toEqual({ kind: "tell", to: "Anna", text: "hej" });
    expect(parseChat("/T Anna hej")).toMatchObject({ kind: "tell" });
    expect(parseChat("/t Anna").kind).toBe("error");
    expect(parseChat("/r ja").kind).toBe("reply");
  });
  it("/g skriver til gruppen", () => {
    expect(parseChat("/g klar?")).toEqual({ kind: "group", text: "klar?" });
    expect(parseChat("/g").kind).toBe("error");
  });
  it("gruppekommandoer", () => {
    expect(parseChat("/invite Bo")).toEqual({ kind: "invite", name: "Bo" });
    expect(parseChat("/accept")).toEqual({ kind: "accept" });
    expect(parseChat("/leave")).toEqual({ kind: "leave" });
    expect(parseChat("/kick Bo")).toEqual({ kind: "kick", name: "Bo" });
    expect(parseChat("/invite").kind).toBe("error");
  });
  it("ukendte kommandoer afvises i stedet for at blive sagt højt", () => {
    expect(parseChat("/dans")).toMatchObject({ kind: "error" });
  });

  it("fortolker /vejr", () => {
    expect(parseChat("/vejr")).toEqual({ kind: "weather", id: null, minutes: 0 });
    expect(parseChat("/vejr storm 15")).toEqual({ kind: "weather", id: "storm", minutes: 15 });
    expect(parseChat("/vejr tåge")).toEqual({ kind: "weather", id: "fog", minutes: 30 });
    expect(parseChat("/vejr skyfrit 999")).toEqual({ kind: "weather", id: "clear", minutes: 240 });
    expect(parseChat("/vejr sne").kind).toBe("error");
  });

  it("kender /assist og /handel", () => {
    expect(parseChat("/assist")).toEqual({ kind: "assist" });
    expect(parseChat("/ass")).toEqual({ kind: "assist" });
    expect(parseChat("/handel Bo")).toEqual({ kind: "trade", name: "Bo" });
    expect(parseChat("/trade Bo")).toEqual({ kind: "trade", name: "Bo" });
    expect(parseChat("/handel")).toMatchObject({ kind: "error" });
  });
});

describe("/gå", () => {
  it("uden argument vises zonerne, ellers gås der til zonen (også via kaldenavn)", () => {
    expect(parseChat("/gå")).toEqual({ kind: "goto", zone: null });
    expect(parseChat("/gaa slot")).toEqual({ kind: "goto", zone: "castle_ground" });
    expect(parseChat("/gå kælderen")).toEqual({ kind: "goto", zone: "castle_dungeon" });
    expect(parseChat("/gå castle_ground")).toEqual({ kind: "goto", zone: "castle_ground" });
    expect(parseChat("/gå krypten")).toEqual({ kind: "goto", zone: "catacombs" });
    expect(parseChat("/gå ravneskoven")).toEqual({ kind: "goto", zone: "ravenwood" });
    expect(parseChat("/gå måne")).toMatchObject({ kind: "error" });
  });
});

describe("fagkommandoer til afprøvning", () => {
  it("forstår fag, niveau og håndelag", () => {
    expect(parseChat("/fag smedning 12 4")).toEqual({ kind: "craft", craft: "smithing", level: 12, grip: 4 });
    expect(parseChat("/fag Minedrift 5")).toEqual({ kind: "craft", craft: "mining", level: 5, grip: null });
    for (const bad of ["/fag", "/fag smedning", "/fag smedning 99", "/fag bagning 3"]) expect(parseChat(bad)).toMatchObject({ kind: "error" });
    expect(parseChat("/materialer")).toEqual({ kind: "materials", n: 50 });
    expect(parseChat("/materialer 5000")).toEqual({ kind: "materials", n: 999 });
  });
});
