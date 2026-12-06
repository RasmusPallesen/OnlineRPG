import { useEffect, useRef, useState, type FormEvent } from "react";
import { CHAT_MAX_LENGTH } from "@onlinerpg/shared";
import { useUiState } from "./store";

/** Zone-chat. Enter åbner feltet, Enter sender, Escape lukker. */
export function Chat({ onSend }: { onSend: (text: string) => void }) {
  const lines = useUiState((s) => s.chat);
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || document.activeElement === inputRef.current) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [lines]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) onSend(text);
    setText("");
    inputRef.current?.blur();
  };

  return (
    <div className="panel chat">
      <div className="chat-log" ref={logRef}>
        {lines.length === 0 && <div className="muted">Tryk Enter for at skrive i zone-chatten.</div>}
        {lines.map((l) =>
          l.from === null ? (
            <div key={l.id} className="chat-system">
              {l.text}
            </div>
          ) : (
            <div key={l.id}>
              <span className="chat-from">{l.from}:</span> {l.text}
            </div>
          ),
        )}
      </div>
      <form onSubmit={submit}>
        <input
          ref={inputRef}
          value={text}
          maxLength={CHAT_MAX_LENGTH}
          placeholder="Skriv til zonen…"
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
