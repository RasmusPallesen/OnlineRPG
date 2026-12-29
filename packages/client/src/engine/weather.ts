import * as THREE from "three";
import { WEATHER_LOOK, type WeatherId, type WeatherLook } from "@onlinerpg/shared";
import { winterLook } from "./snow";

/** Hvor hurtigt vejret blender (sekunder; efter ca. tre gange er overgangen næsten færdig). */
const BLEND_S = 6;

/**
 * Det vejr, der tegnes lige nu: tallene glider blødt mod den nye vejrtype, så skyerne vokser og regnen
 * tager til i stedet for at springe. Lyn kommer med mellemrum under uvejr.
 */
export class WeatherBlend {
  /** Hvad serveren (eller adressen) har sagt. */
  target: WeatherId = "clear";
  /** Hvor stor en del af nedbøren der falder som sne (0-1); sættes af himlen hvert billede. */
  snow = 0;
  /** Hvor meget snestorm der er lige nu (0-1); sættes samme sted. */
  blizzard = 0;
  /** Er der varmt nok til torden? Sættes samme sted. */
  thunder = true;
  /** De blendede værdier. */
  readonly now: WeatherLook = { ...WEATHER_LOOK.clear };
  /** Skyernes ur (sekunder); driften følger det. */
  time = Math.random() * 500;
  /** Lyn: 0–1, aftager hurtigt. */
  flash = 0;
  private nextStrike = 6;
  private strikeStep = 0;
  private strikeAt = 0;
  /** Lynet har slået ned: tordenen kommer efter dette antal sekunder (klienten kan spille den). */
  onStrike: ((distance: number) => void) | null = null;

  /** `instant`: spring til vejret uden overgang (første gang, og i afprøvninger). */
  set(id: WeatherId, instant = false) {
    this.target = id;
    if (instant) Object.assign(this.now, winterLook(id, this.snow));
  }

  update(dt: number) {
    dt = Math.min(dt, 0.25);
    this.time += dt;
    const to = winterLook(this.target, this.snow);
    const k = 1 - Math.exp(-dt / BLEND_S);
    const now = this.now;
    for (const key of ["cover", "dark", "rain", "fogScale", "haze", "light", "gray", "wind"] as const) now[key] += (to[key] - now[key]) * k;
    now.lightning = to.lightning && this.thunder;

    // Lyn: kun mens uvejret står på; to eller tre blink tæt efter hinanden.
    if (now.lightning && now.rain > 0.7) {
      this.nextStrike -= dt;
      if (this.nextStrike <= 0) {
        this.nextStrike = 7 + Math.random() * 16;
        this.strikeStep = 2 + Math.floor(Math.random() * 2);
        this.strikeAt = 0;
        this.onStrike?.(0.4 + Math.random() * 3);
      }
    }
    if (this.strikeStep > 0) {
      this.strikeAt -= dt;
      if (this.strikeAt <= 0) {
        this.flash = 0.75 + Math.random() * 0.25;
        this.strikeStep--;
        this.strikeAt = 0.09 + Math.random() * 0.2;
      }
    }
    this.flash *= Math.exp(-dt * 9);
    if (this.flash < 0.01) this.flash = 0;
  }
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/**
 * Hvor meget skyerne skjuler sol og måne: 0 = fri himmel, 1 = helt væk, også lysets skygger. Overskyet, regn og sne
 * (regn på plateauet) skjuler dem helt; let overskyet gør ikke.
 */
export function skyVeil(w: Pick<WeatherLook, "cover" | "rain">): number {
  return Math.max(smooth(0.55, 0.85, w.cover), smooth(0.03, 0.3, w.rain));
}

/**
 * Morgendisen efter en skyfri nat (0-1): jorden har mistet sin varme til himlen, så luften over den bliver kold
 * og fugtig. Skyer holder på varmen, og blæst blander luften. Disen letter, når solen er kommet op over træerne.
 */
export function clearMorning(phase: number, w: Pick<WeatherLook, "cover" | "rain" | "wind">): number {
  const morning = smooth(0.17, 0.25, phase) * (1 - smooth(0.3, 0.4, phase));
  return morning * (1 - smooth(0.05, 0.5, w.cover)) * (1 - smooth(0.02, 0.2, w.rain)) * (1 - smooth(0.4, 0.9, w.wind));
}

/** Fx "?weather=storm" i adressen fastholder vejret (til afprøvning); ellers undefined. */
export function weatherOverride(): WeatherId | undefined {
  const v = new URLSearchParams(location.search).get("weather");
  return v && v in WEATHER_LOOK ? (v as WeatherId) : undefined;
}

const A = new THREE.Color();
/** Trækker en farve mod grå (samme lysstyrke), og dæmper den efter lyset. */
export function grayOut(c: THREE.Color, gray: number, light: number): THREE.Color {
  const lum = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
  return c.lerp(A.setScalar(lum * (0.22 + 0.78 * light)), gray);
}
