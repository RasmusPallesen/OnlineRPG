import * as THREE from "three";
import type { HeavyEvent } from "@onlinerpg/shared";
import type { Material } from "./monsterVoices";
import { OVERLAY_LAYER } from "./paintStyles";
import { keepWarm } from "./warmup";
import { ParticlePool, rand, randomDir } from "./spellFx";
import type { Weight } from "./strike";

/**
 * Det, man ser, når våben mødes (6.149): sporet efter klingen, gnister, splinter, blod og støv,
 * og feltet på jorden, når et tungt angreb er på vej.
 */

// ---------------------------------------------------------------- partikler

const COLOR = {
  spark: new THREE.Color(0xffc46a),
  blood: new THREE.Color(0x5c0a08),
  bone: new THREE.Color(0xb8ab8c),
  dust: new THREE.Color(0x6b6052),
};

export class ImpactEffects {
  private readonly bright = new ParticlePool();
  private readonly solid = new ParticlePool(THREE.NormalBlending);
  private readonly tmp = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    scene.add(this.bright.points, this.solid.points);
  }

  /** Et våben rammer. `dx, dz` er slagets retning (væk fra den, der slår). */
  hit(at: THREE.Vector3, dx: number, dz: number, material: Material, weight: Weight, blood: boolean) {
    const big = weight === "light" ? 1 : 2;
    if (material === "flesh") {
      if (blood) this.spray(this.solid, at, dx, dz, COLOR.blood, 7 * big, { speed: 2.4, size: 0.09, life: 0.5, alpha: 0.9 });
      else this.spray(this.solid, at, dx, dz, COLOR.dust, 4 * big, { speed: 1.4, size: 0.16, life: 0.4, alpha: 0.4 });
    } else if (material === "bone") {
      this.spray(this.solid, at, dx, dz, COLOR.bone, 8 * big, { speed: 3, size: 0.07, life: 0.6, alpha: 1 });
      this.spray(this.solid, at, dx, dz, COLOR.dust, 3 * big, { speed: 0.8, size: 0.3, life: 0.7, alpha: 0.25 });
    } else this.sparks(at, dx, dz, 10 * big);
    // Et kort glimt, så øjet ser, hvor slaget faldt.
    this.bright.spawn({ pos: at, color: COLOR.spark, life: 0.1, size: 0.35 * big, alpha: 0.5, grow: 1.5 });
  }

  /** Metal mod metal: en parering, et skjold eller en rustning. */
  sparks(at: THREE.Vector3, dx: number, dz: number, count = 14) {
    this.spray(this.bright, at, dx, dz, COLOR.spark, count, { speed: 4.2, size: 0.07, life: 0.35, alpha: 1 });
  }

  /** Støv langs jorden, når et tungt slag rammer den. */
  slam(center: THREE.Vector3, radius: number, rotY: number, angle: number, width = 0) {
    if (width) return this.track(center, radius, rotY, width);
    const n = Math.round(radius * 14);
    const half = THREE.MathUtils.degToRad(Math.min(360, angle)) / 2;
    for (let i = 0; i < n; i++) {
      const a = rotY + rand(-half, half);
      const r = Math.sqrt(Math.random()) * radius;
      const out = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      const pos = this.tmp.copy(center).addScaledVector(out, r).setY(center.y + 0.1);
      this.solid.spawn({ pos, vel: out.multiplyScalar(rand(0.6, 1.8)).setY(rand(0.4, 1.6)), color: COLOR.dust, life: rand(0.6, 1.1), size: rand(0.3, 0.6), alpha: 0.4, drag: 2.5, grow: 2 });
    }
  }

  /** Støvet efter et stormløb: langs hele banen, og det rejser sig, hvor dyret er nået til. */
  private track(from: THREE.Vector3, length: number, rotY: number, width: number) {
    const ahead = new THREE.Vector3(Math.sin(rotY), 0, Math.cos(rotY));
    const n = Math.round(length * 7);
    for (let i = 0; i < n; i++) {
      const side = rand(-width / 2, width / 2);
      const pos = this.tmp.copy(from).addScaledVector(ahead, ((i + Math.random()) / n) * length);
      pos.x += ahead.z * side;
      pos.z -= ahead.x * side;
      pos.y = from.y + 0.1;
      const vel = ahead.clone().multiplyScalar(rand(0.5, 2.5)).setY(rand(0.5, 1.6));
      this.solid.spawn({ pos, vel, color: COLOR.dust, life: rand(0.6, 1.2), size: rand(0.3, 0.6), alpha: 0.4, drag: 2.5, grow: 2 });
    }
  }

  private spray(pool: ParticlePool, at: THREE.Vector3, dx: number, dz: number, color: THREE.Color, count: number, o: { speed: number; size: number; life: number; alpha: number }) {
    for (let i = 0; i < count; i++) {
      const vel = randomDir().multiplyScalar(o.speed * rand(0.25, 0.7));
      vel.x += dx * o.speed * rand(0.2, 0.8);
      vel.z += dz * o.speed * rand(0.2, 0.8);
      vel.y += o.speed * 0.3;
      pool.spawn({ pos: at, vel, color, life: o.life * rand(0.6, 1.2), size: o.size * rand(0.6, 1.4), alpha: o.alpha, gravity: -8, drag: 1.2 });
    }
  }

  update(dt: number, camera: THREE.PerspectiveCamera, viewportHeight: number) {
    this.bright.update(dt, camera, viewportHeight);
    this.solid.update(dt, camera, viewportHeight);
  }
}

// ---------------------------------------------------------------- sporet efter klingen

/** Den del af en figur, sporet skal bruge. */
export interface Swinger {
  readonly swinging: boolean;
  bladePoints(tip: THREE.Vector3, base: THREE.Vector3): boolean;
}

const TRAIL_LIFE = 0.14;
const TRAIL_SAMPLES = 24;
/** Punkter mellem to billeder, så buen er rund, også når våbnet er hurtigt. */
const TRAIL_STEPS = 4;
const TRAIL_POINTS = (TRAIL_SAMPLES - 1) * TRAIL_STEPS + 1;

interface Trail {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  samples: Array<{ tip: THREE.Vector3; base: THREE.Vector3; age: number }>;
}

/** Fælles for alle spor: et nyt materiale til hvert sving skulle have sin shader oversat hver gang. */
const TRAIL_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xdfe8f2, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
keepWarm("trail", () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(9, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(12, 4));
  const mesh = new THREE.Mesh(geometry, TRAIL_MATERIAL);
  mesh.layers.set(OVERLAY_LAYER);
  return mesh;
});

export class BladeTrails {
  private readonly trails = new Map<Swinger, Trail>();

  constructor(private readonly scene: THREE.Scene) {}

  /** Kaldes for hver figur hvert billede, efter dens bevægelse er regnet ud. */
  track(view: Swinger) {
    if (!view.swinging) return;
    const tip = new THREE.Vector3();
    const base = new THREE.Vector3();
    if (!view.bladePoints(tip, base)) return;
    let trail = this.trails.get(view);
    if (!trail) this.trails.set(view, (trail = this.create()));
    trail.samples.unshift({ tip, base, age: 0 });
    if (trail.samples.length > TRAIL_SAMPLES) trail.samples.pop();
  }

  update(dt: number) {
    for (const [view, trail] of this.trails) {
      for (const s of trail.samples) s.age += dt;
      while (trail.samples.length && trail.samples.at(-1)!.age > TRAIL_LIFE) trail.samples.pop();
      if (trail.samples.length === 0) {
        trail.mesh.removeFromParent();
        trail.mesh.geometry.dispose();
        this.trails.delete(view);
      } else this.draw(trail);
    }
  }

  private create(): Trail {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 6), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 8), 4).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i + 1 < TRAIL_POINTS; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, TRAIL_MATERIAL);
    mesh.frustumCulled = false;
    mesh.renderOrder = 7;
    mesh.layers.set(OVERLAY_LAYER);
    this.scene.add(mesh);
    return { mesh, samples: [] };
  }

  private draw({ mesh, samples }: Trail) {
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
    const col = mesh.geometry.attributes.color as THREE.BufferAttribute;
    let n = 0;
    const put = (a: number, b: number, f: number) => {
      for (const [k, key] of (["tip", "base"] as const).entries()) {
        curve(samples, key, a, f);
        pos.setXYZ(n * 2 + k, curvePoint.x, curvePoint.y, curvePoint.z);
      }
      const fade = Math.max(0, 1 - THREE.MathUtils.lerp(samples[a]!.age, samples[b]!.age, f) / TRAIL_LIFE);
      col.setXYZW(n * 2, 1, 1, 1, 0.55 * fade * fade);
      col.setXYZW(n * 2 + 1, 1, 1, 1, 0);
      n++;
    };
    for (let i = 0; i + 1 < samples.length; i++) for (let k = 0; k < TRAIL_STEPS; k++) put(i, i + 1, k / TRAIL_STEPS);
    put(samples.length - 1, samples.length - 1, 0);
    pos.needsUpdate = true;
    col.needsUpdate = true;
    mesh.geometry.setDrawRange(0, Math.max(0, n - 1) * 6);
  }
}

const curvePoint = new THREE.Vector3();
/** Catmull-Rom gennem prøverne: punktet mellem nummer `i` og `i + 1`. */
function curve(samples: Trail["samples"], key: "tip" | "base", i: number, t: number) {
  const at = (j: number) => samples[THREE.MathUtils.clamp(j, 0, samples.length - 1)]![key];
  const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
  curvePoint.set(f(p0.x, p1.x, p2.x, p3.x), f(p0.y, p1.y, p2.y, p3.y), f(p0.z, p1.z, p2.z, p3.z));
}

// ---------------------------------------------------------------- varslet på jorden

const RINGS = 14;
const SPOKES = 56;
/** Feltet er fyldt så lang tid (s), før slaget falder, så beskeden om at flytte sig også når frem i tide. */
const EARLY_S = 0.15;

const GROUND_VERTEX = /* glsl */ `
attribute vec2 polar;
varying vec2 vPolar;
void main() {
  vPolar = polar;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
/** polar.x er afstanden (0-1), polar.y vinklen fra midterlinjen (0-1 ved kanten). */
const GROUND_FRAGMENT = /* glsl */ `
uniform float uFill;
uniform float uAlpha;
uniform float uFlash;
uniform float uRadius;
uniform float uRound;
uniform float uLane;
varying vec2 vPolar;
void main() {
  float r = vPolar.x;
  float rim = smoothstep(1.0 - 0.14 / uRadius, 1.0 - 0.04 / uRadius, r);
  float side = (1.0 - uRound) * smoothstep(0.05, 0.015, (1.0 - vPolar.y) * mix(r, 1.0, uLane));
  float front = smoothstep(0.05, 0.0, abs(r - uFill)) * step(0.01, uFill);
  float inside = step(r, uFill);
  float a = 0.14 + 0.26 * inside + 0.55 * max(max(rim, side), 0.8 * front);
  vec3 color = mix(vec3(0.85, 0.12, 0.04), vec3(1.0, 0.45, 0.12), max(front, max(rim, side) * 0.6));
  color = mix(color, vec3(1.0, 0.62, 0.3), uFlash);
  gl_FragColor = vec4(color, (a + 0.2 * uFlash) * uAlpha);
  #include <colorspace_fragment>
}`;

const GROUND_LOOK = { vertexShader: GROUND_VERTEX, fragmentShader: GROUND_FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true } as const;
/** Bliver ved med at findes, så shaderen ikke smides ud mellem to varsler. */
const GROUND_KEEPER = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial(GROUND_LOOK));
GROUND_KEEPER.layers.set(OVERLAY_LAYER);
keepWarm("telegraph", () => GROUND_KEEPER);

interface Telegraph {
  group: THREE.Group;
  materials: THREE.ShaderMaterial[];
  age: number;
  windup: number;
  /** Sekunder siden slaget faldt eller blev afbrudt; null, mens der varsles. */
  over: number | null;
  struck: boolean;
}

export class GroundTelegraphs {
  private readonly items = new Map<string, Telegraph>();

  /** `heightAt` er jordens højde, så feltet følger bakkerne. */
  constructor(private readonly scene: THREE.Scene, private readonly heightAt: (x: number, z: number) => number | null) {}

  start(id: string, area: NonNullable<HeavyEvent["start"]>) {
    this.remove(id);
    const geometry = this.geometry(area);
    const uniforms = () => ({ uFill: { value: 0 }, uAlpha: { value: 0 }, uFlash: { value: 0 }, uRadius: { value: area.radius }, uRound: { value: area.angle >= 360 && !area.width ? 1 : 0 }, uLane: { value: area.width ? 1 : 0 } });
    const group = new THREE.Group();
    // To lag: et svagt, der også ses gennem græs og ben, og et tydeligt på selve jorden.
    const materials = [false, true].map((depthTest) => new THREE.ShaderMaterial({
      ...GROUND_LOOK, uniforms: uniforms(), depthTest,
    }));
    for (const material of materials) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 5;
      mesh.layers.set(OVERLAY_LAYER);
      group.add(mesh);
    }
    this.scene.add(group);
    this.items.set(id, { group, materials, age: 0, windup: area.windup, over: null, struck: false });
  }

  /** Slaget faldt (`struck`), eller det blev afbrudt. */
  end(id: string, struck: boolean) {
    const t = this.items.get(id);
    if (t && t.over === null) Object.assign(t, { over: 0, struck });
  }

  remove(id: string) {
    const t = this.items.get(id);
    if (!t) return;
    t.group.removeFromParent();
    (t.group.children[0] as THREE.Mesh).geometry.dispose();
    for (const m of t.materials) m.dispose();
    this.items.delete(id);
  }

  clear() {
    for (const id of [...this.items.keys()]) this.remove(id);
  }

  update(dt: number) {
    for (const [id, t] of this.items) {
      t.age += dt;
      if (t.over !== null) t.over += dt;
      // Kommer beskeden om slaget aldrig (monstret forsvandt), går feltet væk af sig selv.
      if ((t.over ?? 0) > 0.35 || t.age > t.windup + 1.5) {
        this.remove(id);
        continue;
      }
      const fade = Math.min(1, t.age / 0.15) * (t.over === null ? 1 : 1 - t.over / 0.35);
      for (const [i, m] of t.materials.entries()) {
        m.uniforms.uFill!.value = Math.min(1, t.age / Math.max(0.1, t.windup - EARLY_S));
        m.uniforms.uAlpha!.value = Math.max(0, fade) * (i === 0 ? 0.3 : 0.75);
        m.uniforms.uFlash!.value = t.over !== null && t.struck ? 1 - t.over / 0.35 : 0;
      }
    }
  }

  private geometry({ x, y, z, rotY, radius, angle, width }: NonNullable<HeavyEvent["start"]>): THREE.BufferGeometry {
    const half = THREE.MathUtils.degToRad(Math.min(360, angle)) / 2;
    const position: number[] = [];
    const polar: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= RINGS; i++) {
      for (let k = 0; k <= SPOKES; k++) {
        const side = (k / SPOKES) * 2 - 1;
        const a = rotY + side * half;
        const r = (i / RINGS) * radius;
        // En bane har kanterne ved siden af i stedet for ude i viften.
        const [px, pz] = width
          ? [x + Math.sin(rotY) * r + Math.cos(rotY) * side * (width / 2), z + Math.cos(rotY) * r - Math.sin(rotY) * side * (width / 2)]
          : [x + Math.sin(a) * r, z + Math.cos(a) * r];
        const ground = this.heightAt(px, pz);
        // Et gulv over jorden (en krypt, en bro) har sin egen højde: der ligger feltet fladt.
        position.push(px, (ground !== null && Math.abs(ground - y) < 2 ? ground : y) + 0.07, pz);
        polar.push(i / RINGS, Math.abs(side));
        if (i < RINGS && k < SPOKES) {
          const at = i * (SPOKES + 1) + k;
          index.push(at, at + 1, at + SPOKES + 1, at + 1, at + SPOKES + 2, at + SPOKES + 1);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("polar", new THREE.Float32BufferAttribute(polar, 2));
    geometry.setIndex(index);
    return geometry;
  }
}
