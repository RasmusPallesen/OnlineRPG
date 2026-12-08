import { defaultContent, type CharacterModel, type RawContent } from "@onlinerpg/shared";
import type {
  AccountRecord,
  CharacterProgress,
  CharacterRecord,
  CreateCharacterResult,
  SessionRecord,
  Store,
} from "./store";

const key = (name: string) => name.toLowerCase();

/**
 * Store der kun lever i hukommelsen. Bruges når DATABASE_URL ikke er sat
 * (lokal udvikling og tests); alt forsvinder, når serveren genstarter.
 */
export class MemoryStore implements Store {
  readonly kind = "memory";
  private nextAccountId = 1;
  private nextCharacterId = 1;
  private readonly accounts = new Map<string, AccountRecord>();
  private readonly sessions = new Map<string, { accountId: number; expiresAt: Date }>();
  private readonly characters = new Map<number, CharacterRecord>();

  async createAccount(username: string, passwordHash: string) {
    if (this.accounts.has(key(username))) return null;
    const account = { id: this.nextAccountId++, username, passwordHash };
    this.accounts.set(key(username), account);
    return { ...account };
  }

  async findAccountByUsername(username: string) {
    const account = this.accounts.get(key(username));
    return account ? { ...account } : null;
  }

  async createSession(tokenHash: string, accountId: number, expiresAt: Date) {
    this.sessions.set(tokenHash, { accountId, expiresAt });
  }

  async findSession(tokenHash: string): Promise<SessionRecord | null> {
    const session = this.sessions.get(tokenHash);
    if (!session || session.expiresAt.getTime() <= Date.now()) return null;
    const account = [...this.accounts.values()].find((a) => a.id === session.accountId);
    if (!account) return null;
    return { accountId: account.id, username: account.username, expiresAt: session.expiresAt };
  }

  async deleteSession(tokenHash: string) {
    this.sessions.delete(tokenHash);
  }

  async deleteExpiredSessions() {
    const now = Date.now();
    for (const [hash, s] of this.sessions) if (s.expiresAt.getTime() <= now) this.sessions.delete(hash);
  }

  async listCharacters(accountId: number) {
    return [...this.characters.values()]
      .filter((c) => c.accountId === accountId)
      .sort((a, b) => a.id - b.id)
      .map(clone);
  }

  async getCharacter(accountId: number, characterId: number) {
    const c = this.characters.get(characterId);
    return c && c.accountId === accountId ? clone(c) : null;
  }

  async createCharacter(
    accountId: number,
    name: string,
    model: CharacterModel,
    maxPerAccount: number,
  ): Promise<CreateCharacterResult> {
    const all = [...this.characters.values()];
    if (all.some((c) => key(c.name) === key(name))) return { ok: false, reason: "name_taken" };
    if (all.filter((c) => c.accountId === accountId).length >= maxPerAccount) {
      return { ok: false, reason: "limit_reached" };
    }
    const character: CharacterRecord = {
      id: this.nextCharacterId++,
      accountId,
      name,
      model,
      position: null,
      level: 1,
      xp: 0,
      inventory: null,
      quests: null,
      attributes: null,
      spec: null,
      actionBar: null,
      factions: null,
      lastPlayedAt: null,
    };
    this.characters.set(character.id, character);
    return { ok: true, character: clone(character) };
  }

  async deleteCharacter(accountId: number, characterId: number) {
    const c = this.characters.get(characterId);
    if (!c || c.accountId !== accountId) return false;
    return this.characters.delete(characterId);
  }

  async saveCharacters(updates: CharacterProgress[]) {
    const now = new Date();
    for (const { id, position, level, xp, inventory, quests, attributes, spec, actionBar, factions } of updates) {
      const c = this.characters.get(id);
      if (!c) continue;
      c.position = { ...position };
      c.level = level;
      c.xp = xp;
      c.inventory = structuredClone(inventory);
      c.quests = structuredClone(quests);
      c.attributes = { ...attributes };
      c.spec = spec;
      c.actionBar = actionBar ? [...actionBar] : null;
      c.factions = { ...factions };
      c.lastPlayedAt = now;
    }
  }

  async loadContent(): Promise<RawContent> {
    return JSON.parse(JSON.stringify(defaultContent())) as RawContent;
  }

  async close() {}
}

function clone(c: CharacterRecord): CharacterRecord {
  return { ...c, position: c.position ? { ...c.position } : null, inventory: structuredClone(c.inventory), quests: structuredClone(c.quests),
    attributes: c.attributes ? { ...c.attributes } : null,
    actionBar: c.actionBar ? [...c.actionBar] : null,
    factions: c.factions ? { ...c.factions } : null,
  };
}
