import { useSyncExternalStore } from "react";
import { RENDER_STYLES, isRenderStyle, needsReload, type RenderStyle } from "../engine/paintStyles";

/** Valgt grafikstil. Gemmes i browseren, så valget overlever, at man lukker siden. */
const KEY = "onlinerpg.graphics.style";

function load(): RenderStyle {
  try {
    const stored = localStorage.getItem(KEY);
    return stored && isRenderStyle(stored) ? stored : "standard";
  } catch {
    return "standard";
  }
}

let style: RenderStyle = load();
const listeners = new Set<() => void>();

export const graphicsSettings = {
  getStyle: () => style,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  setStyle(next: RenderStyle) {
    if (next === style) return;
    const reload = needsReload(style, next);
    style = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* fuldt eller forbudt lager: valget gælder så kun, til siden lukkes */
    }
    // Andre modeller og et andet terræn: siden indlæses igen (man kommer tilbage til figurvalget).
    if (reload) location.reload();
    else for (const l of listeners) l();
  },
  /** Skifter til den næste stil i rækken (genvejstast). */
  cycle() {
    const i = RENDER_STYLES.findIndex((s) => s.id === style);
    graphicsSettings.setStyle(RENDER_STYLES[(i + 1) % RENDER_STYLES.length]!.id);
  },
};

/** Den stil, siden blev indlæst med (modeller og terræn følger den, indtil siden indlæses igen). */
export const LOADED_STYLE: RenderStyle = style;
export const isRealistic = () => LOADED_STYLE === "realistic";

export function useRenderStyle(): RenderStyle {
  return useSyncExternalStore(graphicsSettings.subscribe, graphicsSettings.getStyle);
}
