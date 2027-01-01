/**
 * Fælles placering for spillets vinduer (evnebog, karakterskema, fraktioner,
 * taske, quests): hvor vinduet står, og om det er minimeret. Huskes i
 * browseren pr. vindue, så hvert vindue åbner der, hvor man sidst lod det.
 */
export interface WindowPlacement {
  x: number;
  y: number;
  minimized: boolean;
  /** Størrelsen, hvis man selv har trukket i hjørnet. Mangler den, bestemmer indholdet. */
  w?: number;
  h?: number;
}

/** Nøglen i localStorage. Evnebogens nøgle er den samme som før, så dens placering bevares. */
export const windowKey = (id: string) => `onlinerpg.${id}.window`;

/** Så meget af vinduet (titellinjen) skal altid kunne ses, så det kan trækkes tilbage. */
const VISIBLE_W = 160;
const VISIBLE_H = 36;

/** Holder titellinjen inden for skærmen, også når vinduet er gemt på en større skærm. */
export function clampWindow(w: WindowPlacement, width: number, screenW: number, screenH: number): WindowPlacement {
  const x = Math.min(Math.max(w.x, VISIBLE_W - width), screenW - VISIBLE_W);
  const y = Math.min(Math.max(w.y, 0), screenH - VISIBLE_H);
  return { ...w, x: Math.round(x), y: Math.round(y) };
}

/** Skubber et vindue op og ind, så hele indholdet kan ses. Er det større end skærmen, står det øverst til venstre. */
export function fitWindow(x: number, y: number, width: number, height: number, screenW: number, screenH: number): { x: number; y: number } {
  return { x: Math.max(12, Math.min(x, screenW - width - 12)), y: Math.max(12, Math.min(y, screenH - height - 12)) };
}

/** Størrelsen, når man trækker i hjørnet: aldrig mindre, end indholdet kan bruges, og aldrig større end skærmen fra vinduets hjørne. */
export function clampSize(w: number, h: number, min: readonly [number, number], roomW: number, roomH: number): { w: number; h: number } {
  return { w: Math.round(Math.max(min[0], Math.min(w, roomW))), h: Math.round(Math.max(min[1], Math.min(h, roomH))) };
}

/** Læser en gemt placering; ved fejl eller intet gemt bruges `fallback`. */
export function parseWindow(raw: string | null, fallback: WindowPlacement): WindowPlacement {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<WindowPlacement>) : null;
    if (v && Number.isFinite(v.x) && Number.isFinite(v.y))
      return { x: v.x as number, y: v.y as number, minimized: v.minimized === true, ...(Number.isFinite(v.w) && Number.isFinite(v.h) ? { w: v.w, h: v.h } : {}) };
  } catch {
    /* ødelagt eller gammel værdi */
  }
  return fallback;
}

export function loadWindow(id: string, fallback: WindowPlacement): WindowPlacement {
  try {
    return parseWindow(localStorage.getItem(windowKey(id)), fallback);
  } catch {
    return fallback;
  }
}

export function saveWindow(id: string, w: WindowPlacement) {
  try {
    localStorage.setItem(windowKey(id), JSON.stringify(w));
  } catch {
    /* privat tilstand eller fuld lagring: så huskes det bare ikke */
  }
}

/**
 * Hvilket vindue der ligger øverst. Det vindue, man sidst rørte, lægges over
 * de andre; tallet stiger bare, så rækkefølgen bevares mellem flere vinduer.
 */
let front = 0;
const order = new Map<string, number>();
const listeners = new Set<() => void>();

export function bringToFront(id: string) {
  if (order.get(id) === front && front > 0) return;
  order.set(id, ++front);
  listeners.forEach((l) => l());
}

/** Vinduets plads i stablen: 0 er nederst blandt de åbne vinduer. */
export function stackRank(id: string): number {
  const mine = order.get(id) ?? 0;
  let rank = 0;
  for (const v of order.values()) if (v < mine) rank++;
  return rank;
}

export function onStackChange(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Er det vinduet, man sidst rørte? */
export const isFront = (id: string) => front > 0 && order.get(id) === front;
