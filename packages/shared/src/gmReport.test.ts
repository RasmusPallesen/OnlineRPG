import { describe, expect, it } from "vitest";
import { campName, compass, placeName, runView } from "./gmReport";

describe("stednavne", () => {
  it("hjørnerne passer til verden (+z er nord, +x er øst)", () => {
    expect(compass(1, 0)).toBe("øst");
    expect(compass(0, 1)).toBe("nord");
    expect(compass(-1, 0)).toBe("vest");
    expect(compass(0, -1)).toBe("syd");
    expect(compass(-1, 1)).toBe("nordvest");
    expect(compass(1, -1)).toBe("sydøst");
  });

  it("kendte lejre har navne, og ukendte får id'et med stort begyndelsesbogstav", () => {
    expect(campName("gravhøj")).toBe("Gravhøjen");
    expect(campName("sort_mose")).toBe("Sort mose");
  });

  it("tæt på en lejr: 'ved'; længere væk: afstand og retning", () => {
    expect(placeName("start", -62, -12)).toBe("ved Gravhøjen");
    expect(placeName("start", -62, 5)).toMatch(/^1\d m nord for Gravhøjen$/);
  });
});

describe("runView", () => {
  it("tåler tomme og gamle rækker", () => {
    expect(runView(1, 0, "timer", null)).toMatchObject({ news: [], monsters: [], items: [], quests: [], relations: [] });
    expect(runView(2, 0, "timer", { news: ["a", 5] }).news).toEqual(["a"]);
  });
});
