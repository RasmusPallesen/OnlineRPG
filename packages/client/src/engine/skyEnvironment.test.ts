import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SKY_LIGHT, skyGain } from "./skyEnvironment";
import { createSkyState, sampleSky } from "./sky";

const lum = (c: THREE.Color) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
const WHITE = new THREE.Color(0.9, 0.9, 0.9);
const GRAY = new THREE.Color(0.4, 0.4, 0.4);

describe("miljølys fra himlen", () => {
  it("giver samme lys på en vandret flade hele døgnet", () => {
    const s = createSkyState();
    for (let phase = 0; phase < 1; phase += 0.05) {
      sampleSky(phase, s);
      // Halvkuglens lys regnet ud skridt for skridt med kuplens formel.
      let e = 0;
      const n = 400;
      for (let i = 0; i < n; i++) {
        const y = (i + 0.5) / n;
        e += (2 * y * lum(s.horizon.clone().lerp(s.top, Math.sqrt(y)))) / n;
      }
      expect(e * skyGain(s, 0, 0, WHITE, GRAY, 0, 0)).toBeCloseTo(SKY_LIGHT, 1);
    }
  });

  it("regner skyerne med, så gråvejr ikke gør kortet lysere", () => {
    const s = sampleSky(0.5, createSkyState());
    expect(skyGain(s, 0, 0, WHITE, GRAY, 0.9, 0.3)).toBeLessThan(skyGain(s, 0, 0, WHITE, GRAY, 0, 0));
  });
});
