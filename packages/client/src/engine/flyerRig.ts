import type { Locomotion } from "@onlinerpg/shared";

/**
 * Flyvende væsner (flagermusen) har deres eget skelet og deres egne klip, indbygget i selve glb-filen
 * (se docs/opgaver/flagermus-blender.md). Her står kontrakten mellem Blender og klienten.
 */

/** Klippene, modellen skal indeholde (præcise navne). */
export const FLYER_CLIPS = ["Hover", "Fly", "Attack", "Hit", "Death"] as const;

/** Hvilket klip hver bevægelsestilstand afspiller: stille = svæv, al bevægelse = flyv. */
export const FLYER_CLIP_FOR: Record<Locomotion, string> = {
  idle: "Hover",
  walk: "Fly",
  run: "Fly",
  back: "Fly",
  strafeLeft: "Fly",
  strafeRight: "Fly",
  jump: "Fly",
  fall: "Fly",
};

/**
 * Hvor højt over jorden kroppen svæver i modellens grundstørrelse (meter; skalaen gælder oven i). Bruges til
 * navneskiltet, hovedets position og valg-cylinderen; selve højden ligger i modellen.
 */
export const FLYER_BODY_HEIGHT = 1.2;

/** Navne på klip, der mangler i en model (tom liste = alt er på plads). */
export function missingFlyerClips(names: Iterable<string>): string[] {
  const have = new Set(names);
  return FLYER_CLIPS.filter((c) => !have.has(c));
}
