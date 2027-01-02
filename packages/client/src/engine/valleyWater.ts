import * as THREE from "three";
import { millWheel, streamBed } from "@onlinerpg/shared";
import { FLOW_STEP, splashAt, streamFlow, type Stream } from "./valleyFlow";
import type { Land, StillWater } from "./land";
import { VALLEY_LAND } from "./valleyLand";
import { setWakeTime } from "./valleyWakes";

/**
 * Dalens vand: floden, bækken og skovsøen. Fladerne følger vandspejlet i shared, så man svømmer netop dér, hvor
 * vandet tegnes. Vandet er gennemsigtigt ved bredden og mørkt på dybet, bølgerne driver med strømmen, og hvor
 * løbet er stejlt eller lavt, skummer det. Himlen spejles gennem miljølyset; lavt over horisonten spejles skoven.
 */

const MAX_SWIMMERS = 6;
/** Punkter på tværs af et vandløb: afstand fra midten i forhold til den halve bredde. */
const ACROSS = [-1, -0.93, -0.84, -0.7, -0.5, -0.25, 0, 0.25, 0.5, 0.7, 0.84, 0.93, 1];
/** Fladen går så langt (m) ind under bredden, så kanten altid er jordens. */
const UNDER = 1.1;
const CHUNK = 80;
/** Så langt (m) når bækken ind over floden, mens den tyndes ud. */
const MOUTH = 5;

const uniforms = {
  uFlowTime: { value: 0 },
  uWaterWind: { value: 0 },
  uWaterRain: { value: 0 },
  uWaterDay: { value: 1 },
  /** Isen langs bredden (0-1). */
  uWaterIce: { value: 0 },
  /** Møllehjulets fod: her er der altid skum. */
  uMill: { value: new THREE.Vector3() },
  /** Figurer i vandet: sted (x, z), hvor hurtigt de bevæger sig, og om de er der. */
  uSwimmers: { value: Array.from({ length: MAX_SWIMMERS }, () => new THREE.Vector4()) },
};

interface Sheet {
  position: number[];
  normal: number[];
  /** Strøm (x, z), vanddybde og skum. */
  flow: number[];
  /** Langs og på tværs af strømmen (m), skov ved bredden og afstand til bredden. */
  bank: number[];
  /** Retningen ud mod bredden (fladen bliver bredere på afstand, som terrænet gør) og sprøjtet ved foden af et fald. */
  widen: number[];
  index: number[];
}
const sheet = (): Sheet => ({ position: [], normal: [], flow: [], bank: [], widen: [], index: [] });

function toMesh(s: Sheet, material: THREE.Material): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(s.position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(s.normal, 3));
  g.setAttribute("flow", new THREE.Float32BufferAttribute(s.flow, 4));
  g.setAttribute("bank", new THREE.Float32BufferAttribute(s.bank, 4));
  g.setAttribute("widen", new THREE.Float32BufferAttribute(s.widen, 3));
  g.setIndex(s.index);
  g.computeBoundingSphere();
  g.boundingSphere!.radius += 20;
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  // Vandet er gennemsigtigt, men skriver dybde, så tågen og stemningen regner fra overfladen.
  mesh.renderOrder = 1;
  return mesh;
}

/** Havets dønninger bygges op, så mange meter fra land begynder bølgerne at brække. */
export const SURF = { period: 6.4, length: 13, breaks: 40, runup: 0.36 } as const;

/**
 * Havets bølger: `s` er meter fra kysten (negativ inde på stranden), `l` meter langs den. Kammene følger kysten, bliver
 * kortere og stejlere, jo lavere vandet er, brækker og løber op ad sandet. Svaret er højden (m), stedet i bølgen
 * (0-1, kammen ved 0,35) og bølgens egen styrke.
 */
const SURF_GLSL = `
float surfHash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float surfNoise(float x) { float i = floor(x), f = fract(x); return mix(surfHash(i), surfHash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
vec3 surf(float s, float l, float time, float wind) {
  float away = max(s, 0.0);
  float bend = 1.5 * surfNoise(l * 0.013) + 0.55 * surfNoise(l * 0.047 + 9.0);
  float phase = 40.0 * log(1.0 + away / 40.0) / ${SURF.length.toFixed(1)} + time / ${SURF.period.toFixed(1)} + bend;
  float id = floor(phase), p = phase - id;
  // Ingen to bølger er lige store, og kammen er ikke lige høj hele vejen.
  float own = (0.55 + 0.45 * surfHash(id)) * (0.65 + 0.5 * surfNoise(l * 0.03 + id * 7.3));
  // Forsiden bliver stejl, når bunden bremser bølgen.
  float crest = mix(0.5, 0.35, 1.0 - smoothstep(12.0, 60.0, away));
  float q = p < crest ? 0.5 * p / crest : 0.5 + 0.5 * (p - crest) / (1.0 - crest);
  float up = pow(sin(3.14159 * q), mix(2.6, 1.6, smoothstep(0.0, 40.0, away)));
  float tall = mix(${SURF.runup.toFixed(2)}, 1.1, smoothstep(0.0, 14.0, away)) * mix(1.0, 0.6, smoothstep(28.0, 110.0, away));
  return vec3((up * own - 0.14) * tall * (0.75 + 0.75 * wind), p / crest, own);
}`;

function material(sea = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: sea ? "RavenSea" : "ValleyWater", color: "#ffffff", roughness: 0.07, metalness: 0, transparent: true, depthWrite: true });
  m.userData.ownWetness = true;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", `${sea ? `#define SEA\nuniform float uFlowTime;\nuniform float uWaterWind;\n${SURF_GLSL}\n` : ""}attribute vec4 flow;\nattribute vec4 bank;\nattribute vec3 widen;\nvarying float vSplash;\nvarying vec4 vFlow;\nvarying vec4 vBank;\nvarying vec3 vWorld;\nvoid main() {`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vFlow = flow;
vBank = bank;
vSplash = widen.z;
transformed.xz += widen.xy * clamp((distance(cameraPosition, position) - 160.0) * 0.03, 0.0, 17.0);
#ifdef SEA
float lift = surf(bank.w, bank.y, uFlowTime, uWaterWind).x * (1.0 - smoothstep(60.0, 150.0, bank.w));
transformed.y += lift;
vFlow.z += lift;
#endif
vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `${sea ? "#define SEA\n" : ""}varying vec4 vFlow;
varying float vSplash;
varying vec4 vBank;
varying vec3 vWorld;
uniform float uFlowTime;
uniform float uWaterWind;
uniform float uWaterRain;
uniform float uWaterDay;
uniform float uWaterIce;
float waterIce = 0.0;
uniform vec3 uMill;
uniform vec4 uSwimmers[${MAX_SWIMMERS}];
float wHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
/** Støj med hældning: x er højden, yz hældningen. */
vec3 wNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = wHash(i), b = wHash(i + vec2(1, 0)), c = wHash(i + vec2(0, 1)), d = wHash(i + vec2(1, 1));
  float k = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * vec2(b - a + k * u.y, c - a + k * u.x));
}
${sea ? SURF_GLSL : ""}
float waterFoam = 0.0;
vec2 waterTilt = vec2(0.0);
float waterDeep = 0.0;
float waterEdge = 1.0;
void main() {`,
      )
      .replace(
        "#include <color_fragment>",
        `{
  float speed = length(vFlow.xy);
  vec2 dir = speed > 0.001 ? vFlow.xy / speed : vec2(0.8, 0.6);
  // Vandet regnes i strømmens egne retninger, så mønstret trækkes ud på langs. To faser afløser hinanden,
  // så det aldrig strækkes i stykker, hvor farten skifter. Punktet er meter langs og på tværs af løbet: verdens
  // punkter drejet efter strømmen ville forskyde mønstret meget langt fra origo, når strømmen drejer lidt.
  vec2 q = vWorld.xz;
  vec2 lane = speed > 0.001 ? vBank.xy : q;
  float away = length(cameraPosition - vWorld);
  float detail = 1.0 - smoothstep(35.0, 170.0, away);
  float calm = 1.0 - smoothstep(0.02, 0.4, speed);
  vec2 drift = vec2(0.92, 0.38) * uFlowTime * 0.35;
  float wander = 0.0, riffle = 1.0, white = 0.0;
  if (speed > 0.001) {
    // Strømmen er aldrig jævn: den svinger fra side til side, og blanke pletter skifter med krusede.
    vec3 w1 = wNoise(lane * vec2(0.055, 0.15)), w2 = wNoise(lane * vec2(0.09, 0.21) + 31.0);
    lane += (vec2(w1.x, w2.x) - 0.5) * vec2(5.0, 2.6);
    wander = w1.x;
    riffle = 0.3 + 1.2 * max(smoothstep(0.38, 0.72, wNoise(lane * vec2(0.08, 0.27) + 11.0).x), 1.0 - smoothstep(0.12, 0.55, vFlow.z));
    white = clamp(vFlow.w * (0.75 + 0.5 * w2.x) + 0.42 * (1.0 - smoothstep(0.03, 0.22, vFlow.z)) * min(speed, 1.0) * w1.x, 0.0, 1.0);
  }
#ifdef SEA
  {
    // Dønningen: hældningen regnes af samme formel som punkterne, så lyset passer med formen.
    vec2 offshore = -dir;
    vec3 here = surf(vBank.w, vBank.y, uFlowTime, uWaterWind);
    float ahead = surf(vBank.w + 0.5, vBank.y, uFlowTime, uWaterWind).x;
    float shown = 1.0 - 0.7 * smoothstep(120.0, 600.0, away);
    waterTilt += offshore * (ahead - here.x) / 0.5 * shown;
    // Uro: krappe søer på skrå af dønningen i tre størrelser, der løber hver sin vej mod land.
    float rough = (0.55 + 0.75 * uWaterWind) * smoothstep(2.0, 30.0, vBank.w + 4.0);
    vec2 run = dir * uFlowTime;
    vec3 c1 = wNoise(q * 0.085 - run * 0.16), c2 = wNoise(mat2(0.8, 0.6, -0.6, 0.8) * q * 0.21 - run.yx * 0.22 + 17.0), c3 = wNoise(mat2(0.6, -0.8, 0.8, 0.6) * q * 0.55 - run * 0.5 + 41.0);
    waterTilt += rough * (c1.yz * 0.20 + (c2.yz * mat2(0.8, 0.6, -0.6, 0.8)) * 0.24 + (c3.yz * mat2(0.6, -0.8, 0.8, 0.6)) * 0.2 * detail) * (0.35 + 0.65 * shown);
    // Skum: kammen brækker, falder forover og efterlader et net af skum, der driver ind og løber op ad sandet.
    float breaking = 1.0 - smoothstep(${(SURF.breaks * 0.45).toFixed(1)}, ${SURF.breaks.toFixed(1)}, vBank.w + 14.0 * (0.8 - here.z) + 5.0 * (c2.x - 0.5));
    float roller = smoothstep(0.62, 0.92, here.y) * (1.0 - smoothstep(1.02, 1.3, here.y));
    float trail = smoothstep(0.85, 1.0, here.y) * exp(-max(here.y - 1.0, 0.0) * 0.9);
    float tongue = (1.0 - smoothstep(0.02, 0.11, vFlow.z)) * smoothstep(9.0, 2.0, vBank.w);
    // Ude på dybet knækker kun de højeste toppe.
    float caps = smoothstep(0.74, 0.92, c1.x * 0.5 + c2.x * 0.5 + 0.16 * uWaterWind) * smoothstep(0.55, 0.8, c3.x) * smoothstep(20.0, 50.0, vBank.w) * (1.0 - smoothstep(300.0, 900.0, away));
    white = clamp(breaking * (1.15 * roller + 0.72 * trail) + 0.8 * tongue + 0.55 * caps + 0.16 * (1.0 - smoothstep(4.0, 22.0, vBank.w)), 0.0, 1.0);
    waterFoam += breaking * roller * smoothstep(0.3, 0.6, wNoise(q * 1.7 + run * 0.6).x * 0.6 + c3.x * 0.4);
  }
#endif
  for (int i = 0; i < 2; i++) {
    float phase = fract(uFlowTime * 0.22 + float(i) * 0.5 + wander * 1.7);
    float weight = 1.0 - abs(2.0 * phase - 1.0);
    vec2 along = lane - vec2(speed * (phase - 0.5) / 0.22, 0.0) + float(i) * 13.7;
    vec3 a = wNoise(along * vec2(0.6, 1.15));
    vec3 b = wNoise(along * vec2(1.9, 3.1) + 7.0);
    vec2 t = (a.yz * vec2(0.6, 1.15) * 0.5 + b.yz * vec2(1.9, 3.1) * 0.2 * detail) * (0.05 + 0.26 * min(speed, 2.2)) * riffle * (0.4 + 0.6 * detail);
    waterTilt += weight * (dir * t.x + vec2(-dir.y, dir.x) * t.y);
    // Skum: et fint net af striber, tæt i faldet og opløst længere nede.
    if (white > 0.02) {
      // Bøjet med de andre lag, så støjens gitter ikke kan ses.
      along += (vec2(b.x, wNoise(along * vec2(0.9, 1.7) + 50.0).x) - 0.5) * vec2(1.3, 0.55);
      float c1 = wNoise(along * vec2(0.75, 2.4) + 21.0).x, c2 = wNoise(along * vec2(2.1, 5.2) + 3.0).x, c3 = wNoise(along * vec2(5.6, 11.0) + 9.0).x;
      float lace = (1.0 - abs(2.0 * c1 - 1.0)) * 0.42 + (1.0 - abs(2.0 * c2 - 1.0)) * 0.36 + c3 * 0.22;
      float gate = mix(0.98, 0.37, white);
      waterFoam += weight * smoothstep(gate, gate + 0.3, lace) * (0.55 + 0.45 * lace);
    }
  }
  // Vindens krusninger på stille vand.
  vec3 r1 = wNoise(q * 0.9 + drift), r2 = wNoise(q * vec2(2.3, 2.9) - drift * 1.7 + 5.0), r3 = wNoise(q * 0.16 + drift * 0.2);
  waterTilt += (r1.yz * 0.05 + r2.yz * 0.075 * detail) * (0.18 + 0.9 * uWaterWind) * (0.35 + 0.65 * calm) * smoothstep(0.25, 0.7, r3.x);
  // Regn og svømmere laver ringe.
  if (uWaterRain > 0.02 && detail > 0.0)
    for (int k = 0; k < 2; k++) {
      vec2 g = q * (1.6 + 0.7 * float(k)) + float(k) * 9.1, cell = floor(g);
      float beat = uFlowTime * (0.9 + 0.5 * wHash(cell)) + wHash(cell + 3.1) * 17.0, t = fract(beat);
      vec2 n = vec2(wHash(cell + floor(beat) * 0.37), wHash(cell + floor(beat) * 0.73 + 9.1));
      if (n.x > 0.2 + uWaterRain) continue;
      vec2 d = fract(g) - 0.3 - 0.4 * n;
      float l = length(d), x = (l - t * 0.3) * 38.0;
      waterTilt += d / max(l, 1e-3) * sin(x) * exp(-x * x * 0.12) * (1.0 - t) * 0.35 * detail;
    }
  for (int i = 0; i < ${MAX_SWIMMERS}; i++) {
    vec4 s = uSwimmers[i];
    if (s.w <= 0.0) continue;
    vec2 d = q - s.xy;
    float l = length(d);
    if (l > 5.0) continue;
    float fade = (1.0 - l / 5.0) * (0.25 + 0.75 * min(1.0, s.z * 0.4));
    waterTilt += d / max(l, 0.05) * sin(l * 7.0 - uFlowTime * 6.5) * 0.16 * fade * fade;
    waterFoam += 0.5 * smoothstep(0.9, 0.35, l) * min(1.0, s.z * 0.35) * r1.x;
  }
  float bearing = 0.0;
  float mill = 1.0 - smoothstep(0.6, 4.2, distance(q, uMill.xz));
  waterFoam += mill * smoothstep(0.35, 0.75, wNoise(q * 3.0 + vec2(-uFlowTime * 2.0, uFlowTime * 1.3)).x + 0.25 * mill);
  waterFoam = clamp(waterFoam, 0.0, 1.0) * mix(0.55 + 0.45 * r2.x, 1.0, white);
  // Ved foden af et fald koger vandet: runde skyer af skum, der bryder faldets striber.
  if (vSplash > 0.01) {
    vec3 s1 = wNoise(q * 1.5 + vec2(uFlowTime * 0.8, -uFlowTime * 0.6));
    float s2 = wNoise(q * 3.7 + s1.yz * 0.3 - vec2(uFlowTime * 1.2, -uFlowTime)).x, s3 = wNoise(q * 9.5 + s1.yz * 0.5 + uFlowTime * 1.4).x;
    float boil = 0.34 * s1.x + 0.38 * (1.0 - abs(2.0 * s2 - 1.0)) + 0.28 * s3;
    waterFoam = mix(waterFoam, smoothstep(0.7 - 0.45 * vSplash, 1.05 - 0.35 * vSplash, boil), min(1.0, vSplash * 1.6));
    waterTilt += s1.yz * 0.22 * vSplash;
  }
  // Ved kanten bliver vandet tyndt og klart, så bredden ses igennem det.
  waterEdge = smoothstep(-0.02, 0.13, vFlow.z);
  // I faldene flosser vandet ud mod siderne i stedet for at ende i en lige kant.
  float fray = clamp(vFlow.w * 2.0, 0.0, 1.0);
  if (fray > 0.0) waterEdge *= mix(1.0, smoothstep(0.0, 0.75, vBank.w + 1.5 * wNoise(vBank.xy * vec2(0.8, 1.7) - vec2(uFlowTime * 0.9, 0.0)).x - 0.7), fray);
  waterDeep = 1.0 - exp(-max(vFlow.z, 0.0) * 1.15);
  // Lavt vand er klart og grønligt, dybt vand mørkt; søen mellem de tunge træer er næsten sort.
  vec3 body = mix(vec3(0.07, 0.1, 0.055), mix(vec3(0.014, 0.036, 0.034), vec3(0.006, 0.016, 0.015), vBank.z), waterDeep);
#ifdef SEA
  // Koldt, gråblåt hav; grønt, hvor sandet skinner igennem.
  body = mix(vec3(0.085, 0.12, 0.095), mix(vec3(0.03, 0.062, 0.064), vec3(0.012, 0.03, 0.038), smoothstep(2.0, 9.0, vFlow.z)), 1.0 - exp(-max(vFlow.z, 0.0) * 0.8));
  diffuseColor.rgb = mix(body, vec3(0.74, 0.77, 0.77), waterFoam);
#else
  diffuseColor.rgb = mix(body, vec3(0.56, 0.6, 0.58), waterFoam);
#endif
  diffuseColor.a = mix(mix(0.2, 0.95, waterDeep), 0.9, waterFoam) * waterEdge;
  if (uWaterIce > 0.0) {
    // Isen vokser ud fra bredden: langt på søen, kun i kanten, hvor vandet løber. Kanten er flosset, med flager udenfor.
    float still = 1.0 - smoothstep(0.02, 0.5, speed);
    float grows = uWaterIce * mix(1.1, 20.0, still);
    float rough = wNoise(q * 0.23 + 3.0).x * 0.6 + wNoise(q * 0.9 + 8.0).x * 0.28 + wNoise(q * 3.1).x * 0.12;
    float from = grows * (0.35 + 1.3 * rough) - max(vBank.w, 0.0);
    waterIce = smoothstep(0.0, 0.25, from);
    vec2 floe = q * 0.55 + (vec2(r1.x, r2.x) - 0.5) * 0.4;
    float loose = step(0.62, wHash(floor(floe))) * smoothstep(0.02, 0.1, 0.5 - max(abs(fract(floe.x) - 0.5), abs(fract(floe.y) - 0.5)) - 0.12 * r2.x);
    waterIce = max(waterIce, loose * still * smoothstep(-5.0, -0.5, from));
    // Figurer i vandet bryder isen omkring sig.
    for (int i = 0; i < ${MAX_SWIMMERS}; i++) if (uSwimmers[i].w > 0.0) waterIce *= smoothstep(1.0, 1.6 + 0.4 * r2.x, distance(q, uSwimmers[i].xy));
    waterIce *= 1.0 - mill;
    // Frossen luft og revner: hvide årer i den mørke, blågrå is.
    float vein = min(abs(wNoise(q * 0.7 + 20.0).x - 0.5), abs(wNoise(q * 0.33 + 60.0).x - 0.5));
    float crack = 1.0 - smoothstep(0.0, 0.012 + 0.0006 * away, vein);
    vec3 frozen = mix(vec3(0.16, 0.22, 0.25), vec3(0.4, 0.47, 0.52), smoothstep(0.3, 0.75, rough)) + 0.18 * crack;
    // Yderst er isen tynd og mørk.
    frozen = mix(vec3(0.09, 0.13, 0.15), frozen, smoothstep(0.0, 2.5, from));
    diffuseColor.rgb = mix(diffuseColor.rgb, frozen, waterIce);
    diffuseColor.a = mix(diffuseColor.a, 0.96 * waterEdge, waterIce);
    bearing = smoothstep(0.8, 5.0, from + 2.5 * (rough - 0.5));
    waterTilt *= 1.0 - 0.94 * waterIce;
    waterFoam *= 1.0 - waterIce;
  }
  // Der ligger kun sne, hvor isen er tyk nok til at bære den; yderst er den blank.
  snowHold = 0.72 * waterIce * bearing;
}`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(mix(roughness, 0.8, waterFoam), 0.3, waterIce);")
      .replace("#include <normal_fragment_maps>", "normal = normalize(normalize(vNormal) + mat3(viewMatrix) * vec3(-waterTilt.x, 0.0, -waterTilt.y));\n// En krusning, der vender væk fra øjet, ville blive en sort prik.\nvec3 toEye = normalize(vViewPosition);\nnormal = normalize(normal + toEye * max(0.0, 0.08 - dot(normal, toEye)));")
      .replace(
        "#include <aomap_fragment>",
        `{
  vec3 mirrored = (vec4(reflect(-geometryViewDir, normal), 0.0) * viewMatrix).xyz;
  // Skoven på den anden bred: en ujævn, mørk silhuet i genskinnet, højere jo tættere skoven står.
  float line = 0.06 + vBank.z * 0.34 + 0.16 * wNoise(normalize(mirrored.xz + 1e-4) * 7.0 + vWorld.xz * 0.02).x;
  float open = smoothstep(line, line + 0.14, mirrored.y);
  reflectedLight.indirectSpecular *= mix(vec3(0.16, 0.2, 0.12), vec3(1.0), open);
  // Fladt set spejler vandet mere, end det slipper igennem.
  float fres = pow(1.0 - clamp(dot(geometryViewDir, normal), 0.0, 1.0), 4.0);
  diffuseColor.a = mix(diffuseColor.a, 1.0, fres * 0.85 * waterEdge) * smoothstep(-0.02, 0.02, vFlow.z);
  if (diffuseColor.a < 0.01) discard;
}`,
      );
  };
  m.customProgramCacheKey = () => (sea ? "raven-sea" : "valley-water");
  return m;
}

export class ValleyWater {
  readonly object = new THREE.Group();
  private readonly mat = material();
  private readonly seaMat: THREE.Material | null = null;

  constructor(private readonly land: Land = VALLEY_LAND) {
    this.object.name = "valley-water";
    const [main, ...rest] = land.streams();
    this.stream(main!, 0);
    for (const s of rest) this.stream(s, land.joins ? -0.03 : 0, land.joins ? main : undefined);
    for (const s of land.still()) this.lake(s);
    if (land.sea) this.sea(land.sea, (this.seaMat = material(true)));
    if (land.id === "valley") {
      const hub = millWheel();
      uniforms.uMill.value.set(hub.x, hub.level, hub.z);
    } else uniforms.uMill.value.set(1e5, 0, 1e5);
  }

  /** Et vandløb som et bånd, delt i stykker, så kun det, man ser, tegnes. */
  private stream(s: Stream, lift: number, into?: Stream) {
    const flow = streamFlow(s);
    const { n } = flow;
    for (let from = 0; from < n; from += CHUNK) {
      const out = sheet();
      const gone: boolean[] = [];
      const to = Math.min(n, from + CHUNK);
      // Tættere rækker, hvor vandet falder: ellers knækker striberne i zigzag, når de krydser faldets skæve fod.
      const rows: number[] = [];
      for (let k = from; k <= to; k++) {
        rows.push(k);
        if (k < to && Math.max(s.steepAt(s.from + k * FLOW_STEP), s.steepAt(s.from + (k + 1) * FLOW_STEP)) > 0.05) rows.push(k + 0.25, k + 0.5, k + 0.75);
      }
      for (const k of rows) {
        const i = Math.floor(k);
        const read = (t: Float32Array) => t[i]! + ((t[i + 1] ?? t[i]!) - t[i]!) * (k - i);
        const u = s.from + k * FLOW_STEP;
        const c = s.point(u);
        const slope = s.slopeAt(u);
        const l = Math.hypot(1, slope);
        // Strømmens retning og tværretningen.
        const dir = s.axis === "x" ? { x: 1 / l, z: slope / l } : { x: slope / l, z: 1 / l };
        const side = { x: -dir.z, z: dir.x };
        const half = s.halfAt(u);
        const drop = read(flow.drop);
        const metres = read(flow.metres);
        const speedy = read(flow.speed) * (1 + 0.25 * Math.min(1, drop));
        const foam = read(flow.foam);
        const splash = s.steepAt(u) > 0.05 ? splashAt(s, u) : 0;
        const tip = Math.hypot(1, drop);
        const hit = s.near(c.x, c.z, 30)!;
        const woods = [-30, 30].map((d) => this.land.forest(c.x + side.x * d, c.z + side.z * d));
        // Strømmens kerne svinger fra bred til bred.
        const core = 0.42 * Math.sin(metres / 21 + 1.4 * Math.sin(metres / 47));
        for (const a of ACROSS) {
          const off = a * (half + UNDER);
          const x = c.x + side.x * off;
          const z = c.z + side.z * off;
          const e = Math.min(1, Math.abs(off) / half);
          // Bækken dykker ind under flodens flade og tyndes ud, så den ikke skjuler floden i dybden.
          const over = into?.near(x, z, 20);
          const inside = over ? over.half - over.d : -1;
          const left = 1 - THREE.MathUtils.smoothstep(inside, 1.2, MOUTH);
          gone.push(inside > MOUTH);
          let level = (s.near(x, z, 30) ?? hit).level;
          if (hit.steep > 0.05) {
            // Vandet runder foden af faldet i stedet for at knække.
            const [up, down] = [-1.3, 1.3].map((m) => (s.near(x + dir.x * m, z + dir.z * m, 30) ?? hit).level);
            level = Math.max(level - 0.12, 0.5 * level + 0.25 * (up! + down!));
          }
          // I faldene runder vandet ned mod siderne, så det ikke ender i en fri kant.
          const tuck = 0.55 * hit.steep * THREE.MathUtils.smoothstep(Math.abs(off), half * 0.8, half + UNDER);
          out.position.push(x, level + lift - 0.16 * THREE.MathUtils.smoothstep(inside, 0, 1.4) - tuck, z);
          out.normal.push((dir.x * drop) / tip, 1 / tip, (dir.z * drop) / tip);
          const pull = Math.max(0, 1 - ((a - core) / (1.25 + Math.abs(core))) ** 2);
          const speed = speedy * (0.2 + 0.8 * pull) * (0.4 + 0.6 * (1 - e ** 4));
          const depth = Math.abs(off) < half ? level - streamBed({ ...hit, level, d: Math.abs(off) }, x, z) : 0.08 * (1 - (Math.abs(off) - half) / UNDER);
          // Vandet falder ikke lige tæt over hele bredden: nogle steder i tynde slør, andre steder samlet.
          const veil = 0.55 + 0.6 * pull * (0.6 + 0.4 * Math.sin(off * 2.1 + k * 0.35));
          // I mundingen tyndes åen ud, og havet tager over.
          const salt = this.land.sea ? THREE.MathUtils.smoothstep(this.land.sea.distance(x, z), 0, 9) : 1;
          out.flow.push(dir.x * speed, dir.z * speed, depth * left * salt - 0.03 * (1 - left * salt), foam * veil * left * salt);
          out.bank.push(metres, off, woods[a < 0 ? 0 : 1]!, half - Math.abs(off));
          out.widen.push(side.x * a, side.z * a, splash * left);
        }
      }
      const row = ACROSS.length;
      for (let k = 0; k < rows.length - 1; k++)
        for (let i = 0; i < row - 1; i++) {
          const p = k * row + i;
          if (gone[p] || gone[p + 1] || gone[p + row] || gone[p + row + 1]) continue;
          out.index.push(p, p + row, p + 1, p + 1, p + row, p + row + 1);
        }
      this.object.add(toMesh(facingUp(out), this.mat));
    }
  }

  private lake(w: StillWater) {
    const out = sheet();
    const rings = [0, 0.25, 0.5, 0.7, 0.84, 0.93, 0.98, 1];
    const n = 96;
    for (const ring of rings)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const shore = w.r - w.distance(w.x + c * w.r, w.z + s * w.r) + UNDER;
        const x = w.x + c * shore * ring;
        const z = w.z + s * shore * ring;
        const inside = Math.max(0, shore * (1 - ring) - UNDER);
        out.position.push(x, w.level, z);
        out.normal.push(0, 1, 0);
        out.flow.push(0, 0, 0.1 + w.depth * THREE.MathUtils.smoothstep(inside, 0, w.shelf), 0);
        out.bank.push(0, 0, Math.max(0.55, this.land.forest(w.x + c * (shore + 25), w.z + s * (shore + 25))), inside);
        out.widen.push(c * (ring > 0.95 ? 1 : 0), s * (ring > 0.95 ? 1 : 0), 0);
      }
    for (let r = 0; r < rings.length - 1; r++)
      for (let i = 0; i < n; i++) {
        const p = r * n + i;
        const q = r * n + ((i + 1) % n);
        out.index.push(p, q, p + n, q, q + n, p + n);
      }
    this.object.add(toMesh(facingUp(out), this.mat));
  }

  /**
   * Havet vest for Ravneskoven: fra et stykke oppe på stranden, hvor bølgerne løber op, og langt ud over zonens kant.
   * Punkterne ligger tættest i brændingen, for dér løftes fladen af bølgerne. Delt i stykker, så kun det synlige tegnes.
   */
  private sea({ level, distance }: NonNullable<Land["sea"]>, mat: THREE.Material) {
    const { size, height } = this.land;
    const half = size / 2;
    // Meter fra kysten: først op ad stranden, så tæt gennem brændingen og stadig længere ud.
    const steps = [-16, -12, -9, -7, -5.5, -4, -2.5, -1];
    for (let s = 0.5; s < 42; s += 1.5) steps.push(s);
    for (let s = 44, d = 2.5; s < 6500; s += d, d *= 1.17) steps.push(s);
    const rows: number[] = [-half - 4500, -half - 1500, -half - 400];
    for (let z = -half; z <= half; z += 8) rows.push(z);
    rows.push(half + 400, half + 1500, half + 4500);
    const row = steps.length;
    let along = 0;
    let last: [number, number] | null = null;
    const all = sheet();
    for (const z of rows) {
      const at = Math.min(Math.max(z, -half), half);
      // Kysten er entydig i x: find den ved at halvere.
      let [lo, hi] = [-half, half * 1.5];
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (distance(mid, at) > 0) lo = mid;
        else hi = mid;
      }
      if (last) along += Math.hypot(lo - last[0], z - last[1]);
      last = [lo, z];
      // Retningen ud mod havet; et bredt mål, så små vige ikke får strømmen til at krydse sig selv.
      const gx = distance(lo - 1, at) - distance(lo + 1, at);
      const gz = (distance(lo, Math.max(at - 30, -half)) - distance(lo, Math.min(at + 30, half))) / 30;
      const l = Math.hypot(gx, gz);
      const scale = gx / 2;
      for (const s of steps) {
        const x = lo + s / scale;
        const near = s < 130 && Math.abs(z) <= half;
        // På den flade strand er afstanden nok; højden afgør, hvor langt bølgen når.
        const depth = near ? Math.min(13, level - height(x, z)) : 13;
        all.position.push(x, level, z);
        all.normal.push(0, 1, 0);
        all.flow.push((-0.5 * gx) / l, (-0.5 * gz) / l, depth, 0);
        all.bank.push(-s, along, 0, s);
        all.widen.push(0, 0, 0);
      }
    }
    for (let from = 0; from < rows.length - 1; from += 48) {
      const to = Math.min(rows.length - 1, from + 48);
      const cut = (list: number[], n: number) => list.slice(from * row * n, (to + 1) * row * n);
      const part: Sheet = { position: cut(all.position, 3), normal: cut(all.normal, 3), flow: cut(all.flow, 4), bank: cut(all.bank, 4), widen: cut(all.widen, 3), index: [] };
      for (let j = 0; j < to - from; j++)
        for (let i = 0; i < row - 1; i++) {
          const p = j * row + i;
          part.index.push(p, p + row, p + 1, p + 1, p + row, p + row + 1);
        }
      const mesh = toMesh(facingUp(part), mat);
      mesh.name = "sea";
      this.object.add(mesh);
    }
  }

  update(time: number, wind: number, rain: number, ice: number, day: number, swimmers: ReadonlyArray<{ x: number; z: number; speed: number }>) {
    uniforms.uFlowTime.value = time;
    setWakeTime(time);
    uniforms.uWaterWind.value = wind;
    uniforms.uWaterRain.value = rain;
    uniforms.uWaterDay.value = day;
    uniforms.uWaterIce.value = ice;
    uniforms.uSwimmers.value.forEach((v, i) => {
      const s = swimmers[i];
      if (s) v.set(s.x, s.z, s.speed, 1);
      else v.set(0, 0, 0, 0);
    });
  }

  dispose() {
    for (const o of this.object.children) (o as THREE.Mesh).geometry.dispose();
    this.mat.dispose();
    this.seaMat?.dispose();
    this.object.clear();
    this.object.removeFromParent();
  }
}

/** Vender trekanter, der peger nedad. */
function facingUp(s: Sheet): Sheet {
  const { position: p, index } = s;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
    const y = (p[b + 2]! - p[a + 2]!) * (p[c]! - p[a]!) - (p[b]! - p[a]!) * (p[c + 2]! - p[a + 2]!);
    if (y < 0) [index[i + 1], index[i + 2]] = [index[i + 2]!, index[i + 1]!];
  }
  return s;
}
