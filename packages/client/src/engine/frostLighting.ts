import * as THREE from "three";
import { Pass, FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { HAZE_GLSL, HAZE_LIGHT_GLSL, type HazeAmounts } from "./volumetricFog";
import { LAND_LIGHT_GLSL, landUniforms } from "./landShadow";
import { FROST_GROVES, FROST_LAKES, FROST_SIZE, forestDensity, frostHeight } from "@onlinerpg/shared";

/**
 * Lyset på Frostplateauet (kun den realistiske stil). Et efterbehandlingstrin
 * mellem GTAO og tonemapping, som kender verden bag hver pixel (fra dybden):
 *
 * - skyggerne fra drivende skyer glider hen over sneen, så lyset skifter hele tiden,
 * - den tætte granskov er mørk og kold, den lette skov har solpletter på sneen,
 * - lav dis ligger over søerne og i lavningerne, farvet af himlen og solen,
 * - solstråler (eller måneskær) skærer ned mellem stammerne, når solen står lavt,
 * - om natten lyser frostalfernes magi i lundene: kolde ringe og et grønblåt skær.
 *
 * Farvetonen, der følger døgnet, er fælles for alle zoner og ligger i colorGrade.ts.
 * Spillet sætter `frostLight` hver frame (game.ts); trinnet er slukket i andre zoner.
 */
export const frostLight = {
  enabled: false,
  time: 0,
  /** 0 = nat, 1 = fuld dag. */
  day: 1,
  /** Retning mod det kraftigste lys (sol eller måne), normaliseret. */
  lightDir: new THREE.Vector3(0.5, 0.8, 0.3),
  lightColor: new THREE.Color("#ffffff"),
  /** Er lyset månen? */
  moon: false,
  /** Skydække 0–1 og snefald 0–1. */
  cover: 0,
  snow: 0,
  /** Hvor meget skyerne skjuler solen (se skyVeil): så er der hverken skyskygger, solpletter eller stråler. */
  veil: 0,
  wind: 0,
  fogColor: new THREE.Color("#c8d6e6"),
  /** Disen ved horisonten. */
  haze: null as HazeAmounts | null,
};

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const MAP = 128;

/** Kort over zonen: R = skovens tæthed, G = sø, B = lund, A = terrænets højde. */
function createFrostMap(): THREE.DataTexture {
  const data = new Uint16Array(MAP * MAP * 4);
  const half = FROST_SIZE / 2;
  for (let j = 0; j < MAP; j++) {
    for (let i = 0; i < MAP; i++) {
      const x = -half + ((i + 0.5) / MAP) * FROST_SIZE;
      const z = -half + ((j + 0.5) / MAP) * FROST_SIZE;
      let lake = 0;
      for (const l of FROST_LAKES) lake = Math.max(lake, 1 - smooth(l.r - 2, l.r + 10, Math.hypot(x - l.x, z - l.z)));
      let grove = 0;
      for (const g of FROST_GROVES) grove = Math.max(grove, 1 - smooth(g.r * 0.6, g.r * 1.5, Math.hypot(x - g.x, z - g.z)));
      const k = (j * MAP + i) * 4;
      data[k] = THREE.DataUtils.toHalfFloat(forestDensity(x, z));
      data[k + 1] = THREE.DataUtils.toHalfFloat(lake);
      data[k + 2] = THREE.DataUtils.toHalfFloat(grove);
      data[k + 3] = THREE.DataUtils.toHalfFloat(frostHeight(x, z));
    }
  }
  const tex = new THREE.DataTexture(data, MAP, MAP, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

const fragmentShader = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform sampler2D tMap;
uniform mat4 projInv;
uniform mat4 camWorld;
uniform mat4 viewProj;
uniform vec3 camPos;
uniform vec3 camDir;
uniform float zoneSize;
uniform float time;
uniform float day;
uniform float moon;
uniform float cover;
uniform float snow;
uniform float veil;
uniform float wind;
uniform vec3 lightDir;
uniform vec3 lightColor;
uniform vec3 fogColor;
uniform vec3 groves[2];
uniform vec2 sunUv;
uniform float rayStrength;
varying vec2 vUv;
${HAZE_GLSL}
${LAND_LIGHT_GLSL}
${HAZE_LIGHT_GLSL}

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.55;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}

vec3 worldAt(vec2 uv, float depth, out float dist) {
  vec4 v = projInv * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  v /= v.w;
  dist = length(v.xyz);
  return (camWorld * vec4(v.xyz, 1.0)).xyz;
}
bool isSky(float depth) { return depth >= 0.99999; }

void main() {
  vec3 col = texture2D(tDiffuse, vUv).rgb;
  float depth = texture2D(tDepth, vUv).r;
  float dist;
  vec3 wp = worldAt(vUv, depth, dist);
  bool sky = isSky(depth) || dist > 380.0;
  float night = 1.0 - day;

  if (!sky) {
    vec2 muv = clamp(wp.xz / zoneSize + 0.5, 0.0, 1.0);
    vec4 m = texture2D(tMap, muv);
    float dens = m.r, lake = m.g, grove = m.b;
    float h = wp.y - m.a;              // højde over terrænet
    float ground = 1.0 - smoothstep(0.4, 1.6, h);

    // Skyggerne fra drivende skyer: kun hvor solen faktisk skinner (dag, ikke helt overskyet).
    vec2 drift = vec2(0.6, 0.25) * time * (0.012 + 0.03 * wind);
    float cloud = smoothstep(0.4, 0.62, fbm(wp.xz * 0.014 + drift));
    float cloudAmt = day * (1.0 - moon) * (0.55 + 1.6 * cover * (1.0 - cover)) * (1.0 - 0.6 * snow) * (1.0 - veil);
    col *= mix(vec3(1.0), vec3(0.42, 0.5, 0.7), cloud * clamp(cloudAmt, 0.0, 0.85));
    float sunlit = (1.0 - cloud * clamp(cloudAmt * 1.2, 0.0, 1.0)) * (1.0 - cover * 0.8) * (1.0 - veil) * landLight(wp);

    // Skovens mørke: tæt granskov sluger lyset og er kold; i let skov falder solpletter på sneen.
    float shade = dens * dens * (1.0 - smoothstep(10.0, 18.0, h));
    col *= mix(vec3(1.0), vec3(0.6, 0.68, 0.76), shade * (0.55 + 0.45 * day));
    float dapple = smoothstep(0.62, 0.8, noise(wp.xz * 0.32 + vec2(time * 0.05, 0.0)));
    float lightForest = smoothstep(0.08, 0.3, dens) * (1.0 - smoothstep(0.45, 0.8, dens));
    col += lightColor * dapple * lightForest * ground * sunlit * day * 0.22;

    // Frostalfernes magi i lundene: et koldt grønblåt skær og langsomme ringe af lys i sneen.
    float magic = 0.18 + 0.82 * smoothstep(0.35, 0.8, night);
    for (int i = 0; i < 2; i++) {
      vec3 g = groves[i];
      float r = length(wp.xz - g.xy);
      float pulse = 0.6 + 0.4 * sin(time * 0.8 + float(i) * 2.1);
      float dr = abs(r - g.z * (0.55 + 0.08 * sin(time * 0.35 + float(i))));
      float ring = smoothstep(0.3, 0.0, dr) + 0.35 * exp(-dr * 1.2);
      float dr2 = abs(r - g.z * 0.28);
      float ring2 = (smoothstep(0.22, 0.0, dr2) + 0.3 * exp(-dr2 * 1.5)) * (0.5 + 0.5 * sin(time * 1.3 + float(i)));
      float runes = smoothstep(0.7, 0.95, noise(vec2(atan(wp.z - g.y, wp.x - g.x) * 6.0, time * 0.15)));
      float glow = (ring * (0.6 + 0.4 * runes) + ring2 * 0.6) * ground;
      col += vec3(0.35, 1.0, 0.85) * glow * magic * pulse * 0.9;
    }
    float aura = grove * exp(-max(h, 0.0) / 2.5) * magic;
    col += vec3(0.12, 0.42, 0.4) * aura * (0.5 + 0.5 * sin(time * 0.6 + wp.x * 0.2)) * 0.35;

    // Lav dis: tykkest over søerne og ved daggry og nat, farvet af himlen og lyset.
    float mistBase = 0.18 + 0.55 * lake + 0.25 * (1.0 - smoothstep(-6.0, 2.0, m.a));
    float mistTime = 0.25 + 0.75 * max(night, 1.0 - smoothstep(0.2, 0.7, day)) + 0.35 * snow;
    float wisp = 0.6 + 0.6 * fbm(wp.xz * 0.06 + vec2(time * 0.03, time * 0.01));
    float mist = exp(-max(h, 0.0) / 2.2) * mistBase * mistTime * wisp * smoothstep(4.0, 40.0, dist);
    float scatter = pow(max(dot(normalize(wp - camPos), lightDir), 0.0), 6.0);
    vec3 mistCol = fogColor * (0.9 + 0.2 * day) + lightColor * scatter * 0.6 * sunlit;
    col = mix(col, mistCol, clamp(mist, 0.0, 0.75));
  }

  // Disen ved horisonten: tættere i snevejr, og et lavt tæppe efter en skyfri nat.
  vec3 toward = normalize(wp - camPos);
  float haze = hazeCover(camPos, toward, hazeReach(depth, dist));
  col = mix(col, fogColor + lightColor * pow(max(dot(toward, lightDir), 0.0), 6.0) * 0.35 * (1.0 - veil) * (haze > 0.0 ? hazeLight(camPos, toward, hazeReach(depth, dist)) : 0.0), haze);

  // Solstråler (eller måneskær): lys fra himlen bag lyskilden, blokeret af træer og bjerge.
  if (rayStrength > 0.001) {
    vec2 delta = (sunUv - vUv) * (0.9 / 32.0);
    vec2 uv = vUv;
    float illum = 0.0, decay = 1.0;
    for (int i = 0; i < 32; i++) {
      uv += delta;
      vec2 cuv = clamp(uv, 0.0, 1.0);
      float sd = texture2D(tDepth, cuv).r;
      illum += (isSky(sd) ? 1.0 : 0.0) * decay;
      decay *= 0.965;
    }
    illum /= 32.0;
    float fall = exp(-length((vUv - sunUv) * vec2(1.6, 1.0)) * 1.6);
    col += lightColor * illum * fall * rayStrength;
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

const SUN = new THREE.Vector3();
const FWD = new THREE.Vector3();
const VP = new THREE.Matrix4();

/** Efterbehandlingen for frostlyset (se toppen af filen). */
export class FrostLightPass extends Pass {
  depthTexture: THREE.Texture | null = null;
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private map: THREE.DataTexture | null = null;

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    super();
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        tMap: { value: null },
        projInv: { value: new THREE.Matrix4() },
        camWorld: { value: new THREE.Matrix4() },
        viewProj: { value: new THREE.Matrix4() },
        camPos: { value: new THREE.Vector3() },
        camDir: { value: new THREE.Vector3() },
        zoneSize: { value: FROST_SIZE },
        time: { value: 0 },
        day: { value: 1 },
        moon: { value: 0 },
        cover: { value: 0 },
        veil: { value: 0 },
        snow: { value: 0 },
        wind: { value: 0 },
        lightDir: { value: new THREE.Vector3() },
        lightColor: { value: new THREE.Color() },
        fogColor: { value: new THREE.Color() },
        groves: { value: FROST_GROVES.map((g) => new THREE.Vector3(g.x, g.z, g.r)) },
        sunUv: { value: new THREE.Vector2() },
        rayStrength: { value: 0 },
        ...landUniforms,
        hazeDensity: { value: 0 },
        hazeHeight: { value: 1 },
        hazeGround: { value: 0 },
      },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const u = this.material.uniforms;
    const p = frostLight;
    const cam = this.camera;
    u.tDiffuse!.value = readBuffer.texture;
    u.tDepth!.value = this.depthTexture;
    u.tMap!.value = this.map ??= createFrostMap();
    u.projInv!.value.copy(cam.projectionMatrixInverse);
    u.camWorld!.value.copy(cam.matrixWorld);
    u.camPos!.value.setFromMatrixPosition(cam.matrixWorld);
    cam.getWorldDirection(FWD);
    u.camDir!.value.copy(FWD);
    u.time!.value = p.time;
    u.day!.value = p.day;
    u.moon!.value = p.moon ? 1 : 0;
    u.cover!.value = p.cover;
    u.snow!.value = p.snow;
    u.veil!.value = p.veil;
    u.wind!.value = p.wind;
    u.lightDir!.value.copy(p.lightDir);
    u.lightColor!.value.copy(p.lightColor);
    u.fogColor!.value.copy(p.fogColor);
    u.hazeDensity!.value = p.haze?.density ?? 0;
    u.hazeHeight!.value = p.haze?.height ?? 1;

    // Solens (eller månens) plads på skærmen. Strålerne er stærkest, når lyset står lavt og man ser mod det.
    SUN.copy(p.lightDir).multiplyScalar(300).add(u.camPos!.value);
    VP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    SUN.applyMatrix4(VP);
    const facing = Math.max(0, FWD.dot(p.lightDir));
    const low = 1 - smooth(0.25, 0.75, p.lightDir.y);
    const onScreen = 1 - smooth(1.1, 1.8, Math.max(Math.abs(SUN.x), Math.abs(SUN.y)));
    const clear = (1 - p.cover * 0.85) * (1 - p.snow * 0.6) * (1 - p.veil);
    const power = p.moon ? 0.35 : 1;
    u.sunUv!.value.set(SUN.x * 0.5 + 0.5, SUN.y * 0.5 + 0.5);
    u.rayStrength!.value = facing * facing * (0.35 + 0.65 * low) * onScreen * clear * power * 0.9;

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
    }
    this.quad.render(renderer);
  }

  override dispose() {
    this.material.dispose();
    this.quad.dispose();
    this.map?.dispose();
  }
}
