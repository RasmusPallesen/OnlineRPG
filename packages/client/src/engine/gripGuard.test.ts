import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { GripGuard, Profile, moveHand } from "./gripGuard";

const bone = (name: string, parent: THREE.Object3D, y: number) => {
  const b = new THREE.Bone();
  b.name = name;
  b.position.y = y;
  parent.add(b);
  return b;
};

/** En lodret krop (cylinder på 15 cm) og en højre arm, der strækker sig langs +X mod den. */
function dummy() {
  const root = new THREE.Group(), pelvis = bone("pelvis", root, 0), upper = bone("upperarm_r", root, 0);
  upper.position.set(-0.75, 0.5, 0);
  upper.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2 + 0.5);
  const lower = bone("lowerarm_r", upper, 0.27);
  lower.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.9);
  const hand = bone("hand_r", lower, 0.25), bones = [pelvis, upper, lower, hand];
  root.updateMatrixWorld(true);
  const g = new THREE.CylinderGeometry(0.15, 0.15, 1.2, 24, 12);
  g.translate(0, 0.5, 0);
  const n = g.attributes.position!.count;
  g.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint16Array(n * 4), 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), 4));
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
  root.add(mesh);
  mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  // Et "sværd", der peger videre ud af hånden og ind gennem kroppen.
  const sword = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.8, 0.02));
  sword.position.y = 0.45;
  hand.add(sword);
  const deepest = () => {
    root.updateMatrixWorld(true);
    let d = 0;
    for (let y = -0.3; y <= 0.4; y += 0.02) { const p = new THREE.Vector3(0, y, 0).applyMatrix4(sword.matrixWorld); d = Math.max(d, 0.15 - Math.hypot(p.x, p.z)); }
    return d;
  };
  return { root, upper, lower, hand, sword, deepest };
}

describe("udstyr i hænderne holdes ude af kroppen", () => {
  it("en profil kender afstanden til huden hele vejen rundt", () => {
    const p = new Profile(0, 1);
    for (let y = 0; y <= 1; y += 0.02) for (let a = 0; a < 64; a++) p.add(new THREE.Vector3(Math.cos(a / 10.19) * 0.1, y, Math.sin(a / 10.19) * 0.1));
    p.close();
    expect(p.depth(new THREE.Vector3(0.04, 0.5, 0))).toBeCloseTo(0.06, 2);
    expect(p.depth(new THREE.Vector3(0.2, 0.5, 0))).toBe(0);
    expect(p.depth(new THREE.Vector3(0, 1.2, 0))).toBe(0);
  });

  it("hånden flyttes, uden at armens stykker ændrer længde", () => {
    const { upper, lower, hand } = dummy(), at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
    const before = at(hand), a = at(upper).distanceTo(at(lower)), b = at(lower).distanceTo(at(hand));
    moveHand(upper, lower, hand, new THREE.Vector3(-0.05, 0.03, 0.02));
    expect(at(hand).distanceTo(before.add(new THREE.Vector3(-0.05, 0.03, 0.02)))).toBeLessThan(1e-3);
    expect(at(upper).distanceTo(at(lower))).toBeCloseTo(a, 5);
    expect(at(lower).distanceTo(at(hand))).toBeCloseTo(b, 5);
  });

  it("et våben gennem kroppen drejes fri, og animationens stilling kommer tilbage", () => {
    const { root, hand, sword, deepest } = dummy(), start = hand.quaternion.clone();
    expect(deepest()).toBeGreaterThan(0.1);
    const guard = new GripGuard(root, root, [{ item: sword, side: "r", strapped: false }]);
    guard.update(1 / 60);
    expect(deepest()).toBeLessThan(0.005);
    guard.release();
    expect(hand.quaternion.angleTo(start)).toBeLessThan(1e-6);
    // Klippet står stille i mange billeder: rettelsen må ikke vokse.
    for (let i = 0; i < 60; i++) { guard.release(); guard.update(1 / 60); }
    const once = hand.quaternion.clone();
    guard.release();
    guard.update(1 / 60);
    expect(hand.quaternion.angleTo(once)).toBeLessThan(0.02);
    expect(deepest()).toBeLessThan(0.005);
  });
});
