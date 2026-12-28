import * as THREE from "three";
import { VALLEY_LAKE, lakeDistance, millWheel, valleyForest, valleyWaters } from "@onlinerpg/shared";

/**
 * Dalens vand: floden, bækken og skovsøen. Fladerne følger vandspejlet i shared, så man svømmer netop dér, hvor
 * vandet tegnes. Vandet er gennemsigtigt ved bredden og mørkt på dybet, bølgerne driver med strømmen, og hvor
 * løbet er stejlt eller lavt, skummer det. Himlen spejles gennem miljølyset; lavt over horisonten spejles skoven.
 */

const MAX_SWIMMERS = 6;
/** Punkter på tværs af et vandløb: afstand fra midten i forhold til den halve bredde. */
const ACROSS = [-1, -0.92, -0.7, -0.35, 0, 0.35, 0.7, 0.92, 1];
/** Fladen går så langt (m) ind under bredden, så kanten altid er jordens. */
const UNDER = 1.1;
const CHUNK = 40;

const uniforms = {
  uFlowTime: { value: 0 },
  uWaterWind: { value: 0 },
  uWaterRain: { value: 0 },
  uWaterDay: { value: 1 },
  /** Møllehjulets fod: her er der altid skum. */
  uMill: { value: new THREE.Vector3() },
  /** Figurer i vandet: sted (x, z), hvor hurtigt de bevæger sig, og om de er der. */
  uSwimmers: { value: Array.from({ length: MAX_SWIMMERS }, () => new THREE.Vector4()) },
};

interface Sheet {
  position: number[];
  /** Strøm (x, z), vanddybde og skum (stejlhed). */
  flow: number[];
  /** Langs og på tværs af strømmen (m), skov ved bredden og afstand til bredden. */
  bank: number[];
  /** Retningen ud mod bredden: fladen bliver bredere på afstand, som terrænet gør. */
  widen: number[];
  index: number[];
}
const sheet = (): Sheet => ({ position: [], flow: [], bank: [], widen: [], index: [] });

function toMesh(s: Sheet, material: THREE.Material): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(s.position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(s.position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute("flow", new THREE.Float32BufferAttribute(s.flow, 4));
  g.setAttribute("bank", new THREE.Float32BufferAttribute(s.bank, 4));
  g.setAttribute("widen", new THREE.Float32BufferAttribute(s.widen, 2));
  g.setIndex(s.index);
  g.computeBoundingSphere();
  g.boundingSphere!.radius += 20;
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  // Vandet er gennemsigtigt, men skriver dybde, så tågen og stemningen regner fra overfladen.
  mesh.renderOrder = 1;
  return mesh;
}

function material(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: "ValleyWater", color: "#ffffff", roughness: 0.07, metalness: 0, transparent: true, depthWrite: true });
  m.userData.ownWetness = true;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute vec4 flow;\nattribute vec4 bank;\nattribute vec2 widen;\nvarying vec4 vFlow;\nvarying vec4 vBank;\nvarying vec3 vWorld;\nvoid main() {")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vFlow = flow;
vBank = bank;
transformed.xz += widen * clamp((distance(cameraPosition, position) - 160.0) * 0.03, 0.0, 17.0);
vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `varying vec4 vFlow;
varying vec4 vBank;
varying vec3 vWorld;
uniform float uFlowTime;
uniform float uWaterWind;
uniform float uWaterRain;
uniform float uWaterDay;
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
float waterFoam = 0.0;
vec2 waterTilt = vec2(0.0);
float waterDeep = 0.0;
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
  for (int i = 0; i < 2; i++) {
    float phase = fract(uFlowTime * 0.22 + float(i) * 0.5);
    float weight = 1.0 - abs(2.0 * phase - 1.0);
    vec2 along = lane - vec2(speed * (phase - 0.5) / 0.22, 0.0) + float(i) * 13.7;
    vec3 a = wNoise(along * vec2(0.6, 1.15));
    vec3 b = wNoise(along * vec2(1.9, 3.1) + 7.0);
    vec2 t = (a.yz * vec2(0.6, 1.15) * 0.5 + b.yz * vec2(1.9, 3.1) * 0.2 * detail) * (0.05 + 0.24 * min(speed, 1.6)) * (0.4 + 0.6 * detail);
    waterTilt += weight * (dir * t.x + vec2(-dir.y, dir.x) * t.y);
    // Skum: striber, hvor løbet er stejlt, og en smal kant langs bredden.
    vec3 c = wNoise(along * vec2(1.1, 3.4) + 21.0);
    float lace = 1.0 - abs(2.0 * (c.x * 0.6 + b.x * 0.4) - 1.0);
    float rough = vFlow.w + 0.3 * (1.0 - smoothstep(0.0, 0.7, vFlow.z)) * min(speed, 1.0);
    waterFoam += weight * smoothstep(1.02 - 0.75 * clamp(rough, 0.0, 1.0), 1.12 - 0.45 * clamp(rough, 0.0, 1.0), lace);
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
  float mill = 1.0 - smoothstep(0.6, 4.2, distance(q, uMill.xz));
  waterFoam += mill * smoothstep(0.35, 0.75, wNoise(q * 3.0 + vec2(-uFlowTime * 2.0, uFlowTime * 1.3)).x + 0.25 * mill);
  waterFoam = clamp(waterFoam, 0.0, 1.0) * (0.55 + 0.45 * r2.x);
  waterDeep = 1.0 - exp(-max(vFlow.z, 0.0) * 1.15);
  // Lavt vand er klart og grønligt, dybt vand mørkt; søen mellem de tunge træer er næsten sort.
  vec3 body = mix(vec3(0.07, 0.1, 0.055), mix(vec3(0.014, 0.036, 0.034), vec3(0.006, 0.016, 0.015), vBank.z), waterDeep);
  diffuseColor.rgb = mix(body, vec3(0.62, 0.66, 0.64), waterFoam);
  diffuseColor.a = mix(mix(0.28, 0.95, waterDeep), 0.93, waterFoam);
}`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(roughness, 0.8, waterFoam);")
      .replace("#include <normal_fragment_maps>", "normal = normalize(mat3(viewMatrix) * vec3(-waterTilt.x, 1.0, -waterTilt.y));")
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
  diffuseColor.a = mix(diffuseColor.a, 1.0, fres * 0.85);
}`,
      );
  };
  m.customProgramCacheKey = () => "valley-water";
  return m;
}

export class ValleyWater {
  readonly object = new THREE.Group();
  private readonly mat = material();

  constructor() {
    this.object.name = "valley-water";
    const w = valleyWaters();
    this.stream(w.river, 0);
    this.stream(w.brook, -0.03, w.river);
    this.lake(w.lake);
    const hub = millWheel();
    uniforms.uMill.value.set(hub.x, hub.level, hub.z);
  }

  /** Et vandløb som et bånd, delt i stykker, så kun det, man ser, tegnes. */
  private stream(s: ReturnType<typeof valleyWaters>["river"], lift: number, into?: ReturnType<typeof valleyWaters>["river"]) {
    const step = 4;
    const n = Math.floor((s.to - s.from) / step);
    // Meter langs løbet, også hvor det snor sig.
    const metres = [0];
    for (let k = 1; k <= n; k++) {
      const [a, b] = [s.point(s.from + (k - 1) * step), s.point(s.from + k * step)];
      metres.push(metres[k - 1]! + Math.hypot(b.x - a.x, b.z - a.z));
    }
    for (let from = 0; from < n; from += CHUNK) {
      const out = sheet();
      const to = Math.min(n, from + CHUNK);
      for (let k = from; k <= to; k++) {
        const u = s.from + k * step;
        const c = s.point(u);
        const slope = s.slopeAt(u);
        const l = Math.hypot(1, slope);
        // Strømmens retning og tværretningen.
        const dir = s.axis === "x" ? { x: 1 / l, z: slope / l } : { x: slope / l, z: 1 / l };
        const side = { x: -dir.z, z: dir.x };
        const half = s.halfAt(u);
        const level = s.levelAt(u);
        const drop = Math.max(0, s.levelAt(u - 8) - s.levelAt(u + 8)) / 16;
        const speed = Math.min(2.6, 0.32 + drop * 22 + 1.1 / half);
        const steep = THREE.MathUtils.smoothstep(drop, 0.02, 0.085);
        const hit = s.near(c.x, c.z, 30)!;
        for (const a of ACROSS) {
          const off = a * (half + UNDER);
          const x = c.x + side.x * off;
          const z = c.z + side.z * off;
          const e = Math.min(1, Math.abs(off) / half);
          // Bækken standser ved flodens kant; dér tager flodens flade over.
          const over = into?.near(x, z, 20);
          const sink = over && over.d < over.half ? -0.25 : 0;
          out.position.push(x, level + lift + sink, z);
          const still = 0.35 + 0.65 * (1 - e * e);
          out.flow.push(dir.x * speed * still, dir.z * speed * still, 0.08 + hit.depth * (1 - e * e), steep);
          out.bank.push(metres[k]!, off, valleyForest(c.x + side.x * 30 * Math.sign(a || 1), c.z + side.z * 30 * Math.sign(a || 1)), half - Math.abs(off));
          out.widen.push(side.x * a, side.z * a);
        }
      }
      const row = ACROSS.length;
      for (let k = 0; k < to - from; k++)
        for (let i = 0; i < row - 1; i++) {
          const p = k * row + i;
          out.index.push(p, p + row, p + 1, p + 1, p + row, p + row + 1);
        }
      this.object.add(toMesh(facingUp(out), this.mat));
    }
  }

  private lake(level: number) {
    const out = sheet();
    const rings = [0, 0.25, 0.5, 0.7, 0.84, 0.93, 0.98, 1];
    const n = 96;
    for (const ring of rings)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const shore = VALLEY_LAKE.r - lakeDistance(VALLEY_LAKE.x + c * VALLEY_LAKE.r, VALLEY_LAKE.z + s * VALLEY_LAKE.r) + UNDER;
        const x = VALLEY_LAKE.x + c * shore * ring;
        const z = VALLEY_LAKE.z + s * shore * ring;
        const inside = Math.max(0, shore * (1 - ring) - UNDER);
        out.position.push(x, level, z);
        out.flow.push(0, 0, 0.1 + VALLEY_LAKE.depth * THREE.MathUtils.smoothstep(inside, 0, 60), 0);
        out.bank.push(0, 0, Math.max(0.55, valleyForest(VALLEY_LAKE.x + c * (shore + 25), VALLEY_LAKE.z + s * (shore + 25))), inside);
        out.widen.push(c * (ring > 0.95 ? 1 : 0), s * (ring > 0.95 ? 1 : 0));
      }
    for (let r = 0; r < rings.length - 1; r++)
      for (let i = 0; i < n; i++) {
        const p = r * n + i;
        const q = r * n + ((i + 1) % n);
        out.index.push(p, q, p + n, q, q + n, p + n);
      }
    this.object.add(toMesh(facingUp(out), this.mat));
  }

  update(time: number, wind: number, rain: number, day: number, swimmers: ReadonlyArray<{ x: number; z: number; speed: number }>) {
    uniforms.uFlowTime.value = time;
    uniforms.uWaterWind.value = wind;
    uniforms.uWaterRain.value = rain;
    uniforms.uWaterDay.value = day;
    uniforms.uSwimmers.value.forEach((v, i) => {
      const s = swimmers[i];
      if (s) v.set(s.x, s.z, s.speed, 1);
      else v.set(0, 0, 0, 0);
    });
  }

  dispose() {
    for (const o of this.object.children) (o as THREE.Mesh).geometry.dispose();
    this.mat.dispose();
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
