import type { ActiveEvent, GeneratedContent } from "@onlinerpg/shared";

/** Hvad spilmesteren netop har gjort, til zonerne (nyheder, nye pladser og indhold til klienterne). */
export interface GmApplied {
  news: string[];
  content: GeneratedContent;
  /** Begivenheder, der netop er begyndt. */
  events?: ActiveEvent[];
  /** Er noget, der allerede fandtes, blevet justeret (så klienterne skal have indholdet igen)? */
  tweaked?: boolean;
}

type Listener = (event: GmApplied) => void;
const listeners = new Set<Listener>();

/** Tilmelder en zone; returnerer en funktion, der afmelder den igen. */
export function onGmApplied(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitGmApplied(event: GmApplied) {
  for (const l of listeners) {
    try {
      l(event);
    } catch (e) {
      console.error("[spilmester] en zone kunne ikke tage imod ændringerne:", e);
    }
  }
}

/** Zonerne melder hvem der er online (kun niveauer), så spilmesteren kan se, hvor stærke spillerne er. */
type Probe = () => number[];
const probes = new Set<Probe>();

export function registerPlayerProbe(probe: Probe): () => void {
  probes.add(probe);
  return () => probes.delete(probe);
}

export function onlineSnapshot(): { count: number; maxLevel: number; avgLevel: number } {
  const levels = [...probes].flatMap((p) => p());
  const count = levels.length;
  return { count, maxLevel: count ? Math.max(...levels) : 0, avgLevel: count ? levels.reduce((a, b) => a + b, 0) / count : 0 };
}

/** En begivenhed er slut (tiden er gået): zonerne fjerner dens monstre og siger det til spillerne. */
type EndListener = (event: ActiveEvent) => void;
const endListeners = new Set<EndListener>();

export function onGmEventEnded(listener: EndListener): () => void {
  endListeners.add(listener);
  return () => endListeners.delete(listener);
}

export function emitGmEventEnded(event: ActiveEvent) {
  for (const l of endListeners) {
    try {
      l(event);
    } catch (e) {
      console.error("[spilmester] en zone kunne ikke afslutte begivenheden:", e);
    }
  }
}
