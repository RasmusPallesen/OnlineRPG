import * as THREE from "three";
import { FLODDAL, FloddalPlan, VALLEY_ROADS, toTown } from "@onlinerpg/shared";
import { smooth } from "./landCover";

/**
 * Belægningen i og om Floddal som et kort med 0,5 m mellem punkterne: afstand til kanten af brosten (R) og grus (G).
 * Terrænets hjørner står 2 m fra hinanden, og det er for groft til en vej på 3 m: kanten bliver takket.
 */
export const PAVING_HALF = 352;
const STEP = 0.5;
const N = (PAVING_HALF * 2) / STEP;
/** Så langt fra kanten (m) kortet kan måle. */
export const PAVING_REACH = 4;

/** Kortets tal: 0 er {@link PAVING_REACH} m inde på belægningen, 255 lige så langt uden for. */
export function pavingField(): Uint8Array {
  const out = new Uint8Array(N * N * 2).fill(255);
  const [x0, z0] = [FLODDAL.x - PAVING_HALF, FLODDAL.z - PAVING_HALF];
  const each = (minX: number, minZ: number, maxX: number, maxZ: number, channel: 0 | 1, distance: (x: number, z: number) => number) => {
    const cell = (v: number, from: number) => Math.min(N - 1, Math.max(0, Math.floor((v - from) / STEP)));
    if (maxX < x0 || maxZ < z0 || minX > x0 + PAVING_HALF * 2 || minZ > z0 + PAVING_HALF * 2) return;
    for (let j = cell(minZ, z0); j <= cell(maxZ, z0); j++)
      for (let i = cell(minX, x0); i <= cell(maxX, x0); i++) {
        const d = distance(x0 + (i + 0.5) * STEP, z0 + (j + 0.5) * STEP);
        const k = (j * N + i) * 2 + channel;
        out[k] = Math.min(out[k]!, Math.max(0, Math.round((d / PAVING_REACH) * 127.5 + 127.5)));
      }
  };
  for (const road of VALLEY_ROADS) {
    const street = FloddalPlan.STREETS.find((s) => s.id === road.id);
    const r = road.half + PAVING_REACH;
    for (let i = 1; i < road.points.length; i++) {
      const [[ax, az], [bx, bz]] = [road.points[i - 1]!, road.points[i]!];
      const [dx, dz] = [bx - ax, bz - az];
      const inv = 1 / (dx * dx + dz * dz || 1);
      each(Math.min(ax, bx) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(az, bz) + r, street?.paving === "cobble" ? 0 : 1, (x, z) => {
        const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) * inv));
        const d = Math.hypot(x - ax - dx * t, z - az - dz * t) - road.half;
        // Hovedvejens grus tynder ud til jord et stykke fra byen.
        return street ? d : d + 5 * smooth(230, 280, Math.hypot(x - FLODDAL.x, z - FLODDAL.z));
      });
    }
  }
  const s = FloddalPlan.SQUARE.ha + 10;
  each(FLODDAL.x - s, FLODDAL.z - s, FLODDAL.x + s, FLODDAL.z + s, 0, (x, z) => FloddalPlan.squareDistance(...toTown(x, z)));
  return out;
}

export function pavingTexture(): THREE.DataTexture {
  const t = new THREE.DataTexture(pavingField(), N, N, THREE.RGFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
