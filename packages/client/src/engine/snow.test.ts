import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { WEATHER_LOOK, YEAR_DAYS } from "@onlinerpg/shared";
import { tintedMaterial } from "./armorTint";
import { snowSpeed } from "./frostSky";
import { SeasonSnow, blizzardOf, installSnow, keepSnowOff, winterLook } from "./snow";
import { fogAmounts, fogCover, hazeAmounts } from "./volumetricFog";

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

  it("følger dagen, når datoen springer: ingen sne i dalen i juli, kun på de højeste toppe", () => {
    const s = new SeasonSnow();
    for (let i = 0; i < 300; i++) s.update(cold, "valley", 60, 1, 1, 1, 1);
    expect(s.cover).toBeGreaterThan(0.9);
    s.update(warm, "valley", 60, 0.9, 0.35, 1, 1 / 60);
    for (const y of [20, 115, 270, 440]) expect(s.coverAt(y)).toBe(0);
    expect(s.coverAt(560)).toBeGreaterThan(0.3);
    expect(s.coverAt(560)).toBeLessThan(0.7);
  });

  it("lader højderne være fri for årstidens sne over halvdelen af året", () => {
    const s = new SeasonSnow();
    for (const [look, y] of [["valley", 450], ["raven", 478]] as const) {
      const white = Array.from({ length: YEAR_DAYS * 4 }, (_, d) => (s.update(d + 0.5, look, y, 0.5, 0, 1, 0), s.coverAt(y))).filter((c) => c > 0.3).length / 4;
      expect(white).toBeGreaterThan(100);
      expect(white).toBeLessThan(160);
    }
  });

  it("tør gradvist: nederst først, hurtigere i varme, og jorden er våd imens", () => {
    // Sneen er væk nede ved byen, mens den stadig ligger på fjeldet.
    const spring = Array.from({ length: 120 }, (_, d) => d + 30.6);
    const s = new SeasonSnow();
    const gone = (y: number) => spring.find((d) => (s.update(d, "valley", 20, 0.5, 0, 1, 0), s.coverAt(y) === 0))!;
    expect(gone(20)).toBeLessThan(gone(270));
    const wet = spring.map((d) => (s.update(d, "valley", 20, 0.5, 0, 1, 0), s.melt));
    expect(Math.max(...wet)).toBeGreaterThan(0.2);
    expect(wet.at(-1)).toBe(0);
    // Frisk sne på en dag med tøvejr.
    const left = (days: number) => {
      const f = new SeasonSnow();
      f.update(days, "valley", 20, 0.5, 0, 1, 0);
      f.fresh = 0.5;
      for (let i = 0; i < 60; i++) f.update(days, "valley", 20, 0.5, 0, 1, 1);
      return f.fresh;
    };
    expect(left(warm)).toBeLessThan(0.05);
    expect(left(cold)).toBeGreaterThan(0.45);
  });

  it("lægger rim på klare, kolde nætter og ikke i gråvejr eller varme", () => {
    const night = (days: number, clouds: number) => {
      const s = new SeasonSnow();
      s.update(days, "valley", 20, clouds, 0, 0, 0);
      return s.rime;
    };
    const november = 10 * 30 + 20 + 0.2;
    expect(night(november, 0)).toBeGreaterThan(0.4);
    expect(night(november, 1)).toBe(0);
    expect(night(warm, 0)).toBe(0);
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

  it("holder figurer fri, også når rustningen har farvet en kopi af materialet", () => {
    const base = new THREE.MeshStandardMaterial();
    const boar = new THREE.SkinnedMesh(new THREE.BoxGeometry(), base);
    keepSnowOff(boar);
    expect(base.defines).toHaveProperty("NO_SNOW");
    boar.material = tintedMaterial(base, "#884422") as THREE.MeshStandardMaterial;
    keepSnowOff(boar);
    expect(boar.material.defines).toHaveProperty("NO_SNOW");
  });
});

describe("snestormen", () => {
  it("er kun en storm, når det sner kraftigt", () => {
    expect(blizzardOf(WEATHER_LOOK.drizzle.rain)).toBe(0);
    expect(blizzardOf(WEATHER_LOOK.storm.rain)).toBe(1);
  });

  it("gør sigten langt kortere end uvejr, også mod himlen", () => {
    const seen = (blizzard: number) => 1 - fogCover(fogAmounts("valley", 0.5, winterLook("storm", blizzard), blizzard)!, 60, 2);
    expect(seen(1)).toBeLessThan(0.5 * seen(0));
    const haze = hazeAmounts("valley", 0.5, winterLook("storm", 1), 1)!;
    expect(Math.exp(-haze.density * 100)).toBeLessThan(0.06);
  });

  it("lader vinden føre sneen: dalende i stille vejr, vandret i storm", () => {
    expect(snowSpeed(WEATHER_LOOK.clear.wind)).toBeLessThan(1);
    expect(snowSpeed(WEATHER_LOOK.storm.wind)).toBeGreaterThan(10);
  });

  it("viser frost på plateauet hele året", () => {
    const s = new SeasonSnow();
    s.update(200.6, "frost", 20, 0, 0, 1, 0);
    expect(s.temperature).toBeGreaterThan(10);
    expect(s.air).toBeLessThan(0);
  });
});
