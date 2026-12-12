#!/usr/bin/env node
/**
 * Hooks til projektet (se .claude/settings.json). Læser hook-input som JSON på stdin.
 *   guard.mjs pre   : før Edit/Write; afviser filer, der ikke må rettes i hånden.
 *   guard.mjs post  : efter Edit/Write; ændres postgresStore.ts, køres migrationslåsen med det samme.
 * Afvisning = udgang 2 med en forklaring på stderr (Claude ser den og vælger en anden vej).
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";

const mode = process.argv[2];
const input = JSON.parse(readFileSync(0, "utf8") || "{}");
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const file = input.tool_input?.file_path;
if (!file) process.exit(0);
const rel = relative(root, resolve(root, file)).replaceAll("\\", "/");

if (mode === "pre") {
  const refuse = (why) => {
    console.error(`Afvist: ${rel}. ${why}`);
    process.exit(2);
  };
  if (/^\.env(\..*)?$/.test(rel) && rel !== ".env.example") refuse("Hemmeligheder hører ikke hjemme i git, og .env rettes kun af mennesker (se CLAUDE.md).");
  if (rel === "packages/server/src/data/migrations.lock.json") {
    refuse("Låsen skrives af pnpm --filter @onlinerpg/server lock-migrations, aldrig i hånden, og kun efter en udrulning.");
  }
  // Filer, et script har skrevet, bærer en note i de første linjer ("… ret ikke i hånden").
  const path = resolve(root, rel);
  if (existsSync(path)) {
    const head = readFileSync(path, "utf8").split("\n").slice(0, 3).join("\n");
    if (/ret (den )?ikke i hånden/i.test(head)) {
      const script = head.match(/scripts\/[\w./-]+/)?.[0] ?? "pakkescriptet";
      refuse(`Filen er skrevet af ${script}. Ret kilden og kør scriptet igen (se CLAUDE.md).`);
    }
  }
}

if (mode === "post" && rel === "packages/server/src/data/postgresStore.ts") {
  try {
    execFileSync("pnpm", ["--filter", "@onlinerpg/server", "exec", "vitest", "run", "src/data/migrationLock.test.ts"], { cwd: root, stdio: "pipe", encoding: "utf8" });
  } catch (e) {
    const out = `${e.stdout ?? ""}${e.stderr ?? ""}`;
    const line = out.split("\n").find((l) => l.startsWith("AssertionError")) ?? "Migrationslåsen fejler.";
    console.error(`Migrationslås: ${line.trim()}\nEn udgivet migration må aldrig ændres; tilføj i stedet en ny migration sidst i listen.`);
    process.exit(2);
  }
}
process.exit(0);
