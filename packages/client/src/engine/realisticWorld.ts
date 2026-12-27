import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {
  DEFAULT_GATES,
  ROCK_RADIUS,
  RUINS_CENTER,
  buildHeightGrid,
  gateZone,
  pieceFootprint,
  rockCenterY,
  type Prop,
  type ZoneDef,
} from "@onlinerpg/shared";
import { isHouse } from "./realisticVillage";
import { PATH_WEAR, cacheCover, createBlockers, createCover, gridHeight, pathWear, smooth, type Cover, type WornSpot } from "./landCover";
import { PlantField } from "./plantField";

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

/** Steder, hvor jorden er trådt ned: monstrenes lejre, portene og ruinen. */
function wornSpots(zone: ZoneDef): WornSpot[] {
  return [
    ...zone.camps,
    ...DEFAULT_GATES.filter((g) => gateZone(g) === zone.id).map((g) => ({ x: g.x, z: g.z, radius: 6 })),
    { ...RUINS_CENTER, radius: 11 },
  ];
}

const covers = new WeakMap<Prop[], (x: number, z: number) => Cover>();
/** Landets dække uden slid langs stierne; jorden og planterne deler det. */
function groundCover(zone: ZoneDef, layout: Prop[], grid: Float32Array) {
  let cover = covers.get(layout);
  if (!cover) covers.set(layout, (cover = cacheCover(zone.size, createCover(gridHeight(grid, zone.size, zone.segments), layout, wornSpots(zone)))));
  return cover;
}

/** Græs, blomster, bregner og småsten på terrænet (kun pynt). */
export function createPlantField(zone: ZoneDef, layout: Prop[]): PlantField {
  const grid = buildHeightGrid(zone.size, zone.segments, zone.height);
  const cover = groundCover(zone, layout, grid);
  const paths = villagePaving(layout);
  const paving = (x: number, z: number) => pavingDistance(x, z, paths);
  return new PlantField({
    size: zone.size,
    height: gridHeight(grid, zone.size, zone.segments),
    cover: (x, z) => {
      const [meadow, shade, damp, bare] = cover(x, z);
      const wear = pathWear(paving(x, z));
      return [meadow * (1 - wear), shade, damp, Math.min(1, bare + wear)];
    },
    paving,
    blocked: createBlockers(layout),
  });
}

/**
 * Glat terræn fra samme højdegitter (og samme diagonal) som kollisionen.
 * Hvert hjørne får landets dække (landCover.ts: eng, skygge, fugt, bar jord);
 * shaderen blander græs, jord og klippe af det, hældningen og højden og bryder
 * overgangene med støj. Alt lægges på i verdenskoordinater.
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

  // Som egenskab pr. hjørne og ikke som tekstur: materialet bruger allerede 15 af de 16 teksturpladser.
  const coverAt = groundCover(zone, layout, grid);
  const cover = new Float32Array((n + 1) * (n + 1) * 4);
  for (let i = 0; i < (n + 1) * (n + 1); i++) cover.set(coverAt(positions[i * 3]!, positions[i * 3 + 2]!), i * 4);
  geo.setAttribute("cover", new THREE.BufferAttribute(cover, 4));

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
      .replace("void main() {", "attribute vec4 cover;\nvarying vec4 vCover;\nvarying vec3 vGroundPos;\nvarying vec3 vGroundUp;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCover = cover;\nvGroundUp = normal;\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `${Object.keys(tex)
          .map((k) => `uniform sampler2D t${k};`)
          .join("\n")}
varying vec4 vCover;
varying vec3 vGroundPos;
varying vec3 vGroundUp;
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
float groundHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float groundNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(groundHash(i), groundHash(i + vec2(1, 0)), f.x), mix(groundHash(i + vec2(0, 1)), groundHash(i + vec2(1, 1)), f.x), f.y);
}
float groundFbm(vec2 p) { return 0.53 * groundNoise(p) + 0.27 * groundNoise(p * 2.03 + 7.0) + 0.13 * groundNoise(p * 4.1 + 3.0) + 0.07 * groundNoise(p * 8.3); }
// Som layer, men med faste afledte, så den må bruges i en gren.
vec3 layerGrad(sampler2D t, vec2 p, vec2 dx, vec2 dy, float s) {
  return mix(textureGrad(t, p * s, dx * s, dy * s).rgb, textureGrad(t, p * s * 0.23 + 0.37, dx * s * 0.23, dy * s * 0.23).rgb, 0.35);
}
vec3 groundWeights(vec3 mask, vec3 albedoG, vec3 albedoD, vec3 albedoR) {
  // Højdeblanding: den lyse/høje del af et materiale vinder i overgangen (skarpere, mere naturlige kanter).
  vec3 w = mask + vec3(dot(albedoG, vec3(0.33)), dot(albedoD, vec3(0.33)), dot(albedoR, vec3(0.33))) * 0.35;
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
float slope = 1.0 - normalize(vGroundUp).y;
// Langsom variation (ca. 11 m) og brud i overgangene (ca. 2 m).
float broad = groundFbm(gp * 0.09);
float fine = groundFbm(gp * 0.55 + 4.0);
float paveDist = pavingDistance(gp);
float bare = vCover.w + ${PATH_WEAR.amount.toFixed(2)} * (1.0 - smoothstep(${PATH_WEAR.from.toFixed(2)}, ${PATH_WEAR.to.toFixed(2)}, paveDist));
// Klippe på skrænter og højt oppe; jord, hvor der er slidt, og lidt under træerne.
float rockMask = max(smoothstep(0.2, 0.34, slope + (fine - 0.5) * 0.16), smoothstep(13.0, 19.0, vGroundPos.y + (broad - 0.5) * 9.0));
float dirtMask = (1.0 - rockMask) * clamp(smoothstep(0.35, 0.75, bare + (fine - 0.5) * 0.5) + vCover.y * 0.45, 0.0, 1.0);
// Klippens billede projiceres fra siden, hvor den er stejl; ellers trækkes det ud i striber.
float steep = smoothstep(0.12, 0.4, slope);
vec2 sideX = vGroundPos.zy * vec2(1.0, -1.0);
vec2 sideZ = vGroundPos.xy * vec2(1.0, -1.0);
vec2 sideXdx = dFdx(sideX); vec2 sideXdy = dFdy(sideX);
vec2 sideZdx = dFdx(sideZ); vec2 sideZdy = dFdy(sideZ);
if (steep > 0.01) {
  vec2 side = abs(normalize(vGroundUp).xz) + 1e-3;
  rD = mix(rD, (layerGrad(trockD, sideX, sideXdx, sideXdy, 0.09) * side.x + layerGrad(trockD, sideZ, sideZdx, sideZdy, 0.09) * side.y) / (side.x + side.y), steep);
}
vec3 gw = groundWeights(vec3(1.0 - rockMask - dirtMask, dirtMask, rockMask), gD, dD, rD);
// Græsset er gulere i engene, mørkere i det fugtige; skovbunden er mørk, og klippen har mos.
vec3 tone = mix(vec3(0.86, 0.98, 0.72), vec3(1.18, 1.1, 0.82), smoothstep(0.3, 0.7, broad));
tone = mix(tone, vec3(1.24, 1.14, 0.66), vCover.x * 0.55);
gD *= mix(tone, vec3(0.72, 0.9, 0.62), vCover.z * 0.45);
dD *= mix(vec3(0.82, 0.88, 0.8), vec3(0.5, 0.54, 0.42), vCover.y);
rD *= 0.78 + 0.5 * broad;
rD = mix(rD, gD * 0.8, 0.8 * smoothstep(0.5, 0.68, fine) * (1.0 - smoothstep(0.3, 0.5, slope)) * (1.0 - smoothstep(14.0, 22.0, vGroundPos.y)));
// Brosten: stenene (de lyse dele) går lidt ud over kanten, fugerne bliver til jord.
vec2 cp = gp * 0.42;
vec3 cD = texture2D(tcobbleD, cp).rgb;
// Mørkere og pletvis snavset, så pladsen ikke ligner et nyt gulv.
cD *= vec3(0.62, 0.6, 0.56) * (0.8 + 0.4 * texture2D(tdirtD, gp * 0.04).g);
float cobble = 1.0 - smoothstep(-0.5, 0.25, paveDist - (dot(cD, vec3(0.33)) - 0.35) * 1.6 + (dot(dD, vec3(0.33)) - 0.3) * 0.8);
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
  material.customProgramCacheKey = () => "realistic-terrain-cover";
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

const ROCKS = ["Rock_Medium_1", "Rock_Medium_2", "Rock_Medium_3"];

/**
 * Sten fra layoutet (samme pladser som kollisionen). Træer og planter står i
 * deres egne felter (treeField.ts, plantField.ts). Modellerne hentes i
 * baggrunden; gruppen fyldes, når de er klar.
 */
export function createRealisticProps(layout: Prop[]): THREE.Group {
  const group = new THREE.Group();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  void (async () => {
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
      ...[...byRock].map(([name, list]) => instances(group, name, list)),
    ]);
  })();
  return group;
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
