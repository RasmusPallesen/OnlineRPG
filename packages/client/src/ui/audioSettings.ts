import { useSyncExternalStore } from "react";

/** Lydstyrken (0–100) for vejr og andre lyde. Gemmes i browseren. */
const KEY = "onlinerpg.audio.volume";
const DEFAULT = 60;

function load(): number {
  try {
    const v = Number(localStorage.getItem(KEY));
    return localStorage.getItem(KEY) !== null && Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

let volume = load();
const listeners = new Set<() => void>();

export const audioSettings = {
  /** 0–100. */
  getVolume: () => volume,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  setVolume(next: number) {
    volume = Math.min(100, Math.max(0, Math.round(next)));
    try {
      localStorage.setItem(KEY, String(volume));
    } catch {
      /* fuldt eller forbudt lager */
    }
    for (const l of listeners) l();
  },
};

export function useVolume(): number {
  return useSyncExternalStore(audioSettings.subscribe, audioSettings.getVolume);
}
