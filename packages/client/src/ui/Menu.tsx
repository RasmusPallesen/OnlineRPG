import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ATTRIBUTE_IDS,
  ATTRIBUTE_INFO,
  CHARACTER_MODELS,
  CLASSES,
  RESOURCE_NAMES,
  MAX_CHARACTERS_PER_ACCOUNT,
  PASSWORD_MIN_LENGTH,
  type CharacterModel,
  type CharacterSummary,
  type MeResponse,
} from "@onlinerpg/shared";
import type { Game } from "../game";
import { ApiRequestError, api, getToken, setToken } from "../net/api";
import { setUiState, useUiState } from "./store";


const LAST_CHARACTER_KEY = "onlinerpg.lastCharacter";

type MenuState = { kind: "loading" } | { kind: "auth" } | { kind: "offline"; message: string } | { kind: "characters"; me: MeResponse };

const errorText = (err: unknown) => (err instanceof Error ? err.message : "Noget gik galt.");

/** Alt før man er i spillet: login/opret konto og valg af figur. */
export function Menu({ game }: { game: Game }) {
  const [state, setState] = useState<MenuState>({ kind: "loading" });

  const loadAccount = useCallback(async () => {
    if (!getToken()) {
      setState({ kind: "auth" });
      return;
    }
    setState({ kind: "loading" });
    try {
      setState({ kind: "characters", me: await api.me() });
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        setToken(null);
        setState({ kind: "auth" });
      } else {
        setState({ kind: "offline", message: errorText(err) });
      }
    }
  }, []);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  // Er serveren nede (fx under genstart), prøves der igen af sig selv.
  useEffect(() => {
    if (state.kind !== "offline") return;
    const timer = setTimeout(() => void loadAccount(), 3000);
    return () => clearTimeout(timer);
  }, [state, loadAccount]);

  switch (state.kind) {
    case "loading":
      return <div className="panel menu">Henter…</div>;
    case "offline":
      return (
        <div className="panel menu">
          <h1>OnlineRPG</h1>
          <div className="error">{state.message}</div>
          <div className="muted">Prøver igen automatisk…</div>
          <button onClick={() => void loadAccount()}>Prøv igen nu</button>
        </div>
      );
    case "auth":
      return <AuthPanel onLoggedIn={() => void loadAccount()} />;
    case "characters":
      return (
        <CharacterSelect
          game={game}
          me={state.me}
          onChange={(me) => setState({ kind: "characters", me })}
          onLogout={async () => {
            await api.logout();
            setUiState({ error: null });
            setState({ kind: "auth" });
          }}
        />
      );
  }
}

function AuthPanel({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState(() => localStorage.getItem("onlinerpg.username") ?? "");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode === "register" && password !== repeat) {
      setError("Kodeordene er ikke ens.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") await api.login(username, password);
      else await api.register(username, password);
      localStorage.setItem("onlinerpg.username", username.trim());
      onLoggedIn();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const switchMode = (next: "login" | "register") => {
    setMode(next);
    setError(null);
    setRepeat("");
  };

  return (
    <form className="panel menu" onSubmit={submit}>
      <h1>OnlineRPG</h1>
      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => switchMode("login")}>
          Log ind
        </button>
        <button type="button" role="tab" aria-selected={mode === "register"} onClick={() => switchMode("register")}>
          Opret konto
        </button>
      </div>
      <input
        autoFocus
        name="username"
        autoComplete="username"
        placeholder="Brugernavn"
        value={username}
        maxLength={20}
        onChange={(e) => setUsername(e.target.value)}
      />
      <input
        type="password"
        name="password"
        autoComplete={mode === "login" ? "current-password" : "new-password"}
        placeholder={mode === "login" ? "Kodeord" : `Kodeord (mindst ${PASSWORD_MIN_LENGTH} tegn)`}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {mode === "register" && (
        <input
          type="password"
          name="repeat"
          autoComplete="new-password"
          placeholder="Gentag kodeord"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
        />
      )}
      <button type="submit" disabled={busy || username.trim().length < 3 || password.length === 0}>
        {busy ? "Vent…" : mode === "login" ? "Log ind" : "Opret konto"}
      </button>
      {mode === "register" && (
        <div className="muted">Der er ingen e-mail på kontoen, så husk dit kodeord.</div>
      )}
      {error && <div className="error">{error}</div>}
    </form>
  );
}

function CharacterSelect({
  game,
  me,
  onChange,
  onLogout,
}: {
  game: Game;
  me: MeResponse;
  onChange: (me: MeResponse) => void;
  onLogout: () => void;
}) {
  const status = useUiState((s) => s.status);
  const gameError = useUiState((s) => s.error);
  const { characters } = me;
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const last = Number(localStorage.getItem(LAST_CHARACTER_KEY));
    return characters.find((c) => c.id === last)?.id ?? characters[0]?.id ?? null;
  });
  const [creating, setCreating] = useState(characters.length === 0);
  const [error, setError] = useState<string | null>(null);
  const selected = characters.find((c) => c.id === selectedId) ?? null;
  const shownError = error ?? gameError;

  const enter = (character: CharacterSummary) => {
    const token = getToken();
    if (!token) return;
    localStorage.setItem(LAST_CHARACTER_KEY, String(character.id));
    setError(null);
    void game.connect(token, character.id, character.zone);
  };

  const remove = async (character: CharacterSummary) => {
    if (!window.confirm(`Slet ${character.name} for altid?`)) return;
    try {
      await api.deleteCharacter(character.id);
      const rest = characters.filter((c) => c.id !== character.id);
      onChange({ ...me, characters: rest });
      setSelectedId(rest[0]?.id ?? null);
      if (rest.length === 0) setCreating(true);
    } catch (err) {
      setError(errorText(err));
    }
  };

  if (creating) {
    return (
      <CreateCharacter
        canCancel={characters.length > 0}
        onCancel={() => setCreating(false)}
        onCreated={(c) => {
          onChange({ ...me, characters: [...characters, c] });
          setSelectedId(c.id);
          setCreating(false);
        }}
      />
    );
  }

  return (
    <div className="panel menu characters">
      <h1>Vælg figur</h1>
      <ul className="character-list" role="listbox" aria-label="Dine figurer">
        {characters.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              role="option"
              aria-selected={c.id === selectedId}
              className={c.id === selectedId ? "selected" : ""}
              onClick={() => setSelectedId(c.id)}
              onDoubleClick={() => enter(c)}
            >
              <span className="character-name">{c.name}</span>
              <span className="muted">
                Niveau {c.level} · {CLASSES[c.model].name}
              </span>
            </button>
            <button type="button" className="delete" aria-label={`Slet ${c.name}`} onClick={() => void remove(c)}>
              ×
            </button>
          </li>
        ))}
      </ul>
      <button type="button" disabled={!selected || status === "connecting"} onClick={() => selected && enter(selected)}>
        {status === "connecting" ? "Forbinder…" : selected ? `Spil som ${selected.name}` : "Vælg en figur"}
      </button>
      {characters.length < MAX_CHARACTERS_PER_ACCOUNT && (
        <button type="button" className="secondary" onClick={() => setCreating(true)}>
          Ny figur
        </button>
      )}
      {shownError && <div className="error">{shownError}</div>}
      <div className="account-line muted">
        Logget ind som {me.account.username} ·{" "}
        <button type="button" className="link" onClick={onLogout}>
          Log ud
        </button>
      </div>
    </div>
  );
}

function CreateCharacter({
  canCancel,
  onCancel,
  onCreated,
}: {
  canCancel: boolean;
  onCancel: () => void;
  onCreated: (character: CharacterSummary) => void;
}) {
  const [name, setName] = useState("");
  const [model, setModel] = useState<CharacterModel>("knight");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCreated(await api.createCharacter(name, model));
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <form className="panel menu" onSubmit={submit}>
      <h1>Ny figur</h1>
      <input
        autoFocus
        placeholder="Navn på din helt"
        value={name}
        maxLength={16}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="model-picker" role="radiogroup" aria-label="Vælg figurtype">
        {CHARACTER_MODELS.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={m === model}
            className={m === model ? "selected" : ""}
            onClick={() => setModel(m)}
          >
            {CLASSES[m].name}
          </button>
        ))}
      </div>
      <ClassInfo model={model} />
      <button type="submit" disabled={busy || name.trim().length < 3}>
        {busy ? "Opretter…" : "Opret figur"}
      </button>
      {canCancel && (
        <button type="button" className="secondary" onClick={onCancel}>
          Tilbage
        </button>
      )}
      {error && <div className="error">{error}</div>}
    </form>
  );
}

/** Klassens beskrivelse og startattributter, så valget ikke er blindt. */
function ClassInfo({ model }: { model: CharacterModel }) {
  const cls = CLASSES[model];
  return (
    <div className="class-info">
      <div>{cls.description}</div>
      <div className="muted">Bruger {RESOURCE_NAMES[cls.resource].toLowerCase()}.</div>
      <div className="class-attributes">
        {ATTRIBUTE_IDS.map((a) => (
          <span key={a} className={(cls.growth[a] ?? 0) > 0 ? "attr-main" : ""} data-tip={ATTRIBUTE_INFO[a].name}>
            {ATTRIBUTE_INFO[a].short} {cls.base[a]}
          </span>
        ))}
      </div>
    </div>
  );
}
