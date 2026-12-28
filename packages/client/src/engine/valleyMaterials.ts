import * as THREE from "three";
import { GROUND_LAYERS, loadGround } from "./groundLayers";

/** Dalens træer er dobbelt så store som Lindevangs: barken gentages tættere, så furerne beholder deres størrelse. */
export function barkTiled(young: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const m = young.clone();
  m.onBeforeCompile = young.onBeforeCompile;
  m.customProgramCacheKey = young.customProgramCacheKey;
  for (const key of ["map", "normalMap", "roughnessMap"] as const) {
    const t = young[key]!.clone();
    t.repeat.set(2, 1.8);
    t.needsUpdate = true;
    m[key] = t;
  }
  m.normalScale.setScalar(0.8);
  m.addEventListener("dispose", () => [m.map, m.normalMap, m.roughnessMap].forEach((t) => t?.dispose()));
  return m;
}

/**
 * Klippeblokkene får jordens fotoskannede klippelag set fra tre sider og mos på de flader, der vender op og mod
 * nord. Modellernes egne farver er for glatte, når stenen er flere meter stor.
 */
export function rockMaterial(): THREE.MeshStandardMaterial {
  const { color, detail } = loadGround();
  const m = new THREE.MeshStandardMaterial({ name: "ValleyRock", roughness: 0.92 });
  const layer = GROUND_LAYERS.indexOf("rock").toFixed(1);
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tRockColor: { value: color }, tRockDetail: { value: detail } });
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying vec3 vRock;\nvarying vec3 vRockUp;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRock = (instanceMatrix * vec4(position, 1.0)).xyz;\nvRockUp = normalize(mat3(instanceMatrix) * normal);");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `uniform highp sampler2DArray tRockColor;
uniform highp sampler2DArray tRockDetail;
varying vec3 vRock;
varying vec3 vRockUp;
vec3 rockBend = vec3(0.0);
float rockAo = 1.0;
float rockHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float rockNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(rockHash(i), rockHash(i + vec2(1, 0)), f.x), mix(rockHash(i + vec2(0, 1)), rockHash(i + vec2(1, 1)), f.x), f.y); }
void main() {`,
      )
      .replace(
        "#include <map_fragment>",
        `{
  const float S = 0.15;
  vec3 up = normalize(vRockUp);
  vec3 w = pow(abs(up), vec3(4.0));
  w /= w.x + w.y + w.z;
  vec3 q = vRock * S;
  vec4 c = texture(tRockColor, vec3(q.xz, ${layer})) * w.y + texture(tRockColor, vec3(q.zy, ${layer})) * w.x + texture(tRockColor, vec3(q.xy, ${layer})) * w.z;
  vec4 dy = texture(tRockDetail, vec3(q.xz, ${layer})), dx = texture(tRockDetail, vec3(q.zy, ${layer})), dz = texture(tRockDetail, vec3(q.xy, ${layer}));
  vec2 ny = dy.ag * 2.0 - 1.0, nx = dx.ag * 2.0 - 1.0, nz = dz.ag * 2.0 - 1.0;
  rockBend = vec3(ny.x, 0.0, ny.y) * w.y + vec3(0.0, nx.y, nx.x) * w.x + vec3(nz.x, nz.y, 0.0) * w.z;
  rockAo = mix(1.0, dy.b * w.y + dx.b * w.x + dz.b * w.z, 0.8);
  float broad = rockNoise(vRock.xz * 0.6 + vRock.y * 0.4), fine = 0.6 * rockNoise(vRock.xz * 2.3 + vRock.y * vec2(1.7, -1.3)) + 0.4 * rockNoise(vRock.xz * 9.0 + vRock.y * vec2(-6.0, 7.0));
  vec3 stone = mix(vec3(dot(c.rgb, vec3(0.3, 0.59, 0.11))) * vec3(1.0, 0.99, 0.95), c.rgb, 0.4) * (0.72 + 0.6 * broad);
  float moss = smoothstep(0.55, 0.92, max(up.y, 0.0) * 0.72 + max(-up.z, 0.0) * 0.16 + broad * 0.34 + (fine - 0.5) * 0.4 - (1.0 - c.a) * 0.12);
  diffuseColor.rgb = mix(stone, vec3(0.075, 0.1, 0.028) * (0.6 + 0.9 * fine), moss * 0.88);
}`,
      )
      .replace("#include <normal_fragment_maps>", "{ vec3 up = normalize(vRockUp); normal = normalize(normal + mat3(viewMatrix) * (rockBend - up * dot(rockBend, up)) * 1.1); }")
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= rockAo;\nreflectedLight.indirectSpecular *= rockAo;");
  };
  m.customProgramCacheKey = () => "valley-rock";
  return m;
}
