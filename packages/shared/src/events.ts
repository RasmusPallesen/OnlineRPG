/**
 * Begivenheder med varighed: noget spilmesteren sætter i gang i en bestemt tid (10-120 minutter), fx en
 * belejring. Mens den varer, kan den sætte en bølge af monstre ud på et sted og give lidt ekstra erfaring
 * og guld ved drab i zonen. Alt er begrænset (se konstanterne), og begivenheden slutter af sig selv.
 */
import { isZoneId, type ZoneId } from "./world/zones";
import type { SpawnRow } from "./world/spawns";

export const EVENT_MIN_MINUTES = 10;
export const EVENT_MAX_MINUTES = 120;
/** Højst så mange begivenheder kører samtidig. */
export const EVENT_MAX_ACTIVE = 2;
/** Mest ekstra erfaring/guld (0,5 = +50 %) fra én begivenhed. */
export const EVENT_MAX_BONUS = 0.5;
/** Mest ekstra erfaring/guld i alt i en zone, hvis flere kører. */
export const EVENT_MAX_TOTAL_BONUS = 0.75;
export const EVENT_MAX_WAVE = 6;

/** En begivenhed, som spilmesteren foreslår (uden tidspunkter). */
export interface WorldEvent {
  id: string;
  name: string;
  description: string;
  zone: ZoneId;
  /** Stedet (verdenskoordinater i zonen). */
  x: number;
  z: number;
  minutes: number;
  /** Ekstra erfaring ved drab i zonen (0..EVENT_MAX_BONUS). */
  xpBonus: number;
  /** Ekstra guld fra drab i zonen (0..EVENT_MAX_BONUS). */
  goldBonus: number;
  /** Teksterne spillerne ser, når den begynder og slutter. */
  startNews: string;
  endNews: string;
  /** Bølgen af monstre, der står på stedet, så længe den varer (genopstår efter 60 s), eller null. */
  spawn: SpawnRow | null;
  /** En fast, lokal begivenhed (Floddals, 6.139): kun zonen selv hører om den, og den skrives ikke i verdensdagbogen. */
  routine?: boolean;
}

/** En begivenhed, der kører (med sit tidsrum i ms siden 1970). */
export interface ActiveEvent extends WorldEvent {
  startsAt: number;
  endsAt: number;
}

/** Det spillerne ser af en begivenhed (ikke stedets koordinater). */
export interface EventPublic {
  id: string;
  name: string;
  description: string;
  zone: ZoneId;
  /** Sekunder tilbage, da oversigten blev sendt. */
  left: number;
  xpBonus: number;
  goldBonus: number;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** Læser gemte begivenheder og kasserer det, der ikke er i orden. */
export function sanitizeEvents(raw: unknown): ActiveEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: ActiveEvent[] = [];
  for (const e of raw.slice(0, EVENT_MAX_ACTIVE)) {
    const o = e as Record<string, unknown> | null;
    if (!o || typeof o.id !== "string" || !isZoneId(o.zone) || !finite(o.startsAt) || !finite(o.endsAt) || !finite(o.x) || !finite(o.z)) continue;
    const spawn = o.spawn as SpawnRow | null | undefined;
    out.push({
      id: o.id,
      name: str(o.name, 60),
      description: str(o.description, 300),
      zone: o.zone,
      x: o.x,
      z: o.z,
      minutes: finite(o.minutes) ? o.minutes : 0,
      xpBonus: finite(o.xpBonus) ? Math.min(EVENT_MAX_BONUS, Math.max(0, o.xpBonus)) : 0,
      goldBonus: finite(o.goldBonus) ? Math.min(EVENT_MAX_BONUS, Math.max(0, o.goldBonus)) : 0,
      startNews: str(o.startNews, 200),
      endNews: str(o.endNews, 200),
      spawn: spawn && typeof spawn === "object" && typeof spawn.id === "string" && Array.isArray(spawn.members) ? spawn : null,
      startsAt: o.startsAt,
      endsAt: o.endsAt,
      ...(o.routine === true ? { routine: true } : {}),
    });
  }
  return out;
}

/** Faktorer for erfaring og guld i en zone lige nu (1 = ingen ændring). */
export function eventModifiers(events: readonly ActiveEvent[], zone: string, now: number): { xp: number; gold: number } {
  let xp = 0;
  let gold = 0;
  for (const e of events) {
    if (e.zone !== zone || now >= e.endsAt) continue;
    xp += e.xpBonus;
    gold += e.goldBonus;
  }
  return { xp: 1 + Math.min(EVENT_MAX_TOTAL_BONUS, xp), gold: 1 + Math.min(EVENT_MAX_TOTAL_BONUS, gold) };
}

/** Begivenhederne, som spillerne ser. */
export function publicEvents(events: readonly ActiveEvent[], now: number): EventPublic[] {
  return events
    .filter((e) => now < e.endsAt)
    .map((e) => ({ id: e.id, name: e.name, description: e.description, zone: e.zone, left: Math.round((e.endsAt - now) / 1000), xpBonus: e.xpBonus, goldBonus: e.goldBonus }));
}
