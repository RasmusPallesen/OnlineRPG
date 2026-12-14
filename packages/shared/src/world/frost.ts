import { createRng, hash2 } from "./random";
import type { Prop } from "./layout";
import type { MonsterCamp } from "./spawns";

/**
 * Frostplateauet (prøvezone): frostkæmpernes gamle land i det nordlige Gairim.
 * Et højt plateau med skov i forskellig tæthed, frosne skovsøer, lunde, en
 * kæmperuin og forladte træhytter. Man kommer ind gennem et pas i syd.
 *
 * Koordinater: x mod vest, z mod nord. Zonen er en prøve på 240 m; det store
 * plateau kommer senere (se analysen af glidende zoner og episke landskaber).
 */
export const FROST_SIZE = 240;
const HALF = FROST_SIZE / 2;

/** Hvor man ankommer: i bunden af passet mod syd. */
export const FROST_ARRIVAL = { x: 0, z: -96 } as const;
/** Porten tilbage til Lindevang ligger i passet bag ankomsten. */
export const FROST_EXIT = { x: 0, z: -103 } as const;
/** Passets halve bredde (meter) gennem bjergkanten. */
const PASS_HALF = 9;

export interface FrostLake {
  id: string;
  x: number;
  z: number;
  /** Isens radius (meter). */
  r: number;
}

/** Skovsøerne. Isen ligger fladt i højden {@link lakeLevel}. */
export const FROST_LAKES: readonly FrostLake[] = [
  { id: "storsoen", x: 22, z: 28, r: 19 },
  { id: "granso", x: -58, z: 52, r: 11 },
  { id: "lundso", x: 66, z: -42, r: 8 },
];

/** Lundene: åbne lysninger med enkelte gamle træer og sten. */
export const FROST_GROVES = [
  { id: "alfelund", x: -62, z: -38, r: 12 },
  { id: "sydlund", x: 72, z: 46, r: 10 },
] as const;

/** Frostkæmpernes ruin: monolitter, kæmpetrin og væltede sten. */
export const GIANT_RUIN = { x: -18, z: -34, r: 14 } as const;

/** De forladte træhytter (bjælkehytter); døren vender mod `rotY` (lokal +z). */
export const FROST_CABINS = [
  { id: "sohytten", x: 50, z: 30, rotY: -Math.PI / 2 },
  { id: "lundhytten", x: -48, z: -26, rotY: Math.PI / 2 },
  { id: "ruinhytten", x: -2, z: -52, rotY: Math.PI },
] as const;
/** Hyttens mål: bredde (x), højde og dybde (z) i meter. */
export const CABIN_SIZE = { sx: 5, sy: 3.2, sz: 6 } as const;
/** Væggenes tykkelse og døråbningen midt i gavlen mod lokal +z (man kan gå ind i hytten). */
export const CABIN_WALL = 0.3;
export const CABIN_DOOR = { w: 1.8, h: 2.1 } as const;
/** Væggenes midterlinjer i modellen (halv bredde og halv dybde). */
export const CABIN_LOGS = { x: 2.2, z: 2.7 } as const;

/**
 * Plateauets beboere (niveau 15 til 25, 6.87). Frostalferne holder til i lundene og ved Lundsøen og er neutrale;
 * frostånderne driver over søerne, i den tætte skov, på de åbne flader og i kæmpernes ruin; dyrene lever i let og
 * tæt skov. Passet op fra ankomsten er frit.
 */
export const FROST_CAMPS: readonly MonsterCamp[] = [
  // Frostalferne.
  { id: "alfelunden", x: -62, z: -38, radius: 7, monsters: ["frostalf_warden", "frostalf_mage", "frostalf_priest", "frostalf_lightwarden"] },
  { id: "sydlunden", x: 72, z: 46, radius: 7, monsters: ["frostalf_mage", "frostalf_priest", "frostalf_rimemage", "frostalf_judge"] },
  { id: "lundsoens_bred", x: 54, z: -30, radius: 5, monsters: ["frostalf_tidemage", "frostalf_tidemage", "frostalf_mage"] },
  // Frostånderne.
  { id: "storsoens_lygter", x: 0, z: 30, radius: 5, monsters: ["frost_wisp", "frost_wisp", "frost_wisp"] },
  { id: "gransoens_lygter", x: -42, z: 50, radius: 4, monsters: ["frost_wisp", "frost_wisp", "frost_wisp"] },
  { id: "granskoven", x: 60, z: 10, radius: 8, monsters: ["frost_spirit", "frost_spirit", "frost_spirit"] },
  { id: "nordskoven", x: 18, z: 74, radius: 9, monsters: ["frost_spirit", "frost_spirit", "frost_wisp"] },
  { id: "snefladen", x: -6, z: -6, radius: 7, monsters: ["snowstorm_spirit", "snowstorm_spirit"] },
  { id: "vestfladen", x: -38, z: 22, radius: 7, monsters: ["snowstorm_spirit", "snowstorm_spirit"] },
  { id: "kaempernes_ruin", x: -18, z: -34, radius: 9, monsters: ["giant_wraith", "frost_spirit", "frost_spirit"] },
  // Plateauets dyr.
  { id: "harelien", x: 36, z: -62, radius: 9, monsters: ["snow_hare", "snow_hare", "snow_hare", "snow_hare"] },
  { id: "vestre_harelien", x: -30, z: -78, radius: 7, monsters: ["snow_hare", "snow_hare", "snow_hare"] },
  { id: "elgenes_bred", x: -8, z: 42, radius: 7, monsters: ["elk", "elk", "elk"] },
  { id: "elgstien", x: 60, z: -74, radius: 7, monsters: ["elk", "elk"] },
  { id: "bjoerneskoven", x: 36, z: 70, radius: 7, monsters: ["frost_bear", "frost_bear"] },
  { id: "bjoernehiet", x: -82, z: -14, radius: 6, monsters: ["frost_bear", "frost_bear"] },
];

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Plateauets bølgende overflade uden søer, kanter og pas. */
function rolling(x: number, z: number): number {
  let h = 0;
  let amp = 1;
  let freq = 1 / 46;
  for (let o = 0; o < 3; o++) {
    h += (valueNoise(x * freq, z * freq, 7100 + o) - 0.5) * amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return h * 7 + 2;
}

/** Isens højde for hver sø: lidt under den laveste bred, så isen ligger i en fordybning. */
const LAKE_LEVELS: readonly number[] = FROST_LAKES.map((l) => {
  let low = Infinity;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    low = Math.min(low, rolling(l.x + Math.cos(a) * (l.r + 6), l.z + Math.sin(a) * (l.r + 6)));
  }
  return low - 0.9;
});

export function lakeLevel(lake: FrostLake): number {
  return LAKE_LEVELS[FROST_LAKES.indexOf(lake)]!;
}

/** Terrænhøjde: plateau med bløde bakker, søer i fordybninger, flade lunde og høje fjelde langs kanten. */
export function frostHeight(x: number, z: number): number {
  let h = baseHeight(x, z);
  // Hytterne står på en flad plade, der glider blødt ud i terrænet omkring dem.
  FROST_CABINS.forEach((c, i) => {
    const dx = x - c.x;
    const dz = z - c.z;
    const cos = Math.cos(c.rotY);
    const sin = Math.sin(c.rotY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const out = Math.hypot(Math.max(Math.abs(lx) - CABIN_SIZE.sx / 2, 0), Math.max(Math.abs(lz) - CABIN_SIZE.sz / 2, 0));
    const flat = 1 - smooth(1.2, 7, out);
    if (flat > 0) h += (cabinFloor(i) - h) * flat;
  });
  return h;
}

const CABIN_FLOORS: number[] = [];
/** Gulvhøjden for hytte nr. `i` (terrænet midt under den). */
export function cabinFloor(i: number): number {
  const c = FROST_CABINS[i]!;
  return (CABIN_FLOORS[i] ??= baseHeight(c.x, c.z));
}

function baseHeight(x: number, z: number): number {
  let h = rolling(x, z);

  // Lunde og ruin ligger på fladere jord.
  for (const g of [...FROST_GROVES, GIANT_RUIN]) {
    const flat = 1 - smooth(g.r * 0.7, g.r * 1.6, Math.hypot(x - g.x, z - g.z));
    if (flat > 0) h += (rolling(g.x, g.z) - h) * flat * 0.8;
  }

  // Søerne: helt fladt på isen, bredden skråner ned mod den.
  FROST_LAKES.forEach((l, i) => {
    const level = LAKE_LEVELS[i]!;
    const d = Math.hypot(x - l.x, z - l.z);
    if (d <= l.r) h = level;
    else {
      const t = smooth(l.r, l.r + 16, d);
      h = level + (h - level) * t;
    }
  });

  // Passet i syd: fladt og lavt ind fra kanten.
  const pass = 1 - smooth(PASS_HALF - 3, PASS_HALF + 6, Math.abs(x - FROST_ARRIVAL.x));
  const inPass = pass * smooth(HALF - 40, HALF - 26, -z);
  h += (rolling(FROST_ARRIVAL.x, FROST_ARRIVAL.z) - h) * inPass * 0.7;

  // Fjelde langs kanten (skarpere og højere end i Lindevang); passet skærer gennem dem mod syd.
  const edge = Math.max(Math.abs(x), Math.abs(z));
  let wall = smooth(HALF - 34, HALF - 2, edge) * 36;
  wall += smooth(HALF - 10, HALF, edge) * (valueNoise(x * 0.12, z * 0.12, 7200) - 0.3) * 10;
  if (z < 0) wall *= 1 - pass * smooth(HALF - 34, HALF - 22, -z);
  return h + wall;
}

/** Hvor glat er det her (0 = sne, 1 = blank is)? Kun på søerne. */
export function frostIce(x: number, z: number): number {
  for (const l of FROST_LAKES) {
    const d = Math.hypot(x - l.x, z - l.z);
    if (d < l.r - 0.3) return 1;
  }
  return 0;
}

/** Hvor meget plads er der til træer (0 = ingen: søer, lunde, ruin, hytter, passet)? */
export function forestClearance(x: number, z: number): number {
  let c = 1;
  for (const l of FROST_LAKES) c *= smooth(l.r + 1, l.r + 7, Math.hypot(x - l.x, z - l.z));
  for (const g of FROST_GROVES) c *= smooth(g.r * 0.9, g.r * 1.8, Math.hypot(x - g.x, z - g.z));
  c *= smooth(GIANT_RUIN.r, GIANT_RUIN.r + 6, Math.hypot(x - GIANT_RUIN.x, z - GIANT_RUIN.z));
  for (const cb of FROST_CABINS) c *= smooth(7, 12, Math.hypot(x - cb.x, z - cb.z));
  // Passet op fra ankomsten holdes fri.
  if (z < -70) c *= smooth(PASS_HALF, PASS_HALF + 8, Math.abs(x - FROST_ARRIVAL.x));
  return c;
}

/**
 * Skovens tæthed (0 = åbent, 1 = tæt granskov). Tæt skov ligger i pletter,
 * let skov omkring dem; åbent ved søerne, lundene, ruinen, hytterne og passet.
 */
export function forestDensity(x: number, z: number): number {
  const n = valueNoise(x / 38, z / 38, 7300) * 0.7 + valueNoise(x / 13, z / 13, 7301) * 0.3;
  return smooth(0.36, 0.86, n) * forestClearance(x, z);
}

function block(x: number, z: number, sx: number, sy: number, sz: number, rotY = 0, part?: string, y?: number): Prop {
  return { kind: "block", x, y: y ?? frostHeight(x, z) - 0.3, z, rotY, sx, sy, sz, ...(part ? { part } : {}) };
}

/** Kæmpernes ruin: en halv stencirkel af monolitter, brede trin op til en platform og væltede sten. */
function giantRuin(rng: () => number): Prop[] {
  const { x: cx, z: cz } = GIANT_RUIN;
  const base = frostHeight(cx, cz);
  const props: Prop[] = [];
  // Stencirklen: høje monolitter (8 til 13 m), nogle mangler eller er knækket.
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * 0.15 + (i / 8) * Math.PI * 1.25;
    const x = cx + Math.cos(a) * 11;
    const z = cz + Math.sin(a) * 11;
    if (i === 3) continue; // en monolit er væltet (ligger nedenfor)
    const broken = i === 6;
    props.push(block(x, z, 2.2, broken ? 4.5 : 8 + rng() * 5, 1.6, -a + Math.PI / 2, "monolith"));
  }
  // Kæmpetrin (1 m høje) op til en platform midt i cirklen.
  props.push(block(cx, cz + 1, 8, 1.2, 6, 0, "giant_step", base - 0.2));
  props.push(block(cx, cz - 3, 8, 0.6, 2.2, 0, "giant_step", base - 0.2));
  // Væltede monolitter.
  const fx = cx + Math.cos(Math.PI * 0.15 + (3 / 8) * Math.PI * 1.25) * 15;
  const fz = cz + Math.sin(Math.PI * 0.15 + (3 / 8) * Math.PI * 1.25) * 15;
  props.push(block(fx, fz, 1.8, 1.8, 9, 0.6, "monolith_fallen"));
  props.push(block(cx - 16, cz - 8, 1.6, 1.6, 7, -0.9, "monolith_fallen"));
  return props;
}

/**
 * En forladt bjælkehytte: fem vægge til kollisionen med en døråbning i gavlen
 * mod lokal +z, så man kan gå ind (modellen kommer fra Blender og stilles op
 * efter FROST_CABINS).
 */
function cabin(c: (typeof FROST_CABINS)[number], i: number): Prop[] {
  const { sy } = CABIN_SIZE;
  const t = CABIN_WALL;
  // Bjælkernes midterlinjer i modellen: langvæggene ved x = ±2,2, gavlene ved z = ±2,7.
  const sx = 2 * (CABIN_LOGS.x + t / 2);
  const sz = 2 * (CABIN_LOGS.z + t / 2);
  const side = (sx - CABIN_DOOR.w) / 2;
  const y = cabinFloor(i) - 0.25;
  const cos = Math.cos(c.rotY);
  const sin = Math.sin(c.rotY);
  const wall = (lx: number, lz: number, wx: number, wz: number) =>
    block(c.x + lx * cos + lz * sin, c.z - lx * sin + lz * cos, wx, sy, wz, c.rotY, "cabin_wall", y);
  return [
    wall(0, -sz / 2 + t / 2, sx, t),
    wall(-sx / 2 + t / 2, 0, t, sz),
    wall(sx / 2 - t / 2, 0, t, sz),
    wall(-(CABIN_DOOR.w / 2 + side / 2), sz / 2 - t / 2, side, t),
    wall(CABIN_DOOR.w / 2 + side / 2, sz / 2 - t / 2, side, t),
  ];
}

/** Genererer plateauets faste rekvisitter deterministisk. */
export function generateFrostLayout(): Prop[] {
  const rng = createRng(1515);
  const props: Prop[] = [...giantRuin(rng), ...FROST_CABINS.flatMap(cabin)];

  const blocks = [
    ...props.flatMap((p) => (p.kind === "block" && p.part !== "cabin_wall" ? [{ x: p.x, z: p.z, r: Math.hypot(p.sx, p.sz) / 2 }] : [])),
    ...FROST_CABINS.map((c) => ({ x: c.x, z: c.z, r: Math.hypot(CABIN_SIZE.sx, CABIN_SIZE.sz) / 2 })),
  ];
  const blocked = (x: number, z: number, r: number) => blocks.some((b) => Math.hypot(x - b.x, z - b.z) < b.r + r);

  // Lundene: få gamle, store træer i en løs ring og sten i midten.
  for (const g of FROST_GROVES) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rng() * 0.6;
      const r = g.r * (0.55 + rng() * 0.3);
      const x = g.x + Math.cos(a) * r;
      const z = g.z + Math.sin(a) * r;
      props.push({ kind: "tree", x, y: frostHeight(x, z), z, rotY: rng() * Math.PI * 2, scale: 1.4 + rng() * 0.4 });
    }
    for (let i = 0; i < 3; i++) {
      const x = g.x + (rng() - 0.5) * 5;
      const z = g.z + (rng() - 0.5) * 5;
      props.push({ kind: "rock", x, y: frostHeight(x, z), z, rotY: rng() * Math.PI * 2, scale: 1 + rng() * 0.6 });
    }
  }

  // Skoven: et gitter på 3,2 m med tilfældig forskydning; tætheden afgør, om der står et træ.
  const limit = HALF - 22;
  const step = 3.2;
  for (let gz = -limit; gz <= limit; gz += step) {
    for (let gx = -limit; gx <= limit; gx += step) {
      const x = gx + (rng() - 0.5) * step * 0.9;
      const z = gz + (rng() - 0.5) * step * 0.9;
      const d = forestDensity(x, z);
      const roll = rng();
      // Tæt skov: næsten hver plads; let skov: spredt; enkelte ensomme træer i åbent land.
      if (roll > d * 0.85 + 0.015 * forestClearance(x, z)) continue;
      if (blocked(x, z, 1.5)) continue;
      if (Math.hypot(x - FROST_ARRIVAL.x, z - FROST_ARRIVAL.z) < 10) continue;
      props.push({ kind: "tree", x, y: frostHeight(x, z), z, rotY: rng() * Math.PI * 2, scale: 0.75 + rng() * 0.6 + d * 0.25 });
    }
  }

  // Sten spredt over plateauet, flest i åbent land.
  let placed = 0;
  for (let attempts = 0; placed < 90 && attempts < 2000; attempts++) {
    const x = (rng() * 2 - 1) * limit;
    const z = (rng() * 2 - 1) * limit;
    if (frostIce(x, z) > 0 || FROST_LAKES.some((l) => Math.hypot(x - l.x, z - l.z) < l.r + 1.5)) continue;
    if (blocked(x, z, 2) || Math.hypot(x - FROST_ARRIVAL.x, z - FROST_ARRIVAL.z) < 10) continue;
    if (props.some((p) => p.kind === "tree" && Math.hypot(x - p.x, z - p.z) < 2)) continue;
    props.push({ kind: "rock", x, y: frostHeight(x, z), z, rotY: rng() * Math.PI * 2, scale: 0.7 + rng() * 1.5 });
    placed++;
  }
  return props;
}
