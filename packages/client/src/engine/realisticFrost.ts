import * as THREE from "three";
import {
  CABIN_SIZE,
  FROST_CABINS,
  FROST_LAKES,
  cabinFloor,
  ROCK_RADIUS,
  buildHeightGrid,
  forestDensity,
  lakeLevel,
  rockCenterY,
  type Prop,
  type ZoneDef,
} from "@onlinerpg/shared";
import { loadFrostKit } from "./assets";
import { FROST_KIT } from "./frostKit";
import { registerCutout } from "./cutouts";
import { smooth } from "./landCover";
import { loadGroundTextures, loadModel } from "./realisticWorld";

/**
 * Frostplateauet i den realistiske stil: snedækket terræn med fjeld på de stejle
 * steder og nålestrø under den tætte skov, glitter i sneen, frosne søer med
 * revner og bobler, graner og sten med et snelag, kæmpernes monolitter og de
 * forladte hytter (fra Blender-sættet frost_kit.glb, scripts/blender/build_frost.py).
 *
 * Sneen er et fælles lag ({@link addSnowLayer}), der lægges på alle materialer:
 * flader, der vender opad, bliver hvide; så ligger sneen rigtigt, uanset hvordan
 * modellen er drejet (se analysens afsnit om modelleringsprincipper).
 */

/** Delte værdier, som spillet opdaterer hver frame (glitteret følger lyset). */
export const frostUniforms = {
  uLight: { value: 1 },
  /** Sekunder; læses af three.js, hver gang uniformen sendes (vinden i træerne). */
  uTime: {
    get value() {
      return performance.now() / 1000;
    },
  },
};

const SNOW_GLSL = /* glsl */ `
float frostHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float frostNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(frostHash(i), frostHash(i + vec2(1, 0)), u.x), mix(frostHash(i + vec2(0, 1)), frostHash(i + vec2(1, 1)), u.x), u.y);
}
// Glitter: bittesmå, runde iskrystaller, der kun lyser, når de står rigtigt i forhold til
// kameraet (blinker, når man bevæger sig). Krystaller, der er mindre end en pixel, falmer ud,
// så glitteret ikke bliver til firkantede fnug på afstand.
float frostSparkle(vec3 wp, vec3 viewDir) {
  vec2 p = wp.xz * 55.0 + wp.y * 13.0;
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 c = vec2(frostHash(cell + 3.1), frostHash(cell + 7.7)) * 0.6 + 0.2;
  float fw = length(fwidth(p));
  float grain = 1.0 - smoothstep(0.05, 0.1 + fw * 0.6, length(f - c));
  float facet = frostHash(cell * 1.31 + floor(viewDir.xz * 22.0 + frostHash(cell) * 9.0));
  float near = 1.0 - smoothstep(0.35, 1.1, fw);
  return step(0.975, facet) * grain * near * (0.5 + 0.5 * frostHash(cell * 1.7)) * 1.4;
}
`;

/** Byggesættets farvekanal: `data` slår himmel og AO til, `wind` er vindens udsving i meter i grenspidserne. */
export interface FrostKitData {
  data?: boolean;
  wind?: number;
}

/** Sneens farve: gråhvid, ikke helt hvid (for hvid sne får eksponeringen til at brænde ud). */
const SNOW_ALBEDO = "vec3(0.80, 0.83, 0.88)";

/**
 * Lægger sne på et materiale: opadvendte flader bliver hvide med en svag
 * blålig kant, og sneen glitrer. `amount` 0–1 skubber grænsen; støj gør kanten
 * uregelmæssig. Materialet klones ikke; kald med en kopi, hvis originalen deles.
 */
export function addSnowLayer(material: THREE.MeshStandardMaterial, amount = 0.6, key = "snow", kit: FrostKitData = {}) {
  const data = kit.data ?? false;
  const wind = kit.wind ?? 0;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = { value: amount };
    shader.uniforms.uLight = frostUniforms.uLight;
    shader.uniforms.uTime = frostUniforms.uTime;
    let vs = shader.vertexShader.replace("void main() {", "varying vec3 vSnowPos;\nvoid main() {");
    if (data) {
      // Byggesættets farvekanal (COLOR_0): R vind, G himmel (sne må ligge), B ambient occlusion.
      vs = vs
        .replace("void main() {", "attribute vec4 color;\n#ifdef FROST_MODEL_Y\nattribute float aModelY;\n#endif\nvarying vec3 vFrostData;\nvarying float vLocalY;\nuniform float uTime;\nvoid main() {")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
vFrostData = color.rgb;
#ifdef FROST_MODEL_Y
vLocalY = aModelY;
#else
vLocalY = 100.0;
#endif
${
  wind > 0
    ? `{
  #ifdef USE_INSTANCING
  vec2 windAt = instanceMatrix[3].xz;
  #else
  vec2 windAt = modelMatrix[3].xz;
  #endif
  float ph = dot(windAt, vec2(0.37, 0.71));
  // Vindstød: langsom bølge hen over skoven og hurtig rysten i grenspidserne.
  float gust = 0.55 + 0.45 * sin(uTime * 0.45 + dot(windAt, vec2(0.05, 0.03)));
  float w = color.r * color.r * ${wind.toFixed(3)} * gust;
  transformed.x += (sin(uTime * 1.6 + ph) * 0.8 + sin(uTime * 4.1 + ph * 2.3 + transformed.y) * 0.25) * w;
  transformed.z += (cos(uTime * 1.3 + ph * 1.3) * 0.6 + sin(uTime * 3.7 + ph + transformed.x) * 0.25) * w;
  transformed.y += sin(uTime * 2.9 + ph + transformed.x * 2.0) * w * 0.35;
}`
    : ""
}`,
        );
    }
    shader.vertexShader = (wind > 0.1 ? "#define FROST_MODEL_Y\n" : "") + vs
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
vec4 snowWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
snowWorld = instanceMatrix * snowWorld;
#endif
vSnowPos = (modelMatrix * snowWorld).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `${SNOW_GLSL}\nuniform float uSnow;\nuniform float uLight;\nvarying vec3 vSnowPos;\n${data ? "varying vec3 vFrostData;\nvarying float vLocalY;\n" : ""}void main() {`)
      .replace(
        "#include <normal_fragment_begin>",
        // Sneen følger fladens egen normal, ikke normalkortet: kortets detaljer udglattes på afstand
        // (mipmaps), så sneen ellers ville ligge på træerne langt væk og forsvinde, når man kom tæt på.
        `#include <normal_fragment_begin>
vec3 snowWorldN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
${
  wind > 0.1
    ? // De nederste kviste ligger under sneen; ellers står de som flade, hvide plader på jorden.
      "if (vLocalY < 0.45) discard;"
    : ""
}
${
  wind > 0.1
    ? // Kvistkortene er tynde, tosidede planer: sneen ligger på kortets overside, uanset hvilken side man ser.
      "snowWorldN.y = max(snowWorldN.y, -snowWorldN.y * 0.8) + 0.25;"
    : ""
}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
float snowEdge = frostNoise(vSnowPos.xz * 1.3 + vSnowPos.y * 0.7) * 0.35 + frostNoise(vSnowPos.xz * 7.0) * 0.12;
float snowMask = smoothstep(0.75 - uSnow * 0.6, 0.95 - uSnow * 0.55, snowWorldN.y + snowEdge - 0.2);
${data ? `snowMask *= smoothstep(${wind > 0.1 ? "0.05, 0.45" : "0.2, 0.75"}, vFrostData.g);` : ""}
diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_ALBEDO}, snowMask);
${data ? "diffuseColor.rgb *= mix(1.0, vFrostData.b, 0.6);" : ""}
float snowRough = mix(roughnessFactor, 0.72, snowMask);
roughnessFactor = snowRough;
vec3 snowView = normalize(cameraPosition - vSnowPos);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += vec3(0.9, 0.95, 1.0) * frostSparkle(vSnowPos, snowView) * snowMask * (0.25 + 1.6 * uLight);`,
      );
  };
  material.customProgramCacheKey = () => `frost-${key}-${amount}-${data}-${wind}`;
  material.needsUpdate = true;
  return material;
}

// ---------------------------------------------------------------- terræn

/**
 * Terræn fra samme højdegitter som kollisionen. Hvert hjørne får en blanding af
 * sne, fjeld (stejlt) og nålestrø/frossen jord (under den tætte skov).
 */
export function createFrostTerrain(zone: ZoneDef): THREE.Mesh {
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
      const a = iz * (n + 1) + ix;
      const b = a + 1;
      const c = a + n + 1;
      const d = c + 1;
      // Samme diagonal (10-01) som Rapiers heightfield.
      indices.push(a, c, b, b, c, d);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const normals = geo.getAttribute("normal");
  const splat = new Float32Array((n + 1) * (n + 1) * 3);
  for (let i = 0; i < (n + 1) * (n + 1); i++) {
    const x = positions[i * 3]!;
    const z = positions[i * 3 + 2]!;
    const slope = 1 - normals.getY(i);
    const rock = smooth(0.28, 0.48, slope);
    // Under tæt skov når sneen ikke helt ned: nålestrø og frossen jord.
    const litter = (1 - rock) * smooth(0.55, 0.95, forestDensity(x, z)) * 0.75;
    const snow = Math.max(0, 1 - rock - litter);
    splat.set([snow, rock, litter], i * 3);
  }
  geo.setAttribute("splat", new THREE.BufferAttribute(splat, 3));

  const mesh = new THREE.Mesh(geo, frostTerrainMaterial());
  mesh.receiveShadow = true;
  return mesh;
}

function frostTerrainMaterial(): THREE.MeshStandardMaterial {
  const tex = loadGroundTextures();
  const used = ["rockD", "rockN", "rockR", "dirtD", "dirtN", "dirtR"] as const;
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    for (const k of used) shader.uniforms[`t${k}`] = { value: tex[k] };
    shader.uniforms.uLight = frostUniforms.uLight;
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute vec3 splat;\nvarying vec3 vSplat;\nvarying vec3 vGroundPos;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSplat = splat;\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `${used.map((k) => `uniform sampler2D t${k};`).join("\n")}
uniform float uLight;
varying vec3 vSplat;
varying vec3 vGroundPos;
${SNOW_GLSL}
// Sneens højde (0-1) til farve og normal: driver, vindriller langs vinden og små klumper.
float snowHeight(vec2 p) {
  float big = frostNoise(p * 0.35) * 0.45 + frostNoise(p * 1.1) * 0.2;
  vec2 w = vec2(0.82, 0.57);
  float warp = frostNoise(p * 0.6) * 3.0;
  float ripple = sin(dot(p, w) * 5.5 + warp) * 0.5 + 0.5;
  ripple *= smoothstep(0.35, 0.75, frostNoise(p * 0.18 + 3.0));
  float bumps = frostNoise(p * 3.7) * 0.6 + frostNoise(p * 9.0) * 0.3 + frostNoise(p * 23.0) * 0.1;
  return big + ripple * 0.14 + bumps * 0.21;
}
vec4 layer(sampler2D t, vec2 p, float s) {
  return mix(texture2D(t, p * s), texture2D(t, p * s * 0.23 + 0.37), 0.35);
}
// Triplanar: klippevægge får teksturen fra siden, så den ikke strækkes.
vec4 triplanar(sampler2D t, vec3 p, vec3 n, float s) {
  vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
  return texture2D(t, p.zy * s) * w.x + texture2D(t, p.xz * s) * w.y + texture2D(t, p.xy * s) * w.z;
}
void main() {`,
      )
      .replace(
        "#include <map_fragment>",
        `vec2 gp = vGroundPos.xz;
vec3 geoN = normalize(cross(dFdx(vGroundPos), dFdy(vGroundPos)));
vec3 rD = triplanar(trockD, vGroundPos, geoN, 0.11).rgb;
// Koldt fjeld: mosgrønt og varmt fjernes, og stenen bliver gråblå.
rD = mix(vec3(dot(rD, vec3(0.3, 0.55, 0.15))), rD, 0.2) * vec3(0.86, 0.92, 1.02) * 1.1;
vec3 lD = layer(tdirtD, gp, 0.22).rgb * vec3(0.55, 0.5, 0.46);
// Sneen: store driver, vindriller (sastrugi) på tværs af vinden, små klumper og skorpe.
float drift = snowHeight(gp);
float crust = frostNoise(gp * 4.3 + 11.0) * 0.6 + frostNoise(gp * 13.0) * 0.4;
vec3 sD = ${SNOW_ALBEDO} * (0.9 + 0.16 * drift);
// Blåt i lavningerne og i læ, lysere på kammene; lidt mat, gråligere skorpe i pletter.
sD = mix(sD * vec3(0.82, 0.9, 1.08), sD * vec3(1.03, 1.03, 1.02), smoothstep(0.3, 0.72, drift));
sD *= mix(1.0, 0.94, smoothstep(0.55, 0.8, frostNoise(gp * 0.09 + 5.0)) * crust);
// Højdeblanding: fjeldet stikker op gennem sneen, hvor det er lyst/højt.
vec3 sw = vSplat + vec3(drift * 0.3, dot(rD, vec3(0.33)) * 0.4, dot(lD, vec3(0.33)) * 0.3);
sw = max(sw - max(max(sw.x, sw.y), sw.z) + 0.22, 0.0);
sw /= (sw.x + sw.y + sw.z);
diffuseColor.rgb *= sD * sw.x + rD * sw.y + lD * sw.z;`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `float roughnessFactor = 0.78 * sw.x + triplanar(trockR, vGroundPos, geoN, 0.11).r * sw.y + layer(tdirtR, gp, 0.22).r * sw.z;`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `{
  vec3 tn = (vec3(0.5, 0.5, 1.0) * sw.x + triplanar(trockN, vGroundPos, geoN, 0.11).xyz * sw.y + layer(tdirtN, gp, 0.22).xyz * sw.z) * 2.0 - 1.0;
  // Sneens relief (driver, riller, klumper) som normal ud fra højden.
  float e = 0.04;
  vec2 g = vec2(snowHeight(gp + vec2(e, 0.0)) - snowHeight(gp - vec2(e, 0.0)), snowHeight(gp + vec2(0.0, e)) - snowHeight(gp - vec2(0.0, e))) / (2.0 * e);
  // Detaljerne tones ned på afstand, så de ikke flimrer.
  float relief = 0.16 * (1.0 - smoothstep(25.0, 70.0, length(cameraPosition - vGroundPos)) * 0.6);
  tn.xy -= g * relief * sw.x;
  vec3 T = mat3(viewMatrix) * vec3(1.0, 0.0, 0.0);
  T = normalize(T - normal * dot(normal, T));
  vec3 B = mat3(viewMatrix) * vec3(0.0, 0.0, 1.0);
  B = normalize(B - normal * dot(normal, B) - T * dot(T, B));
  normal = normalize(T * tn.x + B * tn.y + normal * tn.z);
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += vec3(0.9, 0.95, 1.0) * frostSparkle(vGroundPos, normalize(cameraPosition - vGroundPos)) * sw.x * (0.25 + 1.6 * uLight);`,
      );
  };
  material.customProgramCacheKey = () => "frost-terrain";
  return material;
}

// ---------------------------------------------------------------- is

/**
 * De frosne søer: en flade lige over terrænet med mørk dybde, hvide revner,
 * indfrosne bobler, rimfrost og fygesne i pletter og sne langs bredden.
 * Refleksionerne kommer fra HDRI-himlen (scene.environment).
 */
export function createFrostIce(): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: "#1d3a4c", roughness: 0.12, metalness: 0, envMapIntensity: 1.2 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLight = frostUniforms.uLight;
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying vec3 vIcePos;\nvarying vec2 vIceUv;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvIcePos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvIceUv = uv;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `${SNOW_GLSL}
uniform float uLight;
varying vec3 vIcePos;
varying vec2 vIceUv;
// Revner: kanterne mellem cellerne i et voronoi-mønster.
float cracks(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  float d1 = 8.0; float d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y));
    vec2 r = o + vec2(frostHash(i + o), frostHash(i + o + 7.3)) - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return 1.0 - smoothstep(0.0, 0.025, sqrt(d2) - sqrt(d1));
}
void main() {`,
      )
      .replace(
        "#include <map_fragment>",
        `vec2 ip = vIcePos.xz;
vec3 view = normalize(cameraPosition - vIcePos);
// Afstand til bredden (uv 0,5 er midten; kanten er ved radius 0,5).
float rim = length(vIceUv - 0.5) * 2.0;
// Dybde: mørkere mod midten; et lag bobler lige under overfladen forskydes med synsvinklen (parallakse).
vec2 deep = ip + view.xz / max(view.y, 0.2) * 0.35;
// Runde bobler i to størrelser, kun i nogle celler.
float bubbles = step(0.975, frostHash(floor(deep * 7.0))) * smoothstep(0.22, 0.08, length(fract(deep * 7.0) - 0.5)) * 0.45
  + step(0.96, frostHash(floor(deep * 2.5 + 4.0))) * smoothstep(0.3, 0.12, length(fract(deep * 2.5 + 4.0) - 0.5)) * 0.2;
vec3 ice = mix(vec3(0.05, 0.16, 0.22), vec3(0.14, 0.32, 0.4), rim * 0.8 + frostNoise(ip * 0.15) * 0.3);
ice += vec3(0.55, 0.7, 0.78) * bubbles;
// Få, lange revner med enkelte fine forgreninger, kun i nogle områder af isen.
float crack = max(cracks(ip * 0.14) * 0.55, cracks(ip * 0.6 + 3.0) * 0.22) * smoothstep(0.45, 0.75, frostNoise(ip * 0.12 + 9.0));
ice = mix(ice, vec3(0.75, 0.85, 0.9), crack);
// Fygesne i pletter og sne langs bredden.
float dust = smoothstep(0.66, 0.9, frostNoise(ip * 0.2) * 0.7 + frostNoise(ip * 1.4) * 0.3) * 0.7;
float shore = smoothstep(0.82, 0.99, rim + frostNoise(ip * 0.8) * 0.1);
float snowy = max(dust * 0.85, shore);
diffuseColor.rgb = mix(ice, ${SNOW_ALBEDO}, snowy);`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(0.06 + crack * 0.3, 0.75, snowy);")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += vec3(0.9, 0.95, 1.0) * frostSparkle(vIcePos, view) * snowy * (0.25 + 1.6 * uLight);`,
      );
  };
  material.customProgramCacheKey = () => "frost-ice";
  for (const lake of FROST_LAKES) {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(lake.r + 0.6, 72), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(lake.x, lakeLevel(lake) + 0.03, lake.z);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

// ---------------------------------------------------------------- træer, sten og ruiner

const PINES = ["Pine_1", "Pine_3", "Pine_5"];
const ROCKS = ["Rock_Medium_1", "Rock_Medium_2", "Rock_Medium_3"];

/** Kopier af en models materialer med sne på (originalerne bruges også i Lindevang). */
async function snowyModel(name: string, amount: number) {
  const model = await loadModel(name);
  return {
    height: model.height,
    parts: model.parts.map((p) => {
      const m = (p.material as THREE.MeshStandardMaterial).clone();
      // Granernes nåle er lidt mørkere og koldere i frosten.
      if (m.map && /leaf|leaves/i.test(m.name)) m.color.multiplyScalar(0.8).lerp(new THREE.Color("#5f7a72"), 0.25);
      // Stammerne: mørk, kold bark i stedet for den varme, rødbrune.
      else m.color.multiplyScalar(0.55).lerp(new THREE.Color("#3b3430"), 0.4);
      return { ...p, material: addSnowLayer(m, amount, `${name}-${amount}`) };
    }),
  };
}

async function snowyInstances(group: THREE.Group, name: string, matrices: THREE.Matrix4[], amount: number) {
  if (matrices.length === 0) return;
  const model = await snowyModel(name, amount);
  const m = new THREE.Matrix4();
  for (const part of model.parts) {
    const im = new THREE.InstancedMesh(part.geometry, part.material, matrices.length);
    matrices.forEach((matrix, i) => im.setMatrixAt(i, m.multiplyMatrices(matrix, part.matrix)));
    im.castShadow = true;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  }
}

/**
 * Graner, sten, kæmpernes monolitter, hytterne og snedriver ved foden af det hele.
 * Modellerne hentes i baggrunden; gruppen fyldes, når de er klar.
 */
export function createFrostProps(zone: ZoneDef, layout: Prop[]): THREE.Group {
  const group = new THREE.Group();
  group.add(createFrostIce(), createFrostStructures(layout));
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  void (async () => {
    if (FROST_KIT) {
      // Graner og døde løvtræer fra Blender-sættet; de døde står spredt i åbent land.
      const kit = await frostKit();
      const byKitTree = new Map<string, THREE.Matrix4[]>();
      layout.forEach((p, i) => {
        if (p.kind !== "tree") return;
        const r = ((i * 2654435761) >>> 0) / 4294967296;
        const name = forestDensity(p.x, p.z) < 0.45 && r < 0.12 ? DEAD_TREES[i % DEAD_TREES.length]! : SPRUCES[i % SPRUCES.length]!;
        q.setFromAxisAngle(up, p.rotY);
        const list = byKitTree.get(name) ?? [];
        list.push(new THREE.Matrix4().compose(pos.set(p.x, p.y - 0.15, p.z), q, scl.setScalar(p.scale * 0.9)));
        byKitTree.set(name, list);
      });
      // Klippestenene passer til kollisionens kugle (radius ROCK_RADIUS, toppen ca. 1,1 m over jorden ved skala 1).
      layout.forEach((p, i) => {
        if (p.kind !== "rock") return;
        const name = BOULDERS[i % BOULDERS.length]!;
        q.setFromAxisAngle(up, p.rotY);
        const list = byKitTree.get(name) ?? [];
        list.push(new THREE.Matrix4().compose(pos.set(p.x, p.y - 0.05 * p.scale, p.z), q, scl.setScalar(p.scale * 0.95)));
        byKitTree.set(name, list);
      });
      for (const [name, list] of byKitTree) addKitInstances(group, kit.get(name), list);
    }
    const heights = new Map(await Promise.all(PINES.map(async (n) => [n, (await loadModel(n)).height] as const)));
    const byTree = new Map<string, THREE.Matrix4[]>();
    layout.forEach((p, i) => {
      if (p.kind !== "tree" || FROST_KIT) return;
      const name = PINES[i % PINES.length]!;
      // Granerne er 7 til 12 m høje.
      const s = (8 * p.scale) / heights.get(name)!;
      q.setFromAxisAngle(up, p.rotY);
      const list = byTree.get(name) ?? [];
      list.push(new THREE.Matrix4().compose(pos.set(p.x, p.y - 0.2, p.z), q, scl.setScalar(s)));
      byTree.set(name, list);
    });
    const byRock = new Map<string, THREE.Matrix4[]>();
    layout.forEach((p, i) => {
      if (p.kind !== "rock" || FROST_KIT) return;
      const name = ROCKS[i % ROCKS.length]!;
      q.setFromEuler(new THREE.Euler(0, p.rotY, 0));
      const list = byRock.get(name) ?? [];
      list.push(new THREE.Matrix4().compose(pos.set(p.x, rockCenterY(p) - ROCK_RADIUS * p.scale * 0.6, p.z), q, scl.setScalar(p.scale * 0.95)));
      byRock.set(name, list);
    });
    await Promise.all([
      ...[...byTree].map(([name, list]) => snowyInstances(group, name, list, 0.4)),
      ...[...byRock].map(([name, list]) => snowyInstances(group, name, list, 0.75)),
    ]);
  })();
  group.add(createSnowDrifts(zone, layout));
  return group;
}

/** Snedriver: bløde bunker ved foden af sten, træer, monolitter og hytter, så de ikke står skarpt på sneen. */
function createSnowDrifts(zone: ZoneDef, layout: Prop[]): THREE.InstancedMesh {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  // Lidt skæv bunke: fladere på den ene side (vinden).
  const p = geo.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setY(i, y < 0 ? y * 0.2 : y);
    p.setX(i, p.getX(i) * (1 + 0.25 * Math.max(0, p.getZ(i))));
  }
  geo.computeVertexNormals();
  // Normalerne bøjes næsten lodret op, så driven lyses som sneen omkring den og glider
  // usynligt ud i terrænet i stedet for at stå som en klump med egen skygge.
  const n = geo.getAttribute("normal");
  for (let i = 0; i < n.count; i++) {
    const v = new THREE.Vector3(n.getX(i) * 0.3, Math.max(n.getY(i), 0) * 0.7 + 0.3, n.getZ(i) * 0.3).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  const material = addSnowLayer(new THREE.MeshStandardMaterial({ color: "#ccd3dc", roughness: 0.8 }), 1, "drift");
  const mats: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const add = (x: number, z: number, rx: number, rz: number, h: number, rot: number) => {
    q.setFromAxisAngle(up, rot);
    mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, zone.height(x, z) - h * 0.35, z), q, new THREE.Vector3(rx, h, rz)));
  };
  layout.forEach((prop, i) => {
    const r = ((i * 7919) % 1000) / 1000;
    // Ved træerne: en lav, bred vold af fygesne på læsiden af stammen.
    if (prop.kind === "tree" && r < 0.55) add(prop.x + 0.35, prop.z - 0.45, 1.1 * prop.scale, 0.95 * prop.scale, 0.22, r * 6);
    // Kæmpetrinene skal stå frit som en platform; de andre kasser får en drive ved foden.
    else if (prop.kind === "block" && prop.part !== "giant_step" && prop.part !== "cabin_wall") {
      const big = Math.max(prop.sx, prop.sz);
      add(prop.x + Math.sin(prop.rotY) * 0.3, prop.z + Math.cos(prop.rotY) * 0.3, big * 0.75, Math.min(prop.sx, prop.sz) * 0.9 + 0.8, 0.8, prop.rotY);
    }
  });
  const mesh = new THREE.InstancedMesh(geo, material, mats.length);
  mats.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

// ---------------------------------------------------------------- byggesættet fra Blender

const SPRUCES = ["spruce_1", "spruce_2", "spruce_3", "spruce_4", "spruce_5"];
const DEAD_TREES = ["dead_tree_1", "dead_tree_2"];
/** Klippesten fra Blender (ca. 1,8 m brede og 1,1 m høje ved skala 1, begravet 0,3 m). */
const BOULDERS = ["boulder_1", "boulder_2", "boulder_3", "boulder_4", "boulder_5"];
/** Monolitternes højde i sættet (scripts/blender/build_frost.py); kassen vælger den nærmeste. */
const MONOLITHS = [
  { name: "monolith_broken", h: 4.5 },
  { name: "monolith_a", h: 8 },
  { name: "monolith_b", h: 10.5 },
  { name: "monolith_c", h: 13 },
];
/** Sne pr. materiale i sættet (0 = ingen) og vind i meter i grenspidserne. */
const KIT_SNOW: Record<string, number> = { Klippe: 0.5, Kaempesten: 0.65, Runer: 0.65, Bjaelke: 0.7, Braedder: 0.95, Granbark: 0.4, Kvist: 0.9, Doedbark: 0.55, Sne: 1 };
const KIT_WIND: Record<string, number> = { Kvist: 0.14, Doedbark: 0.06 };

interface KitModule {
  parts: { geometry: THREE.BufferGeometry; material: THREE.Material; matrix: THREE.Matrix4 }[];
}

let kitPromise: Promise<Map<string, KitModule>> | null = null;

/** Henter byggesættet én gang og gør materialerne klar: snelag, himmel, AO og vind fra farvekanalen. */
function frostKit(): Promise<Map<string, KitModule>> {
  kitPromise ??= loadFrostKit().then((scene) => {
    scene.updateMatrixWorld(true);
    const materials = new Map<THREE.Material, THREE.Material>();
    const prepare = (src: THREE.MeshStandardMaterial) => {
      let m = materials.get(src);
      if (m) return m;
      const mat = src.clone();
      // Farvekanalen er data (vind, himmel, AO), ikke farve.
      mat.vertexColors = false;
      if (mat.alphaTest > 0 || src.name === "Kvist" || src.name === "Runer") {
        mat.alphaTest = 0.5;
        mat.alphaToCoverage = true;
        mat.transparent = false;
      }
      // Granens kviste er matte; uden det glinser de som våde blade i aftenlyset.
      if (src.name === "Kvist") mat.roughness = Math.max(mat.roughness, 0.85);
      if (src.name === "Runer") {
        // Runer og sprækker ligger 1 cm over stenen; skub dem frem i dybden, så de ikke flimrer.
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = -2;
        mat.polygonOffsetUnits = -2;
      }
      const snow = KIT_SNOW[src.name] ?? 0;
      if (snow > 0) addSnowLayer(mat, snow, `kit-${src.name}`, { data: true, wind: KIT_WIND[src.name] ?? 0 });
      materials.set(src, mat);
      return mat;
    };
    const out = new Map<string, KitModule>();
    for (const node of scene.children) {
      const parts: KitModule["parts"] = [];
      node.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const matrix = mesh.matrixWorld.clone();
        // Kvistene får deres højde i modellen (over stammens fod), så de nederste kan skjules i sneen.
        if ((mesh.material as THREE.Material).name === "Kvist" && !mesh.geometry.getAttribute("aModelY")) {
          const pos = mesh.geometry.getAttribute("position");
          const ys = new Float32Array(pos.count);
          const v = new THREE.Vector3();
          for (let i = 0; i < pos.count; i++) ys[i] = v.fromBufferAttribute(pos, i).applyMatrix4(matrix).y;
          mesh.geometry.setAttribute("aModelY", new THREE.BufferAttribute(ys, 1));
        }
        // Sneen, der er føget ind ad hyttedøren, trykkes fladere, så den ikke ligger som en top i døren.
        if (node.name === "cabin" && (mesh.material as THREE.Material).name === "Sne") matrix.premultiply(new THREE.Matrix4().makeScale(1, 0.4, 1));
        parts.push({ geometry: mesh.geometry, material: prepare(mesh.material as THREE.MeshStandardMaterial), matrix });
      });
      out.set(node.name, { parts });
    }
    return out;
  });
  return kitPromise;
}

function addKitInstances(group: THREE.Group, mod: KitModule | undefined, matrices: THREE.Matrix4[]) {
  if (!mod || matrices.length === 0) return;
  const m = new THREE.Matrix4();
  for (const part of mod.parts) {
    const im = new THREE.InstancedMesh(part.geometry, part.material, matrices.length);
    matrices.forEach((matrix, i) => im.setMatrixAt(i, m.multiplyMatrices(matrix, part.matrix)));
    // Isen kaster ikke skygge (den er lys og tynd); alt andet gør.
    im.castShadow = (part.material as THREE.Material).name !== "Is";
    if ((part.material as THREE.Material).alphaTest > 0) registerCutout(im);
    im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  }
}

/** Kæmpernes sten og hytterne fra sættet, skaleret til kollisionens kasser. Brudstykker ved de væltede sten. */
function kitStructures(layout: Prop[]): THREE.Group {
  const group = new THREE.Group();
  void frostKit().then((kit) => {
    const byName = new Map<string, THREE.Matrix4[]>();
    const add = (name: string, x: number, y: number, z: number, rotY: number, sx: number, sy: number, sz: number) => {
      const list = byName.get(name) ?? [];
      list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(sx, sy, sz)));
      byName.set(name, list);
    };
    layout.forEach((p, i) => {
      if (p.kind !== "block") return;
      if (p.part === "cabin_wall") return;
      else if (p.part === "giant_step") add("giant_step", p.x, p.y, p.z, p.rotY, p.sx / 8, p.sy, p.sz / 6);
      else if (p.part === "monolith_fallen") {
        add("monolith_fallen", p.x, p.y + 0.3, p.z, p.rotY, p.sx / 1.8, p.sy / 1.8, p.sz / 9);
        // Brudstykker langs siden af den væltede sten.
        const c = Math.cos(p.rotY);
        const sn = Math.sin(p.rotY);
        const side = i % 2 ? 1 : -1;
        add(BOULDERS[i % BOULDERS.length]!, p.x + c * 2.2 * side + sn * 2, p.y, p.z - sn * 2.2 * side + c * 2, p.rotY + 1.3, 0.75, 0.6, 0.75);
      } else if (p.part === "monolith") {
        const mono = MONOLITHS.reduce((a, b) => (Math.abs(b.h - p.sy) < Math.abs(a.h - p.sy) ? b : a));
        add(mono.name, p.x, p.y, p.z, p.rotY, p.sx / 2.2, p.sy / mono.h, p.sz / 1.6);
        if (mono.name === "monolith_broken") add("boulder_2", p.x + 1.8, p.y, p.z + 1.2, p.rotY + 2.1, 0.7, 0.6, 0.7);
      }
    });
    FROST_CABINS.forEach((c, i) => add("cabin", c.x, cabinFloor(i), c.z, c.rotY, 1, 1, 1));
    for (const [name, list] of byName) addKitInstances(group, kit.get(name), list);
  });
  group.add(createCabinLights());
  return group;
}

const cabinLights: { light: THREE.PointLight; glow: THREE.Sprite; phase: number }[] = [];

/**
 * Et varmt skær ved hver hyttedør (lanternen, som nogen har glemt at slukke) og et
 * svagt lys inde i hytten, så man kan se sig omkring derinde. Kraftigst om natten.
 */
function createCabinLights(): THREE.Group {
  const group = new THREE.Group();
  const glowTex = glowTexture();
  FROST_CABINS.forEach((c, i) => {
    const cos = Math.cos(c.rotY);
    const sin = Math.sin(c.rotY);
    const at = (lx: number, y: number, lz: number) => new THREE.Vector3(c.x + lx * cos + lz * sin, cabinFloor(i) + y, c.z - lx * sin + lz * cos);
    const lantern = new THREE.PointLight("#ffb46b", 0, 11, 1.6);
    lantern.position.copy(at(1.3, 1.9, 3.35));
    const inside = new THREE.PointLight("#ff9f5a", 0, 7, 1.2);
    inside.position.copy(at(-0.8, 1.6, -1.2));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: "#ffb870", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    glow.position.copy(lantern.position);
    glow.scale.setScalar(0.9);
    group.add(lantern, inside, glow);
    cabinLights.push({ light: lantern, glow, phase: i * 1.7 }, { light: inside, glow, phase: i * 2.9 + 1 });
  });
  return group;
}

function glowTexture(): THREE.Texture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5) / (size / 2);
      const a = Math.max(0, 1 - d) ** 2.2;
      data.set([255, 255, 255, Math.round(a * 255)], (y * size + x) * 4);
    }
  const tex = new THREE.DataTexture(data, size, size);
  tex.needsUpdate = true;
  return tex;
}

/** Hyttelysets styrke følger mørket og blafrer lidt, som en flamme. */
export function updateFrostCabinLights(darkness: number, time: number) {
  const base = 0.25 + 0.75 * smooth(0.1, 0.7, darkness);
  for (const l of cabinLights) {
    const flicker = 0.86 + 0.1 * Math.sin(time * 7.3 + l.phase) + 0.04 * Math.sin(time * 17.1 + l.phase * 3);
    const inside = l.light.distance < 9;
    l.light.intensity = (inside ? 7 : 9) * base * flicker;
    if (!inside) (l.glow.material as THREE.SpriteMaterial).opacity = (0.35 + 0.65 * base) * flicker;
  }
}

/** Kæmpernes sten (monolitter, trin) og hytterne. Fra Blender-sættet, ellers pladsholdere i samme mål som kollisionen. */
function createFrostStructures(layout: Prop[]): THREE.Group {
  if (FROST_KIT) return kitStructures(layout);
  const group = new THREE.Group();
  const tex = loadGroundTextures();
  const stone = new THREE.MeshStandardMaterial({ color: "#8f969e", roughness: 0.9 });
  addSnowLayer(stone, 0.65, "stone");
  // Stenteksturen lægges på (triplanar) før snelaget i samme shader.
  const snowCompile = stone.onBeforeCompile;
  stone.onBeforeCompile = (shader, renderer) => {
    shader.uniforms.tRock = { value: tex.rockD };
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying vec3 vStonePos;\nvarying vec3 vStoneN;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvStonePos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvStoneN = normalize(mat3(modelMatrix) * objectNormal);");
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform sampler2D tRock;\nvarying vec3 vStonePos;\nvarying vec3 vStoneN;\nvoid main() {")
      .replace(
        "#include <map_fragment>",
        `vec3 stw = pow(abs(vStoneN), vec3(4.0)); stw /= stw.x + stw.y + stw.z;
vec3 stp = vStonePos * 0.18;
vec3 stc = texture2D(tRock, stp.zy).rgb * stw.x + texture2D(tRock, stp.xz).rgb * stw.y + texture2D(tRock, stp.xy).rgb * stw.z;
// Koldt, gråblåt fjeld: mosgrønt fjernes, og rimfrost lyser sprækkernes kanter op.
float stl = dot(stc, vec3(0.3, 0.55, 0.15));
diffuseColor.rgb *= mix(vec3(stl), stc, 0.25) * vec3(0.92, 0.97, 1.08) * 1.5;`,
      );
    snowCompile.call(stone, shader, renderer);
  };
  stone.customProgramCacheKey = () => "frost-giant-stone";

  const wood = addSnowLayer(new THREE.MeshStandardMaterial({ color: "#4a3a2c", roughness: 0.95 }), 0.7, "cabin-wood");
  const dark = new THREE.MeshStandardMaterial({ color: "#14110e", roughness: 1 });

  FROST_CABINS.forEach((c, i) =>
    group.add(cabinPlaceholder({ kind: "block", x: c.x, y: cabinFloor(i), z: c.z, rotY: c.rotY, sx: CABIN_SIZE.sx, sy: CABIN_SIZE.sy, sz: CABIN_SIZE.sz }, wood, dark)),
  );
  group.add(createCabinLights());
  for (const p of layout) {
    if (p.kind !== "block" || p.part === "cabin_wall") continue;
    // Monolitter er lidt skæve og smallere foroven.
    const geo = new THREE.BoxGeometry(p.sx, p.sy, p.sz, 2, 4, 2);
    const pos = geo.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / p.sy + 0.5;
      const taper = p.part === "monolith" ? 1 - t * 0.18 : 1;
      pos.setX(i, pos.getX(i) * taper);
      pos.setZ(i, pos.getZ(i) * taper);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, stone);
    mesh.position.set(p.x, p.y + p.sy / 2, p.z);
    mesh.rotation.y = p.rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** En forladt bjælkehytte som pladsholder: vægge, et sadeltag under sne og en mørk dør på klem. */
function cabinPlaceholder(p: Extract<Prop, { kind: "block" }>, wood: THREE.Material, dark: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const wallH = CABIN_SIZE.sy * 0.62;
  const walls = new THREE.Mesh(new THREE.BoxGeometry(p.sx, wallH, p.sz), wood);
  walls.position.y = wallH / 2;
  const roofH = CABIN_SIZE.sy - wallH + 0.4;
  const shape = new THREE.Shape();
  shape.moveTo(-p.sx / 2 - 0.45, 0);
  shape.lineTo(0, roofH);
  shape.lineTo(p.sx / 2 + 0.45, 0);
  shape.lineTo(-p.sx / 2 - 0.45, 0);
  const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: p.sz + 0.9, bevelEnabled: false });
  roofGeo.translate(0, 0, -(p.sz + 0.9) / 2);
  const roof = new THREE.Mesh(roofGeo, wood);
  roof.position.y = wallH;
  // Taget er ved at give efter under sneen.
  roof.rotation.z = 0.04;
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.9), dark);
  door.position.set(0.6, 0.95, p.sz / 2 + 0.01);
  door.rotation.y = 0.35;
  g.add(walls, roof, door);
  g.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  g.position.set(p.x, p.y, p.z);
  g.rotation.y = p.rotY;
  return g;
}

