import { describe, expect, it } from "vitest";
import { dayTemperature, snowCover, snowIndex, snowShare, temperatureAt, weatherName, iceCover } from "./climate";
import { WEATHER_IDS, nextWeather, type WeatherId } from "./weather";

const at = (day: number, month: number, year = 1) => (year - 1) * 360 + (month - 1) * 30 + day - 1;
const YEARS = Array.from({ length: 40 }, (_, i) => i + 1);

describe("klimaet", () => {
  it("er koldest om vinteren og varmest om sommeren, og natten er koldere end dagen", () => {
    for (const y of YEARS) {
      expect(dayTemperature(at(20, 7, y))).toBeGreaterThan(13);
      expect(dayTemperature(at(25, 1, y))).toBeLessThan(1);
      expect(temperatureAt(at(10, 5, y) + 0.6)).toBeGreaterThan(temperatureAt(at(10, 5, y) + 0.1));
      expect(temperatureAt(at(10, 5, y), 0, 200)).toBeLessThan(temperatureAt(at(10, 5, y)));
    }
  });

  it("bliver 0,75 grader koldere pr. 100 m over dalbunden", () => {
    expect(temperatureAt(at(10, 5)) - temperatureAt(at(10, 5), 0, 100)).toBeCloseTo(0.75);
    expect(temperatureAt(at(10, 5), 0, -50)).toBe(temperatureAt(at(10, 5)));
  });

  it("skifter jævnt, også over nytår og mellem årene", () => {
    for (let d = 1; d < 360 * 6; d += 0.5) {
      expect(Math.abs(dayTemperature(d) - dayTemperature(d - 0.5))).toBeLessThan(0.4);
      expect(Math.abs(snowCover(d) - snowCover(d - 0.5))).toBeLessThan(0.15);
    }
  });

  it("sneen ligger om vinteren, aldrig om sommeren, og nogle vintre er hvidere end andre", () => {
    const winters = YEARS.map((y) => {
      let sum = 0;
      for (let d = 0; d < 90; d++) sum += snowCover(at(1, 12, y) + d) / 90;
      for (let d = at(10, 4, y); d < at(1, 11, y); d += 3) expect(snowCover(d), `dag ${d}`).toBe(0);
      return sum;
    });
    const mean = winters.reduce((a, b) => a + b, 0) / winters.length;
    expect(mean).toBeGreaterThan(0.4);
    expect(mean).toBeLessThan(0.9);
    expect(Math.max(...winters) - Math.min(...winters)).toBeGreaterThan(0.25);
    expect(snowIndex(at(20, 7))).toBeLessThan(-3);
  });

  it("der er is på stille vand om vinteren og aldrig om sommeren", () => {
    expect(iceCover(at(5, 2))).toBeGreaterThan(0.5);
    expect(iceCover(at(15, 7))).toBe(0);
    expect(iceCover(at(15, 10))).toBe(0);
  });

  it("nedbøren er sne i frost, slud lige over og regn, når det er varmt", () => {
    expect(snowShare(-2)).toBe(1);
    expect(snowShare(1.25)).toBeCloseTo(0.5);
    expect(snowShare(6)).toBe(0);
    expect(weatherName("drizzle", 10)).toBe("Let regn");
    expect(weatherName("drizzle", 1.25)).toBe("Slud");
    expect(weatherName("storm", -4)).toBe("Snestorm");
    expect(weatherName("fog", -4)).toBe("Tåget");
  });

  it("årstiden ændrer, hvor tit vejret kommer", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const share = (days: number) => {
      const n = Object.fromEntries(WEATHER_IDS.map((id) => [id, 0])) as Record<WeatherId, number>;
      let id: WeatherId = "clear";
      for (let i = 0; i < 20000; i++) n[(id = nextWeather(id, rnd, days))]++;
      return (k: WeatherId) => n[k] / 20000;
    };
    const [winter, summer, autumn] = [share(at(15, 1)), share(at(15, 7)), share(at(15, 10))];
    expect(summer("clear")).toBeCloseTo(0.31, 1);
    expect(winter("overcast")).toBeCloseTo(0.32, 1);
    expect(autumn("fog")).toBeGreaterThan(3 * summer("fog"));
    expect(summer("clear")).toBeGreaterThan(2 * autumn("clear"));
  });
});
