import * as THREE from "three";
import { RESPAWN_POINTS, ZONES, type ZoneId } from "@onlinerpg/shared";
import { OVERLAY_LAYER } from "./engine/paintStyles";

const CHOSEN = new THREE.Color("#ffc46b");
const OTHER = new THREE.Color("#7fc4d8");

/** En ring af runer, tegnet hvidt på gennemsigtigt; farven sættes på materialet. */
function runeRing(): THREE.Texture {
  const S = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const g = canvas.getContext("2d")!;
  g.strokeStyle = "#fff";
  g.lineCap = "round";
  g.translate(S / 2, S / 2);
  g.lineWidth = 3;
  for (const r of [92, 120]) {
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.stroke();
  }
  // Tolv runer: en stav og et par skrå streger hver.
  g.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    g.save();
    g.rotate((i / 12) * Math.PI * 2);
    g.translate(0, -106);
    g.beginPath();
    g.moveTo(0, -8);
    g.lineTo(0, 8);
    for (let k = 0; k <= i % 3; k++) {
      const side = (i + k) % 2 ? 1 : -1;
      g.moveTo(0, -7 + k * 5);
      g.lineTo(side * 6, -3 + k * 5);
    }
    g.stroke();
    g.restore();
  }
  return new THREE.CanvasTexture(canvas);
}

/**
 * Lyset om hjemstenene (6.141): en ring af runer på jorden, gylden ved den sten, man genopstår ved, og svagt blå ved
 * de andre. Selve stenene er en del af byen og lejren (homestone i floddalThings.ts).
 */
export class HomestoneViews {
  private readonly group = new THREE.Group();
  private readonly rings: Array<{ id: string; mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> }> = [];
  private readonly map = runeRing();
  private time = 0;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  setZone(zone: ZoneId) {
    for (const { mesh } of this.rings) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.group.clear();
    this.rings.length = 0;
    for (const p of RESPAWN_POINTS) {
      if (p.zone !== zone) continue;
      const geometry = new THREE.PlaneGeometry(3.6, 3.6, 12, 12).rotateX(-Math.PI / 2);
      // Ringen følger jorden.
      const at = geometry.getAttribute("position");
      const ground = ZONES[zone].height;
      const y = ground(p.x, p.z);
      for (let i = 0; i < at.count; i++) at.setY(i, ground(p.x + at.getX(i), p.z + at.getZ(i)) - y + 0.07);
      const material = new THREE.MeshBasicMaterial({ map: this.map, color: OTHER, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(p.x, y, p.z);
      mesh.layers.set(OVERLAY_LAYER);
      this.group.add(mesh);
      this.rings.push({ id: p.id, mesh });
    }
  }

  update(dt: number, chosen: string | null) {
    this.time += dt;
    for (const { id, mesh } of this.rings) {
      const own = id === chosen;
      mesh.material.color.copy(own ? CHOSEN : OTHER);
      mesh.material.opacity = (own ? 0.7 : 0.3) + 0.12 * Math.sin(this.time * 1.7);
    }
  }
}
