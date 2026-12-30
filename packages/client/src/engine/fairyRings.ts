import { WILDLIFE_SPAWNS } from "@onlinerpg/shared";
import * as THREE from "three";
import { groundAt } from "./floddalCrops";

/** Så langt væk (m) ses svampene. */
const RANGE = 130;
const MUSHROOMS = 26;

/** Heksekredse (6.154): svampene om ellepigernes dansepladser. De ses også om dagen og lyser svagt, når det er nat. */
export class FairyRings {
  readonly object = new THREE.Group();
  private readonly rings: THREE.Group[] = [];
  private readonly stem = new THREE.CylinderGeometry(0.018, 0.028, 0.12, 7).translate(0, 0.06, 0);
  private readonly cap = new THREE.SphereGeometry(0.07, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.72, 1).translate(0, 0.11, 0);
  private readonly pale = new THREE.MeshStandardMaterial({ color: "#d9d2bd", roughness: 0.75 });
  private readonly glow = new THREE.MeshStandardMaterial({ color: "#cbbd9b", roughness: 0.55, emissive: "#8fd8c8", emissiveIntensity: 0 });

  constructor() {
    const place = new THREE.Object3D();
    for (const row of WILDLIFE_SPAWNS) {
      const dance = row.territory?.dance;
      if (!dance) continue;
      const ring = new THREE.Group();
      ring.position.set(row.x, 0, row.z);
      const meshes = [new THREE.InstancedMesh(this.stem, this.pale, MUSHROOMS), new THREE.InstancedMesh(this.cap, this.glow, MUSHROOMS)];
      for (let i = 0; i < MUSHROOMS; i++) {
        // Samme svampe hver gang: pladsen giver tallene.
        const n = (k: number) => Math.abs(Math.sin(row.x * 12.9 + row.z * 78.2 + i * 37.7 + k * 11.3) * 43758.5) % 1;
        const a = ((i + (n(1) - 0.5) * 0.8) / MUSHROOMS) * Math.PI * 2;
        const r = dance + 1.15 + (n(2) - 0.5) * 0.4;
        const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
        place.position.set(x, groundAt(row.x + x, row.z + z) - 0.01, z);
        place.rotation.set((n(3) - 0.5) * 0.4, n(4) * 6, (n(5) - 0.5) * 0.4);
        place.scale.setScalar(0.7 + n(6) * 0.95);
        place.updateMatrix();
        for (const m of meshes) m.setMatrixAt(i, place.matrix);
      }
      for (const m of meshes) m.receiveShadow = true;
      ring.add(...meshes);
      ring.visible = false;
      this.rings.push(ring);
      this.object.add(ring);
    }
  }

  update(eye: THREE.Vector3, darkness: number, time: number) {
    for (const r of this.rings) r.visible = Math.hypot(r.position.x - eye.x, r.position.z - eye.z) < RANGE;
    this.glow.emissiveIntensity = Math.max(0, darkness - 0.3) * (0.5 + 0.12 * Math.sin(time * 0.9));
  }

  dispose() {
    for (const r of this.rings) for (const m of r.children) (m as THREE.InstancedMesh).dispose();
    for (const x of [this.stem, this.cap, this.pale, this.glow]) x.dispose();
  }
}
