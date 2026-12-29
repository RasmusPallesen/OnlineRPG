import * as THREE from "three";
import { retry } from "./retry";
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
import { groundMesh, type GroundRecipe } from "./groundLayers";
import { PlantField } from "./plantField";
import { GRASS_SEASON_GLSL, LITTER_GLSL, groundUniforms } from "./season";

/**
 * Den realistiske prøve af Lindevang: terræn med fotoskannede jordmaterialer
 * (Poly Haven), glatte træer, sten og græstotter (Quaternius' Stylized Nature
 * MegaKit) og lys fra en HDRI-himmel. Alt er CC0; se scripts/realistic-assets.ts.
 */

const NATURE = `${import.meta.env.BASE_URL}models/realistic/nature/`;

const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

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

  const coverAt = groundCover(zone, layout, grid);
  const cover = new Float32Array((n + 1) * (n + 1) * 4);
  for (let i = 0; i < (n + 1) * (n + 1); i++) cover.set(coverAt(positions[i * 3]!, positions[i * 3 + 2]!), i * 4);
  geo.setAttribute("cover", new THREE.BufferAttribute(cover, 4));

  return groundMesh(geo, meadowGround(villagePaving(layout)));
}

/** Lindevangs jord: græs, slidt jord, skovbund, klippe og brosten efter landets dække (landCover.ts). */
function meadowGround(paths: Array<[number, number, number, number]>): GroundRecipe {
  return {
    key: "meadow",
    attribute: { name: "cover", type: "vec4" },
    uniforms: {
      uPaths: { value: Array.from({ length: MAX_PATHS }, (_, i) => new THREE.Vector4(...(paths[i] ?? [0, 0, 0, 0]))) },
      uPathCount: { value: paths.length },
      ...groundUniforms,
    },
    header: `${GRASS_SEASON_GLSL}${LITTER_GLSL}
uniform vec3 uSeasonForest;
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
`,
    surface: `
float slope = 1.0 - up.y;
// Langsom variation (ca. 11 m) og brud i overgangene (ca. 2 m).
float broad = groundFbm(gp * 0.09);
float fine = groundFbm(gp * 0.55 + 4.0);
// Små flosser (20-40 cm), så kanten mellem græs og jord ikke følger terrænets trekanter.
float frayed = groundNoise(gp * 2.7) * 0.6 + groundNoise(gp * 6.1 + 5.0) * 0.4 - 0.5;
float paveDist = pavingDistance(gp);
float bare = vCover.w + ${PATH_WEAR.amount.toFixed(2)} * (1.0 - smoothstep(${PATH_WEAR.from.toFixed(2)}, ${PATH_WEAR.to.toFixed(2)}, paveDist));
// Klippe på skrænter og højt oppe; jord, hvor der er slidt; skovbund under træerne; brosten i landsbyen.
float cobble = 1.0 - smoothstep(-0.45, 0.3, paveDist + (fine - 0.5) * 0.5);
float rock = (1.0 - cobble) * max(smoothstep(0.2, 0.34, slope + (fine - 0.5) * 0.16), smoothstep(13.0, 19.0, p.y + (broad - 0.5) * 9.0));
float open = 1.0 - rock - cobble;
float dirt = open * smoothstep(0.2, 0.9, bare + (fine - 0.5) * 0.7 + frayed * 0.55);
float forest = (open - dirt) * smoothstep(0.2, 0.9, vCover.y + (fine - 0.5) * 0.7 + frayed * 0.4);
// Jord, der er slæbt ind på brostenene i pletter; den fylder fugerne først og bryder mønsteret.
float soiled = cobble <= 0.0 ? 0.0 : cobble * 0.5 * smoothstep(0.5, 0.78, groundFbm(gp * 0.33 + 21.0) + frayed * 0.25);
float w[5] = float[5](open - dirt - forest, dirt + soiled, rock, cobble - soiled, forest);

const float GRASS = 0.26, DIRT = 0.5, ROCK = 0.09, COBBLE = 0.42, FOREST = 0.4;
vec3 side = rockSides(up);
vec4 cG = vec4(0.0), cD = vec4(0.0), cR = vec4(0.0), cC = vec4(0.0), cF = vec4(0.0);
if (w[0] > 0.0 || w[2] > 0.0) cG = groundColor(L_GRASS, gp * GRASS, dx.xz * GRASS, dy.xz * GRASS, far);
if (w[1] > 0.0) cD = groundColor(L_DIRT, gp * DIRT, dx.xz * DIRT, dy.xz * DIRT, far);
if (w[2] > 0.0) cR = rockColor(p, dx, dy, side, ROCK, far);
if (w[3] > 0.0) cC = textureGrad(tGroundColor, vec3(gp * COBBLE, L_COBBLE), dx.xz * COBBLE, dy.xz * COBBLE);
if (w[4] > 0.0) cF = groundColor(L_FOREST, gp * FOREST, dx.xz * FOREST, dy.xz * FOREST, far);
groundBlend(w, float[5](cG.a, cD.a, cR.a, cC.a, cF.a));

// Græsset er gulere i engene, mørkere i det fugtige; skovbunden er mørk, og klippen har mos.
vec3 tone = mix(vec3(0.86, 0.98, 0.72), vec3(1.18, 1.1, 0.82), smoothstep(0.3, 0.7, broad));
tone = mix(tone, vec3(1.24, 1.14, 0.66), vCover.x * 0.55);
cG.rgb *= vec3(0.95, 1.06, 0.82) * mix(tone, vec3(0.72, 0.9, 0.62), vCover.z * 0.45);
cG.rgb = grassSeason(cG.rgb, fine);
cD.rgb *= mix(vec3(0.72, 0.68, 0.56), vec3(0.56, 0.52, 0.38), vCover.y) * (0.8 + 0.4 * broad);
cF.rgb *= uSeasonForest * vec3(0.34, 0.38, 0.23) * (0.8 + 0.5 * broad);
cR.rgb *= 0.78 + 0.5 * broad;
cR.rgb = mix(cR.rgb, cG.rgb * 0.8, 0.8 * smoothstep(0.5, 0.68, fine) * (1.0 - smoothstep(0.3, 0.5, slope)) * (1.0 - smoothstep(14.0, 22.0, p.y)));
// Mørkere og pletvis snavset, så pladsen ikke ligner et nyt gulv; fugerne er fulde af jord.
if (w[3] > 0.0) cC.rgb *= mix(vec3(0.5, 0.5, 0.49), vec3(0.72, 0.68, 0.6), smoothstep(0.3, 0.7, groundFbm(gp * 0.21 + 9.0))) * (0.75 + 0.5 * broad) * mix(vec3(0.7, 0.65, 0.56), vec3(1.0), smoothstep(0.1, 0.4, cC.a));
g.color = cG.rgb * w[0] + cD.rgb * w[1] + cR.rgb * w[2] + cC.rgb * w[3] + cF.rgb * w[4];

const vec3 X = vec3(1.0, 0.0, 0.0), Z = vec3(0.0, 0.0, 1.0);
groundDetail(g, L_GRASS, gp * GRASS, dx.xz * GRASS, dy.xz * GRASS, X, Z, w[0]);
groundDetail(g, L_DIRT, gp * DIRT, dx.xz * DIRT, dy.xz * DIRT, X, Z, w[1]);
rockDetail(g, p, dx, dy, side, ROCK, w[2]);
groundDetail(g, L_COBBLE, gp * COBBLE, dx.xz * COBBLE, dy.xz * COBBLE, X, Z, w[3]);
groundDetail(g, L_FOREST, gp * FOREST, dx.xz * FOREST, dy.xz * FOREST, X, Z, w[4]);
fallenLeaves(g, gp, smoothstep(0.05, 0.55, vCover.y + frayed * 0.12) * (1.0 - 0.8 * max(cobble, w[2])), length(cameraPosition - p));
// Trådt væk på pladsen og stierne og tyndere under træerne.
snowHold = (1.0 - 0.5 * cobble) * (1.0 - 0.25 * vCover.y);`,
    // Brosten holder på vandet; i slidt jord står det kun i de dybeste huller, og i græsset siver det ned.
    holds: "0.85 * w[0] + 0.62 * w[1] + w[3] + 0.6 * w[2] + 0.45 * w[4]",
  };
}

// ---------------------------------------------------------------- natur

export interface Model {
  parts: Array<{ name: string; geometry: THREE.BufferGeometry; material: THREE.Material; matrix: THREE.Matrix4 }>;
  height: number;
}

const models = new Map<string, Promise<Model>>();
export function loadModel(name: string): Promise<Model> {
  let p = models.get(name);
  if (!p) {
    p = retry(() => gltfLoader.loadAsync(`${NATURE}${name}.glb`)).then((gltf) => {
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
        parts.push({ name: mesh.name, geometry: mesh.geometry, material, matrix: mesh.matrixWorld.clone() });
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
  environment ??= new HDRLoader().loadAsync(`${import.meta.env.BASE_URL}textures/realistic/sky.hdr`).then((hdr) => {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose();
    pmrem.dispose();
    return env;
  });
  return environment;
}
