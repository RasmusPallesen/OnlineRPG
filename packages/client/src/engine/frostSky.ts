import * as THREE from "three";
import { SHELTER_GLSL } from "./shelter";

/** Sneen fylder to kasser omkring kameraet (meter): en lille og tæt og en stor bagved. */
const NEAR_BOX = 20;
const FAR_BOX = 52;
const BOX_HEIGHT = 22;
const FLAKES = 45000;
/** De byger af fygesne, der driver forbi i en snestorm. */
const GUSTS = 44;
const GUST_BOX = 56;
/** Vinden blæser samme vej som skyerne og regnen. */
const WIND_X = 0.944;
const WIND_Z = 0.33;

const A = new THREE.Color();

/** Hvor hurtigt (m/s) sneen føres med vinden. I roligt vejr daler den; i storm fyger den vandret. */
export const snowSpeed = (wind: number) => 11 * wind * wind;

const SNOW_VERTEX = /* glsl */ `
uniform float time; uniform float wind; uniform vec3 camPos; uniform vec3 travel;
/** Hvirvler: luften drejer rundt, mens den driver, i store og små buer. */
vec3 swirl(vec3 p, float t) {
  vec3 a = vec3(sin(p.z * 0.42 + t * 1.3) + 0.5 * sin(p.y * 0.9 - t * 2.1), sin(p.x * 0.37 - t * 1.6) + 0.5 * sin(p.z * 0.8 + t * 2.4), sin(p.y * 0.5 + t * 1.1) + 0.5 * sin(p.x * 0.95 - t * 1.9));
  return a * vec3(1.0, 0.7, 1.0) * (0.25 + 1.0 * wind);
}
`;

/**
 * Snefald. Fnuggene ligger fast i verden (kasserne glider med kameraet), så man går gennem sneen. Intensiteten tænder
 * flere fnug. Vinden fører dem med sig i hvirvler, og hvert fnug er strakt så langt, som det når, mens øjet ser det:
 * prikker i stille vejr, striber i storm. I snestorm driver der også slør af fygesne forbi.
 */
export class Snowfall {
  readonly object = new THREE.Group();
  private readonly flakes: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly gusts: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly shared = {
    time: { value: 0 },
    wind: { value: 0 },
    camPos: { value: new THREE.Vector3() },
    /** Så langt (m) er sneen drevet og faldet i alt. Lægges sammen hvert billede, så sneen ikke springer, når vinden skifter. */
    travel: { value: new THREE.Vector3() },
    speed: { value: new THREE.Vector3() },
    tint: { value: new THREE.Color() },
  };
  private last = -1;

  constructor() {
    this.flakes = this.layer(FLAKES, {
      uniforms: { intensity: { value: 0 }, alpha: { value: 0.8 }, pixel: { value: 0.002 } },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float intensity; uniform vec3 speed; uniform float pixel;
        varying vec2 vAt; varying float vA; varying float vLong;
        ${SNOW_VERTEX}
        ${SHELTER_GLSL}
        void main() {
          float lot = fract(aSeed.w * 7.31);
          vec3 size = aSeed.w < 0.55 ? vec3(${NEAR_BOX.toFixed(1)}, 13.0, ${NEAR_BOX.toFixed(1)}) : vec3(${FAR_BOX.toFixed(1)}, ${BOX_HEIGHT.toFixed(1)}, ${FAR_BOX.toFixed(1)});
          float pace = 0.75 + 0.5 * lot;
          vec3 q = fract(aSeed.xyz + (travel * pace - camPos) / size + 0.5);
          vec3 p = camPos + (q - 0.5) * size;
          // Hvor var fnugget for et øjeblik siden? Det giver stribens retning og længde, også inde i hvirvlerne.
          const float EYE = 0.013;
          vec3 now = p + swirl(p, time);
          vec3 before = p - speed * pace * EYE;
          before += swirl(before, time - EYE);
          vec4 a = viewMatrix * vec4(now, 1.0);
          vec4 b = viewMatrix * vec4(before, 1.0);
          vec2 way = b.xy - a.xy;
          float len = length(way);
          vec2 along = len > 1e-4 ? way / len : vec2(0.0, 1.0);
          // Fnuggene er 1 til 3 cm; langt væk holdes de mindst en pixel brede og blegner i stedet.
          float real = 0.006 + 0.014 * lot * lot;
          float r = max(real, -a.z * pixel * 0.75);
          vA = step(fract(aSeed.w * 13.7), intensity) * clamp(real / r + 0.25, 0.0, 1.0);
          vec3 edge = abs(q - 0.5) * 2.0;
          vA *= (1.0 - smoothstep(0.75, 1.0, max(edge.x, edge.z))) * (1.0 - smoothstep(0.85, 1.0, edge.y)) * smoothstep(0.8, 2.2, -a.z);
          vLong = 1.0 + len / (2.0 * r);
          // En lang stribe deler fnuggets lys ud over sin længde.
          vA /= pow(vLong, 0.35);
          if (vA > 0.0 && sheltered(now)) vA = 0.0;
          vAt = position.xy * 2.0;
          a.xy += along * (position.y * 2.0 * r * vLong + len * 0.5) + vec2(-along.y, along.x) * position.x * 2.0 * r;
          gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * a;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 tint; uniform float alpha;
        varying vec2 vAt; varying float vA; varying float vLong;
        void main() {
          float tip = max(abs(vAt.y) * vLong - (vLong - 1.0), 0.0);
          float soft = smoothstep(1.0, 0.25, length(vec2(vAt.x, tip)));
          gl_FragColor = vec4(tint, vA * alpha * soft);
        }`,
    });
    this.gusts = this.layer(GUSTS, {
      uniforms: { strength: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        varying vec2 vAt; varying float vA; varying float vLot;
        ${SNOW_VERTEX}
        void main() {
          vec3 size = vec3(${GUST_BOX.toFixed(1)}, 14.0, ${GUST_BOX.toFixed(1)});
          vec3 q = fract(aSeed.xyz + (travel * vec3(1.0, 0.15, 1.0) * (0.85 + 0.3 * aSeed.w) - camPos) / size + 0.5);
          vec3 p = camPos + (q - 0.5) * size;
          p += swirl(p * 0.4, time * 0.5) * 1.5;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          vec3 edge = abs(q - 0.5) * 2.0;
          vA = (1.0 - smoothstep(0.6, 1.0, max(edge.x, edge.z))) * (1.0 - smoothstep(0.6, 1.0, edge.y)) * smoothstep(5.0, 12.0, -mv.z);
          if (vA > 0.0 && sheltered(p)) vA = 0.0;
          vAt = position.xy * 2.0;
          vLot = aSeed.w;
          // Slørene er trukket ud i vindens retning, som den ses fra kameraet.
          vec2 way = (viewMatrix * vec4(${WIND_X.toFixed(3)}, -0.08, ${WIND_Z.toFixed(3)}, 0.0)).xy;
          float side = length(way);
          vec2 along = side > 0.05 ? way / side : vec2(1.0, 0.0);
          float grow = 0.7 + 0.6 * aSeed.w;
          mv.xy += (along * position.x * 2.0 * mix(5.0, 10.0, side) + vec2(-along.y, along.x) * position.y * 2.0 * 2.6) * grow;
          gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
          // Regnes for lidt nærmere, end de er, så jorden ikke skærer dem over med en lige kant.
          vec4 nearer = projectionMatrix * vec4(mv.xy, min(mv.z + 4.5, -0.5), 1.0);
          gl_Position.z = nearer.z / nearer.w * gl_Position.w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 tint; uniform float strength; uniform float time;
        varying vec2 vAt; varying float vA; varying float vLot;
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        void main() {
          float round = 1.0 - smoothstep(0.2, 1.0, length(vAt));
          if (round <= 0.0) discard;
          // Lange totter, der bugter sig og løber gennem sløret.
          vec2 q = vAt * vec2(1.6, 3.2) + vLot * 40.0 - vec2(time * 0.9, 0.0);
          q.y += 0.5 * sin(q.x * 1.7 + time * 0.8);
          float wisp = noise(q) * 0.6 + noise(q * vec2(2.1, 2.9) + 7.0) * 0.4;
          gl_FragColor = vec4(tint, round * vA * strength * smoothstep(0.35, 0.8, wisp));
        }`,
    });
    this.flakes.onBeforeRender = (renderer, _s, cam) => {
      this.shared.camPos.value.setFromMatrixPosition(cam.matrixWorld);
      this.flakes.material.uniforms.pixel!.value = 2 / (renderer.domElement.height * cam.projectionMatrix.elements[5]!);
    };
    this.object.add(this.gusts, this.flakes);
    this.object.visible = false;
  }

  /** `count` firkanter med hver fire tilfældige tal. */
  private layer(count: number, material: THREE.ShaderMaterialParameters) {
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute("position", quad.getAttribute("position"));
    geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
    geo.instanceCount = count;
    const mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({ ...material, uniforms: { ...material.uniforms, ...this.shared }, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true }),
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    return mesh;
  }

  /** `intensity` 0–1; `light` 0–1 (dagslys); `wind` 0–1; `blizzard` 0–1 (snestorm); `sky` er horisontens farve. */
  update(time: number, camera: THREE.Camera, intensity: number, light: number, wind: number, blizzard = 0, sky?: THREE.Color) {
    const dt = this.last < 0 ? 0 : Math.min(Math.max(time - this.last, 0), 0.25);
    this.last = time;
    this.object.visible = intensity > 0.01;
    if (!this.object.visible) return;
    const s = this.shared;
    s.time.value = time;
    s.wind.value = wind;
    // Vindstød: vinden tager til og løjer af.
    const gust = 1 + 0.25 * Math.sin(time * 0.7) + 0.15 * Math.sin(time * 1.9 + 1);
    const along = snowSpeed(wind) * gust;
    s.speed.value.set(WIND_X * along, -(0.9 + 1.3 * wind), WIND_Z * along);
    s.travel.value.addScaledVector(s.speed.value, dt);
    s.camPos.value.copy(camera.position);
    s.tint.value.set("#eef3ff").multiplyScalar(0.3 + 0.7 * light);
    // I snestorm er luften fuld af lys fra sneen; fnuggene er lidt lysere end den.
    if (sky) s.tint.value.lerp(A.copy(sky).multiplyScalar(2.3), 0.75 * blizzard);
    const u = this.flakes.material.uniforms;
    u.intensity!.value = Math.min(1, 0.45 * intensity + 0.55 * blizzard);
    u.alpha!.value = 0.6 + 0.35 * light;
    this.gusts.visible = blizzard > 0.02;
    this.gusts.material.uniforms.strength!.value = 0.42 * blizzard * (0.7 + 0.5 * (gust - 0.6));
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
