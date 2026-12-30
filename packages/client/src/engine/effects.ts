import * as THREE from "three";
import { OVERLAY_LAYER } from "./paintStyles";

/** Skadetal og helbredelse der svæver op over en figur og toner ud. */
export class FloatingTexts {
  private readonly items: Array<{ sprite: THREE.Sprite; age: number; life: number; rise: number }> = [];

  constructor(private readonly scene: THREE.Scene) {}

  spawn(position: THREE.Vector3, text: string, color: string, size = 1) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    const font = "bold 44px system-ui, sans-serif";
    ctx.font = font;
    // Ord som "Absorberet" er bredere end et tal; lærredet følger teksten.
    canvas.width = Math.max(128, Math.ceil(ctx.measureText(text).width) + 16);
    canvas.height = 64;
    ctx.font = font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 7;
    ctx.strokeStyle = "rgba(0,0,0,0.8)";
    ctx.strokeText(text, canvas.width / 2, 32);
    ctx.fillStyle = color;
    ctx.fillText(text, canvas.width / 2, 32);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: texture, depthWrite: false, depthTest: false, transparent: true }),
    );
    sprite.renderOrder = 20;
    sprite.layers.set(OVERLAY_LAYER);
    sprite.scale.set(((0.6 * canvas.width) / 64) * size, 0.6 * size, 1);
    // Lidt tilfældig sideforskydning, så tal der kommer tæt, ikke ligger oven i hinanden.
    sprite.position.copy(position).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6));
    this.scene.add(sprite);
    this.items.push({ sprite, age: 0, life: 1.2, rise: 1.4 });
  }

  update(dt: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i]!;
      item.age += dt;
      item.sprite.position.y += (item.rise * dt) / item.life;
      item.sprite.material.opacity = Math.min(1, 2 * (1 - item.age / item.life));
      if (item.age >= item.life) {
        item.sprite.removeFromParent();
        item.sprite.material.map?.dispose();
        item.sprite.material.dispose();
        this.items.splice(i, 1);
      }
    }
  }
}

export type ProjectileKind = "fire" | "frost" | "knife" | "bolt" | "shadow" | "holy";

const PROJECTILE_STYLE: Record<ProjectileKind, { color: number; radius: number; speed: number }> = {
  fire: { color: 0xff7a1a, radius: 0.22, speed: 24 },
  frost: { color: 0x7fe0ff, radius: 0.2, speed: 26 },
  knife: { color: 0xd8d8d8, radius: 0.1, speed: 30 },
  bolt: { color: 0x8a6a40, radius: 0.08, speed: 30 },
  shadow: { color: 0xb05cff, radius: 0.22, speed: 20 },
  holy: { color: 0xffe68a, radius: 0.24, speed: 24 },
};

/**
 * Projektiler er kun til syne: skaden er allerede afgjort på serveren.
 * De følger målet og kalder `onHit`, når de rammer.
 */
export class Projectiles {
  private readonly items: Array<{
    mesh: THREE.Mesh;
    target: () => THREE.Vector3 | null;
    speed: number;
    onHit: () => void;
    age: number;
    kind: ProjectileKind;
  }> = [];
  private readonly geometry = new THREE.SphereGeometry(1, 10, 8);
  private readonly materials = new Map<ProjectileKind, THREE.MeshBasicMaterial>();

  /** onMove kaldes hvert billede med projektilets plads (til partikelspor). */
  constructor(
    private readonly scene: THREE.Scene,
    private readonly onMove?: (kind: ProjectileKind, position: THREE.Vector3) => void,
  ) {}

  spawn(kind: ProjectileKind, from: THREE.Vector3, target: () => THREE.Vector3 | null, onHit: () => void) {
    const style = PROJECTILE_STYLE[kind];
    let material = this.materials.get(kind);
    if (!material) {
      material = new THREE.MeshBasicMaterial({ color: style.color });
      this.materials.set(kind, material);
    }
    const mesh = new THREE.Mesh(this.geometry, material);
    mesh.scale.setScalar(style.radius);
    mesh.position.copy(from);
    this.scene.add(mesh);
    this.items.push({ mesh, target, speed: style.speed, onHit, age: 0, kind });
  }

  update(dt: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i]!;
      p.age += dt;
      const target = p.target();
      const step = p.speed * dt;
      const arrived = !target || p.mesh.position.distanceTo(target) <= step || p.age > 3;
      if (arrived) {
        p.mesh.removeFromParent();
        this.items.splice(i, 1);
        p.onHit();
        continue;
      }
      p.mesh.position.add(target.clone().sub(p.mesh.position).normalize().multiplyScalar(step));
      this.onMove?.(p.kind, p.mesh.position);
    }
  }
}

/** Ring på jorden under det valgte mål. */
export class TargetRing {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.MeshBasicMaterial;
  private time = 0;

  constructor(scene: THREE.Scene) {
    this.material = new THREE.MeshBasicMaterial({
      color: 0xff4a3a,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.9, 40), this.material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Placér ringen under en figur, eller skjul den (null). */
  update(dt: number, position: THREE.Vector3 | null, hostile: boolean) {
    this.mesh.visible = position !== null;
    if (!position) return;
    this.time += dt;
    this.mesh.position.set(position.x, position.y + 0.06, position.z);
    this.mesh.scale.setScalar(1 + Math.sin(this.time * 4) * 0.05);
    this.material.color.set(hostile ? 0xff4a3a : 0x6ad35f);
  }
}

/**
 * Glimtende markører over lig med bytte til en selv. Alle markører deler
 * tekstur og materiale og animeres samlet.
 */
export class LootMarkers {
  private readonly markers = new Map<THREE.Object3D, () => THREE.Vector3>();
  private readonly material: THREE.SpriteMaterial;
  private readonly sparkMaterial: THREE.SpriteMaterial;
  private time = 0;

  constructor(private readonly scene: THREE.Scene) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,245,200,1)");
    g.addColorStop(0.25, "rgba(255,210,80,0.9)");
    g.addColorStop(1, "rgba(255,180,40,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    // Almindelig blanding (ikke additiv), så glimtet også ses mod det lyse græs.
    // Halv styrke, så glimtet ikke overdøver liget.
    this.material = new THREE.SpriteMaterial({ map: texture, transparent: true, opacity: 0.5, depthWrite: false });
    this.sparkMaterial = new THREE.SpriteMaterial({ map: texture, color: 0xfff0a0, transparent: true, opacity: 0.5, depthWrite: false });
  }

  /** En markør der følger `position` (fx et lig der er faldet om). Fjernes med `remove`. */
  create(position: () => THREE.Vector3): THREE.Object3D {
    const group = new THREE.Group();
    const glow = new THREE.Sprite(this.material);
    // Overlay-laget: ellers regner den realistiske stils AO på de gennemsigtige
    // firkanter, og glimtet bliver til sorte felter.
    glow.layers.set(OVERLAY_LAYER);
    glow.scale.setScalar(1.4);
    glow.position.y = 0.7;
    group.add(glow);
    for (let i = 0; i < 6; i++) {
      const spark = new THREE.Sprite(this.sparkMaterial);
      spark.layers.set(OVERLAY_LAYER);
      spark.scale.setScalar(0.22);
      spark.userData.phase = (i / 6) * Math.PI * 2;
      group.add(spark);
    }
    this.markers.set(group, position);
    this.scene.add(group);
    group.position.copy(position());
    return group;
  }

  remove(marker: THREE.Object3D) {
    this.markers.delete(marker);
    marker.removeFromParent();
  }

  update(dt: number) {
    this.time += dt;
    const t = this.time;
    for (const [group, position] of this.markers) {
      group.position.copy(position());
      const [glow, ...sparks] = group.children;
      glow!.scale.setScalar(1.3 + Math.sin(t * 4) * 0.25);
      sparks.forEach((s) => {
        const phase = s.userData.phase as number;
        const a = phase + t * 1.6;
        const rise = (t * 0.6 + phase / (Math.PI * 2)) % 1;
        s.position.set(Math.cos(a) * 0.6, 0.3 + rise * 1.6, Math.sin(a) * 0.6);
        s.scale.setScalar(0.45 * (1 - rise));
      });
    }
  }
}
