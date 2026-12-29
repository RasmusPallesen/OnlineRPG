import { yearDay } from "./season";

/**
 * Vejret. Serveren vælger det og sender det til alle (Msg.Weather); klienten
 * tegner skyer, regn og tåge og blender blødt mellem to vejrtyper. Spilmesteren
 * kan sætte det (felt "weather" i svaret), ellers skifter naturen det selv.
 */

export const WEATHER_IDS = ["clear", "fair", "overcast", "drizzle", "storm", "fog"] as const;
export type WeatherId = (typeof WEATHER_IDS)[number];

export const isWeatherId = (v: unknown): v is WeatherId => typeof v === "string" && (WEATHER_IDS as readonly string[]).includes(v);

export const WEATHER_NAMES: Record<WeatherId, string> = {
  clear: "Skyfrit",
  fair: "Let overskyet",
  overcast: "Overskyet",
  drizzle: "Let regn",
  storm: "Voldsom regn",
  fog: "Tåget",
};

/** Hvad klienten tegner for en vejrtype. Alle tal er 0–1, med mindre andet er sagt. */
export interface WeatherLook {
  /** Hvor meget af himlen skyerne dækker. */
  cover: number;
  /** Hvor mørke og tunge skyerne er. */
  dark: number;
  /** Regnens kraft (0 = ingen). */
  rain: number;
  /** Faktor på tågens afstande (1 = normalt, lavere = tættere tåge). */
  fogScale: number;
  /** Disen ude ved horisonten (0 = klar luft); den lægger sig over det fjerne og den nederste del af himlen. */
  haze: number;
  /** Hvor meget af sol- og himmellyset, der slipper igennem. */
  light: number;
  /** Hvor meget himlen trækkes mod gråt. */
  gray: number;
  /** Skyernes fart (relativt). */
  wind: number;
  /** Lynnedslag (kun uvejr). */
  lightning: boolean;
}

export const WEATHER_LOOK: Record<WeatherId, WeatherLook> = {
  clear: { cover: 0, dark: 0, rain: 0, fogScale: 1, haze: 0.06, light: 1, gray: 0, wind: 0.25, lightning: false },
  fair: { cover: 0.45, dark: 0.04, rain: 0, fogScale: 1, haze: 0.22, light: 0.93, gray: 0.12, wind: 0.4, lightning: false },
  overcast: { cover: 0.93, dark: 0.34, rain: 0, fogScale: 0.85, haze: 0.5, light: 0.62, gray: 0.55, wind: 0.5, lightning: false },
  drizzle: { cover: 0.88, dark: 0.52, rain: 0.35, fogScale: 0.68, haze: 0.8, light: 0.5, gray: 0.7, wind: 0.65, lightning: false },
  storm: { cover: 1, dark: 0.9, rain: 1, fogScale: 0.45, haze: 1, light: 0.2, gray: 0.88, wind: 1.1, lightning: true },
  fog: { cover: 0.5, dark: 0.12, rain: 0, fogScale: 0.17, haze: 1, light: 0.6, gray: 0.72, wind: 0.12, lightning: false },
};

/** Hvad serveren fortæller klienterne. */
export interface WeatherMessage {
  id: WeatherId;
  /** Sat af spilmesteren eller af naturen. */
  by: "natur" | "spilmester";
}

/** Naturens skift: hvor sandsynligt det er, at vejret går fra én type til en anden (aldrig til sig selv). */
const NEXT: Record<WeatherId, ReadonlyArray<readonly [WeatherId, number]>> = {
  clear: [["fair", 0.5], ["overcast", 0.2], ["fog", 0.2], ["drizzle", 0.1]],
  fair: [["clear", 0.35], ["overcast", 0.4], ["drizzle", 0.15], ["fog", 0.1]],
  overcast: [["fair", 0.25], ["drizzle", 0.35], ["fog", 0.1], ["storm", 0.12], ["clear", 0.18]],
  drizzle: [["overcast", 0.35], ["storm", 0.2], ["fair", 0.25], ["fog", 0.1], ["clear", 0.1]],
  storm: [["drizzle", 0.55], ["overcast", 0.4], ["fair", 0.05]],
  fog: [["clear", 0.3], ["fair", 0.35], ["overcast", 0.25], ["drizzle", 0.1]],
};

/**
 * Årstidens vejr: faktorer på sandsynlighederne i {@link NEXT}. De er regnet baglæns ud fra den fordeling, året skal
 * have: vinteren er grå, sommeren klar med få, men kraftige byger, og efteråret er vådt og tåget.
 */
const SEASON_ODDS: ReadonlyArray<Record<WeatherId, number>> = [
  { clear: 0.87, fair: 0.84, overcast: 1.8, drizzle: 1.05, storm: 0.54, fog: 1.34 },
  { clear: 1.12, fair: 1.5, overcast: 0.95, drizzle: 1.25, storm: 0.52, fog: 0.96 },
  { clear: 2.25, fair: 2.03, overcast: 0.73, drizzle: 0.72, storm: 1.35, fog: 0.31 },
  { clear: 0.53, fair: 0.71, overcast: 1.03, drizzle: 1.1, storm: 1.35, fog: 1.76 },
];

/** Årstidens faktor for en vejrtype. Den glider fra midten af den ene årstid (15. januar, 15. april …) til den næste. */
export function weatherOdds(id: WeatherId, days: number): number {
  const at = (yearDay(days) - 14 + 360) / 90;
  const i = Math.floor(at);
  const t = at - i;
  return SEASON_ODDS[i % 4]![id] * (1 - t) + SEASON_ODDS[(i + 1) % 4]![id] * t;
}

/** Det næste vejr efter `from`; `rnd` er en tilfældighed i [0, 1). Med `days` (verdens tid) følger det årstiden. */
export function nextWeather(from: WeatherId, rnd: () => number, days?: number): WeatherId {
  const options = NEXT[from].map(([id, w]) => [id, days === undefined ? w : w * weatherOdds(id, days)] as const);
  let r = rnd() * options.reduce((s, [, w]) => s + w, 0);
  for (const [id, w] of options) {
    r -= w;
    if (r < 0) return id;
  }
  return options[options.length - 1]![0];
}
