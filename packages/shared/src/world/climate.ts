import { YEAR_DAYS, phaseOf } from "./calendar";
import { yearDay } from "./season";
import { WEATHER_NAMES, type WeatherId } from "./weather";

/**
 * Klimaet: temperaturen, om nedbøren falder som regn eller sne, og hvor meget sne der ligger. Alt udledes af verdens
 * tid i døgn, så server og klienter er enige, og sneen ligger der stadig efter en genstart uden at blive gemt.
 */

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => t * t * (3 - 2 * t);

/** Et fast tilfældigt tal (0-1) for et helt tal. */
const lot = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Årets middel og udsving i grader. Varmen kommer cirka en måned efter solen: koldest sidst i januar. */
const MEAN = 7;
const SWING = 9.5;
const COLDEST = 24;
/** Så mange grader varmere (eller koldere) kan en vinter være end en almindelig, og et par uger end årstiden. */
const YEAR_SPREAD = 1.6;
const SPELL_SPREAD = 1.4;
const SPELL_DAYS = 12;
/** Så meget koldere bliver det pr. meter op: 0,75 grader pr. 100 m, tæt på virkeligheden, så højderne ikke er hvide hele året. */
export const LAPSE = 0.0075;

/** Vinteren hører til det år, den slutter i; tallet er fast, så året altid er lige mildt for alle. */
const winterOffset = (days: number) => (lot(Math.floor((days + YEAR_DAYS / 2) / YEAR_DAYS)) * 2 - 1) * YEAR_SPREAD;

/** Milde og kolde perioder på et par uger, som glider over i hinanden. */
function spell(days: number): number {
  const at = days / SPELL_DAYS;
  const i = Math.floor(at);
  const t = ease(at - i);
  return ((lot(i + 0.5) * (1 - t) + lot(i + 1.5) * t) * 2 - 1) * SPELL_SPREAD;
}

/** Døgnets middeltemperatur i dalbunden. Milde og hårde vintre mærkes kun om vinteren. */
export function dayTemperature(days: number): number {
  const cold = Math.cos(((yearDay(days) - COLDEST) / YEAR_DAYS) * Math.PI * 2);
  return MEAN - SWING * cold + winterOffset(days) * clamp(cold * 1.5) + spell(days);
}

/**
 * Temperaturen lige nu i grader. `cover` (0-1) er skydækket, som holder på varmen om natten og skygger om dagen, og
 * `height` meter over dalbunden.
 */
export function temperatureAt(days: number, cover = 0, height = 0): number {
  const summer = clamp((dayTemperature(days) - 1) / 14);
  const daily = Math.cos((phaseOf(days) - 0.625) * Math.PI * 2) * (2.5 + 2 * summer) * (1 - 0.6 * cover);
  return dayTemperature(days) + daily - LAPSE * Math.max(0, height);
}

/** Hvor stor en del af nedbøren der er sne: 0 over ca. 2,5 grader, 1 under frysepunktet og slud derimellem. */
export const snowShare = (temperature: number): number => 1 - ease(clamp(temperature / 2.5));

/**
 * Sneens tal: 1 ved dybt snedække, 0 ved bar jord og negativt, jo længere der er til sne. Sneen er et par dage om at
 * komme og gå, og højere oppe er tallet større ({@link SNOW_PER_METER}).
 */
export const snowIndex = (days: number): number => Math.min(1, (1.5 - (dayTemperature(days) + dayTemperature(days - 4)) / 2) / 3);
export const SNOW_PER_METER = LAPSE / 3;

/** Hvor langt isen er nået på stille vand (0-1). Den kræver en uges frost og går først væk efter sneen. */
export const iceCover = (days: number): number => ease(clamp((2.5 - (dayTemperature(days) + dayTemperature(days - 5) + dayTemperature(days - 10)) / 3) / 4));

/** Hvor stor en del af dalbunden der er dækket af sne (0-1). */
export const snowCover = (days: number): number => clamp(snowIndex(days));

/** Vejrets navn, når det er koldt nok til sne. */
export function weatherName(id: WeatherId, temperature: number): string {
  const snow = snowShare(temperature);
  if (snow < 0.3 || (id !== "drizzle" && id !== "storm")) return WEATHER_NAMES[id];
  if (snow < 0.7) return id === "storm" ? "Voldsom slud" : "Slud";
  return id === "storm" ? "Snestorm" : "Let sne";
}
