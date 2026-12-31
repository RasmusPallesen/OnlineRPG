/**
 * Byplanen for Floddal: gader, bygninger, marker, lader og rekvisitter. Kun data og lidt regning, så server og
 * klient bygger det samme. Alt er i byens eget koordinatsystem: `a` langs floden (mod øst, op ad strømmen), `b` væk
 * fra floden (mod nord), med torvet i (0, 0). valley.ts flytter det ud i verden og giver det kollision;
 * klienten tegner det (engine/floddalHouses.ts og engine/floddalThings.ts).
 *
 * Planen er enkel: Storgade løber gennem byen langs floden, og Brogade og Kirkegade krydser den på torvet, så man fra
 * broen ser lige op på kirken. De tre er belagt med brosten. Nørregade og Strandgade løber langs med Storgade, og
 * smøger binder dem sammen; de har grus.
 */

import { BANK_HOUSE, bankBoxes } from "./bankHouse";

export type Spot = readonly [a: number, b: number];

// ---------------------------------------------------------------- gader

export interface Street {
  id: string;
  paving: "cobble" | "gravel";
  half: number;
  points: readonly Spot[];
}

export const STREETS: readonly Street[] = [
  { id: "storgade", paving: "cobble", half: 2.9, points: [[-99, 0], [99, 0]] },
  { id: "brogade", paving: "cobble", half: 2.5, points: [[0, -47.5], [0, 0]] },
  { id: "kirkegade", paving: "cobble", half: 2.3, points: [[0, 0], [0, 51]] },
  { id: "noerregade", paving: "gravel", half: 2, points: [[-72, 38], [72, 38]] },
  { id: "strandgade", paving: "gravel", half: 1.9, points: [[-78, -29], [-60, -35], [-40, -38.5], [0, -39.5], [40, -39.5], [60, -38.5], [80, -30]] },
  { id: "vestergyde", paving: "gravel", half: 1.5, points: [[-78, -29], [-79, 0], [-77, 26], [-72, 38]] },
  { id: "oestergyde", paving: "gravel", half: 1.5, points: [[80, -30], [80, 0], [77, 26], [72, 38]] },
  { id: "smedestraede", paving: "gravel", half: 1.4, points: [[-45, -38], [-45, 38]] },
  { id: "bagerstraede", paving: "gravel", half: 1.4, points: [[45, -39.5], [45, 38]] },
  // Markvejene til gårdene.
  { id: "markvejen", paving: "gravel", half: 1.5, points: [[72, 38], [92, 56], [106, 84], [108, 112], [99, 138]] },
  { id: "oestergaard", paving: "gravel", half: 1.5, points: [[196, 43], [201, 56], [202, 74], [201.5, 96], [201.5, 146]] },
  { id: "vestergaard", paving: "gravel", half: 1.5, points: [[-150, 53], [-145, 66], [-139, 86], [-138, 112], [-138, 152]] },
  { id: "soendergaard", paving: "gravel", half: 1.4, points: [[8, -104], [18, -103], [27, -106]] },
];

/** Torvet er et rektangel af brosten med afrundede hjørner (halve mål). */
export const SQUARE = { ha: 17, hb: 14, round: 3 } as const;

/** Afstand til torvets kant (negativ på det). */
export function squareDistance(a: number, b: number): number {
  const qa = Math.abs(a) - SQUARE.ha + SQUARE.round;
  const qb = Math.abs(b) - SQUARE.hb + SQUARE.round;
  return Math.hypot(Math.max(qa, 0), Math.max(qb, 0)) + Math.min(Math.max(qa, qb), 0) - SQUARE.round;
}

// ---------------------------------------------------------------- bygninger

export type WallKind = "plaster" | "frame" | "rubble" | "ashlar" | "boards";
export type RoofKind = "tile" | "slate" | "thatch" | "boards";

/** Et hus er etager under et tag; `x` er langs facaden og `z` ud ad døren (facaden er ved z = d / 2). */
export interface Body {
  x: number;
  z: number;
  w: number;
  d: number;
  /** Etagernes højde (m) og væg, nedefra. */
  floors: ReadonlyArray<readonly [number, WallKind]>;
  roof: RoofKind;
  /** Tagets rejsning i forhold til det halve spænd. */
  pitch: number;
  /** Rygningens retning: langs facaden (x) eller med gavlen mod gaden (z). */
  ridge: "x" | "z";
  /** Hvor meget af gavlen der er valmet (0 = hel gavl, 1 = helt valmet). */
  hip?: number;
  /** Så langt de øverste etager krager ud over gaden (m pr. etage). */
  jetty?: number;
}

export interface TownBuilding extends Body {
  id: string;
  kind: "house" | "guildhall" | "inn" | "smithy" | "bakery" | "market" | "church" | "gate" | "mill" | "boathouse" | "barn" | "bank";
  /** Hvor døren vender hen, (a, b). */
  face: Spot;
  a: number;
  b: number;
  wings?: readonly Body[];
  /** Pudsens og træværkets farve. */
  paint: number;
  trim?: number;
  /** Rundt trappetårn med spids hat. */
  turret?: { x: number; z: number; r: number; h: number };
  chimneys?: ReadonlyArray<readonly [x: number, z: number]>;
  dormers?: number;
  /** Udhæng på stolper langs facaden (dybde i m). */
  porch?: number;
  /** Svalegang langs facaden på første sal. */
  balcony?: boolean;
  /** Udvendig trappe op ad højre gavl. */
  stair?: boolean;
  sign?: "bed" | "bread" | "anvil" | "fish" | "shears" | "boot" | "barrel" | "flask" | "shield" | "candle";
  /** Karnap på facaden. */
  bay?: boolean;
  /** Dørens plads langs facaden (x), hvis den ikke er i midten. */
  door?: number;
}

/** Dørens plads langs facaden; ved siden af karnappen, når der er en. */
export const doorX = (b: TownBuilding) => b.door ?? (b.bay ? -b.w * 0.22 : 0);

const N: Spot = [0, 1];
const S: Spot = [0, -1];
const E: Spot = [1, 0];
const W: Spot = [-1, 0];
type Extra = Partial<Omit<TownBuilding, "id" | "a" | "b" | "face">>;
const house = (id: string, a: number, b: number, face: Spot, w: number, d: number, floors: Body["floors"], roof: RoofKind, paint: number, more: Extra = {}): TownBuilding => ({
  id, kind: "house", a, b, face, x: 0, z: 0, w, d, floors, roof, paint, pitch: roof === "thatch" ? 1.12 : 1.05, ridge: "x", ...more,
});

const OCHRE = 0xe0bd84;
const ROSE = 0xd9a58c;
const CHALK = 0xe9e2d2;
const SAGE = 0xb9bf9c;
const SKY = 0xb4c0c4;
const RUST = 0xc07c5c;
const STRAW = 0xe6d3a0;

/** Møllens plads; hjulet hænger på gavlen ud mod floden (valley.ts). */
export const MILL_SPOT: Spot = [56, -51.8];

export const BUILDINGS: readonly TownBuilding[] = [
  // Torvet.
  house("laugshuset", -16, 21.5, S, 14, 10, [[3.5, "ashlar"], [3.1, "frame"], [2.8, "frame"]], "slate", CHALK, {
    kind: "guildhall", door: 1.4, jetty: 0.35, pitch: 1.2, turret: { x: 7, z: 4.2, r: 2, h: 13.4 }, chimneys: [[-4.6, -1.5], [2.4, -1.5]], dormers: 3, porch: 2.2, sign: "shield",
    wings: [{ x: -4.2, z: 1.4, w: 5, d: 9, floors: [[3.5, "ashlar"], [3.1, "frame"], [2.8, "frame"]], roof: "slate", pitch: 1.35, ridge: "z", jetty: 0.35 }],
  }),
  house("kroen", 16, 21.5, S, 14, 9, [[3.1, "rubble"], [2.8, "frame"]], "tile", OCHRE, {
    kind: "inn", jetty: 0.5, chimneys: [[-5.4, 0], [4.8, -6]], dormers: 3, balcony: true, sign: "bed", stair: true,
    wings: [{ x: -4, z: -7, w: 6, d: 8, floors: [[3.1, "rubble"], [2.8, "frame"]], roof: "tile", pitch: 1.05, ridge: "z" }],
  }),
  house("markedshallen", -15.5, -19.5, N, 11, 7.6, [[3.5, "boards"], [2.7, "frame"]], "tile", STRAW, { kind: "market", hip: 0.45, jetty: 0.3, dormers: 1, trim: 0x6a4a33 }),
  house("bageriet", 15.5, -19.5, N, 11, 8.4, [[3, "plaster"], [2.5, "frame"]], "tile", ROSE, {
    kind: "bakery", jetty: 0.4, chimneys: [[3.2, 0], [-7, -1]], dormers: 2, sign: "bread",
    // Den store ovn stikker ud ad gavlen.
    wings: [{ x: -6.6, z: -1, w: 3.6, d: 4.4, floors: [[2, "rubble"]], roof: "tile", pitch: 0.8, ridge: "x" }],
  }),
  // Storgade, nordsiden (fra vest mod øst).
  house("smedjen", -66.5, 10.2, S, 12, 8, [[3.2, "rubble"], [2.1, "boards"]], "slate", CHALK, { kind: "smithy", porch: 3, chimneys: [[-3.4, -0.6]], sign: "anvil", hip: 0.3 }),
  house("garveren", -53, 9.6, S, 9, 8, [[2.8, "rubble"], [2.6, "frame"]], "tile", SAGE, { jetty: 0.45, chimneys: [[3, 0]], dormers: 1, stair: true, sign: "boot" }),
  house("skraedderen", -36.8, 9.6, S, 8.4, 8.6, [[2.9, "plaster"], [2.6, "frame"], [2.4, "frame"]], "tile", SKY, { ridge: "z", jetty: 0.4, pitch: 1.35, chimneys: [[2.6, -1.4]], bay: true, sign: "shears" }),
  house("skriveren", -26.2, 9.6, S, 8.2, 8, [[2.9, "ashlar"], [2.6, "plaster"]], "slate", OCHRE, { chimneys: [[-2.8, 0]], dormers: 2, bay: true, sign: "candle" }),
  house("apoteket", 26.2, 9.6, S, 8.2, 8.6, [[2.9, "plaster"], [2.7, "frame"], [2.3, "frame"]], "slate", SAGE, { ridge: "z", jetty: 0.38, pitch: 1.4, chimneys: [[-2.4, -1]], sign: "flask", bay: true }),
  house("vinhandleren", 36.8, 9.6, S, 9, 8, [[2.8, "rubble"], [2.6, "frame"]], "tile", RUST, { jetty: 0.45, balcony: true, chimneys: [[3, 0]], sign: "barrel" }),
  house("enkens-hus", 52.6, 9.4, S, 9, 7, [[2.7, "plaster"]], "thatch", CHALK, { hip: 0.55, chimneys: [[2, 0]], dormers: 1, porch: 1.5 }),
  house("bjelkehuset", 66.4, 9.8, S, 10, 8, [[2.8, "frame"], [2.6, "frame"]], "tile", STRAW, {
    jetty: 0.4, door: -1.7, chimneys: [[-3.4, 0]], wings: [{ x: 2.6, z: 1.3, w: 4.4, d: 7.6, floors: [[2.8, "frame"], [2.9, "frame"]], roof: "tile", pitch: 1.3, ridge: "z", jetty: 0.4 }],
  }),
  // Storgade, sydsiden.
  house("koebmanden", -26.4, -9.8, N, 8.6, 8.4, [[3, "ashlar"], [2.7, "frame"], [2.5, "frame"]], "tile", CHALK, { ridge: "z", jetty: 0.42, pitch: 1.3, chimneys: [[2.8, -1]], bay: true, sign: "barrel" }),
  house("vaeverne", -37.4, -9.4, N, 9, 7.6, [[2.8, "plaster"], [2.4, "boards"]], "slate", RUST, { chimneys: [[-3, 0]], dormers: 2, balcony: true }),
  house("toemreren", -53, -9.8, N, 10, 8, [[2.9, "boards"], [2.5, "frame"]], "boards", OCHRE, { jetty: 0.35, chimneys: [[3.4, 0]], stair: true }),
  house("hjoernehuset", -67, -9.6, N, 9, 8, [[2.8, "rubble"], [2.6, "plaster"]], "tile", ROSE, { hip: 0.35, chimneys: [[2.6, 0]], turret: { x: 4.4, z: 3.6, r: 1.5, h: 8.4 }, dormers: 1 }),
  house("lysestoeberen", 26.4, -9.6, N, 8.6, 8, [[2.9, "plaster"], [2.6, "frame"]], "slate", SKY, { jetty: 0.42, dormers: 2, chimneys: [[-3, 0]], sign: "candle" }),
  house("skomageren", 37.2, -9.8, N, 8.4, 8.4, [[2.8, "rubble"], [2.6, "frame"], [2.2, "boards"]], "tile", STRAW, { ridge: "z", jetty: 0.4, pitch: 1.3, chimneys: [[2.6, -1.2]], sign: "boot" }),
  house("murermesteren", 53, -9.6, N, 10, 8, [[2.9, "ashlar"], [2.5, "plaster"]], "tile", CHALK, { hip: 0.3, chimneys: [[-3.6, 0], [3.6, 0]], bay: true }),
  house("urtekonen", 67, -9.4, N, 9, 7, [[2.7, "rubble"]], "thatch", OCHRE, { hip: 0.6, chimneys: [[-2, 0]], dormers: 1, porch: 1.4 }),
  // Nørregade.
  house("skolen", -30.5, 29.6, N, 10, 7.4, [[2.9, "plaster"]], "tile", OCHRE, { chimneys: [[3.6, 0]], dormers: 2, porch: 1.4 }),
  house("nattevaegteren", 32, 29.6, N, 8.6, 7, [[2.7, "frame"], [2.3, "frame"]], "tile", CHALK, { jetty: 0.35, chimneys: [[2.8, 0]], stair: true }),
  house("praestegaarden", -32, 47.4, S, 11, 8, [[2.9, "rubble"], [2.5, "frame"]], "thatch", CHALK, {
    hip: 0.4, chimneys: [[-2.6, 0]], dormers: 1, wings: [{ x: 3.4, z: -5.4, w: 5, d: 6, floors: [[2.9, "rubble"]], roof: "thatch", pitch: 1.12, ridge: "z", hip: 0.5 }],
  }),
  house("spillemanden", -57.5, 46.4, S, 9, 7, [[2.7, "frame"]], "thatch", STRAW, { hip: 0.55, chimneys: [[2.2, 0]], porch: 1.5 }),
  house("graveren", 32, 47, S, 9, 7.4, [[2.7, "rubble"]], "slate", SKY, { chimneys: [[-3, 0]], dormers: 1 }),
  house("biavleren", 57.5, 46.4, S, 9.4, 7, [[2.7, "frame"]], "thatch", ROSE, { hip: 0.55, chimneys: [[-2.4, 0]], dormers: 1 }),
  // Strandgade.
  house("faergemanden", -29, -29.6, S, 9.4, 7, [[2.8, "boards"], [2.2, "boards"]], "boards", SKY, { balcony: true, chimneys: [[3.2, 0]], sign: "fish" }),
  house("mollersvendene", 30, -29.6, S, 10, 7, [[2.8, "rubble"], [2.4, "frame"]], "thatch", OCHRE, { hip: 0.4, chimneys: [[3, 0]], stair: true }),
  house("baadehuset", -30, -46.2, N, 8, 7, [[3.1, "boards"]], "boards", SKY, { kind: "boathouse", ridge: "z", trim: 0x4d5a5c }),
  // Banken ved Brogade: et stenhus med søjlegang, som man kan gå ind i (bankHouse.ts, 6.167).
  house("banken", -12.6, -30.6, E, BANK_HOUSE.w, BANK_HOUSE.d, [[BANK_HOUSE.eaves, "ashlar"]], "slate", CHALK, { kind: "bank", ridge: "z", pitch: 0.5, porch: BANK_HOUSE.porch }),
  // De store.
  house("vandmoellen", MILL_SPOT[0], MILL_SPOT[1], N, 6.6, 6.6, [[3, "rubble"], [2.7, "boards"], [2.3, "boards"]], "slate", CHALK, { kind: "mill", ridge: "z", pitch: 1.25, chimneys: [[-2, -1.4]] }),
  house("kirken", 0, 67, S, 10, 28, [[7, "ashlar"]], "slate", CHALK, { kind: "church", ridge: "z", pitch: 1.35 }),
  house("vestporten", -90, 0, W, 15, 5, [[5, "ashlar"], [3, "frame"]], "tile", OCHRE, { kind: "gate", pitch: 1.1 }),
];

/** Laderne ved markerne; de ligger uden for byen på hver sit jævnede stykke jord. */
export const BARNS: readonly TownBuilding[] = [
  house("oestergaards-lade", 216, 72, W, 11, 17, [[3.9, "boards"]], "thatch", CHALK, { kind: "barn", ridge: "z", pitch: 1.15, hip: 0.35, trim: 0x7d3b2a }),
  house("vestergaards-lade", -161, 79, E, 10, 15, [[1.2, "rubble"], [2.9, "boards"]], "boards", CHALK, { kind: "barn", ridge: "z", pitch: 1.05, trim: 0x8a8171 }),
  house("soendergaards-lade", 36, -106, W, 9, 13, [[3.4, "boards"]], "thatch", CHALK, { kind: "barn", ridge: "z", pitch: 1.1, hip: 0.4, trim: 0x5d4632 }),
];

/** Så langt rundt om en lade er jorden jævn (m), og så langt den glider ud i landet. */
export const FARM_PAD = { flat: 13, blend: 26 } as const;

export const floorsHeight = (b: Body) => b.floors.reduce((sum, [h]) => sum + h, 0);
/** Soklen, alle huse står på (m). */
export const PLINTH = 0.32;
/** Rygningens højde over soklen. */
export const ridgeHeight = (b: Body) => floorsHeight(b) + ((b.ridge === "x" ? b.d : b.w) / 2) * b.pitch;

/** Kirkens mål: tårnet mod torvet, skibet og koret bagved. */
export const CHURCH = { tower: { z: 10.2, w: 7, h: 17.5, spire: 13 }, nave: { z: -2.4, d: 18.4 }, choir: { z: -13.2, w: 6.4, d: 4.6, h: 5 }, buttress: 1.1 } as const;
/** Byportens gennemkørsel og de to tårne. */
export const GATE = { half: 3, clear: 4.3, tower: 4.4 } as const;

/** En kollisionskasse i husets eget koordinatsystem (bund `y` over soklens fod). */
export interface Box {
  x: number;
  z: number;
  y: number;
  sx: number;
  sy: number;
  sz: number;
}

function bodyBoxes(b: Body): Box[] {
  const eaves = PLINTH + floorsHeight(b);
  const rise = ridgeHeight(b) - floorsHeight(b);
  const box = (y: number, sy: number, k: number): Box => ({ x: b.x, z: b.z, y, sx: b.ridge === "x" ? b.w : b.w * k, sy, sz: b.ridge === "x" ? b.d * k : b.d });
  // Taget er to trin, så kameraet og pile ikke går ind i det.
  return [{ x: b.x, z: b.z, y: 0, sx: b.w, sy: eaves, sz: b.d }, box(eaves, rise * 0.45, 0.62), box(eaves + rise * 0.45, rise * 0.4, 0.24)];
}

/** Husets kollision. */
export function buildingBoxes(b: TownBuilding): Box[] {
  const out: Box[] = [];
  const post = (x: number, z: number, h: number, s = 0.28) => out.push({ x, z, y: 0, sx: s, sy: h, sz: s });
  if (b.kind === "bank") return bankBoxes();
  if (b.kind === "church") {
    const { tower, nave, choir } = CHURCH;
    out.push({ x: 0, z: tower.z, y: 0, sx: tower.w, sy: tower.h, sz: tower.w });
    out.push(...bodyBoxes({ ...b, z: nave.z, d: nave.d }));
    out.push({ x: 0, z: choir.z, y: 0, sx: choir.w, sy: choir.h + 2, sz: choir.d });
    return out;
  }
  if (b.kind === "gate") {
    const top = PLINTH + ridgeHeight(b);
    for (const s of [-1, 1]) out.push({ x: s * (GATE.half + GATE.tower / 2), z: 0, y: 0, sx: GATE.tower, sy: top + 1, sz: b.d });
    out.push({ x: 0, z: 0, y: GATE.clear, sx: GATE.half * 2, sy: top - GATE.clear, sz: b.d });
    return out;
  }
  if (b.kind === "market") {
    const h = b.floors[0]![0];
    for (const x of [-b.w / 2 + 0.3, -b.w / 6, b.w / 6, b.w / 2 - 0.3]) for (const z of [-b.d / 2 + 0.3, b.d / 2 - 0.3]) post(x, z, h, 0.36);
    const upper = floorsHeight(b) - h;
    out.push({ x: 0, z: 0, y: h, sx: b.w, sy: upper + 1.6, sz: b.d }, { x: 0, z: 0, y: h + upper + 1.6, sx: b.w * 0.6, sy: 1.6, sz: b.d * 0.3 });
    return out;
  }
  out.push(...bodyBoxes(b));
  for (const w of b.wings ?? []) out.push(...bodyBoxes(w));
  if (b.turret) out.push({ x: b.turret.x, z: b.turret.z, y: 0, sx: b.turret.r * 1.75, sy: b.turret.h + 1, sz: b.turret.r * 1.75 });
  if (b.porch) for (const x of porchPosts(b)) post(x, b.d / 2 + b.porch - 0.2, b.floors[0]![0] - 0.5);
  if (b.stair) out.push({ x: b.w / 2 + 0.55, z: -0.4, y: 0, sx: 1.1, sy: b.floors[0]![0] * 0.6, sz: b.d * 0.72 });
  if (b.balcony) for (const x of [-b.w / 2 + 0.3, b.w / 2 - 0.3]) post(x, b.d / 2 + 1.15, b.floors[0]![0], 0.22);
  return out;
}

/** Stolperne under udhænget (x). */
export function porchPosts(b: TownBuilding): number[] {
  const n = Math.max(2, Math.round(b.w / 3.2));
  return Array.from({ length: n }, (_, i) => -b.w / 2 + 0.35 + (i * (b.w - 0.7)) / (n - 1));
}

// ---------------------------------------------------------------- marker

export type Crop = "wheat" | "barley" | "cabbage" | "stubble" | "plough";
/** En mark: midte og halve mål. Rækkerne løber langs a. */
export interface Field {
  id: string;
  crop: Crop;
  a: number;
  b: number;
  ha: number;
  hb: number;
}
export const FIELDS: readonly Field[] = [
  { id: "hvedemarken", crop: "wheat", a: 163, b: 96, ha: 32, hb: 25 },
  { id: "bygmarken", crop: "barley", a: 240, b: 124, ha: 34, hb: 26 },
  { id: "kaalmarken", crop: "cabbage", a: 58, b: 139, ha: 33, hb: 21 },
  { id: "stubmarken", crop: "stubble", a: -173, b: 129, ha: 30, hb: 27 },
  { id: "broedmarken", crop: "plough", a: -34, b: -132, ha: 30, hb: 21 },
];
/** Afstanden mellem rækkerne i en mark (m). */
export const ROW = 0.9;

/** Afstand til markens kant (negativ inde i den). Kanten bugter en smule, så den ikke er tegnet med lineal. */
export function fieldEdge(f: Field, a: number, b: number): number {
  const wob = 0.5 * Math.sin(a * 0.21 + f.a) + 0.5 * Math.sin(b * 0.27 + f.b);
  return Math.max(Math.abs(a - f.a) - f.ha, Math.abs(b - f.b) - f.hb) + wob * 0.6;
}

/** Hegn, gærder og stendiger som kæder af punkter. */
export interface Fence {
  kind: "rail" | "wattle" | "stone" | "picket";
  points: readonly Spot[];
}
const around = (f: Field, off: number): Spot[] => {
  const [x, y] = [f.ha + off, f.hb + off];
  return [[f.a - x, f.b - y], [f.a + x, f.b - y], [f.a + x, f.b + y], [f.a - x, f.b + y]];
};
const field = (id: string) => FIELDS.find((f) => f.id === id)!;
const [WHEAT, BARLEY, CABBAGE, STUBBLE, PLOUGH] = [field("hvedemarken"), field("bygmarken"), field("kaalmarken"), field("stubmarken"), field("broedmarken")].map((f) => around(f, 2.2)) as [Spot[], Spot[], Spot[], Spot[], Spot[]];
export const FENCES: readonly Fence[] = [
  // Kirkegårdens mur med åbning ud mod Nørregade.
  { kind: "stone", points: [[-3.2, 44.5], [-20, 44.5], [-21, 88], [21, 88], [20, 44.5], [3.2, 44.5]] },
  // Resterne af bymuren på hver side af porten.
  { kind: "stone", points: [[-90, 7.6], [-91, 27]] },
  { kind: "stone", points: [[-90, -7.6], [-90, -26]] },
  // Haverne bag husene.
  { kind: "picket", points: [[-22, 26.5], [-24.5, 16], [-41.5, 16]] },
  { kind: "wattle", points: [[-48, 16], [-60, 16], [-60, 33], [-48, 33]] },
  { kind: "picket", points: [[47.5, 15.5], [62, 15.5], [72, 17], [72, 31], [48, 31]] },
  { kind: "wattle", points: [[-41, -16], [-41, -26], [-35, -26]] },
  { kind: "picket", points: [[37, -26], [41.5, -26], [41.5, -16], [23, -16]] },
  { kind: "wattle", points: [[-47.5, -17], [-72, -17], [-73, -26]] },
  { kind: "wattle", points: [[48, -16], [73, -16], [74, -25]] },
  { kind: "picket", points: [[63.5, 43], [68, 43], [68, 58], [48, 58], [48, 51]] },
  { kind: "wattle", points: [[-63.5, 43], [-68, 43], [-68, 57], [-48, 57], [-48, 51]] },
  // Markerne. Åbningerne ligger ved markvejene.
  { kind: "rail", points: [[197.2, 92], WHEAT[1], WHEAT[0], WHEAT[3], WHEAT[2], [197.2, 98]] as Spot[] },
  { kind: "rail", points: [[203.8, 116], BARLEY[0], BARLEY[1], BARLEY[2], BARLEY[3], [203.8, 122]] as Spot[] },
  { kind: "stone", points: [[93.2, 130], CABBAGE[1], CABBAGE[0], CABBAGE[3], CABBAGE[2], [93.2, 136]] as Spot[] },
  { kind: "wattle", points: [[-140.8, 122], STUBBLE[1], STUBBLE[0], STUBBLE[3], STUBBLE[2], [-140.8, 130]] as Spot[] },
  { kind: "rail", points: [[-1.8, -128], PLOUGH[2], PLOUGH[3], PLOUGH[0], PLOUGH[1], [-1.8, -135]] as Spot[] },
  // Foldene ved laderne.
  { kind: "rail", points: [[226, 64], [240, 64], [240, 82], [226, 82]] },
  { kind: "rail", points: [[-168, 84.6], [-168, 97], [-154, 97], [-154, 84.6]] },
];

// ---------------------------------------------------------------- rekvisitter

/** Ting med kollision: mål i m (bredde, højde, dybde). 0 i højden: kan gås igennem. */
export const THINGS = {
  fountain: [4.6, 0.9, 4.6],
  stall_red: [3, 2.5, 1.9],
  stall_blue: [3, 2.5, 1.9],
  stall_green: [3, 2.5, 1.9],
  well: [2, 1, 2],
  board: [2, 2.1, 0.35],
  signpost: [0.35, 2.8, 0.35],
  bench: [1.9, 0.48, 0.5],
  table: [2, 0.8, 1.9],
  barrel: [0.75, 0.95, 0.75],
  barrels: [2.1, 1.5, 0.95],
  crates: [1.5, 1.2, 1.1],
  sacks: [1.5, 0.7, 1],
  baskets: [1.6, 0.6, 0.9],
  cart: [1.8, 1.4, 3],
  haycart: [2.1, 2.5, 4],
  barrow: [0.85, 0.8, 1.7],
  woodpile: [2.6, 1.4, 0.95],
  chopping: [1.2, 0.7, 1.2],
  trough: [2.1, 0.65, 0.8],
  hayrack: [2.2, 1.4, 1.1],
  haystack: [3.4, 3, 3.4],
  haybale: [1.5, 1.3, 1.3],
  stook: [1, 0, 1],
  hives: [2.6, 1.1, 0.8],
  coop: [2, 1.7, 1.5],
  scarecrow: [0.4, 1.9, 0.4],
  plough: [0.9, 0.9, 2.4],
  laundry: [5, 0, 0.4],
  planter: [1.6, 0.55, 0.6],
  boat: [1.6, 0.75, 4.4],
  nets: [2.8, 1.8, 0.5],
  anvil: [0.7, 0.85, 0.7],
  grindstone: [0.7, 1, 1.1],
  wheels: [1.4, 1.3, 0.5],
  timber: [1.5, 0.9, 4.6],
  millstone: [1.4, 1.2, 0.4],
  churns: [1.2, 0.8, 0.7],
  garden: [5, 0, 3],
  statue: [1.2, 2.6, 1.2],
  homestone: [1.1, 2.1, 0.7],
} as const satisfies Record<string, readonly [number, number, number]>;
export type ThingKind = keyof typeof THINGS;

/** Hjemstenen på torvet, hvor man vælger at genopstå (respawn.ts). */
export const HOMESTONE_SPOT: Spot = [-7.6, -10.6];

/** Rekvisitterne: slags, plads og drejning (0 = forsiden mod nord). */
export const PLACED: ReadonlyArray<readonly [ThingKind, number, number, number]> = [
  // Torvet: brønden med figuren midt på, boderne langs siderne.
  ["fountain", 0, 0, 0],
  ["stall_red", -10.5, 7.8, 3.14], ["stall_blue", -14.4, -6.8, 1.57], ["stall_green", 13.6, 8.2, 3.5], ["stall_red", 9.6, -9.6, 0.1],
  ["baskets", -8, 7, 0.3], ["crates", -13, 8.4, 0.5], ["baskets", -13.8, -9.4, 1.8], ["sacks", 11.2, 9.6, 2.2], ["crates", 12.2, -9.8, 0.4],
  ["board", 5.4, 12.6, 3.14], ["bench", 5, 4.6, 3.9], ["bench", -5, 4.6, 2.4], ["bench", 5, -4.6, 5.5], ["bench", -5, -4.6, 0.8],
  ["planter", 4.6, -13, 0], ["planter", -4.6, -13, 0], ["planter", -5.4, 13, 0], ["homestone", ...HOMESTONE_SPOT, 0.5],
  // Under markedshallen.
  ["barrels", -18.6, -20.8, 0], ["crates", -15.4, -21, 0.2], ["sacks", -12.6, -20.6, 1.2], ["baskets", -17.8, -17.6, 0.1],
  // Kroen: borde ude foran, tønder ved gavlen.
  ["table", 10.4, 14.8, 0.2], ["table", 20.4, 15, 1.4], ["barrels", 23.6, 27.4, 0], ["haycart", 20.4, 30, 1.5], ["trough", 26, 19, 1.57],
  // Bageriet.
  ["sacks", 11.4, -14.2, 0.4], ["woodpile", 23.6, -24.4, 1.57], ["baskets", 18.6, -14.2, 0.1],
  // Smedjen: ambolt og slibesten under udhænget.
  ["anvil", -66.2, 4.6, 0.6], ["grindstone", -63.4, 4.8, 0.2], ["barrel", -69.6, 4.7, 0], ["wheels", -73.4, 9, 1.57], ["crates", -58.8, 15, 0.3],
  // Storgade.
  ["barrel", -48, 5.2, 0], ["crates", -57.6, 4.7, 0.2], ["planter", -42.2, 6.4, 1.57], ["bench", -30.4, 4.6, 3.14], ["planter", 28.8, 4.4, 0], ["barrel", 42.4, 5, 0], ["bench", 59.2, 5, 1.57], ["planter", 60.4, 6.8, 1.57], ["barrow", 73.4, 8, 0.2],
  ["crates", -31.4, -4.6, 0.3], ["sacks", -21.4, -4.7, 1], ["baskets", -42.6, -7, 1.57], ["timber", -61, -7.4, 0], ["chopping", -47.7, -14.6, 0], ["planter", 30.8, -4.6, 0], ["barrel", 42.2, -4.8, 0.5], ["bench", 32.4, -8, 1.57], ["millstone", 58.8, -5, 0.2], ["planter", 61, -7, 1.57], ["cart", 73.6, -6.4, 0.1],
  // Baghaverne.
  ["garden", -31, 20.4, 0], ["coop", -38.4, 20, 0.6], ["laundry", -54, 26, 0.2], ["garden", -54, 20, 0], ["woodpile", -50, 29.5, 1.57], ["garden", 54, 20, 0], ["laundry", 63, 24, 1.3], ["coop", 52, 27, 2.2], ["garden", 66, 27, 1.57],
  ["garden", -28, -20.4, 0], ["laundry", -36, -21, 1.57], ["garden", 29, -20.6, 0], ["woodpile", 38, -22, 0], ["chopping", 35.6, -20, 0], ["garden", -54, -22, 0], ["coop", -65, -21, 1], ["garden", 56, -22, 0], ["laundry", 66, -21, 0.1], ["chopping", 71, -20, 0],
  // Nørregade.
  ["bench", -23.8, 31, 4.71], ["bench", 27.4, 42.2, 3.14], ["planter", -38, 42, 0], ["barrow", 38, 42.8, 1.8], ["hives", 53, 54, 3.14], ["hives", 60, 54.4, 3], ["garden", -56, 53.6, 0], ["woodpile", -65, 47, 1.57], ["well", -47.6, 41.6, 0], ["woodpile", 38.6, 47, 1.57],
  // Strandgade og møllen.
  ["boat", -17, -46.6, 1.1], ["boat", -40.5, -44.6, 0.5], ["nets", -22.4, -43.6, 0.1], ["nets", -38.4, -33, 0], ["barrels", -23, -34.4, 0], ["crates", -35.6, -34.6, 0.5], ["bench", 12.4, -43.4, 3.14], ["bench", 27.4, -34.4, 3.14],
  ["millstone", 52, -42.6, 0.1], ["sacks", 52, -44.4, 0.2], ["sacks", 60.8, -43.8, 1.9], ["cart", 48.2, -44.6, 1.9], ["barrel", 59, -42.8, 0], ["crates", 62.6, -42.4, 0.6],
  ["statue", 7, 47, 3.14], ["bench", 11, 46.2, 3.14],
  // Vejvisere.
  ["signpost", -97, 5, 0], ["signpost", 97, 5, 0], ["signpost", 4.6, -82, 0], ["well", 68.4, 33.4, 0], ["trough", -84, 5.6, 0],
  // Østergård.
  ["haycart", 206, 60, 0.3], ["haybale", 209.4, 84, 0.2], ["haybale", 211, 84.6, 1.2], ["haystack", 233, 73, 0], ["hayrack", 230, 67, 0.4], ["trough", 236, 79, 1.2], ["plough", 206.4, 88, 0.6], ["sacks", 206.4, 68, 0.4], ["wheels", 223, 81.6, 0], ["scarecrow", 158, 92, 2.6], ["scarecrow", 246, 126, 0.6], ["churns", 206.4, 76.4, 1.57],
  // Vestergård.
  ["haystack", -164.6, 93, 0], ["haystack", -159, 93.6, 1], ["cart", -150, 86, 0.5], ["haybale", -152.4, 73.6, 0], ["chopping", -150.6, 69, 0], ["barrow", -151.6, 82, 1], ["trough", -158, 87.4, 0],
  // Søndergård og kålmarken.
  ["haystack", 46, -112, 0], ["plough", 6, -124, 0.9], ["crates", 28.4, -101.6, 0.2], ["barrel", 28.6, -110.4, 0], ["haybale", 30, -99, 0.6], ["woodpile", 37, -98.2, 0],
  ["scarecrow", 52, 141, 3.6], ["cart", 97, 124, 2.9], ["baskets", 95.2, 127, 0.4], ["crates", 95.4, 141, 1.4], ["scarecrow", -40, -131, 1],
];

/** Kornneg på stubmarken i rækker og et par høstakke. */
export const STOOKS: readonly Spot[] = (() => {
  const f = field("stubmarken");
  const out: Spot[] = [];
  for (let i = 0; i < 7; i++)
    for (let j = 0; j < 5; j++) {
      const h = Math.sin(i * 12.9 + j * 78.2) * 43758.5;
      const r = h - Math.floor(h);
      if (r > 0.12) out.push([f.a - 25 + i * 8.3 + (r - 0.5) * 1.6, f.b - 20 + j * 10 + (r * 7 - Math.floor(r * 7) - 0.5) * 2]);
    }
  return out;
})();

/** Lygterne (a, b). */
export const LAMPS: readonly Spot[] = [
  [-16.4, 13.4], [16.4, 13.4], [-16.4, -13.4], [16.4, -13.4], [-31.6, 4.4], [31.4, 4.4], [-47.8, -4.2], [47.8, -4.2], [-60.4, 4.3], [60, 4.3], [-76.4, -3.8], [77, -4.2],
  [3.6, -27], [-3.6, -45.5], [3.6, -79], [3.4, 33.6], [-3.4, 43.2], [-47.4, 35.2], [47.4, 35.2], [-68, 40.8], [68, 40.8], [-46.8, -36], [47, -36.6], [64, -41.6], [204.6, 64], [-147, 78], [25.4, -103],
];

export type TownTree = "oak" | "beech" | "willow";
/** Store, gamle træer (a, b, skala). */
export const TREES: ReadonlyArray<readonly [TownTree, number, number, number]> = [
  ["oak", 26, -44.4, 1.2], ["beech", -15, 82, 1.7], ["oak", 15.4, 81, 1.8], ["willow", 14, -48.6, 1.4], ["willow", -11, -48.8, 1.5], ["willow", -54, -44.4, 1.5], ["willow", 76, -42, 1.6], ["willow", 14, -79, 1.5], ["willow", -36, -82, 1.6],
  ["oak", -72, 60, 1.9], ["beech", 74, 62, 1.8], ["oak", 88, 22, 1.8], ["beech", -97, 24, 1.7], ["oak", -97, -26, 1.7], ["oak", 210, 96, 1.7], ["beech", -133, 74, 1.7], ["oak", 48, -98, 1.7], ["oak", 26, 112, 1.6],
];
