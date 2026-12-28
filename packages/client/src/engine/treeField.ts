import * as THREE from "three";
import { SKIP_AO_GLSL } from "./skipAo";
import { hash2, type Prop } from "@onlinerpg/shared";
import { TREE_LODS, TREE_SHAPES, growTree, meshTree, type MeshData, type TreeSpecies } from "./fractalTree";
import { bakeBark, drawLeafCard } from "./proceduralTextures";

type TreeProp = Extract<Prop, { kind: "tree" }>;

/** Træernes højde i meter ved skala 1 (de gamle modeller var 7 m). */
export const HEIGHT: Record<TreeSpecies, number> = { oak: 7.2, birch: 8.4, spruce: 9, beech: 8.4, willow: 6.6, pine: 9 };
/** Forskellige træer pr. art; de drejes og skaleres hver for sig. */
const VARIANTS = 3;
/** Afstand (m) fra kameraet, hvor træet skifter til næste detaljetrin. */
const LOD_DISTANCE = [32, 65] as const;
/** Et træ skifter først tilbage, når man er så meget tættere på, så det ikke blinker på grænsen. */
const HYSTERESIS = 0.9;
/** Så langt (m) flytter kameraet sig, før detaljetrinene vælges igen. */
const REFRESH_DISTANCE = 1.5;

/** Graner i højderne; ellers samles eg og birk i lunde med få indblandede træer af de andre arter. */
export function treeSpecies(p: { x: number; y: number; z: number }): TreeSpecies {
  const stray = hash2(Math.round(p.x * 10), Math.round(p.z * 10), 77);
  const grove = Math.sin(p.x * 0.05 + 1.3) + Math.sin(p.z * 0.043 + 0.4) + (stray - 0.5) * 1.6;
  if (p.y + (stray - 0.5) * 3 > 7 || grove < -0.9) return "spruce";
  return grove > 0.45 ? "birch" : "oak";
}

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
float treeFbm(vec2 p) { return 0.5 * treeNoise(p) + 0.25 * treeNoise(p * 2.03 + 7.0) + 0.125 * treeNoise(p * 4.1 + 3.0) + 0.0625 * treeNoise(p * 8.3); }`;

function dataTexture(data: Uint8Array<ArrayBuffer>, size: number, srgb: boolean, wrapping: THREE.Wrapping = THREE.RepeatWrapping): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = wrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function barkMaterial(species: TreeSpecies): THREE.MeshStandardMaterial {
  const maps = bakeBark(species, 512);
  const material = new THREE.MeshStandardMaterial({
    name: `Bark_${species}`,
    map: dataTexture(maps.color, maps.size, true),
    normalMap: dataTexture(maps.normal, maps.size, false),
    roughnessMap: dataTexture(maps.rough, maps.size, false),
  });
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
      .replace("void main() {", `varying float vShade;\nvarying vec3 vTreePos;\nvarying vec3 vTreeNormal;\n${NOISE_GLSL}\nvoid main() {`)
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{
  vec3 n = normalize(vTreeNormal);
  float north = max(dot(n, vec3(0.0, 0.25, -0.97)), 0.0);
  float want = ${amount.toFixed(2)} * (1.1 * exp(-vTreePos.y * 0.75) + 0.8 * north + 0.7 * max(n.y, 0.0));
  float grain = treeFbm(vec2(vTreePos.x + vTreePos.z, vTreePos.y) * 6.0);
  float moss = smoothstep(0.36, 0.78, want * 0.8 + grain - 0.28);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.085, 0.028) * (0.6 + 1.3 * grain), moss * 0.92);
  diffuseColor.rgb *= vShade;
}`,
      );
  };
  material.customProgramCacheKey = () => `tree-bark-${amount}`;
  return material;
}

function leafMaterial(species: TreeSpecies): THREE.MeshStandardMaterial {
  const card = drawLeafCard(species);
  const material = new THREE.MeshStandardMaterial({
    name: `Leaves_${species}`,
    map: dataTexture(card.data, card.size, true, THREE.ClampToEdgeWrapping),
    side: THREE.DoubleSide,
    alphaTest: 0.42,
    alphaToCoverage: true,
    roughness: 0.95,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, treeUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute float shade;\nvarying float vShade;\nuniform float uTreeTime;\nuniform float uTreeWind;\nvoid main() {")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vShade = shade;
{
  float phase = dot(position, vec3(0.9, 0.6, 1.1));
  #ifdef USE_INSTANCING
  phase += dot(instanceMatrix[3].xz, vec2(0.31, 0.23));
  #endif
  transformed += (0.15 + uTreeWind) * vec3(sin(uTreeTime * 1.7 + phase), 0.4 * sin(uTreeTime * 2.9 + phase * 2.0), cos(uTreeTime * 1.3 + phase)) * (0.03 + 0.03 * uv.y);
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "varying float vShade;\nuniform float uTreeDay;\nvoid main() {")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= vShade;")
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>${SKIP_AO_GLSL}`)
      // Begge sider af kortet bruger kronens runde normal; ellers bliver bagsiderne sorte.
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);")
      // Lys gennem bladene, også hvor kronen skygger for sig selv; ellers bliver dens indre næsten sort.
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(0.38, 0.44, 0.16) * uTreeDay;");
  };
  material.customProgramCacheKey = () => "tree-leaves";
  return material;
}

const materials = new Map<TreeSpecies, { bark: THREE.Material; leaves: THREE.Material }>();
/** Materialerne regnes én gang (0,2-0,3 s pr. art) og genbruges, når man kommer tilbage til zonen. */
export function treeMaterials(species: TreeSpecies) {
  let m = materials.get(species);
  if (!m) materials.set(species, (m = { bark: barkMaterial(species), leaves: leafMaterial(species) }));
  return m;
}

export function toGeometry(data: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(data.position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(data.normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(data.uv, 2));
  g.setIndex(data.index);
  return g;
}

/**
 * Kronens egen skygge på løv og grene: mørkere inde ved midten og nederst. Den ligger fast i
 * formen, fordi ambient occlusion på løv, der svajer, flimrer (se SKIP_AO_GLSL).
 */
export function withCrownShade(g: THREE.BufferGeometry, crown: THREE.Box3): THREE.BufferGeometry {
  const mid = crown.getCenter(new THREE.Vector3());
  const half = crown.getSize(new THREE.Vector3()).multiplyScalar(0.5).max(new THREE.Vector3(0.01, 0.01, 0.01));
  const p = new THREE.Vector3();
  const at = g.getAttribute("position");
  const shade = new Float32Array(at.count);
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i).sub(mid).divide(half);
    const out = THREE.MathUtils.smoothstep(p.length() + 0.25 * p.y, 0.3, 1.15);
    shade[i] = 0.25 + 0.75 * out;
  }
  g.setAttribute("shade", new THREE.BufferAttribute(shade, 1));
  return g;
}

interface PlacedTree {
  x: number;
  z: number;
  matrix: THREE.Matrix4;
  tint: THREE.Color;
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
      const own = props.filter((p) => treeSpecies(p) === species);
      for (let v = 0; v < VARIANTS; v++) this.addVariant(species, v, own.filter((_, i) => i % VARIANTS === v));
      this.chosenAt.x = Infinity;
    }
  }

  private addVariant(species: TreeSpecies, variant: number, props: TreeProp[]) {
    if (props.length === 0) return;
    const shape = TREE_SHAPES[species];
    const seed = 11 + variant * 101;
    const skeleton = growTree(shape, seed);
    const { bark, leaves } = treeMaterials(species);
    const levels = TREE_LODS.map((_, lod) => {
      const mesh = meshTree(shape, skeleton, seed, lod);
      const foliage = toGeometry(mesh.leaves);
      foliage.computeBoundingBox();
      const crown = foliage.boundingBox!;
      return [this.instanced(withCrownShade(toGeometry(mesh.wood), crown), bark, props.length), this.instanced(withCrownShade(foliage, crown), leaves, props.length)];
    });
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
      const lod = treeLod(Math.hypot(t.x - camera.x, t.z - camera.z), t.lod);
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
