import * as THREE from "three";

/**
 * Rustning på bryst og ben vises ved at farve kroppen: teksturens lyshed
 * bevares (så skygger og detaljer ses), men farven trækkes mod rustningens.
 * Materialerne deles mellem alle med samme rustning og samme grundmateriale.
 */
const cache = new Map<string, THREE.Material>();
const TINT_AMOUNT = 0.75;

export function tintedMaterial(base: THREE.Material, color: string): THREE.Material {
  const key = `${base.uuid}:${color}`;
  let material = cache.get(key);
  if (!material) {
    material = base.clone();
    const tint = new THREE.Color(color);
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uArmorTint = { value: tint };
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "uniform vec3 uArmorTint;\nvoid main() {")
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          {
            float l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            diffuseColor.rgb = mix(diffuseColor.rgb, uArmorTint * (0.45 + l * 1.4), ${TINT_AMOUNT.toFixed(2)});
          }`,
        );
    };
    // Samme shaderprogram til alle farver (farven er en uniform).
    material.customProgramCacheKey = () => "armor-tint";
    cache.set(key, material);
  }
  return material;
}
