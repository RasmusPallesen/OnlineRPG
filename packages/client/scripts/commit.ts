import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export interface Commit {
  /** Den korte kode, som GitHub viser. */
  hash: string;
  /** Første linje af beskeden. Tom, hvis den ikke kunne findes. */
  subject: string;
}

const GITHUB = "https://api.github.com/repos/RasmusPallesen/OnlineRPG/commits";

/**
 * Den seneste commit, der ikke bare er en sammenfletning. På en udviklers maskine svarer git selv. I Docker er
 * hele historikken for stor at tage med (over 700 MB); dér følger kun commit'ens kode med, og navnet hentes fra GitHub.
 * Kan det ikke lade sig gøre, vises kun koden; en udrulning må aldrig stoppe af den grund.
 */
export async function latestCommit(root: string): Promise<Commit | null> {
  try {
    const args = ["log", "-1", "--no-merges", "--format=%H%n%s"];
    const [hash = "", subject = ""] = execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n");
    if (hash) return { hash: hash.slice(0, 7), subject };
  } catch {
    // Git findes ikke her, eller historikken er ikke med.
  }
  const sha = headOf(path.join(root, ".git"));
  if (!sha) return null;
  try {
    const res = await fetch(`${GITHUB}?sha=${sha}&per_page=20`, { signal: AbortSignal.timeout(5000) });
    const found = res.ok ? pickCommit(await res.json()) : null;
    if (found) return found;
  } catch {
    // Intet net under bygningen.
  }
  return { hash: sha.slice(0, 7), subject: "" };
}

/** Koden for den commit, der er hentet, læst direkte i `.git`. */
export function headOf(git: string): string | null {
  const read = (name: string) => {
    try {
      return fs.readFileSync(path.join(git, name), "utf8").trim();
    } catch {
      return "";
    }
  };
  const head = read("HEAD");
  const ref = head.startsWith("ref: ") ? head.slice(5) : null;
  const packed = () => read("packed-refs").split("\n").find((line) => line.endsWith(` ${ref}`))?.split(" ")[0];
  const sha = ref ? read(ref) || packed() : head;
  return sha && /^[0-9a-f]{40}$/.test(sha) ? sha : null;
}

/** Den nyeste commit i GitHubs svar, der ikke er en sammenfletning. */
export function pickCommit(list: unknown): Commit | null {
  if (!Array.isArray(list)) return null;
  const entries = list as Array<{ sha?: string; parents?: unknown[]; commit?: { message?: string } }>;
  const found = entries.find((c) => c.sha && c.commit?.message && (c.parents?.length ?? 0) < 2);
  return found ? { hash: found.sha!.slice(0, 7), subject: found.commit!.message!.split("\n")[0]! } : null;
}
