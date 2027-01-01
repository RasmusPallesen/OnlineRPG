import * as THREE from "three";
import { GATES, ZONES, gateZone, meets, type Progress, type ZoneId } from "@onlinerpg/shared";

const OPEN = new THREE.Color("#6ec6ff");
const LOCKED = new THREE.Color("#c0503c");

/**
 * Portene til nye områder: en lysende ring, blå når man må gå igennem og rød
 * når kravene ikke er opfyldt. Selve flytningen sker på serveren.
 */
export class GateViews {
  private readonly group = new THREE.Group();
  private readonly rings = new Map<string, { ring: THREE.Mesh; disc: THREE.Mesh }>();
  private time = 0;
  private zone: ZoneId = "start";

  constructor(private readonly scene: THREE.Scene) {
    scene.add(this.group);
    this.rebuild();
  }

  /** Skifter til en anden zones porte. */
  setZone(zone: ZoneId) {
    this.zone = zone;
    this.rebuild();
  }

  /** Tegner portene igen ud fra GATES (når indholdet fra serveren er hentet). */
  rebuild() {
    for (const child of [...this.group.children]) {
      this.group.remove(child);
      (child as THREE.Group).traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
      });
    }
    this.rings.clear();
    for (const gate of Object.values(GATES)) {
      if (gateZone(gate) !== this.zone) continue;
      const g = new THREE.Group();
      g.position.set(gate.x, ZONES[this.zone].height(gate.x, gate.z), gate.z);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.5, 0.12, 8, 32),
        new THREE.MeshBasicMaterial({ color: OPEN }),
      );
      ring.position.y = 1.7;
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(1.45, 32),
        new THREE.MeshBasicMaterial({ color: OPEN, transparent: true, opacity: 0.22, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false }),
      );
      disc.position.y = 1.7;
      g.add(ring, disc);
      this.group.add(g);
      this.rings.set(gate.id, { ring, disc });
    }
  }

  update(dt: number, progress: Progress, camera: THREE.Camera) {
    this.time += dt;
    for (const gate of Object.values(GATES)) {
      if (gateZone(gate) !== this.zone) continue;
      const parts = this.rings.get(gate.id);
      if (!parts) continue;
      const color = meets(gate.requires, progress) ? OPEN : LOCKED;
      (parts.ring.material as THREE.MeshBasicMaterial).color.copy(color);
      (parts.disc.material as THREE.MeshBasicMaterial).color.copy(color);
      (parts.disc.material as THREE.MeshBasicMaterial).opacity = 0.18 + 0.1 * Math.sin(this.time * 2.5);
      // Ringen vender sig mod kameraet (om højre-aksen), så den altid ses som en port.
      const dx = camera.position.x - gate.x;
      const dz = camera.position.z - gate.z;
      const yaw = Math.atan2(dx, dz);
      parts.ring.parent!.rotation.y = yaw;
    }
  }
}
