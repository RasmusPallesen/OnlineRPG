/**
 * Navngivne steder i verden. Spilmesteren kan skabe nye (en lejr, en ruin, et helligsted ...); de vises på
 * kompasset og kan bruges som mål for begivenheder og quests.
 */
import { isZoneId, type ZoneId } from "./world/zones";

export type PlaceKind = "camp" | "ruin" | "shrine" | "grove" | "tower" | "ford";

export const PLACE_KINDS: readonly PlaceKind[] = ["camp", "ruin", "shrine", "grove", "tower", "ford"];

export const PLACE_KIND_NAMES: Record<PlaceKind, string> = {
  camp: "Lejr",
  ruin: "Ruin",
  shrine: "Helligsted",
  grove: "Lund",
  tower: "Tårn",
  ford: "Vadested",
};

export const isPlaceKind = (v: unknown): v is PlaceKind => typeof v === "string" && (PLACE_KINDS as readonly string[]).includes(v);

/** Et sted spilmesteren har skabt. */
export interface GeneratedPlace {
  id: string;
  name: string;
  description: string;
  kind: PlaceKind;
  zone: ZoneId;
  x: number;
  z: number;
}

/** Det spillerne ser af et sted. */
export type PlacePublic = GeneratedPlace;

/** Stederne, der er i brug nu (spilmesterens, for den aktive session). */
export const PLACES: Record<string, GeneratedPlace> = {};

export function registerPlaces(places: readonly GeneratedPlace[]) {
  for (const p of places) PLACES[p.id] = p;
}

/** Renser steder, der kommer udefra (fra serveren eller databasen). */
export function sanitizePlaces(raw: unknown): GeneratedPlace[] {
  if (!Array.isArray(raw)) return [];
  const out: GeneratedPlace[] = [];
  for (const p of raw.slice(0, 50)) {
    const o = p as Record<string, unknown> | null;
    if (!o || typeof o.id !== "string" || !/^[a-z0-9_]{2,60}$/i.test(o.id) || typeof o.name !== "string" || !isZoneId(o.zone)) continue;
    if (typeof o.x !== "number" || typeof o.z !== "number" || !Number.isFinite(o.x) || !Number.isFinite(o.z)) continue;
    out.push({
      id: o.id,
      name: o.name.slice(0, 40),
      description: typeof o.description === "string" ? o.description.slice(0, 200) : "",
      kind: isPlaceKind(o.kind) ? o.kind : "ruin",
      zone: o.zone,
      x: o.x,
      z: o.z,
    });
  }
  return out;
}
