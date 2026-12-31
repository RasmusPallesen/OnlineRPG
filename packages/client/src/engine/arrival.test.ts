import { describe, expect, it } from "vitest";
import { CALM_FRAMES, CALM_MS, FileCount, SettleWatch } from "./arrival";

/** Kører billeder a `ms` og returnerer tiden, til scenen er klar (eller null). */
function run(watch: SettleWatch, from: number, ms: number, frames: number, busy = false, resources = 10): number | null {
  for (let i = 1; i <= frames; i++) if (watch.frame(from + i * ms, busy, resources) >= 1) return from + i * ms;
  return null;
}

describe("indlæsningsskærmen venter på en rolig scene", () => {
  it("er klar, når billederne har været jævne længe nok", () => {
    const at = run(new SettleWatch(), 0, 16, 200)!;
    expect(at).toBeGreaterThanOrEqual(CALM_MS);
    expect(at).toBeLessThan(CALM_MS + 100);
  });

  it("er aldrig klar, mens der hentes filer", () => {
    expect(run(new SettleWatch(), 0, 16, 500, true)).toBeNull();
  });

  it("begynder forfra, når der kommer nyt til grafikkortet, eller et billede hakker", () => {
    const a = new SettleWatch();
    run(a, 0, 16, 40);
    expect(a.frame(41 * 16, false, 11)).toBe(0);
    const b = new SettleWatch();
    run(b, 0, 16, 40);
    expect(b.frame(40 * 16 + 300, false, 10)).toBe(0);
  });

  it("lukker også en langsom, men jævn maskine ind", () => {
    expect(run(new SettleWatch(), 0, 200, 60)).toBeLessThanOrEqual(200 * (CALM_FRAMES + 2));
  });
});

describe("filtællingen", () => {
  it("regner kun med det, der er bedt om siden begyndelsen", () => {
    const m = { onLoad: () => {}, onProgress: (_u: string, _d: number, _t: number) => {} } as ConstructorParameters<typeof FileCount>[0];
    const files = new FileCount(m);
    m.onProgress("a", 10, 10);
    m.onLoad();
    files.begin();
    expect(files.share).toBe(0);
    m.onStart!("b", 10, 14);
    expect(files.busy).toBe(true);
    m.onProgress("b", 13, 14);
    expect(files.share).toBe(0.75);
    m.onProgress("c", 14, 14);
    m.onLoad();
    expect(files.busy).toBe(false);
    expect(files.share).toBe(1);
  });
});
