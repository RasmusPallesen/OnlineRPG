import * as THREE from "three";
import { SHELTER_GLSL, underRoof } from "./shelter";

/**
 * Regnen i lag, hver i sin kasse omkring kameraet (meter): store, uskarpe dråber lige foran øjet, de dråber man kan
 * skelne, og langt flere fine ude i dybden. Bagest driver byger som bløde slør.
 */
const LAYERS = [
  { box: new THREE.Vector3(9, 9, 9), count: 650 },
  { box: new THREE.Vector3(30, 20, 30), count: 10000 },
  { box: new THREE.Vector3(84, 36, 84), count: 20000 },
  { box: new THREE.Vector3(150, 1, 150), count: 70 },
] as const;
/** Så mange stænk kan ses ad gangen; hvert lever et kvart sekund. */
const SPLASHES = 900;
const SPLASH_LIFE_S = 0.28;
const SPLASH_RADIUS = 13;
/** Vindens fart (m/s) for `wind` = 1. */
const WIND_SPEED = 3.4;

/** Det svage skær, dråberne har på den mørkeste nat, så man kan se, at det regner. */
const NIGHT_GLINT = new THREE.Color(0.016, 0.019, 0.026);

/** Hvor højt (y) en dråbe rammer i et punkt: jord, sten, tag eller vand. Null: ingen stænk dér. */
export type RainGround = (x: number, z: number) => number | null;

/** Lyset fra fakler og lygter på en dråbe (i kameraets rum), så regnen lyser op om natten. */
const LAMPS_GLSL = /* glsl */ `
#if NUM_POINT_LIGHTS > 0
struct PointLight { vec3 position; vec3 color; float distance; float decay; };
uniform PointLight pointLights[NUM_POINT_LIGHTS];
#endif
vec3 lampLight(vec3 p) {
  vec3 sum = vec3(0.0);
  #if NUM_POINT_LIGHTS > 0
  for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
    float d = distance(pointLights[i].position, p);
    float reach = pointLights[i].distance > 0.0 ? clamp(1.0 - pow(d / pointLights[i].distance, 4.0), 0.0, 1.0) : 1.0;
    sum += pointLights[i].color * reach * reach / max(pow(d, pointLights[i].decay), 0.6);
  }
  #endif
  return sum * 0.045;
}
`;

const NOISE_GLSL = /* glsl */ `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
`;

const lit = (uniforms: Record<string, THREE.IUniform>) => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...uniforms });

/**
 * Regnen. Hver dråbe er en tynd, gennemsigtig stribe: så lang, som dråben når at falde, mens øjet ser den.
 * Store dråber falder hurtigere og er længere end små, og vinden tager mest i de små. Dråberne har himlens
 * farve, så de næsten forsvinder mod skyerne og ses mod mørke træer. Dybden kommer af lagene (LAYERS): dråberne
 * bliver finere og svagere udefter og ender som byger, der driver forbi. Hvor de rammer, springer der stænk op.
 */
export class Rain {
  readonly object = new THREE.Group();
  /** Sættes af spillet for hver zone; uden den er der ingen stænk. */
  ground: RainGround | null = null;
  private readonly drops: THREE.ShaderMaterial;
  private readonly splashes: THREE.ShaderMaterial;
  private readonly born: THREE.InstancedBufferAttribute;
  private readonly spots: THREE.InstancedBufferAttribute;
  private readonly forward = new THREE.Vector3();
  private next = 0;
  private due = 0;
  private last = 0;

  constructor() {
    const count = LAYERS.reduce((n, l) => n + l.count, 0);
    const place = new Float32Array(count * 3);
    const lot = new Float32Array(count * 3);
    let i = 0;
    LAYERS.forEach((layer, k) => {
      for (const end = i + layer.count; i < end; i++) {
        place.set([Math.random(), Math.random(), Math.random()], i * 3);
        lot.set([Math.random(), Math.random(), k], i * 3);
      }
    });
    const geo = quads(count);
    geo.setAttribute("place", new THREE.InstancedBufferAttribute(place, 3));
    geo.setAttribute("lot", new THREE.InstancedBufferAttribute(lot, 3));
    this.drops = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      lights: true,
      side: THREE.DoubleSide,
      uniforms: lit({
        time: { value: 0 },
        intensity: { value: 0 },
        camPos: { value: new THREE.Vector3() },
        boxes: { value: LAYERS.map((l) => l.box) },
        wind: { value: new THREE.Vector2() },
        tint: { value: new THREE.Color() },
        /** Bredden (m) af et punkt på skærmen i 1 m's afstand. */
        pixel: { value: 0.001 },
      }),
      vertexShader: /* glsl */ `
        attribute vec3 place; attribute vec3 lot;
        uniform float time; uniform float intensity; uniform float pixel;
        uniform vec3 camPos; uniform vec3 boxes[4]; uniform vec2 wind; uniform vec3 tint;
        varying vec2 vAt; varying vec3 vColor; varying float vAlpha; varying float vVeil; varying float vSeed;
        ${LAMPS_GLSL}
        ${NOISE_GLSL}
        ${SHELTER_GLSL}
        void main() {
          int layer = int(lot.z + 0.5);
          vec3 size = boxes[layer];
          vAt = position.xy * 2.0;
          vVeil = layer == 3 ? 1.0 : 0.0;
          if (layer == 3) {
            // En byge på afstand: et bredt, blødt slør, der står på skrå i vinden og driver forbi.
            vec2 at = fract(place.xz + (wind * time * 0.8 - camPos.xz) / size.xz + 0.5) - 0.5;
            vec3 c = camPos + vec3(at.x * size.x, 5.0 + 4.0 * lot.y, at.y * size.z);
            float away = length(at * size.xz);
            vec3 side = normalize(vec3(c.z - camPos.z, 0.0, camPos.x - c.x));
            float tall = 24.0 + 10.0 * lot.y;
            c += side * position.x * (12.0 + 10.0 * lot.x) + vec3(-wind.x, 9.0, -wind.y) / 9.0 * position.y * tall;
            vSeed = lot.x * 91.7;
            vAlpha = 0.085 * intensity * smoothstep(20.0, 34.0, away) * smoothstep(75.0, 55.0, away);
            vColor = tint * 0.8;
            gl_Position = vAlpha > 0.0 ? projectionMatrix * viewMatrix * vec4(c, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          // De fleste dråber er små. Voldsom regn har flere store.
          float mm = 0.9 + 3.1 * pow(lot.y, 2.6 - 1.2 * intensity);
          float speed = 1.3 * (9.65 - 10.3 * exp(-0.6 * mm));
          float fallen = place.y + time * speed / size.y;
          float round = floor(fallen);
          float y = 1.0 - (fallen - round);
          // Et nyt sted for hvert fald; undervejs driver dråben med vinden.
          vec2 xz = place.xz + vec2(hash(vec2(round, lot.x)), hash(vec2(lot.x, round + 7.0)));
          vec2 blow = wind / speed;
          xz = fract(xz + (blow * (1.0 - y) * size.y - camPos.xz) / size.xz + 0.5);
          vec3 p = camPos + (vec3(xz.x, y, xz.y) - vec3(0.5, 0.5, 0.5)) * size;
          // Byger: regnen er tættere nogle steder end andre, og de driver forbi.
          float gust = noise(p.xz * 0.045 - wind * time * 0.05);
          float on = step(lot.x, intensity * (0.62 + 0.6 * gust));
          float edge = 1.0 - max(abs(xz.x - 0.5), abs(xz.y - 0.5)) * 2.0;

          vec3 dir = normalize(vec3(blow.x, -1.0, blow.y));
          vec3 look = p - camPos;
          float away = length(look);
          vec3 side = normalize(cross(dir, look));
          float px = pixel * away;
          float width, len, alpha;
          float real = mm * 0.0018;
          len = speed * 0.042;
          if (layer == 0) {
            // Lige foran øjet er dråben uskarp: bred, blød og næsten gennemsigtig.
            float blur = 0.0045 + 0.006 * lot.y;
            width = real + blur;
            alpha = 0.3 * smoothstep(0.6, 1.8, away) * smoothstep(4.6, 3.0, away);
          } else {
            width = max(real, px * 1.15);
            // En dråbe, der er smallere end et punkt på skærmen, bliver svagere i stedet for bredere.
            alpha = pow(min(1.0, real / width), 0.6) * (layer == 1
              ? 0.75 * smoothstep(1.6, 4.0, away) * smoothstep(15.0, 10.0, away)
              : 1.6 * smoothstep(8.0, 14.0, away) * exp(-0.03 * away));
          }
          vSeed = lot.x * 91.7 + round;
          vAlpha = on * alpha * smoothstep(0.0, 0.2, edge) * smoothstep(0.0, 0.06, y) * smoothstep(1.0, 0.93, y);
          if (vAlpha > 0.0 && sheltered(p)) vAlpha = 0.0;
          p += side * position.x * width + dir * position.y * len;
          vec4 v = viewMatrix * vec4(p, 1.0);
          vColor = tint * (0.85 + 0.3 * lot.y) + (vAlpha > 0.0 && layer < 2 ? lampLight(v.xyz) : vec3(0.0));
          gl_Position = vAlpha > 0.0 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vAt; varying vec3 vColor; varying float vAlpha; varying float vVeil; varying float vSeed;
        uniform float time;
        ${NOISE_GLSL}
        void main() {
          float a;
          if (vVeil > 0.5) {
            // Fine striber i to størrelser, som løber hurtigt ned gennem sløret; ingen kanter.
            vec2 q = vec2(vAt.x * 26.0 + vSeed, vAt.y * 1.6 + time * 1.5);
            float streaks = 0.6 * noise(q) + 0.4 * noise(q * vec2(2.7, 1.9) + 5.0);
            vec2 soft = 1.0 - vAt * vAt;
            a = soft.x * soft.x * soft.y * (0.35 + 1.1 * streaks);
          } else {
            // Blød på tværs og spids i enderne; dråben dirrer i faldet, så striben er ujævnt lys.
            float ends = 1.0 - vAt.y * vAt.y;
            a = (1.0 - vAt.x * vAt.x) * ends * (0.8 + 0.2 * sin(vAt.y * 9.0 + vSeed));
          }
          a *= vAlpha;
          if (a < 0.004) discard;
          gl_FragColor = vec4(vColor, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });

    const splash = quads(SPLASHES);
    this.spots = new THREE.InstancedBufferAttribute(new Float32Array(SPLASHES * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.born = new THREE.InstancedBufferAttribute(new Float32Array(SPLASHES * 2).fill(-100), 2).setUsage(THREE.DynamicDrawUsage);
    splash.setAttribute("spot", this.spots);
    splash.setAttribute("born", this.born);
    this.splashes = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      lights: true,
      uniforms: lit({ time: { value: 0 }, tint: { value: new THREE.Color() }, pixel: { value: 0.001 } }),
      vertexShader: /* glsl */ `
        attribute vec3 spot; attribute vec2 born;
        uniform float time; uniform vec3 tint; uniform float pixel;
        varying vec2 vAt; varying float vAge; varying float vSeed; varying float vDot; varying float vFade; varying vec3 vColor;
        ${LAMPS_GLSL}
        void main() {
          vAge = (time - born.x) / ${SPLASH_LIFE_S.toFixed(2)};
          vSeed = born.y * 57.0;
          vAt = vec2(position.x * 2.0, position.y + 0.5);
          float size = 0.05 + 0.09 * born.y * born.y;
          vec4 v = viewMatrix * vec4(spot, 1.0);
          float away = -v.z;
          // Stænkets dråber er aldrig mindre end et punkt på skærmen.
          vDot = max(0.035, pixel * away * 0.7 / size);
          vFade = 1.0 - 0.9 * smoothstep(4.0, 16.0, away);
          v.xy += vec2(position.x * size * 2.0, (position.y + 0.42) * size);
          vColor = tint * 1.15 + lampLight(v.xyz);
          gl_Position = vAge >= 0.0 && vAge < 1.0 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vAt; varying float vAge; varying float vSeed; varying float vDot; varying float vFade; varying vec3 vColor;
        float hash1(float n) { return fract(sin(n) * 43758.5453); }
        void main() {
          // Den lille krone, hvor dråben ramte, og fem stænk, der flyver op og falder igen.
          float crown = smoothstep(0.12, 0.0, abs(vAt.y - 0.1 * vAge)) * smoothstep(0.1 + 0.4 * vAge, 0.0, abs(vAt.x)) * (1.0 - vAge) * 0.7;
          float a = crown;
          for (int i = 0; i < 5; i++) {
            float k = vSeed + float(i) * 3.7;
            float out_ = (float(i) - 2.0) * 0.3 + (hash1(k) - 0.5) * 0.3;
            float up = 1.7 + 1.6 * hash1(k + 1.3);
            vec2 at = vec2(out_ * vAge, up * vAge - 2.9 * vAge * vAge + 0.06);
            vec2 d = (vAt - at) * vec2(1.0, 1.0);
            a = max(a, smoothstep(vDot * 1.6, vDot * 0.3, length(d)));
          }
          // Den fine forstøvning omkring nedslaget.
          a = max(a * 0.4, 0.06 * smoothstep(1.0, 0.0, length((vAt - vec2(0.0, 0.25)) * vec2(1.1, 2.2))));
          a *= vFade * (1.0 - vAge * vAge);
          if (a < 0.01) discard;
          gl_FragColor = vec4(vColor, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });

    for (const mesh of [new THREE.Mesh(geo, this.drops), new THREE.Mesh(splash, this.splashes)]) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 10;
      this.object.add(mesh);
    }
    this.object.visible = false;
  }

  /**
   * `intensity` 0–1; `sky` er himlens farve ved horisonten (dråberne samler lyset fra hele himlen); `wind` 0–1
   * driver dråberne; `pixels` er billedets højde.
   */
  update(time: number, camera: THREE.PerspectiveCamera, intensity: number, sky: THREE.Color, wind: number, pixels: number) {
    this.object.visible = intensity > 0.01;
    // Uret kan springe (fanen har været skjult): så begynder stænkene forfra i stedet for at komme på én gang.
    const dt = Math.min(Math.max(time - this.last, 0), 0.1);
    this.last = time;
    if (!this.object.visible) return;
    const pixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / Math.max(1, pixels);
    const u = this.drops.uniforms;
    u.time!.value = time;
    u.intensity!.value = Math.min(1, intensity);
    u.camPos!.value.copy(camera.position);
    u.wind!.value.set(1, 0.35).multiplyScalar(wind * WIND_SPEED);
    u.tint!.value.copy(sky).multiplyScalar(1.35).add(NIGHT_GLINT);
    u.pixel!.value = pixel;
    const s = this.splashes.uniforms;
    s.time!.value = time;
    s.tint!.value.copy(u.tint!.value);
    s.pixel!.value = pixel;
    this.splash(time, dt, camera, intensity);
  }

  /** Nye stænk omkring kameraet, flest foran det. */
  private splash(time: number, dt: number, camera: THREE.Camera, intensity: number) {
    if (!this.ground) return;
    this.due = Math.min(this.due + dt * Math.min(1, intensity) * (SPLASHES / SPLASH_LIFE_S) * 0.95, SPLASHES / 4);
    if (this.due < 1) return;
    camera.getWorldDirection(this.forward).setY(0).normalize();
    for (; this.due >= 1; this.due--) {
      const r = 1 + (SPLASH_RADIUS - 1) * Math.random();
      const a = Math.random() * Math.PI * 2;
      const x = camera.position.x + Math.cos(a) * r + this.forward.x * SPLASH_RADIUS * 0.7;
      const z = camera.position.z + Math.sin(a) * r + this.forward.z * SPLASH_RADIUS * 0.7;
      const y = this.ground(x, z);
      if (y === null || (underRoof(x, z) && y < camera.position.y + 2)) continue;
      this.spots.setXYZ(this.next, x, y, z);
      this.born.setXY(this.next, time - Math.random() * dt, Math.random());
      this.next = (this.next + 1) % SPLASHES;
    }
    this.spots.needsUpdate = true;
    this.born.needsUpdate = true;
  }
}

function quads(count: number): THREE.InstancedBufferGeometry {
  const plane = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = plane.index;
  geo.setAttribute("position", plane.getAttribute("position"));
  geo.instanceCount = count;
  return geo;
}
