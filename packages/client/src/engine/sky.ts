import * as THREE from "three";
import { moonAge, moonDirection, moonHeading, moonLight, moonShine, phaseOf, sunDirection } from "@onlinerpg/shared";
import { OVERLAY_LAYER } from "./paintStyles";

/**
 * Himlen: farveforløb gennem døgnet, en himmelkuppel med glød ved solen,
 * stjerner, sol og måne. Alt udregnes af verdens tid (se shared/world/season).
 */

export interface SkyKey {
  /** Solens fase 0–1 (0 midnat, 0,25 solopgang, 0,5 middag, 0,75 solnedgang). */
  t: number;
  top: string;
  horizon: string;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  /** Solens lysfarve og styrke (ved fuld højde). */
  sun: string;
  sunPower: number;
}

export const SKY_KEYS: readonly SkyKey[] = [
  { t: 0.0, top: "#04061a", horizon: "#0b1030", hemiSky: "#4a5aa0", hemiGround: "#161a2c", hemi: 0.75, sun: "#ff9a5a", sunPower: 0 },
  { t: 0.19, top: "#10173a", horizon: "#34325f", hemiSky: "#5a64a8", hemiGround: "#1d2030", hemi: 0.8, sun: "#ff9a5a", sunPower: 0 },
  { t: 0.25, top: "#3a5c9c", horizon: "#ff9a5a", hemiSky: "#ffcfa4", hemiGround: "#4a4032", hemi: 1.0, sun: "#ffb070", sunPower: 1.3 },
  { t: 0.32, top: "#5d9ae0", horizon: "#bfe0f5", hemiSky: "#dff0ff", hemiGround: "#5a6b3a", hemi: 1.2, sun: "#ffe2b0", sunPower: 1.9 },
  { t: 0.5, top: "#3f86d8", horizon: "#9cc7e8", hemiSky: "#cfe6ff", hemiGround: "#5a6b3a", hemi: 1.3, sun: "#fff1d6", sunPower: 2.4 },
  { t: 0.68, top: "#4a88d6", horizon: "#b8d4e8", hemiSky: "#d8e4f0", hemiGround: "#5a6638", hemi: 1.25, sun: "#ffe0a8", sunPower: 2.1 },
  { t: 0.75, top: "#364a9c", horizon: "#ff7a3a", hemiSky: "#ffb890", hemiGround: "#4a3a30", hemi: 1.0, sun: "#ff8a45", sunPower: 1.3 },
  { t: 0.82, top: "#191c4a", horizon: "#7a3a6a", hemiSky: "#7a64a0", hemiGround: "#252030", hemi: 0.85, sun: "#ff6a40", sunPower: 0 },
  { t: 0.92, top: "#04061a", horizon: "#0b1030", hemiSky: "#4a5aa0", hemiGround: "#161a2c", hemi: 0.75, sun: "#ff9a5a", sunPower: 0 },
  { t: 1.0, top: "#04061a", horizon: "#0b1030", hemiSky: "#4a5aa0", hemiGround: "#161a2c", hemi: 0.75, sun: "#ff9a5a", sunPower: 0 },
];

/** Resultatet for et tidspunkt. */
export interface SkyState {
  top: THREE.Color;
  horizon: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemi: number;
  sunColor: THREE.Color;
  sunPower: number;
}

export const createSkyState = (): SkyState => ({
  top: new THREE.Color(),
  horizon: new THREE.Color(),
  hemiSky: new THREE.Color(),
  hemiGround: new THREE.Color(),
  hemi: 1,
  sunColor: new THREE.Color(),
  sunPower: 0,
});

const A = new THREE.Color();
const B = new THREE.Color();
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Blander farverne mellem de to nøgler, fasen ligger imellem. */
export function sampleSky(phase: number, out: SkyState): SkyState {
  let i = 0;
  while (i < SKY_KEYS.length - 2 && phase >= SKY_KEYS[i + 1]!.t) i++;
  const a = SKY_KEYS[i]!;
  const b = SKY_KEYS[i + 1]!;
  const k = smooth(Math.min(Math.max((phase - a.t) / (b.t - a.t), 0), 1));
  const mix = (target: THREE.Color, x: string, y: string) => target.copy(A.set(x)).lerp(B.set(y), k);
  mix(out.top, a.top, b.top);
  mix(out.horizon, a.horizon, b.horizon);
  mix(out.hemiSky, a.hemiSky, b.hemiSky);
  mix(out.hemiGround, a.hemiGround, b.hemiGround);
  mix(out.sunColor, a.sun, b.sun);
  out.hemi = a.hemi + (b.hemi - a.hemi) * k;
  out.sunPower = a.sunPower + (b.sunPower - a.sunPower) * k;
  return out;
}

/** Radial glød som tekstur til sol, måne og fakkelskær. */
export function glowTexture(inner: string, outer: string, size = 128, core = 0.3): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, inner);
  grad.addColorStop(core, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Månens skive med den belyste del for `age` (0 = fuld, 0,5 = ny). Texturens +x vender den vej, månen bevæger sig. */
class MoonDisc {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas = document.createElement("canvas");
  private drawn = -1;

  constructor() {
    this.canvas.width = this.canvas.height = 256;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
  }

  /** Tegner kun igen, når fasen har flyttet sig synligt. */
  update(age: number) {
    const step = Math.round(age * 120) % 120;
    if (step === this.drawn) return;
    this.drawn = step;
    const size = this.canvas.width;
    const mid = size / 2;
    const r = size * 0.17;
    const turn = (step / 120) * Math.PI * 2;
    const lit = (1 + Math.cos(turn)) / 2;
    const g = this.canvas.getContext("2d")!;
    g.clearRect(0, 0, size, size);
    // Tiltagende måne (0,5-1) er lys forrest i banen, aftagende bagest.
    const side = step > 60 ? 1 : -1;
    // Skæret ligger om den belyste del og har ingen kant, så det ikke tegner hele kuglen op.
    const shift = side * r * (1 - lit);
    const halo = g.createRadialGradient(mid + shift, mid, 0, mid + shift, mid, mid - Math.abs(shift));
    halo.addColorStop(0, `rgba(190,205,255,${0.5 * lit})`);
    halo.addColorStop(0.4, `rgba(190,205,255,${0.3 * lit})`);
    halo.addColorStop(1, "rgba(190,205,255,0)");
    g.fillStyle = halo;
    g.fillRect(0, 0, size, size);
    const disc = () => {
      g.beginPath();
      g.arc(mid, mid, r, 0, Math.PI * 2);
    };
    // Den mørke del tegnes ikke: dér ses himlen, så månen skifter form og ikke ligner en hel kugle.
    // Den belyste del: en halvcirkel mod solen og en halv ellipse som grænse mod mørket.
    g.save();
    g.beginPath();
    const STEPS = 48;
    for (let k = 0; k <= STEPS; k++) {
      const a = (k / STEPS) * Math.PI - Math.PI / 2;
      g.lineTo(mid + side * Math.cos(a) * r, mid + Math.sin(a) * r);
    }
    for (let k = STEPS; k >= 0; k--) {
      const a = (k / STEPS) * Math.PI - Math.PI / 2;
      g.lineTo(mid - side * Math.cos(turn) * Math.cos(a) * r, mid + Math.sin(a) * r);
    }
    g.closePath();
    g.clip();
    g.fillStyle = "#e8eeff";
    disc();
    g.fill();
    // Kratere.
    g.fillStyle = "rgba(150,165,205,0.55)";
    for (const [x, y, c] of [[-0.05, -0.04, 0.045], [0.06, 0.03, 0.035], [-0.02, 0.07, 0.03], [0.05, -0.08, 0.022]] as const) {
      g.beginPath();
      g.arc(mid + x * size, mid + y * size, c * size, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    this.texture.needsUpdate = true;
  }
}

// Kuplen, skylaget og miljølyset (skyEnvironment.ts) sættes sammen af de samme stykker, så farverne altid passer.
export const SUN_GLSL = "uniform vec3 sunDir; uniform vec3 sunGlow;";
export const DOME_GLSL = /* glsl */ `
uniform vec3 top; uniform vec3 horizon;
uniform float glow; uniform vec3 moonDir; uniform float moonGlow;
vec3 domeColor(vec3 d) {
  float up = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(horizon, top, pow(up, 0.5));
  // Under horisonten: mørkere mod bunden, så terrænets kant ikke lyser.
  col = mix(col, horizon * 0.55, clamp(-d.y * 4.0, 0.0, 1.0));
  float s = max(dot(d, normalize(sunDir)), 0.0);
  // Bred glød ved horisonten mod solen, og en skarpere nær skiven.
  float lowBand = exp(-abs(d.y) * 5.0);
  col += sunGlow * glow * (pow(s, 5.0) * 0.55 * (0.35 + lowBand) + pow(s, 1280.0) * 0.9);
  float m = max(dot(d, normalize(moonDir)), 0.0);
  col += vec3(0.35, 0.42, 0.7) * moonGlow * (pow(m, 40.0) * 0.35);
  return col;
}
`;
export const CLOUD_GLSL = /* glsl */ `
uniform float time; uniform float cover; uniform float dark; uniform float flash;
uniform vec3 lit; uniform vec3 shade; uniform vec2 wind;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5; float s = 0.0;
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return s;
}
/** Skyernes farve og dækning i retningen d (kun over horisonten). */
vec4 cloudColor(vec3 d) {
  // Fladen set i perspektiv: tæt på horisonten ligger skyerne langt væk og bliver små.
  vec2 uv = d.xz / (d.y + 0.14);
  vec2 w = wind * time;
  // Det lave lag (tykke skyer) og et højt, tyndt lag, der driver langsommere og modsat.
  float lowN = fbm(uv * 0.5 + w * 0.05);
  float detail = fbm(uv * 1.9 - w * 0.09 + lowN * 1.6);
  float dens = lowN * 0.68 + detail * 0.32;
  float thr = mix(0.95, 0.2, cover);
  float a = smoothstep(thr, thr + 0.2 - 0.08 * cover, dens);
  float thick = smoothstep(thr, thr + 0.45, dens);
  float high = fbm(uv * 0.9 + vec2(40.0, 3.0) + w * 0.025);
  float cirrus = smoothstep(0.55, 0.85, high) * (0.35 + 0.25 * (1.0 - cover)) * (1.0 - a);
  // Lyse kanter, mørk kerne; mørkere i det hele, jo tungere skyerne er.
  vec3 col = mix(lit, shade, thick * (0.3 + dark * 0.7));
  col = mix(col, shade * 0.55, dark * thick * 0.55);
  float s = max(dot(d, normalize(sunDir)), 0.0);
  col += sunGlow * pow(s, 7.0) * (1.0 - thick * 0.7) * 0.7 * (1.0 - dark * 0.6);
  col += flash * vec3(0.55, 0.65, 1.0) * (0.25 + thick * 0.75);
  vec3 colHigh = lit;
  float alpha = a;
  col = mix(colHigh, col, a);
  alpha = clamp(a + cirrus, 0.0, 1.0);
  alpha *= smoothstep(0.0, 0.18, d.y);
  return vec4(col, alpha);
}
`;

export const DOME_RADIUS = 400;

/** Hvad skylaget tegnes efter (se WeatherBlend). */
export interface CloudParams {
  /** Skyernes ur (sekunder) og vinden; driften følger uret. */
  time: number;
  cover: number;
  dark: number;
  wind: number;
  /** Hvor meget skyerne skjuler sol, måne og stjerner (se skyVeil): 1 = helt. */
  veil: number;
  /** Lyn: 0–1. */
  flash: number;
  /** Hvor meget månen lyser på nattehimlen lige nu (0–1): skyerne får dens lys, og stjernerne blegner. */
  moon: number;
}
/** Solens samlede styrke: lyset på landskabet, gløden på himlen og skæret om skiven. */
export const SUN_STRENGTH = 0.6;
/** Solskivens størrelse med skæret om (verdensenheder på himmelkuplen). */
const SUN_SIZE = 30;
/** Månens samlede styrke: skæret på himlen, lyset på landskabet, skyerne og disen. Skiven selv er uændret. */
export const MOON_STRENGTH = 0.5;
export const CLEAR_CLOUDS: CloudParams = { time: 0, cover: 0, dark: 0, wind: 0.25, veil: 0, flash: 0, moon: 0 };

/** Himmelkuppel, stjerner, sol og måne; følger kameraet. */
export class Sky {
  readonly group = new THREE.Group();
  private readonly domeMat: THREE.ShaderMaterial;
  private readonly stars: THREE.Points;
  private readonly starMat: THREE.PointsMaterial;
  private readonly sun: THREE.Sprite;
  private readonly moon: THREE.Sprite;
  private readonly moonDisc = new MoonDisc();
  private readonly sunDir = new THREE.Vector3();
  private readonly moonDir = new THREE.Vector3();
  private readonly cloudMat: THREE.ShaderMaterial;

  constructor() {
    this.domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color() },
        horizon: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunGlow: { value: new THREE.Color() },
        glow: { value: 0 },
        moonDir: { value: new THREE.Vector3(0, -1, 0) },
        moonGlow: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${SUN_GLSL}
        ${DOME_GLSL}
        varying vec3 vDir;
        void main() {
          gl_FragColor = vec4(domeColor(normalize(vDir)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(DOME_RADIUS, 32, 16), this.domeMat);
    dome.renderOrder = -4;
    dome.frustumCulled = false;

    // Stjerner: tilfældige punkter, forskellig lysstyrke.
    const count = 700;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    for (let i = 0; i < count; i++) {
      const u = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const R = DOME_RADIUS - 12;
      pos.set([Math.cos(a) * r * R, u * R, Math.sin(a) * r * R], i * 3);
      const b = 0.35 + rnd() * 0.65;
      const tint = rnd();
      col.set([b * (0.85 + tint * 0.15), b * 0.92, b * (1 - tint * 0.2)], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.starMat = new THREE.PointsMaterial({
      size: 2.2,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.stars = new THREE.Points(geo, this.starMat);
    this.stars.renderOrder = -3;
    this.stars.frustumCulled = false;

    const sunTex = glowTexture("rgba(255,244,214,1)", "rgba(255,190,110,0)", 128, 0.22);
    this.sun = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: sunTex, transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending }),
    );
    this.sun.scale.setScalar(SUN_SIZE);
    this.sun.renderOrder = -2;
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.moonDisc.texture, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    this.moon.scale.setScalar(70);
    this.moon.renderOrder = -2;
    // Sol og måne er i skærmfarver (toneMapped: false) og lægges oven på en eventuel malet stil.
    this.sun.layers.set(OVERLAY_LAYER);
    this.moon.layers.set(OVERLAY_LAYER);

    // Skyer: et støjfelt på en flade højt oppe (set i perspektiv), der driver med vinden. To lag med hver sin fart.
    this.cloudMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        time: { value: 0 },
        cover: { value: 0 },
        dark: { value: 0 },
        flash: { value: 0 },
        lit: { value: new THREE.Color() },
        shade: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunGlow: { value: new THREE.Color() },
        wind: { value: new THREE.Vector2(1, 0.35) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${SUN_GLSL}
        ${CLOUD_GLSL}
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          if (d.y <= 0.0) discard;
          gl_FragColor = cloudColor(d);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const clouds = new THREE.Mesh(new THREE.SphereGeometry(DOME_RADIUS - 4, 32, 16), this.cloudMat);
    clouds.renderOrder = -1;
    clouds.frustumCulled = false;

    this.group.add(dome, this.stars, this.sun, this.moon, clouds);
  }

  /** Sætter himlen for verdens tid i døgn (dato, klokken og månefase); `state` er farverne fra sampleSky, `night` 0–1, `overcast` dæmper sol, måne og stjerner. */
  update(days: number, camera: THREE.Camera, state: SkyState, night: number, overcast = 0, clouds: CloudParams = CLEAR_CLOUDS) {
    const phase = phaseOf(days);
    const open = 1 - clouds.veil;
    this.group.position.copy(camera.position);
    const d = sunDirection(days);
    this.sunDir.set(d.x, d.y, d.z).normalize();
    const elev = d.y;

    const u = this.domeMat.uniforms as Record<string, { value: any }>;
    u.top!.value.copy(state.top);
    u.horizon!.value.copy(state.horizon);
    u.sunDir!.value.copy(this.sunDir);
    u.sunGlow!.value.copy(state.sunColor);
    // Gløden er stærkest, når solen står lavt.
    u.glow!.value = Math.max(0, 1 - Math.abs(elev) * 2.2) * (1 - overcast * 0.6) + Math.max(0, elev) * 0.15;
    u.glow!.value *= open * SUN_STRENGTH;
    const md = moonDirection(days);
    this.moonDir.set(md.x, md.y, md.z).normalize();
    const moonLit = moonLight(days);
    const shine = moonShine(days);
    u.moonDir!.value.copy(this.moonDir);
    u.moonGlow!.value = MOON_STRENGTH * Math.max(0, md.y) * shine * night * (1 - overcast) * open;

    this.sun.position.copy(this.sunDir).multiplyScalar(DOME_RADIUS - 20);
    this.moon.position.copy(this.moonDir).multiplyScalar(DOME_RADIUS - 20);
    const sunVis = Math.min(Math.max((elev + 0.12) / 0.2, 0), 1) * (1 - overcast * 0.7) * open;
    // Om dagen står månen bleg på himlen; den er næsten væk ved nymåne.
    const moonVis = Math.min(Math.max((md.y + 0.1) / 0.25, 0), 1) * (1 - overcast * 0.8) * open * (0.3 + 0.7 * night) * Math.min(1, 0.25 * night + moonLit * 6);
    this.sun.material.opacity = sunVis;
    this.sun.material.color.copy(state.sunColor).lerp(A.set("#ffffff"), 0.4).multiplyScalar(SUN_STRENGTH);
    // Solen er større og rødere nær horisonten.
    this.sun.scale.setScalar(SUN_SIZE * (1 + Math.max(0, 0.35 - Math.abs(elev)) * 1.2));
    this.sun.visible = sunVis > 0.01;
    this.moon.material.opacity = moonVis;
    this.moon.visible = moonVis > 0.01;
    if (this.moon.visible) {
      this.moonDisc.update(moonAge(days));
      // Den lyse side vender langs banen mod solen, set fra kameraet.
      const h = moonHeading(days);
      const m = camera.matrixWorld.elements;
      const along = (o: number) => h.x * m[o]! + h.y * m[o + 1]! + h.z * m[o + 2]!;
      this.moon.material.rotation = Math.atan2(along(4), along(0));
    }

    // Skyernes farve: hvide af dagslys (rødlige ved solnedgang), blågrå om natten; undersiden mørkere.
    const day = 1 - night;
    const cu = this.cloudMat.uniforms as Record<string, { value: any }>;
    cu.time!.value = clouds.time;
    cu.cover!.value = clouds.cover;
    cu.dark!.value = clouds.dark;
    cu.flash!.value = clouds.flash;
    cu.wind!.value.set(1, 0.35).multiplyScalar(0.4 + clouds.wind * 1.6);
    cu.sunDir!.value.copy(this.sunDir);
    cu.sunGlow!.value.copy(state.sunColor).multiplyScalar(open);
    const lit = cu.lit!.value as THREE.Color;
    lit.set("#ffffff").lerp(state.sunColor, Math.max(0, 1 - Math.abs(elev) * 2.6) * 0.55).multiplyScalar((0.3 + 0.75 * day) * (1 - 0.4 * clouds.dark));
    lit.lerp(A.copy(state.horizon).multiplyScalar(1.8), night * 0.8);
    // Om natten er det månen, der lyser skyerne op.
    lit.multiplyScalar(1 - night * 0.5 * (1 - clouds.moon)).add(A.setRGB(0.07, 0.085, 0.14).multiplyScalar(clouds.moon));
    // Helt sorte bliver de aldrig: lidt af lyset er der altid.
    lit.add(A.setRGB(0.016, 0.02, 0.032).multiplyScalar(night));
    const shade = cu.shade!.value as THREE.Color;
    shade.copy(lit).multiplyScalar(0.5 - 0.22 * clouds.dark).lerp(A.copy(state.top), 0.25);

    // Stjernerne drejer langsomt med natten.
    this.stars.rotation.set(0.6, 0, phase * Math.PI * 2);
    this.starMat.opacity = Math.max(0, night - 0.35) / 0.65 * (1 - overcast) * open * (1 - 0.45 * clouds.moon);
    this.stars.visible = this.starMat.opacity > 0.01;
  }

  /** Styrken af gløden om solen lige nu. */
  get glow(): number {
    return this.domeMat.uniforms.glow!.value as number;
  }

  /** Himlens og skyernes tal, til miljølyset: samme objekter, så de altid er dem, der tegnes med. */
  get uniforms(): Record<string, THREE.IUniform> {
    return { ...this.domeMat.uniforms, ...this.cloudMat.uniforms };
  }

  setVisible(v: boolean) {
    this.group.visible = v;
  }
}
