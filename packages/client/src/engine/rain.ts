import * as THREE from "three";

/** Regnen fylder en kasse omkring kameraet (meter). */
const BOX = new THREE.Vector3(34, 20, 34);
const STREAKS = 9000;

/**
 * Regn som korte streger, der falder i en kasse omkring kameraet. Stregerne ligger fast i verden
 * (kassen glider med kameraet), så man kan gå gennem regnen. Intensiteten tænder flere og flere streger.
 */
export class Rain {
  readonly object: THREE.LineSegments;
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    const base = new Float32Array(STREAKS * 2 * 3);
    const rand = new Float32Array(STREAKS * 2);
    const end = new Float32Array(STREAKS * 2);
    for (let i = 0; i < STREAKS; i++) {
      const x = Math.random();
      const y = Math.random();
      const z = Math.random();
      const r = Math.random();
      for (let e = 0; e < 2; e++) {
        base.set([x, y, z], (i * 2 + e) * 3);
        rand[i * 2 + e] = r;
        end[i * 2 + e] = e;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(base, 3));
    geo.setAttribute("aRand", new THREE.BufferAttribute(rand, 1));
    geo.setAttribute("aEnd", new THREE.BufferAttribute(end, 1));
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        time: { value: 0 },
        intensity: { value: 0 },
        camPos: { value: new THREE.Vector3() },
        size: { value: BOX.clone() },
        slant: { value: new THREE.Vector2(0.18, 0.05) },
        tint: { value: new THREE.Color("#c4d0e0") },
        alpha: { value: 0.4 },
      },
      vertexShader: /* glsl */ `
        attribute float aRand; attribute float aEnd;
        uniform float time; uniform float intensity; uniform vec3 camPos; uniform vec3 size; uniform vec2 slant;
        varying float vA;
        void main() {
          float fall = 17.0 + aRand * 7.0;
          vec3 q = position;
          q.y = fract(q.y - time * fall / size.y);
          q.xz = fract(q.xz - camPos.xz / size.xz + 0.5);
          vec3 p = camPos + vec3((q.x - 0.5) * size.x, q.y * size.y - size.y * 0.55, (q.z - 0.5) * size.z);
          // Stregen peger mod den retning, den falder fra; vinden hælder den.
          vec3 dir = normalize(vec3(slant.x, -1.0, slant.y));
          p -= dir * (aEnd > 0.5 ? 0.0 : 0.55 + aRand * 0.45);
          // Kun en del af stregerne er tændt, efter intensiteten; de fades ud mod kassens kanter.
          float on = step(aRand, intensity);
          float edge = 1.0 - max(abs(q.x - 0.5), abs(q.z - 0.5)) * 2.0;
          vA = on * smoothstep(0.0, 0.25, edge) * smoothstep(0.0, 0.1, q.y) * (aEnd > 0.5 ? 0.15 : 1.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 tint; uniform float alpha;
        varying float vA;
        void main() {
          if (vA < 0.01) discard;
          gl_FragColor = vec4(tint, vA * alpha);
        }`,
    });
    this.object = new THREE.LineSegments(geo, this.material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 10;
    this.object.visible = false;
    // Kassen følger det kamera, der tegner (også ved flere kameraer).
    this.object.onBeforeRender = (_r, _s, cam) => this.material.uniforms.camPos!.value.setFromMatrixPosition(cam.matrixWorld);
  }

  /** `intensity` 0–1; `light` 0–1 (dagslys) farver regnen; `wind` hælder den. */
  update(time: number, camera: THREE.Camera, intensity: number, light: number, wind: number) {
    this.object.visible = intensity > 0.01;
    if (!this.object.visible) return;
    const u = this.material.uniforms as Record<string, { value: any }>;
    u.time!.value = time;
    u.intensity!.value = Math.min(1, intensity * 1.05);
    u.camPos!.value.copy(camera.position);
    u.slant!.value.set(0.12 + 0.3 * wind, 0.06 * wind);
    (u.tint!.value as THREE.Color).set("#c4d0e0").multiplyScalar(0.25 + 0.75 * light);
    u.alpha!.value = (0.22 + 0.3 * intensity) * (0.4 + 0.6 * light);
  }
}
