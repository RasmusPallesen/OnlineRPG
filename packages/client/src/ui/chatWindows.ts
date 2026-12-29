import { useSyncExternalStore } from "react";
import {
  defaultWindows,
  newWindow,
  removeWindow,
  sanitizeWindows,
  updateWindow,
  upgradeV1,
  fitWindow,
  LIMITS,
  type ChatWindowSettings,
} from "./chatSettings";

/** Chatvinduernes tilstand. Gemmes i browseren, så opsætningen overlever, at man lukker siden. */
const KEY = "onlinerpg.chatWindows.v2";
/** Før erfaring, bytte, evner og anseelse fik egne filtre. */
const KEY_V1 = "onlinerpg.chatWindows.v1";

const viewport = () => ({ w: window.innerWidth, h: window.innerHeight });

function load(): ChatWindowSettings[] {
  const { w, h } = viewport();
  try {
    const stored = localStorage.getItem(KEY);
    if (stored) return sanitizeWindows(JSON.parse(stored), w, h);
    return sanitizeWindows(upgradeV1(JSON.parse(localStorage.getItem(KEY_V1) ?? "null")), w, h);
  } catch {
    return defaultWindows(w, h);
  }
}

let windows: ChatWindowSettings[] = load();
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function commit(next: ChatWindowSettings[]) {
  windows = next;
  for (const l of listeners) l();
  // Træk og størrelsesændring giver mange opdateringer: gem først, når det er faldet til ro.
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(windows));
    } catch {
      /* fuldt eller forbudt lager: opsætningen gælder så kun, til siden lukkes */
    }
  }, 300);
}

export const chatWindows = {
  get: () => windows,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  update(id: string, patch: Partial<Omit<ChatWindowSettings, "id">>) {
    const { w, h } = viewport();
    commit(updateWindow(windows, id, patch, w, h));
  },
  add(): string | null {
    if (windows.length >= LIMITS.windows) return null;
    const { w, h } = viewport();
    const created = newWindow(windows, w, h);
    commit([...windows, created]);
    return created.id;
  },
  remove(id: string) {
    commit(removeWindow(windows, id));
  },
  reset() {
    const { w, h } = viewport();
    commit(defaultWindows(w, h));
  },
  /** Skærmen er skiftet størrelse: hold vinduerne synlige. */
  refit() {
    const { w, h } = viewport();
    const next = windows.map((win) => fitWindow(win, w, h));
    if (next.some((win, i) => win.x !== windows[i]!.x || win.y !== windows[i]!.y || win.w !== windows[i]!.w || win.h !== windows[i]!.h)) commit(next);
  },
};

export function useChatWindows(): ChatWindowSettings[] {
  return useSyncExternalStore(chatWindows.subscribe, chatWindows.get);
}
