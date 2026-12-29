import { LANTERN_FLAME, type Prop } from "./layout";
import { createRng, hash2 } from "./random";

/**
 * Det forladte kloster på højen syd for skovsøen i Dalen: kirke med tårn, korsgang, kapitelsal og refektorium, alt
 * uden tag, og en tilgroet kirkegård mod nord. Filen er kun data og regnestykker og kender ikke dalen; valley.ts
 * spørger den om jorden, skoven og de faste ting.
 *
 * Klosteret har sit eget koordinatsystem: `e` mod øst (langs kirken), `n` mod nord (mod søen), i meter fra
 * kirkens midte. Gulvet ligger i ét niveau. Modellen bygges ud fra de samme tal (scripts/blender/build_monastery.py).
 */
export const MONASTERY = { x: -380, z: -1694, turn: 0.21, /** Så højt over den oprindelige bund ligger gulvet. */ lift: -0.8 } as const;

const C = Math.cos(MONASTERY.turn);
const S = Math.sin(MONASTERY.turn);
/** Fra klosterets koordinater til verdens. */
export const monasteryPoint = (e: number, n: number) => ({ x: MONASTERY.x - C * e + S * n, z: MONASTERY.z + S * e + C * n });
/** Fra verdens koordinater til klosterets. */
export function monasteryLocal(x: number, z: number) {
  const dx = x - MONASTERY.x;
  const dz = z - MONASTERY.z;
  return { e: -C * dx + S * dz, n: S * dx + C * dz };
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Rect {
  e0: number;
  e1: number;
  n0: number;
  n1: number;
}
/** Bygningerne og forpladsen. */
const PRECINCT: Rect = { e0: -30, e1: 30, n0: -43, n1: 15 };
/** Kirkegårdens mur. */
export const GRAVEYARD: Rect = { e0: -13, e1: 33, n0: 17, n1: 46 };
const outside = (r: Rect, e: number, n: number) => Math.hypot(Math.max(r.e0 - e, 0, e - r.e1), Math.max(r.n0 - n, 0, n - r.n1));

/** Så langt fra klosterets midte rækker det, der kan ændre landet (m). */
const REACH = 125;
const near = (x: number, z: number) => Math.abs(x - MONASTERY.x) < REACH && Math.abs(z - MONASTERY.z) < REACH;

/** Afstand til klosteret og kirkegården (m, 0 indenfor); `Infinity` langt væk. */
export function monasteryDistance(x: number, z: number): number {
  if (!near(x, z)) return Infinity;
  const { e, n } = monasteryLocal(x, z);
  return Math.min(outside(PRECINCT, e, n), outside(GRAVEYARD, e, n));
}

/** Landets højde: fladt under bygningerne; kirkegården følger bakken lidt. */
export function monasteryGround(x: number, z: number, h: number, level: number): number {
  if (!near(x, z)) return h;
  const { e, n } = monasteryLocal(x, z);
  const k = Math.max(1 - smooth(1, 38, outside(PRECINCT, e, n)), 0.72 * (1 - smooth(0, 30, outside(GRAVEYARD, e, n))));
  return h + (level - h) * k;
}

/** Skoven viger for klosteret, så man ser fronten, når man kommer op ad stien, men står tæt lige udenfor. */
export function monasteryForest(x: number, z: number): number {
  const d = monasteryDistance(x, z);
  if (d === Infinity) return 1;
  return smooth(12, 46, d);
}

/** Vildnis: 1 hvor højt græs får lov at gro (kirkegården, klostergården og randen), 0 på gulvene og langt væk. */
export function monasteryWild(x: number, z: number): number {
  if (!near(x, z)) return 0;
  const { e, n } = monasteryLocal(x, z);
  const yard = 1 - smooth(-1, 3, outside(GRAVEYARD, e, n));
  const garth = e > -14 && e < 2 && n > -28 && n < -12 ? 1 : 0;
  return Math.max(yard, garth, 0.75 * (1 - smooth(8, 26, outside(PRECINCT, e, n))) * (1 - monasteryFloor(x, z)));
}

/**
 * Trappen i søndre korsarm, ned til katakomberne under klosteret. Den går mod syd og ender i en hvælvet gang under
 * gavlen, der er spærret af en låst port. Når katakomberne bygges, sættes portalen til zonen ved {@link CATACOMB_GATE}.
 */
export const CATACOMB_STAIR = { e0: 12, e1: 14.2, /** Øverste kant; trinene går herfra mod syd. */ n1: -7.2, /** Så langt er der åbent til himlen. */ n0: -13.1, steps: 18, rise: 0.2, tread: 0.3, passage: { half: 0.8, height: 2.4, end: -14.3 } } as const;
const STAIR = CATACOMB_STAIR;
/**
 * Hvert trin er tre små i kollisionen: et helt trin er så højt i forhold til dybden, at figuren sætter sig fast på vej
 * op, mens de små virker som en jævn rampe.
 */
const PARTS = 3;
/** Så dybt (m) ligger bunden under kirkens gulv. */
export const CATACOMB_DEPTH = STAIR.steps * STAIR.rise;
const STAIR_E = (STAIR.e0 + STAIR.e1) / 2;
/** Den låste port i klosterets koordinater; `depth` under gulvet. */
export const CATACOMB_GATE = { e: STAIR_E, n: STAIR.passage.end, depth: CATACOMB_DEPTH } as const;

/** Så langt (m) man står under gulvet på trappen og i gangen; 0 alle andre steder. */
export function monasteryStair(x: number, z: number): number {
  if (!near(x, z)) return 0;
  const { e, n } = monasteryLocal(x, z);
  if (n > STAIR.n1 || n < STAIR.passage.end) return 0;
  if (n < STAIR.n0) return Math.abs(e - STAIR_E) < STAIR.passage.half ? CATACOMB_DEPTH : 0;
  if (e < STAIR.e0 || e > STAIR.e1) return 0;
  return (Math.min(STAIR.steps * PARTS, Math.floor(((STAIR.n1 - n) / STAIR.tread) * PARTS) + 1) * STAIR.rise) / PARTS;
}

/**
 * Terrænets kollision er et gitter med 2 m mellem punkterne og kan ikke have et skarpt hul. Derfor sænkes den i et
 * stykke omkring trappen, og faste kasser (`gulv` i {@link monasteryProps}) lægger gulvet tilbage med det rigtige hul i.
 */
const SUNK = 2.9;
/** Kasserne når ud over alle de tern, et sænket punkt rører. */
const SLAB = SUNK + 3.1;
export function monasterySunk(x: number, z: number): number {
  if (!near(x, z)) return 0;
  const { e, n } = monasteryLocal(x, z);
  return Math.max(STAIR.e0 - e, e - STAIR.e1, n - STAIR.n1, STAIR.passage.end - n) < SUNK ? CATACOMB_DEPTH + 1.5 : 0;
}

/** Gulvene: kirken, korsgangen og salene. 1 på fliser og slidt jord. */
const FLOORS: readonly Rect[] = [
  { e0: -20, e1: 16, n0: -8, n1: 8 },
  { e0: 8, e1: 16, n0: -14, n1: 14 },
  { e0: 16, e1: 28, n0: -4.5, n1: 4.5 },
  { e0: -20, e1: -14, n0: 8, n1: 14 },
  { e0: -18, e1: 6, n0: -11.4, n1: -8 },
  { e0: -18, e1: 6, n0: -32, n1: -28.6 },
  { e0: -18, e1: -14.6, n0: -32, n1: -8 },
  { e0: 2.6, e1: 6, n0: -32, n1: -8 },
  { e0: 6, e1: 15, n0: -32, n1: -14 },
  { e0: -18, e1: 6, n0: -41, n1: -32 },
];
export function monasteryFloor(x: number, z: number): number {
  if (!near(x, z)) return 0;
  const { e, n } = monasteryLocal(x, z);
  let d = Infinity;
  for (const f of FLOORS) d = Math.min(d, outside(f, e, n));
  return 1 - smooth(0, 1.6, d);
}

// ---------------------------------------------------------------- mure

/** En åbning i en mur. `s` er midten langs muren, `top` er spidsens højde. */
export interface Opening {
  s: number;
  w: number;
  sill: number;
  top: number;
  form: "pointed" | "rose" | "flat";
  /** Antal lys (lodrette felter) i vinduets stavværk; 0 = tomt hul. */
  tracery?: number;
}
export interface MonasteryWall {
  id: string;
  /** Ender (e, n), tykkelse og murens overkant langs muren: punkter (s, højde). */
  from: readonly [number, number];
  to: readonly [number, number];
  t: number;
  top: ReadonlyArray<readonly [s: number, h: number]>;
  openings?: readonly Opening[];
  /** Fint tilhugget (kirken) eller rå mur. */
  rough?: boolean;
}

const door = (s: number, w: number, top: number): Opening => ({ s, w, sill: 0, top, form: "pointed" });
const win = (s: number, w: number, sill: number, top: number, tracery = 0): Opening => ({ s, w, sill, top, form: "pointed", tracery });
const bays = (first: number, step: number, n: number, make: (s: number) => Opening) => Array.from({ length: n }, (_, i) => make(first + i * step));

export const MONASTERY_WALLS: readonly MonasteryWall[] = [
  // Kirken: vestfronten med portal og rosevindue står; nordre sideskib er styrtet sammen.
  { id: "vestfront", from: [-20, -8], to: [-20, 8], t: 1.2, top: [[0, 8.2], [2.6, 9.4], [4, 12.6], [7.2, 15.6], [8, 16.2], [9.4, 15.1], [10.6, 12.2], [12, 11.4], [13.4, 9.2], [16, 9.6]], openings: [door(8, 2.8, 5), { s: 8, w: 4.2, sill: 7.2, top: 11.4, form: "rose", tracery: 8 }, win(2.2, 1.2, 2.6, 6)] },
  { id: "nordskib", from: [-14, 8], to: [8, 8], t: 1, top: [[0, 7], [3.4, 6.4], [5, 4.1], [7.2, 1.6], [8.4, 0.5], [12.4, 0.3], [14, 1.1], [16.6, 2.6], [19, 4.6], [22, 5.2]], openings: [win(2.4, 1.3, 2.2, 5.4, 2), win(18.7, 1.3, 2.2, 5.4)] },
  { id: "sydskib", from: [-20, -8], to: [8, -8], t: 1, top: [[0, 7.2], [9, 6.9], [14, 7.1], [20, 6.6], [24, 7], [28, 7.4]], openings: [door(3.6, 1.8, 3.4), win(8.4, 1.4, 3.9, 6.2, 2), win(14, 1.4, 3.9, 6.2, 2), win(19.6, 1.4, 3.9, 6.2), door(25, 1.8, 3.4)] },
  { id: "sydarkade", from: [-20, -4], to: [8, -4], t: 0.95, top: [[0, 12.4], [3, 13], [8, 12.7], [10.4, 11.4], [12.2, 10.8], [14.4, 9], [16.4, 8.6], [18, 6.4], [19.2, 5.2], [20.4, 4.7], [21.8, 5.5], [23.2, 7.2], [26, 9.8], [28, 11.4]], openings: [...bays(2.8, 5.6, 5, (s) => door(s, 4.3, 6.4)), win(2.8, 1.5, 8.2, 11.2, 2), win(8.4, 1.5, 8.2, 11.2)] },
  { id: "nordarkade", from: [-20, 4], to: [8, 4], t: 0.95, top: [[0, 10.6], [2.2, 9.4], [4, 7.6], [5.6, 5.6], [6.6, 3.8], [8.4, 3.2], [10.4, 3.4], [11.4, 2.8], [14, 2.3], [16.2, 1.6], [18, 1.4], [20.4, 0.9], [22.4, 4.4], [25, 5.1], [26.6, 6.8], [28, 8.8]], openings: bays(2.8, 5.6, 5, (s) => door(s, 4.3, 6.4)) },
  { id: "korsbue", from: [16, -4.6], to: [16, 4.6], t: 1.1, top: [[0, 13.4], [2, 14.2], [4.4, 15.2], [6.4, 14.4], [7.4, 12.6], [9.2, 11.8]], openings: [door(4.6, 6.8, 11.2)] },
  { id: "syd_vest", from: [8, -14], to: [8, -8], t: 1, top: [[0, 9.6], [6, 9.1]], openings: [win(3, 1.4, 3.4, 7.2, 2)] },
  { id: "sydgavl", from: [8, -14], to: [16, -14], t: 1.1, top: [[0, 10], [2, 12.4], [4, 14.8], [4.8, 14.1], [6.2, 11.4], [8, 9.4]], openings: [win(4, 3, 3.6, 10.4, 3), door(1.4, 1.5, 2.9)] },
  { id: "syd_oest", from: [16, -14], to: [16, -4.6], t: 1, top: [[0, 8.8], [3.4, 7.1], [6, 8.6], [9.4, 12.6]], openings: [win(4.6, 1.8, 1.4, 5.6, 2)] },
  { id: "nord_vest", from: [8, 8], to: [8, 14], t: 1, top: [[0, 5], [2, 3], [3.4, 1.4], [6, 1.9]] },
  { id: "nordgavl", from: [8, 14], to: [16, 14], t: 1.1, top: [[0, 1.9], [1.6, 1], [2.4, 0.4], [5, 0.3], [5.8, 1.6], [7, 3.4], [8, 5.2]] },
  { id: "nord_oest", from: [16, 14], to: [16, 4.6], t: 1, top: [[0, 5.2], [3, 6], [5.4, 7.6], [7.6, 9.8], [9.4, 11.8]], openings: [win(4.8, 1.8, 1.4, 5.6)] },
  { id: "kor_nord", from: [16, 4.5], to: [28, 4.5], t: 1, top: [[0, 11.6], [4, 11], [8, 10.7], [12, 11.2]], openings: bays(2.6, 3.4, 3, (s) => win(s, 1.5, 2.8, 8.4, 2)) },
  { id: "kor_syd", from: [16, -4.5], to: [28, -4.5], t: 1, top: [[0, 11.2], [2.6, 9.8], [4.4, 7.6], [5.6, 5], [7, 3.6], [8.2, 4.4], [9.6, 7.8], [12, 10.4]], openings: bays(2.6, 3.4, 3, (s) => win(s, 1.5, 2.8, 8.4, 2)) },
  { id: "oestgavl", from: [28, -4.5], to: [28, 4.5], t: 1.1, top: [[0, 10.6], [1.6, 12.2], [3, 13.7], [4.5, 15.4], [5.8, 14], [7.4, 12.2], [9, 11.2]], openings: [win(4.5, 5, 2.4, 11.4, 4)] },
  // Tårnet i nordvest: ét hjørne står næsten i fuld højde.
  { id: "taarn_vest", from: [-20, 8], to: [-20, 14], t: 1.2, top: [[0, 19.6], [1.6, 21.4], [4.4, 24.2], [6, 25.6]], openings: [win(3, 0.6, 5, 7.2), win(3, 0.6, 10.5, 12.7), win(3, 1.7, 15.6, 20.2, 2)] },
  { id: "taarn_nord", from: [-20, 14], to: [-14, 14], t: 1.2, top: [[0, 25.6], [1.2, 24.6], [2.6, 22.6], [4.4, 21.4], [6, 18.4]], openings: [win(3, 0.6, 7, 9.2), win(3, 1.7, 15.6, 20.2, 2)] },
  { id: "taarn_oest", from: [-14, 14], to: [-14, 8], t: 1.2, top: [[0, 18.4], [1.4, 16.8], [2.6, 14.4], [4, 13.2], [6, 12.4]], openings: [win(3, 0.6, 5, 7.2)] },
  { id: "taarn_syd", from: [-14, 8], to: [-20, 8], t: 1.2, top: [[0, 12.4], [1.6, 13.8], [3, 15.6], [4.4, 17.6], [6, 19.6]], openings: [door(3, 1.7, 3.2)] },
  // Korsgangen om klostergården.
  { id: "gang_nord", from: [-14.6, -11.4], to: [2.6, -11.4], t: 0.5, top: [[0, 3.4], [17.2, 3.4]], openings: [...bays(1.35, 1.95, 3, (s) => win(s, 1.35, 0.75, 2.75, 2)), door(8.6, 2, 2.9), ...bays(11.95, 1.95, 3, (s) => win(s, 1.35, 0.75, 2.75, 2))] },
  { id: "gang_oest", from: [2.6, -11.4], to: [2.6, -28.6], t: 0.5, top: [[0, 3.4], [9.6, 3.4], [11, 3.1], [12.2, 2], [13.4, 1.1], [15, 0.8], [17.2, 1.2]], openings: [...bays(1.35, 1.95, 3, (s) => win(s, 1.35, 0.75, 2.75, 2)), door(8.6, 2, 2.9), ...bays(11.95, 1.95, 3, (s) => win(s, 1.35, 0.75, 2.75))] },
  { id: "gang_syd", from: [2.6, -28.6], to: [-14.6, -28.6], t: 0.5, top: [[0, 1.2], [1.6, 0.7], [4, 0.75], [5.6, 2], [6.4, 3.3], [11.4, 3.4], [13, 2.6], [14.6, 1.4], [17.2, 0.8]], openings: [...bays(1.35, 1.95, 3, (s) => win(s, 1.35, 0.75, 2.75)), door(8.6, 2, 2.9), ...bays(11.95, 1.95, 3, (s) => win(s, 1.35, 0.75, 2.75))] },
  { id: "gang_vest", from: [-14.6, -28.6], to: [-14.6, -11.4], t: 0.5, top: [[0, 0.8], [3, 0.3], [6, 0.7], [7.4, 0.8], [9.8, 0.7], [11, 1.8], [12.2, 3.2], [17.2, 3.4]], openings: [door(8.6, 2, 2.9), ...bays(11.95, 1.95, 3, (s) => win(s, 1.35, 0.75, 2.75, 2))] },
  // Østfløjen: kapitelsalen og resterne af munkenes sal.
  { id: "kapitel_vest", from: [6, -8], to: [6, -32], t: 0.9, top: [[0, 6.6], [4, 6], [8, 5.6], [13.6, 5.2], [15, 3.4], [17, 2.2], [20, 1.6], [24, 2.8]], openings: [win(7.6, 1.2, 0.9, 3, 2), door(10, 2, 3.6), win(12.4, 1.2, 0.9, 3, 2), door(20.4, 1.8, 3)], rough: true },
  { id: "kapitel_oest", from: [15, -14.4], to: [15, -32], t: 0.9, top: [[0, 5.8], [4, 5.4], [7, 4], [8.6, 2.1], [10.6, 0.9], [14, 0.6], [17.6, 1.2]], openings: bays(2, 2.6, 3, (s) => win(s, 1.2, 1.5, 4.3)), rough: true },
  { id: "kapitel_syd", from: [6, -22], to: [15, -22], t: 0.8, top: [[0, 4.8], [2.6, 5.3], [5.4, 4.6], [7, 2.6], [9, 2]], rough: true },
  { id: "sal_syd", from: [6, -32], to: [15, -32], t: 0.9, top: [[0, 2.8], [2, 1.4], [4, 0.6], [7, 0.5], [9, 1.2]], rough: true },
  // Refektoriet mod syd: vestgavlen står alene.
  { id: "spisesal_nord", from: [-18, -32], to: [6, -32], t: 0.9, top: [[0, 5.8], [6, 5.4], [9, 4.6], [14, 4.4], [17, 3], [20, 2.2], [24, 2.8]], openings: [door(12, 1.9, 3.3)], rough: true },
  { id: "spisesal_syd", from: [-18, -41], to: [6, -41], t: 0.9, top: [[0, 6.2], [5, 6], [8.4, 5.6], [10, 3.6], [12.2, 1.4], [15.6, 0.8], [18, 1.9], [21, 3.4], [24, 4]], openings: bays(3, 3.6, 6, (s) => win(s, 1.3, 2, 4.9, 2)), rough: true },
  { id: "spisesal_vest", from: [-18, -41], to: [-18, -32], t: 1, top: [[0, 6.2], [2, 8.2], [4.2, 10.4], [5.2, 9.8], [7, 7.7], [9, 5.8]], openings: [win(4.5, 2, 3.2, 7.8, 2)], rough: true },
  { id: "spisesal_oest", from: [6, -41], to: [6, -32], t: 0.9, top: [[0, 4], [2, 5], [3.4, 3.4], [5.4, 1.2], [9, 2.4]], rough: true },
  // Vestfløjen: lave rester og porten ind til gården.
  { id: "vestfloej", from: [-18, -32], to: [-18, -8], t: 0.9, top: [[0, 5.8], [2, 3.6], [5, 2], [8, 1.2], [9.6, 3.6], [14.4, 4.2], [16, 2], [20, 3.4], [24, 7]], openings: [door(12, 2.2, 3.4)], rough: true },
  { id: "vestmur", from: [-26, -32], to: [-26, -9], t: 0.9, top: [[0, 1.6], [4, 0.9], [7, 0.4], [9.6, 0.35], [13, 0.4], [16, 1.1], [20, 0.7], [23, 1.8]], rough: true },
  { id: "vestmur_syd", from: [-26, -32], to: [-18, -32], t: 0.9, top: [[0, 1.6], [3, 0.6], [6, 1.4], [8, 3.6]], rough: true },
  // Kirkegårdens mur af marksten, halvt sunket sammen. Porten vender mod vest.
  { id: "mur_nord", from: [-13, 46], to: [33, 46], t: 0.55, top: [[0, 1.2], [8, 1.1], [12, 0.5], [14, 0.25], [18, 0.9], [30, 1.15], [36, 0.7], [46, 1.2]], rough: true },
  { id: "mur_oest", from: [33, 46], to: [33, 17], t: 0.55, top: [[0, 1.2], [6, 0.9], [9, 0.3], [12, 0.25], [15, 0.9], [29, 1.15]], rough: true },
  { id: "mur_syd", from: [33, 17], to: [-13, 17], t: 0.55, top: [[0, 1.15], [9, 1], [15, 0.7], [17, 0.25], [20.6, 0.25], [24, 0.9], [36, 1.1], [46, 1.2]], rough: true },
  { id: "mur_vest", from: [-13, 17], to: [-13, 46], t: 0.55, top: [[0, 1.2], [11.4, 1.3], [15, 1.3], [22, 0.8], [29, 1.2]], openings: [door(13.2, 3.4, 4)], rough: true },
];

/** Kirkegårdens port i den vestlige mur. */
export const GRAVEYARD_GATE = { e: -13, n: 30.2, width: 2.9 } as const;

/** Murens overkant i `s` meter fra dens begyndelse. */
export function wallTop(w: MonasteryWall, s: number): number {
  const p = w.top;
  if (s <= p[0]![0]) return p[0]![1];
  for (let i = 1; i < p.length; i++) {
    const [a, ha] = p[i - 1]!;
    const [b, hb] = p[i]!;
    if (s <= b) return ha + ((hb - ha) * (s - a)) / (b - a || 1);
  }
  return p.at(-1)![1];
}

/** Støttepiller: fod (e, n), retningen ud fra muren og højden. */
export const BUTTRESSES: ReadonlyArray<readonly [e: number, n: number, de: number, dn: number, h: number]> = [
  [-20.6, -7.4, -1, 0, 7.4], [-20.6, -3.4, -1, 0, 9.6], [-20.6, 3.4, -1, 0, 9.8],
  [-20.6, 9, -1, 0, 13], [-20.6, 13.4, -1, 0, 15.5], [-19.4, 14.6, 0, 1, 15.5], [-14.6, 14.6, 0, 1, 11.6],
  [-9.4, 8.5, 0, 1, 3.4], [3.6, 8.5, 0, 1, 2.6],
  [8.6, -14.5, 0, -1, 7.6], [15.4, -14.5, 0, -1, 7.2],
  [20.3, 5, 0, 1, 8.4], [23.7, 5, 0, 1, 8.4], [27.4, 5, 0, 1, 9], [27.4, -5, 0, -1, 8], [20.3, -5, 0, -1, 5.2],
  [28.5, -3.6, 1, 0, 8.8], [28.5, 3.6, 1, 0, 9],
];
export const BUTTRESS = { width: 1, depth: 1.15 } as const;

/** Murbrokker, hvor murene er styrtet ned: midte, udbredelse og højde. */
export const RUBBLE: ReadonlyArray<readonly [e: number, n: number, r: number, h: number]> = [
  [-3.4, 9.2, 3.2, 1.1], [0.4, 6.6, 2.4, 0.8], [-7, 6.4, 2, 0.7], [-1, 1.6, 1.7, 0.5], [12, 13.2, 2.6, 0.9], [12.4, 9.6, 1.6, 0.5], [22.6, -5.8, 2.2, 0.8], [21.6, -2.6, 1.3, 0.45],
  [-16, 12.4, 1.6, 0.7], [4.4, -26.4, 1.8, 0.6], [11.4, -28.6, 2.6, 0.8], [13.6, -24, 1.8, 0.6], [-4.6, -40, 2.4, 0.8], [4, -36.4, 1.8, 0.6], [-22, -22, 2.4, 0.6], [-16.4, -26, 1.6, 0.5],
];

/** Løse ting: hvad, hvor, drejning (om lodret) og kollisionens mål; højde 0 = man går igennem. */
export const FITTINGS: ReadonlyArray<{ part: string; e: number; n: number; turn: number; size: readonly [number, number, number] }> = [
  { part: "alter", e: 25.6, n: 0, turn: 0, size: [1.2, 1.1, 2.8] },
  { part: "doebefont", e: -16.4, n: -5.9, turn: 0.4, size: [0.9, 1.1, 0.9] },
  { part: "klokke", e: -17.9, n: 10.3, turn: 0.7, size: [1.5, 1.2, 1.5] },
  { part: "broend", e: -6, n: -21.6, turn: 0, size: [2.7, 0.85, 2.7] },
  { part: "sarkofag", e: 12.6, n: -17, turn: 0.06, size: [2.3, 0.9, 1] },
  { part: "sarkofag_aaben", e: 12.4, n: -19.6, turn: -0.05, size: [2.3, 0.7, 1] },
  { part: "mausoleum", e: 25, n: 40, turn: 0.12, size: [5.2, 4.2, 4.4] },
  { part: "doedslygte", e: 7.6, n: 30.6, turn: 0, size: [1.5, 5, 1.5] },
  { part: "soergende", e: 18.4, n: 36.4, turn: 0.5, size: [0.9, 2.2, 0.9] },
  { part: "doedt_trae", e: 14.6, n: 21.4, turn: 1, size: [0.9, 3, 0.9] },
  { part: "vogn", e: -24.8, n: 7.4, turn: 0.5, size: [0, 0, 0] },
  { part: "spaer", e: -9, n: -36.4, turn: 0.2, size: [0, 0, 0] },
];

/** Gamle træer, der har fået lov at gro: art, sted og størrelse. */
const TREES: ReadonlyArray<readonly [species: string, e: number, n: number, scale: number]> = [
  // Egen har fyldt klostergården, og en bøg er skudt op i det faldne sideskib.
  ["oak", -9.6, -16.6, 1.35], ["beech", 3.4, 12.6, 1.15], ["willow", -6.6, 40.4, 1.55], ["oak", 30, 21, 1.5], ["spruce", -10.6, 20.4, 1.35], ["pine", 28.4, 44, 1.3], ["beech", -29.4, -16, 1.5],
];

export const GRAVE_FORMS = ["rund", "spids", "kors", "ringkors", "plade", "braekket", "tumba", "traekors"] as const;
export type GraveForm = (typeof GRAVE_FORMS)[number];
export interface Grave {
  form: GraveForm;
  e: number;
  n: number;
  /** Stenens drejning, og hvor meget den hælder til siden og forover (radianer). */
  turn: number;
  lean: number;
  pitch: number;
  /** Højden i forhold til formens. */
  scale: number;
  kerb: boolean;
}

/** Gravene ligger i skæve rækker med forsiden mod øst; enkelte pladser er tomme. */
export const GRAVES: readonly Grave[] = (() => {
  const rng = createRng(1187);
  const out: Grave[] = [];
  const taken = (e: number, n: number) =>
    FITTINGS.some((f) => f.size[1] > 0 && Math.hypot(f.e - e, f.n - n) < Math.hypot(f.size[0], f.size[2]) / 2 + 1.5) || TREES.some((t) => Math.hypot(t[1] - e, t[2] - n) < 1.9);
  for (let row = 0; row < 8; row++)
    for (let i = 0; i < 14; i++) {
      const lot = rng();
      const e = -10.4 + i * 3.05 + (rng() - 0.5) * 0.8 + (row % 2) * 0.8;
      const n = 19.6 + row * 3.35 + (rng() - 0.5) * 0.8;
      const pick = rng();
      const [turn, lean, pitch, scale, kerb] = [(rng() - 0.5) * 0.3, (rng() - 0.5) * 0.3, (rng() - 0.6) * 0.34, 0.82 + rng() * 0.4, rng() < 0.42];
      // Stien fra porten til dødslygten holdes fri, og græsset har taget nogle af gravene.
      if (lot < 0.2 || e > 31.4 || n > 44.4 || taken(e, n) || (Math.abs(n - 30.4) < 1.5 && e < 8)) continue;
      const form: GraveForm = pick < 0.24 ? "rund" : pick < 0.4 ? "spids" : pick < 0.54 ? "kors" : pick < 0.64 ? "ringkors" : pick < 0.73 ? "plade" : pick < 0.84 ? "braekket" : pick < 0.9 ? "tumba" : "traekors";
      out.push({ form, e, n, turn, lean, pitch, scale, kerb });
    }
  return out;
})();

/** Flammen i dødslygten på kirkegården: den eneste, der brænder. Ingen ved, hvem der holder den tændt. */
export const GRAVE_LIGHT = { e: 7.6, n: 30.6, height: 3.75 } as const;

/** Vejene til klosteret, i klosterets koordinater: til vestportalen og ind ad kirkegårdens port. */
export const MONASTERY_PATHS = {
  front: [[-46, 40], [-41, 24], [-33, 9], [-27, 1], [-20, 0]],
  yard: [[-41, 26], [-28, 30], [GRAVEYARD_GATE.e, GRAVEYARD_GATE.n], [-3, 30.6], [5.6, 30.6]],
} as const;

// ---------------------------------------------------------------- faste ting

/** Det længste stykke mur i én kasse (m); så følger kollisionen den takkede overkant. */
const PIECE = 1.6;

/**
 * Klosterets kollision og træer. `height` er terrænets højde, `floor` gulvets. Kasserne tegnes ikke; modellen er bygget
 * efter de samme mure.
 */
export function monasteryProps(height: (x: number, z: number) => number, floor: number): Prop[] {
  const props: Prop[] = [];
  const rot = MONASTERY.turn;
  const box = (part: string, e: number, n: number, y: number, along: number, h: number, across: number, turn = 0) => {
    const p = monasteryPoint(e, n);
    props.push({ kind: "block", x: p.x, y, z: p.z, rotY: rot + turn, sx: along, sy: h, sz: across, part: `kloster_${part}` });
  };
  const ground = (e: number, n: number) => {
    const p = monasteryPoint(e, n);
    return height(p.x, p.z);
  };
  for (const w of MONASTERY_WALLS) {
    const [de, dn] = [w.to[0] - w.from[0], w.to[1] - w.from[1]];
    const length = Math.hypot(de, dn);
    // Lokal x peger mod vest (-e), så drejningen regnes derfra.
    const turn = Math.atan2(dn, de);
    const at = (s: number) => [w.from[0] + (de * s) / length, w.from[1] + (dn * s) / length] as const;
    const base = (e: number, n: number) => (w.id.startsWith("mur_") ? ground(e, n) : floor);
    const doors = (w.openings ?? []).filter((o) => o.sill < 0.3).sort((a, b) => a.s - b.s);
    // Endestykkerne går en halv tykkelse ud i hjørnerne.
    let start = -w.t / 2;
    const solid = (a: number, b: number) => {
      const n = Math.max(1, Math.ceil((b - a) / PIECE));
      for (let i = 0; i < n; i++) {
        const [s0, s1] = [a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n];
        const h = (wallTop(w, s0) + wallTop(w, s1)) / 2;
        if (h < 0.35) continue;
        const [e, m] = at((s0 + s1) / 2);
        box(w.id, e, m, base(e, m) - 0.4, s1 - s0, h + 0.4, w.t, turn);
      }
    };
    for (const d of doors) {
      if (d.s - d.w / 2 > start) solid(start, d.s - d.w / 2);
      start = d.s + d.w / 2;
      const over = wallTop(w, d.s);
      if (over > d.top + 0.3) {
        const [e, m] = at(d.s);
        box(`${w.id}_bue`, e, m, floor + d.top - 0.25, d.w, over - d.top + 0.25, w.t, turn);
      }
    }
    solid(start, length + w.t / 2);
  }
  for (const [e, n, de, dn, h] of BUTTRESSES) box("pille", e + (de * BUTTRESS.depth) / 2, n + (dn * BUTTRESS.depth) / 2, floor - 0.4, de !== 0 ? BUTTRESS.depth : BUTTRESS.width, h + 0.4, de !== 0 ? BUTTRESS.width : BUTTRESS.depth);
  // Trappen til katakomberne: gulvet rundt om hullet (det er også skaktens vægge), trinene og gangen under gavlen.
  const block = (part: string, e0: number, e1: number, n0: number, n1: number, low: number, high: number) => box(part, (e0 + e1) / 2, (n0 + n1) / 2, floor + low, e1 - e0, high - low, n1 - n0);
  const { e0, e1, n0, n1, steps, rise, tread, passage } = STAIR;
  const deep = -CATACOMB_DEPTH;
  const [south, north, bottom] = [passage.end - SLAB, n1 + SLAB, deep - 0.6];
  block("gulv", e0 - SLAB, e0, south, north, bottom, 0);
  block("gulv", e1, e1 + SLAB, south, north, bottom, 0);
  // Kasserne lapper ind over hinanden, så der ikke er en sprække i samlingerne.
  block("gulv", e0 - 1, e1 + 1, n1, north, bottom, 0);
  block("gulv", e0 - 1, e1 + 1, south, passage.end, bottom, 0);
  block("gulv", e0, e1, passage.end, n0, deep + passage.height, 0);
  for (const side of [-1, 1]) block("gulv", ...((side < 0 ? [e0, STAIR_E - passage.half] : [STAIR_E + passage.half, e1]) as [number, number]), passage.end, n0, bottom, 0);
  block("gulv", e0, e1, passage.end, n1 - (steps - 1) * tread + 0.05, bottom, deep);
  for (let k = 1; k < steps * PARTS; k++) block("trin", e0 - 0.05, e1 + 0.05, n1 - (k * tread) / PARTS, n1 - ((k - 1) * tread) / PARTS + 0.05, bottom, (-k * rise) / PARTS);
  for (const e of [e0 - 0.17, e1 + 0.17]) block("trappekant", e - 0.17, e + 0.17, n0 - 0.3, n1, 0, 0.24);
  // De to stenplader, der har dækket hullet, er skubbet til side.
  block("trappekant", 10.35, 11.65, -10.9, -8, 0, 0.18);
  for (const [e, n, r, h] of RUBBLE) if (h >= 0.6) box("brokker", e, n, floor - 0.3, r * 1.05, h * 0.62 + 0.3, r * 1.05, 0.5);
  for (const f of FITTINGS) if (f.size[1] > 0) box(f.part, f.e, f.n, ground(f.e, f.n) - 0.2, f.size[0], f.size[1] + 0.2, f.size[2], f.turn);
  for (const side of [-1, 1]) box("portpille", GRAVEYARD_GATE.e, GRAVEYARD_GATE.n + side * (GRAVEYARD_GATE.width / 2 + 0.3), ground(GRAVEYARD_GATE.e, GRAVEYARD_GATE.n) - 0.3, 0.7, 2.7, 0.7);
  for (const g of GRAVES) {
    if (g.form === "plade") continue;
    const tomb = g.form === "tumba";
    const wide = tomb ? 0.95 : g.form === "traekors" ? 0.3 : 0.7;
    box("grav", g.e + (tomb ? 0.9 : 0), g.n, ground(g.e, g.n) - 0.2, tomb ? 2 : 0.25, (tomb ? 0.8 : 1.1 * g.scale) + 0.2, wide, g.turn);
  }
  for (const [species, e, n, scale] of TREES) {
    const p = monasteryPoint(e, n);
    props.push({ kind: "tree", x: p.x, y: height(p.x, p.z), z: p.z, rotY: hash2(Math.round(e * 10), Math.round(n * 10), 8451) * 6.28, scale, species });
  }
  // Lygtens flamme hænger oppe foran torch-punktet (LANTERN_FLAME); her skal den stå inde i dødslygtens lanterne.
  const facing = rot;
  const at = monasteryPoint(GRAVE_LIGHT.e, GRAVE_LIGHT.n);
  props.push({ kind: "torch", x: at.x - Math.sin(facing) * LANTERN_FLAME.z, y: height(at.x, at.z) + GRAVE_LIGHT.height - LANTERN_FLAME.y, z: at.z - Math.cos(facing) * LANTERN_FLAME.z, rotY: facing, lit: true, mount: "shrine" });
  return props;
}

const GRID = 0.5;
let solidCells: Set<number> | null = null;
const cell = (e: number, n: number) => (Math.floor(e / GRID) + 200) * 512 + Math.floor(n / GRID) + 200;
/** Står der en mur, en pille eller en sten i punktet? Til planterne, så de ikke gror gennem stenene. */
export function monasterySolid(x: number, z: number): boolean {
  if (!near(x, z)) return false;
  if (!solidCells) {
    solidCells = new Set();
    for (const p of monasteryProps(() => 0, 0)) {
      if (p.kind !== "block" || p.y > 1 || p.part === "kloster_gulv") continue;
      const [c, s] = [Math.cos(p.rotY), Math.sin(p.rotY)];
      for (let i = -p.sx / 2; i <= p.sx / 2 + 0.01; i += Math.min(0.3, p.sx / 2))
        for (let k = -p.sz / 2; k <= p.sz / 2 + 0.01; k += Math.min(0.3, p.sz / 2)) {
          const q = monasteryLocal(p.x + c * i + s * k, p.z - s * i + c * k);
          solidCells.add(cell(q.e, q.n));
        }
    }
  }
  const { e, n } = monasteryLocal(x, z);
  if (monasteryStair(x, z) > 0) return true;
  return solidCells.has(cell(e, n));
}
