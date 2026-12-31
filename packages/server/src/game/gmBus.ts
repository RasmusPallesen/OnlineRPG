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

/** En spiller, set udefra: kun zone, niveau og plads (aldrig navn). */
export interface PlayerSpot {
  zone: string;
  level: number;
  x: number;
  z: number;
}

/** Zonerne melder hvem der er online, så spilmesteren kan se, hvor stærke spillerne er og hvor de er. */
type Probe = () => PlayerSpot[];
const probes = new Set<Probe>();

export function registerPlayerProbe(probe: Probe): () => void {
  probes.add(probe);
  return () => probes.delete(probe);
}

export function onlineSnapshot(): { count: number; maxLevel: number; avgLevel: number; players: PlayerSpot[] } {
  const players = [...probes].flatMap((p) => p());
  const levels = players.map((p) => p.level);
  const count = levels.length;
  return { count, maxLevel: count ? Math.max(...levels) : 0, avgLevel: count ? levels.reduce((a, b) => a + b, 0) / count : 0, players };
}

/** Et vigtigt monster er faldet. `own`: spilmesterens eget; dem kan den reagere på hurtigere end timeren. */
type KillListener = (name: string, own: boolean) => void;
const killListeners = new Set<KillListener>();

export function onNotableKill(listener: KillListener): () => void {
  killListeners.add(listener);
  return () => killListeners.delete(listener);
}

export function emitNotableKill(name: string, own: boolean) {
  for (const l of killListeners) {
    try {
      l(name, own);
    } catch (e) {
      console.error("[spilmester] kunne ikke tage imod drabet:", e);
    }
  }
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

/** Et kald er fortrudt: zonerne fjerner dets monstre og sender indholdet igen. */
type UndoListener = (event: { spawnIds: string[] }) => void;
const undoListeners = new Set<UndoListener>();

export function onGmUndone(listener: UndoListener): () => void {
  undoListeners.add(listener);
  return () => undoListeners.delete(listener);
}

export function emitGmUndone(event: { spawnIds: string[] }) {
  for (const l of undoListeners) {
    try {
      l(event);
    } catch (e) {
      console.error("[spilmester] en zone kunne ikke fortryde:", e);
    }
  }
}
