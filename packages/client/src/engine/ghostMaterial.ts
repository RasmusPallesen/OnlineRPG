import * as THREE from "three";

/**
 * Åndernes slør (6.89): materialer, hvis navn ender på "_Slor" (fra build_frost_spirits.py), bliver gennemsigtige,
 * og tågen i dem driver og ånder. Alfa fra teksturen ganges med to lag 3D-støj, der bevæger sig opad gennem
 * kroppen; kanterne (hvor fladen vender væk fra kameraet) lyser koldt og er tættere end midten, så skikkelsen
 * står som en lysende omrids. De nederste slør bølger langsomt, før skelettet flytter dem.
 */

const RIM = new THREE.Color(0.45, 0.8, 1.0);
const clock = {
  get value() {
    return performance.now() / 1000;
  },
};

const NOISE_GLSL = /* glsl */ `
float ghostHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float ghostNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ghostHash(i), ghostHash(i + vec3(1, 0, 0)), u.x), mix(ghostHash(i + vec3(0, 1, 0)), ghostHash(i + vec3(1, 1, 0)), u.x), u.y),
             mix(mix(ghostHash(i + vec3(0, 0, 1)), ghostHash(i + vec3(1, 0, 1)), u.x), mix(ghostHash(i + vec3(0, 1, 1)), ghostHash(i + vec3(1, 1, 1)), u.x), u.y), u.z);
}
`;

export function isGhostMaterial(material: THREE.Material): boolean {
  return material.name.endsWith("_Slor");
}

function ghostify(material: THREE.MeshStandardMaterial) {
  if (material.userData.ghostly) return;
  material.userData.ghostly = true;
  material.transparent = true;
  material.depthWrite = false;
  material.side = THREE.DoubleSide;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clock;
    shader.uniforms.uGhostRim = { value: RIM };
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "uniform float uTime;\nvarying vec3 vGhostPos;\nvoid main() {")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vGhostPos = transformed;
        {
          // Slørene under livet bølger; jo længere nede, jo mere.
          float sway = clamp((1.05 - transformed.y) / 0.9, 0.0, 1.0);
          sway *= sway * 0.05;
          transformed.x += sin(uTime * 1.3 + transformed.y * 5.0 + transformed.z * 3.0) * sway;
          transformed.z += cos(uTime * 1.1 + transformed.y * 4.0 + transformed.x * 3.0) * sway;
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `uniform float uTime;\nuniform vec3 uGhostRim;\nvarying vec3 vGhostPos;\n${NOISE_GLSL}\nvoid main() {`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        {
          float drift = ghostNoise(vGhostPos * 2.4 + vec3(0.0, -uTime * 0.35, uTime * 0.1));
          float fine = ghostNoise(vGhostPos * 6.0 + vec3(uTime * 0.15, -uTime * 0.7, 0.0));
          float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
          rim = rim * rim;
          diffuseColor.a *= clamp((0.35 + 1.1 * drift * (0.6 + 0.8 * fine)) * (0.55 + 0.9 * rim), 0.0, 1.0);
          totalEmissiveRadiance += uGhostRim * rim * 0.9 + uGhostRim * 0.12 * fine;
        }`,
      );
  };
  material.customProgramCacheKey = () => "ghost-slor";
  material.needsUpdate = true;
}

/** Gør modellens slør-materialer gennemsigtige og drivende; slørene kaster ingen skygge. */
export function applyGhostMaterials(obj: THREE.Object3D) {
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    let ghost = false;
    for (const m of materials) {
      if (isGhostMaterial(m) && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        ghostify(m as THREE.MeshStandardMaterial);
        ghost = true;
      }
    }
    if (ghost) {
      mesh.castShadow = false;
      // Sløret tegnes efter de faste dele, så hjelm og kløer ses gennem tågen.
      mesh.renderOrder = 2;
    }
  });
}
