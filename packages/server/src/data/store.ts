import type { Appearance, HouseData, Standings, Attributes, BankData, CharacterModel, InventoryData, QuestLogData, RawContent, Skills } from "@onlinerpg/shared";

export interface AccountRecord {
  id: number;
  username: string;
  passwordHash: string;
}

export interface SessionRecord {
  accountId: number;
  username: string;
  expiresAt: Date;
}

/** Hvor en figur står. Null for en ny figur, der aldrig har været i spillet. */
export interface CharacterPosition {
  zone: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface CharacterRecord {
  id: number;
  accountId: number;
  name: string;
  model: CharacterModel;
  /** Udseendet, spilleren valgte ved oprettelsen; null for figurer fra før, det kunne vælges. */
  appearance: Appearance | null;
  position: CharacterPosition | null;
  level: number;
  xp: number;
  /** Taske og udstyr; null for en figur der aldrig har været i spillet (får startudstyr). */
  inventory: InventoryData | null;
  /** Quests; null for en figur, der aldrig har haft nogen. */
  quests: QuestLogData | null;
  /** Fordelte attributpoint; null for en figur, der aldrig har fordelt nogen. */
  attributes: Attributes | null;
  /** Valgt specialisering (SpecId), eller null. */
  spec: string | null;
  /** Handlingslinjen (evne-id eller null pr. plads); null hvis aldrig gemt. */
  actionBar: Array<string | null> | null;
  /** Anseelse hos fraktionerne; null for en figur uden ændringer. */
  factions: Partial<Standings> | null;
  /** Hus og husomdømme; null for en figur, der aldrig har haft nogen. */
  house: HouseData | null;
  /** Hjemstenen, figuren genopstår ved (RESPAWN_POINTS), eller null. */
  respawnPoint: string | null;
  /** Færdigheder, der trænes ved brug; null for en figur, der aldrig har øvet nogen. */
  skills: Skills | null;
  lastPlayedAt: Date | null;
}

/** Det der gemmes for en figur, mens den spiller. */
export interface CharacterProgress {
  id: number;
  position: CharacterPosition;
  level: number;
  xp: number;
  inventory: InventoryData;
  quests: QuestLogData;
  attributes: Attributes;
  spec: string | null;
  actionBar: Array<string | null> | null;
  factions: Standings;
  house: HouseData;
  respawnPoint: string | null;
  skills: Skills;
}

export interface BankRecord {
  accountId: number;
  data: BankData;
}

/** En spilsession: en verden med sin egen krigstilstand (og senere sit eget indhold). Karakterer hører ikke til en session. */
export interface WorldSessionRecord {
  id: number;
  label: string;
  createdAt: Date;
  updatedAt: Date;
}

/** Ét kald til spilmesteren: det indhold, det skabte (GeneratedContent), hører til en session. */
export interface GmRunRecord {
  id: number;
  sessionId: number;
  at: Date;
  reason: string;
  content: unknown;
}

export type CreateCharacterResult =
  | { ok: true; character: CharacterRecord }
  | { ok: false; reason: "name_taken" | "limit_reached" };

/**
 * Al persistens går gennem dette interface. I produktion er det Postgres;
 * uden DATABASE_URL (udvikling, tests) en version i hukommelsen.
 *
 * Navne (brugernavn og figurnavn) er unikke uden hensyn til store/små bogstaver.
 */
export interface Store {
  readonly kind: "postgres" | "memory";

  /** Opretter en konto. Returnerer null, hvis brugernavnet er taget. */
  createAccount(username: string, passwordHash: string): Promise<AccountRecord | null>;
  findAccountByUsername(username: string): Promise<AccountRecord | null>;

  createSession(tokenHash: string, accountId: number, expiresAt: Date): Promise<void>;
  /** Finder en session, der ikke er udløbet. */
  findSession(tokenHash: string): Promise<SessionRecord | null>;
  deleteSession(tokenHash: string): Promise<void>;
  deleteExpiredSessions(): Promise<void>;

  listCharacters(accountId: number): Promise<CharacterRecord[]>;
  getCharacter(accountId: number, characterId: number): Promise<CharacterRecord | null>;
  createCharacter(
    accountId: number,
    name: string,
    model: CharacterModel,
    appearance: Appearance | null,
    maxPerAccount: number,
  ): Promise<CreateCharacterResult>;
  /** Sletter en figur, hvis den tilhører kontoen. Returnerer om noget blev slettet. */
  deleteCharacter(accountId: number, characterId: number): Promise<boolean>;
  /**
   * Gemmer position, niveau, erfaring, taske, quests og attributpoint for flere figurer på én gang og stempler dem som
   * spillet nu. Bankbokse i `banks` gemmes i samme transaktion, så en ting aldrig ligger to steder eller ingen.
   */
  saveCharacters(updates: CharacterProgress[], banks?: readonly BankRecord[]): Promise<void>;
  /** Kontoens bankboks (ikke renset, se sanitizeBank), eller null, hvis den aldrig er brugt. */
  loadBank(accountId: number): Promise<unknown | null>;

  /**
   * NPC'er, quests og bytte som de står i databasen (ikke renset endnu, se
   * sanitizeContent). Første gang lægges spillets startdata ind af en migration;
   * derefter er databasen sandheden, og det kan ændres der.
   */
  loadContent(): Promise<RawContent>;

  /** Alle sessioner, nyeste først. */
  listWorldSessions(): Promise<WorldSessionRecord[]>;
  createWorldSession(label: string): Promise<WorldSessionRecord>;
  /** Sessionens gemte verdenstilstand (ikke renset, se sanitizeWorldState), eller null. */
  loadWorldState(sessionId: number): Promise<unknown | null>;
  saveWorldState(sessionId: number, state: unknown): Promise<void>;
  /** Gemmer det spilmesteren skabte i ét kald. */
  saveGmRun(sessionId: number, reason: string, content: unknown): Promise<void>;
  /** Markerer et kald som fortrudt (indholdet gælder ikke mere, men kaldet bliver i historikken). */
  markGmRunUndone(id: number): Promise<void>;
  /** Alle kald fra alle sessioner, ældste først (genstande gælder på tværs af sessioner, resten kun i sin egen). */
  listGmRuns(): Promise<GmRunRecord[]>;

  close(): Promise<void>;
}
