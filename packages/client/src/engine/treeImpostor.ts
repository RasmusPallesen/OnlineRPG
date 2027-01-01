import * as THREE from "three";
import type { TreeSpecies } from "./fractalTree";
import { LEAF_SEASON_GLSL, TWIG_GRAIN_GLSL, TWIG_SHARE, leafUniforms } from "./season";

/**
 * Billeder af træerne til afstand. Hvert træ fotograferes fra {@link VIEWS} sider ved indlæsningen, og langt væk
 * står der ét fladt kort med det billede, der passer til retningen. Et kort er to trekanter mod flere hundrede.
 */
export const VIEWS = 8;
const CELL = 160;

export interface ImpostorSource {
  wood: THREE.BufferGeometry;
  bark: THREE.MeshStandardMaterial;
  foliage: THREE.BufferGeometry;
  leaves: THREE.MeshStandardMaterial;
  /** Kvistene uden løv; null for nåletræer. */
  rest: { map: THREE.Texture; color: THREE.Color } | null;
}
export interface ImpostorAtlas {
  texture: THREE.Texture;
  /** De samme træer uden løv, i samme rækker. Nåletræernes rækker er tomme og bruges aldrig. */
  bare: THREE.Texture;
  /** Kortets halve bredde og bund og højde i træets egne mål, pr. række. */
  frames: Array<{ half: number; low: number; height: number }>;
  rows: number;
  dispose(): void;
}

/** Stammerne på billederne er mørkere end barkens egen farve: kortet lyses som en rund krone, ikke som en lodret stamme med furer og mos. */
const WOOD_TONE = new THREE.Color(0.52, 0.52, 0.45);

const flat = (map: THREE.Texture | null, cut: number, tone = new THREE.Color(1, 1, 1)) =>
  new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { map: { value: map }, cut: { value: cut }, tone: { value: tone } },
    vertexShader: "attribute float shade; varying float vShade; varying vec2 vUv; void main() { vUv = uv; vShade = shade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    // Billedet er træets egen farve; lyset regnes, når kortet tegnes.
    fragmentShader: "uniform sampler2D map; uniform float cut; uniform vec3 tone; varying float vShade; varying vec2 vUv; void main() { vec4 c = texture2D(map, vUv); if (c.a < cut) discard; gl_FragColor = vec4(c.rgb * tone * vShade, 1.0); }",
  });

/** De nøgne kviste er tyndere end en pixel på billederne, så deres dækning lægges sammen i stedet for at blive skåret af. */
const twigs = (rest: NonNullable<ImpostorSource["rest"]>) =>
  new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { map: { value: rest.map }, color: { value: rest.color } },
    // Kun de kort, der også har kviste tæt på (leafSprig i season.ts).
    vertexShader: `varying vec2 vUv; ${LEAF_SEASON_GLSL} void main() { vUv = uv; gl_Position = leafSprig(gl_VertexID, 0.5) > ${TWIG_SHARE} ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: "uniform sampler2D map; uniform vec3 color; varying vec2 vUv; void main() { gl_FragColor = vec4(color, min(1.0, texture2D(map, vUv).r * 0.9)); }",
  });

export function bakeImpostors(renderer: THREE.WebGLRenderer, sources: readonly ImpostorSource[]): ImpostorAtlas {
  const rows = sources.length;
  const sheet = () => new THREE.WebGLRenderTarget(VIEWS * CELL, rows * CELL, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
  const target = sheet();
  const bare = sheet();
  const camera = new THREE.OrthographicCamera();
  const scene = new THREE.Scene();
  const saved = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), autoClear: renderer.autoClear, tone: renderer.toneMapping };
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  target.scissorTest = bare.scissorTest = true;
  const frames: ImpostorAtlas["frames"] = [];
  sources.forEach((s, row) => {
    const box = new THREE.Box3().setFromBufferAttribute(s.wood.getAttribute("position") as THREE.BufferAttribute);
    box.union(new THREE.Box3().setFromBufferAttribute(s.foliage.getAttribute("position") as THREE.BufferAttribute));
    const half = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) * 1.03;
    const low = Math.max(box.min.y, -0.2);
    const height = box.max.y * 1.02 - low;
    frames.push({ half, low, height });
    Object.assign(camera, { left: -half, right: half, top: low + height, bottom: low, near: 0.1, far: half * 6 });
    camera.updateProjectionMatrix();
    const shoot = (into: THREE.WebGLRenderTarget, foliage: THREE.Material, ground: THREE.Color) => {
      const bark = flat(s.bark.map, 0, WOOD_TONE);
      const meshes = [new THREE.Mesh(s.wood, bark), new THREE.Mesh(s.foliage, foliage)];
      scene.add(...meshes);
      renderer.setClearColor(ground, 0);
      for (let v = 0; v < VIEWS; v++) {
        const a = (v / VIEWS) * Math.PI * 2;
        camera.position.set(Math.sin(a) * half * 3, 0, Math.cos(a) * half * 3);
        camera.rotation.set(0, a, 0);
        into.viewport.set(v * CELL, row * CELL, CELL, CELL);
        into.scissor.set(v * CELL, row * CELL, CELL, CELL);
        renderer.setRenderTarget(into);
        renderer.clear();
        renderer.render(scene, camera);
      }
      scene.remove(...meshes);
      bark.dispose();
      foliage.dispose();
    };
    // Baggrunden er løvets middelfarve uden dækning, så kanterne ikke bliver mørke på afstand.
    const data = s.leaves.map!.image as { data: Uint8Array };
    shoot(target, flat(s.leaves.map, 0.4), new THREE.Color().setRGB(data.data[0]! / 255, data.data[1]! / 255, data.data[2]! / 255, THREE.SRGBColorSpace).multiplyScalar(0.7));
    if (s.rest) shoot(bare, twigs(s.rest), s.rest.color);
  });
  renderer.setRenderTarget(saved.target);
  renderer.setClearColor(saved.color, saved.alpha);
  renderer.autoClear = saved.autoClear;
  renderer.toneMapping = saved.tone;
  return {
    texture: target.texture,
    bare: bare.texture,
    frames,
    rows,
    dispose: () => {
      target.dispose();
      bare.dispose();
    },
  };
}

/** Kortenes materiale; `species` er arten i hver af billedets rækker. `uniforms.uNear` (sted og afstand) er grænsen, hvor de rigtige træer tager over. */
export function impostorMaterial(atlas: ImpostorAtlas, species: readonly TreeSpecies[], uniforms: Record<string, THREE.IUniform>): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ name: "TreeCards", map: atlas.texture, roughness: 1, alphaTest: 0.4, alphaToCoverage: true });
  material.onBeforeCompile = (shader) => {
    // De samme vektorer som træernes eget løv, så billederne skifter farve sammen med det.
    Object.assign(shader.uniforms, uniforms, { tBare: { value: atlas.bare }, uLeafTints: { value: species.map((s) => leafUniforms(s).uLeafTint.value) }, uLeafDrys: { value: species.map((s) => leafUniforms(s).uLeafDry.value) } });
    shader.vertexShader = shader.vertexShader
      .replace(
        "void main() {",
        `attribute vec4 place;
attribute vec4 frame;
attribute vec2 kind;
attribute vec3 tone;
uniform vec4 uNear;
uniform float uReach;
varying vec3 vTone;
varying vec2 vCard;
varying float vRise;
uniform vec4 uLeafTints[${species.length}];
uniform vec4 uLeafDrys[${species.length}];
flat varying vec4 vLeafTint;
flat varying vec4 vLeafDry;
flat varying float vLeafLot;
${LEAF_SEASON_GLSL}
void main() {`,
      )
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
vec2 toEye = cameraPosition.xz - place.xz;
float away = length(toEye);
vec2 look = toEye / max(away, 0.01);
{
  // Billedet fra den side, kameraet står på, i forhold til hvordan træet er drejet.
  float turn = atan(look.x, look.y) - kind.y;
  float view = mod(floor(turn / 6.2831853 * ${VIEWS.toFixed(1)} + 0.5), ${VIEWS.toFixed(1)});
  vMapUv = vec2((view + 0.02 + 0.96 * uv.x) / ${VIEWS.toFixed(1)}, (kind.x + 0.01 + 0.98 * uv.y) / ${atlas.rows.toFixed(1)});
}`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        // Kronen er rund: normalen vender ud til siderne og op.
        `vec3 cardSide = vec3(look.y, 0.0, -look.x);
vec3 objectNormal = normalize(cardSide * (uv.x - 0.5) * 1.9 + vec3(look.x, 0.0, look.y) * 0.55 + vec3(0.0, 0.25 + 0.85 * uv.y, 0.0));`,
      )
      .replace(
        "#include <begin_vertex>",
        `// Væk, hvor de rigtige træer står, og ned i jorden ved skovens yderste grænse.
float shown = step(uNear.w, distance(place.xz, uNear.xy)) * step(away, uReach);
float grow = 1.0 - smoothstep(uReach * 0.88, uReach, away);
vec3 transformed = place.xyz + (cardSide * (uv.x - 0.5) * 2.0 * frame.x + vec3(0.0, (frame.y + uv.y * frame.z) * grow, 0.0)) * place.w * shown;
vTone = tone;
vCard = uv;
vRise = uv.y;
int row = int(kind.x + 0.5);
vLeafTint = uLeafTints[row];
vLeafDry = uLeafDrys[row];
vLeafLot = leafLot(place.xz);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `varying vec3 vTone;\nvarying vec2 vCard;\nvarying float vRise;\nflat varying vec4 vLeafTint;\nuniform sampler2D tBare;\nflat varying vec4 vLeafDry;\nflat varying float vLeafLot;\nuniform float uTreeDay;\n${LEAF_SEASON_GLSL}\n${TWIG_GRAIN_GLSL}\nvoid main() {`)
      .replace("#include <map_fragment>", `vec4 card = texture2D(map, vMapUv);
// Kortet bliver tyndere i de små mipmaps; det rettes op, så skoven ikke bliver gennemsigtig på afstand.
vec2 texels = vMapUv * vec2(textureSize(map, 0));
float level = max(0.0, 0.5 * log2(max(dot(dFdx(texels), dFdx(texels)), dot(dFdy(texels), dFdy(texels)))));
card.a *= 1.0 + 0.3 * level;
// Stammen er brun og følger ikke årstiden; kun det grønne skifter farve.
card.rgb = mix(card.rgb, leafSeason(card.rgb, vLeafTint.rgb, vLeafDry, vLeafLot, 0.3), smoothstep(-0.004, 0.012, card.g - card.r));
float bare = 0.0;
float grain = twigGrain(vCard, vLeafLot);
if (vLeafTint.w > 0.0) {
  // Billedet af det nøgne træ kommer frem bag løvet: bløde klynger, brudt op i prikker på størrelse med en pixel.
  vec4 stripped = texture2D(tBare, vMapUv);
  vec2 at = vCard * 17.0 + vLeafLot * 40.0;
  float clump = 0.5 + 0.25 * (sin(at.x + 1.7 * sin(at.y)) + sin(at.y * 1.3 + 1.9 * sin(at.x * 0.8)));
  float leaf = fract(sin(dot(floor(vCard * 90.0), vec2(12.9898, 78.233)) + vLeafLot * 9.0) * 43758.5453);
  if (leafGone(vLeafTint.w, vLeafLot, clump, leaf)) {
    bare = 1.0;
    card = vec4(stripped.rgb, twigCover(min(1.0, stripped.a * (1.0 + 0.3 * level)), grain));
  }
}
diffuseColor *= card;`)
      // Kvistene er en dis, ikke en flade: de dækker kun en del af hver pixel.
      .replace("#include <alphatest_fragment>", `if (bare > 0.5) {
  if (diffuseColor.a < 0.12) discard;
} else {
#include <alphatest_fragment>
}`)
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= vTone;\nsnowHold = bare > 0.5 ? 0.5 : 0.8 * smoothstep(0.1, 0.7, vRise);")
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);")
      // Med lav sol i øjnene ville bladene ellers få et hvidt genskær fra kanten, som var de blanke.
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularF90 = 0.1;")
      .replace("#include <opaque_fragment>", "#include <opaque_fragment>\nif (gl_FragColor.a > 0.99) gl_FragColor.a = 4.0;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(0.38, 0.44, 0.16) * uTreeDay * smoothstep(0.1, 0.5, vRise) * (1.0 - bare);");
  };
  material.customProgramCacheKey = () => `tree-cards-${atlas.rows}`;
  return material;
}
