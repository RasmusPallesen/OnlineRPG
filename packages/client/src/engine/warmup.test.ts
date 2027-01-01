import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { OVERLAY_LAYER, lightBothLayers } from "./paintStyles";
import { distinct } from "./warmup";

describe("shadere gøres klar", () => {
  it("tager hver udgave af et materiale én gang og deler scenen fra det ovenpå", () => {
    const g = new THREE.BufferGeometry();
    const m = new THREE.MeshStandardMaterial();
    const plain = [new THREE.Mesh(g, m), new THREE.Mesh(g, m)];
    const many = new THREE.InstancedMesh(g, m, 1);
    const tinted = new THREE.InstancedMesh(g, m, 1);
    tinted.setColorAt(0, new THREE.Color());
    const sign = new THREE.Sprite(new THREE.SpriteMaterial());
    sign.layers.set(OVERLAY_LAYER);
    const root = new THREE.Group().add(...plain, many, tinted, sign);
    many.visible = false;
    expect(distinct([root])).toEqual({ world: [plain[0], many, tinted], overlay: [sign] });
  });

  it("et lys er tændt både i scenen og i det, der tegnes ovenpå", () => {
    const light = lightBothLayers(new THREE.PointLight());
    for (const layer of [0, OVERLAY_LAYER]) {
      const seen = new THREE.Layers();
      seen.set(layer);
      expect(light.layers.test(seen)).toBe(true);
    }
  });
});
