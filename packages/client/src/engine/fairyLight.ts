import * as THREE from "three";
import { PHRASE, gather, twirling } from "../human/ringDance";
import { groundAt } from "./floddalCrops";
import { addGlow } from "./heldTorch";

/**
 * Elledansens lys (6.182): en lysende kreds i græsset, et slør af lys op fra svampene, gnister der stiger i spiral, et
 * skær i midten og lysspor efter dansernes hænder. Det følger dansens frase: når de løber sammen, samler lyset sig i midten
 * og springer op. Der er ét sæt, som flyttes til den ring, man er ved, og selve lyset lånes af faklernes pulje: det
 * koster fem ekstra tegninger og ingen nye lyskilder.
 */
const SPARKS = 340;
/** Kredsens radius på jorden og slørets; svampene står ved 3 m. */
const DISK = 5.4;
const VEIL = 3.05;
const POWER = 4;
/** Så tæt på (m) ses sporene efter hænderne. Længere væk bevæges figurerne ikke i hvert billede, og sporene ville hakke. */
const TRAIL_RANGE = 28;
/** Hænder i en ring, punkter i hvert spor og tiden mellem dem (s). */
const HANDS = 16;
const TRAIL = 22;
const TRAIL_GAP = 1 / 30;

const ADD = { transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } as const;
const COLORS = /* glsl */ `
  const vec3 TEAL = vec3(0.16, 0.95, 0.72);
  const vec3 BLUE = vec3(0.3, 0.55, 1.0);
  const vec3 GOLD = vec3(1.0, 0.78, 0.34);
  float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }`;

export class FairyLight {
  readonly object = new THREE.Group();
  /** 0 = slukket, 1 = ringen danser. */
  private power = 0;
  private readonly uniforms = { time: { value: 0 }, power: { value: 0 }, gather: { value: 0 }, twirl: { value: 0 }, pixels: { value: 900 } };
  private readonly disk: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly veil: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly sparks: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly core: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly trails: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly lamp = new THREE.Group();
  private readonly history = new Float32Array(HANDS * TRAIL * 3);
  private hands = 0;
  private sampled = 0;

  constructor() {
    const { uniforms } = this;
    const material = (vertexShader: string, fragmentShader: string) => new THREE.ShaderMaterial({ ...ADD, uniforms, vertexShader, fragmentShader });

    this.disk = new THREE.Mesh(
      new THREE.RingGeometry(0.02, DISK, 72, 12).rotateX(-Math.PI / 2),
      material(
        /* glsl */ `varying vec2 at; void main() { at = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        /* glsl */ `
          uniform float time; uniform float power; uniform float gather; uniform float twirl; varying vec2 at; ${COLORS}
          float line(float d, float w) { return exp(-d * d / (w * w)); }
          float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            float n = i.x + i.y * 57.0;
            return mix(mix(hash(n), hash(n + 1.0), f.x), mix(hash(n + 57.0), hash(n + 58.0), f.x), f.y);
          }
          void main() {
            // Linjerne er lys i duggen, ikke tegnet streg: de bugter sig, brydes og kommer igen.
            float patchy = noise(at * 2.6 + vec2(time * 0.22, -time * 0.16)), dew = noise(at * 17.0);
            vec2 p = at + 0.16 * (vec2(noise(at * 1.9 + time * 0.1), noise(at * 1.9 + 40.0 - time * 0.1)) - 0.5);
            float r = length(p), a = atan(p.x, p.y);
            float broken = smoothstep(0.18, 0.75, patchy) * (0.35 + 1.1 * dew * dew);
            // To kredse, syv buer mellem dem, som drejer med dansen, og en blomst i midten, som åbner sig.
            float ring = line(r - 3.05, 0.16) + 0.55 * line(r - 1.15, 0.06);
            float arcs = line(r - 2.1 - 0.85 * sin(3.5 * a + time * 0.35), 0.075) + line(r - 2.1 + 0.85 * sin(3.5 * a + time * 0.35), 0.075);
            float bloom = line(r - 0.85 * (0.55 + 0.45 * gather) * abs(cos(3.5 * a - time * 0.6)), 0.07);
            float beat = 0.75 + 0.25 * sin(a * 7.0 - time * 2.4);
            float haze = exp(-r * r / 6.0) * (0.05 + 0.13 * gather) * (0.5 + patchy);
            vec3 c = TEAL * (ring * beat * broken + haze) + BLUE * arcs * 0.55 * broken * (0.6 + 0.6 * twirl) + GOLD * bloom * broken * (0.25 + 0.9 * gather);
            gl_FragColor = vec4(c * power * smoothstep(${DISK.toFixed(1)}, 3.4, r), 1.0);
          }`,
      ),
    );
    this.veil = new THREE.Mesh(
      new THREE.CylinderGeometry(VEIL + 0.35, VEIL, 1, 72, 6, true).translate(0, 0.5, 0),
      material(
        /* glsl */ `varying vec2 at; uniform float gather; attribute float lift;
          void main() {
            at = uv; vec3 p = position; p.y = lift + uv.y * (2.3 + 1.1 * gather);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        /* glsl */ `
          uniform float time; uniform float power; uniform float gather; varying vec2 at; ${COLORS}
          void main() {
            // Som nordlys: lodrette striber, der driver hver sin vej.
            float a = at.x * 6.28318;
            float s = 0.5 + 0.5 * sin(a * 9.0 + time * 0.7 + 1.6 * sin(a * 4.0 - time * 0.5));
            s *= 0.55 + 0.45 * sin(a * 23.0 - time * 1.1 + 2.0 * sin(a * 3.0 + time * 0.3));
            float up = pow(1.0 - at.y, 2.2) * smoothstep(0.0, 0.05, at.y);
            vec3 c = mix(TEAL, BLUE, smoothstep(0.1, 0.8, at.y)) * (0.1 + 0.6 * s * s) * up;
            gl_FragColor = vec4(c * power * (0.75 + 0.6 * gather), 1.0);
          }`,
      ),
    );
    const lift = new Float32Array(this.veil.geometry.getAttribute("position").count);
    this.veil.geometry.setAttribute("lift", new THREE.BufferAttribute(lift, 1));

    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 3).map(() => Math.random()), 3));
    g.setAttribute("lot", new THREE.BufferAttribute(new Float32Array(SPARKS).map(() => Math.random()), 1));
    this.sparks = new THREE.Points(
      g,
      material(
        /* glsl */ `
          attribute float lot; uniform float time; uniform float power; uniform float gather; uniform float twirl; uniform float pixels; varying vec3 tint; ${COLORS}
          void main() {
            // Hver gnist stiger i en spiral. Nogle hører til kredsen, resten til søjlen i midten.
            float life = fract(position.y + time * (0.05 + 0.09 * lot));
            bool middle = lot > 0.62;
            float a = position.x * 6.28318 + time * (middle ? 1.1 : 0.42) + life * (middle ? 7.0 : 2.2);
            float wide = middle ? 0.25 + 0.75 * position.z * (1.0 - 0.75 * gather) : 1.5 + 2.0 * position.z;
            float up = (middle ? 4.6 : 2.6) * life * (middle ? 0.8 + 0.5 * gather : 1.0) + 0.06 * sin(time * 2.0 + lot * 40.0);
            vec4 v = modelViewMatrix * vec4(sin(a) * wide, up, cos(a) * wide, 1.0);
            float blink = 0.55 + 0.45 * sin(time * (2.0 + 4.0 * lot) + lot * 90.0);
            tint = (middle ? mix(GOLD, TEAL, life) : mix(TEAL, BLUE, hash(lot))) * blink * smoothstep(0.0, 0.1, life) * smoothstep(1.0, 0.55, life) * (middle ? 0.9 + 1.5 * gather : 0.8 + 0.7 * twirl) * 1.9 * power;
            gl_Position = projectionMatrix * v;
            gl_PointSize = clamp(pixels * (0.045 + 0.05 * hash(lot + 3.0)) / -v.z, 2.0, 42.0);
          }`,
        /* glsl */ `varying vec3 tint; void main() { float r = length(gl_PointCoord * 2.0 - 1.0); float a = 0.35 * pow(max(0.0, 1.0 - r), 2.0) + smoothstep(0.32, 0.05, r); if (a < 0.01) discard; gl_FragColor = vec4(tint * a, 1.0); }`,
      ),
    );

    // Skæret i midten vender altid mod kameraet, så det også ses gennem skoven på afstand.
    this.core = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      material(
        /* glsl */ `
          uniform float gather; varying vec2 at;
          void main() {
            at = position.xy;
            vec4 v = modelViewMatrix * vec4(0.0, 1.35 + 0.5 * gather, 0.0, 1.0);
            v.xy += position.xy * vec2(3.2, 2.6) * (1.0 + 0.25 * gather);
            gl_Position = projectionMatrix * v;
          }`,
        /* glsl */ `
          uniform float time; uniform float power; uniform float gather; varying vec2 at; ${COLORS}
          void main() {
            float r = length(at);
            float soft = pow(max(0.0, 1.0 - r), 2.4);
            vec3 c = mix(TEAL, BLUE, 0.35) * soft * 0.3 + GOLD * pow(max(0.0, 1.0 - r * (3.4 - 1.5 * gather)), 2.0) * (0.25 + 0.9 * gather);
            gl_FragColor = vec4(c * power * (0.9 + 0.1 * sin(time * 1.7)), 1.0);
          }`,
      ),
    );

    const points = HANDS * TRAIL;
    const t = new THREE.BufferGeometry();
    t.setAttribute("position", new THREE.BufferAttribute(new Float32Array(points * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const along = new Float32Array(points * 2 * 2);
    const index: number[] = [];
    for (let h = 0; h < HANDS; h++)
      for (let i = 0; i < TRAIL; i++) {
        const v = (h * TRAIL + i) * 2;
        along.set([1 - i / (TRAIL - 1), 0, 1 - i / (TRAIL - 1), 1], v * 2);
        if (i < TRAIL - 1) index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    t.setAttribute("along", new THREE.BufferAttribute(along, 2));
    t.setIndex(index);
    this.trails = new THREE.Mesh(
      t,
      material(
        /* glsl */ `attribute vec2 along; varying vec2 at; void main() { at = along; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
        /* glsl */ `uniform float power; uniform float time; varying vec2 at; ${COLORS}
          void main() {
            float across = 1.0 - abs(at.y * 2.0 - 1.0);
            vec3 c = mix(BLUE * 0.7, mix(TEAL, vec3(1.0, 0.95, 0.75), at.x * at.x), at.x);
            gl_FragColor = vec4(c * across * across * at.x * at.x * 1.1 * power, 1.0);
          }`,
      ),
    );
    this.trails.frustumCulled = false;

    const meshes = [this.disk, this.veil, this.core, this.sparks, this.trails];
    meshes.forEach((m, i) => {
      m.renderOrder = 8 + i * 0.1;
      // Grænsen følger ikke med shaderens flytning; gruppen skjules alligevel, når ringen er langt væk.
      m.frustumCulled = false;
    });
    this.lamp.position.y = 1.5;
    this.object.add(...meshes, this.lamp);
    this.object.visible = false;
    addGlow(this.lamp, { color: "#8ff0d2", range: 17, flicker: 0.5, power: () => (this.object.visible ? POWER * this.power * (0.85 + 0.55 * this.uniforms.gather.value) : 0) });
  }

  /** Flytter lyset til en anden ring og lægger kredsen på jorden der. */
  moveTo(x: number, z: number) {
    const y = groundAt(x, z);
    this.power = 0;
    this.hands = 0;
    this.object.position.set(x, y, z);
    const p = this.disk.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, groundAt(x + p.getX(i), z + p.getZ(i)) - y + 0.07);
    p.needsUpdate = true;
    const [v, lift] = [this.veil.geometry.getAttribute("position"), this.veil.geometry.getAttribute("lift") as THREE.BufferAttribute];
    for (let i = 0; i < v.count; i++) {
      const a = Math.atan2(v.getX(i), v.getZ(i));
      lift.setX(i, groundAt(x + Math.sin(a) * VEIL, z + Math.cos(a) * VEIL) - y);
    }
    lift.needsUpdate = true;
  }

  /** `energy` er, hvor stor en del af ringen der danser (0-1), og `hands` deres hænder i verden. */
  update(time: number, dt: number, energy: number, hands: readonly THREE.Vector3[], eye: THREE.Vector3) {
    this.power += (energy - this.power) * Math.min(1, dt * (energy > this.power ? 0.9 : 1.6));
    this.object.visible = this.power > 0.01;
    if (!this.object.visible) return;
    const u = this.uniforms;
    u.time.value = time % (PHRASE * 200);
    u.power.value = this.power;
    u.gather.value = gather(time);
    u.twirl.value = Math.max(twirling(time, 0), twirling(time, 1));
    u.pixels.value = window.innerHeight * 1.2;
    this.drawTrails(dt, hands, eye);
  }

  private drawTrails(dt: number, hands: readonly THREE.Vector3[], eye: THREE.Vector3) {
    const n = eye.distanceTo(this.object.position) < TRAIL_RANGE ? Math.min(HANDS, hands.length) : 0;
    const { history } = this;
    // Kom eller gik en danser, begynder sporene forfra.
    const fresh = n !== this.hands;
    this.hands = n;
    this.sampled += dt;
    const shift = this.sampled >= TRAIL_GAP;
    if (shift) this.sampled %= TRAIL_GAP;
    for (let h = 0; h < n; h++) {
      const from = h * TRAIL * 3;
      const { x, y, z } = hands[h]!;
      if (fresh) for (let i = 0; i < TRAIL; i++) history.set([x, y, z], from + i * 3);
      else if (shift) history.copyWithin(from + 3, from, from + (TRAIL - 1) * 3);
      history.set([x, y, z], from);
    }
    const p = this.trails.geometry.getAttribute("position") as THREE.BufferAttribute;
    const out = p.array as Float32Array;
    for (let h = 0; h < n; h++)
      for (let i = 0; i < TRAIL; i++) {
        const at = (h * TRAIL + i) * 3;
        const [a, b] = [Math.max(0, i - 1), Math.min(TRAIL - 1, i + 1)].map((k) => (h * TRAIL + k) * 3) as [number, number];
        const [x, y, z] = [history[at]!, history[at + 1]!, history[at + 2]!];
        along.set(history[a]! - history[b]!, history[a + 1]! - history[b + 1]!, history[a + 2]! - history[b + 2]!);
        side.set(x - eye.x, y - eye.y, z - eye.z).cross(along);
        const len = side.length();
        side.multiplyScalar(len > 1e-6 ? (0.045 * (1 - 0.75 * (i / TRAIL))) / len : 0);
        out.set([x + side.x, y + side.y, z + side.z, x - side.x, y - side.y, z - side.z], at * 2);
      }
    p.needsUpdate = true;
    this.trails.geometry.setDrawRange(0, n * (TRAIL - 1) * 6);
  }

  dispose() {
    for (const m of [this.disk, this.veil, this.sparks, this.core, this.trails]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.object.removeFromParent();
  }
}
const along = new THREE.Vector3();
const side = new THREE.Vector3();
