import { describe, expect, it } from "vitest";
import { WEATHER_IDS, WEATHER_LOOK } from "@onlinerpg/shared";
import { HAZE_START, fogAmounts, fogCover, hazeAmounts } from "./volumetricFog";

const { clear, fair, overcast, drizzle, storm, fog } = WEATHER_LOOK;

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

describe("disen ved horisonten", () => {
  /** Hvor meget af himlen der er dækket i en vinkel (grader) over horisonten. */
  const sky = (phase: number, w: typeof clear, degrees: number) => {
    const a = hazeAmounts("valley", phase, w)!;
    return 1 - Math.exp((-a.density * a.height) / Math.sin((degrees * Math.PI) / 180));
  };

  it("bliver tættere, jo dårligere vejret er", () => {
    const noon = [clear, fair, overcast, drizzle, storm].map((w) => sky(0.5, w, 5));
    for (let i = 1; i < noon.length; i++) expect(noon[i]).toBeGreaterThan(noon[i - 1]!);
    expect(noon[0]).toBeLessThan(0.15);
    expect(noon[4]).toBeGreaterThan(0.7);
  });

  it("er tykkere om morgenen i helt klart vejr end i overskyet, men ligger lavt", () => {
    const m = hazeAmounts("valley", 0.28, clear)!;
    expect(m.density).toBeGreaterThan(hazeAmounts("valley", 0.28, overcast)!.density * 3);
    expect(m.density).toBeGreaterThan(hazeAmounts("valley", 0.5, clear)!.density * 10);
    expect(m.height).toBeLessThan(hazeAmounts("valley", 0.28, overcast)!.height / 2);
  });

  it("begynder først bag de fjender, man kæmper mod, og findes ikke indendørs", () => {
    expect(HAZE_START).toBeGreaterThan(25);
    for (const look of ["crypt", "castle"] as const) expect(hazeAmounts(look, 0.28, clear)).toBeNull();
    expect(hazeAmounts("frost", 0.28, clear)).not.toBeNull();
  });
});
