/**
 * Minimappets regnestykker: zoomtrin, udsnit og hvor ting står på kortet. Ren matematik uden DOM.
 * Nord (+z) er op og øst (-x) til højre, så kortets akser er u = -x (mod højre) og v = -z (nedad).
 */

import type { QuestMarkers } from "../engine/CharacterView";
import { MONSTERS, SIGHT_RANGE, canRead, threatOf, trackingRange, type Threat } from "@onlinerpg/shared";

export interface MapMarker {
  kind: "monster" | "player" | "group" | "npc" | "gate" | "place" | "home" | "fire" | "vein";
  x: number;
  z: number;
  name: string;
  /** NPC'ens mærke, som over hovedet i spillet. */
  quest?: QuestMarkers | null;
  /** Porten er låst for spilleren. */
  locked?: boolean;
  /** Monstrets styrke i forhold til en selv, når en sporer kan læse den. */
  threat?: Threat;
  /** Et spor, der kun fornemmes, fordi monstret er længere væk, end andre kan se. */
  faint?: boolean;
  /** En elitefjende eller en sjælden fjende, som en sporer kender. */
  champion?: boolean;
  /** Åren er tømt og hviler (6.161). */
  resting?: boolean;
  /** Malmens farve. */
  color?: string;
  /** Bliver stående i kanten, når den er uden for udsnittet. */
  pinned?: boolean;
}

/** Spillerens sporing (6.159): færdighedens tal, og om evnen Spor virker lige nu. */
export interface Tracking {
  value: number;
  boosted: boolean;
}

/**
 * Et monster på kortet, eller null, når spilleren ikke kan mærke det. Alle ser navn og niveau tæt på; en sporer
 * mærker dem længere væk og kan læse mere, jo bedre sporingen er.
 */
export function monsterMarker(
  m: { kind?: string; name: string; level: number; x: number; z: number },
  me: { x: number; z: number; level: number },
  tracking: Tracking | null,
): MapMarker | null {
  const d = Math.hypot(m.x - me.x, m.z - me.z);
  const near = d <= SIGHT_RANGE;
  const at = { kind: "monster", x: m.x, z: m.z } as const;
  if (!tracking) return near ? { ...at, name: `${m.name} (niveau ${m.level})` } : null;
  const { value, boosted } = tracking;
  if (!near && d > trackingRange(value, boosted)) return null;
  const strength = canRead(value, "strength");
  const def = m.kind ? MONSTERS[m.kind] : undefined;
  const champion = canRead(value, "champion") && !!(def?.elite || def?.rare);
  const known = near || canRead(value, "kind");
  const level = near || strength ? ` (niveau ${m.level})` : "";
  const title = champion ? (def?.elite ? "\nElitefjende" : "\nSjælden fjende") : "";
  return {
    ...at,
    name: `${known ? m.name : "Ukendt spor"}${level}${title}${near ? "" : `\n${Math.round(d)} m væk`}`,
    ...(strength ? { threat: threatOf(m.level - me.level) } : {}),
    ...(near ? {} : { faint: true }),
    ...(champion ? { champion } : {}),
    ...(champion && canRead(value, "hunt") ? { pinned: true } : {}),
  };
}

/** Hvor mange meter kortet viser på hver led, fra tættest på til længst ude. */
const SPANS = [40, 80, 160, 320, 640, 1280, 2560, 5120] as const;
const DEFAULT_SPAN = 160;

/** Zoomtrinene i en zone. Det yderste viser netop hele zonen. */
export const zoomSpans = (size: number): number[] => [...SPANS.filter((s) => s < size), size];

/** Trinet tættest på `span`; uden et ønske vises omegnen. */
export function spanIndex(spans: readonly number[], span = DEFAULT_SPAN): number {
  let best = 0;
  spans.forEach((s, i) => {
    if (Math.abs(Math.log(s / span)) < Math.abs(Math.log(spans[best]! / span))) best = i;
  });
  return best;
}

/** Midten af udsnittet på én akse: følger spilleren, men viser ikke noget uden for zonen. */
export function viewCenter(at: number, span: number, size: number): number {
  const room = Math.max(0, (size - span) / 2);
  return Math.min(Math.max(at, -room), room) + 0;
}

export interface MapView {
  /** Midten af udsnittet i verden. */
  x: number;
  z: number;
  /** Meter på hver led. */
  span: number;
  /** Kortets side i pixels. */
  px: number;
}

export function toMap(view: MapView, x: number, z: number): { left: number; top: number } {
  const k = view.px / view.span;
  return { left: view.px / 2 + (view.x - x) * k, top: view.px / 2 + (view.z - z) * k };
}

export function fromMap(view: MapView, left: number, top: number): { x: number; z: number } {
  const k = view.span / view.px;
  return { x: view.x - (left - view.px / 2) * k, z: view.z - (top - view.px / 2) * k };
}

/** Porte og gruppen bliver stående i kanten, når de er uden for udsnittet, så man kan finde dem. */
const PINNED: ReadonlySet<MapMarker["kind"]> = new Set(["gate", "group"]);

/** Hvor mærket tegnes, eller null, når det er uden for kortet. */
export function placeMarker(view: MapView, m: MapMarker, inset = 7): { left: number; top: number; pinned: boolean } | null {
  const p = toMap(view, m.x, m.z);
  if (p.left >= 0 && p.top >= 0 && p.left <= view.px && p.top <= view.px) return { ...p, pinned: false };
  if (!m.pinned && !PINNED.has(m.kind)) return null;
  // Ind mod midten, til mærket rammer kanten, så retningen passer.
  const half = view.px / 2;
  const dx = p.left - half;
  const dy = p.top - half;
  const k = (half - inset) / Math.max(Math.abs(dx), Math.abs(dy));
  return { left: half + dx * k, top: half + dy * k, pinned: true };
}
