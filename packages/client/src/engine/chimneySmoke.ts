import * as THREE from "three";
import type { V3 } from "./architecture";

/** Røg fra skorstene og bål: bløde skyer, der stiger, breder sig og driver med vinden. */
export class ChimneySmoke {
  readonly object: THREE.Points;
  private readonly material: THREE.ShaderMaterial;

  constructor(roots: readonly V3[]) {
    const PUFFS = 26;
    const root: number[] = [];
    const seed: number[] = [];
    for (const at of roots)
      for (let i = 0; i < PUFFS; i++) {
        root.push(...at);
        seed.push(i / PUFFS);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(root, 3));
    g.setAttribute("seed", new THREE.Float32BufferAttribute(seed, 1));
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: 0 }, wind: { value: 0 }, tint: { value: new THREE.Color(0.6, 0.6, 0.62) }, scale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute float seed;
        uniform float time; uniform float wind; uniform float scale;
        varying float vAlpha; varying float vSeed;
        void main() {
          float t = fract(time * 0.045 + seed);
          float lot = fract(sin(dot(position.xz, vec2(12.9, 78.2)) + seed * 91.0) * 43758.5);
          vec3 p = position;
          p.y += t * (9.0 - 4.0 * wind);
          p.xz += vec2(0.92, 0.38) * t * t * (3.0 + 16.0 * wind) + vec2(sin(time * 0.5 + seed * 20.0), cos(time * 0.4 + seed * 14.0)) * 0.5 * t;
          vSeed = lot;
          vAlpha = smoothstep(0.0, 0.08, t) * pow(1.0 - t, 1.6) * 0.34;
          vec4 v = viewMatrix * vec4(p, 1.0);
          gl_PointSize = min(400.0, scale * (0.5 + 3.4 * t) / max(-v.z, 1.0));
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 tint; varying float vAlpha; varying float vSeed;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float r = length(q + 0.07 * sin(q.yx * 13.0 + vSeed * 30.0));
          float a = smoothstep(0.5, 0.05, r) * vAlpha;
          if (a < 0.004) discard;
          gl_FragColor = vec4(tint, a);
        }`,
    });
    this.object = new THREE.Points(g, this.material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 8;
  }

  /** `light` er himlens farve ved horisonten; røgen har ikke sit eget lys. */
  update(time: number, wind: number, light: THREE.Color, pixels: number) {
    const u = this.material.uniforms;
    u.time!.value = time;
    u.wind!.value = wind;
    (u.tint!.value as THREE.Color).copy(light).lerp(new THREE.Color(1, 1, 1).multiplyScalar(light.g), 0.6);
    u.scale!.value = pixels;
  }

  dispose() {
    this.object.geometry.dispose();
    this.material.dispose();
  }
}
