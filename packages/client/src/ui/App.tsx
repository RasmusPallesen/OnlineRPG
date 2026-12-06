import { useState, type FormEvent } from "react";
import type { Game } from "../game";
import { useUiState } from "./store";

export function App({ game }: { game: Game }) {
  const status = useUiState((s) => s.status);
  return (
    <>
      {status === "connected" ? <StatusPanel /> : <LoginPanel game={game} />}
    </>
  );
}

function LoginPanel({ game }: { game: Game }) {
  const status = useUiState((s) => s.status);
  const error = useUiState((s) => s.error);
  const [name, setName] = useState(() => localStorage.getItem("playerName") ?? "");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    localStorage.setItem("playerName", name);
    void game.connect(name);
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
  return (
    <div className="panel status">
      <div>
        <span className="dot connected" />
        {playerName} · zone <strong>{zoneId}</strong>
      </div>
      <div>{playerCount} {playerCount === 1 ? "spiller" : "spillere"} i zonen</div>
    </div>
  );
}
