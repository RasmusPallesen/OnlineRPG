import fs from "node:fs";
import path from "node:path";

/** Højst så meget bibel sendes med i ét kald (tegn); resten skæres væk. */
export const BIBLE_MAX_CHARS = 40_000;

/** Mappen med spilmesterens bibel: GM_BIBLE_DIR, ellers `gm/` ved serverens arbejdsmappe. */
export function bibleDirs(env: string | undefined = process.env.GM_BIBLE_DIR, cwd = process.cwd()): string[] {
  return env ? [env] : [path.resolve(cwd, "gm"), path.resolve(cwd, "packages/server/gm")];
}

/**
 * Læser spilmesterens bibel: alle `.md`-filer i mappen i alfabetisk rækkefølge (derfor 01-, 02- …).
 * Filerne læses ved hvert kald, så en rettelse virker med det samme (uden ny build). Mangler mappen eller
 * er den tom, returneres tom tekst, og spilmesteren kører med de faste grundregler alene.
 */
export function loadBible(dirs: string[] = bibleDirs()): string {
  for (const dir of dirs) {
    let files: string[];
    try {
      files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".md")).sort();
    } catch {
      continue;
    }
    const parts: string[] = [];
    for (const f of files) {
      try {
        const text = fs.readFileSync(path.join(dir, f), "utf8").trim();
        if (text) parts.push(text);
      } catch {
        // En fil, der ikke kan læses, springes over.
      }
    }
    if (parts.length) return parts.join("\n\n---\n\n").slice(0, BIBLE_MAX_CHARS);
  }
  return "";
}
