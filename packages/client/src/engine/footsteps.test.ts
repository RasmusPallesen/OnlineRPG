import { describe, expect, it } from "vitest";
import { FootFall, Footsteps, surfaceOf, type Ground, type Walker } from "./footsteps";

const ground = (g: Partial<Ground> = {}): Ground => ({ look: "valley", depth: 0, raised: 0, wooden: false, snow: 0, paving: 9, road: 9, shade: 0, bare: 0, leaves: 0, ...g });

describe("underlaget", () => {
  it("følger det, man går på", () => {
    expect(surfaceOf(ground())).toBe("grass");
    expect(surfaceOf(ground({ paving: -1 }))).toBe("stone");
    expect(surfaceOf(ground({ road: -0.5 }))).toBe("dirt");
    expect(surfaceOf(ground({ depth: 0.3 }))).toBe("water");
    expect(surfaceOf(ground({ wooden: true, raised: 1 }))).toBe("wood");
    expect(surfaceOf(ground({ look: "castle" }))).toBe("stone");
  });

  it("faldne blade rasler kun under træerne i den tid, de ligger der, og sne dækker det hele", () => {
    expect(surfaceOf(ground({ shade: 0.8, leaves: 1 }))).toBe("leaves");
    expect(surfaceOf(ground({ shade: 0.8 }))).toBe("grass");
    expect(surfaceOf(ground({ shade: 0.8, leaves: 1, snow: 0.9 }))).toBe("snow");
  });
});

/** En løber med `rate` skridt i sekundet pr. fod; fødderne er halvt forskudt. */
const run = (seconds: number, o: { speed: number; rate?: number; own?: Partial<Walker>; lift?: number }) => {
  const steps = new Footsteps();
  const rate = o.rate ?? 1.4;
  const lift = o.lift ?? 0.3;
  const foot = (t: number, off: number) => 0.05 + lift * Math.max(0, Math.sin((t * rate + off) * Math.PI * 2));
  const hits: number[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    const s = steps.step({ id: "a", own: true, x: t * o.speed, y: 0, z: 0, airborne: false, feet: [foot(t, 0), foot(t, 0.5)], ...o.own }, 1 / 60);
    if (s > 0) hits.push(s);
  }
  return hits;
};

describe("skridt", () => {
  it("falder én gang, hver gang en fod rammer jorden", () => {
    expect(Math.abs(run(10, { speed: 6 }).length - 28)).toBeLessThanOrEqual(2);
    expect(Math.abs(run(10, { speed: 2.4, rate: 0.9, lift: 0.1 }).length - 18)).toBeLessThanOrEqual(2);
  });

  it("er svagere i gang end i løb og tier, når man står stille eller er i luften", () => {
    const [walk, sprint] = [run(4, { speed: 2.4 }).at(-1)!, run(4, { speed: 6 }).at(-1)!];
    expect(walk).toBeLessThan(0.65 * sprint);
    expect(run(4, { speed: 0 })).toEqual([]);
    expect(run(4, { speed: 6, own: { airborne: true } })).toEqual([]);
  });

  it("små rystelser i en stående figur er ikke skridt", () => {
    const f = new FootFall();
    let hits = 0;
    for (let i = 0; i < 600; i++) if (f.update(0.05 + 0.01 * Math.sin(i / 9), 1 / 60)) hits++;
    expect(hits).toBe(0);
  });
});
