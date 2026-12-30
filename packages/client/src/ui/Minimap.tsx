import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { PLACE_KIND_NAMES, ZONES, isZoneId, type ZoneId } from "@onlinerpg/shared";
import type { Game } from "../game";
import { pavingDistance, villagePaving } from "../engine/realisticWorld";
import { GameWindow } from "./GameWindow";
import { MapTiles, pointAt } from "./mapTiles";
import { placeMarker, spanIndex, toMap, viewCenter, zoomSpans, type MapMarker, type MapView } from "./mapView";
import { useUiState } from "./store";
import type { WindowPlacement } from "./windowPlacement";

/** Kortets side i pixels og hele vinduets bredde (kant og luft med). */
const SIZE = 200;
const WIDTH = SIZE + 18;
/** Så tæt på hjørnet tæller kortet med, når figurrammerne skal gøre plads. */
const CORNER = 60;
/** Højst så lang tid pr. billede på at male nye felter (ms). */
const PAINT_BUDGET = 5;
/** Kortet tegnes højst så tit (ms). */
const FRAME = 33;

const ZOOM_KEY = "onlinerpg.minimap.zoom";

/** Det valgte udsnit i meter huskes pr. zone: man vil se mere af dalen end af krypten. */
function loadZoom(): Partial<Record<ZoneId, number>> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(ZOOM_KEY) ?? "{}");
    return v && typeof v === "object" ? (v as Partial<Record<ZoneId, number>>) : {};
  } catch {
    return {};
  }
}

let painted: { zone: ZoneId; tiles: MapTiles } | null = null;

/** Zonens felter beholdes, når kortet minimeres eller lukkes, så de ikke skal males igen. */
function zoneTiles(zone: ZoneId): MapTiles {
  if (painted?.zone !== zone) {
    const tiles = new MapTiles(ZONES[zone], (layout) => {
      const paths = villagePaving(layout);
      return (x, z) => pavingDistance(x, z, paths);
    });
    painted = { zone, tiles };
  }
  return painted.tiles;
}

const COLORS: Record<MapMarker["kind"], string> = {
  monster: "#e5402f",
  player: "#6fb7ff",
  group: "#63e06a",
  npc: "#ffd84d",
  gate: "#6ec6ff",
  place: "#ffd36b",
  home: "#ffc46b",
  fire: "#ff8f3c",
};

function describe(m: MapMarker): string {
  if (m.kind === "gate") return m.locked ? `${m.name} (låst)` : m.name;
  if (m.kind === "npc" && m.quest) return `${m.name}\n${m.quest === "available" ? "Har en quest" : m.quest === "ready" ? "Quest kan afleveres" : "Quest i gang"}`;
  return m.name;
}

function drawMarker(ctx: CanvasRenderingContext2D, m: MapMarker, left: number, top: number) {
  ctx.fillStyle = m.kind === "gate" && m.locked ? "#c0503c" : COLORS[m.kind];
  ctx.strokeStyle = "rgba(0, 0, 0, 0.8)";
  ctx.lineWidth = 1;
  if ((m.kind === "npc" && m.quest) || m.kind === "place" || m.kind === "home" || m.kind === "fire") {
    ctx.font = "bold 14px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3;
    if (m.quest === "active") ctx.fillStyle = "#b8b8b8";
    const glyph = m.kind === "place" ? "⚑" : m.kind === "home" ? "⌂" : m.kind === "fire" ? "♨" : m.quest === "available" ? "!" : "?";
    ctx.strokeText(glyph, left, top);
    ctx.fillText(glyph, left, top);
    return;
  }
  ctx.beginPath();
  if (m.kind === "gate") {
    // En rude, så porten ikke ligner en figur.
    ctx.moveTo(left, top - 5);
    ctx.lineTo(left + 5, top);
    ctx.lineTo(left, top + 5);
    ctx.lineTo(left - 5, top);
    ctx.closePath();
  } else ctx.arc(left, top, m.kind === "group" ? 4 : 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/** Spilleren: en pil i kameraets retning (0 = nord, op ad kortet). */
function drawSelf(ctx: CanvasRenderingContext2D, left: number, top: number, heading: number) {
  ctx.save();
  ctx.translate(left, top);
  ctx.rotate(heading);
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5.5, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-5.5, 6);
  ctx.closePath();
  ctx.fillStyle = "#fff6d8";
  ctx.strokeStyle = "rgba(0, 0, 0, 0.9)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

/** Minimappet (M): nord er op, og hjulet eller + og − zoomer. Se afsnit 6.121 i docs/design/06-ui-og-netvaerk.md. */
export function Minimap({ game }: { game: Game }) {
  const open = useUiState((s) => s.mapOpen);
  const zoneId = useUiState((s) => s.zoneId);
  // Står kortet i hjørnet, rykker figurrammerne, gruppen og samtalerne til side for det (se --map-w i styles.css).
  const makeRoom = useCallback((p: WindowPlacement | null) => {
    const corner = p !== null && p.x < CORNER && p.y < CORNER;
    const root = document.documentElement.style;
    root.setProperty("--map-w", corner ? `${p.x + WIDTH}px` : "0px");
    root.setProperty("--map-h", corner && !p.minimized ? `${p.y + SIZE + 76}px` : "0px");
  }, []);
  const visible = open && !!zoneId && isZoneId(zoneId);
  useEffect(() => {
    if (!visible) makeRoom(null);
  }, [visible, makeRoom]);
  useEffect(() => () => makeRoom(null), [makeRoom]);
  if (!visible) return null;
  return (
    <GameWindow id="minimap" title="Kort" className="minimap" initial={() => ({ x: 12, y: 12 })} width={WIDTH} onClose={() => game.toggleMap(false)} onPlace={makeRoom} behind>
      <MapCanvas key={zoneId} game={game} zoneId={zoneId as ZoneId} />
    </GameWindow>
  );
}

function MapCanvas({ game, zoneId }: { game: Game; zoneId: ZoneId }) {
  const size = ZONES[zoneId].size;
  const spans = zoomSpans(size);
  const [index, setIndex] = useState(() => spanIndex(spans, loadZoom()[zoneId]));
  const span = spans[index]!;
  const canvas = useRef<HTMLCanvasElement>(null);
  const readout = useRef<HTMLSpanElement>(null);
  const mouse = useRef<{ left: number; top: number } | null>(null);
  const spanRef = useRef(span);
  spanRef.current = span;

  const zoom = (steps: number) => {
    const next = Math.min(Math.max(index + steps, 0), spans.length - 1);
    if (next === index) return;
    setIndex(next);
    try {
      localStorage.setItem(ZOOM_KEY, JSON.stringify({ ...loadZoom(), [zoneId]: spans[next] }));
    } catch {
      /* privat tilstand eller fuld lagring: så huskes det bare ikke */
    }
  };

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const tiles = zoneTiles(zoneId);
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const me = game.compassInfo();
      if (!me || now - last < FRAME) return;
      last = now;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      if (el.width !== SIZE * ratio) el.width = el.height = SIZE * ratio;
      const view: MapView = { x: viewCenter(me.x, spanRef.current, size), z: viewCenter(me.z, spanRef.current, size), span: spanRef.current, px: SIZE };
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      tiles.draw(ctx, view, ratio, PAINT_BUDGET);

      // Det nærmeste mærke under musen giver tooltippen.
      const at = mouse.current;
      let hit: MapMarker | null = null;
      let best = 9;
      for (const m of game.mapMarkers()) {
        const p = placeMarker(view, m);
        if (!p) continue;
        ctx.globalAlpha = p.pinned ? 0.75 : 1;
        drawMarker(ctx, m, p.left, p.top);
        const d = at ? Math.hypot(at.left - p.left, at.top - p.top) : Infinity;
        if (d < best) {
          best = d;
          hit = m;
        }
      }
      ctx.globalAlpha = 1;
      const self = toMap(view, me.x, me.z);
      drawSelf(ctx, self.left, self.top, me.heading);
      if (hit) el.dataset.tip = describe(hit);
      else delete el.dataset.tip;
      const p = at ? pointAt(view, at.left, at.top) : { x: Math.round(me.x), z: Math.round(me.z) };
      const text = `${p.x}, ${p.z}`;
      if (readout.current && readout.current.textContent !== text) readout.current.textContent = text;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [game, zoneId, size]);

  // Et trin ad gangen: en pegeplade sender mange små ryk for hver bevægelse.
  const wheelAt = useRef(0);
  const onWheel = (e: ReactWheelEvent) => {
    if (e.deltaY === 0 || e.timeStamp - wheelAt.current < 120) return;
    wheelAt.current = e.timeStamp;
    zoom(Math.sign(e.deltaY));
  };
  const onMove = (e: ReactPointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    mouse.current = { left: e.clientX - box.left, top: e.clientY - box.top };
  };

  return (
    <div className="minimap-body" onWheel={onWheel}>
      <canvas ref={canvas} style={{ width: SIZE, height: SIZE }} aria-label="Kort over zonen" onPointerMove={onMove} onPointerLeave={() => (mouse.current = null)} />
      <span className="minimap-north">N</span>
      <div className="minimap-read">
        <span ref={readout} data-tip="Din plads i zonen (x, z), eller punktet under musen" />
        <div className="minimap-zoom">
          <button type="button" aria-label="Zoom ind" data-tip="Zoom ind (eller rul med hjulet)" disabled={index === 0} onClick={() => zoom(-1)}>
            +
          </button>
          <button type="button" aria-label="Zoom ud" data-tip="Zoom ud (eller rul med hjulet)" disabled={index === spans.length - 1} onClick={() => zoom(1)}>
            −
          </button>
        </div>
        <span>{span >= 1000 ? `${(span / 1000).toLocaleString("da-DK", { maximumFractionDigits: 1 })} km` : `${span} m`}</span>
      </div>
    </div>
  );
}
