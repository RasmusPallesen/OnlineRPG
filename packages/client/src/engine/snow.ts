import * as THREE from "three";
import { SNOW_PER_METER, WEATHER_LOOK, snowIndex, snowShare, temperatureAt, type WeatherId, type WeatherLook, type ZoneDef } from "@onlinerpg/shared";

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

/** Zonernes klima: dalbundens højde, hvor meget koldere der bliver pr. meter, og den mest sne, der kan ligge. */
const CLIMATE: Partial<Record<ZoneDef["look"], { floor: number; steep: number; most: number }>> = {
  valley: { floor: 20, steep: 1, most: 1 },
  // Lindevangs fjelde er kun 30 m høje, men skal have sne før engene. Sneen er tyndere, så zonen ikke ligner plateauet.
  outdoor: { floor: 6, steep: 6, most: 0.52 },
  // Askeheden er varm nedefra: et tyndt lag i de koldeste uger.
  ash: { floor: 10, steep: 1, most: 0.55 },
};

const SNOW_PARS_GLSL = /* glsl */ `
uniform vec4 uSeasonSnow;
/** Hvor godt fladen holder på sneen (0-1). Materialer kan sætte det, før lyset regnes. */
float snowHold = 1.0;
/** Lægges til, hvor meget fladen vender op: kviste, der strutter til siden, bærer også sne. */
float snowLift = 0.0;
#if !defined(USE_SKINNING) && !defined(NO_SNOW)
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
#if !defined(USE_SKINNING) && !defined(NO_SNOW)
if (uSeasonSnow.x > -8.0) {
  vec3 snowAt = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
  float snowDeep = clamp(uSeasonSnow.x + uSeasonSnow.y * snowAt.y, 0.0, uSeasonSnow.z) * snowHold;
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
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.71, 0.77) * (0.93 + 0.12 * drift) * (uSeasonSnow.w < 0.0 ? 0.42 : 1.0), snow);
      roughnessFactor = mix(roughnessFactor, 0.78, snow);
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
        totalEmissiveRadiance += vec3(0.9, 0.95, 1.0) * step(0.985, facet) * grain * snow * uSeasonSnow.w * (1.0 - smoothstep(8.0, 16.0, snowFar));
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
  const chunk = THREE.ShaderChunk as Record<string, string>;
  chunk.lights_physical_pars_fragment = SNOW_PARS_GLSL + chunk.lights_physical_pars_fragment;
  chunk.lights_physical_fragment = SNOW_GLSL + chunk.lights_physical_fragment;
}

/** Ingen sne på det, figurerne bærer: våben og skjolde ligger ikke stille. Figurerne selv er undtaget i shaderen. */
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

/** Så længe (sekunder) er friskfalden sne om at lægge sig, smelte i tøvejr og forsvinde i frost. */
const SETTLE_S = 110;
const MELT_S = 150;
const LAST_S = 1500;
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
  private readonly fixed = snowOverride();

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
    const pace = falling > this.fresh ? SETTLE_S : this.temperature > 1.5 ? MELT_S : LAST_S;
    this.fresh += (falling - this.fresh) * (1 - Math.exp(-dt / pace));
    // Det sneer også, mens man er inde, men der ligger intet i krypten og slottet.
    if (!zone) {
      this.cover = 0;
      Object.assign(shared, NONE, { x: -9 });
      return;
    }
    const index = this.fixed ?? snowIndex(days);
    const lying = this.fresh > 0.01 ? Math.max(index, 0) + this.fresh : index;
    shared.y = SNOW_PER_METER * zone.steep;
    shared.x = lying - shared.y * zone.floor;
    shared.z = zone.most;
    shared.w = look === "ash" ? -1 : light;
    this.cover = Math.min(zone.most, Math.max(0, lying));
  }
}

/** Vejret, når nedbøren falder som sne: skyerne er lysere end i regn, og der er ingen torden. */
export function winterLook(id: WeatherId, snow: number): WeatherLook {
  const w = WEATHER_LOOK[id];
  if (snow <= 0 || w.rain <= 0) return w;
  const to = (v: number, goal: number) => v + (goal - v) * snow;
  return { ...w, dark: to(w.dark, w.dark * 0.45), light: to(w.light, Math.max(w.light, 0.5)), gray: to(w.gray, 0.9), lightning: w.lightning && snow < 0.3 };
}

