import { DAY_LENGTH_S, dayPhase, parseClock, type ClockMessage, NATURAL_CLOCK } from "./daycycle";

/**
 * Kalenderen. Verdens tid er ét tal: antal døgn siden 1. januar år 1 kl. 00:00, hvor decimalerne
 * er døgnets fase. Et år har 12 måneder à 30 dage, og månen er 30 dage om sin runde, så det altid er
 * fuldmåne den 1. og nymåne den 16. Et år i spillet varer 5 døgn i virkeligheden.
 */
export const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"] as const;
export const MONTH_DAYS = 30;
export const YEAR_DAYS = MONTHS.length * MONTH_DAYS;
export const MAX_YEAR = 9999;

const DAY_MS = DAY_LENGTH_S * 1000;
/** Kalenderen begyndte den 27. december 2026 kl. 21 (UTC) i virkeligheden. */
const EPOCH_MS = Date.UTC(2026, 11, 27, 21);
const EPOCH_DAY = Math.floor(EPOCH_MS / DAY_MS + dayPhase(0));

/** Verdens tid i døgn med spilmesterens greb. */
export function worldDays(nowMs: number, clock: ClockMessage = NATURAL_CLOCK): number {
  return clock.frozen ?? (nowMs + clock.offsetMs) / DAY_MS + dayPhase(0) - EPOCH_DAY;
}

/** Den forskydning af uret, der giver tiden `days` lige nu. */
export const offsetForDays = (nowMs: number, days: number): number => Math.round((days - worldDays(nowMs)) * DAY_MS);

const mod = (v: number, n: number) => ((v % n) + n) % n;
/** Døgnets fase (0–1) af verdens tid. */
export const phaseOf = (days: number): number => mod(days, 1);

export interface GameDate {
  /** 1–30. */
  day: number;
  /** 1–12. */
  month: number;
  year: number;
}

// En lille margin, så afrunding i flydende tal ikke giver dagen før.
const wholeDay = (days: number) => Math.floor(days + 1e-7);

export function dateOf(days: number): GameDate {
  const d = wholeDay(days);
  const inYear = mod(d, YEAR_DAYS);
  return { day: (inYear % MONTH_DAYS) + 1, month: Math.floor(inYear / MONTH_DAYS) + 1, year: Math.floor(d / YEAR_DAYS) + 1 };
}

/** Datoens midnat i verdens tid. */
export const daysOf = (d: GameDate): number => (d.year - 1) * YEAR_DAYS + (d.month - 1) * MONTH_DAYS + d.day - 1;

/** Fx "14. marts år 3". */
export function dateText(days: number): string {
  const d = dateOf(days);
  return `${d.day}. ${MONTHS[d.month - 1]} år ${d.year}`;
}

// ---------------------------------------------------------------- månen

/** Hvor langt månen er i sin runde: 0 = fuldmåne, 0,25 = aftagende halvmåne, 0,5 = nymåne, 0,75 = tiltagende halvmåne. */
export const moonAge = (days: number): number => mod(days, MONTH_DAYS) / MONTH_DAYS;

/** Hvor stor en del af skiven der er belyst (0–1). */
export const moonLight = (days: number): number => (1 + Math.cos(moonAge(days) * Math.PI * 2)) / 2;

/**
 * Hvor kraftigt månen lyser (0–1). En halvmåne giver langt mindre end halvdelen af fuldmånens lys, fordi solen
 * rammer den skråt. I virkeligheden er det omkring en tiendedel; her er det en tredjedel, så forskellen ses fra
 * nat til nat, uden at det halve af måneden er helt mørkt.
 */
export const moonShine = (days: number): number => moonLight(days) ** 1.6;

const MOON_PHASES = [
  { name: "fuldmåne", icon: "🌕" },
  { name: "aftagende måne", icon: "🌖" },
  { name: "aftagende halvmåne", icon: "🌗" },
  { name: "aftagende segl", icon: "🌘" },
  { name: "nymåne", icon: "🌑" },
  { name: "tiltagende segl", icon: "🌒" },
  { name: "tiltagende halvmåne", icon: "🌓" },
  { name: "tiltagende måne", icon: "🌔" },
] as const;

export const moonPhase = (days: number): (typeof MOON_PHASES)[number] => MOON_PHASES[Math.round(moonAge(days) * 8) % 8]!;

/** Står månen fuld eller næsten fuld? Knap to døgn til hver side af den 1., altså tre-fire nætter om måneden. */
export const nearFullMoon = (days: number): boolean => moonPhase(days).name === "fuldmåne";

// ---------------------------------------------------------------- spring i tiden (/dato)

/** Et spring: de dele, der ikke er nævnt, bliver, som de er. */
export interface DateJump {
  day?: number;
  month?: number;
  year?: number;
  /** Spring så mange dage frem (eller tilbage) i stedet. */
  add?: number;
  /** Spring frem til næste fuldmåne eller nymåne. */
  moon?: "full" | "new";
  /** Klokken (fase 0–1); ellers bevares den. */
  phase?: number;
}

/** Årstidernes navne i /dato: den dag, hvor hver af dem er tydeligst (løvet er lige sprunget ud, og løvet er gult). */
const SEASON_DATES = new Map([
  ["vinter", { day: 15, month: 1 }],
  ["forår", { day: 5, month: 5 }],
  ["foraar", { day: 5, month: 5 }],
  ["sommer", { day: 15, month: 7 }],
  ["efterår", { day: 21, month: 10 }],
  ["efteraar", { day: 21, month: 10 }],
]);

const UNITS: ReadonlyArray<readonly [RegExp, number]> = [
  [/^dage?$/, 1],
  [/^uger?$/, 7],
  [/^(måned|maaned)(er)?$/, MONTH_DAYS],
  [/^år|^aar$/, YEAR_DAYS],
];

/** Fortolker "14 marts 3", "14/3/3", "marts", "år 3", "sommer", "+2 måneder", "fuldmåne" og evt. "kl 22"; null hvis det ikke giver mening. */
export function parseDateJump(text: string): DateJump | null {
  const words = text.trim().toLocaleLowerCase("da").replace(/([+-])\s+(?=\d)/g, "$1").split(/[\s,]+/).filter(Boolean);
  const jump: DateJump = {};
  const put = (key: "day" | "month" | "year", value: number) => {
    if (jump[key] !== undefined) return false;
    jump[key] = value;
    return true;
  };
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const next = words[i + 1] ?? "";
    let m: RegExpExecArray | null;
    if (word === "kl" || word === "kl." || word === "klokken") {
      const phase = parseClock(next);
      if (phase === null) return null;
      jump.phase = phase;
      i++;
    } else if (/^\d{1,2}:\d{2}$/.test(word)) {
      const phase = parseClock(word);
      if (phase === null) return null;
      jump.phase = phase;
    } else if ((m = /^([+-]\d{1,5})(\D*)$/.exec(word))) {
      const unit = m[2] || next;
      const size = UNITS.find(([re]) => re.test(unit))?.[1];
      if (!size) return null;
      if (!m[2]) i++;
      jump.add = (jump.add ?? 0) + Number(m[1]) * size;
    } else if ((m = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{1,4}))?$/.exec(word))) {
      if (!put("day", Number(m[1])) || !put("month", Number(m[2])) || (m[3] && !put("year", Number(m[3])))) return null;
    } else if (word === "år" || word === "aar") {
      if (!/^\d{1,4}$/.test(next) || !put("year", Number(next))) return null;
      i++;
    } else if ((m = /^(\d{1,4})\.?$/.exec(word))) {
      // Det første tal er dagen; et tal efter måneden er året (medmindre året er nævnt).
      if (!put(jump.month !== undefined && jump.year === undefined ? "year" : "day", Number(m[1]))) return null;
    } else if (word === "fuldmåne" || word === "fuldmaane") jump.moon = "full";
    else if (SEASON_DATES.has(word)) {
      const date = SEASON_DATES.get(word)!;
      if (!put("day", date.day) || !put("month", date.month)) return null;
    } else if (word === "nymåne" || word === "nymaane") jump.moon = "new";
    else {
      const month = word.length >= 3 ? MONTHS.findIndex((name) => name.startsWith(word.replace(/\.$/, ""))) : -1;
      if (month < 0 || !put("month", month + 1)) return null;
    }
  }
  const dated = jump.day !== undefined || jump.month !== undefined || jump.year !== undefined;
  // Præcis én slags spring ad gangen.
  if (Number(dated) + Number(jump.add !== undefined) + Number(jump.moon !== undefined) !== 1) return null;
  const inside = (v: number | undefined, max: number) => v === undefined || (v >= 1 && v <= max);
  return inside(jump.day, MONTH_DAYS) && inside(jump.month, MONTHS.length) && inside(jump.year, MAX_YEAR) ? jump : null;
}

/** Tiden efter springet; null hvis det ender før år 1 eller efter år 9999. */
export function applyDateJump(days: number, jump: DateJump): number | null {
  const today = wholeDay(days);
  let day: number;
  if (jump.add !== undefined) day = today + jump.add;
  else if (jump.moon) {
    const target = jump.moon === "full" ? 0 : MONTH_DAYS / 2;
    day = today + (mod(target - today - 1, MONTH_DAYS) + 1);
  } else day = daysOf({ ...dateOf(days), ...(jump.day && { day: jump.day }), ...(jump.month && { month: jump.month }), ...(jump.year && { year: jump.year }) });
  if (day < 0 || day >= MAX_YEAR * YEAR_DAYS) return null;
  return day + (jump.phase ?? phaseOf(days));
}
