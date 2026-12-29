import * as THREE from "three";
import { GROUND_LAYERS, loadGround } from "./groundLayers";
import { GRASS_SEASON_GLSL, groundUniforms } from "./season";
import { wetUniforms } from "./wetness";

/**
 * Kampestenene bruger deres egne fotoscannede teksturer og den bagte skygge (`_ao`). Oven i kommer det, der binder dem
 * til stedet: jord og græs kryber op ad foden i terrænets egne farver, mos på de fugtige flader, våd sten ved
 * vandlinjen og finere struktur tæt på.
 */
export function boulderMaterial(scan: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const { color, detail } = loadGround();
  const m = scan.clone();
  m.name = "ValleyRock";
  m.side = THREE.FrontSide;
  const layer = (name: (typeof GROUND_LAYERS)[number]) => GROUND_LAYERS.indexOf(name).toFixed(1);
  m.userData.ownWetness = true;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, wetUniforms, groundUniforms, { tRockColor: { value: color }, tRockDetail: { value: detail } });
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute float _ao;\nattribute vec4 foot;\nattribute vec4 land;\nvarying vec3 vRock;\nvarying vec3 vRockUp;\nvarying vec4 vLand;\nvarying vec3 vFoot;\nvoid main() {")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vRock = (instanceMatrix * vec4(position, 1.0)).xyz;
vRockUp = normalize(mat3(instanceMatrix) * normal);
vLand = land;
// Højden over jorden, over vandet og den bagte skygge.
vec2 rockOff = vRock.xz - instanceMatrix[3].xz;
vFoot = vec3(vRock.y - foot.x - dot(foot.yz, rockOff), vRock.y - foot.w, _ao);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `${GRASS_SEASON_GLSL}
uniform highp sampler2DArray tRockColor;
uniform highp sampler2DArray tRockDetail;
varying vec3 vRock;
varying vec3 vRockUp;
varying vec4 vLand;
varying vec3 vFoot;
float rockAo = 1.0;
float rockWet = 0.0;
float rockRain = 0.0;
uniform float uWet;
uniform float uDrops;
uniform float uWetTime;
float rockSoil = 0.0;
vec3 rockBend = vec3(0.0);
float rockHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float rockNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(rockHash(i), rockHash(i + vec2(1, 0)), f.x), mix(rockHash(i + vec2(0, 1)), rockHash(i + vec2(1, 1)), f.x), f.y); }
void main() {`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{
  vec3 up = normalize(vRockUp);
  float broad = rockNoise(vRock.xz * 0.7 + vRock.y * vec2(0.5, -0.4));
  float fine = 0.6 * rockNoise(vRock.xz * 3.1 + vRock.y * vec2(2.3, -1.9)) + 0.4 * rockNoise(vRock.xz * 9.0 + vRock.y * vec2(-6.0, 7.0));
  rockAo = pow(clamp(vFoot.z, 0.0, 1.0), 0.75);
  // De to sæt sten er brune og grå; i dalen er de samme bjergart.
  float gray = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  vec3 stone = mix(vec3(gray) * vec3(1.03, 1.0, 0.94), diffuseColor.rgb, 0.5) * (1.9 + 1.0 * broad);
  // Scanningens hvide laver og sorte revner er skarpere end jorden omkring: lys og mørke trækkes mod hinanden.
  stone *= pow(0.075 / (gray + 0.012), 0.5);
  // Finere struktur tæt på, hvor scanningen ikke rækker.
  float close = 1.0 - smoothstep(6.0, 26.0, length(cameraPosition - vRock));
  if (close > 0.0) {
    vec3 w = pow(abs(up), vec3(4.0));
    w /= w.x + w.y + w.z;
    vec3 q = vRock * 0.42;
    vec4 dy = texture(tRockDetail, vec3(q.xz, ${layer("rock")})), dx = texture(tRockDetail, vec3(q.zy, ${layer("rock")})), dz = texture(tRockDetail, vec3(q.xy, ${layer("rock")}));
    vec2 ny = dy.ag * 2.0 - 1.0, nx = dx.ag * 2.0 - 1.0, nz = dz.ag * 2.0 - 1.0;
    rockBend = (vec3(ny.x, 0.0, ny.y) * w.y + vec3(0.0, nx.y, nx.x) * w.x + vec3(nz.x, nz.y, 0.0) * w.z) * 0.55 * close;
    stone *= mix(1.0, 0.55 + 0.6 * (dy.b * w.y + dx.b * w.x + dz.b * w.z), close);
  }
  float moss = smoothstep(0.5, 0.85, max(up.y, 0.0) * 0.5 + max(-up.z, 0.0) * 0.12 + broad * 0.4 + (fine - 0.5) * 0.45 + vLand.w * 0.34 - 0.12 - smoothstep(0.5, 2.6, vFoot.x) * 0.1);
  stone = mix(stone, vec3(0.062, 0.085, 0.024) * mix(vec3(1.0), vLand.rgb, 0.6) * (0.55 + 0.95 * fine), moss * 0.85);
  // Foden: jord og græs i terrænets farver, ujævnt op ad stenen og længst op på de flader, der hælder.
  float climb = 0.13 + 0.38 * broad * (0.5 + 0.8 * max(up.y, 0.0));
  rockSoil = 1.0 - smoothstep(climb * 0.35, climb + 0.06, vFoot.x + (fine - 0.5) * 0.22);
  if (rockSoil > 0.0) {
    // Højden er med, så jorden ikke trækkes ud i striber på de lodrette sider.
    vec2 soilAt = vRock.xz + vRock.y * vec2(0.8, -0.6);
    vec3 dirt = texture(tRockColor, vec3(soilAt * 0.5, ${layer("dirt")})).rgb * vec3(0.63, 0.58, 0.46);
    vec3 grass = texture(tRockColor, vec3(soilAt * 0.26, ${layer("grass")})).rgb * vec3(1.0, 1.2, 0.62) * vLand.rgb;
    grass = grassSeason(grass, fine);
    stone = mix(stone, mix(dirt, grass, smoothstep(0.35, 0.65, fine * 0.6 + broad * 0.4)) * 0.85, rockSoil);
  }
  // Våd og mørk ved vandlinjen, med en grøn algestribe.
  rockWet = 1.0 - smoothstep(0.04, 0.42, vFoot.y + (fine - 0.5) * 0.3);
  stone *= mix(vec3(1.0), vec3(0.4, 0.46, 0.38), rockWet);
  // Regnen: hele stenen er mørk og blank, og vandet løber i render ned ad siderne.
  if (uWet > 0.0) {
    float steep = 1.0 - smoothstep(0.55, 0.9, up.y);
    float run = rockNoise(vec2((vRock.x + vRock.z) * 7.0 + 1.5 * broad, vRock.y * 1.1 + uWetTime * 0.9 * step(0.02, uDrops)));
    rockRain = uWet * (1.0 - 0.6 * rockSoil) * mix(0.7 + 0.3 * fine, 0.68 + 0.25 * smoothstep(0.35, 0.8, run), steep);
    stone *= mix(vec3(1.0), vec3(0.74, 0.75, 0.76), uWet * (1.0 - rockWet) * (0.75 + 0.25 * rockRain));
  }
  rockSoil *= 1.0 - rockWet;
  // Jorden ligger uden på stenen: den bagte skygge under kanten ville give en sort streg.
  rockAo = mix(rockAo, max(rockAo, 0.9), rockSoil);
  diffuseColor.rgb = stone;
}`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(mix(roughness, 0.24, rockRain), 0.28, rockWet);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n{ vec3 up = normalize(vRockUp); normal = normalize(mix(normal, normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0)), rockSoil * 0.85) + mat3(viewMatrix) * (rockBend - up * dot(rockBend, up)) * (1.0 - rockSoil)); }")
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= rockAo;\nreflectedLight.indirectSpecular *= mix(rockAo * rockAo, 2.2 * rockAo, rockRain);\nreflectedLight.directDiffuse *= mix(0.72, 1.0, smoothstep(0.1, 0.7, rockAo));");
  };
  m.customProgramCacheKey = () => "valley-boulder";
  return m;
}
