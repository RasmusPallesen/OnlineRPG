/** Standardport for spilserveren. */
export const DEFAULT_SERVER_PORT = 2567;

/** Navnet zone-rummet er registreret under på serveren. */
export const ZONE_ROOM = "zone";

/**
 * Hvor ofte serveren sender state-ændringer til klienterne (pr. sekund).
 * Simuleringen kører hurtigere, se SIM_DT i movement/character.ts.
 */
export const SERVER_PATCH_RATE = 20;

/** Max antal spillere i én zone-instans. */
export const MAX_PLAYERS_PER_ZONE = 200;

export const PLAYER_NAME_MIN_LENGTH = 3;
export const PLAYER_NAME_MAX_LENGTH = 16;

/** Klasser man kan vælge; hver har sin figurmodel (filnavne i client/public/models/characters). */
export const CHARACTER_MODELS = ["knight", "barbarian", "mage", "rogue", "priest"] as const;
export type CharacterModel = (typeof CHARACTER_MODELS)[number];

export function isCharacterModel(value: unknown): value is CharacterModel {
  return typeof value === "string" && (CHARACTER_MODELS as readonly string[]).includes(value);
}
