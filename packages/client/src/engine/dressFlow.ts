import * as THREE from "three";

/**
 * Kjole og hår, der følger efter bevægelsen (6.182): ellepigernes skørt slår ud, når de snurrer, og håret svinger. Det
 * regnes i shaderen oven på skelettets bevægelse, så det koster ingen knogler. Figurerne danser sidelæns mod højre, så
 * stoffet hænger efter mod venstre. `flare` har et tal til hver halvdel af ringen, fordi de snurrer på skift.
 */
export const flow = { time: { value: 0 }, flare: [{ value: 0 }, { value: 0 }] as [{ value: number }, { value: number }] };
/** Bukserne under kjolen. De ses aldrig, men stikker ud gennem stoffet i et snurr. */
const HIDDEN = "FA_Female_Peasant_Legs";

/** Delene, der er løse, og hvor meget de giver efter (m). `hang` er, hvor lidt stoffet følger benene: det hænger fra hoften.  Delen skal være pakket, så y går fra -1 (sømmen) til 1 (øverst). */
const LOOSE: Readonly<Record<string, { flare: number; wave: number; drag: number; hang: number }>> = {
  FA_Kaabe_Legs: { flare: 0.27, wave: 0.045, drag: 0.07, hang: 0.8 },
  FA_Haar: { flare: 0.06, wave: 0.05, drag: 0.1, hang: 0 },
};
const made = new WeakMap<THREE.Material, Map<string, THREE.Material>>();

function flowing(source: THREE.MeshStandardMaterial, part: string, half: 0 | 1): THREE.Material {
  let known = made.get(source);
  if (!known) made.set(source, (known = new Map()));
  let m = known.get(part + half) as THREE.MeshStandardMaterial | undefined;
  if (m) return m;
  m = source.clone();
  known.set(part + half, m);
  const { flare, wave, drag, hang } = LOOSE[part]!;
  const before = source.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    before.call(source, shader, renderer);
    shader.uniforms.uFlowTime = flow.time;
    shader.uniforms.uFlowFlare = flow.flare[half];
    shader.vertexShader = `uniform float uFlowTime; uniform float uFlowFlare;\n${shader.vertexShader}`.replace(
      "#include <skinning_vertex>",
      /* glsl */ `#include <skinning_vertex>
      {
        float loose = pow(clamp(0.5 - 0.5 * position.y, 0.0, 1.0), 1.4);
        float turn = atan(position.x, position.z), own = modelMatrix[3].x * 2.7 + modelMatrix[3].z * 1.9;
        // Ud fra hoften, ikke langs normalen: stoffet har en inderside, som ellers ville gå den modsatte vej.
        mat4 hips = bindMatrixInverse * getBoneMatrix(1.0) * bindMatrix;
        transformed = mix(transformed, (hips * vec4(position, 1.0)).xyz, ${hang.toFixed(2)} * (1.0 - smoothstep(0.4, 1.0, position.y)));
        vec2 out2 = normalize((skinMatrix * vec4(position.x, 0.0, position.z, 0.0)).xz + vec2(1e-5));
        float ripple = sin(uFlowTime * 4.3 + turn * 3.0 - position.y * 2.5 + own) + 0.5 * sin(uFlowTime * 7.1 - turn * 5.0 + own * 1.7);
        transformed.xz += out2 * loose * (${flare.toFixed(3)} * uFlowFlare + ${wave.toFixed(3)} * ripple);
        transformed.x += loose * ${drag.toFixed(3)} * (0.8 + 0.5 * sin(uFlowTime * 2.6 + own));
        transformed.y += loose * loose * ${(flare * 0.05).toFixed(3)} * uFlowFlare;
      }`,
    );
  };
  m.customProgramCacheKey = () => `${source.customProgramCacheKey()}|flow-${part}`;
  return m;
}

/** Giver en danser løst stof; `half` er den halvdel af ringen, der snurrer sammen med den. */
export function flowDress(obj: THREE.Object3D, half: 0 | 1) {
  obj.getObjectByName(HIDDEN)?.removeFromParent();
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const part = Object.keys(LOOSE).find((name) => o.name.startsWith(name));
    if (!part) return;
    const source: THREE.Material = (o.userData.still ??= mesh.material);
    if ((source as THREE.MeshStandardMaterial).isMeshStandardMaterial) mesh.material = flowing(source as THREE.MeshStandardMaterial, part, half);
  });
}
