import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { OLD_GIRTH, TREE_TRUNK_RADIUS, ZONES, treeSpecies } from "@onlinerpg/shared";
import { OLD_TREE_SHAPES, TREE_LODS, TREE_SHAPES, growTree, meshTree, type TreeSpecies } from "./fractalTree";
import { barkOf, HEIGHT, treeLod } from "./treeField";

const SPECIES = Object.keys(TREE_SHAPES) as TreeSpecies[];

describe("fraktaltræer", () => {
  it.each(SPECIES)("%s: samme frø giver samme træ, andet frø et andet", (s) => {
    const shape = TREE_SHAPES[s];
    expect(growTree(shape, 11)).toEqual(growTree(shape, 11));
    expect(growTree(shape, 11).limbs[1]).not.toEqual(growTree(shape, 12).limbs[1]);
  });

  it.each(SPECIES)("%s: gyldig geometri, der bliver billigere på afstand", (s) => {
    for (const [shape, seed] of [[TREE_SHAPES[s], 11], [TREE_SHAPES[s], 112], [TREE_SHAPES[s], 213], [OLD_TREE_SHAPES[s], 11], [OLD_TREE_SHAPES[s], 112]] as const) {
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
      expect(triangles[0]).toBeLessThan(18500);
      expect(triangles[1]).toBeLessThan(triangles[0]! * 0.65);
      expect(triangles[2]).toBeLessThan(1500);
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

describe("bagt bark", () => {
  it.each(SPECIES)("%s har farve og detaljer på disken", (s) => {
    for (const map of ["color", "detail"]) expect(existsSync(new URL(`../../public/textures/realistic/bark_${barkOf(s)}_${map}.webp`, import.meta.url)), `${s} ${map}`).toBe(true);
  });
});

describe("kronerne", () => {
  /** Kronens bredde og laveste løv i forhold til træets højde. */
  const crown = (s: TreeSpecies, seed: number) => {
    const tree = growTree(TREE_SHAPES[s], seed);
    const { position } = meshTree(TREE_SHAPES[s], tree, seed, 0).leaves;
    let [reach, low] = [0, Infinity];
    for (let i = 0; i < position.length; i += 3) {
      reach = Math.max(reach, Math.hypot(position[i]!, position[i + 2]!));
      low = Math.min(low, position[i + 1]!);
    }
    return { width: (2 * reach) / tree.height, low: low / tree.height };
  };
  it.each(["oak", "beech", "birch", "willow"] as const)("%s: kronen er bred", (s) => {
    for (const seed of [11, 112, 213]) expect(crown(s, seed).width).toBeGreaterThan(0.8);
  });
  it("fyrren har høj, bar stamme og en smal, åben krone", () => {
    for (const seed of [11, 112, 213]) {
      expect(crown("pine", seed).low).toBeGreaterThan(0.45);
      expect(crown("pine", seed).width).toBeLessThan(0.8);
    }
  });
  it("granen er en slank kegle, der ender i en spids", () => {
    for (const seed of [11, 112, 213]) {
      const tree = growTree(TREE_SHAPES.spruce, seed);
      const { position } = meshTree(TREE_SHAPES.spruce, tree, seed, 0).leaves;
      // Kronens bredde (m) i ti lige høje bånd, målt fra stammens fod.
      const width = Array.from({ length: 10 }, () => 0);
      for (let i = 0; i < position.length; i += 3) {
        const band = Math.min(9, Math.max(0, Math.floor((position[i + 1]! / tree.height) * 10)));
        width[band] = Math.max(width[band]!, 2 * Math.hypot(position[i]!, position[i + 2]!));
      }
      expect(Math.max(...width) / tree.height).toBeLessThan(0.65);
      expect(Math.max(...width) / tree.height).toBeGreaterThan(0.33);
      expect(width[9]!).toBeLessThan(width[2]! * 0.5);
      expect(width[6]!).toBeLessThan(width[2]!);
    }
  });
  it.each(SPECIES)("%s: et gammelt træs stamme passer til dets kollision", (s) => {
    for (const seed of [11, 112]) {
      const r = (OLD_TREE_SHAPES[s].radius * HEIGHT[s]) / growTree(OLD_TREE_SHAPES[s], seed).height;
      const solid = TREE_TRUNK_RADIUS * OLD_GIRTH[s]!;
      expect(r / solid).toBeGreaterThan(0.8);
      expect(r / solid).toBeLessThan(1.15);
    }
  });
  it.each(["oak", "beech"] as const)("%s: løvet hænger ikke ned i hovedhøjde", (s) => {
    for (const seed of [11, 112, 213]) expect(crown(s, seed).low).toBeGreaterThan(0.12);
  });
  it.each(SPECIES)("%s: stammen passer til kollisionen (0,3 m ved skala 1)", (s) => {
    for (const seed of [11, 112, 213]) {
      const r = (TREE_SHAPES[s].radius * HEIGHT[s]) / growTree(TREE_SHAPES[s], seed).height;
      expect(r).toBeLessThan(0.38);
      expect(r).toBeGreaterThan(0.12);
    }
  });
});
