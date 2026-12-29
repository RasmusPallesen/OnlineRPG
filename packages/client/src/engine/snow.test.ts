import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { WEATHER_LOOK, YEAR_DAYS } from "@onlinerpg/shared";
import { SeasonSnow, installSnow, keepSnowOff, winterLook } from "./snow";

/** Den koldeste og den varmeste dag, fundet ved at gå året igennem. */
function extremes() {
  const s = new SeasonSnow();
  let cold = 0, warm = 0, low = 99, high = -99;
  for (let d = 0; d < YEAR_DAYS; d += 1) {
    s.update(d + 0.5, "valley", 20, 0, 0, 1, 0);
    if (s.temperature < low) (low = s.temperature), (cold = d + 0.5);
    if (s.temperature > high) (high = s.temperature), (warm = d + 0.5);
  }
  return { cold, warm };
}

describe("årstidens sne", () => {
  const { cold, warm } = extremes();

  it("giver sne om vinteren og regn om sommeren", () => {
    const s = new SeasonSnow();
    s.update(cold, "valley", 20, 1, 1, 1, 1);
    expect(s.share).toBe(1);
    s.update(warm, "valley", 20, 1, 1, 1, 1);
    expect(s.share).toBe(0);
    expect(s.cover).toBe(0);
  });

  it("lader snevejr lægge et lag oven i, som smelter igen i varmen", () => {
    const s = new SeasonSnow();
    for (let i = 0; i < 300; i++) s.update(cold, "valley", 20, 1, 1, 1, 1);
    const after = s.fresh;
    expect(after).toBeGreaterThan(0.4);
    for (let i = 0; i < 900; i++) s.update(warm, "valley", 20, 0, 0, 1, 1);
    expect(s.fresh).toBeLessThan(0.02);
  });

  it("holder krypten og Frostplateauet uden for", () => {
    const s = new SeasonSnow();
    for (const look of ["crypt", "frost"] as const) {
      s.update(cold, look, 20, 1, 1, 1, 1);
      expect(s.cover).toBe(0);
    }
    expect(s.share).toBe(0);
  });

  it("gør snestormen lysere end uvejret og uden torden", () => {
    expect(winterLook("storm", 0)).toBe(WEATHER_LOOK.storm);
    const snow = winterLook("storm", 1);
    expect(snow.lightning).toBeFalsy();
    expect(snow.light).toBeGreaterThan(WEATHER_LOOK.storm.light);
  });

  it("deler ét tal mellem alle materialer og undtager det, man bærer", () => {
    installSnow();
    const u = THREE.UniformsUtils.clone(THREE.ShaderLib.physical.uniforms) as Record<string, THREE.IUniform>;
    expect(u.uSeasonSnow!.value).toBe(THREE.ShaderLib.physical.uniforms.uSeasonSnow!.value);
    const sword = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    keepSnowOff(sword);
    expect(sword.material.defines).toHaveProperty("NO_SNOW");
  });
});
