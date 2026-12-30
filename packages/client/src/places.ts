import * as THREE from "three";
import { PLACES, PLACE_KIND_NAMES, ZONES, type ZoneId } from "@onlinerpg/shared";
import { Nameplate } from "./engine/Nameplate";

/**
 * Steder spilmesteren har skabt: en lille stenbunke med en flamme og et skilt med navnet. Tegnes ud fra PLACES
 * (som klienten får fra serveren) for den zone, man er i, og tegnes igen, når der kommer nyt indhold.
 */
export class PlaceViews {
  private readonly groups: THREE.Group[] = [];
  private readonly plates: Nameplate[] = [];
  private flames: THREE.Mesh[] = [];
  private zoneId: ZoneId = "start";
  private clock = 0;

  constructor(private readonly scene: THREE.Scene) {}

  setZone(zone: ZoneId) {
    this.zoneId = zone;
    this.rebuild();
  }

  rebuild() {
    for (const g of this.groups) {
      this.scene.remove(g);
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
    }
    for (const p of this.plates) p.dispose();
    this.groups.length = 0;
    this.plates.length = 0;
    this.flames = [];
    const stone = new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 1 });
    for (const place of Object.values(PLACES).filter((p) => p.zone === this.zoneId)) {
      const g = new THREE.Group();
      const sizes = [0.62, 0.45, 0.3];
      let y = 0;
      sizes.forEach((r, i) => {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r), stone);
        rock.position.set(i === 0 ? 0 : (i % 2 ? 0.08 : -0.06), y + r * 0.75, 0);
        rock.rotation.set(i * 1.1, i * 0.7, 0);
        g.add(rock);
        y += r * 1.15;
      });
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.6, 8), new THREE.MeshBasicMaterial({ color: 0xffa23a }));
      flame.position.y = y + 0.35;
      g.add(flame);
      this.flames.push(flame);
      const plate = new Nameplate(place.name, 1, { color: "#ffd36b", showHealth: false, subtitle: PLACE_KIND_NAMES[place.kind] });
      plate.show();
      plate.sprite.scale.multiplyScalar(2.2);
      plate.sprite.position.y = y + 1.8;
      g.add(plate.sprite);
      this.plates.push(plate);
      g.position.set(place.x, ZONES[this.zoneId].height(place.x, place.z), place.z);
      this.scene.add(g);
      this.groups.push(g);
    }
  }

  update(dt: number) {
    this.clock += dt;
    this.flames.forEach((f, i) => {
      const s = 1 + Math.sin(this.clock * 9 + i) * 0.12;
      f.scale.set(s, 1 + Math.sin(this.clock * 7 + i * 2) * 0.18, s);
    });
  }
}
