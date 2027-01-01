import { useSyncExternalStore } from "react";
import { RENDER_STYLES, isRenderStyle, needsReload, type RenderStyle } from "../engine/paintStyles";
import { isQuality, type Quality } from "../engine/quality";
import { VIEW, isViewDistance, type ViewDistance, type ViewProfile } from "../engine/viewDistance";

/** Valgt grafikstil. Gemmes i browseren, så valget overlever, at man lukker siden. */
const KEY = "onlinerpg.graphics.style";
const QUALITY_KEY = "onlinerpg.graphics.quality";
const VIEW_KEY = "onlinerpg.graphics.view";

function load(): RenderStyle {
  try {
    const stored = localStorage.getItem(KEY);
    return stored && isRenderStyle(stored) ? stored : "standard";
  } catch {
    return "standard";
  }
}

function loadQuality(): Quality {
  try {
    const stored = localStorage.getItem(QUALITY_KEY);
    return isQuality(stored) ? stored : "high";
  } catch {
    return "high";
  }
}

function loadView(): ViewDistance {
  try {
    const stored = localStorage.getItem(VIEW_KEY);
    return isViewDistance(stored) ? stored : "long";
  } catch {
    return "long";
  }
}

let style: RenderStyle = load();
let quality: Quality = loadQuality();
let view: ViewDistance = loadView();
const listeners = new Set<() => void>();

export const graphicsSettings = {
  getStyle: () => style,
  getQuality: () => quality,
  getView: () => view,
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
  /** Kvaliteten skifter med det samme; siden skal ikke indlæses igen. */
  setQuality(next: Quality) {
    if (next === quality) return;
    quality = next;
    try {
      localStorage.setItem(QUALITY_KEY, next);
    } catch {
      /* som ovenfor: valget gælder, til siden lukkes */
    }
    for (const l of listeners) l();
  },
  /** Synsafstanden skifter også med det samme. */
  setView(next: ViewDistance) {
    if (next === view) return;
    view = next;
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      /* som ovenfor: valget gælder, til siden lukkes */
    }
    for (const l of listeners) l();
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

/** Afstandene, der gælder lige nu. */
export const viewProfile = (): ViewProfile => VIEW[view];

export function useViewDistance(): ViewDistance {
  return useSyncExternalStore(graphicsSettings.subscribe, graphicsSettings.getView);
}

export function useRenderStyle(): RenderStyle {
  return useSyncExternalStore(graphicsSettings.subscribe, graphicsSettings.getStyle);
}

export function useQuality(): Quality {
  return useSyncExternalStore(graphicsSettings.subscribe, graphicsSettings.getQuality);
}
