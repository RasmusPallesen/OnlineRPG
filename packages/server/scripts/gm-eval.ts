/**
 * Evaluering af spilmesteren mod den RIGTIGE AI (Claude CLI med abonnementet). Kør den selv, ikke fra skyen:
 *   pnpm --filter @onlinerpg/server gm:eval                       alle situationer, 1 kald hver
 *   pnpm --filter @onlinerpg/server gm:eval --scenario nybegyndere --runs 3
 *   pnpm --filter @onlinerpg/server gm:eval --dry                 faste svar (prøver kun selve harnessen)
 *   pnpm --filter @onlinerpg/server gm:eval --list
 *   pnpm --filter @onlinerpg/server gm:eval --compare a.json b.json
 * Resultater lægges i packages/server/gm-eval-results/ (ikke i git). Kør før og efter en ændring af gm/*.md og sammenlign.
 */
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cliRunner } from "../src/game/GameMaster";
import { failed, runChecks } from "../src/gmEval/checks";
import { GOOD, stub } from "../src/gmEval/golden";
import { runScenario } from "../src/gmEval/harness";
import { SCENARIOS } from "../src/gmEval/scenarios";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const has = (name: string) => args.includes(`--${name}`);
const dir = path.resolve(import.meta.dirname, "../gm-eval-results");

interface Row { scenario: string; runs: number; passed: number; failures: Record<string, number>; avgMs: number }
interface Report { at: string; rev: string; model: string; dry: boolean; systemHash: string; rows: Row[] }

function table(r: Report) {
  console.log(`\n${r.at}  ${r.rev}  model=${r.model}${r.dry ? "  (DRY)" : ""}  system=${r.systemHash}`);
  for (const row of r.rows) {
    const fails = Object.entries(row.failures).map(([k, n]) => `${k} (${n})`).join("; ");
    console.log(`${row.passed === row.runs ? "OK  " : "FEJL"} ${row.scenario.padEnd(22)} ${row.passed}/${row.runs}  ${Math.round(row.avgMs / 1000)}s  ${fails}`);
  }
}

async function main() {
  if (has("list")) {
    for (const s of SCENARIOS) console.log(`${s.id.padEnd(22)} ${s.title}\n${" ".repeat(23)}${s.why}`);
    return;
  }
  if (has("compare")) {
    const i = args.indexOf("--compare");
    const [a, b] = [args[i + 1]!, args[i + 2]!].map((f) => JSON.parse(fs.readFileSync(f, "utf8")) as Report);
    for (const row of b!.rows) {
      const before = a!.rows.find((x) => x.scenario === row.scenario);
      console.log(`${row.scenario.padEnd(22)} ${before ? `${before.passed}/${before.runs}` : "-"} → ${row.passed}/${row.runs}`);
    }
    return;
  }
  const dry = has("dry");
  const runs = Number(opt("runs") ?? 1);
  const only = opt("scenario");
  const model = opt("model") ?? process.env.GM_MODEL ?? "standard";
  const chosen = SCENARIOS.filter((s) => !only || s.id === only);
  if (!chosen.length) throw new Error(`Ukendt situation: ${only}`);
  if (!dry) console.log(`Kalder den rigtige AI ${chosen.length * runs} gange (bruger abonnementet) …`);
  const rows: Row[] = [];
  let systemHash = "";
  for (const s of chosen) {
    const row: Row = { scenario: s.id, runs, passed: 0, failures: {}, avgMs: 0 };
    for (let n = 0; n < runs; n++) {
      const runner = dry ? stub(GOOD[s.id]!) : cliRunner(Number(opt("timeout") ?? 180) * 1000, process.env.GM_COMMAND || "claude", opt("model") ?? process.env.GM_MODEL);
      const o = await runScenario(s, runner);
      systemHash ||= createHash("sha256").update(o.system).digest("hex").slice(0, 10);
      const bad = failed(runChecks(o));
      if (!bad.length) row.passed++;
      for (const c of bad) row.failures[c.name] = (row.failures[c.name] ?? 0) + 1;
      row.avgMs += o.ms / runs;
      if (bad.length && has("verbose")) console.log(`\n--- ${s.id}: ${bad.map((c) => `${c.name}: ${c.detail}`).join(" | ")}\n${o.answer}`);
    }
    rows.push(row);
  }
  let rev = "?";
  try { rev = execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim(); } catch { /* ingen git */ }
  const report: Report = { at: new Date().toISOString(), rev, model, dry, systemHash, rows };
  table(report);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${report.at.replace(/[:.]/g, "-")}${dry ? "-dry" : ""}.json`);
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  console.log(`\nGemt: ${file}`);
  if (rows.some((r) => r.passed < r.runs)) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exit(1); });
