import { PLAYER_NAME_MAX_LENGTH, PLAYER_NAME_MIN_LENGTH } from "./constants";

const NAME_PATTERN = /^[\p{L}][\p{L}\p{M}'-]*$/u;

/**
 * Validerer og normaliserer et spillernavn: trimmes, første bogstav stort.
 * Returnerer null hvis navnet er ugyldigt.
 */
export function normalizePlayerName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.normalize("NFC").trim();
  if ([...name].length < PLAYER_NAME_MIN_LENGTH) return null;
  if ([...name].length > PLAYER_NAME_MAX_LENGTH) return null;
  if (!NAME_PATTERN.test(name)) return null;
  return name.charAt(0).toLocaleUpperCase("da") + name.slice(1);
}
