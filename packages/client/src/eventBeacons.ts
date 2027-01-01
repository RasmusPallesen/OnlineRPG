import * as THREE from "three";
import { ZONES, type GmEventView, type ZoneId } from "@onlinerpg/shared";
import { Nameplate } from "./engine/Nameplate";
import { OVERLAY_LAYER } from "./engine/paintStyles";

/**
 * Spilmesterens begivenheder som lysende søjler i verden (kun for GM-konti, som får rapporten fra serveren):
 * en søjle, en ring på jorden og et skilt med navn og resterende tid. Så kan man gå hen og se, hvad der sker.
 */
export class EventBeacons {
  private readonly items: Array<{ group: THREE.Group; ring: THREE.Mesh; plate: Nameplate; endsAt: number; name: string }> = [];
  private zoneId: ZoneId = "start";
  private events: GmEventView[] = [];
  private clock = 0;

  constructor(private readonly scene: THREE.Scene) {}

  setZone(zone: ZoneId) {
    this.zoneId = zone;
    this.rebuild();
  }

  /** Nye begivenheder fra GM-rapporten; bygger kun om, når listen er ændret. */
  setEvents(events: GmEventView[]) {
    const key = (list: GmEventView[]) => list.map((e) => `${e.id}@${e.endsAt}`).join("|");
    if (key(events) === key(this.events)) return;
    this.events = events;
    this.rebuild();
  }

  private rebuild() {
    for (const i of this.items) {
      this.scene.remove(i.group);
      i.group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      i.plate.dispose();
    }
    this.items.length = 0;
    for (const e of this.events.filter((x) => x.zone === this.zoneId)) {
      const group = new THREE.Group();
      const glow = (opacity: number) => new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending });
      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 46, 20, 1, true), glow(0.16));
      column.position.y = 23;
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 46, 10, 1, true), glow(0.4));
      core.position.y = 23;
      const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.2, 40), glow(0.55));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.15;
      const plate = new Nameplate(e.name, 1, { color: "#ffb45a", showHealth: false, subtitle: "Begivenhed" });
      plate.show();
      plate.sprite.scale.multiplyScalar(2.6);
      plate.sprite.position.y = 7;
      for (const m of [column, core, ring]) {
        m.layers.set(OVERLAY_LAYER);
        group.add(m);
      }
      group.add(plate.sprite);
      group.position.set(e.x, ZONES[this.zoneId].height(e.x, e.z), e.z);
      this.scene.add(group);
      this.items.push({ group, ring, plate, endsAt: e.endsAt, name: e.name });
    }
  }

  update(dt: number) {
    this.clock += dt;
    const now = Date.now();
    for (const i of this.items) {
      const s = 1 + Math.sin(this.clock * 2.4) * 0.12;
      i.ring.scale.set(s, s, 1);
      // Fjern søjlen, når begivenheden er slut (rapporten opdateres kun af og til).
      i.group.visible = i.endsAt > now;
    }
  }
}
