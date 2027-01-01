import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PHRASE, RING_SPEED, gather, ringDanceKeys, twirl, twirling } from "./ringDance";

describe("elledansen (6.182)", () => {
  it.each([0, 1] as const)("frasen ender, hvor den begyndte (halvdel %i)", (half) => {
    const keys = ringDanceKeys(half), first = keys[0]!, last = keys.at(-1)!;
    expect(last.t).toBeCloseTo(PHRASE, 5);
    for (const part of ["lf", "rf"] as const) first[part].at.forEach((v, i) => expect(last[part].at[i]).toBeCloseTo(v, 2));
    first.l.at.forEach((v, i) => expect(last.l.at[i]).toBeCloseTo(v, 2));
    // Kroppen er drejet hele gange rundt, så overgangen ikke ses.
    const turned = (last.hipRot[1] - first.hipRot[1]) / 360;
    expect(Math.abs(turned - Math.round(turned))).toBeLessThan(0.01);
  });

  it("de snurrer på skift og aldrig, mens de er samlet", () => {
    for (let t = 0; t < PHRASE; t += 0.1) {
      expect(Math.min(twirling(t, 0), twirling(t, 1))).toBe(0);
      expect(Math.min(gather(t), Math.max(twirling(t, 0), twirling(t, 1)))).toBeLessThan(0.05);
    }
    expect(Math.max(twirl(PHRASE - 0.01, 0), twirl(PHRASE - 0.01, 1))).toBe(360);
  });

  it("dansernes fart er serverens, så fødderne ikke glider", () => {
    const server = readFileSync(new URL("../../../server/src/game/territories.ts", import.meta.url), "utf8");
    expect(Number(/DANCE_SPEED = ([\d.]+)/.exec(server)![1])).toBe(RING_SPEED);
  });
});
