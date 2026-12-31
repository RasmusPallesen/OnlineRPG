import type { Appearance } from "./appearance";
import type { CharacterModel } from "./constants";
import type { Equipment } from "./items/inventory";
import type { ZoneId } from "./world/zones";

/** Regler for konti. Bruges både af klientens formularer og serverens validering. */
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;
export const PASSWORD_MIN_LENGTH = 8;
/** Øvre grænse, så ingen kan sende megabyte-kodeord til hashfunktionen. */
export const PASSWORD_MAX_LENGTH = 128;
export const MAX_CHARACTERS_PER_ACCOUNT = 5;

const USERNAME_PATTERN = /^[A-Za-z0-9_]+$/;

/** Trimmer og validerer et brugernavn. Returnerer null hvis det er ugyldigt. */
export function normalizeUsername(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim();
  if (name.length < USERNAME_MIN_LENGTH || name.length > USERNAME_MAX_LENGTH) return null;
  return USERNAME_PATTERN.test(name) ? name : null;
}

export function isValidPassword(raw: unknown): raw is string {
  return typeof raw === "string" && raw.length >= PASSWORD_MIN_LENGTH && raw.length <= PASSWORD_MAX_LENGTH;
}

export interface AccountInfo {
  id: number;
  username: string;
}

export interface CharacterSummary {
  id: number;
  name: string;
  model: CharacterModel;
  level: number;
  /** ISO-tidspunkt for seneste gang figuren var i spillet, eller null. */
  lastPlayedAt: string | null;
  /** Zonen figuren står i (så klienten kan gå ind i det rigtige rum). */
  zone: ZoneId;
  /** Stedet i zonen; null for en figur, der aldrig har været i spillet. */
  position: { x: number; y: number; z: number } | null;
  /** Det valgte udseende (null for gamle figurer) og det, figuren har på, så karaktervælgeren kan vise den. */
  appearance: Appearance | null;
  equipment: Equipment;
}

/** Svar fra POST /api/auth/register og /api/auth/login. */
export interface AuthResponse {
  token: string;
  account: AccountInfo;
}

/** Svar fra GET /api/me. */
export interface MeResponse {
  account: AccountInfo;
  characters: CharacterSummary[];
}

/** Fejlsvar fra API'et: en dansk tekst der kan vises direkte. */
export interface ApiErrorBody {
  error: string;
}

/** Hvad klienten sender, når den går ind i en zone (tokenet sendes separat). */
export interface ZoneJoinOptions {
  characterId: number;
  /** Klienten viser en indlæsningsskærm og sender Msg.Ready, når spilleren kan se verden (se ARRIVAL_GRACE_S). */
  loading?: boolean;
}

/** Så længe (s) lader monstrene højst en spiller være, mens klienten endnu indlæser scenen (6.168). */
export const ARRIVAL_GRACE_S = 40;

/**
 * Lukkekoder for en zoneforbindelse. 4000–4099 bruges af Colyseus selv;
 * egne koder ligger fra 4100.
 */
export const LeaveCode = {
  /** Klienten forlod selv rummet (Colyseus' CONSENTED). */
  Consented: 4000,
  /** Serveren lukker ned (Colyseus' SERVER_SHUTDOWN). */
  ServerShutdown: 4001,
  /** Serveren lukker ned i udviklingstilstand (Colyseus' MAY_TRY_RECONNECT). */
  DevRestart: 4010,
  /** Samme figur loggede ind et andet sted. */
  LoggedInElsewhere: 4100,
  /** Serveren sendte klienten videre til en anden zone. */
  ZoneTransfer: 4101,
} as const;
