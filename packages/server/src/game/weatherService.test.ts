import { describe, expect, it } from "vitest";
import { WeatherService } from "./WeatherService";

describe("WeatherService", () => {
  it("begynder klart og skifter af sig selv, når tiden er gået", () => {
    let now = 1_000_000;
    const w = new WeatherService(() => 0.5, () => now);
    const seen: string[] = [];
    w.onChange((m) => seen.push(`${m.id}/${m.by}`));
    expect(w.current).toEqual({ id: "clear", by: "natur" });
    w.tick();
    expect(seen).toEqual([]);
    now += 21 * 60_000;
    w.tick();
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatch(/\/natur$/);
    expect(w.current.id).not.toBe("clear");
  });

  it("spilmesteren kan sætte vejret, og det holder så længe, der er sagt", () => {
    let now = 0;
    const w = new WeatherService(() => 0.5, () => now);
    const seen: string[] = [];
    w.onChange((m) => seen.push(`${m.id}/${m.by}`));
    w.set("storm", 10);
    expect(w.current).toEqual({ id: "storm", by: "spilmester" });
    now += 9 * 60_000;
    w.tick();
    expect(w.current.id).toBe("storm");
    now += 2 * 60_000;
    w.tick();
    expect(w.current.by).toBe("natur");
    expect(seen).toHaveLength(2);
    expect(w.describe().now).toBe(w.current.id);
  });

  it("en zone kan afmelde sig", () => {
    const w = new WeatherService();
    let n = 0;
    const off = w.onChange(() => n++);
    w.set("fog", 5);
    off();
    w.set("clear", 5);
    expect(n).toBe(1);
  });

  it("kender årstiden: regn om vinteren er sne, og om sommeren er det regn", () => {
    let days = 14.5;
    const w = new WeatherService(() => 0.5, () => 0, () => days);
    w.set("storm", 5);
    expect(w.name).toBe("Snestorm");
    expect(w.describe().temperature).toBeLessThan(1);
    days = 194.5;
    expect(w.name).toBe("Voldsom regn");
    expect(w.describe().snowOnGround).toBe("0 %");
  });
});
