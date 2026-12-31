import postgres from "postgres";

/** Vilkårligt tal, som kun databasetestene bruger (ikke migrationernes lås). */
const TEST_LOCK = 730_511;
/** Så længe må en testfil vente på, at en anden er færdig med databasen. */
export const TEST_DB_WAIT_MS = 180_000;

/**
 * Databasetestene tømmer den samme Postgres, og `pnpm test` kører filerne samtidig. Hver fil tager derfor låsen,
 * før den begynder, og giver den fri med den funktion, der returneres.
 */
export async function lockTestDb(url: string): Promise<() => Promise<void>> {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await sql`select pg_advisory_lock(${TEST_LOCK})`;
  return () => sql.end();
}
