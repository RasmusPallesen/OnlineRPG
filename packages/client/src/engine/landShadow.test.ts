import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ZONES } from "@onlinerpg/shared";
import { OPEN_LANDS, landHeights, type OpenLand } from "@onlinerpg/shared/heights";
import { installLandShadow, landUniforms, shadePasses, withoutLand } from "./landShadow";

describe("landskabets skygge", () => {
  it("når hele vejen til det bjerg, der kan skygge, men heller ikke længere", () => {
    // 8 skridt ser 1 + 2 + ... + 128 = 255 felter frem.
    for (const [relief, rise, cell] of [[30, 0.5, 0.8], [550, 0.3, 5], [46, 0.1, 0.94]] as const) {
      const passes = shadePasses(relief, rise, cell, 1024);
      const seen = (2 ** passes - 1) * cell;
      expect(seen).toBeGreaterThanOrEqual(relief / rise);
      expect((2 ** (passes - 1) - 1) * cell).toBeLessThan(relief / rise);
    }
    // Står lyset i vandret, rækker kortets egen diagonal.
    expect(shadePasses(550, 0.001, 5, 1024)).toBe(11);
  });

  it("regner på samme land som zonerne", () => {
    const zones = Object.values(ZONES).filter((z) => z.look in OPEN_LANDS);
    expect(zones.map((z) => z.look).sort()).toEqual(Object.keys(OPEN_LANDS).sort());
    for (const z of zones) {
      const land = OPEN_LANDS[z.look as OpenLand];
      expect(land.size).toBe(z.size);
      // Langt fra vandløb og klosterets trappe er formlen den samme.
      for (const [x, z2] of [[0.31, 0.2], [-0.42, 0.37], [0.47, -0.45]] as const) expect(land.height(x * z.size, z2 * z.size, 0)).toBeCloseTo(z.height(x * z.size, z2 * z.size), 3);
    }
    const n = 8;
    const { size, height } = OPEN_LANDS.outdoor;
    expect(landHeights("outdoor", n)[3 * n + 5]).toBeCloseTo(height(5.5 * (size / n) - size / 2, 3.5 * (size / n) - size / 2, size / n), 4);
  });

  it("ligger i alle materialer med lys, og de deler det samme kort", () => {
    installLandShadow();
    installLandShadow();
    expect(THREE.ShaderChunk.lights_fragment_begin.split("landLight(").length).toBe(2);
    const copies = [THREE.ShaderLib.physical, THREE.ShaderLib.lambert].map((s) => THREE.UniformsUtils.clone(s!.uniforms));
    for (const u of copies) {
      expect(u.tLandShade!.value).toBe(landUniforms.tLandShade.value);
      expect(u.uLandShade!.value).toBe(landUniforms.uLandShade.value);
    }
  });

  it("er slået fra, mens ikonerne tegnes", () => {
    const land = landUniforms.uLandShade.value;
    land.y = 1;
    expect(withoutLand(() => land.y)).toBe(0);
    expect(land.y).toBe(1);
    land.y = 0;
  });
});
