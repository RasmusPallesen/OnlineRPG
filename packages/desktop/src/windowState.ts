export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowState {
  /** Vinduets plads, når det ikke er i fuld skærm. Mangler ved første start. */
  bounds?: Rect;
  maximized: boolean;
  fullscreen: boolean;
}

export const MIN_WIDTH = 960;
export const MIN_HEIGHT = 600;
/** Så meget af vinduet skal kunne ses på en skærm, for at pladsen bruges igen. */
const VISIBLE = 100;

const FIRST: WindowState = { maximized: true, fullscreen: false };

/** Læser den gemte plads. Er filen ødelagt, eller er skærmen taget fra, begyndes der forfra med et synligt vindue. */
export function parseState(text: string | null, screens: readonly Rect[]): WindowState {
  let raw: unknown;
  try {
    raw = JSON.parse(text ?? "null");
  } catch {
    return FIRST;
  }
  if (!raw || typeof raw !== "object") return FIRST;
  const { bounds, maximized, fullscreen } = raw as Partial<Record<keyof WindowState, unknown>>;
  const state: WindowState = { maximized: maximized === true, fullscreen: fullscreen === true };
  if (isRect(bounds) && screens.some((s) => overlap(bounds, s))) {
    const { x, y } = bounds;
    state.bounds = { x, y, width: Math.max(MIN_WIDTH, bounds.width), height: Math.max(MIN_HEIGHT, bounds.height) };
  }
  return state;
}

function isRect(v: unknown): v is Rect {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return [r.x, r.y, r.width, r.height].every(Number.isFinite);
}

function overlap(a: Rect, b: Rect): boolean {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w >= VISIBLE && h >= VISIBLE;
}
