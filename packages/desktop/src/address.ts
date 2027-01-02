/** Serveren, klienten åbner, når intet andet er valgt. */
export const DEFAULT_SERVER = "https://rpg.hookup.dk";

const LOCAL = new Set(["localhost", "127.0.0.1"]);

/**
 * Serverens adresse ud fra `--server=...`. Ukrypteret http tillades kun til ens egen maskine,
 * fordi kodeordet sendes til den. Alt andet ugyldigt er en fejl, så man ikke uden at vide det spiller et andet sted.
 */
export function serverFrom(argv: readonly string[]): URL {
  const given = argv.find((a) => a.startsWith("--server="))?.slice("--server=".length);
  const url = new URL(given ?? DEFAULT_SERVER);
  const safe = url.protocol === "https:" || (url.protocol === "http:" && LOCAL.has(url.hostname));
  if (!safe) throw new Error(`Adressen skal begynde med https:// (fik ${given})`);
  return new URL(url.origin);
}

/** Hører adressen til spillet? Alt andet må vinduet ikke åbne. */
export function isGame(address: string, server: URL): boolean {
  return URL.canParse(address) && new URL(address).origin === server.origin;
}
