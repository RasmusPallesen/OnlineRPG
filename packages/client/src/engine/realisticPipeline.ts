import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OVERLAY_LAYER } from "./paintStyles";
import { FrostLightPass, frostLight } from "./frostLighting";
import { swapCutoutsIn, swapCutoutsOut } from "./cutouts";

/**
 * Den realistiske prøve: scenen tegnes med ambient occlusion (GTAO), så
 * hjørner, sprækker og området under figurerne bliver mørkere, som i
 * virkeligheden. Navneskilte, skadetal og glød (OVERLAY_LAYER) tegnes
 * bagefter uden AO.
 */
export class RealisticPipeline {
  private composer: EffectComposer | null = null;
  private gtao: GTAOPass | null = null;
  /** Frostplateauets lys og glød (kun når frostLight.enabled). */
  private frost: FrostLightPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  private readonly size = new THREE.Vector2();
  /** Skriver scenens dybde (fra GTAO's egen dybdetekstur) til skærmen, så skilte og glød skjules bag vægge. */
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

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const composer = this.ensureComposer(renderer, scene, camera);

    this.frost!.enabled = frostLight.enabled;
    this.bloom!.enabled = frostLight.enabled;
    this.frost!.depthTexture = this.gtao!.depthTexture;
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
    (this.depthCopy.material as THREE.ShaderMaterial).uniforms.tDepth!.value = this.gtao!.depthTexture;
    this.depthCopy.render(renderer);
    renderer.render(scene, camera);
    renderer.autoClear = autoClear;
    renderer.shadowMap.autoUpdate = shadowAuto;
    scene.background = background;
    camera.layers.set(0);
    camera.layers.enable(OVERLAY_LAYER);
  }

  private ensureComposer(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): EffectComposer {
    renderer.getSize(this.size);
    if (!this.composer) {
      const target = new THREE.WebGLRenderTarget(this.size.x, this.size.y, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(renderer, target);
      this.composer.addPass(new RenderPass(scene, camera));
      this.gtao = new GTAOPass(scene, camera, this.size.x, this.size.y);
      this.gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1, scale: 1.2, samples: 12 });
      this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      this.gtao.blendIntensity = 0.9;
      this.composer.addPass(this.gtao);
      // GTAO's normalpas skal respektere kvistkortenes udskæring (se cutouts.ts).
      const gtao = this.gtao as unknown as { _renderOverride: (...args: unknown[]) => void; normalMaterial: THREE.Material };
      const renderOverride = gtao._renderOverride.bind(gtao);
      gtao._renderOverride = (...args: unknown[]) => {
        const normalPass = args[1] === gtao.normalMaterial;
        if (normalPass) swapCutoutsIn(scene);
        renderOverride(...args);
        if (normalPass) swapCutoutsOut();
      };
      this.frost = new FrostLightPass(camera);
      this.composer.addPass(this.frost);
      // Kun det klareste gløder: glimt i sneen, isen og nordlyset.
      this.bloom = new UnrealBloomPass(new THREE.Vector2(this.size.x, this.size.y), 0.35, 0.55, 1.5);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
    const composer = this.composer;
    const ratio = renderer.getPixelRatio();
    if (composer.renderTarget1.width !== Math.floor(this.size.x * ratio) || composer.renderTarget1.height !== Math.floor(this.size.y * ratio)) {
      composer.setPixelRatio(ratio);
      composer.setSize(this.size.x, this.size.y);
    }
    return composer;
  }

  dispose() {
    this.composer?.dispose();
    this.gtao?.dispose();
    this.frost?.dispose();
    this.bloom?.dispose();
    this.depthCopy.dispose();
  }
}
