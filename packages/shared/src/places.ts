/**
 * Navngivne steder i verden. Spilmesteren kan skabe nye (en lejr, en ruin, et helligsted ...); de vises på
 * kompasset og kan bruges som mål for begivenheder og quests.
 */
import type { ZoneId } from "./world/zones";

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
