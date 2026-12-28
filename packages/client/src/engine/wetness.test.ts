import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Wetness, WetScenery } from "./wetness";

const run = (w: Wetness, id: "clear" | "storm" | "drizzle", seconds: number) => {
  for (let i = 0; i < seconds * 10; i++) w.update(id, 0.1);
};

describe("våde overflader", () => {
  it("bliver våde i regn, og vandet samler sig langsommere", () => {
    const w = new Wetness();
    run(w, "storm", 20);
    expect(w.wet).toBeGreaterThan(0.7);
    expect(w.pools).toBeLessThan(w.wet);
  });

  it("tørrer efter regnen, pytterne sidst", () => {
    const w = new Wetness();
    w.settle("storm");
    run(w, "clear", 120);
    expect(w.wet).toBeLessThan(0.3);
    expect(w.pools).toBeGreaterThan(w.wet);
    run(w, "clear", 900);
    expect([w.wet, w.pools]).toEqual([0, 0]);
  });

  it("let regn giver våd jord, men færre pytter end uvejr", () => {
    const light = new Wetness();
    const heavy = new Wetness();
    light.settle("drizzle");
    heavy.settle("storm");
    expect(light.wet).toBeGreaterThan(0.8);
    expect(light.pools).toBeLessThan(heavy.pools / 2);
  });

  it("materialerne får deres egne tal tilbage, når det er tørt", () => {
    const m = new THREE.MeshStandardMaterial({ color: "#8a7f70", roughness: 0.9 });
    const ground = new THREE.MeshStandardMaterial({ roughness: 1 });
    ground.userData.ownWetness = true;
    const root = new THREE.Group().add(new THREE.Mesh(undefined, m), new THREE.Mesh(undefined, ground));
    const before = m.color.getHex();
    const s = new WetScenery();
    s.update(root, 1, 0.1);
    expect(m.roughness).toBeLessThan(0.6);
    expect(m.color.getHex()).not.toBe(before);
    expect(ground.roughness).toBe(1);
    s.update(root, 0.5, 0.1);
    s.update(root, 0, 0.1);
    expect([m.color.getHex(), m.roughness]).toEqual([before, 0.9]);
  });
});
