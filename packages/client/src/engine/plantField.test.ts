import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CHUNK_SIZE, scatterChunk, type PlantLand } from "./landCover";
import { PLANT_REACH, PlantField } from "./plantField";

/** En zone på 5 x 5 km med eng over det hele, 100 m oppe. */
const land: PlantLand = {
  size: 5000,
  height: () => 100,
  cover: () => [0.5, 0, 0.5, 0],
  paving: () => 100,
  blocked: () => false,
  treeLine: 150,
};
const meshes = (f: PlantField) => f.object.children as THREE.InstancedMesh[];
const fill = (f: PlantField, x: number, z: number) => {
  for (let i = 0; i < 100; i++) f.update(0, new THREE.Vector3(x, 101, z), 0, 1);
};

describe("græsfeltet i en stor zone", () => {
  it("sår kun omkring kameraet og smider de gamle felter ud", () => {
    const field = new PlantField(land);
    fill(field, 0, 0);
    const first = meshes(field).length;
    const reach = (PLANT_REACH * 2) / CHUNK_SIZE + 2;
    expect(first).toBeGreaterThan(20);
    expect(first).toBeLessThan(reach * reach * 5);
    fill(field, 1500, -1500);
    expect(meshes(field).length).toBeLessThan(first * 1.3);
    const m = new THREE.Matrix4();
    for (const mesh of meshes(field)) {
      mesh.getMatrixAt(0, m);
      expect(Math.hypot(m.elements[12]! - 1500, m.elements[14]! + 1500)).toBeLessThan(200);
    }
    field.dispose();
  }, 20_000);

  it("trægrænsen bestemmer, hvor højt græsset gror", () => {
    expect(scatterChunk("short", 0, 0, land).length).toBeGreaterThan(500);
    expect(scatterChunk("short", 0, 0, { ...land, treeLine: undefined })).toEqual([]);
  });

  it("zonens farvemaske ganges på farven", () => {
    const shade = (tint?: PlantLand["tint"]) => {
      const field = new PlantField({ ...land, tint });
      field.update(0, new THREE.Vector3(0, 101, 0), 0, 1);
      const color = new THREE.Color();
      meshes(field)[0]!.getColorAt(0, color);
      field.dispose();
      return color;
    };
    const plain = shade();
    const tinted = shade(() => [0.5, 1, 1]);
    expect(tinted.r).toBeCloseTo(plain.r / 2, 4);
    expect(tinted.g).toBeCloseTo(plain.g, 4);
  });
});
