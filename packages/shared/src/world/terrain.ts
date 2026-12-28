import { hash2 } from "./random";
import { VILLAGE_BLEND_RADIUS, VILLAGE_FLAT_RADIUS } from "./village";

/** Verdenens sidelængde i meter. Verden er centreret om origo. */
export const WORLD_SIZE = 200;
/** Antal terrænceller pr. side. Cellestørrelse = WORLD_SIZE / TERRAIN_SEGMENTS. */
export const TERRAIN_SEGMENTS = 100;
/** Ruinerne står på et lille fladt stykke land. */
export const RUINS_CENTER = { x: -34, z: -42 } as const;
const RUINS_FLAT_RADIUS = 11;

/** Frostpasset: et skar gennem bjergene mod nord, op til Frostplateauet. */
export const FROST_PASS = { x: -25, z: 86 } as const;
const FROST_PASS_HALF = 6;
/** Dalens pas: et skar gennem bjergene mod øst, ned til dalen med Floddal. */
export const VALLEY_PASS = { x: -86, z: -40 } as const;

const SEED = 20261206;
const HALF = WORLD_SIZE / 2;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
}

/** Glat value noise i [0, 1]. */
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

/**
 * Den "ideelle" terrænhøjde i et vilkårligt punkt. Selve kollisionen bruger
 * et gitter samplet fra denne funktion (se {@link buildHeightGrid}).
 */
export function terrainHeight(x: number, z: number): number {
  let h = hills(x, z);

  // Flad landsby omkring spawn.
  const dist = Math.hypot(x, z);
  h *= smoothstep(VILLAGE_FLAT_RADIUS, VILLAGE_BLEND_RADIUS, dist);

  // Fladt under ruinerne (i højde med bakken i deres midte).
  const ruins = Math.hypot(x - RUINS_CENTER.x, z - RUINS_CENTER.z);
  const flatten = 1 - smoothstep(RUINS_FLAT_RADIUS, RUINS_FLAT_RADIUS * 1.8, ruins);
  if (flatten > 0) h += (hills(RUINS_CENTER.x, RUINS_CENTER.z) - h) * flatten;

  // Bjerge langs kanten holder spillerne inde i zonen.
  const edge = Math.max(Math.abs(x), Math.abs(z));
  let mountains = smoothstep(HALF - 25, HALF - 2, edge) * 28;
  // Frostpasset skærer gennem bjergene mod nord (fladt i bunden, stejle sider).
  if (z > 0) mountains *= 0.08 + 0.92 * smoothstep(FROST_PASS_HALF - 2, FROST_PASS_HALF + 5, Math.abs(x - FROST_PASS.x));
  // Dalens pas skærer gennem dem mod øst.
  if (x < 0) mountains *= 0.08 + 0.92 * smoothstep(FROST_PASS_HALF - 2, FROST_PASS_HALF + 5, Math.abs(z - VALLEY_PASS.z));
  h += mountains;

  return h;
}

/** Bølgende bakker (fbm med tre oktaver). */
function hills(x: number, z: number): number {
  // Bølgende bakker (fbm med tre oktaver).
  let h = 0;
  let amp = 1;
  let freq = 1 / 40;
  for (let o = 0; o < 3; o++) {
    h += (valueNoise(x * freq, z * freq, SEED + o) - 0.5) * amp;
    amp *= 0.5;
    freq *= 2;
  }
  return h * 9;
}

/**
 * Højder i gitterpunkter, row-major: index = iz * (N + 1) + ix,
 * hvor gitterpunktet ligger i x = -HALF + ix * cell, z = -HALF + iz * cell.
 */
export function buildHeightGrid(
  size = WORLD_SIZE,
  segments = TERRAIN_SEGMENTS,
  height: (x: number, z: number) => number = terrainHeight,
): Float32Array {
  const n = segments + 1;
  const cell = size / segments;
  const half = size / 2;
  const grid = new Float32Array(n * n);
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      grid[iz * n + ix] = height(-half + ix * cell, -half + iz * cell);
    }
  }
  return grid;
}
