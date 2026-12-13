import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { CHAT_MAX_LENGTH } from "@onlinerpg/shared";
import { useUiState, type ChatLine } from "./store";
import {
  CHAT_CATEGORIES,
  DEFAULT_CATEGORY_COLOR,
  LIMITS,
  categoryOf,
  colorFor,
  formatTime,
  isHexColor,
  type ChatCategory,
  type ChatWindowSettings,
} from "./chatSettings";
import { chatWindows, useChatWindows } from "./chatWindows";

/** Skrivefelterne, så Enter og "/" kan åbne det rigtige. */
const inputs = new Map<string, HTMLInputElement>();
/** De sidst sendte linjer (nyeste sidst); pil op/ned i skrivefeltet bladrer i dem. Deles af alle vinduer. */
const sentHistory: string[] = [];
const HISTORY_MAX = 50;
/** Det vindue, man sidst skrev i (eller klikkede i): Enter åbner dets felt, hvis det har et. */
let activeId: string | null = null;

function Line({ line, me, win }: { line: ChatLine; me: string | null; win: ChatWindowSettings }) {
  const category = categoryOf(line);
  const style: CSSProperties = { color: colorFor(win, category) };
  const time = win.timestamps ? <span className="chat-time">{formatTime(line.at)} </span> : null;
  if (line.channel === "combat") {
    return (
      <div style={style}>
        {time}
        {line.text}
      </div>
    );
  }
  if (line.channel === "tell") {
    const sent = line.from === me;
    return (
      <div style={style}>
        {time}
        <span className="chat-from">{sent ? `Til ${line.to}` : `${line.from} hvisker`}:</span> {line.text}
      </div>
    );
  }
  if (line.channel === "group") {
    return (
      <div style={style}>
        {time}[Gruppe] <span className="chat-from">{line.from}:</span> {line.text}
      </div>
    );
  }
  if (line.from === null) {
    return (
      <div className="chat-system" style={style}>
        {time}
        {line.text}
      </div>
    );
  }
  return (
    <div style={style}>
      {time}
      <span className="chat-from">{line.from}:</span> {line.text}
    </div>
  );
}

/** Træk i et handtag: kalder `onMove` med hvor langt musen er flyttet siden start. */
function useDrag(onMove: (dx: number, dy: number) => void, onStart: () => void) {
  return (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onStart();
    const startX = e.clientX;
    const startY = e.clientY;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => onMove(ev.clientX - startX, ev.clientY - startY);
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  };
}

function Settings({ win, canRemove, onClose }: { win: ChatWindowSettings; canRemove: boolean; onClose: () => void }) {
  const set = (patch: Partial<Omit<ChatWindowSettings, "id">>) => chatWindows.update(win.id, patch);
  // Panelet holdes inden for skærmen, også når vinduet står nederst eller yderst til højre.
  const left = Math.max(8, Math.min(win.x, window.innerWidth - 338));
  const top = Math.max(8, Math.min(win.y + 28, window.innerHeight - 480));
  const toggle = (id: ChatCategory) =>
    set({ categories: win.categories.includes(id) ? win.categories.filter((c) => c !== id) : [...win.categories, id] });
  const setColor = (id: ChatCategory, color: string | null) => {
    const colors = { ...win.colors };
    if (color && isHexColor(color)) colors[id] = color;
    else delete colors[id];
    set({ colors });
  };
  return (
    <div className="chat-settings" style={{ left: left, top: top }} onPointerDown={(e) => e.stopPropagation()}>
      <label className="cs-row">
        <span>Navn</span>
        <input type="text" value={win.name} maxLength={LIMITS.name} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <label className="cs-row">
        <span>Skriftstørrelse</span>
        <input type="range" min={LIMITS.minFont} max={LIMITS.maxFont} value={win.fontSize} onChange={(e) => set({ fontSize: Number(e.target.value) })} />
        <output>{win.fontSize}px</output>
      </label>
      <label className="cs-row">
        <span>Tekstfarve</span>
        <input type="color" value={win.textColor ?? DEFAULT_CATEGORY_COLOR.say} onChange={(e) => set({ textColor: e.target.value })} />
        <button type="button" disabled={win.textColor === null} onClick={() => set({ textColor: null })}>
          Standard
        </button>
      </label>
      <label className="cs-row">
        <span>Baggrund</span>
        <input type="range" min={0} max={100} value={Math.round(win.background * 100)} onChange={(e) => set({ background: Number(e.target.value) / 100 })} />
        <output>{Math.round(win.background * 100)}%</output>
      </label>
      <div className="cs-row cs-checks">
        <label>
          <input type="checkbox" checked={win.timestamps} onChange={(e) => set({ timestamps: e.target.checked })} /> Klokkeslæt
        </label>
        <label>
          <input type="checkbox" checked={win.input} onChange={(e) => set({ input: e.target.checked })} /> Skrivefelt
        </label>
      </div>
      <div className="cs-title">Vis i dette vindue</div>
      {CHAT_CATEGORIES.map((c) => (
        <div className="cs-row cs-category" key={c.id}>
          <label>
            <input type="checkbox" checked={win.categories.includes(c.id)} onChange={() => toggle(c.id)} /> {c.label}
          </label>
          <input
            type="color"
            data-tip="Farve"
            value={win.colors[c.id] ?? (c.id === "say" ? (win.textColor ?? c.color) : c.color)}
            onChange={(e) => setColor(c.id, e.target.value)}
          />
          <button type="button" disabled={!win.colors[c.id]} data-tip="Brug standardfarven" onClick={() => setColor(c.id, null)}>
            ↺
          </button>
        </div>
      ))}
      <div className="cs-buttons">
        <button type="button" onClick={() => chatWindows.add()}>
          Nyt vindue
        </button>
        <button type="button" disabled={!canRemove} onClick={() => chatWindows.remove(win.id)}>
          Slet dette
        </button>
        <button type="button" onClick={() => chatWindows.reset()} data-tip="Tilbage til Chat og Kamp">
          Nulstil alle
        </button>
        <button type="button" onClick={onClose}>
          Luk
        </button>
      </div>
    </div>
  );
}

function ChatWindow({ win, count, onSend }: { win: ChatWindowSettings; count: number; onSend: (text: string) => void }) {
  const lines = useUiState((s) => s.chat);
  const me = useUiState((s) => s.playerName);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [behind, setBehind] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  /** Hvor man er i historikken (-1 = det, man selv skriver) og det, man var ved at skrive. */
  const historyAt = useRef(-1);
  const draft = useRef("");
  const logRef = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const start = useRef({ x: 0, y: 0, w: 0, h: 0 });

  const visible = lines.filter((l) => win.categories.includes(categoryOf(l)));

  useEffect(() => {
    const el = inputRef.current;
    if (el) inputs.set(win.id, el);
    return () => {
      if (inputs.get(win.id) === el) inputs.delete(win.id);
    };
  }, [win.id, win.input]);

  // Følg med nederst, men kun hvis man ikke har scrollet op for at læse noget.
  useEffect(() => {
    const el = logRef.current;
    if (!el) return;
    if (stuck.current) el.scrollTo({ top: el.scrollHeight });
    else setBehind(true);
  }, [visible.length, win.fontSize, win.h]);

  const onScroll = () => {
    const el = logRef.current;
    if (!el) return;
    stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
    if (stuck.current) setBehind(false);
  };

  const drag = useDrag(
    (dx, dy) => chatWindows.update(win.id, { x: start.current.x + dx, y: start.current.y + dy }),
    () => (start.current = { x: win.x, y: win.y, w: win.w, h: win.h }),
  );
  const resize = useDrag(
    (dx, dy) => chatWindows.update(win.id, { w: start.current.w + dx, h: start.current.h + dy }),
    () => (start.current = { x: win.x, y: win.y, w: win.w, h: win.h }),
  );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) {
      onSend(text);
      if (sentHistory[sentHistory.length - 1] !== text) sentHistory.push(text);
      if (sentHistory.length > HISTORY_MAX) sentHistory.shift();
    }
    historyAt.current = -1;
    setText("");
    inputRef.current?.blur();
  };

  const style: CSSProperties = {
    left: win.x,
    top: win.y,
    width: win.w,
    height: win.h,
    fontSize: win.fontSize,
    background: `rgba(20, 16, 12, ${win.background})`,
    borderColor: win.background < 0.15 ? "transparent" : undefined,
  };
  return (
    <div className="panel chat-window" style={style} onPointerDown={() => (activeId = win.id)}>
      <div className="chat-titlebar" onPointerDown={drag} onDoubleClick={() => setOpen((o) => !o)} data-tip="Træk for at flytte, dobbeltklik for indstillinger">
        <span className="chat-name">{win.name}</span>
        <span className="chat-bar-buttons" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" data-tip="Nyt chatvindue" disabled={count >= LIMITS.windows} onClick={() => chatWindows.add()}>
            +
          </button>
          <button type="button" data-tip="Indstillinger" className={open ? "active" : ""} onClick={() => setOpen((o) => !o)}>
            ⚙
          </button>
        </span>
      </div>
      {open && <Settings win={win} canRemove={count > 1} onClose={() => setOpen(false)} />}
      <div className="chat-log" ref={logRef} onScroll={onScroll}>
        {visible.length === 0 && (
          <div className="muted">{win.input ? "Tryk Enter for at skrive. /hjælp viser kommandoer." : "Her står de linjer, du har valgt (⚙)."}</div>
        )}
        {visible.map((l) => (
          <Line key={l.id} line={l} me={me} win={win} />
        ))}
      </div>
      {behind && (
        <button
          type="button"
          className="chat-newlines"
          onClick={() => {
            stuck.current = true;
            setBehind(false);
            logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
          }}
        >
          ▼ Nye linjer
        </button>
      )}
      {win.input && (
        <form onSubmit={submit}>
          <input
            ref={inputRef}
            value={text}
            maxLength={CHAT_MAX_LENGTH}
            placeholder="Skriv til zonen (/t privat, /g gruppe)…"
            onFocus={() => (activeId = win.id)}
            onChange={(e) => {
              historyAt.current = -1;
              setText(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                historyAt.current = -1;
                setText("");
                inputRef.current?.blur();
              } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && sentHistory.length > 0) {
                e.preventDefault();
                const at = historyAt.current;
                if (e.key === "ArrowUp") {
                  if (at === -1) draft.current = text;
                  historyAt.current = at === -1 ? sentHistory.length - 1 : Math.max(0, at - 1);
                } else {
                  if (at === -1) return;
                  historyAt.current = at + 1 >= sentHistory.length ? -1 : at + 1;
                }
                setText(historyAt.current === -1 ? draft.current : sentHistory[historyAt.current]!);
              }
            }}
          />
        </form>
      )}
      <div className="chat-resize" onPointerDown={resize} data-tip="Træk for at ændre størrelsen" />
    </div>
  );
}

/**
 * Chatvinduer. Man kan have flere (op til seks), flytte dem, ændre størrelse,
 * give dem navn, vælge skriftstørrelse og farver og bestemme, hvilke slags
 * linjer hvert vindue viser (tale, privat, gruppe, system og kampens forskellige
 * linjer). Opsætningen gemmes i browseren. Enter åbner skrivefeltet (i det
 * vindue, man sidst brugte), "/" åbner det med en skråstreg, Escape lukker.
 */
export function Chat({ onSend }: { onSend: (text: string) => void }) {
  const windows = useChatWindows();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== "/") return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      const target = (activeId && windows.find((w) => w.id === activeId && w.input)) ?? windows.find((w) => w.input);
      const input = target ? inputs.get(target.id) : undefined;
      if (!input) return;
      e.preventDefault();
      // "/" åbner feltet med en skråstreg, så man kan skrive en kommando med det samme.
      if (e.key === "/") {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
        set?.call(input, "/");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      input.focus();
    };
    const onResize = () => chatWindows.refit();
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [windows]);

  return (
    <>
      {windows.map((w) => (
        <ChatWindow key={w.id} win={w} count={windows.length} onSend={onSend} />
      ))}
    </>
  );
}
