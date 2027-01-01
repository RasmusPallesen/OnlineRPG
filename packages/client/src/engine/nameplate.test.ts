import { describe, expect, it } from "vitest";
import { plateOpacity, plateWidth, showsHealth } from "./Nameplate";

describe("navneskilte", () => {
  const hurt = { targeted: false, dead: false, hp: 4, maxHp: 10 };

  it("viser kun et monsters livsbjælke, når det er målet", () => {
    expect(showsHealth("targeted", hurt)).toBe(false);
    expect(showsHealth("targeted", { ...hurt, targeted: true })).toBe(true);
    expect(showsHealth("targeted", { ...hurt, targeted: true, hp: 10 })).toBe(true);
    expect(showsHealth("targeted", { ...hurt, targeted: true, dead: true })).toBe(false);
  });

  it("viser spilleres og vagters, når de er såret, og aldrig almindelige NPC'ers", () => {
    expect(showsHealth("wounded", hurt)).toBe(true);
    expect(showsHealth("wounded", { ...hurt, hp: 10 })).toBe(false);
    expect(showsHealth("never", { ...hurt, targeted: true })).toBe(false);
  });

  it("fylder aldrig mere på skærmen tæt på, og bliver mindre langt væk", () => {
    const onScreen = (d: number) => plateWidth(d) / d;
    expect(onScreen(1.5)).toBeCloseTo(onScreen(8));
    for (const d of [10, 20, 40, 80]) expect(onScreen(d)).toBeLessThan(onScreen(d - 2));
  });

  it("toner ud med afstanden, men ikke målet", () => {
    expect(plateOpacity(5, false)).toBeGreaterThan(plateOpacity(30, false));
    expect(plateOpacity(200, false)).toBeGreaterThan(0.3);
    expect(plateOpacity(200, true)).toBe(1);
  });
});
