import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useDrag } from "./useDrag";
import {
  bringToFront,
  clampSize,
  clampWindow,
  fitWindow,
  isFront,
  loadWindow,
  onStackChange,
  saveWindow,
  type WindowPlacement,
} from "./windowPlacement";

interface Props {
  /** Navnet, placeringen huskes under (fx "spellbook" eller "character"). */
  id: string;
  title: ReactNode;
  /** Ekstra klasse til vinduets eget udseende og bredde. */
  className?: string;
  /** Hvor vinduet står første gang; regnes ud fra skærmen, når vinduet åbnes. */
  initial: (screenW: number, screenH: number) => { x: number; y: number };
  /** Bredden, der regnes med, før vinduet er tegnet første gang. */
  width: number;
  onClose: () => void;
  onMouseLeave?: () => void;
  /** Får placeringen, når vinduet åbnes, flyttes eller minimeres. */
  onPlace?: (p: WindowPlacement) => void;
  /** Vinduet hører til HUD'et og ligger altid under de andre vinduer (minimappet). */
  behind?: boolean;
  /** Kan gøres større og mindre i hjørnet, men aldrig mindre end [bredde, højde]. */
  resizable?: readonly [number, number];
  /** Vinduet vokser med sit indhold og skubbes op og ind, så det hele kan ses. Den plads, man selv har valgt, huskes stadig. */
  fit?: boolean;
  children: ReactNode;
}

/**
 * Den fælles ramme om spillets vinduer: titellinje man trækker i, "–"/"▢" og
 * dobbeltklik for at minimere, × for at lukke. Placering og minimering huskes
 * i browseren, og titellinjen holdes altid inden for skærmen. Det sidst rørte
 * vindue lægges øverst. Se afsnit 6.84 i docs/design/06-ui-og-netvaerk.md.
 */
export function GameWindow({ id, title, className, initial, width, onClose, onMouseLeave, onPlace, behind, resizable, fit, children }: Props) {
  const [win, setWin] = useState<WindowPlacement>(() => {
    const at = initial(window.innerWidth, window.innerHeight);
    return loadWindow(id, { ...at, minimized: false });
  });
  const start = useRef(win);
  const panel = useRef<HTMLDivElement>(null);
  const front = useSyncExternalStore(onStackChange, () => isFront(id));
  useEffect(() => saveWindow(id, win), [id, win]);
  // Et vindue, der lige er åbnet, lægges øverst.
  useEffect(() => {
    if (!behind) bringToFront(id);
  }, [id, behind]);
  // Skrumper skærmen, flyttes vinduet med, så titellinjen ikke forsvinder.
  const [, redraw] = useState(0);
  useEffect(() => {
    const onResize = () => redraw((n) => n + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = panel.current;
    if (!fit || !el) return;
    const measure = () => setSize((s) => (s.w === el.offsetWidth && s.h === el.offsetHeight ? s : { w: el.offsetWidth, h: el.offsetHeight }));
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, [fit]);
  const w = panel.current?.offsetWidth ?? width;
  const place = (p: WindowPlacement) => setWin(clampWindow(p, w, window.innerWidth, window.innerHeight));
  const at = clampWindow(win, w, window.innerWidth, window.innerHeight);
  const pos = fit ? { ...at, ...fitWindow(at.x, at.y, size.w || width, size.h, window.innerWidth, window.innerHeight) } : at;
  const { x, y } = pos;
  const drag = useDrag(
    (dx, dy) => place({ ...start.current, x: start.current.x + dx, y: start.current.y + dy }),
    () => (start.current = { ...win, x, y }),
  );
  useEffect(() => onPlace?.({ x, y, minimized: win.minimized }), [onPlace, x, y, win.minimized]);
  const from = useRef({ w: 0, h: 0 });
  const resize = useDrag(
    (dx, dy) => setWin((p) => ({ ...p, x, y, ...clampSize(from.current.w + dx, from.current.h + dy, resizable!, window.innerWidth - x - 8, window.innerHeight - y - 12) })),
    () => (from.current = { w: panel.current!.offsetWidth, h: panel.current!.offsetHeight }),
  );
  const sized = !!resizable && !win.minimized && win.w !== undefined && win.h !== undefined;
  const toggleMin = () => setWin((p) => ({ ...p, minimized: !p.minimized }));

  return (
    <div
      ref={panel}
      className={`panel game-window${className ? ` ${className}` : ""}${win.minimized ? " minimized" : ""}${sized ? " sized" : ""}`}
      style={{ left: pos.x, top: pos.y, zIndex: behind ? 4 : front ? 6 : 5, maxHeight: `calc(100vh - ${fit ? 24 : pos.y + 12}px)`, ...(sized ? { width: win.w, height: win.h, maxWidth: "100vw" } : {}) }}
      onPointerDownCapture={() => !behind && bringToFront(id)}
      onMouseLeave={onMouseLeave}
    >
      <div
        className="window-titlebar"
        onPointerDown={drag}
        onDoubleClick={toggleMin}
        data-tip="Træk for at flytte, dobbeltklik for at minimere"
      >
        <strong className="window-title">{title}</strong>
        <span className="window-buttons" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="close"
            aria-label={win.minimized ? "Fold ud" : "Minimér"}
            data-tip={win.minimized ? "Fold ud" : "Minimér"}
            onClick={toggleMin}
          >
            {win.minimized ? "▢" : "–"}
          </button>
          <button type="button" className="close" aria-label="Luk" onClick={onClose}>
            ×
          </button>
        </span>
      </div>
      {!win.minimized && children}
      {resizable && !win.minimized && <div className="window-resize" onPointerDown={resize} data-tip="Træk for at ændre størrelsen" />}
    </div>
  );
}
