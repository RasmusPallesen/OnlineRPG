import * as THREE from "three";
import { LAND_LIGHT_GLSL, landUniforms } from "./landShadow";

/**
 * Det, der svæver i dalens luft: pollen i solen, frøfnug over engene, blade i skoven, ildfluer om natten og myg
 * og stænk over vandet. Partiklerne ligger fast i en kasse, der følger kameraet, så man går gennem dem.
 * Hvor mange der er af hver, følger stedet og døgnet.
 */
const COUNT = 3200;
const BOX = new THREE.Vector3(44, 15, 44);

/** Hvor stærkt hver slags er til stede (0-1). */
export interface MoteAmounts {
  pollen: number;
  seeds: number;
  leaves: number;
  fireflies: number;
  gnats: number;
}

export class ValleyMotes {
  readonly object: THREE.Points;
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    const base = new Float32Array(COUNT * 3);
    const lot = new Float32Array(COUNT * 2);
    const kind = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      base.set([Math.random(), Math.random(), Math.random()], i * 3);
      lot.set([Math.random(), Math.random()], i * 2);
      const k = i / COUNT;
      kind[i] = k < 0.5 ? 0 : k < 0.6 ? 1 : k < 0.7 ? 2 : k < 0.86 ? 3 : 4;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(base, 3));
    g.setAttribute("lot", new THREE.BufferAttribute(lot, 2));
    g.setAttribute("kind", new THREE.BufferAttribute(kind, 1));
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      // Farverne er ganget med dækningen: alfa 0 lægger lys til (pollen, ildfluer), alfa 1 dækker (blade, fnug).
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        ...landUniforms,
        time: { value: 0 },
        wind: { value: 0 },
        amounts: { value: [0, 0, 0, 0, 0] },
        withered: { value: 0 },
        size: { value: BOX.clone() },
        camPos: { value: new THREE.Vector3() },
        ground: { value: 0 },
        pixels: { value: 900 },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunColor: { value: new THREE.Color() },
        sky: { value: new THREE.Color() },
      },
      vertexShader: /* glsl */ `
        attribute vec2 lot; attribute float kind;
        uniform float time; uniform float wind; uniform float withered; uniform float amounts[5]; uniform vec3 size; uniform vec3 camPos; uniform float ground; uniform float pixels;
        uniform vec3 sunDir; uniform vec3 sunColor; uniform vec3 sky;
        ${LAND_LIGHT_GLSL}
        varying vec4 vColor; varying float vKind; varying vec2 vSpin;
        void main() {
          int k = int(kind + 0.5);
          float amount = k == 0 ? amounts[0] : k == 1 ? amounts[1] : k == 2 ? amounts[2] : k == 3 ? amounts[3] : amounts[4];
          vec3 w = vec3(sin(time * (0.21 + 0.2 * lot.x) + lot.y * 40.0), sin(time * (0.17 + 0.2 * lot.y) + lot.x * 50.0), cos(time * (0.19 + 0.15 * lot.x) + lot.y * 60.0));
          vec3 q = position;
          vec2 blow = vec2(0.92, 0.38) * time;
          float px = 0.02;
          if (k == 0) { q.xz += blow * (0.15 + 0.5 * wind) / size.xz; q += w * vec3(0.02, 0.03, 0.02); px = 0.016 + 0.014 * lot.x; }
          else if (k == 1) { q.xz += blow * (0.5 + 2.4 * wind) / size.xz; q.y += time * 0.004 * (lot.x - 0.4); q += w * vec3(0.03, 0.05, 0.03); px = 0.05 + 0.03 * lot.x; }
          else if (k == 2) { q.y -= time * (0.045 + 0.03 * lot.x); q.xz += blow * (0.3 + 2.0 * wind) / size.xz + vec2(sin(time * 1.3 + lot.y * 30.0), cos(time * 1.1 + lot.x * 30.0)) * 0.012; px = 0.075 + 0.03 * lot.y; }
          else if (k == 3) { q += vec3(sin(time * 0.4 + lot.x * 70.0) + 0.5 * sin(time * 0.93 + lot.y * 30.0), 0.0, cos(time * 0.35 + lot.y * 70.0)) * 0.035; px = 0.15; }
          else { q += vec3(sin(time * 2.7 + lot.x * 70.0), 0.0, cos(time * 3.1 + lot.y * 70.0)) * 0.012; px = 0.018; }
          q.y = fract(q.y);
          q.xz = fract(q.xz - camPos.xz / size.xz + 0.5);
          // Ildfluer og myg holder sig ved jorden; resten fylder luften.
          float lift = k == 3 ? 0.25 + 2.4 * q.y * q.y + 0.25 * w.y : k == 4 ? 0.4 + 1.7 * q.y : -0.5 + size.y * q.y;
          vec3 p = vec3(camPos.x + (q.x - 0.5) * size.x, ground + lift, camPos.z + (q.z - 0.5) * size.z);
          vec4 v = viewMatrix * vec4(p, 1.0);
          float away = length(v.xyz);
          float edge = 1.0 - max(abs(q.x - 0.5), abs(q.z - 0.5)) * 2.0;
          float on = step(lot.x, amount) * smoothstep(0.0, 0.22, edge) * smoothstep(0.4, 1.4, away) * (k < 3 ? smoothstep(0.0, 0.06, q.y) * smoothstep(1.0, 0.9, q.y) : 1.0);
          // Støv og fnug lyser op, når man ser mod solen.
          float toward = pow(max(dot(normalize(p - cameraPosition), sunDir), 0.0), 6.0);
          vec3 direct = sunColor * landLight(p);
          vec3 light = sky * 0.7 + direct * (0.1 + 0.75 * toward);
          if (k == 0) vColor = vec4(light * vec3(1.0, 0.86, 0.55) * (0.22 + 0.9 * toward), 0.0) * on;
          else if (k == 1) vColor = vec4(light * vec3(0.95, 0.95, 0.92), 0.55) * on;
          else if (k == 2) vColor = vec4((sky * 0.5 + direct * 0.14) * mix(vec3(0.32, 0.42, 0.1), mix(vec3(0.78, 0.55, 0.12), vec3(0.5, 0.26, 0.1), fract(lot.x * 37.0)), step(1.0 - withered, lot.y)), 1.0) * on;
          else if (k == 3) { float beat = pow(max(0.0, sin(time * (0.7 + 0.7 * lot.y) + lot.x * 80.0)), 5.0); vColor = vec4(vec3(0.72, 1.0, 0.16) * 2.4 * beat, 0.0) * on; }
          else vColor = vec4(light * vec3(0.55, 0.52, 0.45), 0.25) * on;
          vKind = kind;
          vSpin = vec2(cos(time * (1.0 + 2.0 * lot.x) + lot.y * 9.0), sin(time * (1.0 + 2.0 * lot.x) + lot.y * 9.0));
          gl_Position = on > 0.0 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = clamp(pixels * px / away, k == 3 ? 5.0 : 1.6, 60.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vColor; varying float vKind; varying vec2 vSpin;
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0;
          float r = length(q), a;
          if (vKind > 1.5 && vKind < 2.5) {
            // Et blad, der hvirvler: smalt set fra siden.
            vec2 s = vec2(q.x * vSpin.x - q.y * vSpin.y, q.x * vSpin.y + q.y * vSpin.x);
            a = step(abs(s.y), (0.12 + 0.4 * abs(vSpin.x)) * (1.0 - s.x * s.x));
          } else if (vKind > 0.5 && vKind < 1.5) a = smoothstep(1.0, 0.2, r) * (0.45 + 0.55 * step(r, 0.3));
          else if (vKind > 2.5 && vKind < 3.5) a = 0.3 * pow(max(0.0, 1.0 - r), 2.0) + smoothstep(0.3, 0.08, r);
          else a = smoothstep(1.0, 0.25, r);
          if (a < 0.01) discard;
          gl_FragColor = vColor * a;
        }`,
    });
    this.object = new THREE.Points(g, this.material);
    this.object.name = "valley-motes";
    this.object.frustumCulled = false;
    this.object.renderOrder = 9;
  }

  update(time: number, camera: THREE.Vector3, ground: number, amounts: MoteAmounts, sun: THREE.DirectionalLight, sunDir: THREE.Vector3, sky: THREE.Color, wind: number, pixels: number, withered: number) {
    this.material.uniforms.withered!.value = withered;
    const u = this.material.uniforms;
    u.time!.value = time;
    u.wind!.value = wind;
    u.camPos!.value.copy(camera);
    u.ground!.value = ground;
    u.amounts!.value = [amounts.pollen, amounts.seeds, amounts.leaves, amounts.fireflies, amounts.gnats];
    u.pixels!.value = pixels;
    u.sunDir!.value.copy(sunDir);
    u.sunColor!.value.copy(sun.color).multiplyScalar(Math.min(sun.intensity, 3) * 0.4);
    u.sky!.value.copy(sky);
  }

  dispose() {
    this.object.geometry.dispose();
    this.material.dispose();
    this.object.removeFromParent();
  }
}
