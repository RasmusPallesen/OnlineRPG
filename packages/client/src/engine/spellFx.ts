import * as THREE from "three";
import { ABILITIES, CLASS_ABILITIES, SPECS, isAbilityId, type AbilityId, type CharacterModel, type SupportSpell } from "@onlinerpg/shared";
import { OVERLAY_LAYER } from "./paintStyles";

/**
 * Partikler til magi: når en formular forberedes (hvirvel mod hånden og en ring
 * om fødderne), affyres (glimt ved hånden og et spor efter projektilet) og
 * rammer (gnister på fjender, stigende lys på venner). Alt er kun til syne;
 * serveren har allerede afgjort, hvad der skete.
 *
 * Partiklerne tegnes på overlay-laget med additiv blanding, så de lyser og ikke
 * får den realistiske stils AO.
 */

export type SpellElement = "fire" | "frost" | "arcane" | "holy" | "nature" | "shadow";

/** Kerne (lys midte) og farve (udkant) pr. magiart. */
const PALETTE: Record<SpellElement, { core: number; glow: number }> = {
  fire: { core: 0xffc04a, glow: 0xff3c00 },
  frost: { core: 0xb8f2ff, glow: 0x1f8fff },
  arcane: { core: 0xe0b8ff, glow: 0x8a2eff },
  holy: { core: 0xfff0a8, glow: 0xffa800 },
  nature: { core: 0xc8ff8a, glow: 0x22c42a },
  shadow: { core: 0xc890ff, glow: 0x5a10d0 },
};

/** Farven på monstrenes formularer følger, hvad de gør, så man kan læse dem på afstand (6.151). */
export const TACTIC_ELEMENT: Record<SupportSpell["kind"], SpellElement> = { heal: "nature", ward: "holy", buff: "fire", control: "shadow" };

/** Evner hvis art ikke følger af projektilet eller klassen. */
const ELEMENT_OVERRIDE: Partial<Record<AbilityId, SpellElement>> = {
  entangle: "nature",
  light_orb: "arcane",
  frost_nova: "frost",
  firestorm: "fire",
  ignite: "fire",
  meteor: "fire",
  spreading_flames: "fire",
  tidal_shield: "frost",
  // Specialiseringer, niveau 16-30: Bølgemagerens vand er frost-blåt, Kampmagikerens ild er ild.
  current_shield: "frost",
  tide_strength: "frost",
  current_haste: "frost",
  maelstrom: "frost",
  gift_of_current: "frost",
  cleansing_wave: "frost",
  riverway: "frost",
  sea_embrace: "frost",
  flame_shield: "fire",
  starfire: "fire",
  flame_pillar: "fire",
  soul_fire: "fire",
  burning_ground: "fire",
  starfall: "fire",
  cold_grip: "frost",
  burning_halo: "fire",
  purgatory: "fire",
};

const CLASS_OF = new Map<AbilityId, CharacterModel>();
for (const [model, ids] of Object.entries(CLASS_ABILITIES) as Array<[CharacterModel, readonly AbilityId[]]>) {
  for (const id of ids) CLASS_OF.set(id, model);
}
for (const id of Object.keys(ABILITIES) as AbilityId[]) {
  const spec = ABILITIES[id].spec;
  if (spec && !CLASS_OF.has(id)) CLASS_OF.set(id, SPECS[spec].model);
}

/** Magiens art for en evne, eller null hvis den ikke er magi (våbenslag, knive). */
export function spellElement(id: string): SpellElement | null {
  if (!isAbilityId(id)) return null;
  const a = ABILITIES[id];
  const model = CLASS_OF.get(id);
  const magic = a.scaling === "spell" || model === "mage" || model === "priest";
  if (!magic) return null;
  const override = ELEMENT_OVERRIDE[id];
  if (override) return override;
  if (a.projectile === "fire" || a.projectile === "frost" || a.projectile === "holy") return a.projectile;
  return model === "mage" ? "arcane" : "holy";
}

/** Projektiltyper der er magi (monstrenes skyggebolte og spillernes formularer). */
export function projectileElement(kind: string | undefined): SpellElement | null {
  return kind === "fire" || kind === "frost" || kind === "holy" || kind === "shadow" ? kind : null;
}

// ---------------------------------------------------------------- partikelpuljen

const CAPACITY = 4000;

const VERTEX = /* glsl */ `
attribute float size;
attribute vec4 tint;
uniform float uScale;
varying vec4 vTint;
void main() {
  vTint = tint;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const FRAGMENT = /* glsl */ `
varying vec4 vTint;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  float a = (1.0 - r);
  a *= a;
  // Lysere midte: de små partikler ser ud som gløder, ikke flade prikker.
  gl_FragColor = vec4(vTint.rgb * (1.0 + 0.8 * a), vTint.a * a);
  #include <colorspace_fragment>
}`;

interface Spawn {
  pos: THREE.Vector3;
  vel?: THREE.Vector3;
  color: THREE.Color;
  life: number;
  size: number;
  alpha?: number;
  /** Tyngdekraft (negativ trækker ned). */
  gravity?: number;
  /** Andel af farten der tabes pr. sekund. */
  drag?: number;
  /** Størrelsen ved slutningen i forhold til starten. */
  grow?: number;
}

export class ParticlePool {
  readonly points: THREE.Points;
  private readonly pos = new Float32Array(CAPACITY * 3);
  private readonly tint = new Float32Array(CAPACITY * 4);
  private readonly size = new Float32Array(CAPACITY);
  private readonly vel = new Float32Array(CAPACITY * 3);
  private readonly rgb = new Float32Array(CAPACITY * 3);
  private readonly age = new Float32Array(CAPACITY);
  private readonly life = new Float32Array(CAPACITY);
  private readonly size0 = new Float32Array(CAPACITY);
  private readonly alpha0 = new Float32Array(CAPACITY);
  private readonly gravity = new Float32Array(CAPACITY);
  private readonly drag = new Float32Array(CAPACITY);
  private readonly grow = new Float32Array(CAPACITY);
  private count = 0;
  private readonly material: THREE.ShaderMaterial;

  /** Lysende partikler lægges til billedet; blod, støv og splinter dækker det, der er bag dem. */
  constructor(blending: THREE.Blending = THREE.AdditiveBlending) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("tint", new THREE.BufferAttribute(this.tint, 4).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("size", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 500 } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.points.layers.set(OVERLAY_LAYER);
  }

  spawn(p: Spawn) {
    if (this.count >= CAPACITY) return;
    const i = this.count++;
    this.pos.set([p.pos.x, p.pos.y, p.pos.z], i * 3);
    this.vel.set(p.vel ? [p.vel.x, p.vel.y, p.vel.z] : [0, 0, 0], i * 3);
    this.rgb.set([p.color.r, p.color.g, p.color.b], i * 3);
    this.age[i] = 0;
    this.life[i] = p.life;
    this.size0[i] = p.size;
    this.alpha0[i] = p.alpha ?? 1;
    this.gravity[i] = p.gravity ?? 0;
    this.drag[i] = p.drag ?? 0;
    this.grow[i] = p.grow ?? 1;
  }

  update(dt: number, camera: THREE.PerspectiveCamera, viewportHeight: number) {
    this.material.uniforms.uScale!.value = viewportHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    let i = 0;
    while (i < this.count) {
      this.age[i]! += dt;
      if (this.age[i]! >= this.life[i]!) {
        this.moveLast(i);
        continue;
      }
      const k = i * 3;
      const d = Math.max(0, 1 - this.drag[i]! * dt);
      this.vel[k]! *= d;
      this.vel[k + 1] = this.vel[k + 1]! * d + this.gravity[i]! * dt;
      this.vel[k + 2]! *= d;
      this.pos[k]! += this.vel[k]! * dt;
      this.pos[k + 1]! += this.vel[k + 1]! * dt;
      this.pos[k + 2]! += this.vel[k + 2]! * dt;
      const t = this.age[i]! / this.life[i]!;
      // Hurtigt ind, langsomt ud.
      const fade = Math.min(1, t / 0.12) * (1 - t);
      this.size[i] = this.size0[i]! * (1 + (this.grow[i]! - 1) * t);
      this.tint.set([this.rgb[k]!, this.rgb[k + 1]!, this.rgb[k + 2]!, this.alpha0[i]! * fade], i * 4);
      i++;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, this.count);
    g.attributes.position!.needsUpdate = true;
    g.attributes.tint!.needsUpdate = true;
    g.attributes.size!.needsUpdate = true;
  }

  private moveLast(i: number) {
    const j = --this.count;
    if (i === j) return;
    for (const [arr, n] of [
      [this.pos, 3], [this.vel, 3], [this.rgb, 3], [this.tint, 4], [this.size, 1], [this.age, 1], [this.life, 1],
      [this.size0, 1], [this.alpha0, 1], [this.gravity, 1], [this.drag, 1], [this.grow, 1],
    ] as Array<[Float32Array, number]>) {
      arr.copyWithin(i * n, j * n, j * n + n);
    }
  }
}

// ---------------------------------------------------------------- effekterne

type PositionFn = () => THREE.Vector3 | null;

interface CastState {
  element: SpellElement;
  hand: PositionFn;
  ground: PositionFn;
  age: number;
  /** Casttid i sekunder; partiklerne tager til, jo nærmere formularen er færdig. */
  duration: number;
  carry: number;
}

interface Timed {
  element: SpellElement;
  at: PositionFn;
  age: number;
  life: number;
  carry: number;
}

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
const tmp = new THREE.Vector3();
const tmpColor = new THREE.Color();

export function randomDir(target = new THREE.Vector3()): THREE.Vector3 {
  const u = Math.random() * 2 - 1;
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(1 - u * u);
  return target.set(r * Math.cos(a), u, r * Math.sin(a));
}

export class SpellEffects {
  private readonly pool = new ParticlePool();
  private readonly casts = new Map<string, CastState>();
  private readonly blessings: Timed[] = [];
  private readonly colors = new Map<SpellElement, { core: THREE.Color; glow: THREE.Color }>();
  private time = 0;

  constructor(scene: THREE.Scene) {
    scene.add(this.pool.points);
    for (const [el, c] of Object.entries(PALETTE) as Array<[SpellElement, { core: number; glow: number }]>) {
      this.colors.set(el, { core: new THREE.Color(c.core), glow: new THREE.Color(c.glow) });
    }
  }

  /** Blanding mellem kerne- og udkantsfarve (0 = kerne). */
  private color(el: SpellElement, mix = Math.sqrt(Math.random())): THREE.Color {
    const c = this.colors.get(el)!;
    return tmpColor.copy(c.core).lerp(c.glow, mix);
  }

  /** En formular forberedes: partikler hvirvler ind mod hånden, og en ring lyser om fødderne. */
  startCast(id: string, element: SpellElement, duration: number, hand: PositionFn, ground: PositionFn) {
    this.casts.set(id, { element, hand, ground, age: 0, duration: Math.max(0.3, duration), carry: 0 });
  }

  stopCast(id: string) {
    this.casts.delete(id);
  }

  /** Formularen slippes: et glimt og en byge gnister fra hånden mod målet. */
  release(from: THREE.Vector3, toward: THREE.Vector3 | null, element: SpellElement) {
    const dir = toward ? tmp.copy(toward).sub(from).setY(0).normalize() : new THREE.Vector3();
    this.pool.spawn({ pos: from, color: this.color(element, 0), life: 0.18, size: 0.9, alpha: 0.9, grow: 1.6 });
    for (let i = 0; i < 28; i++) {
      const v = randomDir().multiplyScalar(rand(0.8, 2.6)).addScaledVector(dir, rand(1.5, 4));
      this.pool.spawn({ pos: from, vel: v, color: this.color(element), life: rand(0.25, 0.45), size: rand(0.12, 0.22), drag: 3 });
    }
  }

  /** Sporet efter et magisk projektil (kaldes hvert billede). */
  trail(pos: THREE.Vector3, element: SpellElement) {
    for (let i = 0; i < 3; i++) {
      const v = randomDir().multiplyScalar(rand(0.2, 0.7));
      const p = tmp.copy(pos).addScaledVector(randomDir(), 0.06);
      this.pool.spawn({ pos: p, vel: v, color: this.color(element, rand(0.2, 1)), life: rand(0.3, 0.5), size: rand(0.18, 0.3), grow: 0.3 });
    }
    this.pool.spawn({ pos, color: this.color(element, 0), life: 0.06, size: 0.55, alpha: 0.8 });
  }

  /** En fjende rammes: et glimt, gnister der springer ud og falder, og lidt glød. */
  hit(at: THREE.Vector3, element: SpellElement) {
    this.pool.spawn({ pos: at, color: this.color(element, 0), life: 0.22, size: 1.3, alpha: 0.9, grow: 1.5 });
    for (let i = 0; i < 46; i++) {
      const v = randomDir().multiplyScalar(rand(1.5, 5));
      v.y = Math.abs(v.y) * 0.8 + 0.6;
      this.pool.spawn({
        pos: at, vel: v, color: this.color(element), life: rand(0.35, 0.7), size: rand(0.1, 0.2), gravity: -7, drag: 1.5,
      });
    }
    for (let i = 0; i < 12; i++) {
      const v = randomDir().multiplyScalar(rand(0.2, 0.6)).setY(rand(0.3, 0.9));
      this.pool.spawn({ pos: at, vel: v, color: this.color(element, 1), life: rand(0.6, 1), size: rand(0.25, 0.4), alpha: 0.35, grow: 1.8 });
    }
  }

  /** En ven (eller en selv) får helbredelse eller en velsignelse: lys der stiger op omkring figuren. */
  bless(at: PositionFn, element: SpellElement) {
    const g = at();
    if (!g) return;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(rand(1.6, 2.2)).setY(0.15);
      this.pool.spawn({ pos: tmp.copy(g).setY(g.y + 0.08), vel: v, color: this.color(element), life: 0.5, size: 0.18, drag: 3 });
    }
    this.blessings.push({ element, at, age: 0, life: 0.9, carry: 0 });
  }

  /** En formular om en selv rammer alle omkring: en ring der farer ud langs jorden. */
  nova(center: THREE.Vector3, radius: number, element: SpellElement) {
    const n = Math.round(40 + radius * 10);
    const speed = radius / 0.45;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.05, 0.05);
      const v = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(speed * rand(0.85, 1.05)).setY(rand(0, 0.6));
      const p = tmp.copy(center).setY(center.y + rand(0.1, 0.6));
      this.pool.spawn({ pos: p, vel: v, color: this.color(element), life: 0.5, size: rand(0.16, 0.3), drag: 1.2 });
    }
  }

  update(dt: number, camera: THREE.PerspectiveCamera, viewportHeight: number) {
    this.time += dt;
    for (const [id, c] of this.casts) {
      const hand = c.hand();
      const ground = c.ground();
      if (!hand || !ground) {
        this.casts.delete(id);
        continue;
      }
      c.age += dt;
      const charge = Math.min(1, c.age / c.duration);
      // Hvirvlen: partikler fødes et stykke fra hånden og suges ind mod den.
      c.carry += dt * (45 + 70 * charge);
      while (c.carry >= 1) {
        c.carry -= 1;
        const off = randomDir().multiplyScalar(rand(0.35, 0.6));
        const life = rand(0.35, 0.55);
        const swirl = new THREE.Vector3(-off.z, 0, off.x).multiplyScalar(2.2);
        const v = off.clone().multiplyScalar(-1 / life).add(swirl);
        this.pool.spawn({ pos: tmp.copy(hand).add(off), vel: v, color: this.color(c.element), life, size: rand(0.1, 0.18), drag: 0.5 });
      }
      // Ringen om fødderne, der drejer rundt.
      for (let k = 0; k < 2; k++) {
        if (Math.random() > dt * 30) continue;
        const a = this.time * 2.5 + k * Math.PI + rand(-0.15, 0.15);
        const r = 0.75;
        const p = tmp.set(ground.x + Math.cos(a) * r, ground.y + 0.05, ground.z + Math.sin(a) * r);
        this.pool.spawn({ pos: p, vel: new THREE.Vector3(0, rand(0.3, 0.8), 0), color: this.color(c.element), life: rand(0.6, 0.9), size: rand(0.14, 0.24) });
      }
      // En lille, voksende kugle i hånden.
      if (Math.random() < dt * 25) {
        this.pool.spawn({ pos: hand, color: this.color(c.element, 0.2), life: 0.12, size: 0.3 + 0.5 * charge, alpha: 0.8 });
      }
    }
    for (let i = this.blessings.length - 1; i >= 0; i--) {
      const b = this.blessings[i]!;
      b.age += dt;
      const g = b.at();
      if (!g || b.age >= b.life) {
        this.blessings.splice(i, 1);
        continue;
      }
      b.carry += dt * 60;
      while (b.carry >= 1) {
        b.carry -= 1;
        const a = Math.random() * Math.PI * 2;
        const r = rand(0.3, 0.55);
        const p = tmp.set(g.x + Math.cos(a) * r, g.y + rand(0, 0.6), g.z + Math.sin(a) * r);
        this.pool.spawn({ pos: p, vel: new THREE.Vector3(0, rand(1.2, 2.2), 0), color: this.color(b.element), life: rand(0.6, 0.9), size: rand(0.12, 0.2) });
      }
    }
    this.pool.update(dt, camera, viewportHeight);
  }
}
