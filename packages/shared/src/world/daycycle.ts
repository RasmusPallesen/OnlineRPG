/**
 * Dag/nat-cyklus. Tiden udledes af uret, så alle spillere ser samme tid på
 * døgnet uden at serveren skal sende noget. Fasen er 0 ved midnat, 0,25 ved
 * solopgang, 0,5 ved middag og 0,75 ved solnedgang.
 */

/** Et døgn varer så mange sekunder i spillet. */
export const DAY_LENGTH_S = 1200;
/** Spillets døgn begynder ved dette tidspunkt af uret (så en ny spiller typisk møder morgen). */
const PHASE_OFFSET = 0.3;

export const dayPhase = (nowMs: number, lengthS = DAY_LENGTH_S): number => {
  const p = (nowMs / 1000 / lengthS + PHASE_OFFSET) % 1;
  return p < 0 ? p + 1 : p;
};

/** Solens højde over horisonten: −1 (lige under os) til 1 (i zenit). Nul ved solopgang og solnedgang. */
export const sunElevation = (phase: number): number => Math.sin((phase - 0.25) * Math.PI * 2);

/** Retningen til solen: x mod vest/øst (øst er -x), y op, z let mod syd. Månen står modsat. */
export function sunDirection(phase: number): { x: number; y: number; z: number } {
  const a = (phase - 0.25) * Math.PI * 2;
  const x = -Math.cos(a); // solen står op i øst (-x)
  const y = Math.sin(a);
  // Banen hælder lidt, så solen ikke står præcis i øst-vest-planet.
  return { x, y, z: 0.28 };
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** 0 = nat, 1 = fuld dag, med blød overgang gennem tusmørket. */
export const daylight = (phase: number): number => smooth(-0.18, 0.22, sunElevation(phase));

/** Tidspunktet som "hh:mm" (fasen 0 = 00:00). */
export function clockText(phase: number): string {
  const minutes = Math.floor(phase * 24 * 60) % (24 * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Et ord for tiden på døgnet. */
export function dayName(phase: number): "nat" | "morgen" | "dag" | "aften" {
  if (phase < 0.2 || phase >= 0.85) return "nat";
  if (phase < 0.35) return "morgen";
  if (phase < 0.7) return "dag";
  return "aften";
}
