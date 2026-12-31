/**
 * Tilpasning til antallet af spillere (6.170). Monstrenes niveau og skade ændres aldrig; kun hvor længe en boss
 * holder, hvor meget hvert goblindrab flytter truslen, og hvor hurtigt en travl lejr fyldes op.
 */

/** Hver spiller ud over den første lægger så meget til (0,6 = 60 %). Under 1, så det altid går hurtigere at være flere. */
export const CROWD_STEP = 0.6;
/** Så meget sejere bliver det, `n` spillere er fælles om. Én spiller: 1. */
export const crowdFactor = (n: number): number => 1 + CROWD_STEP * (Math.max(1, n) - 1);

/** En almindelig gruppe i en lejr ændrer ikke ventetiden; først fra den fjerde spiller går det hurtigere. */
export const CAMP_FREE_PLAYERS = 3;
export const CAMP_STEP = 0.2;
/** Højst så mange gange hurtigere fyldes lejren op. */
export const CAMP_MAX_SPEED = 3;
/** Afstanden (meter) fra det døde monster, hvor en spiller tæller med i lejren. */
export const CAMP_RANGE = 60;
export const campSpeed = (players: number): number => Math.min(CAMP_MAX_SPEED, 1 + CAMP_STEP * Math.max(0, players - CAMP_FREE_PLAYERS));
