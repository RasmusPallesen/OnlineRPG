import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useDrag } from "./useDrag";
import {
  bringToFront,
  clampWindow,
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
  children: ReactNode;
}

/**
 * Den fælles ramme om spillets vinduer: titellinje man trækker i, "–"/"▢" og
 * dobbeltklik for at minimere, × for at lukke. Placering og minimering huskes
 * i browseren, og titellinjen holdes altid inden for skærmen. Det sidst rørte
 * vindue lægges øverst. Se afsnit 6.84 i docs/design/06-ui-og-netvaerk.md.
 */
export function GameWindow({ id, title, className, initial, width, onClose, onMouseLeave, onPlace, behind, children }: Props) {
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
  const w = panel.current?.offsetWidth ?? width;
  const place = (p: WindowPlacement) => setWin(clampWindow(p, w, window.innerWidth, window.innerHeight));
  const drag = useDrag(
    (dx, dy) => place({ ...start.current, x: start.current.x + dx, y: start.current.y + dy }),
    () => (start.current = win),
  );
  const pos = clampWindow(win, w, window.innerWidth, window.innerHeight);
  const { x, y } = pos;
  useEffect(() => onPlace?.({ x, y, minimized: win.minimized }), [onPlace, x, y, win.minimized]);
  const toggleMin = () => setWin((p) => ({ ...p, minimized: !p.minimized }));

  return (
    <div
      ref={panel}
      className={`panel game-window${className ? ` ${className}` : ""}${win.minimized ? " minimized" : ""}`}
      style={{ left: pos.x, top: pos.y, zIndex: behind ? 4 : front ? 6 : 5, maxHeight: `calc(100vh - ${pos.y + 12}px)` }}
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
    </div>
  );
}
