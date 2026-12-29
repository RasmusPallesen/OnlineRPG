import { useSyncExternalStore } from "react";

/** Lydstyrkerne (0–100): "sound" er vejret, naturen og stedets lyde, "steps" er fodtrin, "combat" er kampen, "music" er musikken. Gemmes i browseren. */
export type AudioChannel = "sound" | "steps" | "combat" | "music";

const CHANNELS: Record<AudioChannel, { key: string; start: number }> = {
  sound: { key: "onlinerpg.audio.volume", start: 60 },
  steps: { key: "onlinerpg.audio.steps", start: 50 },
  combat: { key: "onlinerpg.audio.combat", start: 60 },
  music: { key: "onlinerpg.audio.music", start: 50 },
};

const clamp = (v: number) => Math.min(100, Math.max(0, Math.round(v)));

function load({ key, start }: { key: string; start: number }): number {
  try {
    const saved = localStorage.getItem(key);
    return saved !== null && Number.isFinite(Number(saved)) ? clamp(Number(saved)) : start;
  } catch {
    return start;
  }
}

const volumes: Record<AudioChannel, number> = { sound: load(CHANNELS.sound), steps: load(CHANNELS.steps), combat: load(CHANNELS.combat), music: load(CHANNELS.music) };
const listeners = new Set<() => void>();

export const audioSettings = {
  /** 0–100. */
  getVolume: (channel: AudioChannel = "sound") => volumes[channel],
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  setVolume(next: number, channel: AudioChannel = "sound") {
    volumes[channel] = clamp(next);
    try {
      localStorage.setItem(CHANNELS[channel].key, String(volumes[channel]));
    } catch {
      /* fuldt eller forbudt lager */
    }
    for (const l of listeners) l();
  },
};

export function useVolume(channel: AudioChannel = "sound"): number {
  return useSyncExternalStore(audioSettings.subscribe, () => audioSettings.getVolume(channel));
}
