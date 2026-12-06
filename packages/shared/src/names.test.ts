import { describe, expect, it } from "vitest";
import { normalizePlayerName } from "./names";

describe("normalizePlayerName", () => {
  it("accepterer og normaliserer gyldige navne", () => {
    expect(normalizePlayerName("  aragorn ")).toBe("Aragorn");
    expect(normalizePlayerName("Ærlig")).toBe("Ærlig");
    expect(normalizePlayerName("d'Artagnan")).toBe("D'Artagnan");
  });

  it("afviser ugyldige navne", () => {
    expect(normalizePlayerName("ab")).toBeNull();
    expect(normalizePlayerName("a".repeat(17))).toBeNull();
    expect(normalizePlayerName("1337")).toBeNull();
    expect(normalizePlayerName("<script>")).toBeNull();
    expect(normalizePlayerName("To Ord")).toBeNull();
    expect(normalizePlayerName(42)).toBeNull();
  });
});
