/**
 * Dag/nat-cyklus. Tiden udledes af uret, så alle spillere ser samme tid på
 * døgnet uden at serveren skal sende noget. Klokkens fase er 0 ved midnat og 0,5 ved middag.
 * Solopgang og solnedgang flytter sig med årstiden (se season.ts).
 */

/** Et døgn varer så mange sekunder i spillet. */
export const DAY_LENGTH_S = 1200;
/** Spillets døgn begynder ved dette tidspunkt af uret (så en ny spiller typisk møder morgen). */
const PHASE_OFFSET = 0.3;

export const dayPhase = (nowMs: number, lengthS = DAY_LENGTH_S): number => {
  const p = (nowMs / 1000 / lengthS + PHASE_OFFSET) % 1;
  return p < 0 ? p + 1 : p;
};

/**
 * Hvor langt dagen er, som solens højde ved jævndøgn: −1 (midt om natten) til 1 (middag), nul ved solopgang og
 * solnedgang. `phase` er solens fase (solarPhase i season.ts), ikke klokken; solens rigtige højde er sunDirection(...).y.
 */
export const sunElevation = (phase: number): number => Math.sin((phase - 0.25) * Math.PI * 2);

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** 0 = nat, 1 = fuld dag, med blød overgang gennem tusmørket. `phase` er solens fase. */
export const daylight = (phase: number): number => smooth(-0.18, 0.22, sunElevation(phase));

/** Tidspunktet som "hh:mm" (fasen 0 = 00:00). */
export function clockText(phase: number): string {
  // En lille margin, så 21:59,9999 (afrunding i flydende tal) vises som 22:00.
  const minutes = Math.floor(phase * 24 * 60 + 1e-6) % (24 * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Et ord for tiden på døgnet. `phase` er solens fase, så natten er lang om vinteren. */
export function dayName(phase: number): "nat" | "morgen" | "dag" | "aften" {
  if (phase < 0.2 || phase >= 0.85) return "nat";
  if (phase < 0.35) return "morgen";
  if (phase < 0.7) return "dag";
  return "aften";
}

/**
 * Spilmesterens greb om døgnet. `offsetMs` flytter uret (døgnet og kalenderen kører videre derfra);
 * `frozen` fastholder verdens tid i døgn (se calendar.ts), til den nulstilles. Begge nul/null = naturens døgn.
 */
export interface ClockMessage {
  offsetMs: number;
  frozen: number | null;
  by: "natur" | "spilmester";
}

export const NATURAL_CLOCK: ClockMessage = { offsetMs: 0, frozen: null, by: "natur" };

/** Kendte ord for tider på døgnet (til /tid). */
const CLOCK_WORDS: Record<string, number> = {
  midnat: 0, nat: 0, solopgang: 6, morgen: 7, formiddag: 10, middag: 12, dag: 12, eftermiddag: 15, solnedgang: 18, aften: 20, skumring: 19,
};

/** "solopgang" og "solnedgang" følger årstiden; de andre ord er faste klokkeslæt. */
export function sunWord(text: string): "rise" | "set" | undefined {
  const word = text.trim().toLocaleLowerCase("da");
  return word === "solopgang" ? "rise" : word === "solnedgang" ? "set" : undefined;
}

/** Fortolker "22", "22:30", "6.15" eller et ord som "solnedgang" til en fase (0–1); null hvis det ikke giver mening. */
export function parseClock(text: string): number | null {
  const word = text.trim().toLocaleLowerCase("da");
  if (word in CLOCK_WORDS) return CLOCK_WORDS[word]! / 24;
  const m = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(word);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 24 || min > 59) return null;
  return ((h * 60 + min) % (24 * 60)) / (24 * 60);
}
