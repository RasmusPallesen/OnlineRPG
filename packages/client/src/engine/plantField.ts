import * as THREE from "three";
import { createRng } from "@onlinerpg/shared";
import { SKIP_AO_GLSL } from "./skipAo";
import { GRASS_SEASON_GLSL, groundUniforms, plantSeason } from "./season";
import { CHUNK_SIZE, PLANT_KINDS, scatterSteps, type PlantKind, type PlantLand, type PlantSpot } from "./landCover";
import { runUntil } from "./slices";
import { wetUniforms } from "./wetness";

/** Så langt (m) fra kameraet gror der planter; de svinder ind hver for sig før grænsen. */
export const PLANT_REACH = 60;
/** Felter tættere på end dette (m) tegnes med alle strå; de skifter først tilbage lidt længere ude. */
const NEAR = { enter: 14, leave: 17 } as const;
/**
 * På dette stykke (m) svinder de strå ind, som det enkle felt ikke har, og resten bliver bredere.
 * Det slutter før {@link NEAR}, så de to former er ens, når feltet skifter, og man ikke ser skiftet.
 */
const THIN = { from: 8, to: 13.5 } as const;
/** Felter længere væk end dette (m) fra kameraet smides ud igen, så store zoner ikke fylder hukommelsen. */
const FORGET = PLANT_REACH + 2 * CHUNK_SIZE;
/** Så mange planter sættes mellem to pauser, når et felt sås. */
const BATCH = 150;
/** Så mange figurer kan trykke græsset ned ad gangen. */
const MAX_FEET = 8;

const uniforms = {
  uPlantTime: { value: 0 },
  uPlantWind: { value: 0 },
  /** Dagslys (0-1): himlens lys gennem stråene forsvinder om natten. */
  uPlantDay: { value: 1 },
  uPlantEye: { value: new THREE.Vector3() },
  /** Figurernes fødder: sted og radius (0 = ingen). */
  uPlantFeet: { value: Array.from({ length: MAX_FEET }, () => new THREE.Vector4()) },
};

// ---------------------------------------------------------------- former

/** Det, der kun gælder strå: normal, vektor fra midten ud til kanten og stråets nummer i totten (0-1). */
interface Blade {
  normal: readonly [number, number, number];
  across: readonly [number, number];
  rank: number;
}
/** x, y, z og højden i planten (0 ved roden, 1 i spidsen), som giver farve og svaj. */
type Vertex = readonly [x: number, y: number, z: number, tip: number, blade?: Blade];
type Triangle = (a: Vertex, b: Vertex, c: Vertex, petal?: boolean) => void;
type Shape = (tri: Triangle, rng: () => number) => void;

const UPRIGHT: Blade = { normal: [0, 1, 0], across: [0, 0], rank: 0 };

function build(shape: Shape): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const across: number[] = [];
  const rank: number[] = [];
  const tip: number[] = [];
  const petal: number[] = [];
  shape((a, b, c, isPetal = false) => {
    for (const v of [a, b, c]) {
      // Uden egen normal peger den op, så planten får samme lys som jorden og ikke en sort bagside.
      const blade = v[4] ?? UPRIGHT;
      position.push(v[0], v[1], v[2]);
      normal.push(...blade.normal);
      across.push(...blade.across);
      rank.push(blade.rank);
      tip.push(v[3]);
      petal.push(isPetal ? 1 : 0);
    }
  }, createRng(5));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("across", new THREE.Float32BufferAttribute(across, 2));
  g.setAttribute("rank", new THREE.Float32BufferAttribute(rank, 1));
  g.setAttribute("tip", new THREE.Float32BufferAttribute(tip, 1));
  g.setAttribute("petal", new THREE.Float32BufferAttribute(petal, 1));
  return g;
}

interface Tuft {
  blades: number;
  height: number;
  width: number;
  spread: number;
}
const SHORT: Tuft = { blades: 15, height: 0.3, width: 0.0088, spread: 0.25 };
const TALL: Tuft = { blades: 18, height: 0.88, width: 0.0095, spread: 0.32 };
/** Så stor en del af en tots strå er med på afstand. */
const FAR_BLADES = 0.44;

/**
 * En tot af buede strå; `bends` er antallet af knæk pr. strå. Med `share` under 1 tegnes kun de første
 * strå, præcis som i den fulde tot. Normalerne runder på tværs af strået, så det ikke ligner papir.
 */
const tuft =
  ({ blades, height, width, spread }: Tuft, bends: number, share = 1): Shape =>
  (tri, rng) => {
    for (let i = 0; i < blades; i++) {
      // Gyldent snit: også de første strå alene fordeler sig hele vejen rundt.
      const a = i * 2.39996 + rng() * 0.8;
      const r = spread * Math.sqrt(rng());
      const around = a * 2.3 + rng();
      const x = Math.cos(around) * r;
      const z = Math.sin(around) * r;
      const h = height * (0.5 + rng() * 0.6);
      const lean = h * (0.2 + rng() * 0.55);
      const w = width * (0.7 + rng() * 0.6);
      const rank = i / blades;
      if (rank >= share) continue;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const at = (t: number, side: number): Vertex => {
        const k = side * w * (1 - t * t * 0.7);
        // Fladen vender op og væk fra den side, strået læner sig til; kanterne vender udad.
        const n = new THREE.Vector3(-dx * 0.35 - dz * side * 0.6, 0.8, -dz * 0.35 + dx * side * 0.6).normalize();
        return [x + dx * lean * t * t - dz * k, h * t * (1 - 0.2 * t), z + dz * lean * t * t + dx * k, t, { normal: [n.x, n.y, n.z], across: [-dz * k, dx * k], rank }];
      };
      for (let b = 0; b < bends; b++) {
        const t0 = b / (bends + 0.8);
        const t1 = (b + 1) / (bends + 0.8);
        tri(at(t0, -1), at(t0, 1), at(t1, 1));
        tri(at(t0, -1), at(t1, 1), at(t1, -1));
      }
      const top = bends / (bends + 0.8);
      tri(at(top, -1), at(top, 1), at(1, 0));
    }
  };

const flowers =
  (count: number, petals: number, low = 0.26): Shape =>
  (tri, rng) => {
    for (let i = 0; i < count; i++) {
      const x = (rng() - 0.5) * 0.5;
      const z = (rng() - 0.5) * 0.5;
      const h = low * (1 + rng() * 0.85);
      const cx = x + (rng() - 0.5) * 0.12;
      const cz = z + (rng() - 0.5) * 0.12;
      const r = 0.038 + rng() * 0.018;
      tri([x - 0.006, 0, z, 0], [x + 0.006, 0, z, 0], [cx, h, cz, 1]);
      for (let p = 0; p < petals; p++) {
        const a = (p * Math.PI * 2) / petals;
        const e = 3 / petals;
        const edge = (b: number): Vertex => [cx + Math.cos(b) * r, h + 0.014, cz + Math.sin(b) * r, 1];
        tri([cx, h, cz, 0.2], edge(a - e), edge(a + e), true);
      }
    }
  };

const fern =
  (fronds: number, pairs: number): Shape =>
  (tri, rng) => {
    for (let i = 0; i < fronds; i++) {
      const a = ((i + rng() * 0.6) * Math.PI * 2) / fronds;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const len = 0.5 + rng() * 0.25;
      const at = (t: number, side: number): Vertex => [dx * len * t - dz * side, 0.05 + len * (1.25 * t - 0.95 * t * t), dz * len * t + dx * side, 0.25 + t * 0.6];
      for (let p = 0; p < pairs; p++) {
        const t = 0.12 + (0.86 * p) / pairs;
        const w = 0.17 * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.18));
        const dt = 0.72 / pairs;
        for (const s of [-1, 1]) tri(at(t, 0), at(t + dt, 0), at(t + dt * 0.9, s * w));
      }
    }
  };

function pebble(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.13, 0);
  g.scale(1, 0.55, 0.8);
  g.deleteAttribute("uv");
  const n = g.getAttribute("position").count;
  g.setAttribute("tip", new THREE.Float32BufferAttribute(new Float32Array(n).fill(0.8), 1));
  for (const [name, size] of [["petal", 1], ["rank", 1], ["across", 2]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(n * size), size));
  return g;
}

// ---------------------------------------------------------------- materialer

/** `farShare` er den del af planterne, der også tegnes på afstand; de andre svinder ind før det. */
function plantMaterial(kind: "blade" | "leaf" | "flower" | "anemone" | "stone", sway: number, farShare: number): THREE.MeshStandardMaterial {
  const stone = kind === "stone";
  const petals = kind === "flower" || kind === "anemone";
  const material = new THREE.MeshStandardMaterial({ name: `Plants_${kind}`, side: stone ? THREE.FrontSide : THREE.DoubleSide, roughness: stone ? 1 : kind === "blade" ? 0.62 : 0.85, flatShading: stone });
  material.userData.ownWetness = !stone;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, wetUniforms, uniforms, groundUniforms, plantSeason);
    shader.vertexShader = shader.vertexShader
      .replace(
        "void main() {",
        `attribute float tip;
attribute float petal;
attribute float rank;
attribute vec2 across;
varying float vTip;
varying float vPetal;
varying float vRank;
varying float vGust;
uniform vec4 uPlantFeet[${MAX_FEET}];
uniform float uPlantTime;
uniform float uPlantWind;
uniform vec3 uPlantEye;
uniform float uSeasonHeight;
uniform float uSeasonBuried;
uniform float uSeasonWilt;
uniform float uSeasonBloom;
uniform float uSeasonAnemone;
varying float vLot;
void main() {`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vTip = tip;
vPetal = petal;
vRank = rank;
{
  vec3 root = instanceMatrix[3].xyz;
  // Hver plante har sin egen grænse, så feltet ikke ender i en kant.
  float lot = fract(sin(dot(root.xz, vec2(12.99, 78.23))) * 43758.5);
  vLot = lot;
  float away = distance(root, uPlantEye);
  // Årstiden: græsset er lavt om vinteren, bregnerne visner ned, og blomsterne kommer én for én.
  ${kind === "blade" ? "transformed.y *= uSeasonHeight * (1.0 - 0.8 * uSeasonBuried);\n  transformed *= 1.0 - smoothstep(0.75, 0.95, uSeasonBuried);" : kind === "leaf" ? "transformed.y *= 1.0 - 0.6 * uSeasonWilt;\n  transformed *= 1.0 - smoothstep(0.5, 0.9, uSeasonBuried);\n  // De fleste bregner falder helt sammen, så de faldne blade kan ses.\n  transformed *= 1.0 - smoothstep(0.0, 0.2, 0.9 * uSeasonWilt - fract(lot * 5.1));" : petals ? `transformed *= smoothstep(0.0, 0.2, ${kind === "flower" ? "uSeasonBloom" : "uSeasonAnemone"} * 1.2 - fract(lot * 7.3));` : ""}
  transformed *= 1.0 - smoothstep(0.0, 1.0, (away - ${PLANT_REACH.toFixed(1)} * (0.45 + 0.42 * lot)) / ${(PLANT_REACH * 0.13).toFixed(1)});
  // Overgangen til det enkle felt. Plantens nummer i feltet ligger i matricen (se sow).
  float thin = smoothstep(${THIN.from.toFixed(1)}, ${THIN.to.toFixed(1)}, away);
  if (instanceMatrix[1].x * 1000.0 > ${farShare.toFixed(3)}) transformed *= 1.0 - thin;
  transformed.xz += across * (rank < ${FAR_BLADES.toFixed(3)} ? 1.5 * thin + 0.03 * max(away - ${THIN.to.toFixed(1)}, 0.0) : -thin);
  // Vindstød løber hen over engen som bølger; mellem dem står græsset næsten stille.
  float front = dot(root.xz, vec2(0.17, 0.07)) - uPlantTime * 1.5 + 1.6 * sin(root.z * 0.06 + root.x * 0.021);
  float gust = 0.5 + 0.5 * sin(front);
  gust *= gust * (0.6 + 0.4 * sin(root.x * 0.05 - root.z * 0.08 + uPlantTime * 0.3));
  float flutter = sin(uPlantTime * 3.1 + lot * 40.0 + rank * 11.0);
  vGust = gust * uPlantWind;
  vec2 bend = ${sway.toFixed(3)} * (0.35 + 1.3 * uPlantWind) * (vec2(0.92, 0.38) * (0.3 + 1.7 * gust) + 0.22 * flutter * vec2(-0.38, 0.92));
  float press = 0.0;
  if (away < 40.0)
    for (int i = 0; i < ${MAX_FEET}; i++) {
      vec4 foot = uPlantFeet[i];
      vec2 d = root.xz - foot.xz;
      float reach = foot.w + 0.25;
      if (foot.w <= 0.0 || abs(root.y - foot.y) > 1.0 || dot(d, d) > reach * reach) continue;
      float near = 1.0 - length(d) / reach;
      press = max(press, near);
      bend += d / max(length(d), 0.05) * near * ${kind === "blade" ? "0.42" : "0.2"};
    }
  transformed.y *= 1.0 - 0.65 * smoothstep(0.0, 0.7, press);
  // Vinden og fødderne har verdens retninger; planten er drejet.
  vec3 local = vec3(bend.x, 0.0, bend.y) * mat3(instanceMatrix) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
  transformed.xz += local.xz * tip * tip;
  transformed.y -= dot(bend, bend) * tip * tip * 0.5;
}`,
      );
    if (stone) return;
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `varying float vTip;\nvarying float vPetal;\nvarying float vRank;\nvarying float vGust;\nvarying float vLot;\nuniform float uPlantDay;\nuniform float uSeasonWilt;\nuniform float uWet;\n${GRASS_SEASON_GLSL}\nvoid main() {`)
      // Mørk ved roden, lys i spidsen. Blomsternes stilk er grøn og midten gul.
      .replace(
        "#include <color_fragment>",
        `diffuseColor.rgb = ${petals ? "mix(vec3(0.10, 0.16, 0.035), vColor.rgb, vPetal)" : kind === "blade" ? "grassSeason(vColor.rgb, vLot)" : "mix(vColor.rgb, vec3(0.2, 0.105, 0.035), uSeasonWilt)"} * diffuse * mix(0.3, 1.12, vTip);
${kind === "blade" ? `// Hvert strå sin egen tone, enkelte visne; vindstødet vender de lyse sider op.
float lotTone = fract(vRank * 7.31 + 0.17);
diffuseColor.rgb *= mix(vec3(0.8, 0.88, 0.8), vec3(1.2, 1.1, 1.0), lotTone) * (1.0 + 0.35 * vGust * vTip);
if (lotTone > 0.86) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.27, 0.11) * (0.4 + 0.7 * vTip), 0.55);` : ""}
if (vPetal > 0.5 && vTip < 0.45) diffuseColor.rgb = vec3(0.75, 0.45, 0.05);
// Vådt blad: mørkere og mere mættet, mest nede i tuen.
diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.4, 0.46, 0.42), vec3(0.62, 0.7, 0.58), vTip), uWet);`,
      )
      // Vandhinden spejler himlen langs stråets øverste del; nogle strå er blankere end andre. Brede blade ville blive hvide.
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(roughness, 0.2 + 0.3 * fract(vRank * 5.7 + vLot * 3.1), uWet);")
      .replace("#include <aomap_fragment>", `reflectedLight.indirectSpecular *= mix(1.0, ${kind === "blade" ? "8.0 * vTip * vTip" : "1.4 * vTip"}, uWet);`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>${SKIP_AO_GLSL}`)
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(0.06, 0.065, 0.025) * vTip * uPlantDay;")
      // Solen gennem bladet: stærkest, når man ser mod den. directLight er solen (det sidste lys i løkken) med dens skygge.
      .replace(
        "#include <lights_fragment_begin>",
        `#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS > 0
{
  float toward = max(dot(-geometryViewDir, directLight.direction), 0.0);
  reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1.15, 1.2, 0.45) * RECIPROCAL_PI * vTip * (0.3 + 2.7 * toward * toward * toward);
}
#endif`,
      );
  };
  material.customProgramCacheKey = () => `plants-${kind}-${sway}-${farShare}`;
  return material;
}

interface PlantLook {
  near: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  /** Hvor stor en del af planterne der tegnes på afstand. */
  farShare: number;
  material: THREE.Material;
}

let looks: Record<PlantKind, PlantLook> | null = null;
/** Formerne og materialerne laves én gang og genbruges, når man kommer tilbage til zonen. */
function plantLooks(): Record<PlantKind, PlantLook> {
  if (looks) return looks;
  const stone = pebble();
  return (looks = {
    short: { near: build(tuft(SHORT, 1)), far: build(tuft(SHORT, 0, FAR_BLADES)), farShare: 0.46, material: plantMaterial("blade", 0.035, 0.46) },
    tall: { near: build(tuft(TALL, 2)), far: build(tuft(TALL, 1, FAR_BLADES)), farShare: 0.7, material: plantMaterial("blade", 0.13, 0.7) },
    flower: { near: build(flowers(6, 6)), far: build(flowers(4, 3)), farShare: 0.8, material: plantMaterial("flower", 0.05, 0.8) },
    fern: { near: build(fern(8, 7)), far: build(fern(6, 3)), farShare: 0.9, material: plantMaterial("leaf", 0.03, 0.9) },
    anemone: { near: build(flowers(7, 6, 0.12)), far: build(flowers(5, 3, 0.12)), farShare: 0.8, material: plantMaterial("anemone", 0.02, 0.8) },
    stone: { near: stone, far: stone, farShare: 0.4, material: plantMaterial("stone", 0, 0.4) },
  });
}

const PETALS = ["#f3efe2", "#e8c53a", "#8d7bd8", "#d9607e"].map((c) => new THREE.Color(c));
const FRESH = new THREE.Color().setRGB(0.1, 0.225, 0.045);
const OLIVE = new THREE.Color().setRGB(0.19, 0.27, 0.06);
const GOLD = new THREE.Color().setRGB(0.36, 0.3, 0.1);
function paint(kind: PlantKind, p: PlantSpot, out: THREE.Color): THREE.Color {
  const dry = 1 - p.damp;
  if (kind === "short" || kind === "tall") {
    // Tre toner i pletter: mættet grøn i det fugtige, oliven i midten og gyldent, hvor der er tørt.
    const warm = Math.min(1, Math.max(0, 0.15 + 0.75 * (p.tone - 0.5) * 2 + 0.45 * dry * p.hue + 0.3 * (p.clump - 0.5)));
    out.copy(FRESH).lerp(OLIVE, Math.min(1, warm * 2)).lerp(GOLD, Math.max(0, warm * 2 - 1) * (kind === "tall" ? 0.8 : 0.5));
    return out.multiplyScalar(0.82 + 0.36 * p.clump);
  }
  if (kind === "fern") return out.setRGB(0.06 + p.tone * 0.05, 0.135 + p.tone * 0.04, 0.03);
  if (kind === "anemone") return out.setRGB(0.86, 0.86, 0.84);
  if (kind === "stone") return out.setRGB(0.15 + p.tone * 0.13, 0.142 + p.tone * 0.122, 0.125 + p.tone * 0.105);
  return out.copy(PETALS[Math.min(PETALS.length - 1, Math.max(0, Math.floor(p.hue * 4.4 + (p.order - 0.5) * 0.5)))]!);
}

// ---------------------------------------------------------------- feltet

interface ChunkMesh {
  kind: PlantKind;
  mesh: THREE.InstancedMesh;
  look: PlantLook;
  count: number;
}

/** Afstand (m) fra et punkt til feltet (cx, cz), 0 inde i det. */
export function chunkDistance(x: number, z: number, cx: number, cz: number): number {
  const half = CHUNK_SIZE / 2;
  const d = (v: number, c: number) => Math.max(Math.abs(v - (c * CHUNK_SIZE + half)) - half, 0);
  return Math.hypot(d(x, cx), d(z, cz));
}

/**
 * Lindevangs græs, blomster, bregner og småsten i den realistiske stil. Landet
 * er delt i felter på 20 m, som sås, første gang kameraet kommer i nærheden;
 * felter uden for billedet tegnes ikke, og fjerne felter får færre og enklere strå.
 */
export class PlantField {
  readonly object = new THREE.Group();
  private readonly chunks = new Map<string, { cx: number; cz: number; meshes: ChunkMesh[] }>();
  private readonly range: number;
  /** Feltet, der er ved at blive sået. */
  private sowing: { key: string; cx: number; cz: number; work: Generator<void, void> } | null = null;

  constructor(private readonly land: PlantLand) {
    this.object.name = "plants";
    this.range = Math.ceil(land.size / 2 / CHUNK_SIZE);
  }

  /** Jorden i et punkt: højden, dækket og afstanden til brostenene (til fodtrinenes lyd). */
  ground(x: number, z: number) {
    return { height: this.land.height(x, z), cover: this.land.cover(x, z), paving: this.land.paving(x, z) };
  }

  /** En prøve af hver slags plante til warmup.ts. */
  samples(): THREE.Object3D[] {
    return PLANT_KINDS.map((kind) => {
      const { near, material } = plantLooks()[kind];
      const mesh = new THREE.InstancedMesh(near, material, 1);
      mesh.setColorAt(0, new THREE.Color());
      mesh.receiveShadow = true;
      return mesh;
    });
  }

  /** Kaldes hver frame. Der sås i højst `budget` millisekunder, de nærmeste felter først; et felt kan tage flere billeder. */
  update(time: number, camera: THREE.Vector3, wind: number, day: number, budget = Infinity) {
    uniforms.uPlantTime.value = time;
    uniforms.uPlantWind.value = wind;
    uniforms.uPlantDay.value = day;
    uniforms.uPlantEye.value.copy(camera);
    const missing: Array<{ d: number; cx: number; cz: number }> = [];
    // Kun felterne omkring kameraet ses igennem, så prisen er den samme i en stor zone.
    const near = (v: number) => [Math.max(Math.floor((v - PLANT_REACH) / CHUNK_SIZE), -this.range), Math.min(Math.floor((v + PLANT_REACH) / CHUNK_SIZE), this.range - 1)] as const;
    const [x0, x1] = near(camera.x);
    const [z0, z1] = near(camera.z);
    for (let cz = z0; cz <= z1; cz++)
      for (let cx = x0; cx <= x1; cx++) {
        const d = chunkDistance(camera.x, camera.z, cx, cz);
        if (d < PLANT_REACH && !this.chunks.has(`${cx},${cz}`)) missing.push({ d, cx, cz });
      }
    for (const [key, { cx, cz, meshes }] of this.chunks) {
      const d = chunkDistance(camera.x, camera.z, cx, cz);
      if (d > FORGET) {
        for (const { mesh } of meshes) mesh.removeFromParent().dispose();
        this.chunks.delete(key);
        continue;
      }
      for (const { kind, mesh, look, count } of meshes) {
        mesh.visible = d < PLANT_REACH && !(kind === "flower" && plantSeason.uSeasonBloom.value <= 0) && !(kind === "anemone" && plantSeason.uSeasonAnemone.value <= 0);
        const close = d < (mesh.geometry === look.near ? NEAR.leave : NEAR.enter);
        mesh.geometry = close ? look.near : look.far;
        mesh.count = close ? count : Math.ceil(count * look.farShare);
      }
    }
    missing.sort((a, b) => a.d - b.d);
    const until = performance.now() + budget;
    // Er kameraet flyttet langt væk, opgives det felt, der var i gang.
    if (this.sowing && chunkDistance(camera.x, camera.z, this.sowing.cx, this.sowing.cz) > FORGET) this.sowing = null;
    do {
      if (!this.sowing) {
        const next = missing.shift();
        if (!next) return;
        const key = `${next.cx},${next.cz}`;
        if (this.chunks.has(key)) continue;
        this.sowing = { key, cx: next.cx, cz: next.cz, work: this.sow(key, next.cx, next.cz) };
      }
      if (runUntil(this.sowing.work, until)) this.sowing = null;
    } while (performance.now() < until);
  }

  /** Figurerne, der står i græsset (de nærmeste først); stråene bøjer sig væk fra dem. */
  setFeet(feet: ReadonlyArray<{ x: number; y: number; z: number; radius: number }>) {
    uniforms.uPlantFeet.value.forEach((v, i) => {
      const f = feet[i];
      if (f) v.set(f.x, f.y, f.z, f.radius);
      else v.set(0, 0, 0, 0);
    });
  }

  private *sow(key: string, cx: number, cz: number): Generator<void, void> {
    const out: ChunkMesh[] = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const color = new THREE.Color();
    for (const kind of PLANT_KINDS) {
      const spots = yield* scatterSteps(kind, cx, cz, this.land);
      if (spots.length === 0) continue;
      const look = plantLooks()[kind];
      const mesh = new THREE.InstancedMesh(look.far, look.material, spots.length);
      for (const [i, p] of spots.entries()) {
        if (i % BATCH === BATCH - 1) yield;
        m.compose(pos.set(p.x, p.y - 0.02, p.z), q.setFromAxisAngle(up, p.rotY), scale.setScalar(p.size));
        // Plantens nummer (0-1) gemmes i et led, der ellers er 0; det skubber toppen højst 1 mm.
        m.elements[4] = (i / spots.length) * 0.001;
        mesh.setMatrixAt(i, m);
        paint(kind, p, color);
        const tint = kind === "stone" ? undefined : this.land.tint?.(p.x, p.z);
        if (tint) color.setRGB(color.r * tint[0], color.g * tint[1], color.b * tint[2]);
        mesh.setColorAt(i, color);
      }
      mesh.receiveShadow = true;
      // Afgrænsningen regnes med alle planter, før antallet skæres ned på afstand; luft til svaj.
      mesh.computeBoundingSphere();
      mesh.boundingSphere!.radius += 0.6;
      out.push({ kind, mesh, look, count: spots.length });
    }
    for (const { mesh } of out) this.object.add(mesh);
    this.chunks.set(key, { cx, cz, meshes: out });
  }

  dispose() {
    this.sowing = null;
    for (const { meshes } of this.chunks.values()) for (const { mesh } of meshes) mesh.dispose();
    this.chunks.clear();
    // Former og materialer genbruges, så zonens oprydning må ikke nå dem.
    this.object.clear();
    this.object.removeFromParent();
  }
}
