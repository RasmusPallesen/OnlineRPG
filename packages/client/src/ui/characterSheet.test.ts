import { describe, expect, it } from "vitest";
import { statSummary } from "./characterSheet";

describe("karakterskemaets udstyrslinjer", () => {
  it("skriver kun de værdier, genstanden giver", () => {
    expect(statSummary({ power: 12, armor: 30 })).toEqual(["+12 % kraft", "+30 rustning"]);
    expect(statSummary({ health: 0, armor: 0 })).toEqual([]);
    expect(statSummary(undefined)).toEqual([]);
  });
});
