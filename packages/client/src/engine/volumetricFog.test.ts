import { describe, expect, it } from "vitest";
import { WEATHER_IDS, WEATHER_LOOK } from "@onlinerpg/shared";
import { fogAmounts, fogCover } from "./volumetricFog";

const { clear, storm, fog } = WEATHER_LOOK;

describe("volumetrisk tåge", () => {
  it("er tættest om morgenen og tynd midt på dagen", () => {
    const dawn = fogAmounts("outdoor", 0.29, clear)!;
    expect(dawn.mist).toBeGreaterThan(fogAmounts("outdoor", 0.5, clear)!.mist * 5);
    expect(dawn.mist).toBeGreaterThan(fogAmounts("outdoor", 0.73, clear)!.mist);
  });

  it("blæser væk i uvejr og breder sig opad i tåget vejr", () => {
    expect(fogAmounts("outdoor", 0.29, storm)!.mist).toBeLessThan(fogAmounts("outdoor", 0.29, clear)!.mist / 2);
    expect(fogAmounts("outdoor", 0.5, fog)!.height).toBeGreaterThan(fogAmounts("outdoor", 0.5, clear)!.height * 2);
  });

  it("skjuler aldrig en fjende på 25 meters afstand mere end halvt", () => {
    for (const look of ["outdoor", "ash"] as const)
      for (const id of WEATHER_IDS)
        for (let phase = 0; phase < 1; phase += 0.02) expect(fogCover(fogAmounts(look, phase, WEATHER_LOOK[id])!, 25, 1.2), `${look} ${id} ${phase}`).toBeLessThan(0.5);
  });

  it("er slukket indendørs og på plateauet, som har sin egen dis", () => {
    for (const look of ["crypt", "castle", "frost"] as const) expect(fogAmounts(look, 0.3, clear)).toBeNull();
  });

  it("springer ikke ved midnat og middag", () => {
    for (const p of [0.5, 1]) {
      const a = fogAmounts("outdoor", p - 0.001, clear)!;
      const b = fogAmounts("outdoor", (p + 0.001) % 1, clear)!;
      expect(Math.abs(a.mist - b.mist)).toBeLessThan(0.0005);
    }
  });
});
