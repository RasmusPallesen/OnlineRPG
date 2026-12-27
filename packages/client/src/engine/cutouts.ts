import * as THREE from "three";

/**
 * Udskårne flader (kvistkort med alfatest). GTAO tegner scenen med ét fælles
 * normalmateriale uden alfatest; så ville kortene stå som hele firkanter i
 * dybden og normalerne, og AO, dis og lys i efterbehandlingen ville tegne flade,
 * kantede plader på sneen og i himlen. Pipelinen bytter derfor disse meshes til
 * et normalmateriale med samme udskæring, mens GTAO tegner normalerne.
 */
export const cutoutMeshes = new Set<THREE.Mesh>();

/**
 * Grupper, der ikke tegnes i GTAO's normalpas. Planterne (plantField.ts) svajer
 * og svinder ind i deres egen shader, som det fælles normalmateriale ikke kender,
 * og de er for tynde til at give AO; så sparer vi også at tegne dem én gang til.
 */
export const aoHidden = new Set<THREE.Object3D>();

const normalMaterials = new Map<THREE.Texture, THREE.MeshNormalMaterial>();

export function registerCutout(mesh: THREE.Mesh) {
  const map = (mesh.material as THREE.MeshStandardMaterial).map;
  if (!map) return;
  if (!normalMaterials.has(map)) {
    const m = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide, blending: THREE.NoBlending });
    m.defines = { USE_UV: "" };
    m.onBeforeCompile = (shader) => {
      shader.uniforms.tCutout = { value: map };
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "uniform sampler2D tCutout;\nvoid main() {")
        .replace("vec4 diffuseColor = vec4( 0.0, 0.0, 0.0, opacity );", "vec4 diffuseColor = vec4( 0.0, 0.0, 0.0, opacity );\nif (texture2D(tCutout, vUv).a < 0.5) discard;");
    };
    m.customProgramCacheKey = () => `cutout-normal-${map.uuid}`;
    normalMaterials.set(map, m);
  }
  cutoutMeshes.add(mesh);
}

const swapped: { mesh: THREE.Mesh; material: THREE.Material | THREE.Material[] }[] = [];

function inScene(o: THREE.Object3D, scene: THREE.Scene): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === scene) return true;
  return false;
}

/** Før GTAO's normalpas: planterne skjules, og de udskårne meshes tegnes med deres eget normalmateriale. */
export function swapCutoutsIn(scene: THREE.Scene) {
  for (const o of aoHidden) o.visible = false;
  for (const mesh of cutoutMeshes) {
    if (!inScene(mesh, scene)) {
      if (!mesh.parent) cutoutMeshes.delete(mesh);
      continue;
    }
    const map = (mesh.material as THREE.MeshStandardMaterial).map;
    const normal = map && normalMaterials.get(map);
    if (!normal) continue;
    swapped.push({ mesh, material: mesh.material });
    normal.allowOverride = false;
    mesh.material = normal;
  }
}

export function swapCutoutsOut() {
  for (const o of aoHidden) o.visible = true;
  for (const s of swapped) s.mesh.material = s.material;
  swapped.length = 0;
}
