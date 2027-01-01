import * as THREE from "three";

/**
 * Malede stile: scenen tegnes til en tekstur, og en shader maler den på
 * skærmen som oliemaleri eller pen og akvarel. Navneskilte og skadetal
 * (lag OVERLAY_LAYER) tegnes bagefter, så de forbliver skarpe; dybden fra
 * scenen skrives med, så de stadig gemmer sig bag vægge.
 */
export type RenderStyle = "standard" | "oil" | "watercolor" | "realistic";

export const RENDER_STYLES: ReadonlyArray<{ id: RenderStyle; label: string }> = [
  { id: "standard", label: "Standard" },
  { id: "oil", label: "Oliemaleri" },
  { id: "watercolor", label: "Pen og akvarel" },
  { id: "realistic", label: "Realistisk (prøve)" },
];

/** Den realistiske stil skifter modeller og terræn og kræver derfor, at siden indlæses igen. */
export const needsReload = (a: RenderStyle, b: RenderStyle) => (a === "realistic") !== (b === "realistic");

export const isRenderStyle = (v: unknown): v is RenderStyle => RENDER_STYLES.some((s) => s.id === v);

/**
 * Lag for ting, der ikke skal males: navneskilte, flydende tal og glød, der
 * er regnet i skærmfarver (toneMapped: false). Additiv glød lagt i lineært lys
 * før tonemapping ville ellers blive til store, skarpt afgrænsede skiver.
 */
export const OVERLAY_LAYER = 1;
/**
 * Et lys skal være tændt i begge lag. Ellers ser three.js to forskellige sæt lys i hvert billede (scenen og det ovenpå)
 * og regner alle belyste materialers shader ud igen hver gang (6.179).
 */
export function lightBothLayers<T extends THREE.Light>(light: T): T {
  light.layers.enable(OVERLAY_LAYER);
  return light;
}

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** Fælles hjælpere: tonemapping som rendereren (ACES), sRGB, støj og lineær dybde. */
const COMMON = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 resolution;
uniform float pixelRatio;
uniform float cameraNear;
uniform float cameraFar;
varying vec2 vUv;

vec3 RRTAndODTFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 aces(vec3 color) {
  const mat3 inM = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 outM = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  color *= 1.0 / 0.6;
  color = inM * color;
  color = RRTAndODTFit(color);
  color = outM * color;
  return clamp(color, 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
/** Farven som den ville se ud på skærmen (tonemappet, sRGB). */
vec3 display(vec2 uv) {
  return toSRGB(aces(texture2D(tColor, uv).rgb));
}
float linearDepth(vec2 uv) {
  float z = texture2D(tDepth, uv).r * 2.0 - 1.0;
  return (2.0 * cameraNear * cameraFar) / (cameraFar + cameraNear - z * (cameraFar - cameraNear));
}
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

/**
 * Kuwahara-filter: hvert punkt får middelfarven fra den af fire kvadranter,
 * der varierer mindst. Kanter bevares, flader bliver til penselstrøg.
 * Afstanden mellem prøverne følger pixelRatio, så prisen er den samme på skærme med høj opløsning.
 */
vec3 kuwahara(vec2 uv, int radius, float stride) {
  vec2 texel = stride / resolution;
  vec3 mean[4];
  vec3 sq[4];
  for (int k = 0; k < 4; k++) { mean[k] = vec3(0.0); sq[k] = vec3(0.0); }
  float n = 0.0;
  for (int j = 0; j <= 6; j++) {
    if (j > radius) break;
    for (int i = 0; i <= 6; i++) {
      if (i > radius) break;
      vec3 c0 = display(uv + vec2(-float(i), -float(j)) * texel);
      vec3 c1 = display(uv + vec2( float(i), -float(j)) * texel);
      vec3 c2 = display(uv + vec2(-float(i),  float(j)) * texel);
      vec3 c3 = display(uv + vec2( float(i),  float(j)) * texel);
      mean[0] += c0; sq[0] += c0 * c0;
      mean[1] += c1; sq[1] += c1 * c1;
      mean[2] += c2; sq[2] += c2 * c2;
      mean[3] += c3; sq[3] += c3 * c3;
      n += 1.0;
    }
  }
  float best = 1e9;
  vec3 result = vec3(0.0);
  for (int k = 0; k < 4; k++) {
    vec3 m = mean[k] / n;
    vec3 v = abs(sq[k] / n - m * m);
    float s = v.r + v.g + v.b;
    if (s < best) { best = s; result = m; }
  }
  return result;
}
`;

const OIL = /* glsl */ `
${COMMON}
void main() {
  vec2 px = vUv * resolution / pixelRatio; // skærmpixel (uafhængig af pixelRatio)

  // Strøgenes retning følger formerne (vinkelret på lysstyrkens gradient).
  vec2 e = vec2(2.0 * pixelRatio, 0.0) / resolution;
  float gx = luma(display(vUv + e.xy)) - luma(display(vUv - e.xy));
  float gy = luma(display(vUv + e.yx)) - luma(display(vUv - e.yx));
  float angle = atan(gy, gx) + 1.5708;
  float strength = smoothstep(0.0, 0.08, length(vec2(gx, gy)));
  angle = mix(0.6, angle, strength); // på flader: et roligt, skråt strøg
  mat2 rot = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));

  // Penslen trækker farven med sig langs strøget; det bryder også filterets kvadratiske mønster.
  vec2 along = vec2(cos(angle), sin(angle));
  float drag = (fbm(rot * px * vec2(0.05, 0.6)) - 0.5) * 7.0;
  vec3 color = kuwahara(vUv + along * drag * pixelRatio / resolution, 5, pixelRatio);

  // Tykke penselstrøg som relief: aflange striber af støj, belyst fra øverst til venstre.
  vec2 sp = rot * px;
  vec2 stretch = vec2(0.06, 0.45);
  float h = fbm(sp * stretch);
  float hx = fbm((sp + vec2(1.0, 0.0)) * stretch);
  float hy = fbm((sp + vec2(0.0, 1.0)) * stretch);
  vec3 n = normalize(vec3((h - hx) * 6.0, (h - hy) * 6.0, 1.0));
  float relief = dot(n, normalize(vec3(-0.5, 0.6, 0.8)));
  color *= 0.86 + 0.2 * relief;

  // Lærredets vævning.
  float weave = sin(px.x * 1.9) * sin(px.y * 1.9);
  color *= 0.985 + 0.025 * weave;

  // Lidt mættere og varmere, som olie på en brun undermaling; mørke partier går mod umbra, ikke sort.
  float l = luma(color);
  color = mix(vec3(l), color, 1.18);
  color = mix(vec3(0.16, 0.11, 0.07), color, smoothstep(0.0, 0.35, l) * 0.25 + 0.75);
  color *= vec3(1.03, 1.0, 0.95);

  // Mørkere hjørner, som et maleri i dæmpet lys.
  vec2 v = vUv - 0.5;
  color *= 1.0 - dot(v, v) * 0.45;

  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  gl_FragDepth = texture2D(tDepth, vUv).r;
}`;

const WATERCOLOR = /* glsl */ `
${COMMON}
const vec3 PAPER = vec3(0.957, 0.925, 0.851);
const vec3 INK = vec3(0.17, 0.12, 0.08);

float edgeAt(vec2 uv, vec2 texel) {
  // Blæk på silhuetter (spring i dybden) og på tydelige farveskift.
  float d = linearDepth(uv);
  float dl = linearDepth(uv - vec2(texel.x, 0.0));
  float dr = linearDepth(uv + vec2(texel.x, 0.0));
  float du = linearDepth(uv + vec2(0.0, texel.y));
  float dd = linearDepth(uv - vec2(0.0, texel.y));
  float depthEdge = (abs(dl + dr - 2.0 * d) + abs(du + dd - 2.0 * d)) / max(d, 0.5);
  float l = luma(display(uv));
  float ll = luma(display(uv - vec2(texel.x, 0.0)));
  float lr = luma(display(uv + vec2(texel.x, 0.0)));
  float lu = luma(display(uv + vec2(0.0, texel.y)));
  float ld = luma(display(uv - vec2(0.0, texel.y)));
  float colorEdge = length(vec2(lr - ll, lu - ld));
  // Langt væk tegnes færre streger, så baggrunden ikke bliver kradset.
  float fade = 1.0 - smoothstep(40.0, 110.0, d);
  return max(smoothstep(0.035, 0.09, depthEdge), smoothstep(0.16, 0.32, colorEdge) * 0.7) * fade;
}

void main() {
  vec2 px = vUv * resolution / pixelRatio;
  vec2 texel = pixelRatio / resolution;

  // Hånden ryster lidt: farven og stregerne flyttes en smule efter støj.
  vec2 wobble = (vec2(fbm(px * 0.035), fbm(px * 0.035 + 17.0)) - 0.5) * 5.0 * texel;
  vec3 wash = kuwahara(vUv + wobble, 3, pixelRatio);

  // Pigment samler sig i kanten af en vask: mørkere, hvor farven skifter.
  vec3 soft = kuwahara(vUv + wobble * 2.0, 3, pixelRatio * 2.5);
  float pooling = clamp(length(wash - soft) * 2.2, 0.0, 0.35);

  // Papirets struktur: pigmentet lægger sig i fordybningerne.
  float grain = fbm(px * 0.45);
  float blotch = fbm(px * 0.012 + 3.0);
  float density = 0.78 + 0.22 * blotch - 0.12 * grain + pooling;

  // Akvarel er gennemsigtig: lyse partier er papiret, der skinner igennem.
  vec3 pigment = mix(vec3(1.0), wash, clamp(density, 0.0, 1.2));
  pigment = mix(vec3(luma(pigment)), pigment, 0.9);
  vec3 color = PAPER * pigment;

  // Pennestreger: lidt ujævne i tykkelse og tryk.
  float edge = edgeAt(vUv + wobble * 0.6, texel * 1.2);
  float pressure = 0.55 + 0.45 * noise(px * 0.08);
  color = mix(color, INK, edge * pressure);

  // Kanten af papiret er lidt mørkere.
  vec2 v = vUv - 0.5;
  color *= 1.0 - dot(v, v) * 0.25;

  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  gl_FragDepth = texture2D(tDepth, vUv).r;
}`;

export class PaintPipeline {
  private target: THREE.WebGLRenderTarget | null = null;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: THREE.Mesh;
  private readonly materials: Record<"oil" | "watercolor", THREE.ShaderMaterial>;

  constructor() {
    const make = (fragmentShader: string) =>
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader,
        uniforms: {
          tColor: { value: null },
          tDepth: { value: null },
          resolution: { value: new THREE.Vector2(1, 1) },
          pixelRatio: { value: 1 },
          cameraNear: { value: 0.1 },
          cameraFar: { value: 500 },
        },
        // Dybden skal skrives (navneskiltene testes mod den), og det sker kun med dybdetest slået til.
        depthTest: true,
        depthFunc: THREE.AlwaysDepth,
        depthWrite: true,
        toneMapped: false,
      });
    this.materials = { oil: make(OIL), watercolor: make(WATERCOLOR) };
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.materials.oil);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  private ensureTarget(renderer: THREE.WebGLRenderer) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (this.target && this.target.width === size.x && this.target.height === size.y) return this.target;
    this.target?.dispose();
    const depthTexture = new THREE.DepthTexture(size.x, size.y);
    depthTexture.type = THREE.UnsignedIntType;
    this.target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, depthTexture });
    return this.target;
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, style: "oil" | "watercolor") {
    const target = this.ensureTarget(renderer);
    // 1. Verden (uden navneskilte) til teksturen; ingen tonemapping her, den sker i shaderen.
    camera.layers.set(0);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);

    // 2. Maleriet på skærmen (skriver også scenens dybde).
    const material = this.materials[style];
    const u = material.uniforms;
    u.tColor!.value = target.texture;
    u.tDepth!.value = target.depthTexture;
    (u.resolution!.value as THREE.Vector2).set(target.width, target.height);
    u.pixelRatio!.value = renderer.getPixelRatio();
    u.cameraNear!.value = camera.near;
    u.cameraFar!.value = camera.far;
    this.quad.material = material;
    renderer.render(this.quadScene, this.quadCamera);

    // 3. Navneskilte og tal ovenpå, skarpe, men stadig skjult bag vægge.
    // Skygger og baggrund er allerede tegnet; de skal ikke tegnes igen.
    const autoClear = renderer.autoClear;
    const shadows = renderer.shadowMap.autoUpdate;
    const background = scene.background;
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    scene.background = null;
    // Intet har flyttet sig, siden scenen blev tegnet.
    const matrices = scene.matrixWorldAutoUpdate;
    scene.matrixWorldAutoUpdate = false;
    camera.layers.set(OVERLAY_LAYER);
    renderer.render(scene, camera);
    scene.background = background;
    scene.matrixWorldAutoUpdate = matrices;
    renderer.shadowMap.autoUpdate = shadows;
    renderer.autoClear = autoClear;
    camera.layers.set(0);
    camera.layers.enable(OVERLAY_LAYER);
  }

  dispose() {
    this.target?.dispose();
    for (const m of Object.values(this.materials)) m.dispose();
    this.quad.geometry.dispose();
  }
}
