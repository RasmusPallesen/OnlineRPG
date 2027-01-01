import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { animationGap, boundFigure, castsShadow } from "./figureLod";

describe("figurer langt væk", () => {
  it("skyggen slukkes lidt længere ude, end den tændes", () => {
    expect(castsShadow(19, 1.8, false)).toBe(true);
    expect(castsShadow(21, 1.8, false)).toBe(false);
    expect(castsShadow(21, 1.8, true)).toBe(true);
    expect(castsShadow(23, 1.8, true)).toBe(false);
    expect(castsShadow(35, 3.6, false)).toBe(true);
  });

  it("bevæges hvert billede tæt på og sjældnere, jo længere væk de er", () => {
    expect(animationGap(29, 1.8)).toBe(0);
    expect(animationGap(31, 1.8)).toBeCloseTo(0.05);
    expect(animationGap(90, 1.8)).toBeCloseTo(1 / 12);
    expect(animationGap(40, 3.6)).toBe(0);
  });

  it("grænsen følger figuren, også når modellen er skaleret", () => {
    const geometry = new THREE.BufferGeometry();
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
    mesh.scale.setScalar(0.01);
    const root = new THREE.Group().add(mesh);
    root.position.set(50, 3, -20);
    boundFigure(root, 2);
    root.position.x = 80;
    root.updateMatrixWorld(true);
    const world = mesh.boundingSphere!.clone().applyMatrix4(mesh.matrixWorld);
    expect(world.center.distanceTo(new THREE.Vector3(80, 4, -20))).toBeLessThan(1e-6);
    expect(world.radius).toBeCloseTo(5);
  });
});
