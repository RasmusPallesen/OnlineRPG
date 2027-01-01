import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { MAP_SIZE, ZONES, isZoneId, maxMapSize, trackingRange, type Threat, type ZoneId } from "@onlinerpg/shared";
import type { Game } from "../game";
import { pavingDistance, villagePaving } from "../engine/realisticWorld";
import { questColor, type QuestMarker } from "../engine/CharacterView";
import { GameWindow } from "./GameWindow";
import { MapTiles, pointAt } from "./mapTiles";
import { placeMarker, spanIndex, toMap, viewCenter, zoomSpans, type MapMarker, type MapView } from "./mapView";
import { useUiState } from "./store";
import { useDrag } from "./useDrag";
import type { WindowPlacement } from "./windowPlacement";

/** Kant og luft om kortet i vinduet (kortets egen side er mindst MAP_SIZE). */
const FRAME_WIDTH = 18;
/** Så tæt på hjørnet tæller kortet med, når figurrammerne skal gøre plads. */
const CORNER = 60;
/** Højst så lang tid pr. billede på at male nye felter (ms). */
const PAINT_BUDGET = 5;
/** Kortet tegnes højst så tit (ms). */
const FRAME = 33;

const ZOOM_KEY = "onlinerpg.minimap.zoom";

const SIZE_KEY = "onlinerpg.minimap.size";

function loadSize(): number {
  try {
    return Number(localStorage.getItem(SIZE_KEY)) || MAP_SIZE;
  } catch {
    return MAP_SIZE;
  }
}

/** Kortets side: spillerens ønske, men ikke større, end sporingen og skærmen tillader. */
function fitSize(wish: number, tracking: number | null): number {
  const screen = Math.min(window.innerWidth * 0.45, window.innerHeight - 260);
  return Math.round(Math.max(MAP_SIZE, Math.min(wish, maxMapSize(tracking), screen)));
}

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
  vein: "#c8733a",
};

/** Som farverne på niveauet i målrammen (.lvl-*). */
const THREAT_COLORS: Record<Threat, string> = { red: "#ff5a4a", orange: "#ff9a3a", yellow: "#ffe066", green: "#6fe36a", gray: "#9a9a9a" };
/** Et spor, hvor sporeren endnu ikke kan måle styrken. */
const FAINT = "#cfc3a6";

function describe(m: MapMarker): string {
  if (m.kind === "gate") return m.locked ? `${m.name} (låst)` : m.name;
  if (m.kind === "npc" && m.quest) {
    const line = (word: string, mark: QuestMarker) => (mark === "available" ? [`Har en ${word}`] : mark === "ready" ? [`En ${word} kan afleveres`] : mark ? [`En ${word} i gang`] : []);
    return [m.name, ...line("quest", m.quest.story), ...line("fagquest", m.quest.craft)].join("\n");
  }
  return m.name;
}

function drawMarker(ctx: CanvasRenderingContext2D, m: MapMarker, left: number, top: number) {
  ctx.fillStyle = m.kind === "gate" && m.locked ? "#c0503c" : m.threat ? THREAT_COLORS[m.threat] : m.faint ? FAINT : COLORS[m.kind];
  if (m.color) ctx.fillStyle = m.color;
  if (m.resting) ctx.globalAlpha = 0.4;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.8)";
  ctx.lineWidth = 1;
  if ((m.kind === "npc" && m.quest) || m.kind === "place" || m.kind === "home" || m.kind === "fire" || m.champion) {
    ctx.font = "bold 14px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3;
    if (m.quest) {
      const marks = (["story", "craft"] as const).flatMap((kind) => (m.quest![kind] ? [{ kind, mark: m.quest![kind] }] : []));
      marks.forEach(({ kind, mark }, i) => {
        const x = left + (i - (marks.length - 1) / 2) * 9;
        ctx.fillStyle = questColor(kind, mark);
        ctx.strokeText(mark === "available" ? "!" : "?", x, top);
        ctx.fillText(mark === "available" ? "!" : "?", x, top);
      });
      return;
    }
    const glyph = m.champion ? "★" : m.kind === "place" ? "⚑" : m.kind === "home" ? "⌂" : "♨";
    ctx.strokeText(glyph, left, top);
    ctx.fillText(glyph, left, top);
    return;
  }
  ctx.beginPath();
  if (m.kind === "gate" || m.kind === "vein") {
    // En rude, så porten og åren ikke ligner en figur.
    ctx.moveTo(left, top - 5);
    ctx.lineTo(left + 5, top);
    ctx.lineTo(left, top + 5);
    ctx.lineTo(left - 5, top);
    ctx.closePath();
  } else ctx.arc(left, top, m.kind === "group" ? 4 : m.faint ? 2.5 : 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Hvor langt sporeren mærker fjender: en svag ring, der lyser op lige efter evnen Spor. */
function drawRange(ctx: CanvasRenderingContext2D, left: number, top: number, radius: number, boosted: boolean) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(left, top, radius, 0, Math.PI * 2);
  ctx.setLineDash([4, 5]);
  ctx.lineWidth = 1;
  ctx.strokeStyle = boosted ? "rgba(255, 224, 140, 0.75)" : "rgba(255, 246, 216, 0.3)";
  ctx.stroke();
  ctx.restore();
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
  // Kun sporere (6.159) kan trække kortet større; loftet følger færdigheden.
  useUiState((s) => s.skills);
  useUiState((s) => `${s.self?.level} ${s.self?.spec}`);
  const skill = game.tracking()?.value ?? null;
  const [wish, setWish] = useState(loadSize);
  const [, redraw] = useState(0);
  useEffect(() => {
    const onResize = () => redraw((n) => n + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const px = fitSize(wish, skill);
  const resize = (to: number) => {
    const next = fitSize(to, skill);
    setWish(next);
    try {
      localStorage.setItem(SIZE_KEY, String(next));
    } catch {
      /* som ved zoomet */
    }
  };
  // Står kortet i hjørnet, rykker figurrammerne, gruppen og samtalerne til side for det (se --map-w i styles.css).
  const makeRoom = useCallback((p: WindowPlacement | null) => {
    const corner = p !== null && p.x < CORNER && p.y < CORNER;
    const root = document.documentElement.style;
    root.setProperty("--map-w", corner ? `${p.x + px + FRAME_WIDTH}px` : "0px");
    root.setProperty("--map-h", corner && !p.minimized ? `${p.y + px + 76}px` : "0px");
  }, [px]);
  const visible = open && !!zoneId && isZoneId(zoneId);
  useEffect(() => {
    if (!visible) makeRoom(null);
  }, [visible, makeRoom]);
  useEffect(() => () => makeRoom(null), [makeRoom]);
  if (!visible) return null;
  return (
    <GameWindow id="minimap" title="Kort" className="minimap" initial={() => ({ x: 12, y: 12 })} width={px + FRAME_WIDTH} onClose={() => game.toggleMap(false)} onPlace={makeRoom} behind>
      <MapCanvas key={zoneId} game={game} zoneId={zoneId as ZoneId} px={px} onResize={skill === null ? undefined : resize} />
    </GameWindow>
  );
}

function MapCanvas({ game, zoneId, px, onResize }: { game: Game; zoneId: ZoneId; px: number; onResize?: (to: number) => void }) {
  const size = ZONES[zoneId].size;
  const spans = zoomSpans(size);
  const [index, setIndex] = useState(() => spanIndex(spans, loadZoom()[zoneId]));
  const span = spans[index]!;
  const canvas = useRef<HTMLCanvasElement>(null);
  const readout = useRef<HTMLSpanElement>(null);
  const mouse = useRef<{ left: number; top: number } | null>(null);
  const spanRef = useRef(span);
  spanRef.current = span;
  const pxRef = useRef(px);
  pxRef.current = px;
  const startPx = useRef(px);
  const resizeDrag = useDrag(
    (dx, dy) => onResize?.(startPx.current + Math.max(dx, dy)),
    () => (startPx.current = pxRef.current),
  );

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
      const side = pxRef.current;
      const pixels = Math.round(side * ratio);
      if (el.width !== pixels) el.width = el.height = pixels;
      const view: MapView = { x: viewCenter(me.x, spanRef.current, size), z: viewCenter(me.z, spanRef.current, size), span: spanRef.current, px: side };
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
      const tracking = game.tracking();
      if (tracking) drawRange(ctx, self.left, self.top, (trackingRange(tracking.value, tracking.boosted) / view.span) * side, tracking.boosted);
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
    <div className="minimap-body" style={{ width: px }} onWheel={onWheel}>
      <canvas ref={canvas} style={{ width: px, height: px }} aria-label="Kort over zonen" onPointerMove={onMove} onPointerLeave={() => (mouse.current = null)} />
      {onResize && (
        <div className="minimap-resize" style={{ top: px - 18 }} onPointerDown={resizeDrag} data-tip="Træk for at gøre kortet større eller mindre. Jo bedre du er til at spore, jo større kan det blive." />
      )}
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
