/**
 * Kompasset: retninger og peilinger. Verdenen følger spillets navngivning: nord er +z og øst er +x
 * (Nordlejren ligger ved +z, Østlejren ved +x). Peilingen regnes i grader fra nord mod øst (0-360).
 */

/** Hjørnerne med en forkortelse hver 45°. */
export const COMPASS_POINTS = ["N", "NØ", "Ø", "SØ", "S", "SV", "V", "NV"] as const;

/** Gør en vinkel til 0..360. */
export const wrapDegrees = (deg: number) => ((deg % 360) + 360) % 360;

/** Mindste fortegnsvinkel (-180..180) fra `from` til `to`. */
export const angleDelta = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;

/** Peilingen (grader) til et punkt set fra et andet. */
export const bearingTo = (fromX: number, fromZ: number, toX: number, toZ: number) => wrapDegrees((Math.atan2(toX - fromX, toZ - fromZ) * 180) / Math.PI);

/** Hjørnets forkortelse for en peiling (nærmeste 45°). */
export const compassPoint = (deg: number) => COMPASS_POINTS[Math.round(wrapDegrees(deg) / 45) % 8]!;

/**
 * Hvor langt til venstre/højre for midten et punkt står på kompasbåndet. Verden er højrehåndet, så et
 * punkt, hvis peiling ligger øst for den retning, man vender, står til VENSTRE (se compass.test.ts);
 * positivt = højre.
 */
export const compassOffset = (heading: number, bearing: number, pixelsPerDegree: number) => -angleDelta(heading, bearing) * pixelsPerDegree;
