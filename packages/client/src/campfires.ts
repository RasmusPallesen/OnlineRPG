import * as THREE from "three";
import { CAMPFIRE_HITS, type CampfireState } from "@onlinerpg/shared";
import { Mason, archMaterial } from "./engine/architecture";
import { DARK, MOSSY, c } from "./engine/floddalThings";
import { addGlow } from "./engine/heldTorch";
import { OVERLAY_LAYER } from "./engine/paintStyles";
import { createRealisticFlame, type Flame } from "./engine/torchFlame";

/** Lysets rækkevidde og styrke: et bål lyser længere end en fakkel. */
const RANGE = 24;
const POWER = 26;
/** Med så meget brænde (s) brænder det med fuld flamme; under det bliver flammen lavere. */
const FULL = 420;
const PUFFS = 6;

/** Flammernes størrelse (0-1) efter brændet; 0 = kun gløder. */
export const flameSize = (fuel: number) => (fuel <= 0 ? 0 : 0.55 + 0.45 * Math.min(1, fuel / FULL));

/** Sten, aske og brændet, der læner sig mod midten. */
function buildPit(m: Mason) {
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.2832;
    const r = 0.12 + m.rng() * 0.06;
    m.lathe(Math.cos(a) * 0.62, Math.sin(a) * 0.62, [[r * 0.9, -0.12], [r, r * 0.7], [r * 0.55, r * 1.5], [0, r * 1.6]], 6, "rubble", MOSSY, m.rng() * 6, [0.5, 0.9, 1, 1]);
  }
  m.lathe(0, 0, [[0.56, -0.02], [0.4, 0.05], [0, 0.08]], 10, "plaster", c(0x1a1512));
  for (let i = 0; i < 6; i++) {
    const a = i * 1.0472 + 0.3;
    const lean = 0.34 + m.rng() * 0.12;
    m.beam([Math.cos(a) * 0.46, 0.06, Math.sin(a) * 0.46], [Math.cos(a) * -0.06, lean, Math.sin(a) * -0.06], 0.09, 0.09, DARK);
  }
}

/** En blød, rund plet; til røgen og gløderne. */
function softDot(): THREE.Texture {
  const S = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const g = canvas.getContext("2d")!;
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.5, "rgba(255,255,255,0.4)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(canvas);
}

interface FireView {
  state: CampfireState;
  root: THREE.Group;
  flames: Array<{ flame: Flame; base: number }>;
  embers: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  smoke: THREE.Sprite[];
  /** Den viste flamme glider hen mod `flameSize`. */
  size: number;
  fuel: number;
  hp: number;
}

/** Hvad der kan høres: der kom brænde på, eller nogen trampede i bålet. */
export type FireNoise = "flare" | "stamp";

/** Lejrbålene (6.158), som serveren har dem. */
export class CampfireViews {
  private readonly group = new THREE.Group();
  private readonly fires = new Map<string, FireView>();
  private pit: { geometry: THREE.BufferGeometry; material: THREE.Material } | null = null;
  private readonly dot = softDot();
  private time = 0;

  constructor(
    scene: THREE.Scene,
    private readonly noise: (kind: FireNoise, at: { x: number; y: number; z: number }) => void,
  ) {
    scene.add(this.group);
  }

  /** `fresh`: tændt, mens man ser på (ikke et, der allerede var der, da man kom). */
  add(id: string, state: CampfireState, fresh: boolean) {
    this.remove(id, false);
    if (!this.pit) {
      const mason = new Mason(6157);
      mason.place(0, 0, 0, 0);
      buildPit(mason);
      const mesh = mason.build(archMaterial());
      this.pit = { geometry: mesh.geometry, material: mesh.material as THREE.Material };
    }
    const root = new THREE.Group();
    root.position.set(state.x, state.y, state.z);
    const pit = new THREE.Mesh(this.pit.geometry, this.pit.material);
    pit.castShadow = pit.receiveShadow = true;
    // Bålene ligner ikke helt hinanden.
    pit.rotation.y = (state.x * 7.3 + state.z * 3.1) % 6.28;
    root.add(pit);
    const flames = [[0, 0, 1.75], [0.17, 0.1, 1.2], [-0.16, 0.09, 1.3], [0.02, -0.18, 1.1]].map(([x, z, base], i) => {
      const flame = createRealisticFlame(state.x + i * 2.1, base!);
      flame.object.position.set(x!, 0.1, z!);
      root.add(flame.object);
      return { flame, base: base! };
    });
    const embers = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: this.dot, color: "#ff5a1a", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    );
    embers.position.y = 0.11;
    embers.layers.set(OVERLAY_LAYER);
    root.add(embers);
    const smoke = Array.from({ length: PUFFS }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dot, color: "#8c8a88", transparent: true, depthWrite: false, opacity: 0 }));
      s.layers.set(OVERLAY_LAYER);
      root.add(s);
      return s;
    });
    this.group.add(root);
    const view: FireView = { state, root, flames, embers, smoke, size: fresh ? 0 : flameSize(state.fuel), fuel: state.fuel, hp: state.hp };
    const light = new THREE.Group();
    light.position.y = 0.75;
    root.add(light);
    addGlow(light, { color: "#ff8f3c", range: RANGE, power: () => POWER * view.size, flicker: 1 });
    this.fires.set(id, view);
    if (fresh) this.noise("flare", root.position);
  }

  /** Brænde på eller et tramp: det kan høres og ses. */
  changed(id: string) {
    const v = this.fires.get(id);
    if (!v) return;
    if (v.state.fuel > v.fuel) this.noise("flare", v.root.position);
    if (v.state.hp < v.hp) this.noise("stamp", v.root.position);
    v.fuel = v.state.fuel;
    v.hp = v.state.hp;
  }

  remove(id: string, live = true) {
    const v = this.fires.get(id);
    if (!v) return;
    this.fires.delete(id);
    // Forsvandt det, mens det brændte, blev det trampet ud.
    if (live && v.fuel > 0) this.noise("stamp", v.root.position);
    v.root.removeFromParent();
    v.embers.geometry.dispose();
    v.embers.material.dispose();
    for (const s of v.smoke) s.material.dispose();
    for (const { flame } of v.flames) flame.object.traverse((o) => o instanceof THREE.Points && o.geometry.dispose());
  }

  clear() {
    for (const id of [...this.fires.keys()]) this.remove(id, false);
  }

  get(id: string): CampfireState | null {
    return this.fires.get(id)?.state ?? null;
  }

  all(): Array<{ id: string; state: CampfireState }> {
    return [...this.fires].map(([id, { state }]) => ({ id, state }));
  }

  /** Bålet nærmest `p` inden for `range` meter. */
  nearest(p: { x: number; z: number }, range: number, lit = false): { id: string; state: CampfireState; d: number } | null {
    let best: { id: string; state: CampfireState; d: number } | null = null;
    for (const [id, { state }] of this.fires) {
      const d = Math.hypot(state.x - p.x, state.z - p.z);
      if (d <= range && (!lit || state.fuel > 0) && (!best || d < best.d)) best = { id, state, d };
    }
    return best;
  }

  update(dt: number, eye: THREE.Vector3) {
    this.time += dt;
    for (const v of this.fires.values()) {
      // Trampet i stykker brænder det lavere.
      const goal = flameSize(v.state.fuel) * (0.6 + (0.4 * v.state.hp) / CAMPFIRE_HITS);
      v.size += (goal - v.size) * Math.min(1, dt * 2.5);
      v.root.visible = v.root.position.distanceToSquared(eye) < 250 ** 2;
      if (!v.root.visible) continue;
      for (const { flame, base } of v.flames) {
        flame.object.visible = v.size > 0.03;
        flame.object.scale.setScalar(base * v.size);
        if (flame.object.visible) flame.update(this.time);
      }
      v.embers.material.opacity = 0.65 + 0.2 * Math.sin(this.time * 1.9 + v.root.position.x);
      v.smoke.forEach((s, i) => {
        const life = (this.time * 0.13 + i / PUFFS) % 1;
        s.position.set(Math.sin(i * 2.4 + life * 2) * 0.25 + life * 0.5, 0.9 + life * 3.6, Math.cos(i * 1.7 + life * 2) * 0.25);
        s.scale.setScalar(0.5 + life * 1.5);
        s.material.opacity = 0.13 * Math.sin(Math.PI * Math.sqrt(life));
      });
    }
  }
}
