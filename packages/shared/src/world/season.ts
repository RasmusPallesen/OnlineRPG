import { YEAR_DAYS, dateOf, moonAge, phaseOf } from "./calendar";
import { daylight } from "./daycycle";

/**
 * Årstiderne og solens årsbane. Alt udledes af verdens tid i døgn (se calendar.ts), så server og alle klienter er
 * enige uden at sende noget, og /dato viser årstiden med det samme.
 *
 * Døgnet har to ure: klokken (`phaseOf`), som altid går lige hurtigt, og solens fase (`solarPhase`), hvor 0,25 altid
 * er solopgang og 0,75 solnedgang. Alt, der handler om lys (himmel, farvetone, tåge, nattemusik, nat og dag for
 * monstrene), skal bruge solens fase; klokkeslættet, som spilleren ser, er klokken.
 */

export const SEASONS = ["vinter", "forår", "sommer", "efterår"] as const;
export type Season = (typeof SEASONS)[number];

/** Vinter er december-februar, forår marts-maj, sommer juni-august og efterår september-november. */
export const seasonOf = (days: number): Season => SEASONS[Math.floor((dateOf(days).month % 12) / 3)]!;

/** Dagen i året med decimaler: 0 er 1. januar kl. 00, op til 360. */
export const yearDay = (days: number): number => ((days % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS;

const TILT = (23.44 * Math.PI) / 180;
/** Den længste dag i timer på spillets ur; den korteste er resten op til 24. Skru her for mildere eller strengere vintre. */
export const LONGEST_DAY_H = 16;
/** Breddegraden, der giver {@link LONGEST_DAY_H}: ca. 49 grader. */
const LATITUDE = Math.atan(-Math.cos((LONGEST_DAY_H / 24) * Math.PI) / Math.tan(TILT));
const SIN_LAT = Math.sin(LATITUDE);
const COS_LAT = Math.cos(LATITUDE);

/** Jordens plads i året (radianer): 0 ved vintersolhverv den 21. december. */
const yearAngle = (days: number) => ((yearDay(days) + 10) / YEAR_DAYS) * Math.PI * 2;

export interface SkyDirection {
  /** Øst er -x. */
  x: number;
  y: number;
  /** Syd er +z. */
  z: number;
}

/** Retningen til noget på himlen: `turn` er drejningen fra syd (radianer), `tilt` højden over himlens ækvator. */
function skyDirection(turn: number, tilt: number): SkyDirection {
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  return { x: c * Math.sin(turn), y: SIN_LAT * s + COS_LAT * c * Math.cos(turn), z: SIN_LAT * c * Math.cos(turn) - COS_LAT * s };
}

const sunTilt = (days: number) => -TILT * Math.cos(yearAngle(days));

/** Retningen til solen (længde 1); `y` er sinus af dens højde over horisonten. */
export const sunDirection = (days: number): SkyDirection => skyDirection((phaseOf(days) - 0.5) * Math.PI * 2, sunTilt(days));

/** Månens baneplads: fuldmånen står modsat solen, også på året, så den står højt om vinteren og lavt om sommeren. */
const moonTurn = (days: number) => (phaseOf(days) - moonAge(days)) * Math.PI * 2;
const moonTilt = (days: number) => TILT * Math.cos(yearAngle(days) + moonAge(days) * Math.PI * 2);

/** Retningen til månen (længde 1). */
export const moonDirection = (days: number): SkyDirection => skyDirection(moonTurn(days), moonTilt(days));

/** Den vej, månen vandrer hen over himlen lige nu (længde 1). Den lyse side vender langs banen. */
export function moonHeading(days: number): SkyDirection {
  const t = moonTurn(days);
  return { x: Math.cos(t), y: -COS_LAT * Math.sin(t), z: -SIN_LAT * Math.sin(t) };
}

/** Solopgang og solnedgang på datoen, som klokkens fase (0,25 er kl. 6). */
export function sunTimes(days: number): { rise: number; set: number } {
  const half = Math.acos(-Math.tan(LATITUDE) * Math.tan(sunTilt(days))) / (Math.PI * 2);
  return { rise: 0.5 - half, set: 0.5 + half };
}

/** Solens fase (0-1): 0 midt om natten, 0,25 solopgang, 0,5 middag og 0,75 solnedgang, uanset årstid. */
export function solarPhase(days: number): number {
  const p = phaseOf(days);
  const { rise, set } = sunTimes(days);
  if (p >= rise && p <= set) return 0.25 + (0.5 * (p - rise)) / (set - rise);
  const night = (((p - set) % 1) + 1) % 1;
  return (0.75 + (0.5 * night) / (1 - set + rise)) % 1;
}

/** Dagslyset lige nu: 0 = nat, 1 = fuld dag. */
export const daylightAt = (days: number): number => daylight(solarPhase(days));

/** Hvor stor en del af et døgn der går til næste solopgang eller solnedgang. */
export function untilSun(days: number, event: "rise" | "set"): number {
  return (((sunTimes(days)[event] - phaseOf(days)) % 1) + 1) % 1;
}
