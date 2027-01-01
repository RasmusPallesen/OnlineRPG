import * as THREE from "three";
import type { Air } from "./land";
import { Pass, FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { clearMorning } from "./weather";
import { LAND_LIGHT_GLSL, landUniforms } from "./landShadow";
import { daylight, sunElevation, type WeatherLook, type ZoneDef } from "@onlinerpg/shared";

/**
 * Volumetrisk tåge (kun den realistiske stil). Fra kameraet går vi i skridt ud gennem
 * luften bag hver pixel og lægger lyset sammen. Hvert skridt slår op i solens skyggekort,
 * så træer og huse kaster rigtige lysstråler og skygger i disen. Disen ligger lavt, følger
 * terrænet, samler sig i lavningerne og driver med vinden.
 *
 * Tågen regnes i halv opløsning med forskudte skridt, udjævnes og lægges på billedet, så
 * den holder sig til kanterne i dybden. Frostplateauet har sin egen dis og sine egne
 * solstråler (frostLighting.ts) og er ikke med; indendørs er den slukket.
 */

export interface FogAmounts {
  /** Tæthed pr. meter overalt i luften. */
  base: number;
  /** Ekstra tæthed ved jorden og højden (m), den aftager over. */
  mist: number;
  height: number;
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Zonetyper med volumetrisk tåge: disens tæthed ved daggry, om aftenen, om natten og midt på dagen. */
const ZONE_FOG: Partial<Record<ZoneDef["look"], { base: number; height: number; dawn: number; dusk: number; night: number; noon: number }>> = {
  outdoor: { base: 0.0015, height: 2.2, dawn: 0.034, dusk: 0.014, night: 0.018, noon: 0.003 },
  // Dalen: tungere dis ved floden og i skoven; stedets stemning ganges på (fogMood).
  valley: { base: 0.0012, height: 3, dawn: 0.036, dusk: 0.017, night: 0.017, noon: 0.0035 },
  // Ravneskoven: dis hele døgnet, tættest om natten; områdets egen luft ganges på.
  raven: { base: 0.0014, height: 3, dawn: 0.036, dusk: 0.022, night: 0.022, noon: 0.0065 },
  // Askeheden: tørt støv i luften hele døgnet.
  ash: { base: 0.003, height: 3.5, dawn: 0.013, dusk: 0.012, night: 0.011, noon: 0.008 },
};

/** Hvor tæt tågen er. Null: zonen har ingen volumetrisk tåge. */
export function fogAmounts(look: ZoneDef["look"], phase: number, weather: Pick<WeatherLook, "cover" | "rain" | "wind" | "fogScale">, blizzard = 0): FogAmounts | null {
  const z = ZONE_FOG[look];
  if (!z) return null;
  const day = daylight(phase);
  // Morgendisen bliver hængende, til solen er kommet op over træerne; aftenens kommer først ved solnedgang.
  const elev = sunElevation(phase);
  const morning = phase < 0.5;
  const low = 1 - smooth(morning ? 0.25 : 0.05, morning ? 0.75 : 0.4, elev);
  const light = z.noon + ((morning ? z.dawn : z.dusk) - z.noon) * low;
  let mist = z.night + (light - z.night) * day;
  // Efter en skyfri nat er morgendisen tættere og højere; efter en overskyet er der mindre af den.
  const clear = clearMorning(phase, weather);
  if (morning) mist *= 1 - 0.35 * low * day * (1 - clear) + 0.12 * clear;
  // Blæst river disen i stykker; regn vasker den ned, men gør luften tættere.
  mist *= 1 - 0.75 * smooth(0.3, 1, weather.wind);
  // Tåget vejr er det eneste, der trækker synsvidden under en tredjedel.
  const thick = smooth(0.4, 0.17, weather.fogScale);
  // Regnen er selv et slør, og hvor den slår ned, står der en lav forstøvning over jorden.
  mist += 0.005 * weather.rain;
  return {
    // I snestorm er luften selv hvid af sne.
    base: z.base + 0.0065 * weather.rain + 0.003 * thick + 0.026 * blizzard,
    mist: mist + (0.016 - mist) * thick,
    height: z.height * (1 + 0.3 * clear) * (1 - thick) + 6 * thick,
  };
}

/** Skoven og vandet holder på disen; på de åbne enge og i højderne er luften klar. */
export function fogMood(a: FogAmounts, m: { forest: number; water: number; highland: number; ruin?: number; air?: Air }): FogAmounts {
  // Over den gamle kirkegård ligger disen lavt og tæt, også når luften ellers er klar.
  const ruin = m.ruin ?? 0;
  const more = 1 + 0.9 * m.forest + 0.8 * m.water + 0.7 * ruin;
  const [mist, height] = m.air ? [m.air.mist, m.air.height] : [1, 1];
  return { base: a.base * (1 + 0.9 * m.forest), mist: (a.mist * more * (1 - 0.7 * m.highland) + 0.0025 * m.forest + 0.002 * ruin) * mist, height: a.height * (1 + 1.1 * m.forest) * height };
}

/** Disen ude ved horisonten: tæthed pr. meter forneden, og højden (m), den aftager over. */
export interface HazeAmounts {
  density: number;
  height: number;
}

/** De små zoner er kun 200 m på tværs, så dér skal disen være tættere og lavere for at kunne ses. */
const HAZE_SCALE = { small: { density: 2.4, height: 0.55 }, valley: { density: 1, height: 1 } };

/**
 * Disen ved horisonten efter vejret. Klart vejr har næsten ingen, regn hænger som et højt, gråt slør, og efter en
 * skyfri nat ligger der et lavt, tæt tæppe om morgenen, som bakkerne stikker op af.
 */
export function hazeAmounts(look: ZoneDef["look"], phase: number, w: Pick<WeatherLook, "haze" | "cover" | "rain" | "wind" | "fogScale">, blizzard = 0): HazeAmounts | null {
  if (look === "crypt" || look === "castle") return null;
  const size = look === "valley" || look === "raven" ? HAZE_SCALE.valley : HAZE_SCALE.small;
  const morning = clearMorning(phase, w);
  const thick = smooth(0.4, 0.17, w.fogScale);
  const height = 60 + 120 * w.haze;
  return {
    // Snestormen skjuler også himlen og bjergene, uanset hvor højt de når op.
    density: 0.03 * blizzard + (0.00012 + 0.0011 * w.haze ** 1.5 + 0.0045 * morning + 0.004 * thick) * size.density,
    height: (height + (26 - height) * morning) * size.height * (1 - blizzard) + 600 * blizzard,
  };
}

/** Så langt ude (m) begynder den, så den aldrig skjuler en fjende tæt på. */
export const HAZE_START = 40;
/** Himlen regnes med så meget dis (m). */
const HAZE_SKY = 4000;
/** Højden (m), disen hviler på. */
export const hazeGround = (look: ZoneDef["look"], air?: Air) => (air ? air.ground - 8 : look === "valley" ? 16 : 0);

/** Hvor meget dis (0-1) der ligger mellem kameraet og et punkt `to` meter ude i retningen `dir`. Samme regnestykke for land og himmel, så de mødes. */
export const HAZE_GLSL = /* glsl */ `
uniform float hazeDensity;
uniform float hazeHeight;
uniform float hazeGround;
float hazeCover(vec3 origin, vec3 dir, float to) {
  const float FROM = ${HAZE_START.toFixed(1)};
  if (to <= FROM) return 0.0;
  float a = max(origin.y + dir.y * FROM - hazeGround, 0.0) / hazeHeight;
  float b = max(origin.y + dir.y * to - hazeGround, 0.0) / hazeHeight;
  float mean = abs(b - a) < 0.001 ? exp(-a) : (exp(-a) - exp(-b)) / (b - a);
  return 1.0 - exp(-hazeDensity * mean * (to - FROM));
}
/** Afstanden, disen regnes til: himlen ligger bag det hele. */
float hazeReach(float depth, float len) { return depth >= 0.999999 ? ${HAZE_SKY.toFixed(1)} : len; }
`;

/** Hvor meget af disen lyset når frem til (0-1): et bjerg foran solen skygger også for luften i dalen. Kræver landLight. */
export const HAZE_LIGHT_GLSL = /* glsl */ `
float hazeLight(vec3 origin, vec3 dir, float to) {
  if (uLandShade.y <= 0.0) return 1.0;
  // Luften over de højeste bjerge er altid i lys; den tæller ikke med, hvor disen er tynd.
  float end = min(to, ${HAZE_START.toFixed(1)} + 2.0 / max(hazeDensity, 0.0005));
  float lit = 0.0;
  for (int i = 0; i < 4; i++) lit += landLight(origin + dir * mix(${HAZE_START.toFixed(1)}, max(end, ${HAZE_START.toFixed(1)}), (float(i) + 0.5) / 4.0));
  return lit * 0.25;
}
`;

/** Hvor meget tågen dækker (0-1) på `distance` meter, set vandret i højden `h` over jorden. */
export const fogCover = (a: FogAmounts, distance: number, h: number) => 1 - Math.exp(-(a.base + a.mist * Math.exp(-h / a.height)) * distance);

/** Det, tågen tegnes med lige nu. Spillet sætter det hver frame (game.ts). */
export const volumetricFog = {
  amounts: null as FogAmounts | null,
  haze: null as HazeAmounts | null,
  hazeGround: 0,
  time: 0,
  wind: 0,
  sun: null as THREE.DirectionalLight | null,
  lightDir: new THREE.Vector3(0, 1, 0),
  /** Himlens farve ved horisonten: disens farve i skygge. */
  sky: new THREE.Color(),
  land: null as THREE.DataTexture | null,
  landSize: 1,
  /** Midten af det stykke, kortet dækker. */
  landCenter: new THREE.Vector2(),
  window: null as { zone: ZoneDef; steps: Generator<void, THREE.DataTexture> | null; next: THREE.Vector2 } | null,
  /** Terrænet i den nye zone; kortet laves kun for zoner med tåge. */
  setZone(zone: ZoneDef | null) {
    this.land?.dispose();
    const fog = zone && ZONE_FOG[zone.look] ? zone : null;
    this.window = null;
    this.landCenter.set(0, 0);
    this.landSize = zone?.size ?? 1;
    this.land = null;
    // I en meget stor zone følger kortet kameraet; ellers dækker det hele zonen.
    if (fog?.tiles) {
      this.window = { zone: fog, steps: null, next: new THREE.Vector2(Infinity, 0) };
      this.landSize = LAND_WINDOW;
    } else if (fog) this.land = finish(createLandMap(fog, 0, 0, fog.size));
    this.amounts = null;
  },
  /** Flytter kortet med kameraet i en stor zone: lidt ad gangen, så billedet ikke hakker. */
  follow(camera: THREE.Vector3, budgetMs = 1) {
    const w = this.window;
    if (!w) return;
    if (!w.steps) {
      if (Math.hypot(w.next.x - camera.x, w.next.y - camera.z) < LAND_WINDOW / 5) return;
      w.next.set(Math.round(camera.x / 4) * 4, Math.round(camera.z / 4) * 4);
      w.steps = createLandMap(w.zone, w.next.x, w.next.y, LAND_WINDOW);
    }
    const until = performance.now() + (this.land ? budgetMs : 1000);
    do {
      const step = w.steps.next();
      if (!step.done) continue;
      this.land?.dispose();
      this.land = step.value;
      this.landCenter.copy(w.next);
      w.steps = null;
      return;
    } while (performance.now() < until);
  },
};

const MAP = 128;
/** Siden (m) af det stykke, kortet dækker i en stor zone. Tågen regnes 100 m ud. */
const LAND_WINDOW = 512;

function finish<T>(steps: Generator<void, T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** R = terrænets højde, G = hvor dybt stedet ligger i forhold til omgivelserne (0-1). */
function* createLandMap(zone: ZoneDef, cx: number, cz: number, size: number): Generator<void, THREE.DataTexture> {
  const cell = size / MAP;
  const heights = new Float32Array(MAP * MAP);
  for (let j = 0; j < MAP; j++) {
    for (let i = 0; i < MAP; i++) heights[j * MAP + i] = zone.height(cx + (i + 0.5) * cell - size / 2, cz + (j + 0.5) * cell - size / 2);
    yield;
  }
  const at = (i: number, j: number) => heights[Math.min(MAP - 1, Math.max(0, j)) * MAP + Math.min(MAP - 1, Math.max(0, i))]!;
  const data = new Uint16Array(MAP * MAP * 2);
  const reach = Math.round(12 / cell);
  for (let j = 0; j < MAP; j++)
    for (let i = 0; i < MAP; i++) {
      let around = 0;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        around += at(Math.round(i + Math.cos(a) * reach), Math.round(j + Math.sin(a) * reach)) / 12;
      }
      const k = (j * MAP + i) * 2;
      data[k] = THREE.DataUtils.toHalfFloat(at(i, j));
      data[k + 1] = THREE.DataUtils.toHalfFloat(smooth(-0.2, 1.8, around - at(i, j)));
    }
  const tex = new THREE.DataTexture(data, MAP, MAP, THREE.RGFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const vertexShader = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

/** Afstanden ind i billedet (m) ud fra dybden. */
const DEPTH_GLSL = /* glsl */ `
uniform sampler2D tDepth;
uniform float near;
uniform float far;
float depthAt(vec2 uv) { return near * far / (far - texture2D(tDepth, uv).r * (far - near)); }
`;

const marchShader = /* glsl */ `
uniform sampler2D tDepth;
uniform sampler2D tLand;
uniform sampler2DShadow tShadow;
uniform mat4 shadowMatrix;
uniform float shadowOn;
uniform mat4 projInv;
uniform mat4 camWorld;
uniform float landSize;
uniform vec2 landCenter;
uniform vec3 lightDir;
uniform vec3 lightColor;
uniform vec3 skyColor;
uniform float base;
uniform float mist;
uniform float mistHeight;
uniform vec2 drift;
uniform vec3 hazeColor;
varying vec2 vUv;
${HAZE_GLSL}
${LAND_LIGHT_GLSL}
${HAZE_LIGHT_GLSL}

/** Længere ude overtager den almindelige afstandståge. */
const float REACH = 100.0;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float densityAt(vec3 p) {
  vec2 land = texture2D(tLand, clamp((p.xz - landCenter) / landSize + 0.5, 0.0, 1.0)).rg;
  float h = max(p.y - land.r, 0.0);
  // Totter, der driver med vinden; højden forskyder dem, så de ikke står som søjler.
  vec2 q = p.xz * 0.07 - drift + vec2(h * 0.11, -h * 0.07);
  float wisp = smoothstep(0.2, 0.85, noise(q) * 0.65 + noise(q * 2.7 + 9.3 - drift) * 0.35);
  return base + mist * exp(-h / mistHeight) * (0.3 + 1.4 * wisp) * (0.75 + 0.9 * land.g);
}
/** 1 = lyset når frem. Uden for skyggekortet (ca. 30 m fra spilleren) regnes med lidt skygge. */
float lightAt(vec3 p) {
  const float OUTSIDE = 0.75;
  vec3 s = (shadowMatrix * vec4(p, 1.0)).xyz;
  vec2 e = abs(s.xy - 0.5);
  float inside = shadowOn * (1.0 - smoothstep(0.4, 0.49, max(e.x, e.y))) * step(s.z, 1.0);
  if (inside <= 0.0) return OUTSIDE;
  return mix(OUTSIDE, texture(tShadow, s), inside);
}
float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }

void main() {
  float depth = texture2D(tDepth, vUv).r;
  vec4 v = projInv * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  v /= v.w;
  float len = length(v.xyz);
  vec3 dir = (camWorld * vec4(v.xyz / len, 0.0)).xyz;
  vec3 origin = camWorld[3].xyz;
  float reach = min(len, REACH);

  // Støv og dråber spreder mest lys fremad: disen lyser op, når man ser mod solen.
  float c = dot(dir, lightDir);
  const float G = 0.62;
  float forward = (1.0 - G * G) / (12.566 * pow(1.0 + G * G - 2.0 * G * c, 1.5));
  vec3 sun = lightColor * mix(0.0796, forward, 0.7);

  float jitter = bayer2(gl_FragCoord.xy * 0.5) * 0.25 + bayer2(gl_FragCoord.xy);
  vec3 light = vec3(0.0);
  float through = 1.0;
  float from = 0.0;
  for (int i = 0; i < STEPS; i++) {
    // Skridtene er korte tæt på, hvor strålerne kan ses, og lange ude i det fjerne.
    float to = reach * pow(float(i + 1) / float(STEPS), 1.6);
    float t = mix(from, to, jitter);
    vec3 p = origin + dir * t;
    float stepThrough = exp(-densityAt(p) * smoothstep(0.5, 5.0, t) * (to - from));
    light += through * (1.0 - stepThrough) * (skyColor + sun * lightAt(p) * landLight(p));
    through *= stepThrough;
    from = to;
  }
  // Disen i det fjerne har horisontens farve og gløder mod solen eller månen.
  float haze = hazeCover(origin, dir, hazeReach(depth, len));
  if (haze > 0.0) light += through * haze * (hazeColor + sun * 0.5 * hazeLight(origin, dir, hazeReach(depth, len)));
  through *= 1.0 - haze;
  gl_FragColor = vec4(light, through);
}
`;

/** Gennemsnit af 4 x 4 punkter: netop det mønster, skridtene er forskudt i. Kun naboer i samme dybde tæller. */
const blurShader = /* glsl */ `
${DEPTH_GLSL}
uniform sampler2D tFog;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  float here = depthAt(vUv);
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
    vec2 uv = clamp(vUv + vec2(x, y) * texel, texel * 0.5, 1.0 - texel * 0.5);
    float w = max(0.0, 1.0 - abs(depthAt(uv) - here) / (0.08 * here + 0.1)) + 1e-4;
    sum += texture2D(tFog, uv) * w;
    total += w;
  }
  gl_FragColor = sum / total;
}
`;

const compositeShader = /* glsl */ `
${DEPTH_GLSL}
uniform sampler2D tDiffuse;
uniform sampler2D tFog;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  float here = depthAt(vUv);
  vec2 g = vUv / texel - 0.5;
  vec2 f = fract(g);
  vec2 corner = (floor(g) + 0.5) * texel;
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i & 1, i >> 1);
    vec2 uv = clamp(corner + o * texel, texel * 0.5, 1.0 - texel * 0.5);
    vec2 b = mix(1.0 - f, f, o);
    float w = (b.x * b.y + 1e-3) / (0.02 + abs(depthAt(uv) - here) / here);
    sum += texture2D(tFog, uv) * w;
    total += w;
  }
  vec4 fog = sum / total;
  vec4 col = texture2D(tDiffuse, vUv);
  gl_FragColor = vec4(col.rgb * fog.a + fog.rgb, col.a);
}
`;

const quadFor = (fragmentShader: string, uniforms: string[], defines: Record<string, number> = {}, shared: Record<string, THREE.IUniform> = {}) =>
  new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { ...Object.fromEntries(uniforms.map((name) => [name, { value: null }])), ...shared },
      defines,
      vertexShader,
      fragmentShader,
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
    }),
  );

/** Efterbehandlingstrinnet: tegner {@link volumetricFog}. Kræver scenens dybde. */
export class VolumetricFogPass extends Pass {
  depthTexture: THREE.Texture | null = null;
  private readonly fog = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private readonly soft = this.fog.clone();
  private readonly march: FullScreenQuad;
  private readonly blur = quadFor(blurShader, ["tDepth", "near", "far", "tFog", "texel"]);
  private readonly composite = quadFor(compositeShader, ["tDepth", "near", "far", "tDiffuse", "tFog", "texel"]);
  private readonly texel = new THREE.Vector2(1, 1);
  private readonly light = new THREE.Color();
  private readonly ambient = new THREE.Color();
  private readonly drift = new THREE.Vector2();

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    steps: number,
  ) {
    super();
    this.march = quadFor(
      marchShader,
      ["tDepth", "tLand", "tShadow", "shadowMatrix", "shadowOn", "projInv", "camWorld", "landSize", "landCenter", "lightDir", "lightColor", "skyColor", "base", "mist", "mistHeight", "drift", "hazeColor", "hazeDensity", "hazeHeight", "hazeGround"],
      { STEPS: steps },
      landUniforms,
    );
  }

  override setSize(width: number, height: number) {
    const w = Math.max(1, Math.ceil(width / 2));
    const h = Math.max(1, Math.ceil(height / 2));
    this.fog.setSize(w, h);
    this.soft.setSize(w, h);
    this.texel.set(1 / w, 1 / h);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const f = volumetricFog;
    const { sun, amounts } = f;
    const shadow = sun?.shadow.map?.depthTexture ?? null;
    const set = (quad: FullScreenQuad, values: Record<string, unknown>) => {
      const { uniforms } = quad.material as THREE.ShaderMaterial;
      for (const [name, value] of Object.entries(values)) uniforms[name]!.value = value;
    };
    const { near, far } = this.camera;
    const depth = { tDepth: this.depthTexture, near, far, texel: this.texel };
    set(this.march, {
      tDepth: this.depthTexture,
      tLand: f.land,
      tShadow: shadow,
      shadowMatrix: sun!.shadow.matrix,
      shadowOn: shadow ? 1 : 0,
      projInv: this.camera.projectionMatrixInverse,
      camWorld: this.camera.matrixWorld,
      landSize: f.landSize,
      landCenter: f.landCenter,
      lightDir: f.lightDir,
      lightColor: this.light.copy(sun!.color).multiplyScalar(sun!.intensity * 1.5),
      skyColor: this.ambient.copy(f.sky).multiplyScalar(0.65),
      base: amounts!.base,
      mist: amounts!.mist,
      mistHeight: amounts!.height,
      hazeColor: f.sky,
      hazeDensity: f.haze?.density ?? 0,
      hazeHeight: f.haze?.height ?? 1,
      hazeGround: f.hazeGround,
      drift: this.drift.set(1, 0.35).multiplyScalar(f.time * (0.01 + 0.05 * f.wind)),
    });
    renderer.setRenderTarget(this.fog);
    this.march.render(renderer);
    set(this.blur, { ...depth, tFog: this.fog.texture });
    renderer.setRenderTarget(this.soft);
    this.blur.render(renderer);
    set(this.composite, { ...depth, tFog: this.soft.texture, tDiffuse: readBuffer.texture });
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.composite.render(renderer);
  }

  override dispose() {
    this.fog.dispose();
    this.soft.dispose();
    for (const quad of [this.march, this.blur, this.composite]) {
      (quad.material as THREE.Material).dispose();
      quad.dispose();
    }
  }
}
