import * as THREE from "three";
import { LAPSE, SNOW_PER_METER, WEATHER_LOOK, iceCover, snowIndex, snowShare, temperatureAt, type WeatherId, type WeatherLook, type ZoneDef } from "@onlinerpg/shared";

/**
 * Årstidens sne uden for Frostplateauet (som har sit eget snelag, realisticFrost.ts): hvor koldt det er, om regnen
 * falder som sne, og laget på jord, huse, sten og træer.
 *
 * Snelaget lægges ind i three.js' egen stump af shaderen, hvor materialets farve er færdig og lyset endnu ikke er
 * regnet. Derfor får alle standardmaterialer det, også dem, der har skrevet deres shader om, og modeller, der hentes
 * senere. Er der ingen sne, koster det én sammenligning.
 */

/**
 * Ét fælles tal til alle materialer: snetallet i højde 0 (x), stigningen pr. meter (y), det mest, der må ligge (z),
 * og dagslyset i glitteret (w); negativt, når sneen er grå af aske. Det må ikke være en Vector4: three.js kopierer dem til hvert materiale, men deler
 * almindelige objekter, så én ændring her slår igennem overalt.
 */
const NONE = { x: 0, y: 0, z: 0, w: 0 };
const shared = { ...NONE };
/**
 * Friskfalden sne (x), temperaturen i højde 0 (y), højden, hvor sneen bliver liggende hele sommeren (z), og rim (w).
 * Den friske sne har sin egen plads, fordi den smelter efter temperaturen på stedet og ikke efter årstiden.
 */
const freshly = { x: 0, y: 0, z: 1e6, w: 0 };

/** Så varmt (grader) skal der være, før det tordner. */
export const THUNDER_ABOVE = 8;

/** Temperaturen i krypten og slottets kældre. */
const CELLAR = 8;
/** Frostplateauet ligger højt og er altid i frost, også om sommeren. */
export const plateauTemperature = (valley: number) => 0.45 * valley - 14;

/** Hvor meget snestorm (0-1) der er, når så meget (`falling`, 0-1) falder som sne. Et almindeligt snefald er ikke en storm. */
export function blizzardOf(falling: number): number {
  const t = Math.min(1, Math.max(0, (falling - 0.45) / 0.5));
  return t * t * (3 - 2 * t);
}
/** Så langt (m) man højst kan se i et let snefald og i en snestorm. */
export const SNOW_SIGHT = { light: 420, blizzard: 50 };

/** Zonernes klima: dalbundens højde, hvor mange gange hurtigere sneen tiltager med højden end i Dalen, og den mest sne, der kan ligge. */
const CLIMATE: Partial<Record<ZoneDef["look"], { floor: number; steep: number; most: number; summer?: number }>> = {
  // Om sommeren ligger der kun pletter på de højeste toppe (dalens fjelde når 568 m).
  valley: { floor: 20, steep: 1, most: 1, summer: 455 },
  // Ravneskoven stiger 400 m: på Kanten ligger der sne knap to måneder længere end i bunden.
  raven: { floor: 50, steep: 1, most: 1, summer: 430 },
  // Lindevangs fjelde er kun 30 m høje, men skal have sne før engene. Sneen er tyndere, så zonen ikke ligner plateauet.
  outdoor: { floor: 6, steep: 16, most: 0.52 },
  // Askeheden er varm nedefra: et tyndt lag i de koldeste uger.
  ash: { floor: 10, steep: 1, most: 0.55 },
};

const SNOW_PARS_GLSL = /* glsl */ `
uniform vec4 uSeasonSnow;
uniform vec4 uSeasonFresh;
/** Hvor godt fladen holder på sneen (0-1). Materialer kan sætte det, før lyset regnes. */
float snowHold = 1.0;
/** Lægges til, hvor meget fladen vender op: kviste, der strutter til siden, bærer også sne. */
float snowLift = 0.0;
#ifndef NO_SNOW
float snowHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** Støv i rummet: på en lodret flade ville et mønster set oppefra blive til skrå striber. */
float snowNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 a = i.xy + i.z * vec2(37.0, 17.0), b = a + vec2(37.0, 17.0);
  vec4 h = mix(vec4(snowHash(a), snowHash(a + vec2(1, 0)), snowHash(a + vec2(0, 1)), snowHash(a + vec2(1, 1))),
    vec4(snowHash(b), snowHash(b + vec2(1, 0)), snowHash(b + vec2(0, 1)), snowHash(b + vec2(1, 1))), f.z);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
float snowNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(snowHash(i), snowHash(i + vec2(1, 0)), f.x), mix(snowHash(i + vec2(0, 1)), snowHash(i + vec2(1, 1)), f.x), f.y);
}
#endif
`;

const SNOW_GLSL = /* glsl */ `
#ifndef NO_SNOW
if (uSeasonSnow.x > -8.0) {
  vec3 snowAt = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
  float airThere = uSeasonFresh.y - ${LAPSE.toFixed(4)} * snowAt.y;
  float lasting = max(uSeasonSnow.x + uSeasonSnow.y * snowAt.y, 0.0045 * (snowAt.y - uSeasonFresh.z));
  float snowDeep = min(clamp(lasting, 0.0, 1.0) + uSeasonFresh.x * clamp((5.0 - airThere) * 0.25, 0.0, 1.0), uSeasonSnow.z) * snowHold;
  // Tøsne er grå og våd.
  float thaw = clamp(airThere * 0.25, 0.0, 1.0);
  if (uSeasonFresh.w > 0.01 && snowDeep < 0.9 && snowHold > 0.0) {
    // Rim: et tyndt, hvidt lag af krystaller på alt, der vender mod himlen, tættest på spidser og kanter.
    // Inde i en krone aftager det jævnt; en fast grænse ville stå som en lige streg tværs over grenene.
    float open = smoothstep(0.1, 0.8, dot(normal, viewMatrix[1].xyz) + snowLift);
    float rime = uSeasonFresh.w * open * smoothstep(0.0, 0.5, snowHold) * (0.35 + 0.65 * mix(snowNoise((snowAt.xz + snowAt.y * vec2(0.37, 0.61)) * 9.0), 0.5, smoothstep(12.0, 50.0, length(vViewPosition))));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.68, 0.76), 0.62 * rime);
    roughnessFactor = mix(roughnessFactor, 0.7, rime);
  }
  if (snowDeep > 0.01) {
    // Sneen ligger på det, der vender op. Fladens egen form tæller mest; normalkortets detaljer bryder kanten.
    vec3 snowUp = viewMatrix[1].xyz;
    float lies = smoothstep(0.3, 0.72, mix(dot(nonPerturbedNormal, snowUp), dot(normal, snowUp), 0.4) + snowLift);
    float snowFar = length(vViewPosition);
    vec2 q = snowAt.xz + snowAt.y * vec2(0.37, 0.61);
    float drift = snowNoise3(snowAt * 0.45) * 0.5 + snowNoise3(snowAt * 1.9) * 0.3;
    drift += mix(snowNoise(q * 8.0), 0.5, smoothstep(20.0, 60.0, snowFar)) * 0.2;
    // Et tyndt lag ligger i pletter; er det dybt, dækker det alt undtagen det stejle.
    float snow = smoothstep(0.4, 0.62, lies * snowDeep * 1.12 + (drift - 0.5) * 0.75 * (1.0 - 0.6 * lies * snowDeep));
    if (snow > 0.0) {
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.71, 0.77) * (0.93 + 0.12 * drift) * (uSeasonSnow.w < 0.0 ? 0.42 : 1.0) * (1.0 - 0.14 * thaw), snow);
      roughnessFactor = mix(roughnessFactor, 0.78 - 0.28 * thaw, snow);
      metalnessFactor *= 1.0 - snow;
      totalEmissiveRadiance *= 1.0 - snow;
      // Laget udjævner det, der ligger under det.
      normal = normalize(mix(normal, nonPerturbedNormal, 0.75 * snow));
      if (snowFar < 16.0 && uSeasonSnow.w > 0.0) {
        // Glitter: små krystaller, der blinker, når man bevæger sig.
        vec2 g = q * 55.0;
        vec2 cell = floor(g);
        vec3 toEye = (vec4(normalize(vViewPosition), 0.0) * viewMatrix).xyz;
        float facet = snowHash(cell * 1.31 + floor(toEye.xz * 22.0 + snowHash(cell) * 9.0));
        float grain = 1.0 - smoothstep(0.05, 0.35, length(fract(g) - 0.5));
        totalEmissiveRadiance += vec3(0.9, 0.95, 1.0) * step(0.985, facet) * grain * snow * (1.0 - thaw) * uSeasonSnow.w * (1.0 - smoothstep(8.0, 16.0, snowFar));
      }
    }
  }
}
#endif
`;

let installed = false;
/** Lægger snelaget ind i three.js' standardmateriale. Skal kaldes, før det første billede tegnes. */
export function installSnow() {
  if (installed) return;
  installed = true;
  THREE.ShaderLib.physical.uniforms.uSeasonSnow = { value: shared };
  THREE.ShaderLib.physical.uniforms.uSeasonFresh = { value: freshly };
  const chunk = THREE.ShaderChunk as Record<string, string>;
  chunk.lights_physical_pars_fragment = SNOW_PARS_GLSL + chunk.lights_physical_pars_fragment;
  chunk.lights_physical_fragment = SNOW_GLSL + chunk.lights_physical_fragment;
}

/**
 * Ingen sne på figurer og det, de bærer: de ligger ikke stille. Skal kaldes på de materialer, der faktisk tegnes, fordi
 * clone() ikke tager mærket med. Fragmentshaderen kan ikke selv se, at noget er en figur: three.js skriver kun
 * USE_SKINNING i vertexshaderen.
 */
export function keepSnowOff(object: THREE.Object3D) {
  object.traverse((o) => {
    const material = (o as THREE.Mesh).material;
    if (!material) return;
    for (const m of Array.isArray(material) ? material : [material]) {
      if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial || m.defines?.NO_SNOW !== undefined) continue;
      m.defines = { ...m.defines, NO_SNOW: "" };
      m.needsUpdate = true;
    }
  });
}

/** "?snow=0.6" i adressen fastholder snetallet (til afprøvning); ellers null. */
function snowOverride(): number | null {
  if (typeof location === "undefined") return null;
  const v = new URLSearchParams(location.search).get("snow");
  return v === null || !Number.isFinite(Number(v)) ? null : Number(v);
}

/** Så længe (sekunder) er friskfalden sne om at lægge sig og om at forsvinde i frost. */
const SETTLE_S = 110;
const LAST_S = 1500;
/** Tøvejr: jo varmere, jo hurtigere; regn skyller sneen væk dobbelt så hurtigt. */
const meltSeconds = (temperature: number, rain: number) => (temperature <= 0.5 ? LAST_S : 420 / (temperature + 0.5)) / (1 + 1.5 * rain);
/** Springer verdens tid mere end så mange døgn (/dato), hører sneen fra før ikke til den nye dag. */
const JUMP_DAYS = 0.9;
/** Rimen er så længe (sekunder) om at komme og gå. */
const RIME_S = 70;
/** Den mest sne, et snevejr lægger oven i årstidens. */
const FRESH = 0.55;

/** Vinterens tal for zonen, regnet én gang pr. billede. */
export class SeasonSnow {
  /** Temperaturen ved kameraet i grader. */
  temperature = 10;
  /** Hvor stor en del af nedbøren der er sne (0-1). */
  share = 0;
  /** Temperaturen, spilleren mærker: plateauet er altid i frost, og under jorden er den ens hele året. */
  get air() {
    return this.zoneLook === "frost" ? plateauTemperature(this.temperature) : this.zoneLook === "crypt" || this.zoneLook === "castle" ? CELLAR : this.temperature;
  }
  private zoneLook: ZoneDef["look"] = "outdoor";
  /** Friskfalden sne oven i årstidens (0-1). */
  fresh = 0;
  /** Hvor meget af dalbunden der er dækket (0-1). */
  cover = 0;
  /** Hvor meget sneen smelter lige her (0-1): jorden bliver våd, og det drypper. */
  melt = 0;
  /** Rim på kolde, klare nætter og morgener (0-1). */
  rime = 0;
  /** Isen på stille vand (0-1). */
  ice = 0;
  private lastDays = Number.NaN;
  private readonly fixed = snowOverride();

  /** Hvor meget sne der ligger i højden `y` (0-1): samme regnestykke som i shaderen. */
  coverAt(y: number): number {
    if (shared.x <= -8) return 0;
    const lasting = Math.min(1, Math.max(0, shared.x + shared.y * y, 0.0045 * (y - freshly.z)));
    return Math.min(shared.z, lasting + freshly.x * Math.min(1, Math.max(0, (5 - freshly.y + LAPSE * y) / 4)));
  }

  /** Vejret er sat uden overgang: har det sneet, ligger sneen der. */
  settle(rain: number) {
    this.fresh = FRESH * Math.min(1, rain * 1.6) * this.share;
  }

  update(days: number, look: ZoneDef["look"], height: number, clouds: number, rain: number, light: number, dt: number) {
    const zone = CLIMATE[look];
    this.zoneLook = look;
    this.temperature = temperatureAt(days, clouds, zone ? Math.max(0, height - zone.floor) : 0);
    // Plateauet har sin egen sne og sit eget vejr.
    this.share = look === "frost" ? 0 : snowShare(this.temperature);
    const falling = FRESH * Math.min(1, rain * 1.6) * this.share;
    // Det første billede (NaN) tæller også som et spring.
    const jumped = !(Math.abs(days - this.lastDays) <= JUMP_DAYS);
    this.lastDays = days;
    const pace = falling > this.fresh ? SETTLE_S : meltSeconds(this.temperature, rain * (1 - this.share));
    if (jumped) this.fresh = falling;
    // Under en klar himmel køler jorden mere end luften, så rimen kommer, før det fryser. Solen tager den om formiddagen.
    const still = Math.max(0, 1 - clouds * 1.3) * Math.max(0, 1 - 3 * rain) * (1 - Math.min(1, Math.max(0, light * 1.6 - 0.9)));
    const rime = look === "frost" ? 0 : still * Math.min(1, Math.max(0, (4 - this.temperature) / 3.5));
    this.rime = jumped ? rime : this.rime + (rime - this.rime) * (1 - Math.exp(-dt / RIME_S));
    this.ice = look === "valley" || look === "raven" ? iceCover(days) : 0;
    this.fresh += (falling - this.fresh) * (1 - Math.exp(-dt / pace));
    // Det sneer også, mens man er inde, men der ligger intet i krypten og slottet.
    if (!zone) {
      this.cover = this.melt = 0;
      Object.assign(shared, NONE, { x: -9 });
      return;
    }
    const index = this.fixed ?? snowIndex(days);
    shared.y = SNOW_PER_METER * zone.steep;
    shared.x = index - shared.y * zone.floor;
    shared.z = zone.most;
    shared.w = look === "ash" ? -1 : light;
    freshly.x = this.fresh;
    // Temperaturen regnes ved kameraet; herfra føres den ned til højde 0.
    freshly.y = this.temperature + LAPSE * Math.max(zone.floor, height);
    freshly.z = zone.summer ?? 1e6;
    freshly.w = look === "ash" ? 0 : this.rime;
    this.cover = this.coverAt(height - 3);
    // Der drypper mest, mens der er noget at smelte.
    this.melt = Math.min(1, Math.max(0, this.temperature / 4)) * Math.min(1, this.cover * 3);
    // Er der hverken sne eller rim noget sted, springer shaderen det hele over.
    if (index + shared.y * 40 < 0 && this.fresh < 0.01 && this.rime < 0.01 && !zone.summer) shared.x = -9;
  }
}

/** Vejret, når nedbøren falder som sne: skyerne er lysere end i regn, og der er ingen torden. */
export function winterLook(id: WeatherId, snow: number): WeatherLook {
  const w = WEATHER_LOOK[id];
  if (snow <= 0 || w.rain <= 0) return w;
  const to = (v: number, goal: number) => v + (goal - v) * snow;
  return { ...w, dark: to(w.dark, w.dark * 0.45), light: to(w.light, Math.max(w.light, 0.5)), gray: to(w.gray, 0.9), lightning: w.lightning && snow < 0.3 };
}

