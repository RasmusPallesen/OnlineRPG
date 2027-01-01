import * as THREE from "three";
import type { Air } from "./land";
import { Pass, FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import type { ZoneDef, WeatherLook } from "@onlinerpg/shared";
import { season, seasonGrade } from "./season";

/**
 * Farvekorrektionen i den realistiske stil. Hver zonetype har sin farvetone (data i
 * {@link GRADES}); udendørs følger den døgnet og vejret, og ved zoneskift glider den
 * over i den nye. Trinnet ligger før tonemapping og regner i lineært lys. Navneskilte,
 * skadetal og markeringer tegnes bagefter og ændrer derfor ikke farve.
 */
export interface Grade {
  /** Ganges på de mørke og de lyse toner. */
  shadow: THREE.Color;
  highlight: THREE.Color;
  saturation: number;
  /** Kontrast om mellemgrå. Over 1 gør mørke steder sværere at se; derfor 1 om natten og indendørs. */
  contrast: number;
  exposure: number;
  /** Farven, billedets kanter ganges med (hvid = ingen vignet). */
  vignette: THREE.Color;
}

type Rgb = readonly [number, number, number];
interface Tone {
  shadow: Rgb;
  highlight: Rgb;
  saturation: number;
  contrast: number;
  exposure: number;
}
interface ZoneGrade {
  night: Tone;
  dawn: Tone;
  noon: Tone;
  dusk: Tone;
  vignette: Rgb;
  /** Hvor meget gråvejr og regn trækker mætningen ned og gør skyggerne køligere (0–1). */
  weather: number;
}

/** Indendørs er der intet døgn: samme tone hele tiden. */
const indoor = (tone: Tone, vignette: Rgb): ZoneGrade => ({ night: tone, dawn: tone, noon: tone, dusk: tone, vignette, weather: 0 });

export const GRADES: Record<ZoneDef["look"], ZoneGrade> = {
  // Lindevang: varm og frodig om dagen, gyldne kanter på døgnet, blå men læsbar nat.
  outdoor: {
    night: { shadow: [0.86, 0.93, 1.12], highlight: [0.95, 0.98, 1.06], saturation: 0.82, contrast: 1, exposure: 1 },
    dawn: { shadow: [0.93, 0.92, 1.08], highlight: [1.09, 1.0, 0.91], saturation: 1.06, contrast: 1.03, exposure: 1.02 },
    noon: { shadow: [0.96, 0.99, 1.06], highlight: [1.03, 1.01, 0.97], saturation: 1.06, contrast: 1.04, exposure: 1 },
    dusk: { shadow: [0.92, 0.89, 1.08], highlight: [1.11, 0.98, 0.87], saturation: 1.05, contrast: 1.03, exposure: 1 },
    vignette: [0.88, 0.89, 0.93],
    weather: 1,
  },
  // Dalen: frisk og dyb; varm, tåget morgen, gylden aften og en blå nat. Skov, eng og højland farver oven i (se applyMood).
  valley: {
    night: { shadow: [0.82, 0.92, 1.14], highlight: [0.93, 0.98, 1.07], saturation: 0.82, contrast: 0.95, exposure: 1.85 },
    dawn: { shadow: [0.9, 0.94, 1.09], highlight: [1.12, 1.0, 0.88], saturation: 1.05, contrast: 1.03, exposure: 1.04 },
    noon: { shadow: [0.92, 1.0, 1.05], highlight: [1.04, 1.01, 0.95], saturation: 1.05, contrast: 1.06, exposure: 1.02 },
    dusk: { shadow: [0.9, 0.88, 1.1], highlight: [1.15, 0.97, 0.83], saturation: 1.07, contrast: 1.04, exposure: 1.02 },
    vignette: [0.84, 0.86, 0.9],
    weather: 1,
  },
  // Ravneskoven: køligere og mørkere end Dalen; hvert område lægger sin egen tone oven i (ravenLand.ts).
  raven: {
    night: { shadow: [0.8, 0.92, 1.14], highlight: [0.9, 0.98, 1.08], saturation: 0.72, contrast: 0.97, exposure: 1.7 },
    dawn: { shadow: [0.9, 0.95, 1.08], highlight: [1.08, 1.0, 0.91], saturation: 0.95, contrast: 1.04, exposure: 1 },
    noon: { shadow: [0.91, 0.99, 1.05], highlight: [1.02, 1.0, 0.96], saturation: 0.96, contrast: 1.07, exposure: 0.98 },
    dusk: { shadow: [0.92, 0.87, 1.08], highlight: [1.15, 0.94, 0.82], saturation: 0.98, contrast: 1.06, exposure: 0.97 },
    vignette: [0.78, 0.8, 0.86],
    weather: 1,
  },
  // Askeheden: udvasket og støvet; varmen er kun tilbage i det lyse.
  ash: {
    night: { shadow: [0.9, 0.94, 1.08], highlight: [0.98, 0.98, 1.02], saturation: 0.7, contrast: 1, exposure: 1 },
    dawn: { shadow: [0.96, 0.93, 1.03], highlight: [1.09, 0.99, 0.9], saturation: 0.88, contrast: 1.04, exposure: 1 },
    noon: { shadow: [0.97, 0.98, 1.03], highlight: [1.04, 1.0, 0.94], saturation: 0.85, contrast: 1.05, exposure: 1 },
    dusk: { shadow: [0.95, 0.9, 1.02], highlight: [1.11, 0.96, 0.86], saturation: 0.88, contrast: 1.04, exposure: 1 },
    vignette: [0.84, 0.82, 0.82],
    weather: 0.6,
  },
  // Frostplateauet: tonerne fra afsnit 6.83, uændrede.
  frost: {
    night: { shadow: [0.78, 0.86, 1.12], highlight: [0.9, 0.97, 1.1], saturation: 0.62, contrast: 1.08, exposure: 0.92 },
    dawn: { shadow: [0.86, 0.88, 1.1], highlight: [1.12, 0.98, 0.9], saturation: 1.05, contrast: 1.04, exposure: 1.02 },
    noon: { shadow: [0.84, 0.93, 1.14], highlight: [1.0, 0.99, 0.98], saturation: 0.95, contrast: 1.16, exposure: 0.8 },
    dusk: { shadow: [0.9, 0.86, 1.12], highlight: [1.08, 0.96, 0.9], saturation: 0.85, contrast: 1.08, exposure: 0.95 },
    vignette: [0.72, 0.78, 0.9],
    weather: 0,
  },
  // Krypten: kolde, let grønlige skygger mod varmt fakkellys.
  crypt: indoor({ shadow: [0.88, 1.0, 1.06], highlight: [1.08, 1.0, 0.88], saturation: 0.95, contrast: 1, exposure: 1 }, [0.78, 0.8, 0.84]),
  // Slottet og fangekælderen: vinrøde, kølige skygger mod gyldent lys.
  castle: indoor({ shadow: [1.02, 0.92, 1.06], highlight: [1.09, 0.99, 0.87], saturation: 1, contrast: 1, exposure: 1 }, [0.8, 0.76, 0.8]),
};

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const createGrade = (): Grade => ({
  shadow: new THREE.Color(1, 1, 1),
  highlight: new THREE.Color(1, 1, 1),
  saturation: 1,
  contrast: 1,
  exposure: 1,
  vignette: new THREE.Color(1, 1, 1),
});

/** Farvetonen for en zonetype, døgnets fase (0 = midnat, 0,25 = solopgang, 0,75 = solnedgang) og vejret. */
export function sampleGrade(look: ZoneDef["look"], phase: number, weather: Pick<WeatherLook, "gray" | "rain">, out: Grade): Grade {
  const g = GRADES[look];
  const elev = Math.sin((phase - 0.25) * Math.PI * 2);
  const golden = smooth(-0.18, 0.02, elev) * (1 - smooth(0.15, 0.45, elev));
  const night = 1 - smooth(-0.2, 0.05, elev);
  const edge = phase < 0.5 ? g.dawn : g.dusk;
  const blend = (noon: number, gold: number, dark: number) => {
    const day = noon + (gold - noon) * golden;
    return day + (dark - day) * night;
  };
  const color = (key: "shadow" | "highlight") =>
    out[key].setRGB(blend(g.noon[key][0], edge[key][0], g.night[key][0]), blend(g.noon[key][1], edge[key][1], g.night[key][1]), blend(g.noon[key][2], edge[key][2], g.night[key][2]));
  color("shadow");
  color("highlight");
  for (const k of ["saturation", "contrast", "exposure"] as const) out[k] = blend(g.noon[k], edge[k], g.night[k]);
  out.vignette.setRGB(...g.vignette);
  const dull = g.weather * Math.min(1, weather.gray * 0.7 + weather.rain * 0.3);
  out.saturation *= 1 - 0.18 * dull;
  out.shadow.r *= 1 - 0.05 * dull;
  out.shadow.b *= 1 + 0.04 * dull;
  return out;
}

const tone = new THREE.Color();
/** Stedets stemning i dalen (valleyMood.ts): under de tunge kroner er alt køligt, grønt og dæmpet, på engen varmt, mod højlandet køligt og blegt. */
export function applyMood(g: Grade, m: { forest: number; meadow: number; water: number; highland: number; ruin?: number; air?: Air }) {
  const { forest, meadow, water, highland } = m;
  g.shadow.r *= 1 - 0.13 * forest - 0.03 * water;
  g.shadow.g *= 1 + 0.02 * forest;
  g.shadow.b *= 1 - 0.03 * forest + 0.04 * water + 0.05 * highland;
  g.highlight.r *= 1 + 0.03 * meadow - 0.04 * forest - 0.03 * highland;
  g.highlight.g *= 1 + 0.02 * forest;
  g.highlight.b *= 1 - 0.05 * meadow - 0.04 * forest + 0.04 * highland;
  g.saturation *= 1 + 0.07 * meadow - 0.16 * highland;
  g.contrast *= 1 + 0.03 * forest;
  g.exposure *= 1 - 0.05 * forest + 0.03 * meadow;
  g.vignette.multiplyScalar(1 - 0.12 * forest);
  // Klosteret: farverne er falmet, og skyggerne er kolde.
  const ruin = m.ruin ?? 0;
  g.saturation *= 1 - 0.16 * ruin;
  g.shadow.r *= 1 - 0.05 * ruin;
  g.shadow.b *= 1 + 0.06 * ruin;
  g.vignette.multiplyScalar(1 - 0.08 * ruin);
  // Ravneskovens områder har hver deres luft.
  const { air } = m;
  if (!air) return;
  g.shadow.multiply(tone.setRGB(...air.shadow));
  g.highlight.multiply(tone.setRGB(...air.highlight));
  g.saturation *= air.saturation;
  g.exposure *= air.exposure;
}

/** Sekunder, farvetonen er om at glide det meste af vejen over i en ny zones. */
const GLIDE_S = 0.6;

/** Den farvetone, der tegnes med lige nu. Spillet opdaterer den hver frame. */
export const colorGrade = {
  now: createGrade(),
  target: createGrade(),
  started: false,
  update(look: ZoneDef["look"], phase: number, weather: Pick<WeatherLook, "gray" | "rain">, dt: number, mood?: Parameters<typeof applyMood>[1]) {
    const to = sampleGrade(look, phase, weather, this.target);
    if (mood) applyMood(to, mood);
    if (look === "outdoor" || look === "valley" || look === "raven") seasonGrade(to, season.day);
    const k = this.started ? 1 - Math.exp(-dt / GLIDE_S) : 1;
    this.started = true;
    for (const key of ["shadow", "highlight", "vignette"] as const) this.now[key].lerp(to[key], k);
    for (const key of ["saturation", "contrast", "exposure"] as const) this.now[key] += (to[key] - this.now[key]) * k;
  },
};

const fragmentShader = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec3 shadowTint;
uniform vec3 highlightTint;
uniform vec3 vignette;
uniform float saturation;
uniform float contrast;
uniform float exposure;
varying vec2 vUv;
void main() {
  vec3 col = texture2D(tDiffuse, vUv).rgb * exposure;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col *= mix(shadowTint, highlightTint, smoothstep(0.05, 0.9, l));
  col = mix(vec3(l), col, saturation);
  col = max((col - 0.18) * contrast + 0.18, 0.0);
  float vig = smoothstep(0.85, 0.25, length((vUv - 0.5) * vec2(1.25, 1.0)));
  col *= mix(vignette, vec3(1.0), vig);
  gl_FragColor = vec4(col, 1.0);
}
`;

/** Efterbehandlingstrinnet: lægger {@link colorGrade} på billedet. */
export class ColorGradePass extends Pass {
  private readonly material = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      shadowTint: { value: colorGrade.now.shadow },
      highlightTint: { value: colorGrade.now.highlight },
      vignette: { value: colorGrade.now.vignette },
      saturation: { value: 1 },
      contrast: { value: 1 },
      exposure: { value: 1 },
    },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  private readonly quad = new FullScreenQuad(this.material);

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const u = this.material.uniforms;
    u.tDiffuse!.value = readBuffer.texture;
    u.saturation!.value = colorGrade.now.saturation;
    u.contrast!.value = colorGrade.now.contrast;
    u.exposure!.value = colorGrade.now.exposure;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  override dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}
