import { useEffect, useRef, useState, type FormEvent } from "react";
import { CHAT_MAX_LENGTH } from "@onlinerpg/shared";
import { useUiState, type ChatLine } from "./store";

type Tab = "chat" | "combat";

/** Hvilke linjer hører til hvilken fane: kamp-loggen er adskilt fra den øvrige chat. */
const inTab = (line: ChatLine, tab: Tab) => (tab === "combat") === (line.channel === "combat");

function Line({ line, me }: { line: ChatLine; me: string | null }) {
  if (line.channel === "combat") return <div className={`combat-line combat-${line.tone ?? "info"}`}>{line.text}</div>;
  if (line.channel === "tell") {
    const sent = line.from === me;
    return (
      <div className="chat-tell">
        <span className="chat-from">{sent ? `Til ${line.to}` : `${line.from} hvisker`}:</span> {line.text}
      </div>
    );
  }
  if (line.channel === "group") {
    return (
      <div className="chat-group">
        [Gruppe] <span className="chat-from">{line.from}:</span> {line.text}
      </div>
    );
  }
  if (line.from === null) return <div className="chat-system">{line.text}</div>;
  return (
    <div>
      <span className="chat-from">{line.from}:</span> {line.text}
    </div>
  );
}

/**
 * Chat med to faner: "Chat" (zonen, private beskeder, gruppen og systembeskeder)
 * og "Kamp" (kamp-loggen). Enter åbner feltet, Enter sender, Escape lukker.
 * Kommandoer: /t navn tekst, /r tekst, /g tekst, /invite, /hjælp.
 */
export function Chat({ onSend }: { onSend: (text: string) => void }) {
  const lines = useUiState((s) => s.chat);
  const me = useUiState((s) => s.playerName);
  const [tab, setTab] = useState<Tab>("chat");
  const [text, setText] = useState("");
  const [unread, setUnread] = useState<Record<Tab, boolean>>({ chat: false, combat: false });
  const seen = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.activeElement === inputRef.current) return;
      if (e.key !== "Enter" && e.key !== "/") return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      e.preventDefault();
      // "/" åbner feltet med en skråstreg, så man kan skrive en kommando med det samme.
      if (e.key === "/") setText("/");
      setTab("chat");
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Nye linjer i den fane, man ikke ser, markeres.
  useEffect(() => {
    const fresh = lines.filter((l) => l.id > seen.current);
    if (fresh.length > 0) {
      seen.current = lines[lines.length - 1]!.id;
      setUnread((u) => ({
        chat: u.chat || (tab !== "chat" && fresh.some((l) => inTab(l, "chat"))),
        combat: u.combat || (tab !== "combat" && fresh.some((l) => inTab(l, "combat"))),
      }));
    }
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [lines, tab]);

  const show = (t: Tab) => {
    setTab(t);
    setUnread((u) => ({ ...u, [t]: false }));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) onSend(text);
    setText("");
    inputRef.current?.blur();
  };

  const visible = lines.filter((l) => inTab(l, tab));
  return (
    <div className="panel chat">
      <div className="chat-tabs">
        <button type="button" className={tab === "chat" ? "active" : ""} onClick={() => show("chat")}>
          Chat{unread.chat && <span className="chat-unread"> •</span>}
        </button>
        <button type="button" className={tab === "combat" ? "active" : ""} onClick={() => show("combat")}>
          Kamp{unread.combat && <span className="chat-unread"> •</span>}
        </button>
      </div>
      <div className="chat-log" ref={logRef}>
        {visible.length === 0 && (
          <div className="muted">
            {tab === "chat" ? "Tryk Enter for at skrive. /hjælp viser kommandoer." : "Her står kampen: skade, helbredelse og bytte."}
          </div>
        )}
        {visible.map((l) => (
          <Line key={l.id} line={l} me={me} />
        ))}
      </div>
      <form onSubmit={submit}>
        <input
          ref={inputRef}
          value={text}
          maxLength={CHAT_MAX_LENGTH}
          placeholder="Skriv til zonen (/t privat, /g gruppe)…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setText("");
              inputRef.current?.blur();
            }
          }}
        />
      </form>
    </div>
  );
}
