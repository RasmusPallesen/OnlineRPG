import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MIGRATIONS } from "./postgresStore";
import { migrationFingerprints } from "./migrationLock";

const LOCK = new URL("./migrations.lock.json", import.meta.url);

/**
 * Låsen skrives med: pnpm --filter @onlinerpg/server lock-migrations (efter en udrulning med nye migrationer).
 * Den skal skrives af selve testen, fordi funktionsmigrationers kode afhænger af, hvordan filen oversættes.
 * Bruges aldrig til at få en fejlende test til at forsvinde; fejlen betyder, at en udgivet migration er ændret.
 * Efter en opgradering af vitest/esbuild kan alle funktionsmigrationer få nye fingeraftryk uden at være ændret:
 * tjek da med git diff, at postgresStore.ts ikke er ændret i de gamle migrationer, og lås igen.
 */
if (process.env.UPDATE_MIGRATION_LOCK) writeFileSync(LOCK, `${JSON.stringify(migrationFingerprints(), null, 2)}\n`);
const locked: string[] = JSON.parse(readFileSync(LOCK, "utf8"));

describe("migrationslås", () => {
  it("udgivne migrationer er uændrede, og ingen er fjernet eller flyttet", () => {
    const now = migrationFingerprints();
    expect(now.length, "en udgivet migration er fjernet").toBeGreaterThanOrEqual(locked.length);
    locked.forEach((fingerprint, i) => {
      expect(now[i], `migration ${i + 1} er ændret efter den blev låst; tilføj en ny migration i stedet`).toBe(fingerprint);
    });
  });

  it("fingeraftrykket afhænger af indholdet, men ikke af mellemrum", () => {
    expect(migrationFingerprints([["select 1"]])).not.toEqual(migrationFingerprints([["select 2"]]));
    expect(migrationFingerprints([["select  1"]])).toEqual(migrationFingerprints([["select 1"]]));
  });

  it("der er migrationer", () => {
    expect(MIGRATIONS.length).toBeGreaterThan(0);
  });
});
