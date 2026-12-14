import * as THREE from "three";

/** Sneen fylder en kasse omkring kameraet (meter). */
const BOX = new THREE.Vector3(46, 24, 46);
const FLAKES = 14000;

/**
 * Snefald som bløde fnug, der daler langsomt og svajer i vinden. Fnuggene ligger fast i
 * verden (kassen glider med kameraet), så man går gennem sneen. Intensiteten tænder flere fnug;
 * vinden lægger dem ned og får dem til at fyge.
 */
export class Snowfall {
  readonly object: THREE.Points;
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    const pos = new Float32Array(FLAKES * 3);
    const rand = new Float32Array(FLAKES);
    for (let i = 0; i < FLAKES; i++) {
      pos.set([Math.random(), Math.random(), Math.random()], i * 3);
      rand[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aRand", new THREE.BufferAttribute(rand, 1));
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        time: { value: 0 },
        intensity: { value: 0 },
        wind: { value: 0 },
        camPos: { value: new THREE.Vector3() },
        size: { value: BOX.clone() },
        tint: { value: new THREE.Color("#eef3ff") },
        alpha: { value: 0.8 },
        scale: { value: 300 },
      },
      vertexShader: /* glsl */ `
        attribute float aRand;
        uniform float time; uniform float intensity; uniform float wind; uniform vec3 camPos; uniform vec3 size; uniform float scale;
        varying float vA;
        void main() {
          // Fnug falder 0,6 til 1,6 m/s og svajer; blæst lægger dem ned og fejer dem af sted.
          float fall = 0.6 + aRand * 1.0 + wind * 1.5;
          vec3 q = position;
          float t = time + aRand * 50.0;
          q.y = fract(q.y - time * fall / size.y);
          vec2 drift = vec2(sin(t * (0.6 + aRand)) * 0.6, cos(t * (0.5 + aRand * 0.7)) * 0.6) + vec2(1.0, 0.35) * wind * time * (4.0 + aRand * 3.0);
          q.xz = fract(q.xz + drift / size.xz - camPos.xz / size.xz + 0.5);
          vec3 p = camPos + vec3((q.x - 0.5) * size.x, q.y * size.y - size.y * 0.45, (q.z - 0.5) * size.z);
          float on = step(aRand, intensity);
          float edge = 1.0 - max(abs(q.x - 0.5), abs(q.z - 0.5)) * 2.0;
          vA = on * smoothstep(0.0, 0.3, edge) * smoothstep(0.0, 0.08, q.y) * smoothstep(1.0, 0.85, q.y);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          // Fnuggene er 1,5 til 4 cm; tætte fnug bliver større på skærmen.
          gl_PointSize = clamp((0.015 + aRand * 0.025) * scale / -mv.z, 1.0, 9.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 tint; uniform float alpha;
        varying float vA;
        void main() {
          if (vA < 0.01) discard;
          float d = length(gl_PointCoord - 0.5);
          float soft = smoothstep(0.5, 0.1, d);
          gl_FragColor = vec4(tint, vA * alpha * soft);
        }`,
    });
    this.object = new THREE.Points(geo, this.material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 10;
    this.object.visible = false;
    this.object.onBeforeRender = (renderer, _s, cam) => {
      const u = this.material.uniforms;
      u.camPos!.value.setFromMatrixPosition(cam.matrixWorld);
      u.scale!.value = renderer.domElement.height * 0.9;
    };
  }

  /** `intensity` 0–1; `light` 0–1 (dagslys); `wind` 0–1. */
  update(time: number, camera: THREE.Camera, intensity: number, light: number, wind: number) {
    this.object.visible = intensity > 0.01;
    if (!this.object.visible) return;
    const u = this.material.uniforms as Record<string, { value: any }>;
    u.time!.value = time;
    u.intensity!.value = Math.min(1, intensity);
    u.wind!.value = wind;
    u.camPos!.value.copy(camera.position);
    (u.tint!.value as THREE.Color).set("#eef3ff").multiplyScalar(0.3 + 0.7 * light);
    u.alpha!.value = 0.55 + 0.35 * light;
  }
}

/**
 * Nordlys: tre lange, bølgende tæpper af grønt og violet lys højt over plateauet, kun om natten.
 * Tæpperne er flader med en lysende stribe-shader (additiv), der følger kameraet i x og z.
 */
export class Aurora {
  readonly object = new THREE.Group();
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      uniforms: { time: { value: 0 }, strength: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float time;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          // Tæppet bølger langsomt ind og ud.
          p.z += sin(uv.x * 9.0 + time * 0.12) * 18.0 + sin(uv.x * 23.0 - time * 0.2) * 5.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float time; uniform float strength;
        varying vec2 vUv;
        float hash(float n) { return fract(sin(n) * 43758.5453); }
        float noise(float x) { float i = floor(x); float f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
        void main() {
          // Lodrette stråler, der flimrer langs tæppet; lyst forneden, falmer opad.
          float rays = noise(vUv.x * 140.0 + time * 0.6) * 0.6 + noise(vUv.x * 37.0 - time * 0.25) * 0.6;
          float base = smoothstep(0.0, 0.12, vUv.y) * pow(1.0 - vUv.y, 1.6);
          float ends = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
          float pulse = 0.65 + 0.35 * noise(vUv.x * 4.0 + time * 0.05);
          vec3 green = vec3(0.25, 1.0, 0.55);
          vec3 violet = vec3(0.55, 0.25, 0.9);
          vec3 c = mix(green, violet, smoothstep(0.35, 0.9, vUv.y));
          float a = base * ends * rays * pulse * strength;
          gl_FragColor = vec4(c * a, a);
        }`,
    });
    const bands = [
      // Tæppernes underkant ligger ca. 60 m oppe, over fjeldene set fra plateauet.
      { y: 60 + 70, z: -200, rot: 0.15, w: 520, h: 140 },
      { y: 75 + 60, z: -160, rot: -0.35, w: 420, h: 120 },
      { y: 55 + 55, z: 190, rot: 0.6, w: 380, h: 110 },
    ];
    for (const b of bands) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h, 96, 1), this.material);
      mesh.position.set(0, b.y, b.z);
      mesh.rotation.y = b.rot;
      mesh.renderOrder = -1;
      mesh.frustumCulled = false;
      this.object.add(mesh);
    }
    this.object.visible = false;
  }

  /** `night` 0–1: nordlyset tænder i mørke; skyer (`cover`) skjuler det. */
  update(time: number, camera: THREE.Camera, night: number, cover: number) {
    const strength = Math.max(0, (night - 0.45) / 0.55) * (1 - cover * 0.9);
    this.object.visible = strength > 0.01;
    if (!this.object.visible) return;
    this.object.position.set(camera.position.x, 0, camera.position.z);
    this.material.uniforms.time!.value = time;
    this.material.uniforms.strength!.value = strength * 0.9;
  }
}
