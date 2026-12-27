import * as THREE from "three";
import { createRng } from "@onlinerpg/shared";
import { CHUNK_SIZE, PLANT_KINDS, scatterChunk, type PlantKind, type PlantLand, type PlantSpot } from "./landCover";

/** Så langt (m) fra kameraet gror der planter; de svinder ind hver for sig før grænsen. */
export const PLANT_REACH = 60;
/** Felter tættere på end dette (m) tegnes med alle strå; de skifter først tilbage lidt længere ude. */
const NEAR = { enter: 14, leave: 17 } as const;

const uniforms = {
  uPlantTime: { value: 0 },
  uPlantWind: { value: 0 },
  /** Dagslys (0-1): sollyset gennem stråene forsvinder om natten. */
  uPlantDay: { value: 1 },
  uPlantEye: { value: new THREE.Vector3() },
};

// ---------------------------------------------------------------- former

/** x, y, z og højden i planten (0 ved roden, 1 i spidsen), som giver farve og svaj. */
type Vertex = readonly [x: number, y: number, z: number, tip: number];
type Triangle = (a: Vertex, b: Vertex, c: Vertex, petal?: boolean) => void;
type Shape = (tri: Triangle, rng: () => number) => void;

function build(shape: Shape): THREE.BufferGeometry {
  const position: number[] = [];
  const tip: number[] = [];
  const petal: number[] = [];
  shape((a, b, c, isPetal = false) => {
    for (const v of [a, b, c]) {
      position.push(v[0], v[1], v[2]);
      tip.push(v[3]);
      petal.push(isPetal ? 1 : 0);
    }
  }, createRng(5));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  // Alle normaler peger op, så planterne får samme lys som jorden og ikke sorte bagsider.
  g.setAttribute("normal", new THREE.Float32BufferAttribute(tip.flatMap(() => [0, 1, 0]), 3));
  g.setAttribute("tip", new THREE.Float32BufferAttribute(tip, 1));
  g.setAttribute("petal", new THREE.Float32BufferAttribute(petal, 1));
  return g;
}

/** En tot af buede strå; `bends` er antallet af knæk pr. strå. */
const tuft =
  (blades: number, height: number, width: number, spread: number, bends: number): Shape =>
  (tri, rng) => {
    for (let i = 0; i < blades; i++) {
      const a = ((i + rng()) * Math.PI * 2) / blades;
      const r = spread * Math.sqrt(rng());
      const x = Math.cos(a * 2.3) * r;
      const z = Math.sin(a * 2.3) * r;
      const h = height * (0.6 + rng() * 0.5);
      const lean = h * (0.25 + rng() * 0.5);
      const w = width * (0.7 + rng() * 0.6);
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const at = (t: number, side: number): Vertex => {
        const k = side * w * (1 - t * 0.6);
        return [x + dx * lean * t * t - dz * k, h * t * (1 - 0.18 * t), z + dz * lean * t * t + dx * k, t];
      };
      for (let b = 0; b < bends; b++) {
        const t0 = b / (bends + 1);
        const t1 = (b + 1) / (bends + 1);
        tri(at(t0, -1), at(t0, 1), at(t1, 1));
        tri(at(t0, -1), at(t1, 1), at(t1, -1));
      }
      const top = bends / (bends + 1);
      tri(at(top, -1), at(top, 1), at(1, 0));
    }
  };

const flowers =
  (count: number, petals: number): Shape =>
  (tri, rng) => {
    for (let i = 0; i < count; i++) {
      const x = (rng() - 0.5) * 0.5;
      const z = (rng() - 0.5) * 0.5;
      const h = 0.26 + rng() * 0.22;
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
  g.setAttribute("petal", new THREE.Float32BufferAttribute(new Float32Array(n), 1));
  return g;
}

// ---------------------------------------------------------------- materialer

function plantMaterial(kind: "leaf" | "flower" | "stone", sway: number): THREE.MeshStandardMaterial {
  const stone = kind === "stone";
  const material = new THREE.MeshStandardMaterial({ name: `Plants_${kind}`, side: stone ? THREE.FrontSide : THREE.DoubleSide, roughness: stone ? 1 : 0.85, flatShading: stone });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "void main() {",
        `attribute float tip;
attribute float petal;
varying float vTip;
varying float vPetal;
uniform float uPlantTime;
uniform float uPlantWind;
uniform vec3 uPlantEye;
void main() {`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vTip = tip;
vPetal = petal;
{
  vec3 root = instanceMatrix[3].xyz;
  // Hver plante har sin egen grænse, så feltet ikke ender i en kant.
  float lot = fract(sin(dot(root.xz, vec2(12.99, 78.23))) * 43758.5);
  float away = distance(root, uPlantEye);
  transformed *= 1.0 - smoothstep(0.0, 1.0, (away - ${PLANT_REACH.toFixed(1)} * (0.45 + 0.42 * lot)) / ${(PLANT_REACH * 0.13).toFixed(1)});
  float gust = sin(uPlantTime * 1.1 + root.x * 0.12 + root.z * 0.09) * 0.6 + sin(uPlantTime * 2.3 + root.x * 0.5 + root.z * 0.4) * 0.4;
  transformed.xz += ${sway.toFixed(3)} * (0.35 + 1.3 * uPlantWind) * tip * tip * vec2(0.8 + gust, 0.35 * gust);
}`,
      );
    if (stone) return;
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "varying float vTip;\nvarying float vPetal;\nuniform float uPlantDay;\nvoid main() {")
      // Mørk ved roden, lys i spidsen. Blomsternes stilk er grøn og midten gul.
      .replace(
        "#include <color_fragment>",
        `diffuseColor.rgb = ${kind === "flower" ? "mix(vec3(0.10, 0.16, 0.035), vColor.rgb, vPetal)" : "vColor.rgb"} * mix(0.34, 1.15, vTip);
if (vPetal > 0.5 && vTip < 0.45) diffuseColor.rgb = vec3(0.75, 0.45, 0.05);`,
      )
      // Alfa 0: ambient occlusion springer stråene over (realisticPipeline.ts); de er for tynde og bliver grynede af det.
      .replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.a = 0.0;")
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(0.16, 0.17, 0.06) * vTip * uPlantDay;");
  };
  material.customProgramCacheKey = () => `plants-${kind}-${sway}`;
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
    short: { near: build(tuft(11, 0.3, 0.013, 0.24, 1)), far: build(tuft(6, 0.33, 0.03, 0.32, 0)), farShare: 0.62, material: plantMaterial("leaf", 0.035) },
    tall: { near: build(tuft(15, 0.85, 0.013, 0.32, 2)), far: build(tuft(8, 0.85, 0.03, 0.36, 0)), farShare: 0.7, material: plantMaterial("leaf", 0.13) },
    flower: { near: build(flowers(6, 6)), far: build(flowers(4, 3)), farShare: 0.8, material: plantMaterial("flower", 0.05) },
    fern: { near: build(fern(8, 7)), far: build(fern(6, 3)), farShare: 0.9, material: plantMaterial("leaf", 0.03) },
    stone: { near: stone, far: stone, farShare: 0.4, material: plantMaterial("stone", 0) },
  });
}

const PETALS = ["#f3efe2", "#e8c53a", "#8d7bd8", "#d9607e"].map((c) => new THREE.Color(c));
function paint(kind: PlantKind, p: PlantSpot, out: THREE.Color): THREE.Color {
  const dry = 1 - p.damp;
  if (kind === "short") return out.setRGB(0.13 + p.tone * 0.15 + dry * 0.05, 0.22 + p.tone * 0.1, 0.045 + dry * 0.02);
  if (kind === "tall") return out.setRGB(0.1 + p.tone * 0.14 + dry * 0.06, 0.19 + p.tone * 0.07, 0.045);
  if (kind === "fern") return out.setRGB(0.06 + p.tone * 0.05, 0.135 + p.tone * 0.04, 0.03);
  if (kind === "stone") return out.setScalar(0.24 + p.tone * 0.2);
  return out.copy(PETALS[Math.min(PETALS.length - 1, Math.max(0, Math.floor(p.hue * 4.4 + (p.order - 0.5) * 0.5)))]!);
}

// ---------------------------------------------------------------- feltet

interface ChunkMesh {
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
  private readonly chunks = new Map<string, ChunkMesh[]>();
  private readonly range: number;

  constructor(private readonly land: PlantLand) {
    this.object.name = "plants";
    this.range = Math.ceil(land.size / 2 / CHUNK_SIZE);
  }

  /** Kaldes hver frame. Højst `budget` nye felter sås ad gangen, de nærmeste først. */
  update(time: number, camera: THREE.Vector3, wind: number, day: number, budget = 1) {
    uniforms.uPlantTime.value = time;
    uniforms.uPlantWind.value = wind;
    uniforms.uPlantDay.value = day;
    uniforms.uPlantEye.value.copy(camera);
    const missing: Array<{ d: number; cx: number; cz: number }> = [];
    for (let cz = -this.range; cz < this.range; cz++)
      for (let cx = -this.range; cx < this.range; cx++) {
        const d = chunkDistance(camera.x, camera.z, cx, cz);
        const chunk = this.chunks.get(`${cx},${cz}`);
        if (!chunk) {
          if (d < PLANT_REACH) missing.push({ d, cx, cz });
          continue;
        }
        for (const { mesh, look, count } of chunk) {
          mesh.visible = d < PLANT_REACH;
          const near = d < (mesh.geometry === look.near ? NEAR.leave : NEAR.enter);
          mesh.geometry = near ? look.near : look.far;
          mesh.count = near ? count : Math.ceil(count * look.farShare);
        }
      }
    missing.sort((a, b) => a.d - b.d);
    for (const { cx, cz } of missing.slice(0, budget)) this.chunks.set(`${cx},${cz}`, this.sow(cx, cz));
  }

  private sow(cx: number, cz: number): ChunkMesh[] {
    const out: ChunkMesh[] = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const color = new THREE.Color();
    for (const kind of PLANT_KINDS) {
      const spots = scatterChunk(kind, cx, cz, this.land);
      if (spots.length === 0) continue;
      const look = plantLooks()[kind];
      const mesh = new THREE.InstancedMesh(look.far, look.material, spots.length);
      spots.forEach((p, i) => {
        mesh.setMatrixAt(i, m.compose(pos.set(p.x, p.y - 0.02, p.z), q.setFromAxisAngle(up, p.rotY), scale.setScalar(p.size)));
        mesh.setColorAt(i, paint(kind, p, color));
      });
      mesh.receiveShadow = true;
      // Afgrænsningen regnes med alle planter, før antallet skæres ned på afstand; luft til svaj.
      mesh.computeBoundingSphere();
      mesh.boundingSphere!.radius += 0.6;
      this.object.add(mesh);
      out.push({ mesh, look, count: spots.length });
    }
    return out;
  }

  dispose() {
    for (const chunk of this.chunks.values()) for (const { mesh } of chunk) mesh.dispose();
    this.chunks.clear();
    // Former og materialer genbruges, så zonens oprydning må ikke nå dem.
    this.object.clear();
    this.object.removeFromParent();
  }
}
