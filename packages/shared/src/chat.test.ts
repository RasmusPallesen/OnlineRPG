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
});
