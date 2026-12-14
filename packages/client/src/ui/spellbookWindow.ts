/** Evnebogens placering og om den er minimeret; huskes i browseren. */
export interface SpellbookWindow {
  x: number;
  y: number;
  minimized: boolean;
}

const KEY = "onlinerpg.spellbook.window";
export const DEFAULT_SPELLBOOK_WINDOW: SpellbookWindow = { x: 12, y: 100, minimized: false };

/** Så meget af vinduet (titellinjen) skal altid kunne ses, så det kan trækkes tilbage. */
const VISIBLE_W = 160;
const VISIBLE_H = 36;

/** Holder titellinjen inden for skærmen, også når vinduet er gemt på en større skærm. */
export function clampWindow(w: SpellbookWindow, width: number, screenW: number, screenH: number): SpellbookWindow {
  const x = Math.min(Math.max(w.x, VISIBLE_W - width), screenW - VISIBLE_W);
  const y = Math.min(Math.max(w.y, 0), screenH - VISIBLE_H);
  return { ...w, x: Math.round(x), y: Math.round(y) };
}

export function parseSpellbookWindow(raw: string | null): SpellbookWindow {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<SpellbookWindow>) : null;
    if (v && Number.isFinite(v.x) && Number.isFinite(v.y))
      return { x: v.x as number, y: v.y as number, minimized: v.minimized === true };
  } catch {
    /* ødelagt eller gammel værdi */
  }
  return DEFAULT_SPELLBOOK_WINDOW;
}

export function loadSpellbookWindow(): SpellbookWindow {
  try {
    return parseSpellbookWindow(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_SPELLBOOK_WINDOW;
  }
}

export function saveSpellbookWindow(w: SpellbookWindow) {
  try {
    localStorage.setItem(KEY, JSON.stringify(w));
  } catch {
    /* privat tilstand eller fuld lagring: så huskes det bare ikke */
  }
}
