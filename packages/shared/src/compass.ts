/**
 * Kompasset: retninger og peilinger. Nord er +z og øst er -x. Verden er højrehåndet (set oppefra står +z
 * "nedad" i forhold til +x), så skal nord være +z og øst stå til højre, når man vender mod nord, må øst
 * være -x. Peilingen regnes i grader fra nord mod øst (0-360). Kameraets drejning (yaw) vender den
 * modsatte vej: heading = -yaw.
 */

/** Hjørnerne med en forkortelse hver 45°. */
export const COMPASS_POINTS = ["N", "NØ", "Ø", "SØ", "S", "SV", "V", "NV"] as const;

/** Gør en vinkel til 0..360. */
export const wrapDegrees = (deg: number) => ((deg % 360) + 360) % 360;

/** Mindste fortegnsvinkel (-180..180) fra `from` til `to`. */
export const angleDelta = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;

/** Peilingen (grader) til et punkt set fra et andet. */
export const bearingTo = (fromX: number, fromZ: number, toX: number, toZ: number) => wrapDegrees((Math.atan2(fromX - toX, toZ - fromZ) * 180) / Math.PI);

/** Hjørnets forkortelse for en peiling (nærmeste 45°). */
export const compassPoint = (deg: number) => COMPASS_POINTS[Math.round(wrapDegrees(deg) / 45) % 8]!;

/** Hvor langt til venstre/højre for midten et punkt står på kompasbåndet; positivt = højre (øst er til højre, når man vender mod nord). */
export const compassOffset = (heading: number, bearing: number, pixelsPerDegree: number) => angleDelta(heading, bearing) * pixelsPerDegree;
