import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ROCK_RADIUS, buildHeightGrid, createRng, rockCenterY, type Prop, type ZoneDef } from "@onlinerpg/shared";
import { loadWastesKit } from "./assets";
import { smooth } from "./landCover";
import { loadGroundTextures, loadModel, type Model } from "./realisticWorld";

/**
 * Askeheden i den realistiske stil, efter fire referencebilleder: en udtørret hede med askegrå jord,
 * lyse skorper som frost, tørre totter i okker og hvide kampesten. Gamle, snoede træer med få blade
 * (nogle golde, nogle med gyldne kroner) står i gråt dis. Træerne tegnes i koden (rødder, snoet stamme,
 * grene, kroner af Quaternius' blade); jorden bruger Poly Havens materialer, tonet til aske.
 */

// ---------------------------------------------------------------- terræn

export function createWastesTerrain(zone: ZoneDef): THREE.Mesh {
  const n = zone.segments;
  const cell = zone.size / n;
  const half = zone.size / 2;
  const grid = buildHeightGrid(zone.size, n, zone.height);
  const positions = new Float32Array((n + 1) * (n + 1) * 3);
  for (let iz = 0; iz <= n; iz++)
    for (let ix = 0; ix <= n; ix++) positions.set([-half + ix * cell, grid[iz * (n + 1) + ix]!, -half + iz * cell], (iz * (n + 1) + ix) * 3);
  const indices: number[] = [];
  for (let iz = 0; iz < n; iz++)
    for (let ix = 0; ix < n; ix++) {
      const a = iz * (n + 1) + ix;
      const c = a + n + 1;
      // Samme diagonal (10-01) som Rapiers heightfield.
      indices.push(a, c, a + 1, a + 1, c, c + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Klippe på skrænter og højt oppe (bjergene langs kanten).
  const normals = geo.getAttribute("normal");
  const rock = new Float32Array((n + 1) * (n + 1));
  for (let i = 0; i < rock.length; i++) rock[i] = Math.max(smooth(0.22, 0.45, 1 - normals.getY(i)), smooth(9, 18, positions[i * 3 + 1]!));
  geo.setAttribute("aRock", new THREE.BufferAttribute(rock, 1));
  const mesh = new THREE.Mesh(geo, wastesMaterial());
  mesh.receiveShadow = true;
  return mesh;
}

function wastesMaterial(): THREE.MeshStandardMaterial {
  const tex = loadGroundTextures();
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    for (const [k, v] of Object.entries(tex)) shader.uniforms[`t${k}`] = { value: v };
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute float aRock;\nvarying float vRock;\nvarying vec3 vGroundPos;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRock = aRock;\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `${Object.keys(tex)
          .filter((k) => !k.startsWith("cobble"))
          .map((k) => `uniform sampler2D t${k};`)
          .join("\n")}
varying float vRock;
varying vec3 vGroundPos;
vec4 layer(sampler2D t, vec2 p, float s) {
  return mix(texture2D(t, p * s), texture2D(t, p * s * 0.23 + 0.37), 0.35);
}
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
// Vægte: askejord, lys skorpe, tør okker og klippe.
vec4 weights(vec2 p) {
  // Bløde, snoede pletter (ingen tekstur): lyse skorper og tør okker fordeler sig som på billederne.
  float a = sin(p.x * 0.037 + 2.0 * sin(p.y * 0.021)) + sin(p.y * 0.043 + 2.0 * sin(p.x * 0.017));
  float b = sin(p.x * 0.09 + 3.0 * sin(p.y * 0.05)) * sin(p.y * 0.08 + 2.0 * sin(p.x * 0.06));
  float fine = texture2D(tgrassD, p * 0.05).g;
  float crust = smoothstep(0.35, 0.95, a * 0.5 + b * 0.45 + (fine - 0.4) * 0.8);
  float dry = smoothstep(0.45, 1.05, -a * 0.5 + b * 0.35 + (fine - 0.4) * 0.8) * (1.0 - crust);
  float rockW = clamp(vRock * 1.15, 0.0, 1.0);
  vec4 w = vec4(max(1.0 - crust - dry, 0.0), crust, dry, 0.0);
  w *= (1.0 - rockW);
  w.w = rockW;
  return w;
}
void main() {`,
      )
      .replace(
        "#include <map_fragment>",
        `vec2 gp = vGroundPos.xz;
vec4 w = weights(gp);
// Askejord: den brune jord affarvet til et køligt gråt med antydning af blåt.
float dl = lum(layer(tdirtD, gp, 0.2).rgb);
vec3 ashC = vec3(dl) * vec3(1.0, 1.02, 1.1) * 0.85 + vec3(0.02);
// Skorpe: lys, næsten hvid, som rim på jorden (klippens lyse tekstur).
float cl = lum(layer(trockD, gp, 0.11).rgb);
vec3 crustC = vec3(cl) * vec3(1.05, 1.07, 1.12) * 1.0 + vec3(0.05);
// Tør okker: græstekstur affarvet og tonet til visnet halm.
float gl = lum(layer(tgrassD, gp, 0.18).rgb);
vec3 dryC = vec3(gl) * vec3(1.5, 1.05, 0.55) + vec3(0.04, 0.03, 0.0);
vec3 rockC = vec3(lum(layer(trockD, gp, 0.09).rgb)) * vec3(1.0, 1.0, 1.04) * 0.8;
vec3 gnd = ashC * w.x + crustC * w.y + dryC * w.z + rockC * w.w;
diffuseColor.rgb *= gnd;`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `float roughnessFactor = roughness * mix(0.95, 0.6, w.y) * (0.9 + 0.1 * layer(tdirtR, gp, 0.2).r);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `{
  vec3 tn = (layer(tdirtN, gp, 0.2).xyz * (w.x + w.z) + layer(trockN, gp, 0.11).xyz * (w.y + w.w)) * 2.0 - 1.0;
  vec3 T = mat3(viewMatrix) * vec3(1.0, 0.0, 0.0);
  T = normalize(T - normal * dot(normal, T));
  vec3 B = mat3(viewMatrix) * vec3(0.0, 0.0, 1.0);
  B = normalize(B - normal * dot(normal, B) - T * dot(T, B));
  normal = normalize(T * tn.x + B * tn.y + normal * tn.z);
}`,
      );
  };
  material.customProgramCacheKey = () => "realistic-wastes-terrain";
  return material;
}

// ---------------------------------------------------------------- materialer

/**
 * Modellernes teksturer har stærke egne farver (røde buske, grønne græsstrå, grøn mos på sten). Her
 * affarves de til lysstyrke og tones med `tint` (lysstyrke × tint), så de passer til askelandet.
 */
function desaturate(material: THREE.MeshStandardMaterial, tint: THREE.ColorRepresentation | THREE.Color): THREE.MeshStandardMaterial {
  const t = tint instanceof THREE.Color ? tint.clone() : new THREE.Color(tint);
  material.color.set(0xffffff);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTint = { value: t };
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform vec3 uTint;\nvoid main() {")
      .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))) * uTint;");
  };
  material.customProgramCacheKey = () => "wastes-desaturated";
  return material;
}

// ---------------------------------------------------------------- døde træer

interface Tube {
  pts: THREE.Vector3[];
  r0: number;
  r1: number;
}

/** En stamme med grene: rødder, en snoet stamme, der deler sig to-tre gange, og tynde kviste. Enheder: meter, ca. 7 m høj. */
function growTree(rng: () => number) {
  const tubes: Tube[] = [];
  const tips: Array<{ p: THREE.Vector3; d: THREE.Vector3; depth: number }> = [];
  const rand = () => rng() * 2 - 1;
  const perp = (d: THREE.Vector3) => {
    const a = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    return new THREE.Vector3().crossVectors(d, a).normalize();
  };
  const grow = (start: THREE.Vector3, dir: THREE.Vector3, len: number, r0: number, depth: number, maxDepth: number, curl: number) => {
    const pts = [start.clone()];
    const d = dir.clone().normalize();
    const p = start.clone();
    const steps = 6;
    for (let i = 0; i < steps; i++) {
      d.add(new THREE.Vector3(rand(), rand() * 0.5, rand()).multiplyScalar(curl)).normalize();
      // Grenene søger lyset: en blød drejning opad.
      d.y += depth === 0 ? 0.05 : 0.09;
      d.normalize();
      p.addScaledVector(d, len / steps);
      pts.push(p.clone());
    }
    const r1 = r0 * (depth === 0 ? 0.62 : 0.45);
    tubes.push({ pts, r0, r1 });
    const end = pts[steps]!;
    if (depth >= maxDepth) {
      tips.push({ p: end, d: d.clone(), depth });
      return;
    }
    const forks = depth === 0 ? (rng() < 0.55 ? 3 : 2) : 2;
    const a0 = rng() * Math.PI * 2;
    for (let j = 0; j < forks; j++) {
      const axis = perp(d).applyAxisAngle(d, a0 + (j * Math.PI * 2) / forks + rand() * 0.5);
      const angle = 0.45 + rng() * 0.5;
      const cd = d.clone().applyAxisAngle(axis, angle);
      grow(end, cd, len * (0.62 + rng() * 0.15), r1 * 0.92, depth + 1, maxDepth, curl * 1.15);
    }
    // En sidegren midt på: gør kronen uregelmæssig.
    if (depth >= 1 && rng() < 0.6) {
      const mid = pts[3]!;
      const axis = perp(d).applyAxisAngle(d, rng() * Math.PI * 2);
      grow(mid, d.clone().applyAxisAngle(axis, 0.9 + rng() * 0.4), len * 0.5, r1 * 0.8, depth + 1, maxDepth, curl * 1.2);
    }
  };
  // Stammen: snoet, med en bred fod.
  const trunkLen = 2.6 + rng() * 1.2;
  grow(new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(rand() * 0.25, 1, rand() * 0.25), trunkLen, 0.5 + rng() * 0.12, 0, 4, 0.2);
  // Rødder: kraftige, buede, ned i jorden.
  const roots = 4 + Math.floor(rng() * 3);
  for (let i = 0; i < roots; i++) {
    const a = (i / roots) * Math.PI * 2 + rand() * 0.4;
    const dir = new THREE.Vector3(Math.cos(a), -0.35, Math.sin(a));
    const start = new THREE.Vector3(Math.cos(a) * 0.12, 0.55, Math.sin(a) * 0.12);
    const pts = [start];
    const p = start.clone();
    const d = dir.clone().normalize();
    const len = 1.2 + rng() * 1.1;
    for (let k = 0; k < 5; k++) {
      d.add(new THREE.Vector3(rand() * 0.12, -0.12, rand() * 0.12)).normalize();
      p.addScaledVector(d, len / 5);
      pts.push(p.clone());
    }
    tubes.push({ pts, r0: 0.2 + rng() * 0.1, r1: 0.025 });
  }
  return { tubes, tips };
}

/** Rør med aftagende radius og snoede, parallel-transporterede rammer; fælles geometri til hele træet. */
function tubesGeometry(tubes: Tube[], sides: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const t of tubes) {
    const m = t.pts.length;
    const base = pos.length / 3;
    let tangent = new THREE.Vector3().subVectors(t.pts[1]!, t.pts[0]!).normalize();
    let normal = Math.abs(tangent.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    normal = new THREE.Vector3().crossVectors(tangent, normal).normalize();
    let v = 0;
    for (let i = 0; i < m; i++) {
      const next = t.pts[Math.min(i + 1, m - 1)]!;
      const prev = t.pts[Math.max(i - 1, 0)]!;
      const newTangent = new THREE.Vector3().subVectors(next, prev).normalize();
      // Parallel transport: drej rammen med tangentens ændring.
      const axis = new THREE.Vector3().crossVectors(tangent, newTangent);
      if (axis.lengthSq() > 1e-8) normal.applyAxisAngle(axis.normalize(), Math.acos(THREE.MathUtils.clamp(tangent.dot(newTangent), -1, 1)));
      tangent = newTangent;
      const binormal = new THREE.Vector3().crossVectors(tangent, normal).normalize();
      const k = i / (m - 1);
      // Barken buler lidt (knuder) i stedet for at være en ren kegle.
      const r = THREE.MathUtils.lerp(t.r0, t.r1, k) * (1 + 0.12 * Math.sin(i * 2.1 + t.r0 * 40));
      if (i > 0) v += t.pts[i]!.distanceTo(t.pts[i - 1]!);
      for (let s = 0; s <= sides; s++) {
        const th = (s / sides) * Math.PI * 2;
        const dir = new THREE.Vector3().addScaledVector(normal, Math.cos(th)).addScaledVector(binormal, Math.sin(th));
        pos.push(t.pts[i]!.x + dir.x * r, t.pts[i]!.y + dir.y * r, t.pts[i]!.z + dir.z * r);
        nor.push(dir.x, dir.y, dir.z);
        uv.push((s / sides) * Math.max(1, Math.round(r * 5)), v * 0.45);
      }
    }
    for (let i = 0; i < m - 1; i++)
      for (let s = 0; s < sides; s++) {
        const a = base + i * (sides + 1) + s;
        const b = a + sides + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Modellernes (meshopt-komprimerede) geometri har heltalsattributter; flyt og skalér kræver kommatal. */
function floatGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"] as const) {
    const a = src.getAttribute(name);
    if (!a) continue;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = k === 0 ? a.getX(i) : k === 1 ? a.getY(i) : a.getZ(i);
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  if (src.index) g.setIndex(Array.from(src.index.array));
  return g;
}

interface TreeKind {
  trunk: THREE.BufferGeometry;
  leaves: THREE.BufferGeometry | null;
  leafMaterial: THREE.Material | null;
  height: number;
}

/** Træets udseende: golde, sparsomt og gyldent bladede (som på billederne). */
const LEAFINESS = [
  { chance: 0, color: "#000000", size: 0 }, // bar
  { chance: 0.35, color: "#8f8a52", size: 2.0 }, // få olivengrønne totter
  { chance: 0.75, color: "#c4a24e", size: 2.6 }, // gylden krone
  { chance: 0.3, color: "#7d8266", size: 1.9 }, // få grågrønne
  { chance: 0, color: "#000000", size: 0 },
  { chance: 0.55, color: "#b39a52", size: 2.3 },
] as const;

async function buildTreeKinds(): Promise<{ kinds: TreeKind[]; bark: THREE.Material }> {
  const model = await loadModel("CommonTree_1");
  const barkPart = model.parts.find((p) => /bark/i.test((p.material as THREE.Material).name))!;
  const leafPart = model.parts.find((p) => /leaves/i.test((p.material as THREE.Material).name))!;
  // Barken: affarvet og mørk, som forkullet træ mod de lyse sten.
  const bark = (barkPart.material as THREE.MeshStandardMaterial).clone();
  desaturate(bark, new THREE.Color(1.15, 0.98, 0.84));
  bark.side = THREE.DoubleSide;
  const leafGeo = floatGeometry(leafPart.geometry).applyMatrix4(leafPart.matrix);
  leafGeo.computeBoundingBox();
  // Kronen ligger højt oppe i træets egne koordinater; flyt den til midten, så den kan sættes på grenspidser.
  const center = leafGeo.boundingBox!.getCenter(new THREE.Vector3());
  leafGeo.translate(-center.x, -center.y, -center.z);
  leafGeo.computeBoundingBox();
  const leafWidth = Math.max(leafGeo.boundingBox!.max.x - leafGeo.boundingBox!.min.x, 0.01);
  const rng = createRng(2024);
  const kinds: TreeKind[] = [];
  for (const look of LEAFINESS) {
    const { tubes, tips } = growTree(rng);
    const trunk = tubesGeometry(tubes, 7);
    trunk.computeBoundingBox();
    const height = trunk.boundingBox!.max.y;
    let leaves: THREE.BufferGeometry | null = null;
    let leafMaterial: THREE.Material | null = null;
    if (look.chance > 0) {
      const parts: THREE.BufferGeometry[] = [];
      const q = new THREE.Quaternion();
      const stride = Math.max(1, Math.floor(tips.length / 8));
      const chosen = tips.filter((_, i) => i % stride === 0 && rng() < look.chance);
      for (const tip of chosen) {
        {
          const k = 0;
          const g = leafGeo.clone();
          const s = (look.size * (0.7 + rng() * 0.5)) / leafWidth;
          q.setFromEuler(new THREE.Euler(rng() * 0.6, rng() * Math.PI * 2, rng() * 0.6));
          const p = tip.p.clone().addScaledVector(tip.d, -0.35 * k).add(new THREE.Vector3(rng() - 0.5, 0.1 + rng() * 0.3, rng() - 0.5).multiplyScalar(0.6));
          g.applyMatrix4(new THREE.Matrix4().compose(p, q, new THREE.Vector3(s, s * 0.7, s)));
          parts.push(g);
        }
      }
      if (parts.length > 0) {
        leaves = mergeGeometries(parts, false);
        const m = (leafPart.material as THREE.MeshStandardMaterial).clone();
        desaturate(m, new THREE.Color(look.color).multiplyScalar(3.2));
        leafMaterial = m;
      }
    }
    kinds.push({ trunk, leaves, leafMaterial, height });
  }
  return { kinds, bark };
}

// ---------------------------------------------------------------- pynt og tegning

/** Instanser med egen tone på modellens materialer (de delte materialer bruges også af Lindevang). */
async function tinted(group: THREE.Group, name: string, matrices: THREE.Matrix4[], tint: THREE.ColorRepresentation, shadows: boolean) {
  if (matrices.length === 0) return;
  const model: Model = await loadModel(name);
  const color = new THREE.Color(tint);
  const m = new THREE.Matrix4();
  for (const part of model.parts) {
    const material = desaturate((part.material as THREE.MeshStandardMaterial).clone(), color);
    const im = new THREE.InstancedMesh(part.geometry, material, matrices.length);
    matrices.forEach((matrix, i) => im.setMatrixAt(i, m.multiplyMatrices(matrix, part.matrix)));
    im.castShadow = shadows;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  }
}

const ROCKS = ["Rock_Medium_1", "Rock_Medium_2", "Rock_Medium_3"];

/** Træer og sten fra layoutet (samme pladser som kollisionen) samt tørre totter, småsten og buske, der kun er pynt. */
export function createWastesProps(zone: ZoneDef, layout: Prop[]): THREE.Group {
  const group = new THREE.Group();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  void (async () => {
    const { kinds, bark } = await buildTreeKinds();
    const byKind = kinds.map(() => [] as THREE.Matrix4[]);
    layout.forEach((p, i) => {
      if (p.kind !== "tree") return;
      const k = i % kinds.length;
      // Layoutets træer er ca. 6,5 m ved skala 1; de gamle, snoede er større.
      const s = (7.5 * p.scale) / kinds[k]!.height;
      q.setFromAxisAngle(up, p.rotY);
      byKind[k]!.push(new THREE.Matrix4().compose(pos.set(p.x, p.y, p.z), q, scl.setScalar(s)));
    });
    kinds.forEach((kind, k) => {
      const list = byKind[k]!;
      if (list.length === 0) return;
      const add = (geo: THREE.BufferGeometry, material: THREE.Material) => {
        const im = new THREE.InstancedMesh(geo, material, list.length);
        list.forEach((m, i) => im.setMatrixAt(i, m));
        im.castShadow = true;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        group.add(im);
      };
      add(kind.trunk, bark);
      if (kind.leaves && kind.leafMaterial) add(kind.leaves, kind.leafMaterial);
    });

    const byRock = new Map<string, THREE.Matrix4[]>();
    layout.forEach((p, i) => {
      if (p.kind !== "rock") return;
      const name = ROCKS[i % ROCKS.length]!;
      q.setFromEuler(new THREE.Euler(0, p.rotY, 0));
      const list = byRock.get(name) ?? [];
      list.push(new THREE.Matrix4().compose(pos.set(p.x, rockCenterY(p) - ROCK_RADIUS * p.scale * 0.6, p.z), q, scl.setScalar(p.scale * 1.05)));
      byRock.set(name, list);
    });
    await Promise.all([...byRock].map(([name, list]) => tinted(group, name, list, new THREE.Color(3.6, 3.5, 3.3), true)));
    await scatter(group, zone, layout);
  })().catch((e) => console.error("Askeheden: pynt kunne ikke bygges", e));
  return group;
}

/** Småsten, tørre totter og døde buske over hele heden (ikke på mure, træer og store sten). */
async function scatter(group: THREE.Group, zone: ZoneDef, layout: Prop[]) {
  const blockers: Array<{ x: number; z: number; r: number }> = [];
  for (const p of layout) {
    if (p.kind === "block") blockers.push({ x: p.x, z: p.z, r: Math.hypot(p.sx, p.sz) / 2 + 0.5 });
    else if (p.kind === "tree") blockers.push({ x: p.x, z: p.z, r: 0.7 * p.scale });
    else if (p.kind === "rock") blockers.push({ x: p.x, z: p.z, r: ROCK_RADIUS * p.scale + 0.3 });
  }
  const rng = createRng(4242);
  const pebbles: THREE.Matrix4[] = [];
  const tufts: THREE.Matrix4[] = [];
  const wisps: THREE.Matrix4[] = [];
  const bushes: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const limit = zone.size / 2 - 6;
  const [pebbleH, tuftH, wispH, bushH] = await Promise.all(["Rock_Medium_1", "Grass_Wispy_Short", "Grass_Common_Short", "Bush_Common"].map(async (n) => (await loadModel(n)).height));
  for (let i = 0; i < 26000; i++) {
    const x = (rng() * 2 - 1) * limit;
    const z = (rng() * 2 - 1) * limit;
    const y = zone.height(x, z);
    const slope = Math.abs(zone.height(x + 1, z) - y) + Math.abs(zone.height(x, z + 1) - y);
    if (slope > 0.6 || y > 10) continue;
    if (blockers.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < b.r * b.r)) continue;
    q.setFromAxisAngle(up, rng() * Math.PI * 2);
    const roll = rng();
    const make = (h: number, modelH: number) => {
      const s = h / modelH;
      return new THREE.Matrix4().compose(pos.set(x, y - 0.03, z), q, scl.set(s * (0.85 + rng() * 0.3), s, s * (0.85 + rng() * 0.3)));
    };
    if (roll < 0.34) pebbles.push(make(0.1 + rng() * rng() * 0.55, pebbleH!).setPosition(x, y - 0.04, z));
    else if (roll < 0.68) tufts.push(make(0.3 + rng() * 0.4, tuftH!));
    else if (roll < 0.96) wisps.push(make(0.25 + rng() * 0.3, wispH!));
    else bushes.push(make(0.9 + rng() * 0.9, bushH!));
  }
  await Promise.all([
    tinted(group, "Rock_Medium_2", pebbles, new THREE.Color(3.3, 3.2, 3.0), false),
    tinted(group, "Grass_Wispy_Short", tufts, new THREE.Color(1.7, 1.15, 0.5), false),
    tinted(group, "Grass_Common_Short", wisps, new THREE.Color(1.8, 1.4, 0.8), false),
    tinted(group, "Bush_Common", bushes, new THREE.Color(1.2, 1.0, 0.6), false),
  ]);
}

// ---------------------------------------------------------------- borg, lejre og ruiner

/** Hvor højt hvert murmodul er (meter, før skalering). */
const WALL_HEIGHT = { wall_a: 4.5, wall_b: 4.5, wall_low: 2.4, lintel: 1.1 } as const;

/** Tonen på stenen, jernet og træet i sættet, så det passer til den askegrå jord. */
const KIT_TINT: Record<string, THREE.ColorRepresentation> = {
  Sten: new THREE.Color(2.3, 2.2, 2.1),
  Sten2: new THREE.Color(2.0, 1.95, 1.9),
  Jern: new THREE.Color(1.1, 1.0, 0.95),
  Trae: new THREE.Color(2.1, 1.75, 1.4),
};

/**
 * Borgens mure og søjler, Hedevogternes telte og pæle, faklernes jernfødder og ruinerne ved lejrene
 * fra Blender-sættet (scripts/blender/build_wastes.py). Kasserne i layoutet er kollisionen; hver
 * kasse bliver til murstykker à 2 m, en søjle, et telt eller en pæl, skaleret til kassens mål.
 */
export function createWastesStructures(zone: ZoneDef, layout: Prop[]): THREE.Group {
  const group = new THREE.Group();
  group.name = "wastes-structures";
  void (async () => {
    const kit = await loadWastesKit();
    kit.updateMatrixWorld(true);
    const parts = new Map<string, Array<{ geometry: THREE.BufferGeometry; material: THREE.Material; matrix: THREE.Matrix4 }>>();
    for (const node of kit.children) {
      const list: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material; matrix: THREE.Matrix4 }> = [];
      node.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) list.push({ geometry: mesh.geometry, material: mesh.material as THREE.Material, matrix: mesh.matrixWorld.clone() });
      });
      parts.set(node.name, list);
    }
    const byModule = new Map<string, THREE.Matrix4[]>();
    const add = (module: string, x: number, y: number, z: number, rotY: number, sx: number, sy: number, sz: number) => {
      const list = byModule.get(module) ?? [];
      list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(sx, sy, sz)));
      byModule.set(module, list);
    };
    layout.forEach((p, i) => {
      if (p.kind === "torch") add("brazier", p.x, zone.height(p.x, p.z), p.z, p.rotY, 1, 1, 1);
      if (p.kind !== "block") return;
      if (p.sx === 4 && p.sz === 3.2) add("tent", p.x, zone.height(p.x, p.z) - 0.05, p.z, p.rotY, 1, 1, 1);
      else if (p.sx <= 0.35) add("stake", p.x, p.y - 0.1, p.z, p.rotY + i, 1, p.sy / 1.62, 1);
      else if (p.sx === p.sz && p.sx <= 1.5 && p.sy >= 2) {
        // Borgens søjler står hele; ruinernes er knækkede og har sten ved foden.
        const broken = p.sx < 1.2;
        add(broken ? "pillar_broken" : "pillar", p.x, p.y - 0.1, p.z, p.rotY, p.sx, p.sy / 4, p.sz);
        if (broken) add("rubble", p.x + Math.cos(i) * 0.4, zone.height(p.x, p.z) - 0.05, p.z + Math.sin(i) * 0.4, i, 1, 0.8 + (i % 3) * 0.2, 1);
      } else {
        // Mur: stykker à 2 m langs den lange side, drejet så modulets x følger den.
        const alongX = p.sx >= p.sz;
        const long = alongX ? p.sx : p.sz;
        const thick = alongX ? p.sz : p.sx;
        const module = p.sy <= 1.2 ? "lintel" : p.sy < 3 ? "wall_low" : (i * 7) % 3 === 0 ? "wall_b" : "wall_a";
        const n = Math.max(1, Math.round(long / 2));
        const seg = long / n;
        for (let k = 0; k < n; k++) {
          const off = (k - (n - 1) / 2) * seg;
          const x = p.x + (alongX ? off : 0);
          const z = p.z + (alongX ? 0 : off);
          // Murene står på terrænet (lidt nede, så ujævnt land ikke viser en sprække); overliggeren ligger på portens top.
          const y = module === "lintel" ? p.y : zone.height(x, z) - 0.25;
          const variant = module === "wall_a" || module === "wall_b" ? ((i + k) % 4 === 3 ? "wall_b" : module) : module;
          add(variant, x, y, z, alongX ? 0 : -Math.PI / 2, seg / 2, (p.sy + (module === "lintel" ? 0 : 0.25)) / WALL_HEIGHT[variant as keyof typeof WALL_HEIGHT], thick / 1.2);
        }
      }
    });
    const m = new THREE.Matrix4();
    const materials = new Map<THREE.Material, THREE.Material>();
    for (const [module, matrices] of byModule) {
      for (const part of parts.get(module) ?? []) {
        let material = materials.get(part.material);
        if (!material) {
          const src = part.material as THREE.MeshStandardMaterial;
          material = KIT_TINT[src.name] ? desaturate(src.clone(), KIT_TINT[src.name]!) : src;
          materials.set(part.material, material);
        }
        const im = new THREE.InstancedMesh(part.geometry, material, matrices.length);
        matrices.forEach((matrix, idx) => im.setMatrixAt(idx, m.multiplyMatrices(matrix, part.matrix)));
        im.castShadow = true;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        group.add(im);
      }
    }
  })().catch((e) => console.error("Askeheden: borg og ruiner kunne ikke bygges", e));
  return group;
}
