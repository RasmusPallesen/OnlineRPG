import { isCharacterModel, type Attributes, type CharacterModel, type InventoryData, type QuestLogData } from "@onlinerpg/shared";
import postgres from "postgres";
import type {
  AccountRecord,
  CharacterProgress,
  CharacterRecord,
  CreateCharacterResult,
  SessionRecord,
  Store,
} from "./store";

type Sql = postgres.Sql;

/**
 * Databaseskemaet som en række migrationer. Nye ændringer tilføjes altid
 * sidst; en migration der først er kørt i produktion, må aldrig ændres.
 * Hver migration er en liste af enkelte SQL-sætninger.
 */
const MIGRATIONS: string[][] = [
  [
    `create table accounts (
      id int generated always as identity primary key,
      username text not null,
      password_hash text not null,
      created_at timestamptz not null default now()
    )`,
    `create unique index accounts_username_key on accounts (lower(username))`,
    `create table sessions (
      token_hash text primary key,
      account_id int not null references accounts (id) on delete cascade,
      created_at timestamptz not null default now(),
      expires_at timestamptz not null
    )`,
    `create index sessions_account_idx on sessions (account_id)`,
    `create table characters (
      id int generated always as identity primary key,
      account_id int not null references accounts (id) on delete cascade,
      name text not null,
      model text not null,
      zone text not null default 'start',
      x double precision,
      y double precision,
      z double precision,
      rot_y double precision,
      created_at timestamptz not null default now(),
      last_played_at timestamptz
    )`,
    `create unique index characters_name_key on characters (lower(name))`,
    `create index characters_account_idx on characters (account_id)`,
  ],
  [
    `alter table characters add column level int not null default 1`,
    `alter table characters add column xp int not null default 0`,
  ],
  [`alter table characters add column inventory jsonb`],
  [`alter table characters add column quests jsonb`],
  [`alter table characters add column attributes jsonb`],
];

/** Vilkårligt, men fast nummer til den lås, der sikrer at kun én proces migrerer ad gangen. */
const MIGRATION_LOCK_ID = 7_261_001;

interface CharacterRow {
  id: number;
  account_id: number;
  name: string;
  model: string;
  zone: string;
  x: number | null;
  y: number | null;
  z: number | null;
  rot_y: number | null;
  level: number;
  xp: number;
  inventory: InventoryData | null;
  quests: QuestLogData | null;
  attributes: Attributes | null;
  last_played_at: Date | null;
}

function toCharacter(row: CharacterRow): CharacterRecord {
  const hasPosition = row.x !== null && row.y !== null && row.z !== null && row.rot_y !== null;
  return {
    id: row.id,
    accountId: row.account_id,
    name: row.name,
    model: isCharacterModel(row.model) ? row.model : "knight",
    position: hasPosition ? { zone: row.zone, x: row.x!, y: row.y!, z: row.z!, rotY: row.rot_y! } : null,
    level: row.level,
    xp: row.xp,
    inventory: row.inventory,
    quests: row.quests,
    attributes: row.attributes,
    lastPlayedAt: row.last_played_at,
  };
}

export class PostgresStore implements Store {
  readonly kind = "postgres";

  private constructor(private readonly sql: Sql) {}

  /** Forbinder og kører manglende migrationer. */
  static async connect(url: string): Promise<PostgresStore> {
    const sql = postgres(url, { max: 5, onnotice: () => {} });
    await migrate(sql);
    return new PostgresStore(sql);
  }

  async createAccount(username: string, passwordHash: string): Promise<AccountRecord | null> {
    const [row] = await this.sql<{ id: number }[]>`
      insert into accounts (username, password_hash) values (${username}, ${passwordHash})
      on conflict do nothing
      returning id`;
    return row ? { id: row.id, username, passwordHash } : null;
  }

  async findAccountByUsername(username: string): Promise<AccountRecord | null> {
    const [row] = await this.sql<{ id: number; username: string; password_hash: string }[]>`
      select id, username, password_hash from accounts where lower(username) = lower(${username})`;
    return row ? { id: row.id, username: row.username, passwordHash: row.password_hash } : null;
  }

  async createSession(tokenHash: string, accountId: number, expiresAt: Date) {
    await this.sql`
      insert into sessions (token_hash, account_id, expires_at) values (${tokenHash}, ${accountId}, ${expiresAt})`;
  }

  async findSession(tokenHash: string): Promise<SessionRecord | null> {
    const [row] = await this.sql<{ account_id: number; username: string; expires_at: Date }[]>`
      select s.account_id, a.username, s.expires_at
      from sessions s join accounts a on a.id = s.account_id
      where s.token_hash = ${tokenHash} and s.expires_at > now()`;
    return row ? { accountId: row.account_id, username: row.username, expiresAt: row.expires_at } : null;
  }

  async deleteSession(tokenHash: string) {
    await this.sql`delete from sessions where token_hash = ${tokenHash}`;
  }

  async deleteExpiredSessions() {
    await this.sql`delete from sessions where expires_at <= now()`;
  }

  async listCharacters(accountId: number) {
    const rows = await this.sql<CharacterRow[]>`
      select * from characters where account_id = ${accountId} order by id`;
    return rows.map(toCharacter);
  }

  async getCharacter(accountId: number, characterId: number) {
    const [row] = await this.sql<CharacterRow[]>`
      select * from characters where id = ${characterId} and account_id = ${accountId}`;
    return row ? toCharacter(row) : null;
  }

  async createCharacter(
    accountId: number,
    name: string,
    model: CharacterModel,
    maxPerAccount: number,
  ): Promise<CreateCharacterResult> {
    return this.sql.begin(async (tx) => {
      // Låser kontoen, så to samtidige oprettelser ikke kan snyde sig over grænsen.
      await tx`select id from accounts where id = ${accountId} for update`;
      const [counted] = await tx<{ count: number }[]>`
        select count(*)::int as count from characters where account_id = ${accountId}`;
      if ((counted?.count ?? 0) >= maxPerAccount) return { ok: false, reason: "limit_reached" } as const;
      const [row] = await tx<CharacterRow[]>`
        insert into characters (account_id, name, model) values (${accountId}, ${name}, ${model})
        on conflict do nothing
        returning *`;
      if (!row) return { ok: false, reason: "name_taken" } as const;
      return { ok: true, character: toCharacter(row) } as const;
    });
  }

  async deleteCharacter(accountId: number, characterId: number) {
    const result = await this.sql`
      delete from characters where id = ${characterId} and account_id = ${accountId}`;
    return result.count > 0;
  }

  async saveCharacters(updates: CharacterProgress[]) {
    if (updates.length === 0) return;
    const col = <T>(pick: (u: CharacterProgress) => T) => updates.map(pick);
    await this.sql`
      update characters c set
        zone = u.zone, x = u.x, y = u.y, z = u.z, rot_y = u.rot_y,
        level = u.level, xp = u.xp, inventory = u.inventory::jsonb,
        quests = u.quests::jsonb, attributes = u.attributes::jsonb, last_played_at = now()
      from unnest(
        ${col((u) => u.id)}::int[],
        ${col((u) => u.position.zone)}::text[],
        ${col((u) => u.position.x)}::float8[],
        ${col((u) => u.position.y)}::float8[],
        ${col((u) => u.position.z)}::float8[],
        ${col((u) => u.position.rotY)}::float8[],
        ${col((u) => u.level)}::int[],
        ${col((u) => u.xp)}::int[],
        ${col((u) => JSON.stringify(u.inventory))}::text[],
        ${col((u) => JSON.stringify(u.quests))}::text[],
        ${col((u) => JSON.stringify(u.attributes))}::text[]
      ) as u (id, zone, x, y, z, rot_y, level, xp, inventory, quests, attributes)
      where c.id = u.id`;
  }

  async close() {
    await this.sql.end({ timeout: 5 });
  }
}

async function migrate(sql: Sql) {
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${MIGRATION_LOCK_ID})`;
    await tx`create table if not exists schema_migrations (
      version int primary key,
      applied_at timestamptz not null default now()
    )`;
    const done = new Set((await tx<{ version: number }[]>`select version from schema_migrations`).map((r) => r.version));
    for (const [index, statements] of MIGRATIONS.entries()) {
      const version = index + 1;
      if (done.has(version)) continue;
      for (const statement of statements) await tx.unsafe(statement);
      await tx`insert into schema_migrations (version) values (${version})`;
      console.log(`[db] Migration ${version} kørt`);
    }
  });
}
