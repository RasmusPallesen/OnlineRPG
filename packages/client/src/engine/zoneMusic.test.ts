import { beforeEach, describe, expect, it, vi } from "vitest";
import { OVERLAP_S, ZoneMusic, nightMusic, seamGain } from "./zoneMusic";

const LENGTH = 180;

/** En afspiller uden lyd, som testen selv spoler frem. */
class FakePlayer {
  paused = true;
  ended = false;
  currentTime = 0;
  duration = LENGTH;
  volume = 1;
  error = null;
  load() {}
  pause() {
    this.paused = true;
  }
  play() {
    this.paused = this.ended = false;
    return Promise.resolve();
  }
  run(dt: number) {
    if (this.paused) return;
    this.currentTime = Math.min(LENGTH, this.currentTime + dt);
    this.ended = this.paused = this.currentTime >= LENGTH;
  }
}

describe("nattemusik", () => {
  let made: FakePlayer[];
  let music: ZoneMusic;
  let press: () => void;

  beforeEach(() => {
    made = [];
    vi.stubGlobal("addEventListener", (_: string, f: () => void) => (press = f));
    music = new ZoneMusic(() => {
      const p = new FakePlayer();
      made.push(p);
      return p as unknown as HTMLAudioElement;
    });
  });

  const run = (zone: "valley" | "start", phase: number, seconds: number, each?: () => void) => {
    for (let t = 0; t < seconds; t += 0.1) {
      music.update(zone, phase, 0.1);
      each?.();
      for (const p of made) p.run(0.1);
    }
  };

  it("er væk om dagen, toner ind efter solnedgang og er fuld om natten", () => {
    expect(nightMusic(0.5)).toBe(0);
    expect(nightMusic(0.74)).toBe(0);
    expect(nightMusic(0.78)).toBeGreaterThan(0);
    expect(nightMusic(0.78)).toBeLessThan(nightMusic(0.8));
    expect(nightMusic(0)).toBe(1);
    expect(nightMusic(0.26)).toBe(0);
  });

  it("lyder lige kraftigt, mens slutningen og begyndelsen overlapper", () => {
    for (const s of [0, 1.5, 3, 4.5, 6]) {
      const power = seamGain(s, LENGTH) ** 2 + seamGain(LENGTH - OVERLAP_S + s, LENGTH) ** 2;
      expect(power).toBeCloseTo(1);
    }
  });

  it("henter intet før et tryk, om dagen eller uden for dalen", () => {
    run("valley", 0, 5);
    press();
    run("valley", 0.5, 5);
    run("start", 0, 5);
    expect(made).toHaveLength(0);
    run("valley", 0, 1);
    expect(made).toHaveLength(1);
  });

  it("går i ring med to afspillere uden stilhed", () => {
    press();
    run("valley", 0, 20);
    let quietest = 1;
    run("valley", 0, 3 * LENGTH, () => {
      quietest = Math.min(quietest, Math.hypot(...made.filter((p) => !p.paused).map((p) => p.volume)));
    });
    expect(made).toHaveLength(2);
    expect(quietest).toBeGreaterThan(0.3);
  });

  it("toner ud og stopper, når man forlader dalen, eller det bliver dag", () => {
    press();
    run("valley", 0, 20);
    const before = made[0]!.volume;
    run("start", 0, 1);
    expect(made[0]!.volume).toBeLessThan(before);
    expect(made[0]!.paused).toBe(false);
    run("start", 0, 20);
    expect(made.every((p) => p.paused)).toBe(true);
  });
});
