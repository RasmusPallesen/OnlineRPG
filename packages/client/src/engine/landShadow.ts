import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import type { ZoneDef } from "@onlinerpg/shared";
import { OPEN_LANDS, type OpenLand } from "@onlinerpg/shared/heights";
import { perf } from "./perf";

/**
 * Landskabets skygge: bakker og bjerge skygger for solen og månen i hele zonen (kun den realistiske stil).
 *
 * Skyggekortet dækker kun de nærmeste 30-42 m, og et bjerg kan kaste skygge flere kilometer. Derfor har landet sit
 * eget kort: for hvert punkt står der, hvor højt op skyggen når. Alt, der er lavere, er i skygge, uanset om det er
 * jord, træer, huse eller figurer, og tågen slår op i samme kort. Kortet laves på grafikkortet ud fra zonens højder,
 * hver gang lyset har flyttet sig lidt.
 *
 * Skyggen findes ved fordobling: først ser hvert punkt ét felt mod lyset, så to, så fire. Ti skridt når over hele dalen.
 */

/** Felter på hver led: 5 m i dalen, under 1 m i de små zoner. */
const CELLS: Record<OpenLand, number> = { valley: 1024, raven: 1024, outdoor: 256, ash: 256, frost: 256 };
/** Så meget (radianer) skal lyset flytte sig, før kortet laves om, og så meget er et spring (/tid, sol til måne). */
const TURN = 0.0006;
const JUMP = 0.03;
/** Skridt pr. billede, når lyset vandrer. */
const PASSES = 2;
/** Lavere end dette (sinus af højden) regnes lyset ikke; så ligger næsten alt i skygge. */
const LOWEST = 0.012;
/** Så længe (sekunder) er skyggerne om at komme frem, når højderne er regnet. */
const FADE_S = 1.5;

/** Skyggens kant bliver blødere, jo længere der er til bjerget (m pr. m); solens skive alene giver ca. halvdelen. */
export const PENUMBRA = 0.02;
/** Kortet er grovere end landet: så meget (m) skal skyggen nå op over en flade, før den tæller. */
export const LAND_BIAS = 0.3;

/** Zonens side (x), skyggernes styrke (y) og kortets felt i meter (z). Et almindeligt objekt deles mellem alle materialer (se snow.ts). */
const land = { x: 1, y: 0, z: 1, w: 0 };
/**
 * Kortet, som materialerne ser det. three.js kopierer teksturer til hvert materiale; denne giver sig selv, så alle
 * peger på det samme, og den kan skifte til et nyt kort uden at røre dem.
 */
const map = new THREE.ExternalTexture();
map.clone = () => map;

export const landUniforms = { tLandShade: { value: map as THREE.Texture }, uLandShade: { value: land } };

/** `landLight(p)`: 1 = lyset når frem til punktet, 0 = der er et bjerg i vejen. */
export const LAND_LIGHT_GLSL = /* glsl */ `
uniform sampler2D tLandShade;
uniform vec4 uLandShade;
float landLight(vec3 p) {
  if (uLandShade.y <= 0.0) return 1.0;
  vec2 top = textureLod(tLandShade, p.xz / uLandShade.x + 0.5, 0.0).rg;
  float soft = 0.3 + 0.15 * uLandShade.z + top.g * ${PENUMBRA.toFixed(3)};
  // Et punkt, der kun skygger for sig selv (afstand 0), er i lys, uanset at kortet er grovere end landet.
  float other = smoothstep(0.4, 1.6, top.g / uLandShade.z);
  return 1.0 - uLandShade.y * other * smoothstep(0.0, soft, top.r - p.y - ${LAND_BIAS.toFixed(2)});
}
`;

let installed = false;
/** Lægger skyggen ind i alle three.js' materialer med lys. Skal kaldes, før det første billede tegnes. */
export function installLandShadow() {
  if (installed) return;
  installed = true;
  for (const kind of ["physical", "lambert", "phong", "toon"] as const) Object.assign(THREE.ShaderLib[kind]!.uniforms, landUniforms);
  const chunk = THREE.ShaderChunk as Record<string, string>;
  chunk.lights_pars_begin += LAND_LIGHT_GLSL;
  const info = "getDirectionalLightInfo( directionalLight, directLight );";
  const lights = chunk.lights_fragment_begin;
  if (!lights?.includes(info)) throw new Error("three.js har ændret lights_fragment_begin: landskabets skygge passer ikke");
  chunk.lights_fragment_begin = lights.replace(info, `${info}\n\t\tdirectLight.color *= landLight( cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz );`);
}

/** Tegner noget, der ikke står i landskabet (ikoner i deres egen renderer). */
export function withoutLand<T>(draw: () => T): T {
  const { y } = land;
  const { sourceTexture } = map;
  land.y = 0;
  map.sourceTexture = null;
  try {
    return draw();
  } finally {
    land.y = y;
    map.sourceTexture = sourceTexture;
  }
}

/** Så mange fordoblinger skal der til, for at det højeste bjerg når så langt, det kan, med lyset i denne højde. */
export function shadePasses(relief: number, rise: number, cell: number, cells: number): number {
  const reach = Math.min(cells * Math.SQRT2, relief / Math.max(rise, 1e-4) / cell);
  return Math.max(1, Math.ceil(Math.log2(reach + 1)));
}

/** Ét skridt: er skyggen fra punktet `ahead` mod lyset højere end den, vi kender, så tag den. G er afstanden til bjerget. */
const stepShader = /* glsl */ `
uniform sampler2D tFrom;
uniform vec2 ahead;
uniform vec2 way;
varying vec2 vUv;
void main() {
  vec2 here = textureLod(tFrom, vUv, 0.0).rg;
  vec2 at = vUv + ahead;
  if (all(greaterThanEqual(at, vec2(0.0))) && all(lessThanEqual(at, vec2(1.0)))) {
    vec2 there = textureLod(tFrom, at, 0.0).rg;
    if (there.r - way.y > here.r) here = vec2(there.r - way.y, there.g + way.x);
  }
  gl_FragColor = vec4(here, 0.0, 1.0);
}
`;
const quad = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
  new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader,
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
    }),
  );

interface Job {
  dir: THREE.Vector3;
  pass: number;
  passes: number;
}

/** "?land=0" viser billedet uden landskabets skygger (til sammenligning). */
const off = typeof location !== "undefined" && new URLSearchParams(location.search).get("land") === "0";

/** Holder kortet ved lige. Én pr. spil. */
export class LandShadow {
  private look: OpenLand | null = null;
  private worker: Worker | null = null;
  private heights: THREE.DataTexture | null = null;
  private relief = 0;
  private cells = 0;
  private targets: THREE.WebGLRenderTarget[] = [];
  private job: Job | null = null;
  /** Lysets retning i det kort, der vises. */
  private readonly shown = new THREE.Vector3();
  private readonly uniforms = { tFrom: { value: null as THREE.Texture | null }, ahead: { value: new THREE.Vector2() }, way: { value: new THREE.Vector2() } };
  private readonly step = quad(stepShader, this.uniforms);

  constructor(private readonly renderer: THREE.WebGLRenderer) {}

  setLook(look: ZoneDef["look"]) {
    const open = look === "crypt" || look === "castle" || off ? null : look;
    if (open === this.look) return;
    this.clear();
    this.look = open;
    if (!open) return;
    const n = CELLS[open];
    const worker = (this.worker = new Worker(new URL("./landHeights.worker.ts", import.meta.url), { type: "module" }));
    worker.onmessage = (e: MessageEvent<Float32Array>) => {
      if (this.worker === worker) this.receive(e.data, n);
      worker.terminate();
    };
    // Uden højderne er der blot ingen skygger fra landet.
    worker.onerror = (e) => console.warn("Landskabets skygge kunne ikke regnes", e.message);
    worker.postMessage({ look: open, n });
  }

  private clear() {
    land.y = 0;
    map.sourceTexture = null;
    this.worker?.terminate();
    this.worker = null;
    this.heights?.dispose();
    this.heights = null;
    for (const t of this.targets) t.dispose();
    this.targets = [];
    this.job = null;
    this.shown.set(0, 0, 0);
  }

  private receive(heights: Float32Array, n: number) {
    const data = new Uint16Array(n * n * 2);
    let [low, high] = [Infinity, -Infinity];
    for (let i = 0; i < heights.length; i++) {
      const h = heights[i]!;
      low = Math.min(low, h);
      high = Math.max(high, h);
      data[i * 2] = THREE.DataUtils.toHalfFloat(h);
    }
    this.relief = high - low;
    this.cells = n;
    this.heights = new THREE.DataTexture(data, n, n, THREE.RGFormat, THREE.HalfFloatType);
    this.heights.magFilter = this.heights.minFilter = THREE.LinearFilter;
    this.heights.needsUpdate = true;
    this.targets = Array.from({ length: 3 }, () => new THREE.WebGLRenderTarget(n, n, { format: THREE.RGFormat, type: THREE.HalfFloatType, depthBuffer: false }));
  }

  /** Kaldes hvert billede med den sande retning til solen eller månen (længde 1). */
  update(dir: THREE.Vector3, dt: number) {
    if (!this.heights || !this.look) return;
    const { size } = OPEN_LANDS[this.look];
    land.x = size;
    land.z = size / this.cells;
    const turned = this.shown.lengthSq() === 0 ? Infinity : this.shown.angleTo(dir);
    if (turned > JUMP || (!this.job && turned > TURN)) {
      const flat = Math.hypot(dir.x, dir.z);
      const rise = Math.max(dir.y, LOWEST) / Math.max(flat, 1e-4);
      this.job = { dir: dir.clone(), pass: 0, passes: shadePasses(this.relief, rise, size / this.cells, this.cells) };
    }
    if (this.job) perf.time("Landskabets skygge", () => this.work(this.job!, size, turned > JUMP ? Infinity : PASSES));
    if (map.sourceTexture) land.y = Math.min(1, land.y + Math.max(dt, 0) / FADE_S);
  }

  /** Tager de næste `passes` skridt og viser kortet, når det er færdigt. */
  private work(job: Job, size: number, passes: number) {
    const { renderer, uniforms: u, targets } = this;
    const before = renderer.getRenderTarget();
    const { x, y, z } = job.dir;
    const flat = Math.max(Math.hypot(x, z), 1e-4);
    const cell = size / this.cells;
    // targets[0] vises; de to andre skiftes til at være kilde og mål.
    for (let k = 0; k < passes && job.pass < job.passes; k++, job.pass++) {
      const to = targets[1 + (job.pass % 2)]!;
      u.tFrom.value = job.pass === 0 ? this.heights : targets[2 - (job.pass % 2)]!.texture;
      const length = cell * 2 ** job.pass;
      u.ahead.value.set(x / flat, z / flat).multiplyScalar(length / size);
      u.way.value.set(length, (length * Math.max(y, LOWEST)) / flat);
      renderer.setRenderTarget(to);
      this.step.render(renderer);
    }
    renderer.setRenderTarget(before);
    if (job.pass < job.passes) return;
    const done = 1 + ((job.passes - 1) % 2);
    [targets[0], targets[done]] = [targets[done]!, targets[0]!];
    map.sourceTexture = (renderer.properties.get(targets[0]!.texture) as { __webglTexture: WebGLTexture }).__webglTexture;
    this.shown.copy(job.dir);
    this.job = null;
  }

  dispose() {
    this.clear();
    (this.step.material as THREE.Material).dispose();
    this.step.dispose();
  }
}
