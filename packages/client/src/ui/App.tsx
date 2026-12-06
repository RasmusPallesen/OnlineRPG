import { useState, type FormEvent } from "react";
import { CHARACTER_MODELS, isCharacterModel, type CharacterModel } from "@onlinerpg/shared";
import type { Game } from "../game";
import { Chat } from "./Chat";
import { useUiState } from "./store";

const MODEL_LABELS: Record<CharacterModel, string> = {
  knight: "Ridder",
  barbarian: "Barbar",
  mage: "Magiker",
  rogue: "Skygge",
};

export function App({ game }: { game: Game }) {
  const status = useUiState((s) => s.status);
  if (status !== "connected") return <LoginPanel game={game} />;
  return (
    <>
      <StatusPanel />
      <Chat onSend={(text) => game.sendChat(text)} />
      <ControlsHint />
    </>
  );
}

function LoginPanel({ game }: { game: Game }) {
  const status = useUiState((s) => s.status);
  const error = useUiState((s) => s.error);
  const [name, setName] = useState(() => localStorage.getItem("playerName") ?? "");
  const [model, setModel] = useState<CharacterModel>(() => {
    const saved = localStorage.getItem("playerModel");
    return isCharacterModel(saved) ? saved : "knight";
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    localStorage.setItem("playerName", name);
    localStorage.setItem("playerModel", model);
    void game.connect(name, model);
  };

  return (
    <form className="panel login" onSubmit={submit}>
      <h1>OnlineRPG</h1>
      <input
        autoFocus
        placeholder="Navn på din helt"
        value={name}
        maxLength={16}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="model-picker" role="radiogroup" aria-label="Vælg figur">
        {CHARACTER_MODELS.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={m === model}
            className={m === model ? "selected" : ""}
            onClick={() => setModel(m)}
          >
            {MODEL_LABELS[m]}
          </button>
        ))}
      </div>
      <button type="submit" disabled={status === "connecting" || name.trim().length < 3}>
        {status === "connecting" ? "Forbinder…" : "Gå ind i verden"}
      </button>
      {error && <div className="error">{error}</div>}
    </form>
  );
}

function StatusPanel() {
  const playerName = useUiState((s) => s.playerName);
  const zoneId = useUiState((s) => s.zoneId);
  const playerCount = useUiState((s) => s.playerCount);
  const fps = useUiState((s) => s.fps);
  const drawCalls = useUiState((s) => s.drawCalls);
  const ping = useUiState((s) => s.ping);
  return (
    <div className="panel status">
      <div>
        <span className="dot connected" />
        {playerName} · zone <strong>{zoneId}</strong>
      </div>
      <div>
        {playerCount} {playerCount === 1 ? "spiller" : "spillere"} i zonen
      </div>
      <div className="muted">
        {fps} FPS · {ping ?? "–"} ms ping · {drawCalls} draw calls
      </div>
    </div>
  );
}

function ControlsHint() {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div className="panel controls">
      <button className="close" onClick={() => setOpen(false)} aria-label="Luk">
        ×
      </button>
      <div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> bevæg dig</div>
      <div><kbd>Mellemrum</kbd> hop · <kbd>Shift</kbd> gå</div>
      <div>Træk med musen for at dreje kameraet</div>
      <div>Scroll for at zoome</div>
      <div><kbd>Enter</kbd> chat</div>
    </div>
  );
}
