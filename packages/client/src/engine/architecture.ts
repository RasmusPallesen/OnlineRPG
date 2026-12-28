import * as THREE from "three";
import { createRng } from "@onlinerpg/shared";
import { retry } from "./retry";

/**
 * Bygningskunst i den realistiske stil: et materiale med fotoscannede mure, tage og tømmer (Poly Haven, CC0) i to
 * teksturtabeller og en "murer" ({@link Mason}), der samler vægge, bjælker og tage til få, store net. Alt på en
 * bygning deler ét materiale, så en hel by kun koster en håndfuld tegnekald.
 */
export const ARCH_LAYERS = ["plaster", "rubble", "ashlar", "timber", "boards", "tile", "slate", "thatch"] as const;
export type ArchLayer = (typeof ARCH_LAYERS)[number];

/** Lagets størrelse i m og dets middelfarve (lineær); shaderen deler farven ud, så `tint` bliver fladens farve. */
const LAYER: Record<ArchLayer, { size: number; mean: readonly [number, number, number] }> = {
  plaster: { size: 2.6, mean: [0.589, 0.444, 0.29] },
  rubble: { size: 2.1, mean: [0.371, 0.296, 0.202] },
  ashlar: { size: 2.4, mean: [0.187, 0.147, 0.099] },
  timber: { size: 0.8, mean: [0.15, 0.126, 0.099] },
  boards: { size: 1.7, mean: [0.182, 0.147, 0.115] },
  tile: { size: 3.2, mean: [0.112, 0.036, 0.013] },
  slate: { size: 2.6, mean: [0.288, 0.247, 0.187] },
  thatch: { size: 2.6, mean: [0.345, 0.252, 0.144] },
};

const TEX = `${import.meta.env?.BASE_URL ?? "/"}textures/realistic/arch_`;
interface Arrays {
  color: THREE.DataArrayTexture;
  detail: THREE.DataArrayTexture;
}
let arrays: Arrays | null = null;
const waiting: Array<{ image: ImageBitmap; layer: number; into: THREE.DataArrayTexture }> = [];

function layerArray(size: number, color: boolean): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(null, size, size, ARCH_LAYERS.length);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.source.dataReady = false;
  t.needsUpdate = true;
  return t;
}

function loadArch(): Arrays {
  if (!arrays) {
    arrays = { color: layerArray(1024, true), detail: layerArray(512, false) };
    const { color, detail } = arrays;
    const load = async (name: string, layer: number, into: THREE.DataArrayTexture) => {
      const blob = await retry(async () => {
        const answer = await fetch(`${TEX}${name}.webp`);
        if (!answer.ok) throw new Error(`${answer.status}`);
        return answer.blob();
      });
      waiting.push({ image: await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none", imageOrientation: "flipY" }), layer, into });
    };
    ARCH_LAYERS.forEach((name, i) => {
      for (const [map, into] of [["color", color], ["detail", detail]] as const) load(`${name}_${map}`, i, into).catch((e) => console.error(`Husenes ${name} (${map}) kunne ikke hentes`, e));
    });
  }
  return arrays;
}

const at = new THREE.Vector3();
/** Højst ét billede på grafikkortet pr. billede, så spillet ikke hakker. */
function upload(renderer: THREE.WebGLRenderer) {
  const next = waiting.shift();
  if (!next) return;
  renderer.copyTextureToTexture(new THREE.Texture(next.image), next.into, null, at.set(0, 0, next.layer));
  next.image.close();
}

/** `arch` = (u, v, lag); farven er den ønskede overflade ganget med skyggen i krogene. */
export function archMaterial(): THREE.MeshStandardMaterial {
  const { color, detail } = loadArch();
  const m = new THREE.MeshStandardMaterial({ name: "Architecture", vertexColors: true, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tArchColor: { value: color }, tArchDetail: { value: detail } });
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute vec3 arch;\nvarying vec3 vArch;\nvarying vec3 vArchPos;\nvarying vec3 vArchUp;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvArch = arch;\nvArchPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvArchUp = normalize(mat3(modelMatrix) * normal);");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        /* glsl */ `uniform highp sampler2DArray tArchColor;
uniform highp sampler2DArray tArchDetail;
varying vec3 vArch;
varying vec3 vArchPos;
varying vec3 vArchUp;
const vec3 ARCH_MEAN[${ARCH_LAYERS.length}] = vec3[${ARCH_LAYERS.length}](${ARCH_LAYERS.map((l) => `vec3(${LAYER[l].mean.map((c) => c.toFixed(3)).join(", ")})`).join(", ")});
float archHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1103, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float archNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(archHash(i), archHash(i + vec3(1, 0, 0)), f.x), mix(archHash(i + vec3(0, 1, 0)), archHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(archHash(i + vec3(0, 0, 1)), archHash(i + vec3(1, 0, 1)), f.x), mix(archHash(i + vec3(0, 1, 1)), archHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {`,
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
int archLayer = int(vArch.z + 0.5);
vec4 archTex = texture(tArchColor, vec3(vArch.xy, floor(vArch.z + 0.5)));
vec4 archMap = texture(tArchDetail, vec3(vArch.xy, floor(vArch.z + 0.5)));
// Stof er mærket med en kvart oven i lagets nummer.
float archSoft = step(0.1, vArch.z - float(archLayer));
diffuseColor.rgb *= mix(min(archTex.rgb / ARCH_MEAN[archLayer], vec3(3.2)), vec3(1.0), 0.88 * archSoft);
// Vejr og ælde: brede skjolder, striber ned ad væggene og mos, hvor taget er i skygge.
float worn = archNoise(vArchPos * vec3(0.55, 0.4, 0.55));
float runs = archNoise(vArchPos * vec3(2.6, 0.28, 2.6) + 9.0);
diffuseColor.rgb *= 0.8 + 0.28 * worn + 0.16 * runs;
if (archLayer >= 5) {
  float moss = smoothstep(0.52, 0.8, archNoise(vArchPos * 0.9 + 4.0) * 0.65 + archNoise(vArchPos * 3.1) * 0.35 + 0.14 * vArchUp.z) * smoothstep(0.2, 0.5, vArchUp.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.1, 0.03) * (0.6 + archTex.a), moss * 0.6);
}`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness * clamp(archMap.r * 0.9 + 0.12, 0.45, 1.0);")
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `{
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 s0 = dFdx(vArch.xy), s1 = dFdy(vArch.xy);
  vec3 a = cross(q1, normal), b = cross(normal, q0);
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
  float det = max(dot(T, T), dot(B, B));
  vec2 n = (archMap.ag * 2.0 - 1.0) * mix(1.15, 0.2, archSoft);
  if (det > 0.0) normal = normalize(normal * faceDirection + (T * n.x + B * n.y) * inversesqrt(det) / sqrt(max(1.0 - dot(n, n), 0.15)));
}`,
      )
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= mix(1.0, archMap.b, 0.8);\nreflectedLight.indirectSpecular *= archMap.b;");
  };
  m.customProgramCacheKey = () => "architecture";
  return m;
}

export type V3 = readonly [number, number, number];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => add(a, b, -1);
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const vec = { add, sub, dot, cross, unit };
export type Tint = THREE.Color;
const UP: V3 = [0, 1, 0];

/** Samler flader i verdenskoordinater. `place` flytter det lokale koordinatsystem. */
export class Mason {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly arch: number[] = [];
  private readonly color: number[] = [];
  private frame = { x: 0, y: 0, z: 0, c: 1, s: 0 };
  readonly rng: () => number;
  /** Stof: teksturens pletter og ujævnheder ses næsten ikke. */
  soft = false;

  constructor(seed: number) {
    this.rng = createRng(seed);
  }

  /** Alt det næste bygges omkring dette sted. */
  place(x: number, y: number, z: number, rotY: number) {
    this.frame = { x, y, z, c: Math.cos(rotY), s: Math.sin(rotY) };
  }
  /** Et lokalt punkt i verden. */
  world([x, y, z]: V3): V3 {
    const f = this.frame;
    return [f.x + f.c * x + f.s * z, f.y + y, f.z - f.s * x + f.c * z];
  }

  /**
   * En plan flade. `out` er ca. udad (fladen vendes, hvis den peger den anden vej), `v` er teksturens op-retning
   * (åren i træ, faldet på taget). `shade` ganger farven i hvert hjørne.
   */
  poly(points: readonly V3[], layer: ArchLayer, tint: Tint, out: V3, v: V3 = UP, shade?: readonly number[], shift: readonly [number, number] = [0, 0]) {
    let n = unit(cross(sub(points[1]!, points[0]!), sub(points[2]!, points[0]!)));
    if (n[0] === 0 && n[1] === 0 && n[2] === 0) return;
    const flip = dot(n, out) < 0;
    if (flip) n = [-n[0], -n[1], -n[2]];
    let up = add(v, n, -dot(v, n));
    if (Math.hypot(...up) < 0.05) up = add([0, 0, 1], n, -n[2]);
    up = unit(up);
    const right = cross(up, n);
    const k = 1 / LAYER[layer].size;
    const { c, s } = this.frame;
    const wn = [c * n[0] + s * n[2], n[1], -s * n[0] + c * n[2]];
    const put = (i: number) => {
      const p = points[i]!;
      const d = shade?.[i] ?? 1;
      this.position.push(...this.world(p));
      this.normal.push(...wn);
      this.arch.push(dot(p, right) * k + shift[0], dot(p, up) * k + shift[1], ARCH_LAYERS.indexOf(layer) + (this.soft ? 0.25 : 0));
      this.color.push(tint.r * d, tint.g * d, tint.b * d);
    };
    for (let i = 1; i < points.length - 1; i++) {
      put(0);
      put(flip ? i + 1 : i);
      put(flip ? i : i + 1);
    }
  }

  /** En kasse med midte `m` og halve akser; `grain` (0-2) er den akse, åren følger. */
  solid(m: V3, axes: readonly [V3, V3, V3], layer: ArchLayer, tint: Tint, grain = 1, shade = 1) {
    const shift: [number, number] = [this.rng(), this.rng()];
    const wobble = layer === "timber" || layer === "boards" ? 0.82 + this.rng() * 0.36 : 0.92 + this.rng() * 0.16;
    for (let i = 0; i < 3; i++) {
      const [j, k] = [(i + 1) % 3, (i + 2) % 3];
      const v = unit(axes[grain === i ? k : grain]!);
      for (const side of [-1, 1]) {
        const c = add(m, axes[i]!, side);
        const pts = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => add(add(c, axes[j]!, a), axes[k]!, b));
        const out: V3 = [axes[i]![0] * side, axes[i]![1] * side, axes[i]![2] * side];
        // Undersider får mindre himmellys, end materialet selv regner med.
        const under = unit(out)[1] < -0.7 ? 0.7 : 1;
        this.poly(pts, layer, tint, out, v, [shade, shade, shade, shade].map((q) => q * wobble * under), shift);
      }
    }
  }

  /** Kasse efter akserne: størrelse, midte og drejning om y. */
  box(size: V3, m: V3, layer: ArchLayer, tint: Tint, grain = 1, turn = 0, shade = 1) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    this.solid(m, [[(size[0] / 2) * c, 0, (-size[0] / 2) * s], [0, size[1] / 2, 0], [(size[2] / 2) * s, 0, (size[2] / 2) * c]], layer, tint, grain, shade);
  }

  /** En bjælke fra punkt til punkt. */
  beam(from: V3, to: V3, w: number, h: number, tint: Tint, layer: ArchLayer = "timber", side: V3 = UP) {
    const d = sub(to, from);
    const long = Math.hypot(...d);
    const u = unit(d);
    let a = cross(side, u);
    if (Math.hypot(...a) < 0.05) a = cross([1, 0, 0], u);
    a = unit(a);
    const b = cross(u, a);
    this.solid(add(from, d, 0.5), [[(a[0] * w) / 2, (a[1] * w) / 2, (a[2] * w) / 2], [(u[0] * long) / 2, (u[1] * long) / 2, (u[2] * long) / 2], [(b[0] * h) / 2, (b[1] * h) / 2, (b[2] * h) / 2]], layer, tint, 1);
  }

  /** Et rundt legeme om lodret akse ved (x, z): ringe af (radius, y). */
  lathe(x: number, z: number, rings: ReadonlyArray<readonly [r: number, y: number]>, sides: number, layer: ArchLayer, tint: Tint, turn = 0, shade: readonly number[] = []) {
    const p = (i: number, [r, y]: readonly [number, number]): V3 => [x + Math.cos((i / sides) * Math.PI * 2 + turn) * r, y, z + Math.sin((i / sides) * Math.PI * 2 + turn) * r];
    for (let k = 1; k < rings.length; k++)
      for (let i = 0; i < sides; i++) {
        const [a, b] = [rings[k - 1]!, rings[k]!];
        const mid = ((i + 0.5) / sides) * Math.PI * 2 + turn;
        const [dr, dy] = [b[0] - a[0], b[1] - a[1]];
        const l = Math.hypot(dr, dy) || 1;
        const out: V3 = [(Math.cos(mid) * dy) / l, -dr / l, (Math.sin(mid) * dy) / l];
        // Midt i en spids mødes siderne i et punkt.
        const pts = b[0] < 1e-3 ? [p(i, a), p(i + 1, a), p(i, b)] : a[0] < 1e-3 ? [p(i, a), p(i, b), p(i + 1, b)] : [p(i, a), p(i + 1, a), p(i + 1, b), p(i, b)];
        const [sa, sb] = [shade[k - 1] ?? 1, shade[k] ?? 1];
        this.poly(pts, layer, tint, out, UP, b[0] < 1e-3 ? [sa, sa, sb] : a[0] < 1e-3 ? [sa, sb, sb] : [sa, sa, sb, sb], [i * 0.37, 0]);
      }
  }

  get empty() {
    return this.position.length === 0;
  }

  build(material: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    // Tallene regnes ud fra nettets midte, så de er præcise nok 2 km ude i dalen.
    const box = new THREE.Box3().setFromArray(this.position);
    const c = box.getCenter(new THREE.Vector3());
    const p = new Float32Array(this.position.length);
    for (let i = 0; i < p.length; i += 3) p.set([this.position[i]! - c.x, this.position[i + 1]! - c.y, this.position[i + 2]! - c.z], i);
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute("arch", new THREE.Float32BufferAttribute(this.arch, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.color, 3));
    const mesh = new THREE.Mesh(g, material);
    mesh.position.copy(c);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.onBeforeRender = upload;
    return mesh;
  }
}
