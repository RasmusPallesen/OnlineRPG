/** Ventetid (s) før hvert nyt forsøg. */
const WAITS_S = [1, 3, 8, 20];

/**
 * Henter igen, hvis netværket svigter. En enkelt tabt hentning må ikke give sort jord eller et hus, der mangler,
 * resten af spillet.
 */
export async function retry<T>(load: () => Promise<T>, waits: readonly number[] = WAITS_S): Promise<T> {
  for (const wait of waits) {
    try {
      return await load();
    } catch {
      await new Promise((done) => setTimeout(done, wait * 1000));
    }
  }
  return load();
}
