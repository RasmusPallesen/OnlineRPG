import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OVERLAY_LAYER } from "./paintStyles";
import { FrostLightPass, frostLight } from "./frostLighting";
import { ColorGradePass } from "./colorGrade";
import { VolumetricFogPass, volumetricFog } from "./volumetricFog";
import { perf } from "./perf";
import type { QualityProfile } from "./quality";

/**
 * Scenen med sin dybde i én omgang. Kantudjævningen (MSAA) sker her, og resten af kæden
 * arbejder på det færdige billede uden. Ambient occlusion, tåge og skilte læser samme dybde.
 */
class SceneDepthPass extends Pass {
  readonly target: THREE.WebGLRenderTarget;
  private readonly copy = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: "uniform sampler2D tDiffuse; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb, 1.0); }",
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
    }),
  );

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    width: number,
    height: number,
    samples: number,
  ) {
    super();
    this.target = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples,
      depthTexture: new THREE.DepthTexture(width, height, THREE.UnsignedIntType),
    });
  }

  override setSize(width: number, height: number) {
    this.target.setSize(width, height);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget) {
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    (this.copy.material as THREE.ShaderMaterial).uniforms.tDiffuse!.value = this.target.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.copy.render(renderer);
  }

  override dispose() {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    (this.copy.material as THREE.Material).dispose();
    this.copy.dispose();
  }
}

// "?msaa=2" (0-8) prøver en anden kantudjævning end kvalitetens (til sammenligning).
const msaaParam = Number(new URLSearchParams(location.search).get("msaa") ?? NaN);
// "?fog=0" viser billedet uden volumetrisk tåge (til sammenligning).
const showFog = new URLSearchParams(location.search).get("fog") !== "0";

const DEPTH_NORMAL_SHADER = /* glsl */ `
uniform highp sampler2D tDepth;
uniform sampler2D tScene;
uniform mat4 projInv;
varying vec2 vUv;
vec3 viewAt(ivec2 p, float d) {
  vec4 v = projInv * vec4((vec2(p) + 0.5) / vec2(textureSize(tDepth, 0)) * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return v.xyz / v.w;
}
float solidAt(ivec2 p) { return 1.0 - min(1.0, 4.0 * abs(texelFetch(tScene, clamp(p, ivec2(0), textureSize(tDepth, 0) - 1), 0).a - 1.0)); }
float at(ivec2 p) { return texelFetch(tDepth, clamp(p, ivec2(0), textureSize(tDepth, 0) - 1), 0).r; }
/** Hældningen langs én retning, målt til den side, der hører til samme flade og ikke er græs. */
vec3 slope(ivec2 p, ivec2 o, float d, vec3 here, inout float solid) {
  float a = at(p - o), b = at(p + o);
  float sa = solidAt(p - o), sb = solidAt(p + o);
  float ea = abs(2.0 * a - at(p - 2 * o) - d) + (1.0 - sa), eb = abs(2.0 * b - at(p + 2 * o) - d) + (1.0 - sb);
  solid = min(solid, max(sa, sb));
  return ea < eb ? here - viewAt(p - o, a) : viewAt(p + o, b) - here;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float d = at(p);
  vec3 here = viewAt(p, d);
  // Alfa: hvor meget punktet er med i ambient occlusion (0 = græs, løv eller klemt inde mellem strå).
  float solid = solidAt(p);
  vec3 x = slope(p, ivec2(1, 0), d, here, solid);
  vec3 y = slope(p, ivec2(0, 1), d, here, solid);
  gl_FragColor = vec4(normalize(cross(x, y)) * 0.5 + 0.5, solid);
}
`;

/**
 * GTAO ud fra scenens egen dybde. Three's udgave tegner hele scenen igen (og dermed også
 * skyggekortet) for at få normaler og dybde. Her regnes normalerne ud fra dybden i ét trin,
 * så scenen kun tegnes én gang, og løv, kviste og svajende planter står, som de ses.
 * Græs og løv (skipAo.ts) er ikke med.
 */
class DepthGtaoPass extends GTAOPass {
  private readonly normals = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private readonly normalQuad: FullScreenQuad;

  constructor(
    private readonly sceneTarget: THREE.WebGLRenderTarget,
    scene: THREE.Scene,
    view: THREE.PerspectiveCamera,
    width: number,
    height: number,
  ) {
    super(scene, view, width, height, { depthTexture: sceneTarget.depthTexture! });
    this.setGBuffer(sceneTarget.depthTexture!, this.normals.texture);
    this.normalQuad = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tDepth: { value: sceneTarget.depthTexture }, tScene: { value: sceneTarget.texture }, projInv: { value: view.projectionMatrixInverse } },
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: DEPTH_NORMAL_SHADER,
        blending: THREE.NoBlending,
        depthTest: false,
        depthWrite: false,
      }),
    );
    const patch = (material: THREE.ShaderMaterial, from: string, to: string) => {
      if (!material.fragmentShader.includes(from)) throw new Error(`GTAO-shaderen har ændret sig: ${from}`);
      material.fragmentShader = material.fragmentShader.replaceAll(from, to);
    };
    patch(this.gtaoMaterial, "vec3 viewPos = getViewPosition(vUv, depth);", "if (textureLod(tNormal, vUv, 0.0).a < 0.5) discard;\nvec3 viewPos = getViewPosition(vUv, depth);");
    patch(this.gtaoMaterial, "if (abs(viewDelta.z) < thickness)", "if (abs(viewDelta.z) < thickness && textureLod(tNormal, sampleSceneUvDepth.xy, 0.0).a > 0.5)");
    patch(this.pdMaterial, "float w = lumaSimilarity", "float w = step(0.5, textureLod(tNormal, sampleUv, 0.0).a) * lumaSimilarity");
    const blend = this.blendMaterial;
    blend.uniforms.tSolid = { value: this.normals.texture };
    // Fire opslag mellem punkterne udjævner enkelte mørke prikker i løvet.
    blend.fragmentShader = `uniform float intensity; uniform sampler2D tDiffuse; uniform sampler2D tSolid; varying vec2 vUv;
void main() {
  vec2 o = 0.5 / vec2(textureSize(tDiffuse, 0));
  float ao = 0.25 * (texture2D(tDiffuse, vUv + o).r + texture2D(tDiffuse, vUv - o).r + texture2D(tDiffuse, vUv + vec2(o.x, -o.y)).r + texture2D(tDiffuse, vUv + vec2(-o.x, o.y)).r);
  gl_FragColor = vec4(vec3(mix(1.0, ao, intensity * texture2D(tSolid, vUv).a)), 1.0);
}`;
  }

  override setSize(width: number, height: number) {
    super.setSize(width, height);
    this.normals.setSize(width, height);
  }

  override render(...args: Parameters<GTAOPass["render"]>) {
    const [renderer] = args;
    renderer.setRenderTarget(this.normals);
    this.normalQuad.render(renderer);
    super.render(...args);
  }

  override dispose() {
    super.dispose();
    this.normals.dispose();
    (this.normalQuad.material as THREE.Material).dispose();
    this.normalQuad.dispose();
  }
}

/**
 * Den realistiske prøve: scenen tegnes med ambient occlusion (GTAO), så
 * hjørner, sprækker og området under figurerne bliver mørkere, som i
 * virkeligheden. Navneskilte, skadetal og glød (OVERLAY_LAYER) tegnes
 * bagefter uden AO. Rækkefølgen er scene, AO, volumetrisk tåge, plateauets lys,
 * farvetone, glød og tonemapping; kvaliteten afgør, hvad der er med.
 */
export class RealisticPipeline {
  private composer: EffectComposer | null = null;
  private gtao: GTAOPass | null = null;
  /** Tågen med lysstråler (kun i zoner med volumetrisk tåge). */
  private fog: VolumetricFogPass | null = null;
  /** Frostplateauets lys og glød (kun når frostLight.enabled). */
  private frost: FrostLightPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  private grade: ColorGradePass | null = null;
  private sceneDepth: SceneDepthPass | null = null;
  private readonly size = new THREE.Vector2();
  /** Skriver scenens dybde (SceneDepthPass) til skærmen, så skilte og glød skjules bag vægge. */
  private readonly depthCopy = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { tDepth: { value: null } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: "uniform sampler2D tDepth; varying vec2 vUv; void main() { gl_FragDepth = texture2D(tDepth, vUv).r; gl_FragColor = vec4(0.0); }",
      depthTest: true,
      depthFunc: THREE.AlwaysDepth,
      depthWrite: true,
      colorWrite: false,
    }),
  );

  constructor(private readonly quality: QualityProfile) {}

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const composer = this.ensureComposer(renderer, scene, camera);

    this.frost!.enabled = frostLight.enabled;
    if (this.bloom) this.bloom.enabled = frostLight.enabled;
    const depth = this.sceneDepth!.target.depthTexture;
    this.frost!.depthTexture = depth;
    if (this.fog) {
      this.fog.enabled = showFog && volumetricFog.amounts !== null && volumetricFog.land !== null && volumetricFog.sun !== null;
      this.fog.depthTexture = depth;
    }
    camera.layers.set(0);
    composer.render();

    // Overlay: ingen skygger eller himmel igen, bare de skarpe ting ovenpå.
    const { autoClear } = renderer;
    const shadowAuto = renderer.shadowMap.autoUpdate;
    const background = scene.background;
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    scene.background = null;
    // Intet har flyttet sig, siden scenen blev tegnet.
    const matrices = scene.matrixWorldAutoUpdate;
    scene.matrixWorldAutoUpdate = false;
    camera.layers.set(OVERLAY_LAYER);
    (this.depthCopy.material as THREE.ShaderMaterial).uniforms.tDepth!.value = depth;
    perf.time("Skilte og glød", () => {
      this.depthCopy.render(renderer);
      renderer.render(scene, camera);
    });
    renderer.autoClear = autoClear;
    renderer.shadowMap.autoUpdate = shadowAuto;
    scene.background = background;
    scene.matrixWorldAutoUpdate = matrices;
    camera.layers.set(0);
    camera.layers.enable(OVERLAY_LAYER);
  }

  /** Det, selve scenen tegnes til (se warmup.ts). */
  sceneTarget(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): THREE.WebGLRenderTarget {
    this.ensureComposer(renderer, scene, camera);
    return this.sceneDepth!.target;
  }

  private ensureComposer(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): EffectComposer {
    renderer.getSize(this.size);
    if (!this.composer) {
      const { aoSamples, fogSteps, msaa, bloom } = this.quality;
      const target = new THREE.WebGLRenderTarget(this.size.x, this.size.y, { type: THREE.HalfFloatType });
      this.composer = new EffectComposer(renderer, target);
      const add = (pass: Pass, label: string) => this.composer!.addPass(perf.timePass(pass, label));
      const samples = msaaParam >= 0 && msaaParam <= 8 ? msaaParam : msaa;
      this.sceneDepth = new SceneDepthPass(scene, camera, this.size.x, this.size.y, samples);
      add(this.sceneDepth, "Scene og skygger");
      if (aoSamples > 0) {
        this.gtao = this.createGtao(scene, camera, aoSamples);
        add(this.gtao, "Ambient occlusion");
      }
      if (fogSteps > 0) {
        this.fog = new VolumetricFogPass(camera, fogSteps);
        add(this.fog, "Volumetrisk tåge");
      }
      this.frost = new FrostLightPass(camera);
      add(this.frost, "Plateauets lys");
      this.grade = new ColorGradePass();
      // "?grade=0" viser billedet uden farvetone (til sammenligning).
      this.grade.enabled = new URLSearchParams(location.search).get("grade") !== "0";
      add(this.grade, "Farvetone");
      if (bloom) {
        // Kun det klareste gløder: glimt i sneen, isen og nordlyset.
        this.bloom = new UnrealBloomPass(new THREE.Vector2(this.size.x, this.size.y), 0.35, 0.55, 1.5);
        add(this.bloom, "Glød");
      }
      add(new OutputPass(), "Tonemapping");
    }
    const composer = this.composer;
    const ratio = renderer.getPixelRatio();
    if (composer.renderTarget1.width !== Math.floor(this.size.x * ratio) || composer.renderTarget1.height !== Math.floor(this.size.y * ratio)) {
      composer.setPixelRatio(ratio);
      composer.setSize(this.size.x, this.size.y);
    }
    return composer;
  }

  private createGtao(scene: THREE.Scene, camera: THREE.PerspectiveCamera, samples: number): GTAOPass {
    const pass = new DepthGtaoPass(this.sceneDepth!.target, scene, camera, this.size.x, this.size.y);
    pass.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1, scale: 1.2, samples });
    pass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples });
    pass.blendIntensity = 0.9;
    return pass;
  }

  dispose() {
    this.composer?.dispose();
    this.gtao?.dispose();
    this.fog?.dispose();
    this.frost?.dispose();
    this.bloom?.dispose();
    this.grade?.dispose();
    this.sceneDepth?.dispose();
    this.depthCopy.dispose();
  }
}
