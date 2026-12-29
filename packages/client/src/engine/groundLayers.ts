import * as THREE from "three";
import { retry } from "./retry";
import { WET_GLSL, wetUniforms } from "./wetness";

/**
 * Det fælles jordmateriale i den realistiske stil. Alle zoner bruger de samme fotoskannede
 * lag (Poly Haven, CC0) med farve, højde, normal, ruhed og skygge i hulningerne (AO).
 * Lagene ligger i to teksturtabeller, så jorden bruger 2 teksturpladser, uanset hvor mange
 * lag der er. En zone skriver kun, hvor meget der er af hvert lag, og hvilken tone det har.
 */
export const GROUND_LAYERS = ["grass", "dirt", "rock", "cobble", "forest", "cracked", "gravel"] as const;

const SIZE = 1024;
const TEX = `${import.meta.env?.BASE_URL ?? "/"}textures/realistic/`;

interface GroundArrays {
  color: THREE.DataArrayTexture;
  detail: THREE.DataArrayTexture;
}
let arrays: GroundArrays | null = null;
/** Billeder, der er hentet, men ikke lagt på grafikkortet endnu. */
const waiting: Array<{ image: ImageBitmap; layer: number; into: THREE.DataArrayTexture }> = [];

function layerArray(color: boolean): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(null, SIZE, SIZE, GROUND_LAYERS.length);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  // Kun pladsen sættes af her; lagene kommer ét ad gangen i uploadGround.
  t.source.dataReady = false;
  t.needsUpdate = true;
  return t;
}

async function loadLayer(name: string, layer: number, into: THREE.DataArrayTexture) {
  const blob = await retry(async () => {
    const answer = await fetch(`${TEX}${name}.webp`);
    if (!answer.ok) throw new Error(`${answer.status}`);
    return answer.blob();
  });
  // Alfa er højde eller normal og må ikke ganges ind i farverne.
  waiting.push({ image: await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none", imageOrientation: "flipY" }), layer, into });
}

export function loadGround(): GroundArrays {
  if (!arrays) {
    arrays = { color: layerArray(true), detail: layerArray(false) };
    const { color, detail } = arrays;
    GROUND_LAYERS.forEach((name, i) => {
      for (const [map, into] of [["color", color], ["detail", detail]] as const) loadLayer(`${name}_${map}`, i, into).catch((e) => console.error(`Jordlaget ${name} (${map}) kunne ikke hentes`, e));
    });
  }
  return arrays;
}

const at = new THREE.Vector3();
/** Lægger højst ét hentet billede på grafikkortet pr. billede, så spillet ikke hakker. */
function uploadGround(renderer: THREE.WebGLRenderer) {
  const next = waiting.shift();
  if (!next) return;
  renderer.copyTextureToTexture(new THREE.Texture(next.image), next.into, null, at.set(0, 0, next.layer));
  next.image.close();
}

const GROUND_GLSL = /* glsl */ `
uniform highp sampler2DArray tGroundColor;
uniform highp sampler2DArray tGroundDetail;
varying vec3 vGroundPos;
varying vec3 vGroundUp;
${GROUND_LAYERS.map((name, i) => `const float L_${name.toUpperCase()} = ${i}.0;`).join("\n")}

/** Jordens samlede flade i ét punkt. bend er normalens hældning i verdenskoordinater. */
struct Ground { vec3 color; vec3 bend; float rough; float ao; };

float groundHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float groundNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(groundHash(i), groundHash(i + vec2(1, 0)), f.x), mix(groundHash(i + vec2(0, 1)), groundHash(i + vec2(1, 1)), f.x), f.y);
}
float groundFbm(vec2 p) { return 0.53 * groundNoise(p) + 0.27 * groundNoise(p * 2.03 + 7.0) + 0.13 * groundNoise(p * 4.1 + 3.0) + 0.07 * groundNoise(p * 8.3); }

/** Et lags farve og højde (alfa). På afstand blandes en grovere skala ind, så gentagelsen ikke ses. */
vec4 groundColor(float layer, vec2 uv, vec2 dx, vec2 dy, float far) {
  vec4 c = textureGrad(tGroundColor, vec3(uv, layer), dx, dy);
  vec4 coarse = textureGrad(tGroundColor, vec3(uv * 0.23 + 0.37, layer), dx * 0.23, dy * 0.23);
  return mix(c, coarse, 0.25 + 0.35 * far);
}

/** Lægger et lags normal, ruhed og AO til med vægten w. U og V er teksturens retninger i verden. */
void groundDetail(inout Ground g, float layer, vec2 uv, vec2 dx, vec2 dy, vec3 U, vec3 V, float w) {
  if (w < 0.02) return;
  vec4 d = textureGrad(tGroundDetail, vec3(uv, layer), dx, dy);
  vec2 n = d.ag * 2.0 - 1.0;
  g.bend += w * (U * n.x + V * n.y) / sqrt(max(1.0 - dot(n, n), 0.1));
  g.rough += w * d.r;
  g.ao += w * mix(1.0, d.b, 0.7);
}

/** Lagenes blandede højde (0-1) i punktet; vandet samler sig, hvor den er lav. */
float groundHeight = 0.5;

/**
 * Højdeblanding: hvor to lag mødes, vinder det, der stikker højest op. Græs og jord lægger
 * sig i revnerne mellem sten i stedet for at glide over i hinanden. w er dækket (0-1), h højden.
 */
void groundBlend(inout float w[5], float h[5]) {
  float top = 0.0;
  float relief[5] = h;
  groundHeight = 0.0;
  for (int i = 0; i < 5; i++) {
    w[i] = max(w[i], 0.0);
    h[i] = w[i] + h[i] * 0.55 * min(1.0, w[i] * 4.0);
    top = max(top, h[i]);
  }
  float sum = 0.0;
  for (int i = 0; i < 5; i++) {
    w[i] = w[i] > 0.0 ? max(h[i] - top + 0.3, 0.0) : 0.0;
    sum += w[i];
  }
  for (int i = 0; i < 5; i++) {
    w[i] /= max(sum, 1e-4);
    groundHeight += w[i] * relief[i];
  }
}

/** Klippe set fra oven og fra siderne, så billedet ikke trækkes ud på skrænter. side = vægt for x, y og z. */
vec3 rockSides(vec3 up) { vec3 s = pow(abs(up), vec3(4.0)); s = max(s / (s.x + s.y + s.z) - 0.04, 0.0); return s / (s.x + s.y + s.z); }
vec4 rockColor(vec3 p, vec3 dx, vec3 dy, vec3 side, float s, float far) {
  vec4 c = vec4(0.0);
  if (side.y > 0.0) c += side.y * groundColor(L_ROCK, p.xz * s, dx.xz * s, dy.xz * s, far);
  if (side.x > 0.0) c += side.x * groundColor(L_ROCK, p.zy * s, dx.zy * s, dy.zy * s, far);
  if (side.z > 0.0) c += side.z * groundColor(L_ROCK, p.xy * s, dx.xy * s, dy.xy * s, far);
  return c;
}
void rockDetail(inout Ground g, vec3 p, vec3 dx, vec3 dy, vec3 side, float s, float w) {
  const vec3 X = vec3(1.0, 0.0, 0.0), Y = vec3(0.0, 1.0, 0.0), Z = vec3(0.0, 0.0, 1.0);
  groundDetail(g, L_ROCK, p.xz * s, dx.xz * s, dy.xz * s, X, Z, w * side.y);
  groundDetail(g, L_ROCK, p.zy * s, dx.zy * s, dy.zy * s, Z, Y, w * side.x);
  groundDetail(g, L_ROCK, p.xy * s, dx.xy * s, dy.xy * s, X, Y, w * side.z);
}
`;

export interface GroundRecipe {
  /** Navn til shaderens nøgle. */
  key: string;
  uniforms?: Record<string, THREE.IUniform>;
  /** Zonens egne tal pr. hjørne: attributten `name` bliver til varying `vName`. */
  attribute: { name: string; type: "float" | "vec3" | "vec4" };
  /** Flere tal pr. hjørne; de når shaderen på samme måde. */
  extra?: ReadonlyArray<{ name: string; type: "float" | "vec3" | "vec4" }>;
  /** GLSL i vertex-shaderen, efter `transformed` er sat (kender `world`, punktets sted i verden). */
  vertex?: string;
  /** GLSL-funktioner før main. */
  header?: string;
  /**
   * Fylder `Ground g`. Kender p (sted i verden), gp (p.xz), up (fladens normal), far (0 tæt på,
   * 1 langt væk) og de afledte dx og dy.
   */
  surface: string;
  /** GLSL-tal (0-1): hvor godt stedet holder på regnvandet. Uden det bliver jorden ikke våd (sne). */
  holds?: string;
  /** GLSL efter emissivemap_fragment. */
  emissive?: string;
}

/** Terrænets materiale ud fra zonens opskrift. Sæt det på et mesh med {@link groundMesh}. */
function groundMaterial(recipe: GroundRecipe): THREE.MeshStandardMaterial {
  const { color, detail } = loadGround();
  const inputs = [recipe.attribute, ...(recipe.extra ?? [])].map(({ name, type }) => ({ name, type, varying: `v${name[0]!.toUpperCase()}${name.slice(1)}` }));
  const varyings = inputs.map((i) => `varying ${i.type} ${i.varying};`).join("\n");
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.userData.ownWetness = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, recipe.uniforms, wetUniforms, { tGroundColor: { value: color }, tGroundDetail: { value: detail } });
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", `${inputs.map((i) => `attribute ${i.type} ${i.name};`).join("\n")}\n${varyings}\nvarying vec3 vGroundPos;\nvarying vec3 vGroundUp;\nvoid main() {`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${inputs.map((i) => `${i.varying} = ${i.name};`).join("\n")}\n${recipe.vertex ? `{\nvec3 world = (modelMatrix * vec4(transformed, 1.0)).xyz;\n${recipe.vertex}\n}` : ""}\nvGroundUp = normal;\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `${GROUND_GLSL}${WET_GLSL}\n${varyings}\n${recipe.header ?? ""}\nvoid main() {`)
      .replace(
        "#include <map_fragment>",
        `Ground g = Ground(vec3(0.0), vec3(0.0), 0.0, 0.0);
vec3 p = vGroundPos;
vec2 gp = p.xz;
vec3 up = normalize(vGroundUp);
vec3 dx = dFdx(p), dy = dFdy(p);
float far = smoothstep(8.0, 45.0, length(cameraPosition - p));
${recipe.surface}
${recipe.holds ? `groundWet(g, p, up, groundHeight, ${recipe.holds}, far);` : ""}
diffuseColor.rgb *= g.color;`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness * g.rough;")
      .replace("#include <normal_fragment_maps>", "normal = normalize(normal + mat3(viewMatrix) * (g.bend - up * dot(g.bend, up)));")
      // Himlens lys når ikke ned i hulningerne; solen gør, og dér står skyggekortet for skyggen.
      .replace("#include <aomap_fragment>", `reflectedLight.indirectDiffuse *= g.ao;
reflectedLight.indirectSpecular *= g.ao * (1.0 - 0.35 * uWet * (1.0 - groundWater) * smoothstep(0.35, 0.8, g.rough));
// Vandet spejler kun himlen; lavt over horisonten står der huse, træer og fjelde i vejen.
if (groundWater > 0.0) {
  vec3 mirrored = (vec4(reflect(-geometryViewDir, normal), 0.0) * viewMatrix).xyz;
  // En ujævn, blød silhuet i stedet for en lige kant, så pytten ikke bliver én grå flade.
  float skyline = 0.03 + 0.2 * groundNoise(normalize(mirrored.xz + 1e-4) * 5.0 + 30.0);
  reflectedLight.indirectSpecular *= mix(1.0, mix(0.38, 0.85, smoothstep(skyline, skyline + 0.2, mirrored.y)), groundWater);
}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${recipe.emissive ?? ""}`);
  };
  material.customProgramCacheKey = () => `ground-${recipe.key}`;
  return material;
}

/** `material` genbruger et materiale fra et andet stykke af det samme terræn. */
export function groundMesh(geometry: THREE.BufferGeometry, recipe: GroundRecipe, material: THREE.Material = groundMaterial(recipe)): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.onBeforeRender = uploadGround;
  return mesh;
}
