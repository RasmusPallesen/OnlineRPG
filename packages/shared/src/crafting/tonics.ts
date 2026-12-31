import { ITEMS, NO_STATS, isItemId, type ItemId, type ItemStats } from "../items/items";
import type { MadeQuality } from "./made";

/** Mad og bryg, der virker et stykke tid (6.162). Én ret og én bryg ad gangen; de følger figuren gennem portene og ligger i `skills`. */
export const TONIC_SLOTS = ["food", "brew"] as const;
export type TonicSlot = (typeof TONIC_SLOTS)[number];
export interface Tonic {
  id: ItemId;
  q: MadeQuality;
  /** Hvornår (ms) den hører op. */
  until: number;
}
export type Tonics = Partial<Record<TonicSlot, Tonic>>;

export const TONIC_QUALITY = [0.75, 1, 1.25, 1.5] as const;
export const tonicActive = (t: Tonic | undefined, now: number): t is Tonic => !!t && t.until > now;

/** Tallene, en ret eller en bryg giver i den kvalitet. */
export function tonicStats(id: ItemId, q: MadeQuality): Partial<ItemStats> {
  const out: Partial<ItemStats> = {};
  for (const [k, v] of Object.entries(ITEMS[id]?.tonic?.stats ?? {}) as [keyof ItemStats, number][]) out[k] = Math.max(1, Math.round(v * TONIC_QUALITY[q]));
  return out;
}

/** Udstyrets tal plus det, man har spist og drukket. */
export function withTonics(stats: ItemStats, tonics: Tonics | undefined, now: number): ItemStats {
  if (!tonics) return stats;
  const out = { ...NO_STATS, ...stats };
  for (const slot of TONIC_SLOTS) {
    const t = tonics[slot];
    if (tonicActive(t, now)) for (const [k, v] of Object.entries(tonicStats(t.id, t.q)) as [keyof ItemStats, number][]) out[k] += v;
  }
  return out;
}

export function sanitizeTonics(raw: unknown): Tonics | undefined {
  const out: Tonics = {};
  for (const slot of TONIC_SLOTS) {
    const t = (raw as Record<string, unknown> | null | undefined)?.[slot] as Partial<Tonic> | undefined;
    if (!t || !isItemId(t.id) || ITEMS[t.id]!.tonic?.slot !== slot || typeof t.until !== "number" || !Number.isFinite(t.until)) continue;
    out[slot] = { id: t.id, q: (Number.isInteger(t.q) ? Math.min(3, Math.max(0, t.q!)) : 1) as MadeQuality, until: t.until };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
