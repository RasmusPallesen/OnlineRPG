import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {
  ROCK_RADIUS,
  buildHeightGrid,
  createRng,
  pieceFootprint,
  rockCenterY,
  type Prop,
  type ZoneDef,
} from "@onlinerpg/shared";
import { isHouse } from "./realisticVillage";

/**
 * Den realistiske prøve af Lindevang: terræn med fotoskannede jordmaterialer
 * (Poly Haven), glatte træer, sten og græstotter (Quaternius' Stylized Nature
 * MegaKit) og lys fra en HDRI-himmel. Alt er CC0; se scripts/realistic-assets.ts.
 */

const TEX = `${import.meta.env.BASE_URL}textures/realistic/`;
const NATURE = `${import.meta.env.BASE_URL}models/realistic/nature/`;

const textureLoader = new THREE.TextureLoader();
const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

function groundTexture(name: string, color: boolean): THREE.Texture {
  const t = textureLoader.load(`${TEX}${name}.webp`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let groundTextures: Record<string, THREE.Texture> | null = null;
export function loadGroundTextures() {
  groundTextures ??= Object.fromEntries(
    ["grass", "dirt", "rock", "cobble"].flatMap((layer) => [
      [`${layer}D`, groundTexture(`${layer}_diff`, true)],
      [`${layer}N`, groundTexture(`${layer}_nor`, false)],
      [`${layer}R`, groundTexture(`${layer}_rough`, false)],
    ]),
  );
  return groundTextures;
}

// ---------------------------------------------------------------- brosten

/** Pladsens radius og stiernes halve bredde (meter). */
const PLAZA_RADIUS = 10.5;
const PATH_HALF_WIDTH = 1.1;
const MAX_PATHS = 12;

/**
 * Brosten: en rund plads midt i landsbyen og stier fra hver husdør (og fra
 * åbningen i hegnet mod nord) ind til pladsen. Stierne er linjestykker
 * (x1, z1, x2, z2); shaderen og græsset bruger samme figur.
 */
export function villagePaving(layout: Prop[]): Array<[number, number, number, number]> {
  const paths: Array<[number, number, number, number]> = [];
  for (const p of layout) {
    if (p.kind !== "village" || !isHouse(p.model)) continue;
    const f = pieceFootprint(p);
    if (!f) continue;
    // Døren sidder midt på forsiden (+z før drejningen).
    const out = f.halfZ + 0.3;
    paths.push([f.x + Math.sin(p.rotY) * out, f.z + Math.cos(p.rotY) * out, 0, 0]);
  }
  // Mod nord til hegnsåbningen og videre ud mod lejren.
  paths.push([0, 0, 0, 34]);
  return paths.slice(0, MAX_PATHS);
}

const segmentDistance = (x: number, z: number, [x1, z1, x2, z2]: readonly number[]) => {
  const dx = x2! - x1!;
  const dz = z2! - z1!;
  const t = Math.min(Math.max(((x - x1!) * dx + (z - z1!) * dz) / (dx * dx + dz * dz || 1), 0), 1);
  return Math.hypot(x - x1! - dx * t, z - z1! - dz * t);
};

/** Afstand til kanten af brostenene (negativ inde på dem). */
export function pavingDistance(x: number, z: number, paths: ReadonlyArray<readonly number[]>): number {
  let d = Math.hypot(x, z) - PLAZA_RADIUS;
  for (const p of paths) d = Math.min(d, segmentDistance(x, z, p) - PATH_HALF_WIDTH);
  return d;
}

export const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * Glat terræn fra samme højdegitter (og samme diagonal) som kollisionen.
 * Hvert hjørne får en blanding af græs, jord og klippe efter hældning og
 * højde; shaderen lægger materialerne på i verdenskoordinater.
 */
export function createRealisticTerrain(zone: ZoneDef, layout: Prop[]): THREE.Mesh {
  const n = zone.segments;
  const cell = zone.size / n;
  const half = zone.size / 2;
  const grid = buildHeightGrid(zone.size, n, zone.height);
  const positions = new Float32Array((n + 1) * (n + 1) * 3);
  for (let iz = 0; iz <= n; iz++)
    for (let ix = 0; ix <= n; ix++) {
      const i = iz * (n + 1) + ix;
      positions.set([-half + ix * cell, grid[i]!, -half + iz * cell], i * 3);
    }
  const indices: number[] = [];
  for (let iz = 0; iz < n; iz++)
    for (let ix = 0; ix < n; ix++) {
      const a = iz * (n + 1) + ix; // 00
      const b = a + 1; // 10
      const c = a + n + 1; // 01
      const d = c + 1; // 11
      // Samme diagonal (10-01) som Rapiers heightfield.
      indices.push(a, c, b, b, c, d);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Blanding pr. hjørne: græs, jord, klippe. Lidt støj giver pletter af bar jord.
  const normals = geo.getAttribute("normal");
  const splat = new Float32Array((n + 1) * (n + 1) * 3);
  const rng = createRng(7);
  const patch = new Float32Array((n + 1) * (n + 1)).map(() => rng());
  for (let i = 0; i < (n + 1) * (n + 1); i++) {
    const slope = 1 - normals.getY(i);
    const height = positions[i * 3 + 1]!;
    const rock = Math.max(smooth(0.3, 0.5, slope), smooth(11, 16, height));
    const dirt = (1 - rock) * Math.max(smooth(0.12, 0.28, slope), smooth(0.72, 0.95, patch[i]!) * 0.8);
    const grass = Math.max(0, 1 - rock - dirt);
    splat.set([grass, dirt, rock], i * 3);
  }
  geo.setAttribute("splat", new THREE.BufferAttribute(splat, 3));

  const mesh = new THREE.Mesh(geo, terrainMaterial(villagePaving(layout)));
  mesh.receiveShadow = true;
  return mesh;
}

function terrainMaterial(paths: Array<[number, number, number, number]>): THREE.MeshStandardMaterial {
  const tex = loadGroundTextures();
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const pathUniform = Array.from({ length: MAX_PATHS }, (_, i) => new THREE.Vector4(...(paths[i] ?? [0, 0, 0, 0])));
  material.onBeforeCompile = (shader) => {
    for (const [k, v] of Object.entries(tex)) shader.uniforms[`t${k}`] = { value: v };
    shader.uniforms.uPaths = { value: pathUniform };
    shader.uniforms.uPathCount = { value: paths.length };
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute vec3 splat;\nvarying vec3 vSplat;\nvarying vec3 vGroundPos;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSplat = splat;\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `${Object.keys(tex)
          .map((k) => `uniform sampler2D t${k};`)
          .join("\n")}
varying vec3 vSplat;
varying vec3 vGroundPos;
uniform vec4 uPaths[${MAX_PATHS}];
uniform int uPathCount;
// Afstand til brostenenes kant (samme figur som pavingDistance i TypeScript).
float pavingDistance(vec2 p) {
  float d = length(p) - ${PLAZA_RADIUS.toFixed(2)};
  for (int i = 0; i < ${MAX_PATHS}; i++) {
    if (i >= uPathCount) break;
    vec2 a = uPaths[i].xy;
    vec2 ab = uPaths[i].zw - a;
    float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
    d = min(d, length(p - a - ab * t) - ${PATH_HALF_WIDTH.toFixed(2)});
  }
  return d;
}
// Hver tekstur i to skalaer, så gentagelsen ikke ses på afstand.
vec4 layer(sampler2D t, vec2 p, float s) {
  return mix(texture2D(t, p * s), texture2D(t, p * s * 0.23 + 0.37), 0.35);
}
vec3 groundWeights(vec3 albedoG, vec3 albedoD, vec3 albedoR) {
  // Højdeblanding: den lyse/høje del af et materiale vinder i overgangen (skarpere, mere naturlige kanter).
  vec3 w = vSplat + vec3(dot(albedoG, vec3(0.33)), dot(albedoD, vec3(0.33)), dot(albedoR, vec3(0.33))) * 0.35;
  w = max(w - max(max(w.x, w.y), w.z) + 0.25, 0.0);
  return w / (w.x + w.y + w.z);
}
void main() {`,
      )
      .replace(
        "#include <map_fragment>",
        `vec2 gp = vGroundPos.xz;
vec3 gD = layer(tgrassD, gp, 0.16).rgb * vec3(0.95, 1.06, 0.82);
vec3 dD = layer(tdirtD, gp, 0.2).rgb;
vec3 rD = layer(trockD, gp, 0.09).rgb;
vec3 gw = groundWeights(gD, dD, rD);
// Brosten: stenene (de lyse dele) går lidt ud over kanten, fugerne bliver til jord.
vec2 cp = gp * 0.42;
vec3 cD = texture2D(tcobbleD, cp).rgb;
// Mørkere og pletvis snavset, så pladsen ikke ligner et nyt gulv.
cD *= vec3(0.62, 0.6, 0.56) * (0.8 + 0.4 * texture2D(tdirtD, gp * 0.04).g);
float cobble = 1.0 - smoothstep(-0.5, 0.25, pavingDistance(gp) - (dot(cD, vec3(0.33)) - 0.35) * 1.6 + (dot(dD, vec3(0.33)) - 0.3) * 0.8);
diffuseColor.rgb *= mix(gD * gw.x + dD * gw.y + rD * gw.z, cD, cobble);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `float roughnessFactor = roughness * mix(layer(tgrassR, gp, 0.16).r * gw.x + layer(tdirtR, gp, 0.2).r * gw.y + layer(trockR, gp, 0.09).r * gw.z, texture2D(tcobbleR, cp).r, cobble);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `{
  vec3 tn = mix(layer(tgrassN, gp, 0.16).xyz * gw.x + layer(tdirtN, gp, 0.2).xyz * gw.y + layer(trockN, gp, 0.09).xyz * gw.z, texture2D(tcobbleN, cp).xyz, cobble) * 2.0 - 1.0;
  // Teksturens u følger verdens x og v verdens z; byg en ramme om fladens normal (i kamerarum).
  vec3 T = mat3(viewMatrix) * vec3(1.0, 0.0, 0.0);
  T = normalize(T - normal * dot(normal, T));
  vec3 B = mat3(viewMatrix) * vec3(0.0, 0.0, 1.0);
  B = normalize(B - normal * dot(normal, B) - T * dot(T, B));
  normal = normalize(T * tn.x + B * tn.y + normal * tn.z);
}`,
      );
  };
  material.customProgramCacheKey = () => "realistic-terrain";
  return material;
}

// ---------------------------------------------------------------- natur

export interface Model {
  parts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material; matrix: THREE.Matrix4 }>;
  height: number;
}

const models = new Map<string, Promise<Model>>();
export function loadModel(name: string): Promise<Model> {
  let p = models.get(name);
  if (!p) {
    p = gltfLoader.loadAsync(`${NATURE}${name}.glb`).then((gltf) => {
      gltf.scene.updateMatrixWorld(true);
      const parts: Model["parts"] = [];
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const material = mesh.material as THREE.MeshStandardMaterial;
        // Blade og græs er billeder med gennemsigtige kanter.
        if (material.map && /leaf|leaves|grass|bush/i.test(material.name)) {
          material.alphaTest = 0.5;
          // Bløde bladkanter med kantudjævningen (MSAA) i stedet for trappetrin.
          material.alphaToCoverage = true;
          material.transparent = false;
          material.side = THREE.DoubleSide;
        }
        // Græssets tekstur er næsten hvid; farven giver det en sommergrøn tone som jorden.
        if (/grass/i.test(material.name)) material.color.set("#9db86a");
        parts.push({ geometry: mesh.geometry, material, matrix: mesh.matrixWorld.clone() });
      });
      const box = new THREE.Box3().setFromObject(gltf.scene);
      return { parts, height: box.max.y - box.min.y };
    });
    models.set(name, p);
  }
  return p;
}

/** Instanser af en model: én InstancedMesh pr. del (stamme, blade). */
export async function instances(group: THREE.Group, name: string, matrices: THREE.Matrix4[], shadows = true) {
  if (matrices.length === 0) return;
  const model = await loadModel(name);
  const m = new THREE.Matrix4();
  for (const part of model.parts) {
    const im = new THREE.InstancedMesh(part.geometry, part.material, matrices.length);
    matrices.forEach((matrix, i) => im.setMatrixAt(i, m.multiplyMatrices(matrix, part.matrix)));
    im.castShadow = shadows;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  }
}

const TREES = ["Pine_1", "Pine_3", "Pine_5", "Pine_1", "CommonTree_1", "Pine_3", "CommonTree_3"];
const ROCKS = ["Rock_Medium_1", "Rock_Medium_2", "Rock_Medium_3"];

/**
 * Træer og sten fra layoutet (samme pladser som kollisionen) samt græs og
 * buske, der kun er pynt. Modellerne hentes i baggrunden; gruppen fyldes,
 * når de er klar.
 */
export function createRealisticProps(zone: ZoneDef, layout: Prop[]): THREE.Group {
  const group = new THREE.Group();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  void (async () => {
    // Træer: samme højde som de gamle (ca. 6,5 m ved skala 1), lidt variation.
    const treeHeights = await Promise.all([...new Set(TREES)].map(async (n) => [n, (await loadModel(n)).height] as const));
    const heightOf = new Map(treeHeights);
    const byTree = new Map<string, THREE.Matrix4[]>();
    layout.forEach((p, i) => {
      if (p.kind !== "tree") return;
      const name = TREES[i % TREES.length]!;
      const s = (7 * p.scale) / heightOf.get(name)!;
      q.setFromAxisAngle(up, p.rotY);
      const list = byTree.get(name) ?? [];
      list.push(new THREE.Matrix4().compose(pos.set(p.x, p.y - 0.15, p.z), q, scl.setScalar(s)));
      byTree.set(name, list);
    });
    const byRock = new Map<string, THREE.Matrix4[]>();
    layout.forEach((p, i) => {
      if (p.kind !== "rock") return;
      const name = ROCKS[i % ROCKS.length]!;
      q.setFromEuler(new THREE.Euler(0, p.rotY, 0));
      const list = byRock.get(name) ?? [];
      // Stenmodellerne er ca. 2 m brede; de gamle sten var kugler med radius 0,8 m.
      list.push(new THREE.Matrix4().compose(pos.set(p.x, rockCenterY(p) - ROCK_RADIUS * p.scale * 0.6, p.z), q, scl.setScalar(p.scale * 0.95)));
      byRock.set(name, list);
    });
    await Promise.all([
      ...[...byTree].map(([name, list]) => instances(group, name, list)),
      ...[...byRock].map(([name, list]) => instances(group, name, list)),
    ]);
    await scatterGround(group, zone, layout);
  })();
  return group;
}

/** Græstotter og buske på flade, græsklædte steder (ikke inde i huse eller på mure). */
async function scatterGround(group: THREE.Group, zone: ZoneDef, layout: Prop[]) {
  const paving = villagePaving(layout);
  const blockers: Array<{ x: number; z: number; r: number }> = [];
  for (const p of layout) {
    if (p.kind === "village") {
      const f = pieceFootprint(p);
      if (f) blockers.push({ x: f.x, z: f.z, r: Math.hypot(f.halfX, f.halfZ) + 0.6 });
    } else if (p.kind === "block") blockers.push({ x: p.x, z: p.z, r: Math.hypot(p.sx, p.sz) / 2 + 0.4 });
    else if (p.kind === "tree") blockers.push({ x: p.x, z: p.z, r: 0.6 * p.scale });
    else if (p.kind === "rock") blockers.push({ x: p.x, z: p.z, r: ROCK_RADIUS * p.scale });
  }
  const rng = createRng(31);
  const grass: THREE.Matrix4[] = [];
  const wispy: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const reach = Math.min(zone.size / 2 - 4, 90);
  for (let i = 0; i < 9000; i++) {
    // Tættest nær midten (byen og omegnen), hvor man er mest.
    const r = reach * Math.sqrt(rng()) * (0.35 + 0.65 * rng());
    const a = rng() * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (blockers.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < b.r * b.r)) continue;
    if (pavingDistance(x, z, paving) < 0.4) continue;
    const y = zone.height(x, z);
    // Ikke på skrænter og klipper.
    const slope = Math.abs(zone.height(x + 1, z) - y) + Math.abs(zone.height(x, z + 1) - y);
    if (slope > 0.35 || y > 11) continue;
    q.setFromAxisAngle(up, rng() * Math.PI * 2);
    const s = 0.7 + rng() * 0.7;
    const m = new THREE.Matrix4().compose(pos.set(x, y - 0.03, z), q, scl.setScalar(s));
    const kind = rng();
    if (kind < 0.35) wispy.push(m);
    else grass.push(m);
  }
  // Totterne skaleres efter modellens egen højde: 25–45 cm.
  const fit = async (name: string, list: THREE.Matrix4[], height: number) => {
    const k = height / (await loadModel(name)).height;
    const s = new THREE.Matrix4().makeScale(k, k, k);
    for (const m of list) m.multiply(s);
    await instances(group, name, list, false);
  };
  await Promise.all([fit("Grass_Common_Short", grass, 0.3), fit("Grass_Wispy_Short", wispy, 0.35)]);
}

// ---------------------------------------------------------------- lys

let environment: Promise<THREE.Texture> | null = null;

/** HDRI-himlen (Poly Haven) som omgivende lys og refleksioner. */
export function loadEnvironment(renderer: THREE.WebGLRenderer): Promise<THREE.Texture> {
  environment ??= new HDRLoader().loadAsync(`${TEX}sky.hdr`).then((hdr) => {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose();
    pmrem.dispose();
    return env;
  });
  return environment;
}
