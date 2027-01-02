import * as THREE from "three";
import { CATACOMB_STAIR, FLODDAL, FloddalPlan, MONASTERY, monasteryPoint, townPoint } from "@onlinerpg/shared";
import { PAVING_HALF, PAVING_REACH, pavingTexture } from "./floddalPaving";
import { groundMesh, type GroundRecipe } from "./groundLayers";
import type { Land } from "./land";
import { GRASS_SEASON_GLSL, LITTER_GLSL, cropUniforms, groundUniforms } from "./season";
import { GRID, ValleyMaps, buildPatch, type LandPatch } from "./valleyMaps";

/**
 * Dalens terræn. Landet er delt i kvadrater, der deles i fire, jo tættere kameraet er på: tæt på er der 2 m mellem
 * punkterne (præcis som kollisionen), længst væk 32 m. Alle stykker har lige mange trekanter. Under hver kant hænger
 * et skørt, så man ikke ser sprækker mellem fine og grove stykker.
 */

/** Så langt ude (m) er skoven kun en farve og en ujævnhed på jorden (valleyForest.ts tegner træerne indenfor). */
export const FOREST_REACH = 820;
const ROOT = 1024;
/** Et stykke deles, når kameraet er tættere på end dets side ganget med dette. */
const SPLIT = 1.25;
const MAX_NODES = 320;

const ROW = GRID + 1;
const RIM: number[] = [];
for (let i = 0; i < GRID; i++) RIM.push(i);
for (let j = 0; j < GRID; j++) RIM.push(j * ROW + GRID);
for (let i = GRID; i > 0; i--) RIM.push(GRID * ROW + i);
for (let j = GRID; j > 0; j--) RIM.push(j * ROW);

let sharedIndex: THREE.BufferAttribute | null = null;
function gridIndex(): THREE.BufferAttribute {
  if (sharedIndex) return sharedIndex;
  const index: number[] = [];
  for (let j = 0; j < GRID; j++)
    for (let i = 0; i < GRID; i++) {
      const a = j * ROW + i;
      // Samme diagonal som Rapiers heightfield.
      index.push(a, a + ROW, a + 1, a + 1, a + ROW, a + ROW + 1);
    }
  RIM.forEach((top, i) => {
    const next = RIM[(i + 1) % RIM.length]!;
    const low = ROW * ROW + i;
    const lowNext = ROW * ROW + ((i + 1) % RIM.length);
    index.push(top, next, low, next, lowNext, low);
  });
  return (sharedIndex = new THREE.BufferAttribute(new Uint16Array(index), 1));
}

function toGeometry(p: LandPatch): THREE.BufferGeometry {
  const cell = p.size / GRID;
  const n = ROW * ROW + RIM.length;
  const position = new Float32Array(n * 3);
  for (let j = 0; j < ROW; j++) for (let i = 0; i < ROW; i++) position.set([p.x + i * cell, p.height[j * ROW + i]!, p.z + j * cell], (j * ROW + i) * 3);
  const extend = (from: Float32Array, size: number) => {
    const out = new Float32Array(n * size);
    out.set(from);
    RIM.forEach((r, i) => out.set(from.subarray(r * size, (r + 1) * size), (ROW * ROW + i) * size));
    return new THREE.BufferAttribute(out, size);
  };
  RIM.forEach((r, i) => position.set([position[r * 3]!, position[r * 3 + 1]! - cell * 1.6, position[r * 3 + 2]!], (ROW * ROW + i) * 3));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setAttribute("normal", extend(p.normal, 3));
  g.setAttribute("cover", extend(p.cover, 4));
  g.setAttribute("mask", extend(p.mask, 4));
  g.setAttribute("tint", extend(p.tint, 3));
  g.setAttribute("town", extend(p.town, 4));
  g.setIndex(gridIndex());
  g.computeBoundingSphere();
  g.boundingSphere!.radius += 12;
  return g;
}

/** Retningen væk fra floden: markernes furer ligger på tværs af den. */
const AWAY = (() => {
  const p = townPoint(0, 1);
  return new THREE.Vector2(p.x - FLODDAL.x, p.z - FLODDAL.z);
})();

/** Laves, når dalen tegnes første gang. */
const paving: { value: THREE.Texture | null } = { value: null };

/** Midten af trappehullet i klosterets søndre korsarm. */
const stair = monasteryPoint((CATACOMB_STAIR.e0 + CATACOMB_STAIR.e1) / 2, (CATACOMB_STAIR.n0 + CATACOMB_STAIR.n1) / 2);

/**
 * Det, der kun findes i Ravneskoven (6.196): Skovvejen med to hjulspor og stranden. `road` sætter afstanden til vejen,
 * før lagene regnes, og `after` lægger hjulsporene og sandet oven på dem.
 */
const RAVEN = {
  road: `
// Kanten er trådt ud og groet ind igen, så den aldrig er en streg.
paved = vec2(${PAVING_REACH.toFixed(1)}, vTown.y < 8.5 ? vTown.y + (broad - 0.5) * 1.5 + (fine - 0.5) * 1.1 + frayed * 0.5 : vTown.y);
float lane = vTown.w;
float rut = gravelHere(vTown.y + 0.3) * (1.0 - smoothstep(0.12, 0.42, abs(abs(lane + (groundNoise(gp * 0.16) - 0.5) * 0.5) - 0.86)));
float sand = 1.0 - smoothstep(-0.9, 0.9, vTown.x + (fine - 0.5) * 2.2 + frayed * 0.7);`,
  after: `
if (gravel > 0.0) {
  // Kørebanen er lys, fasttrådt jord; hjulsporene er mørke og glatte, og der står lidt vand i de dybeste.
  float packed = gravel * w[1];
  g.color = mix(g.color, g.color * vec3(1.02, 0.86, 0.66) + vec3(0.016, 0.011, 0.006), packed * (0.75 + 0.25 * broad));
  g.color *= 1.0 - 0.42 * rut * packed;
  g.color *= 1.0 - 0.16 * packed * smoothstep(0.35, 0.0, abs(lane)) * smoothstep(0.3, 0.6, fine);
  float pool = rut * packed * smoothstep(0.6, 0.72, groundNoise(gp * 0.23 + 40.0));
  g.color *= mix(vec3(1.0), vec3(0.55, 0.52, 0.5), pool);
  g.rough = mix(mix(g.rough, 0.8, rut * packed), 0.2, pool);
  if (reach < 90.0) {
    // Sporene er trykket ned: normalen vippes på tværs af vejen.
    vec2 ex = dFdx(gp), ey = dFdy(gp);
    float det = ex.x * ey.y - ex.y * ey.x;
    vec2 across = abs(det) > 1e-9 ? vec2(dFdx(lane) * ey.y - dFdy(lane) * ex.y, dFdy(lane) * ex.x - dFdx(lane) * ey.x) / det : vec2(0.0);
    float q = (abs(lane) - 0.86) / 0.3;
    g.bend.xz -= normalize(across + 1e-5) * sign(lane) * q * exp(-q * q) * 0.85 * packed * (1.0 - pool);
  }
}
if (sand > 0.0) {
  vec2 blown = gp * vec2(0.9, 2.6) + (groundNoise(gp * 0.35) - 0.5) * 2.4;
  float ripple = sin(blown.y * 6.0) * smoothstep(0.4, 0.65, broad + 0.25 * fine) * (1.0 - smoothstep(10.0, 45.0, reach));
  float grain = groundNoise(gp * 41.0) * (1.0 - smoothstep(4.0, 22.0, reach));
  vec3 dune = mix(vec3(0.27, 0.205, 0.125), vec3(0.385, 0.305, 0.195), smoothstep(0.25, 0.75, broad)) * (0.9 + 0.14 * fine + 0.1 * grain + 0.05 * ripple);
  // Tangranden og knuste skaller, hvor de højeste bølger slap.
  float wrack = smoothstep(0.11, 0.0, abs(p.y - 0.72 - (broad - 0.5) * 0.5)) * smoothstep(0.45, 0.62, groundNoise(gp * 1.7) * 0.6 + groundNoise(gp * 5.3) * 0.4);
  dune = mix(dune, vec3(0.06, 0.05, 0.03), 0.75 * wrack);
  dune = mix(dune, vec3(0.62, 0.58, 0.5), step(0.986, groundNoise(gp * 13.0)) * (1.0 - smoothstep(6.0, 20.0, reach)) * (1.0 - wrack));
  g.color = mix(g.color, dune, sand);
  g.bend = mix(g.bend, vec3(0.0, 0.0, -0.1 * cos(blown.y * 6.0) * smoothstep(0.4, 0.65, broad + 0.25 * fine) * (1.0 - smoothstep(8.0, 30.0, reach))), sand);
  g.rough = mix(g.rough, 0.95, sand);
  g.ao = mix(g.ao, 1.0, sand);
  soaked = mix(soaked, 1.0 - smoothstep(0.24, 0.52, p.y + (broad - 0.5) * 0.16), sand);
}`,
};

const recipe = (land: Land): GroundRecipe => ({
  // Klippens højder står i shaderen, så hvert land har sin egen.
  key: land.id,
  attribute: { name: "cover", type: "vec4" },
  extra: [{ name: "mask", type: "vec4" }, { name: "tint", type: "vec3" }, { name: "town", type: "vec4" }],
  uniforms: { uTown: { value: new THREE.Vector4(FLODDAL.x, FLODDAL.z, AWAY.x, AWAY.y) }, tPaving: paving, ...groundUniforms, ...cropUniforms },
  // Den fjerne skov har ingen træer: jorden hæves til kronernes højde.
  vertex: `transformed.y += mask.x * 9.0 * smoothstep(${(FOREST_REACH * 0.8).toFixed(1)}, ${FOREST_REACH.toFixed(1)}, distance(cameraPosition.xz, world.xz));`,
  header: `${GRASS_SEASON_GLSL}${LITTER_GLSL}
uniform vec3 uSeasonForest;
uniform vec4 uCropYear;
uniform vec2 uCropOther;
uniform vec3 uSeasonCanopy;
uniform vec4 uTown;
uniform sampler2D tPaving;
float gravelHere(float edge) { return 1.0 - smoothstep(-0.3, 0.3, edge); }
const vec2 STAIR_AT = vec2(${stair.x.toFixed(3)}, ${stair.z.toFixed(3)});
const vec2 STAIR_HALF = vec2(${((CATACOMB_STAIR.e1 - CATACOMB_STAIR.e0) / 2).toFixed(3)}, ${((CATACOMB_STAIR.n1 - CATACOMB_STAIR.n0) / 2).toFixed(3)});
const mat2 STAIR_TURN = mat2(${[-Math.cos(MONASTERY.turn), Math.sin(MONASTERY.turn), Math.sin(MONASTERY.turn), Math.cos(MONASTERY.turn)].map((v) => v.toFixed(6)).join(", ")});`,
  surface: `
// Hullet til trappen under klosteret. Gitteret er for groft til at have det selv.
if (distance(p.xz, STAIR_AT) < 6.0) {
  vec2 hole = abs(STAIR_TURN * (p.xz - STAIR_AT));
  if (hole.x < STAIR_HALF.x && hole.y < STAIR_HALF.y) discard;
}
float slope = 1.0 - up.y;
float reach = length(cameraPosition - p);
float broad = groundFbm(gp * 0.07);
float fine = groundFbm(gp * 0.55 + 4.0);
float frayed = groundNoise(gp * 2.7) * 0.6 + groundNoise(gp * 6.1 + 5.0) * 0.4 - 0.5;
// Brosten på torvet og i de store gader; grus i sidegaderne, på markvejene og på hovedvejen lige uden for byen.
vec2 onMap = (gp - uTown.xy) / ${(PAVING_HALF * 2).toFixed(1)} + 0.5;
vec2 paved = all(greaterThan(onMap, vec2(0.002))) && all(lessThan(onMap, vec2(0.998))) ? (textureLod(tPaving, onMap, 0.0).rg * 2.0 - 1.0) * ${PAVING_REACH.toFixed(1)} : vec2(${PAVING_REACH.toFixed(1)});
${land.id === "raven" ? RAVEN.road : ""}
float cobble = 1.0 - smoothstep(-0.18, 0.2, paved.x + (fine - 0.5) * 0.5 + frayed * 0.25);
float gravel = (1.0 - cobble) * (1.0 - smoothstep(-0.45, 0.45, paved.y + (fine - 0.5) * 0.9 + frayed * 0.5));
// Markerne: muld i furer på tværs af floden. Korn lader lidt af det grønne komme igennem.
float tilled = 1.0 - smoothstep(-0.5, 0.45, vTown.z + (fine - 0.5) * 0.8);
float crop = ${land.id === "raven" ? "0.0" : "floor(vTown.w + 0.5)"};
// Hvor nypløjet marken er: kornet følger året, kål- og stubmarken har deres egen gang, og den sidste er altid pløjet.
float bareSoil = crop > 3.5 ? 1.0 : crop > 2.5 ? 1.0 - uCropOther.y : crop > 1.5 ? 0.0 : uCropYear.w;
float row = dot(gp - uTown.xy, uTown.zw) / ${FloddalPlan.ROW.toFixed(2)};
float ridge = 0.5 + 0.5 * cos(row * 6.28318 + (groundNoise(gp * 0.8) - 0.5) * 0.35);
float furrow = tilled * mix(crop > 2.5 ? 0.3 : crop > 1.5 ? 0.75 : 0.35, 1.0, bareSoil) * (1.0 - smoothstep(14.0, 60.0, reach));
// Flodens og søens bund er grus og sten; klippe på skrænter og højt oppe mod højlandet.
float bed = 1.0 - smoothstep(-0.6, 0.5, vMask.z + (fine - 0.5) * 0.9);
float crag = smoothstep(0.15, 0.29, slope + (fine - 0.5) * 0.12) + smoothstep(${land.crag[0].toFixed(1)}, ${land.crag[1].toFixed(1)}, p.y + (broad - 0.5) * 120.0) * smoothstep(0.42, 0.6, broad + frayed * 0.2);
float rock = (1.0 - cobble) * clamp(max(crag, bed * smoothstep(0.42, 0.62, fine + frayed * 0.25)), 0.0, 1.0);
float open = 1.0 - rock - cobble;
float dirt = open * max(max(gravel, tilled * (crop < 1.5 ? mix(0.72, 1.0, bareSoil) : 1.0)), smoothstep(0.2, 0.9, vCover.w * (1.0 - 0.8 * smoothstep(-2.0, 1.0, -min(paved.x, paved.y))) + (fine - 0.5) * 0.7 + frayed * 0.55));
float forest = (open - dirt) * smoothstep(0.2, 0.85, vCover.y + (fine - 0.5) * 0.6 + frayed * 0.4);
float soiled = cobble <= 0.0 ? 0.0 : cobble * 0.3 * smoothstep(0.48, 0.76, groundFbm(gp * 0.33 + 21.0) + frayed * 0.25);
float w[5] = float[5](open - dirt - forest, dirt + soiled, rock, cobble - soiled, forest);

const float GRASS = 0.26, DIRT = 0.5, ROCK = 0.09, COBBLE = 0.42, FOREST = 0.4, GRAVEL = 0.44;
vec3 side = rockSides(up);
vec4 cG = vec4(0.0), cD = vec4(0.0), cR = vec4(0.0), cC = vec4(0.0), cF = vec4(0.0);
if (w[0] > 0.0 || w[2] > 0.0) cG = groundColor(L_GRASS, gp * GRASS, dx.xz * GRASS, dy.xz * GRASS, far);
if (w[1] > 0.0) {
  cD = groundColor(L_DIRT, gp * DIRT, dx.xz * DIRT, dy.xz * DIRT, far);
  cD.a = mix(cD.a, ridge, furrow * 0.8);
  if (gravel > 0.0) {
    vec4 cS = groundColor(L_GRAVEL, gp * GRAVEL, dx.xz * GRAVEL, dy.xz * GRAVEL, far);
    // Hjulsporene er kørt fri for de største sten.
    cS.rgb *= vec3(0.82, 0.78, 0.7) * (0.82 + 0.3 * broad) * mix(0.8, 1.0, ${land.id === "raven" ? "1.0" : "smoothstep(0.1, 0.5, abs(paved.y + 0.75))"});
    cD = mix(cD / vec4(vec3(0.62), 1.0), cS, smoothstep(0.25, 0.75, gravel + (cS.a - 0.5) * 0.5));
    cD.rgb *= mix(vec3(0.62), vec3(1.0), gravel);
  }
}
if (w[2] > 0.0) cR = rockColor(p, dx, dy, side, ROCK, far);
if (w[3] > 0.0) cC = textureGrad(tGroundColor, vec3(gp * COBBLE, L_COBBLE), dx.xz * COBBLE, dy.xz * COBBLE);
if (w[4] > 0.0) cF = groundColor(L_FOREST, gp * FOREST, dx.xz * FOREST, dy.xz * FOREST, far);
groundBlend(w, float[5](cG.a, cD.a, cR.a, cC.a, cF.a));

// Farvemasken (kulør og lyshed over store flader) og en finere variation oven i.
vec3 mask = mix(vTint, vec3(1.0), vMask.w * mix(1.0, 0.35, uCropYear.y * (1.0 - uCropYear.w))) * (0.86 + 0.28 * broad);
vec3 tone = mix(vec3(0.84, 0.98, 0.7), vec3(1.16, 1.08, 0.8), smoothstep(0.3, 0.7, fine));
tone = mix(tone, vec3(1.18, 1.12, 0.66), vCover.x * 0.5);
cG.rgb *= vec3(1.0, 1.22, 0.78) * mix(tone, vec3(0.72, 0.94, 0.6), vCover.z * 0.4) * mask;
cG.rgb = grassSeason(cG.rgb, fine);
cD.rgb *= mix(mix(vec3(0.74, 0.69, 0.56), vec3(0.52, 0.48, 0.36), max(vCover.y, bed)), vec3(1.0), gravel) * (0.8 + 0.4 * broad);
if (tilled > 0.0) {
  vec3 soil = mix(crop > 2.5 ? vec3(1.3, 1.08, 0.68) : vec3(0.72, 0.6, 0.47), vec3(0.74, 0.5, 0.32), bareSoil);
  cD.rgb *= mix(vec3(1.0), soil * mix(1.0, 0.55 + 0.75 * ridge, furrow), tilled);
  // Set på afstand dækker aksene jorden mellem rækkerne.
  if (crop < 1.5) {
    vec3 ears = mix(vec3(0.085, 0.15, 0.03), crop > 0.5 ? vec3(0.3, 0.235, 0.09) : vec3(0.29, 0.185, 0.05), uCropYear.y);
    // Stubbe er blege, og jorden ses imellem dem.
    ears = mix(ears, vec3(0.27, 0.205, 0.095), uCropYear.z);
    float full = min(1.0, uCropYear.x * 2.2) * (1.0 - bareSoil) * mix(1.0, 0.7, uCropYear.z);
    cD.rgb = mix(cD.rgb, ears * (0.75 + 0.5 * fine), full * tilled * 0.8 * smoothstep(12.0, 45.0, reach));
  }
}
cF.rgb *= uSeasonForest * vec3(0.36, 0.38, 0.23) * (0.75 + 0.55 * broad) * mix(vec3(1.0), mask, 0.5);
cR.rgb *= (0.76 + 0.5 * broad) * mix(vec3(1.0), vec3(0.6, 0.62, 0.56), bed);
// Mos og græs på klippens flade steder.
cR.rgb = mix(cR.rgb, cG.rgb * 0.8, 0.85 * smoothstep(0.46, 0.64, fine) * (1.0 - smoothstep(0.3, 0.52, slope)) * (1.0 - bed));
if (w[3] > 0.0) cC.rgb *= mix(vec3(0.5, 0.5, 0.49), vec3(0.72, 0.68, 0.6), smoothstep(0.3, 0.7, groundFbm(gp * 0.21 + 9.0))) * (0.75 + 0.5 * broad) * mix(vec3(0.7, 0.65, 0.56), vec3(1.0), smoothstep(0.1, 0.4, cC.a));
// Bredden er mørk og blank af vand et stykke op, ujævnt som bølgerne når.
float soaked = 1.0 - smoothstep(0.15, 1.25, vMask.z + (fine - 0.5) * 1.3 + frayed * 0.4);
g.color = cG.rgb * w[0] + cD.rgb * w[1] + cR.rgb * w[2] + cC.rgb * w[3] + cF.rgb * w[4];

const vec3 X = vec3(1.0, 0.0, 0.0), Z = vec3(0.0, 0.0, 1.0);
// Langt væk kan teksturens små ujævnheder ikke ses; dér koster de kun tid.
if (reach < 260.0) {
  groundDetail(g, L_GRASS, gp * GRASS, dx.xz * GRASS, dy.xz * GRASS, X, Z, w[0]);
  groundDetail(g, L_DIRT, gp * DIRT, dx.xz * DIRT, dy.xz * DIRT, X, Z, w[1] * (1.0 - gravel));
  groundDetail(g, L_GRAVEL, gp * GRAVEL, dx.xz * GRAVEL, dy.xz * GRAVEL, X, Z, w[1] * gravel);
  g.bend.xz += uTown.zw * sin(row * 6.28318) * furrow * 0.62 * w[1];
  rockDetail(g, p, dx, dy, side, ROCK, w[2]);
  groundDetail(g, L_COBBLE, gp * COBBLE, dx.xz * COBBLE, dy.xz * COBBLE, X, Z, w[3]);
  groundDetail(g, L_FOREST, gp * FOREST, dx.xz * FOREST, dy.xz * FOREST, X, Z, w[4]);
} else {
  g.rough = 0.95;
  g.ao = 0.9;
}
${land.id === "raven" ? RAVEN.after : ""}
fallenLeaves(g, gp, smoothstep(0.02, 0.4, vCover.y + frayed * 0.12) * (1.0 - bed)${land.id === "raven" ? " * (1.0 - sand)" : ""} * (1.0 - tilled) * (1.0 - 0.75 * gravel) * (1.0 - 0.8 * max(cobble, w[2])), reach);
g.color *= mix(vec3(1.0), vec3(0.5, 0.48, 0.45), soaked);
g.rough = mix(g.rough, 0.42, soaked * 0.75);
// Trådt og kørt væk på gader og stier, tyndere under træerne og væk, hvor vandet når op.
snowHold = (1.0 - 0.5 * cobble) * (1.0 - 0.45 * gravel) * (1.0 - 0.25 * vCover.y) * (1.0 - 0.9 * soaked);
// Den fjerne skovs kroner: mørke pletter i flere størrelser.
float canopy = vMask.x * smoothstep(${(FOREST_REACH * 0.72).toFixed(1)}, ${(FOREST_REACH * 0.98).toFixed(1)}, reach);
if (canopy > 0.0) {
  float crowns = groundNoise(gp * 0.12) * 0.6 + groundNoise(gp * 0.035 + 3.0) * 0.4;
  g.color = mix(g.color, uSeasonCanopy * mask * (0.45 + 1.1 * crowns), min(1.0, canopy * 1.3));
  g.bend *= 1.0 - canopy;
}`,
  holds: "0.85 * w[0] + 0.62 * w[1] + w[3] + 0.6 * w[2] + 0.45 * w[4]",
});

interface Node {
  x: number;
  z: number;
  size: number;
  key: string;
  mesh: THREE.Mesh | null;
  used: number;
}

export class ValleyTerrain {
  readonly object = new THREE.Group();
  private readonly nodes = new Map<string, Node>();
  private readonly roots: Node[] = [];
  private work: { node: Node; steps: Generator<void, LandPatch> } | null = null;
  private readonly wanted: Array<{ node: Node; d: number }> = [];
  private material: THREE.Material | null = null;
  private frame = 0;
  private readonly recipe: GroundRecipe;

  constructor(private readonly maps: ValleyMaps) {
    this.object.name = "valley-terrain";
    paving.value ??= pavingTexture();
    this.recipe = recipe(maps.land);
    const half = maps.land.size / 2;
    for (let z = -half; z < half; z += ROOT) for (let x = -half; x < half; x += ROOT) this.roots.push(this.node(x, z, ROOT));
  }

  private node(x: number, z: number, size: number): Node {
    const key = `${size}:${x},${z}`;
    let n = this.nodes.get(key);
    if (!n) this.nodes.set(key, (n = { x, z, size, key, mesh: null, used: 0 }));
    return n;
  }

  /** Mangler der stadig terræn i nærheden? */
  get busy(): boolean {
    return this.wanted.length > 0;
  }

  /** Vælger stykkerne efter kameraet og regner nye i højst `budget` millisekunder. */
  update(camera: THREE.Vector3, budget: number) {
    this.frame++;
    this.wanted.length = 0;
    for (const n of this.nodes.values()) if (n.mesh) n.mesh.visible = false;
    for (const r of this.roots) this.select(r, camera);
    if (this.wanted.length === 0) return;
    // De groveste først (så der altid er noget at se), derefter de nærmeste.
    this.wanted.sort((a, b) => a.d - b.d);
    const until = performance.now() + budget;
    let next = 0;
    while (performance.now() < until) {
      if (!this.work) {
        const node = this.wanted[next++]?.node;
        if (!node) break;
        if (node.mesh) continue;
        this.work = { node, steps: buildPatch(node.x, node.z, node.size, this.maps.land) };
      }
      const step = this.work.steps.next();
      if (!step.done) continue;
      this.finishNode(this.work.node, step.value);
      this.work = null;
    }
    this.prune();
  }

  private finishNode(node: Node, patch: LandPatch) {
    if (node.size === this.maps.land.tile) this.maps.add(patch);
    node.mesh = groundMesh(toGeometry(patch), this.recipe, this.material ?? undefined);
    this.material ??= node.mesh.material as THREE.Material;
    node.mesh.visible = false;
    node.used = this.frame;
    node.mesh.matrixAutoUpdate = false;
    this.object.add(node.mesh);
  }

  /** Viser stykket eller dets fire dele. Delene vises først, når de alle er regnet. */
  private select(n: Node, eye: THREE.Vector3) {
    const dx = Math.max(n.x - eye.x, 0, eye.x - n.x - n.size);
    const dz = Math.max(n.z - eye.z, 0, eye.z - n.z - n.size);
    const d = Math.hypot(dx, dz);
    n.used = this.frame;
    if (!n.mesh) {
      this.wanted.push({ node: n, d: d - 1e6 - n.size });
      return;
    }
    if (n.size > this.maps.land.tile && d < n.size * SPLIT) {
      const s = n.size / 2;
      const kids = [this.node(n.x, n.z, s), this.node(n.x + s, n.z, s), this.node(n.x, n.z + s, s), this.node(n.x + s, n.z + s, s)];
      let ready = true;
      for (const k of kids) {
        k.used = this.frame;
        if (k.mesh) continue;
        ready = false;
        this.wanted.push({ node: k, d: d - s });
      }
      if (ready) {
        for (const k of kids) this.select(k, eye);
        return;
      }
    }
    n.mesh.visible = true;
  }

  private prune() {
    if (this.nodes.size <= MAX_NODES) return;
    const old = [...this.nodes.values()].filter((n) => n.size < ROOT && n.used < this.frame && n !== this.work?.node).sort((a, b) => a.used - b.used);
    for (const n of old.slice(0, this.nodes.size - MAX_NODES + 40)) {
      if (n.mesh) {
        n.mesh.removeFromParent();
        n.mesh.geometry.dispose();
      }
      this.nodes.delete(n.key);
    }
  }

  dispose() {
    for (const n of this.nodes.values()) n.mesh?.geometry.dispose();
    this.material?.dispose();
    this.nodes.clear();
    this.object.clear();
    this.object.removeFromParent();
  }
}
