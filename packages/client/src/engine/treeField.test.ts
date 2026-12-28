import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { ZONES } from "@onlinerpg/shared";
import { TREE_LODS, TREE_SHAPES, growTree, meshTree, type TreeSpecies } from "./fractalTree";
import { BARKS, bakeBark } from "./proceduralTextures";
import { treeLod, treeSpecies } from "./treeField";

const SPECIES = Object.keys(TREE_SHAPES) as TreeSpecies[];

describe("fraktaltræer", () => {
  it.each(SPECIES)("%s: samme frø giver samme træ, andet frø et andet", (s) => {
    const shape = TREE_SHAPES[s];
    expect(growTree(shape, 11)).toEqual(growTree(shape, 11));
    expect(growTree(shape, 11).limbs[1]).not.toEqual(growTree(shape, 12).limbs[1]);
  });

  it.each(SPECIES)("%s: gyldig geometri, der bliver billigere på afstand", (s) => {
    const shape = TREE_SHAPES[s];
    for (const seed of [11, 112, 213]) {
      const tree = growTree(shape, seed);
      expect(tree.height).toBeGreaterThan(4);
      const triangles = TREE_LODS.map((_, lod) => {
        const mesh = meshTree(shape, tree, seed, lod);
        for (const part of [mesh.wood, mesh.leaves]) {
          const vertices = part.position.length / 3;
          expect(part.index.length).toBeGreaterThan(0);
          expect(part.position.every(Number.isFinite)).toBe(true);
          expect(part.normal.length).toBe(part.position.length);
          expect(part.uv.length).toBe(vertices * 2);
          expect(part.index.every((i) => i >= 0 && i < vertices)).toBe(true);
        }
        return (mesh.wood.index.length + mesh.leaves.index.length) / 3;
      });
      expect(triangles[0]).toBeLessThan(14000);
      expect(triangles[1]).toBeLessThan(triangles[0]! * 0.6);
      expect(triangles[2]).toBeLessThan(900);
    }
  });

  it.each(SPECIES)("%s: stammens flader vender udad", (s) => {
    const shape = TREE_SHAPES[s];
    const { wood } = meshTree(shape, growTree(shape, 11), 11, 0);
    const v = (i: number) => new THREE.Vector3().fromArray(wood.position, i * 3);
    const [a, b, c] = wood.index as [number, number, number];
    const face = v(b).sub(v(a)).cross(v(c).sub(v(a)));
    expect(face.dot(new THREE.Vector3().fromArray(wood.normal, a * 3))).toBeGreaterThan(0);
  });

  it.each(SPECIES)("%s: løvets normaler peger ikke nedad (ellers bliver undersiden sort)", (s) => {
    const shape = TREE_SHAPES[s];
    const { leaves } = meshTree(shape, growTree(shape, 11), 11, 0);
    for (let i = 1; i < leaves.normal.length; i += 3) expect(leaves.normal[i]).toBeGreaterThanOrEqual(0);
  });

  it("detaljetrinet følger afstanden og blinker ikke på grænsen", () => {
    expect([5, 40, 100].map((d) => treeLod(d, -1))).toEqual([0, 1, 2]);
    expect(treeLod(31, 1)).toBe(1);
    expect(treeLod(31, 0)).toBe(0);
    expect(treeLod(20, 1)).toBe(0);
    expect(treeLod(62, 2)).toBe(2);
  });

  it("Lindevang får alle tre arter i rimelige mængder", () => {
    const count: Partial<Record<TreeSpecies, number>> = { oak: 0, birch: 0, spruce: 0 };
    for (const p of ZONES.start.layout()) if (p.kind === "tree") count[treeSpecies(p)]!++;
    for (const s of ["oak", "birch", "spruce"] as const) expect(count[s], JSON.stringify(count)).toBeGreaterThan(30);
  });
});

describe("procedural bark", () => {
  it.each(SPECIES)("%s gentager sig sømløst", (s) => {
    for (const t of [0.13, 0.5, 0.81]) {
      expect(BARKS[s].at(1, t).height).toBeCloseTo(BARKS[s].at(0, t).height, 6);
      expect(BARKS[s].at(t, 1).height).toBeCloseTo(BARKS[s].at(t, 0).height, 6);
    }
  });

  it("birken er lys, egen mørk", () => {
    const mean = (s: TreeSpecies) => {
      const { color } = bakeBark(s, 64);
      let sum = 0;
      for (let i = 0; i < color.length; i += 4) sum += color[i]!;
      return sum / (color.length / 4);
    };
    expect(mean("birch")).toBeGreaterThan(150);
    expect(mean("oak")).toBeLessThan(120);
  });
});
