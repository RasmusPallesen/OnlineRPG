import { createHash, randomBytes } from "node:crypto";
import {
  MAX_CHARACTERS_PER_ACCOUNT,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  isCharacterModel,
  isValidPassword,
  NEW_CHARACTER_ZONE,
  isZoneId,
  normalizePlayerName,
  normalizeUsername,
  type AccountInfo,
  type AuthResponse,
  sanitizeAppearance,
  sanitizeInventory,
  type CharacterSummary,
} from "@onlinerpg/shared";
import type { CharacterRecord, Store } from "../data/store";
import { hashPassword, verifyPassword } from "./password";

/** Hvor længe man forbliver logget ind. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** En fejl med HTTP-status og en dansk besked, der kan vises for spilleren. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface Session {
  accountId: number;
  username: string;
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function toSummary(c: CharacterRecord): CharacterSummary {
  return {
    id: c.id,
    name: c.name,
    model: c.model,
    level: c.level,
    lastPlayedAt: c.lastPlayedAt?.toISOString() ?? null,
    zone: !c.position ? NEW_CHARACTER_ZONE : isZoneId(c.position.zone) ? c.position.zone : "start",
    position: c.position && isZoneId(c.position.zone) ? { x: c.position.x, y: c.position.y, z: c.position.z } : null,
    appearance: c.appearance,
    equipment: sanitizeInventory(c.inventory, c.model).equipment,
  };
}

/**
 * Konti, login og figurer. Sessionstokens er tilfældige og gemmes kun som
 * SHA-256-hash, så et læk af databasen ikke giver adgang til konti.
 */
export class AccountService {
  /** Bruges til at bruge lige lang tid, uanset om brugernavnet findes. */
  private dummyHash: Promise<string> | null = null;

  constructor(
    readonly store: Store,
    /** Kaldes for at høre om en figur er i spillet lige nu (kan ikke slettes). */
    private readonly isOnline: (characterId: number) => boolean = () => false,
  ) {}

  async register(rawUsername: unknown, password: unknown): Promise<AuthResponse> {
    const username = normalizeUsername(rawUsername);
    if (!username) {
      throw new ApiError(
        400,
        `Brugernavnet skal være ${USERNAME_MIN_LENGTH}–${USERNAME_MAX_LENGTH} tegn: bogstaver a–z, tal og _.`,
      );
    }
    if (!isValidPassword(password)) {
      throw new ApiError(400, `Kodeordet skal være ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} tegn.`);
    }
    const account = await this.store.createAccount(username, await hashPassword(password));
    if (!account) throw new ApiError(409, "Brugernavnet er taget.");
    return this.startSession({ id: account.id, username: account.username });
  }

  async login(rawUsername: unknown, password: unknown): Promise<AuthResponse> {
    const fail = new ApiError(401, "Forkert brugernavn eller kodeord.");
    const username = normalizeUsername(rawUsername);
    if (!username || typeof password !== "string" || password.length > PASSWORD_MAX_LENGTH) throw fail;
    const account = await this.store.findAccountByUsername(username);
    if (!account) {
      this.dummyHash ??= hashPassword("dummy-password");
      await verifyPassword(password, await this.dummyHash);
      throw fail;
    }
    if (!(await verifyPassword(password, account.passwordHash))) throw fail;
    await this.store.deleteExpiredSessions();
    return this.startSession({ id: account.id, username: account.username });
  }

  async logout(token: string) {
    await this.store.deleteSession(hashToken(token));
  }

  /** Slår et token op. Returnerer null, hvis det er ukendt eller udløbet. */
  async authenticate(token: unknown): Promise<Session | null> {
    if (typeof token !== "string" || token.length === 0 || token.length > 200) return null;
    const session = await this.store.findSession(hashToken(token));
    return session ? { accountId: session.accountId, username: session.username } : null;
  }

  async listCharacters(session: Session): Promise<CharacterSummary[]> {
    return (await this.store.listCharacters(session.accountId)).map(toSummary);
  }

  async createCharacter(session: Session, rawName: unknown, model: unknown, rawAppearance?: unknown): Promise<CharacterSummary> {
    const name = normalizePlayerName(rawName);
    if (!name) throw new ApiError(400, "Navnet skal være 3–16 bogstaver (ingen tal eller mellemrum).");
    if (!isCharacterModel(model)) throw new ApiError(400, "Ukendt figurtype.");
    const appearance = sanitizeAppearance(rawAppearance);
    if (!appearance && rawAppearance !== undefined && rawAppearance !== null) throw new ApiError(400, "Ukendt udseende.");
    const result = await this.store.createCharacter(session.accountId, name, model, appearance, MAX_CHARACTERS_PER_ACCOUNT);
    if (!result.ok) {
      throw result.reason === "name_taken"
        ? new ApiError(409, "Navnet er taget.")
        : new ApiError(409, `Du kan højst have ${MAX_CHARACTERS_PER_ACCOUNT} figurer.`);
    }
    return toSummary(result.character);
  }

  async deleteCharacter(session: Session, characterId: unknown) {
    const id = Number(characterId);
    if (!Number.isInteger(id) || id <= 0) throw new ApiError(404, "Figuren findes ikke.");
    if (this.isOnline(id)) throw new ApiError(409, "Figuren er i spillet lige nu.");
    if (!(await this.store.deleteCharacter(session.accountId, id))) throw new ApiError(404, "Figuren findes ikke.");
  }

  private async startSession(account: AccountInfo): Promise<AuthResponse> {
    return { token: await this.issueToken(account.id), account };
  }

  /** Et nyt sessionstoken til kontoen. */
  async issueToken(accountId: number, ttlMs = SESSION_TTL_MS): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await this.store.createSession(hashToken(token), accountId, new Date(Date.now() + ttlMs));
    return token;
  }
}
