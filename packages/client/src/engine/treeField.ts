import * as THREE from "three";
import { SKIP_AO_GLSL } from "./skipAo";
import { hash2, treeSpecies, type Prop } from "@onlinerpg/shared";
import { TREE_LODS, TREE_SHAPES, growTree, meshTree, treeShape, type MeshData, type TreeSpecies } from "./fractalTree";
import { drawLeafCard } from "./proceduralTextures";
import { retry } from "./retry";
import { LEAF_SEASON_GLSL, TWIG_GRAIN_GLSL, TWIG_SHARE, leafUniforms } from "./season";

type TreeProp = Extract<Prop, { kind: "tree" }>;

/** Træernes højde i meter ved skala 1 (stammens tykkelse passer til kollisionen, trunkRadius). */
export const HEIGHT: Record<TreeSpecies, number> = { oak: 9.6, birch: 10.4, spruce: 10.8, beech: 11, willow: 7.6, pine: 11, snag: 9 };
/** Forskellige træer pr. art; de drejes og skaleres hver for sig. */
export const VARIANTS = 3;
/** Forskellige gamle træer pr. art. */
export const OLD_VARIANTS = 2;
/** Gamle træer er så store, at de beholder deres detaljer så mange gange længere væk. */
export const OLD_DETAIL = 1.4;
/** Afstand (m) fra kameraet, hvor træet skifter til næste detaljetrin. */
const LOD_DISTANCE = [32, 65] as const;
/** Et træ skifter først tilbage, når man er så meget tættere på, så det ikke blinker på grænsen. */
const HYSTERESIS = 0.9;
/** Så langt (m) flytter kameraet sig, før detaljetrinene vælges igen. */
const REFRESH_DISTANCE = 1.5;

/** Detaljetrin efter afstand; `current` er træets nuværende trin (-1: intet endnu). */
export function treeLod(distance: number, current: number): number {
  let lod = 0;
  LOD_DISTANCE.forEach((limit, i) => {
    if (distance > limit * (current > i ? HYSTERESIS : 1)) lod = i + 1;
  });
  return lod;
}

/** Vind og dagslys; deles med dalens skov (valleyForest.ts). */
export const treeUniforms = {
  uTreeTime: { value: 0 },
  uTreeWind: { value: 0 },
  /** Dagslys (0-1): sollyset gennem bladene forsvinder om natten. */
  uTreeDay: { value: 1 },
};

const NOISE_GLSL = /* glsl */ `
float treeHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float treeNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(treeHash(i), treeHash(i + vec2(1, 0)), u.x), mix(treeHash(i + vec2(0, 1)), treeHash(i + vec2(1, 1)), u.x), u.y);
}
// Drejes lidt: støjens felter ligger ellers vandret og ses som bånd rundt om stammen.
float treeFbm(vec2 p) { p = mat2(0.8, 0.6, -0.6, 0.8) * p; return 0.5 * treeNoise(p) + 0.25 * treeNoise(p * 2.03 + 7.0) + 0.125 * treeNoise(p * 4.1 + 3.0) + 0.0625 * treeNoise(p * 8.3); }`;

function dataTexture(data: Uint8Array<ArrayBuffer>, size: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

const TEX = `${import.meta.env?.BASE_URL ?? "/"}textures/realistic/`;

/** Et af barkens to billeder (scripts/bake-bark.ts). Alfa er højde eller normal og må ikke ganges ind i farverne. */
async function loadBarkMap(name: string, into: THREE.Texture) {
  try {
    const blob = await retry(async () => {
      const answer = await fetch(`${TEX}bark_${name}.webp`);
      if (!answer.ok) throw new Error(`${answer.status}`);
      return answer.blob();
    });
    into.image = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none", imageOrientation: "flipY" });
  } catch (e) {
    console.error(`Barken ${name} kunne ikke hentes`, e);
    // Glat, brun bark er bedre end sorte stammer.
    into.image = new ImageData(new Uint8ClampedArray(into.colorSpace === THREE.SRGBColorSpace ? [105, 92, 78, 128] : [230, 128, 255, 128]), 1, 1);
  }
  into.needsUpdate = true;
}

function barkTexture(srgb: boolean): THREE.Texture {
  const t = new THREE.Texture();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // Stammerne ses på skrå langs siderne; uden dette bliver furerne til grød dér.
  t.anisotropy = 8;
  t.flipY = false;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Hvis bark træet bærer: det døde træ låner egens. */
export const barkOf = (species: TreeSpecies) => (species === "snag" ? "oak" : species);

function barkMaterial(species: TreeSpecies): { material: THREE.MeshStandardMaterial; ready: Promise<unknown> } {
  const color = barkTexture(true);
  const detail = barkTexture(false);
  const baked = barkOf(species);
  const ready = Promise.all([loadBarkMap(`${baked}_color`, color), loadBarkMap(`${baked}_detail`, detail)]);
  // Barken er forskellig i dybden: egens og pilens furer er grove, bøgen er næsten glat.
  const material = new THREE.MeshStandardMaterial({ name: `Bark_${species}`, map: color, normalMap: detail, normalScale: new THREE.Vector2(1.35, 1.35) });
  // Birkens lyse bark holder sig renere for mos.
  const amount = species === "birch" || species === "pine" ? 0.25 : species === "beech" ? 0.36 : 0.45;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute float shade;\nvarying float vShade;\nvarying vec3 vTreePos;\nvarying vec3 vTreeNormal;\nvoid main() {")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vTreePos = position;
vShade = shade;
vTreeNormal = normal;
#ifdef USE_INSTANCING
vTreeNormal = mat3(instanceMatrix) * normal;
#endif`,
      );
    // Mos ved foden, på nordsiden (-z) og oven på grenene, brudt op af støj.
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `varying float vShade;\nvarying vec3 vTreePos;\nvarying vec3 vTreeNormal;\nvec4 barkDetail;\n${NOISE_GLSL}\nvoid main() {`)
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{
  vec3 n = normalize(vTreeNormal);
  float north = max(dot(n, vec3(0.0, 0.25, -0.97)), 0.0);
  float want = ${amount.toFixed(2)} * (1.1 * exp(-vTreePos.y * 0.75) + 0.8 * north + 0.7 * max(n.y, 0.0));
  // Støjen lægges på fra begge sider af stammen; ét plan ville give vandrette striber dér, hvor det rammer på skrå.
  float side = smoothstep(0.35, 0.65, abs(n.x) / (abs(n.x) + abs(n.z) + 0.001));
  float grain = mix(treeFbm(vTreePos.xy * 6.0), treeFbm(vTreePos.zy * 6.0 + 17.0), side);
  // Store, bløde pletter i lys og tone, så barkens gentagelser ikke ses op ad stammen.
  float broad = mix(treeFbm(vTreePos.xy * vec2(1.7, 1.0) + 4.0), treeFbm(vTreePos.zy * vec2(1.7, 1.0) + 31.0), side);
  diffuseColor.rgb *= mix(vec3(0.72, 0.74, 0.76), vec3(1.3, 1.24, 1.16), broad);
${species === "pine" ? "  // Fyrrens bark er grå og furet forneden og tynd og orangerød foroven og på grenene.\n  diffuseColor.rgb *= mix(vec3(0.86, 0.9, 0.95), vec3(1.55, 1.0, 0.66), smoothstep(2.6, 6.2, vTreePos.y + 1.6 * (broad - 0.5)));\n" : ""}  // Mosset begynder nede i furerne (alfa er barkens højde).
  float moss = smoothstep(0.36, 0.78, want * 0.8 + grain - 0.2 - 0.16 * sampledDiffuseColor.a);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.085, 0.028) * (0.6 + 1.3 * grain) * (0.6 + 0.7 * sampledDiffuseColor.a), moss * 0.88);
  diffuseColor.rgb *= vShade;
  // Alfa er højde, ikke gennemsigtighed.
  diffuseColor.a = opacity;
  barkDetail = texture2D(normalMap, vNormalMapUv);
}`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness * barkDetail.r;")
      .replace(
        "#include <normal_fragment_maps>",
        `vec3 barkN = vec3(barkDetail.ag * 2.0 - 1.0, 0.0);
barkN.z = sqrt(max(1.0 - dot(barkN.xy, barkN.xy), 0.05));
barkN.xy *= normalScale;
normal = normalize(tbn * barkN);`,
      )
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= mix(0.5, 1.0, barkDetail.b);\nreflectedLight.indirectSpecular *= barkDetail.b * barkDetail.b;\nreflectedLight.directDiffuse *= mix(0.65, 1.0, smoothstep(0.2, 0.8, barkDetail.b));");
  };
  material.customProgramCacheKey = () => `tree-bark-${species === "pine" ? species : amount}`;
  return { material, ready };
}

/** De nøgne kvistes farve; pilens er gullige, birkens rødbrune. */
const TWIG_COLOR: Partial<Record<TreeSpecies, readonly [number, number, number]>> = { oak: [0.12, 0.082, 0.05], beech: [0.125, 0.09, 0.06], birch: [0.1, 0.055, 0.04], willow: [0.21, 0.135, 0.045], snag: [0.075, 0.066, 0.058] };
const rests = new Map<TreeSpecies, { map: THREE.Texture; color: THREE.Color }>();
/** Kvistene bag løvet (LeafCard.rest); null for nåletræer, som aldrig taber noget. */
export function leafRest(species: TreeSpecies) {
  leafMaterialOf(species);
  return rests.get(species) ?? null;
}

function restTexture(data: Uint8Array<ArrayBuffer>, size: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function leafMaterial(species: TreeSpecies): THREE.MeshStandardMaterial {
  const card = drawLeafCard(species);
  const falls = card.rest !== null;
  if (card.rest) rests.set(species, { map: restTexture(card.rest, card.size), color: new THREE.Color(...TWIG_COLOR[species]!) });
  const rest = rests.get(species);
  const material = new THREE.MeshStandardMaterial({
    name: `Leaves_${species}`,
    map: dataTexture(card.data, card.size, true),
    side: THREE.DoubleSide,
    alphaTest: 0.42,
    alphaToCoverage: true,
    roughness: 0.95,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, treeUniforms, leafUniforms(species), rest && { tLeafRest: { value: rest.map }, uTwig: { value: rest.color } });
    const define = falls ? `#define LEAVES_FALL\n#define TWIG_SHARE ${TWIG_SHARE}\n` : "";
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", `attribute float shade;\nvarying float vShade;\nvarying float vLeafLot;\nflat varying float vSprig;\nuniform vec4 uLeafTint;\nuniform float uTreeTime;\nuniform float uTreeWind;\n${LEAF_SEASON_GLSL}\nvoid main() {`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vShade = shade;
vLeafLot = 0.5;
#ifdef USE_INSTANCING
vLeafLot = leafLot(instanceMatrix[3].xz);
#endif
vSprig = leafSprig(gl_VertexID, vLeafLot);
{
  float phase = dot(position, vec3(0.9, 0.6, 1.1));
  #ifdef USE_INSTANCING
  phase += dot(instanceMatrix[3].xz, vec2(0.31, 0.23));
  #endif
  transformed += (0.15 + uTreeWind) * vec3(sin(uTreeTime * 1.7 + phase), 0.4 * sin(uTreeTime * 2.9 + phase * 2.0), cos(uTreeTime * 1.3 + phase)) * (0.03 + 0.03 * uv.y);
}`,
      )
      .replace("#include <project_vertex>", `#include <project_vertex>${falls ? `\n// Helt nøgne: kort uden kviste tegnes ikke.\nif (uLeafTint.w >= 1.0 && vSprig > ${TWIG_SHARE}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);` : ""}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `${define}varying float vShade;\nvarying float vLeafLot;\nflat varying float vSprig;\nuniform float uTreeDay;\nuniform sampler2D tLeafRest;\nuniform vec3 uTwig;\nuniform vec4 uLeafTint;\nuniform vec4 uLeafDry;\n${LEAF_SEASON_GLSL}\n${TWIG_GRAIN_GLSL}\nvoid main() {`)
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
float twig = 0.0;
{
  // Små blade bliver tyndere i de små mipmaps; det rettes op, så kronen er lige tæt på afstand.
  vec2 texels = vMapUv * vec2(textureSize(map, 0));
  float level = max(0.0, 0.5 * log2(max(dot(dFdx(texels), dFdx(texels)), dot(dFdy(texels), dFdy(texels)))));
  diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + ${species === "pine" ? "0.0" : "0.1"} * min(level, 4.0)));
  #ifdef LEAVES_FALL
  float grain = twigGrain(vMapUv, vSprig);
  if (uLeafTint.w > 0.0) {
    vec2 rest = texture2D(tLeafRest, vMapUv).rg;
    if (leafGone(uLeafTint.w, vLeafLot, vSprig, rest.g)) {
      // Bladet er faldet, og kvisten bag det kommer frem.
      twig = 1.0;
      // Kortene står tæt nok til at skjule himlen med blade; til kviste er hvert andet nok.
      if (vSprig > TWIG_SHARE) discard;
      diffuseColor = vec4(uTwig, twigCover(min(1.0, rest.r * (1.0 + 0.2 * min(level, 5.0))), mix(0.5, grain, min(level, 1.0))));
    }
  }
  #endif
  // Kort, der ses fra kanten, ville stå som streger i kronen; de falmer ud.
  vec3 face = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  diffuseColor.a *= smoothstep(0.04, 0.3, abs(dot(face, normalize(vViewPosition))));
  // Løv lige foran kameraet viger, så en lav gren ikke dækker figuren.
  diffuseColor.a *= smoothstep(0.8, 2.8, length(vViewPosition));
}`,
      )
      // Kviste er tyndere end en pixel på afstand: de dækker en del af den i stedet for at blive skåret til eller fra.
      .replace("#include <alphatest_fragment>", `if (twig > 0.5) {
  if (diffuseColor.a < 0.14) discard;
} else {
#include <alphatest_fragment>
}`)
      .replace("#include <color_fragment>", `if (twig < 0.5) diffuseColor.rgb = leafSeason(diffuseColor.rgb, uLeafTint.rgb, uLeafDry, vLeafLot, 1.0 - vShade);
#include <color_fragment>
// En nøgen krone skygger næsten ikke for sig selv.
diffuseColor.rgb *= mix(vShade, 1.0, 0.7 * uLeafTint.w);
// Sneen lægger sig yderst på kronen og kun som et drys på kvistene. Kronens normaler peger alle lidt opad.
snowHold = twig > 0.5 ? 0.5 : 0.9 * smoothstep(0.3, 0.9, vShade);${rest ? "" : "\nsnowLift = 0.3;"}`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>${SKIP_AO_GLSL}`)
      // Begge sider af kortet bruger kronens runde normal; ellers bliver bagsiderne sorte.
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);")
      // Med lav sol i øjnene ville bladene ellers få et hvidt genskær fra kanten, som var de blanke.
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularF90 = 0.1;")
      // Lys gennem bladene, også hvor kronen skygger for sig selv; ellers bliver dens indre næsten sort.
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(0.38, 0.44, 0.16) * uTreeDay * (1.0 - twig);");
  };
  material.customProgramCacheKey = () => (falls ? "tree-leaves-falling" : `tree-leaves-${species}`);
  return material;
}

/** Solpletternes mønster (0-1), der gentager sig sømløst: støj i to skalaer. En tekstur er langt billigere end støj i shaderen. */
function sunSpotTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size);
  const noise = (x: number, y: number, cells: number, seed: number) => {
    const [u, v] = [(x / size) * cells, (y / size) * cells];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [f, g] = [THREE.MathUtils.smoothstep(u - i, 0, 1), THREE.MathUtils.smoothstep(v - j, 0, 1)];
    const at = (a: number, b: number) => hash2((i + a) % cells, (j + b) % cells, seed);
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(0, 0), at(1, 0), f), THREE.MathUtils.lerp(at(0, 1), at(1, 1), f), g);
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data[y * size + x] = 255 * (0.62 * noise(x, y, 16, 61) + 0.38 * noise(x, y, 34, 62));
  const t = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
let sunSpots: THREE.DataTexture | null = null;

/**
 * Løvets skygge med huller, så solen når ned i skovbunden i pletter. Kronerne når sammen, og uden hullerne ville
 * skoven være sort. Hullerne ligger fast på jorden: hvert punkt føres ned langs solens stråle, så alle blade over
 * samme plet er enige om, at den er åben.
 */
export function leafShadowMaterial(species: TreeSpecies): THREE.MeshDepthMaterial {
  let m = leafShadows.get(species);
  if (m) return m;
  m = new THREE.MeshDepthMaterial({ map: leafMaterialOf(species).map, alphaTest: 0.5, side: THREE.DoubleSide });
  sunSpots ??= sunSpotTexture();
  const rest = leafRest(species);
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tSunSpots: { value: sunSpots } }, leafUniforms(species), rest && { tLeafRest: { value: rest.map } });
    shader.vertexShader = shader.vertexShader.replace("void main() {", `varying vec2 vSunSpot;\nflat varying vec2 vFall;\nuniform vec4 uLeafTint;\n${LEAF_SEASON_GLSL}\nvoid main() {`).replace(
      "#include <project_vertex>",
      `#include <project_vertex>
vFall = vec2(0.5);
#ifdef USE_INSTANCING
vFall.x = leafLot(instanceMatrix[3].xz);
{
  vec3 at = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  // Mod solen: skyggekameraets egen retning.
  vec3 sun = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vSunSpot = at.xz - sun.xz / max(sun.y, 0.3) * (at.y - (modelMatrix * instanceMatrix[3]).y);
}
#endif
// Kortene står på kryds; i skyggen er hvert andet nok, og det halverer det dyreste ved en tæt skov.
vFall.y = leafSprig(gl_VertexID, vFall.x);
// Er løvet faldet, står kun grenenes egen skygge tilbage; kvistene er for tynde til skyggekortet.
if ((gl_VertexID / 4) % 2 == 1 || uLeafTint.w >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`,
    );
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `varying vec2 vSunSpot;\nflat varying vec2 vFall;\nuniform sampler2D tSunSpots;\nuniform sampler2D tLeafRest;\nuniform vec4 uLeafTint;\n${LEAF_SEASON_GLSL}\nvoid main() {`)
      // Mønsteret gentager sig for hver 26 m; ca. en fjerdedel er åbent.
      .replace("#include <map_fragment>", "if (texture2D(tSunSpots, vSunSpot / 26.0).r > 0.61) discard;\n#include <map_fragment>" + (rest ? "\nif (uLeafTint.w > 0.0 && leafGone(uLeafTint.w, vFall.x, vFall.y, texture2D(tLeafRest, vMapUv).g)) discard;" : ""));
  };
  m.customProgramCacheKey = () => (rest ? "tree-leaf-shadow-falling" : "tree-leaf-shadow");
  leafShadows.set(species, m);
  return m;
}
const leafShadows = new Map<TreeSpecies, THREE.MeshDepthMaterial>();

const leaves = new Map<TreeSpecies, THREE.MeshStandardMaterial>();
/** Løvets materiale; det laves én gang og genbruges, når man kommer tilbage til zonen. */
export function leafMaterialOf(species: TreeSpecies): THREE.MeshStandardMaterial {
  let m = leaves.get(species);
  if (!m) leaves.set(species, (m = leafMaterial(species)));
  return m;
}
const barks = new Map<TreeSpecies, ReturnType<typeof barkMaterial>>();
/** Bark og løv, når barkens billeder er hentet. */
export async function treeMaterials(species: TreeSpecies) {
  let b = barks.get(species);
  if (!b) barks.set(species, (b = barkMaterial(species)));
  await b.ready;
  return { bark: b.material, leaves: leafMaterialOf(species) };
}

export function toGeometry(data: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(data.position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(data.normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(data.uv, 2));
  g.setIndex(data.index);
  return g;
}

/** Grenene inde i kronen er mørke, men ikke så mørke, at barken forsvinder. */
export const WOOD_SHADE = 0.7;

/**
 * Kronens egen skygge på løv og grene: mørkere inde ved midten og nederst. Den ligger fast i
 * formen, fordi ambient occlusion på løv, der svajer, flimrer (se SKIP_AO_GLSL).
 */
export function withCrownShade(g: THREE.BufferGeometry, crown: THREE.Box3, darkest = 0.25): THREE.BufferGeometry {
  const mid = crown.getCenter(new THREE.Vector3());
  const half = crown.getSize(new THREE.Vector3()).multiplyScalar(0.5).max(new THREE.Vector3(0.01, 0.01, 0.01));
  const p = new THREE.Vector3();
  const at = g.getAttribute("position");
  const shade = new Float32Array(at.count);
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i).sub(mid).divide(half);
    const out = THREE.MathUtils.smoothstep(p.length() + 0.25 * p.y, 0.3, 1.15);
    shade[i] = darkest + (1 - darkest) * out;
  }
  g.setAttribute("shade", new THREE.BufferAttribute(shade, 1));
  return g;
}

interface PlacedTree {
  x: number;
  z: number;
  matrix: THREE.Matrix4;
  tint: THREE.Color;
  /** Ganges på afstanden, når detaljetrinet vælges. */
  near: number;
  lod: number;
  /** Træets meshes pr. detaljetrin (stamme og løv); deles med de andre træer af samme form. */
  levels: THREE.InstancedMesh[][];
}

/**
 * Lindevangs træer i den realistiske stil: eg, birk og gran bygget af formler på
 * layoutets pladser (kollisionen er uændret). Hver form findes i tre
 * detaljetrin, og {@link update} fordeler træerne på dem efter afstanden.
 */
export class TreeField {
  readonly object = new THREE.Group();
  private readonly trees: PlacedTree[] = [];
  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly chosenAt = new THREE.Vector3(Infinity, 0, 0);
  private disposed = false;
  /** Færdig, når alle arter står i verden. */
  readonly ready: Promise<void>;

  constructor(layout: Prop[]) {
    this.object.name = "trees";
    this.ready = this.build(layout.filter((p): p is TreeProp => p.kind === "tree"));
  }

  private async build(props: TreeProp[]) {
    for (const species of Object.keys(TREE_SHAPES) as TreeSpecies[]) {
      // Giv browseren luft mellem arterne, så indlæsningen ikke fryser i ét stykke.
      await new Promise((r) => setTimeout(r));
      if (this.disposed) return;
      const all = props.filter((p) => (p.species ?? treeSpecies(p)) === species);
      if (all.length === 0) continue;
      const materials = await treeMaterials(species);
      if (this.disposed) return;
      for (const old of [false, true]) {
        const own = all.filter((p) => !!p.old === old);
        const n = old ? OLD_VARIANTS : VARIANTS;
        for (let v = 0; v < n; v++) this.addVariant(species, materials, v, old, own.filter((_, i) => i % n === v));
      }
      this.chosenAt.x = Infinity;
    }
  }

  private addVariant(species: TreeSpecies, { bark, leaves }: Awaited<ReturnType<typeof treeMaterials>>, variant: number, old: boolean, props: TreeProp[]) {
    if (props.length === 0) return;
    const shape = treeShape(species, old);
    const seed = 11 + variant * 101;
    const skeleton = growTree(shape, seed);
    const levels = TREE_LODS.map((_, lod) => {
      const mesh = meshTree(shape, skeleton, seed, lod);
      const foliage = toGeometry(mesh.leaves);
      foliage.computeBoundingBox();
      const crown = foliage.boundingBox!;
      return [this.instanced(withCrownShade(toGeometry(mesh.wood), crown, WOOD_SHADE), bark, props.length), this.instanced(withCrownShade(foliage, crown), leaves, props.length)];
    });
    for (const [, foliage] of levels) foliage!.customDepthMaterial = leafShadowMaterial(species);
    const up = new THREE.Vector3(0, 1, 0);
    for (const p of props) {
      const s = (HEIGHT[species] * p.scale) / skeleton.height;
      const r = hash2(Math.round(p.x * 10), Math.round(p.z * 10), 5);
      this.trees.push({
        x: p.x,
        z: p.z,
        matrix: new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y - 0.15, p.z), new THREE.Quaternion().setFromAxisAngle(up, p.rotY), new THREE.Vector3(s, s, s)),
        // Lidt forskel i løvets farve fra træ til træ.
        tint: new THREE.Color(0.88 + r * 0.24, 0.92 + r * 0.1, 0.9),
        near: old ? 1 / OLD_DETAIL : 1,
        lod: -1,
        levels,
      });
    }
  }

  private instanced(geometry: THREE.BufferGeometry, material: THREE.Material, count: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.castShadow = mesh.receiveShadow = true;
    // Træerne flytter mellem meshes, så en fast afgrænsning ville være forkert.
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    this.meshes.push(mesh);
    this.object.add(mesh);
    return mesh;
  }

  /** Kaldes hver frame: vind og lys, og nye detaljetrin, når kameraet har flyttet sig. */
  update(time: number, camera: THREE.Vector3, wind: number, day: number) {
    treeUniforms.uTreeTime.value = time;
    treeUniforms.uTreeWind.value = wind;
    treeUniforms.uTreeDay.value = day;
    if (this.chosenAt.distanceTo(camera) < REFRESH_DISTANCE) return;
    this.chosenAt.copy(camera);
    let changed = false;
    for (const t of this.trees) {
      const lod = treeLod(Math.hypot(t.x - camera.x, t.z - camera.z) * t.near, t.lod);
      if (lod !== t.lod) changed = true;
      t.lod = lod;
    }
    if (!changed) return;
    for (const m of this.meshes) m.count = 0;
    for (const t of this.trees) {
      const [wood, leaves] = t.levels[t.lod]!;
      wood!.setMatrixAt(wood!.count++, t.matrix);
      leaves!.setColorAt(leaves!.count, t.tint);
      leaves!.setMatrixAt(leaves!.count++, t.matrix);
    }
    for (const m of this.meshes) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    this.disposed = true;
    for (const m of this.meshes) {
      m.geometry.dispose();
      m.dispose();
    }
    this.object.clear();
    this.object.removeFromParent();
  }
}
