import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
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
import { swapCutoutsIn, swapCutoutsOut } from "./cutouts";

/**
 * Scenen med sin dybde i én omgang, til lav kvalitet. Med ambient occlusion tegnes scenen
 * en ekstra gang (normaler og dybde); uden er det nok at gemme dybden fra selve billedet.
 */
class SceneDepthPass extends Pass {
  readonly target: THREE.WebGLRenderTarget;
  private readonly copy = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: "uniform sampler2D tDiffuse; varying vec2 vUv; void main() { gl_FragColor = texture2D(tDiffuse, vUv); }",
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

// "?fog=0" viser billedet uden volumetrisk tåge (til sammenligning).
const showFog = new URLSearchParams(location.search).get("fog") !== "0";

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
  /** Skriver scenens dybde (fra GTAO eller SceneDepthPass) til skærmen, så skilte og glød skjules bag vægge. */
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
    const depth = this.gtao ? this.gtao.depthTexture : this.sceneDepth!.target.depthTexture;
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
    camera.layers.set(OVERLAY_LAYER);
    (this.depthCopy.material as THREE.ShaderMaterial).uniforms.tDepth!.value = depth;
    perf.time("Skilte og glød", () => {
      this.depthCopy.render(renderer);
      renderer.render(scene, camera);
    });
    renderer.autoClear = autoClear;
    renderer.shadowMap.autoUpdate = shadowAuto;
    scene.background = background;
    camera.layers.set(0);
    camera.layers.enable(OVERLAY_LAYER);
  }

  private ensureComposer(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): EffectComposer {
    renderer.getSize(this.size);
    if (!this.composer) {
      const { aoSamples, fogSteps, msaa, bloom } = this.quality;
      const target = new THREE.WebGLRenderTarget(this.size.x, this.size.y, { type: THREE.HalfFloatType, samples: aoSamples > 0 ? msaa : 0 });
      this.composer = new EffectComposer(renderer, target);
      const add = (pass: Pass, label: string) => this.composer!.addPass(perf.timePass(pass, label));
      if (aoSamples > 0) {
        add(new RenderPass(scene, camera), "Scene og skygger");
        this.gtao = this.createGtao(scene, camera, aoSamples);
        add(this.gtao, "Ambient occlusion");
      } else {
        this.sceneDepth = new SceneDepthPass(scene, camera, this.size.x, this.size.y, msaa);
        add(this.sceneDepth, "Scene og skygger");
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
    const pass = new GTAOPass(scene, camera, this.size.x, this.size.y);
    pass.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1, scale: 1.2, samples });
    pass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples });
    pass.blendIntensity = 0.9;
    // GTAO's normalpas skal respektere kvistkortenes udskæring (se cutouts.ts).
    const gtao = pass as unknown as { _renderOverride: (...args: unknown[]) => void; normalMaterial: THREE.Material };
    const renderOverride = gtao._renderOverride.bind(gtao);
    gtao._renderOverride = (...args: unknown[]) => {
      const normalPass = args[1] === gtao.normalMaterial;
      if (normalPass) swapCutoutsIn(scene);
      renderOverride(...args);
      if (normalPass) swapCutoutsOut();
    };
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
