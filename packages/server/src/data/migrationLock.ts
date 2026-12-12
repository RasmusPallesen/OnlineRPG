import { createHash } from "node:crypto";
import { MIGRATIONS } from "./postgresStore";

/**
 * Låsen for migrationerne: et fingeraftryk af hver migration, der er udgivet. En migration, der først er
 * kørt i produktion, må aldrig ændres (se kommentaren ved MIGRATIONS); testen i migrationLock.test.ts
 * fejler, hvis en låst migration ændres, fjernes eller flyttes.
 *
 * Fingeraftrykket er SQL-teksten (eller funktionens kode, når den lægger data ind). Konstanter, en
 * funktion henviser til, er ikke med.
 */
export function migrationFingerprints(migrations: ReadonlyArray<string[] | ((...args: never[]) => unknown)> = MIGRATIONS): string[] {
  return migrations.map((m) => {
    const text = typeof m === "function" ? m.toString() : JSON.stringify(m);
    return createHash("sha256").update(text.replace(/\s+/g, " ").trim()).digest("hex").slice(0, 16);
  });
}
