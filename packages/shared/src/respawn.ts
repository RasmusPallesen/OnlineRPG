import { CAMP_PLACED, campPoint } from "./world/tradeCamp";
import { SKOV_HOMESTONE, SKOV_SPAWN } from "./world/ravenCamp";
import { FLODDAL_SPAWN, townPoint } from "./world/valley";
import { HOMESTONE_SPOT } from "./world/floddal";
import type { ZoneId } from "./world/zones";

/**
 * Hjemstenene (6.141): står man ved en, kan man vælge at genopstå dér. Valget gælder i stenens egen zone; dør man
 * i en anden zone, genopstår man ved den zones startplads som før. Uden et valg er det også zonens startplads.
 */
export interface RespawnPoint {
  id: string;
  /** Stedets navn, som det står i teksten "Du genopstår nu i …". */
  name: string;
  /** Med forholdsord: "på torvet i Floddal". */
  at: string;
  zone: ZoneId;
  /** Stenen. */
  x: number;
  z: number;
  /** Hvor man genopstår (spredt ud over `radius` meter). */
  spot: { x: number; z: number; radius: number };
}

const campStone = CAMP_PLACED.find(([kind]) => kind === "homestone")!;
export const RESPAWN_POINTS: readonly RespawnPoint[] = [
  { id: "floddal", name: "Floddal", at: "på torvet i Floddal", zone: "valley", ...townPoint(...HOMESTONE_SPOT), spot: { ...FLODDAL_SPAWN, radius: 3 } },
  { id: "karavanepladsen", name: "Karavanepladsen", at: "på Karavanepladsen", zone: "valley", ...campPoint(campStone[1], campStone[2]), spot: { ...campPoint(1.5, -15), radius: 1.5 } },
  { id: "skovvagten", name: "Skovvagtens lejr", at: "i Skovvagtens lejr", zone: "ravenwood", ...SKOV_HOMESTONE, spot: { ...SKOV_SPAWN, radius: 1.5 } },
];

/** Hvor tæt man skal stå på en hjemsten for at bruge den. */
export const HOMESTONE_RANGE = 3.5;

export const respawnPoint = (id: unknown): RespawnPoint | null => RESPAWN_POINTS.find((p) => p.id === id) ?? null;

/** Den hjemsten, man står ved. */
export function nearestHomestone(p: { x: number; z: number }, zone: ZoneId, tolerance = 0): RespawnPoint | null {
  return RESPAWN_POINTS.find((r) => r.zone === zone && Math.hypot(p.x - r.x, p.z - r.z) <= HOMESTONE_RANGE + tolerance) ?? null;
}

/** Hvor en figur med dette valg genopstår i zonen; null = zonens egen startplads. */
export function respawnSpot(id: string | null, zone: ZoneId): RespawnPoint["spot"] | null {
  const p = respawnPoint(id);
  return p && p.zone === zone ? p.spot : null;
}

