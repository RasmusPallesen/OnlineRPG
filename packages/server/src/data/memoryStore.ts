import { defaultContent, type Appearance, type CharacterModel, type RawContent } from "@onlinerpg/shared";
import type {
  AccountRecord,
  BankRecord,
  CharacterProgress,
  CharacterRecord,
  CreateCharacterResult,
  SessionRecord,
  Store,
  WorldSessionRecord,
  GmRunRecord,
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
    appearance: Appearance | null,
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
      appearance: structuredClone(appearance),
      position: null,
      level: 1,
      xp: 0,
      inventory: null,
      quests: null,
      attributes: null,
      spec: null,
      actionBar: null,
      factions: null,
      house: null,
      respawnPoint: null,
      skills: null,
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

  private readonly banks = new Map<number, unknown>();

  async loadBank(accountId: number) {
    return structuredClone(this.banks.get(accountId) ?? null);
  }

  async saveCharacters(updates: CharacterProgress[], banks: readonly BankRecord[] = []) {
    for (const b of banks) this.banks.set(b.accountId, structuredClone(b.data));
    const now = new Date();
    for (const { id, position, level, xp, inventory, quests, attributes, spec, actionBar, factions, house, respawnPoint, skills } of updates) {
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
      c.house = structuredClone(house);
      c.respawnPoint = respawnPoint;
      c.skills = structuredClone(skills);
      c.lastPlayedAt = now;
    }
  }

  async loadContent(): Promise<RawContent> {
    return JSON.parse(JSON.stringify(defaultContent())) as RawContent;
  }

  private readonly worldSessions: WorldSessionRecord[] = [];
  private readonly worldStates = new Map<number, unknown>();

  async listWorldSessions() {
    return [...this.worldSessions].reverse().map((r) => ({ ...r }));
  }

  async createWorldSession(label: string) {
    const now = new Date();
    const record = { id: this.worldSessions.length + 1, label, createdAt: now, updatedAt: now };
    this.worldSessions.push(record);
    return { ...record };
  }

  async loadWorldState(sessionId: number) {
    const v = this.worldStates.get(sessionId);
    return v === undefined ? null : structuredClone(v);
  }

  async saveWorldState(sessionId: number, state: unknown) {
    this.worldStates.set(sessionId, structuredClone(state));
    const r = this.worldSessions.find((x) => x.id === sessionId);
    if (r) r.updatedAt = new Date();
  }

  private readonly gmRuns: GmRunRecord[] = [];

  async saveGmRun(sessionId: number, reason: string, content: unknown) {
    this.gmRuns.push({ id: this.gmRuns.length + 1, sessionId, at: new Date(), reason, content: structuredClone(content) });
  }

  async markGmRunUndone(id: number) {
    const r = this.gmRuns.find((x) => x.id === id);
    if (r) r.content = { ...(r.content as object), undone: true };
  }

  async listGmRuns() {
    return this.gmRuns.map((r) => ({ ...r, content: structuredClone(r.content) }));
  }

  async close() {}
}

function clone(c: CharacterRecord): CharacterRecord {
  return { ...c, position: c.position ? { ...c.position } : null, inventory: structuredClone(c.inventory), quests: structuredClone(c.quests),
    attributes: c.attributes ? { ...c.attributes } : null,
    actionBar: c.actionBar ? [...c.actionBar] : null,
    factions: c.factions ? { ...c.factions } : null,
    house: c.house ? structuredClone(c.house) : null,
    skills: structuredClone(c.skills),
  };
}
