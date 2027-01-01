import { ROCK_RADIUS, hash2, pieceFootprint, trunkRadius, type Prop } from "@onlinerpg/shared";
import { finish } from "./slices";

/**
 * Landets dække i Lindevang: et kort over eng, skygge, fugt og bar jord og
 * reglerne for, hvor planterne gror. Jorden (realisticWorld.ts) og planterne
 * (plantField.ts) læser samme kort, så farven passer, også hvor planterne
 * holder op på afstand. Ren matematik uden Three.js; alt er kun pynt.
 */

/** [eng, skygge under træer, fugt, bar jord], hver 0-1. */
export type Cover = [meadow: number, shade: number, damp: number, bare: number];

/** Et sted, der er trådt ned i midten (lejr, port eller ruin). */
export interface WornSpot {
  x: number;
  z: number;
  radius: number;
}

export const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

function noise(x: number, z: number, seed: number): number {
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

/** Støj i flere lag, 0-1. Hvert lag drejes, så gitteret ikke kan ses. */
function fbm(x: number, z: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, z, seed + i) * amp;
    total += amp;
    amp *= 0.5;
    [x, z] = [(x * 0.8 - z * 0.6) * 2.03 + 7.1, (x * 0.6 + z * 0.8) * 2.03 + 3.7];
  }
  return sum / total;
}

type HeightAt = (x: number, z: number) => number;

/** Højden på terrænets trekanter (samme diagonal som kollisionen), så planterne står på jorden. */
export function gridHeight(grid: Float32Array, size: number, segments: number): HeightAt {
  const cell = size / segments;
  const row = segments + 1;
  const last = segments - 1e-4;
  return (x, z) => {
    const gx = Math.min(Math.max((x + size / 2) / cell, 0), last);
    const gz = Math.min(Math.max((z + size / 2) / cell, 0), last);
    const u = gx % 1;
    const v = gz % 1;
    const i = Math.floor(gz) * row + Math.floor(gx);
    const b = grid[i + 1]!;
    const c = grid[i + row]!;
    if (u + v < 1) return grid[i]! + (b - grid[i]!) * u + (c - grid[i]!) * v;
    const d = grid[i + row + 1]!;
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
}

const slopeAt = (h: HeightAt, x: number, z: number) => Math.hypot(h(x + 1, z) - h(x - 1, z), h(x, z + 1) - h(x, z - 1)) / 2;

/** Engenes størrelse i meter. */
const MEADOW_SIZE = 20;

/** Dækket i et punkt. Slidt jord langs stierne er ikke med; se {@link pathWear}. */
export function createCover(height: HeightAt, layout: readonly Prop[], worn: readonly WornSpot[]) {
  const trees = layout.filter((p) => p.kind === "tree");
  return (x: number, z: number): Cover => {
    let light = 1;
    for (const t of trees) {
      const r = 4.6 * t.scale;
      const dx = x - t.x;
      const dz = z - t.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) light *= 1 - 0.8 * (1 - smooth(r * 0.35, r, Math.sqrt(d2)));
    }
    const shade = 1 - light;
    let bare = smooth(0.42, 0.75, slopeAt(height, x, z)) + smooth(0.6, 0.72, fbm(x / 7, z / 7, 530, 3)) * 0.8;
    for (const w of worn) {
      const d = Math.hypot(x - w.x, z - w.z);
      if (d < w.radius + 5) bare += 0.75 * (1 - smooth(w.radius * 0.15, w.radius * 0.6, d + (fbm(x / 4, z / 4, 531, 2) - 0.5) * 5));
    }
    bare = Math.min(1, bare);
    const damp = smooth(0.4, 0.66, fbm(x / 30, z / 30, 532, 3) - height(x, z) * 0.012);
    const meadow = smooth(0.46, 0.6, fbm(x / MEADOW_SIZE, z / MEADOW_SIZE, 533, 4)) * (1 - bare) * (1 - shade * 0.8) * smooth(16, 30, Math.hypot(x, z));
    return [meadow, shade, damp, bare];
  };
}

/** Hvor slidt jorden er i afstanden `d` fra brostenene (0-1). Shaderen bruger samme tal. */
export const PATH_WEAR = { from: 0.2, to: 1.8, amount: 0.9 } as const;
export const pathWear = (d: number) => (1 - smooth(PATH_WEAR.from, PATH_WEAR.to, d)) * PATH_WEAR.amount;

export type PlantKind = "short" | "tall" | "flower" | "fern" | "stone" | "anemone";

interface PlantRule {
  /** Afstand mellem pladserne i gitteret (m). */
  step: number;
  /** Chancen for en plante på pladsen. */
  chance(c: Cover, x: number, z: number): number;
  size(c: Cover): number;
}

export const PLANTS: Readonly<Record<PlantKind, PlantRule>> = {
  short: { step: 0.3, chance: ([meadow, shade, , bare]) => (1 - bare) * (1 - shade * 0.75) * (1.1 - meadow * 0.45), size: ([, , damp]) => 0.75 + damp * 0.35 },
  tall: { step: 0.45, chance: ([meadow]) => meadow, size: ([meadow]) => 0.55 + meadow * 0.6 },
  flower: {
    step: 0.8,
    chance: ([meadow, shade, damp, bare], x, z) => 0.6 * smooth(0.55, 0.68, fbm(x / 9, z / 9, 540, 2)) * (1 - shade) * (1 - bare) * (0.3 + 0.6 * damp + 0.3 * meadow),
    size: () => 1,
  },
  fern: { step: 1.15, chance: ([, shade, damp, bare]) => smooth(0.25, 0.6, shade) * (0.12 + 0.75 * damp) * (1 - bare), size: ([, , damp]) => 0.7 + 0.5 * damp },
  stone: { step: 1.1, chance: ([, , , bare]) => smooth(0.35, 0.9, bare) * 0.4, size: () => 1 },
  // Hvide anemoner i skovbunden; de ses kun om foråret. Nye slags skal stå sidst, så de andre bliver på deres pladser.
  anemone: { step: 0.7, chance: ([, shade, , bare], x, z) => 0.8 * smooth(0.3, 0.65, shade) * smooth(0.46, 0.6, fbm(x / 11, z / 11, 545, 2)) * (1 - bare), size: () => 1 },
};
export const PLANT_KINDS = Object.keys(PLANTS) as PlantKind[];

/** Felternes side i meter. */
export const CHUNK_SIZE = 20;

export interface PlantSpot {
  x: number;
  y: number;
  z: number;
  rotY: number;
  size: number;
  /** Langsom variation hen over landet (0-1) til farven. */
  tone: number;
  /** Blomsternes art skifter i pletter (0-1). */
  hue: number;
  damp: number;
  /** Totter på et par meter (0-1): højde og farve skifter fra tot til tot. */
  clump: number;
  /** Tilfældig rækkefølge: de første N planter er spredt jævnt i feltet. */
  order: number;
}

export interface PlantLand {
  size: number;
  height: HeightAt;
  /** Dækket med slid langs stierne. */
  cover(x: number, z: number): Cover;
  /** Afstand til brostenenes kant. */
  paving(x: number, z: number): number;
  blocked(x: number, z: number): boolean;
  /** Over denne højde (m) gror der kun småsten; 13, hvis den ikke er sat. */
  treeLine?: number;
  /** Zonens farvemaske: ganges på planternes farve i punktet (ikke på småstenene). */
  tint?(x: number, z: number): readonly [r: number, g: number, b: number];
}

/** Planterne i felt (cx, cz). Samme felt giver altid de samme planter. */
export function scatterChunk(kind: PlantKind, cx: number, cz: number, land: PlantLand): PlantSpot[] {
  return finish(scatterSteps(kind, cx, cz, land));
}

/** Som {@link scatterChunk}, men med en pause efter hver række. */
export function* scatterSteps(kind: PlantKind, cx: number, cz: number, land: PlantLand): Generator<void, PlantSpot[]> {
  const rule = PLANTS[kind];
  const seed = PLANT_KINDS.indexOf(kind) * 31 + 700;
  const n = Math.round(CHUNK_SIZE / rule.step);
  const step = CHUNK_SIZE / n;
  const limit = land.size / 2 - 4;
  const out: PlantSpot[] = [];
  for (let j = 0; j < n; j++) {
    yield;
    for (let i = 0; i < n; i++) {
      const gx = cx * n + i;
      const gz = cz * n + j;
      const x = (gx + hash2(gx, gz, seed)) * step;
      const z = (gz + hash2(gx, gz, seed + 1)) * step;
      if (Math.abs(x) > limit || Math.abs(z) > limit) continue;
      const c = land.cover(x, z);
      if (hash2(gx, gz, seed + 2) > rule.chance(c, x, z)) continue;
      if (land.paving(x, z) < 0.35 || land.blocked(x, z)) continue;
      const y = land.height(x, z);
      if (kind !== "stone" && (y > (land.treeLine ?? 13) || slopeAt(land.height, x, z) > 0.72)) continue;
      const clump = smooth(0.2, 0.8, noise(x / 1.9, z / 1.9, 560) * 0.7 + noise(x / 0.8, z / 0.8, 561) * 0.3);
      out.push({
        x,
        y,
        z,
        rotY: hash2(gx, gz, seed + 4) * Math.PI * 2,
        size: rule.size(c) * (0.7 + hash2(gx, gz, seed + 3) * 0.6) * (kind === "short" || kind === "tall" ? 0.72 + 0.56 * clump : 1),
        tone: fbm(x / 13, z / 13, 550, 2),
        hue: noise(x / 14, z / 14, 541),
        damp: c[2],
        clump,
        order: hash2(gx, gz, seed + 5),
      });
    }
  }
  return out.sort((a, b) => a.order - b.order);
}

/** Dækket gemt i et gitter (0,8 m), så et felt kan spredes på et par millisekunder. */
export function cacheCover(size: number, cover: (x: number, z: number) => Cover): (x: number, z: number) => Cover {
  const n = Math.round(size / 0.8);
  const row = n + 1;
  const map = new Float32Array(row * row * 4);
  for (let iz = 0; iz < row; iz++) for (let ix = 0; ix < row; ix++) map.set(cover((ix / n - 0.5) * size, (iz / n - 0.5) * size), (iz * row + ix) * 4);
  return (x, z) => {
    const gx = Math.min(Math.max((x / size + 0.5) * n, 0), n - 1e-4);
    const gz = Math.min(Math.max((z / size + 0.5) * n, 0), n - 1e-4);
    const u = gx % 1;
    const v = gz % 1;
    const i = (Math.floor(gz) * row + Math.floor(gx)) * 4;
    const at = (c: number) => (map[i + c]! * (1 - u) + map[i + 4 + c]! * u) * (1 - v) + (map[i + row * 4 + c]! * (1 - u) + map[i + row * 4 + 4 + c]! * u) * v;
    return [at(0), at(1), at(2), at(3)];
  };
}

/** Er der et hus, en mur, en stamme eller en sten i punktet? Slås op i tern på 5 m. */
export function createBlockers(layout: readonly Prop[]): (x: number, z: number) => boolean {
  const CELL = 5;
  interface Solid {
    x: number;
    z: number;
    r: number;
    /** En drejet kasse: halve mål og drejningens cosinus og sinus. */
    box?: { hx: number; hz: number; c: number; s: number };
  }
  const cells = new Map<string, Solid[]>();
  for (const p of layout) {
    let b: Solid | null = null;
    if (p.kind === "village") {
      const f = pieceFootprint(p);
      if (f) b = { x: f.x, z: f.z, r: Math.hypot(f.halfX, f.halfZ) + 0.1 };
    } else if (p.kind === "block") b = { x: p.x, z: p.z, r: Math.hypot(p.sx, p.sz) / 2 + 0.1, box: { hx: p.sx / 2 + 0.06, hz: p.sz / 2 + 0.06, c: Math.cos(p.rotY), s: Math.sin(p.rotY) } };
    else if (p.kind === "tree") b = { x: p.x, z: p.z, r: 1.5 * trunkRadius(p) };
    else if (p.kind === "rock") b = { x: p.x, z: p.z, r: ROCK_RADIUS * p.scale };
    if (!b) continue;
    for (let i = Math.floor((b.x - b.r) / CELL); i <= (b.x + b.r) / CELL; i++)
      for (let j = Math.floor((b.z - b.r) / CELL); j <= (b.z + b.r) / CELL; j++) {
        const key = `${i},${j}`;
        const list = cells.get(key);
        if (list) list.push(b);
        else cells.set(key, [b]);
      }
  }
  return (x, z) =>
    cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`)?.some((b) => {
      const [dx, dz] = [x - b.x, z - b.z];
      if (dx * dx + dz * dz >= b.r * b.r) return false;
      return !b.box || (Math.abs(b.box.c * dx - b.box.s * dz) < b.box.hx && Math.abs(b.box.s * dx + b.box.c * dz) < b.box.hz);
    }) ?? false;
}
