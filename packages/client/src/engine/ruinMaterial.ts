import * as THREE from "three";
import { MONASTERY } from "@onlinerpg/shared";
import { GROUND_LAYERS, loadGround } from "./groundLayers";
import { SKIP_AO_GLSL } from "./skipAo";
import { GRASS_SEASON_GLSL, groundUniforms } from "./season";

/**
 * Materialerne til klosterruinen (valleyMonastery.ts). Blender-modellen har en farvekanal med bagt skygge (R),
 * højde over jorden / 2 m (G) og en tilfældig tone pr. sten (B). Shaderen lægger forfaldet oven på de fotoscannede
 * sten: mos på flader, der vender op eller mod nord, lav, mørke løbestriber fra regnen, fugt ved foden og jord og græs,
 * der kryber op, så murene ikke er skåret af ved jorden.
 */
export const ruinUniforms = { uRuinTime: { value: 0 }, uRuinWind: { value: 0 } };

const layer = (name: (typeof GROUND_LAYERS)[number]) => GROUND_LAYERS.indexOf(name).toFixed(1);

/** Verden til klosterets egne akser (monasteryLocal i shared), kolonne for kolonne. */
const turn = [-Math.cos(MONASTERY.turn), Math.sin(MONASTERY.turn), Math.sin(MONASTERY.turn), Math.cos(MONASTERY.turn)].map((v) => v.toFixed(6)).join(", ");

const NOISE = /* glsl */ `
float ruinHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ruinNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ruinHash(i), ruinHash(i + vec2(1, 0)), f.x), mix(ruinHash(i + vec2(0, 1)), ruinHash(i + vec2(1, 1)), f.x), f.y); }`;

/** `age`: hvor meget mos, lav og striber der er (sten 1, træ mindre, jern næsten intet). */
export function ruinMaterial(scan: THREE.MeshStandardMaterial, kind: "wall" | "block" | "wood" | "bark" | "iron"): THREE.MeshStandardMaterial {
  const { color } = loadGround();
  const m = scan.clone();
  m.name = `Ruin_${kind}`;
  m.vertexColors = false;
  m.side = THREE.FrontSide;
  const stone = kind === "wall" || kind === "block";
  const age = stone ? 1 : kind === "wood" || kind === "bark" ? 0.55 : 0.12;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.tRuinGround = { value: color };
    Object.assign(shader.uniforms, groundUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute vec3 color;\nvarying vec3 vRuin;\nvarying vec3 vRuinUp;\nvarying vec3 vRuinData;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRuin = (modelMatrix * vec4(position, 1.0)).xyz;\nvRuinUp = normalize(mat3(modelMatrix) * normal);\nvRuinData = color;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `${GRASS_SEASON_GLSL}
uniform highp sampler2DArray tRuinGround;
varying vec3 vRuin;
varying vec3 vRuinUp;
varying vec3 vRuinData;
float ruinAo = 1.0;
float ruinSoil = 0.0;
float ruinMoss = 0.0;
${NOISE}
const vec2 RUIN_AT = vec2(${MONASTERY.x.toFixed(1)}, ${MONASTERY.z.toFixed(1)});
const mat2 RUIN_TURN = mat2(${turn});
void main() {`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{
  vec3 up = normalize(vRuinUp);
  float lift = vRuinData.g * 2.0;
  ruinAo = clamp(vRuinData.r, 0.0, 1.0);
  // Støjen lægges i murens eget plan (langs muren og op). Målt i verdens akser blev pletterne trukket skråt ud, og med
  // den udglattede normal som retning gav de store koordinater tynde, sorte streger.
  vec2 plan = RUIN_TURN * (vRuin.xz - RUIN_AT);
  vec2 facing = abs(RUIN_TURN * up.xz);
  float along = facing.x > facing.y ? plan.y : plan.x;
  vec2 flat2 = abs(up.y) > 0.7 ? plan : vec2(along + 0.31 * (facing.x > facing.y ? plan.x : plan.y), vRuin.y);
  float broad = ruinNoise(flat2 * 0.33 + 7.0) * 0.65 + ruinNoise(flat2 * 0.9) * 0.35;
  float fine = ruinNoise(flat2 * 3.3) * 0.6 + ruinNoise(flat2 * 9.7) * 0.4;
  vec3 c = diffuseColor.rgb;
  ${
    stone
      ? `// De to scanninger er brune; her er det samme grå kalksten, med lidt varme i de tørre steder.
  float gray = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(vec3(gray), c, ${kind === "wall" ? "0.42" : "0.34"}) * mix(vec3(0.95, 1.0, 1.05), vec3(1.1, 1.02, 0.9), broad) * ${kind === "wall" ? "1.18" : "0.92"};
  c *= 0.78 + 0.44 * ${kind === "wall" ? "broad" : "vRuinData.b"};
  // Regnen har løbet ned ad murene: smalle, lodrette striber, mørkest under kanter.
  float side = 1.0 - abs(up.y);
  float streak = smoothstep(0.52, 0.86, ruinNoise(vec2(along * 2.6, vRuin.y * 0.16)) * 0.72 + ruinNoise(vec2(along * 8.0, vRuin.y * 0.4)) * 0.28 + (0.5 - ruinAo) * 0.12);
  c *= 1.0 - 0.42 * streak * side;
  // Lav: små, lyse pletter.
  float lichen = smoothstep(0.7, 0.8, ruinNoise(flat2 * 5.2 + 31.0) * 0.7 + broad * 0.38) * smoothstep(0.35, 0.8, ruinAo);
  c = mix(c, vec3(0.38, 0.39, 0.31) * (0.7 + 0.5 * fine), lichen * 0.5);`
      : kind === "wood"
        ? `// Scanningen er mørke planker; træ, der har stået ude i årevis, er sølvgråt.
  c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 0.45) * vec3(3.8, 3.7, 3.55) * (0.72 + 0.5 * vRuinData.b);`
        : "c *= 0.72 + 0.5 * vRuinData.b;"
  }
  // Fugt trækker op fra jorden, og mos gror på det, der vender op eller mod nord, og i skyggen ved foden.
  float damp = 1.0 - smoothstep(0.1, 1.7, lift + (broad - 0.5) * 1.6);
  c *= 1.0 - 0.3 * damp;
  ruinMoss = ${age.toFixed(2)} * smoothstep(0.52, 0.82, max(up.y, 0.0) * 0.44 + max(up.z, 0.0) * 0.13 + broad * 0.42 + (fine - 0.5) * 0.5 + damp * 0.24 - 0.02);
  c = mix(c, vec3(0.058, 0.082, 0.022) * (0.55 + 1.0 * fine), ruinMoss * 0.88);
  // Foden: jord og græs kryber ujævnt op.
  float climb = 0.05 + 0.24 * broad * (0.5 + 0.6 * max(up.y, 0.0));
  ruinSoil = ${kind === "iron" ? "0.0" : "(1.0 - smoothstep(climb * 0.3, climb + 0.05, lift + (fine - 0.5) * 0.16)) * (1.0 - 0.75 * smoothstep(0.6, 0.9, up.y))"};
  if (ruinSoil > 0.0) {
    vec2 at = vRuin.xz + vRuin.y * vec2(0.8, -0.6);
    vec3 dirt = texture(tRuinGround, vec3(at * 0.5, ${layer("dirt")})).rgb * vec3(0.6, 0.56, 0.45);
    vec3 grass = texture(tRuinGround, vec3(at * 0.26, ${layer("grass")})).rgb * vec3(0.95, 1.15, 0.6);
    grass = grassSeason(grass, fine);
    c = mix(c, mix(dirt, grass, smoothstep(0.35, 0.65, fine)) * 0.8, ruinSoil * 0.9);
  }
  diffuseColor.rgb = c;
}`,
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 1.0, max(ruinMoss, ruinSoil));")
      .replace("#include <normal_fragment_maps>", "vec3 ruinFlat = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(normal, ruinFlat, 0.6 * max(ruinMoss, ruinSoil)));")
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= ruinAo;\nreflectedLight.indirectSpecular *= ruinAo * ruinAo;\nreflectedLight.directDiffuse *= mix(0.72, 1.0, smoothstep(0.1, 0.7, ruinAo));");
  };
  m.customProgramCacheKey = () => `ruin-${kind}`;
  return m;
}

/** Vedbend og græstotter: klippede kort, der bølger lidt i vinden. B-kanalen er over 0,5 på græs. */
export function ivyMaterial(card: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const m = card.clone();
  m.name = "Ruin_ivy";
  m.vertexColors = false;
  m.side = THREE.DoubleSide;
  m.transparent = false;
  m.alphaTest = 0.45;
  m.alphaToCoverage = true;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, ruinUniforms, groundUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute vec3 color;\nuniform float uRuinTime;\nuniform float uRuinWind;\nvarying vec3 vLeaf;\nvoid main() {")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vLeaf = vec3(color.r, color.b, dot(position * length(modelMatrix[0].xyz), vec3(0.21, 0.13, 0.17)));
{
  // Græsset svajer i spidsen; vedbenden rasler kun.
  float grass = step(0.55, color.b);
  // Modellens mål er komprimeret; size er meter pr. enhed, så udsvinget bliver i meter.
  vec3 size = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
  vec3 at = position * size;
  float loose = mix(0.018, 0.16 * (1.0 - uv.y), grass);
  transformed += loose * (0.25 + 1.5 * uRuinWind) * vec3(sin(uRuinTime * 1.7 + at.x * 0.8 + at.y), 0.25 * sin(uRuinTime * 3.1 + at.z * 3.0), cos(uRuinTime * 1.3 + at.z * 0.7)) / size;
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `varying vec3 vLeaf;\n${GRASS_SEASON_GLSL}\nvoid main() {`)
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{
  float grass = step(0.55, vLeaf.y);
  float turn = 0.5 + 0.5 * sin(vLeaf.z * 6.0);
  vec3 tint = mix(mix(vec3(0.62, 0.72, 0.6), vec3(0.95, 0.86, 0.58), turn * vLeaf.y * 2.0), vec3(1.0, 0.98, 0.75), grass);
  // Vedbenden er stedsegrøn; græsset visner.
  if (grass > 0.5) diffuseColor.rgb = grassSeason(diffuseColor.rgb, turn);
  diffuseColor.rgb *= tint * (0.45 + 0.6 * vLeaf.x);
}`,
      )
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);")
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= mix(0.45, 1.0, vLeaf.x);")
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>${SKIP_AO_GLSL}`);
  };
  m.customProgramCacheKey = () => "ruin-ivy";
  return m;
}
