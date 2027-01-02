import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  CLASSES,
  MAX_CHARACTERS_PER_ACCOUNT,
  PASSWORD_MIN_LENGTH,
  ZONES,
  type CharacterSummary,
  type MeResponse,
} from "@onlinerpg/shared";
import type { CharacterStage } from "../engine/characterStage";
import { previewZone, type Game } from "../game";
import { ApiRequestError, api, getToken, setToken } from "../net/api";
import { CharacterCreator } from "./CharacterCreator";
import { ServerList } from "./ServerList";
import { setUiState, useUiState } from "./store";
import { Version } from "./Version";
import { START_ART, preloadArt, zoneArt } from "./zoneArt";

const LAST_CHARACTER_KEY = "onlinerpg.lastCharacter";

type MenuState = { kind: "loading" } | { kind: "auth" } | { kind: "offline"; message: string } | { kind: "characters"; me: MeResponse };

const errorText = (err: unknown) => (err instanceof Error ? err.message : "Noget gik galt.");

/** Alt før man er i spillet: startskærmen med login/opret konto og valg af figur. */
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

  return (
    <StartScreen>
      {state.kind === "loading" && <div className="start-wait">Henter…</div>}
      {state.kind === "offline" && (
        <Title>
          <div className="panel menu">
            <div className="error">{state.message}</div>
            <div className="muted">Prøver igen automatisk…</div>
            <button onClick={() => void loadAccount()}>Prøv igen nu</button>
          </div>
        </Title>
      )}
      {state.kind === "auth" && (
        <Title>
          <AuthPanel onLoggedIn={() => void loadAccount()} />
        </Title>
      )}
      {state.kind === "characters" && (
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
      )}
    </StartScreen>
  );
}

/** Startskærmen ligger uden for verden: et billede, mens spillets motor hviler. `?zone=` viser zonen i stedet (til afprøvning). */
function StartScreen({ children }: { children: ReactNode }) {
  return (
    <div className={`start-screen ${previewZone() ? "see-through" : ""}`}>
      {!previewZone() && <img className="backdrop drift" src={START_ART} alt="" />}
      {children}
    </div>
  );
}

function Title({ children }: { children: ReactNode }) {
  return (
    <div className="start-title">
      <h1>OnlineRPG</h1>
      {children}
      <Version />
    </div>
  );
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
  useEffect(() => {
    if (selected) preloadArt(zoneArt(selected.zone));
  }, [selected]);

  const enter = (character: CharacterSummary) => {
    const token = getToken();
    if (!token) return;
    localStorage.setItem(LAST_CHARACTER_KEY, String(character.id));
    setError(null);
    void game.connect(token, character.id, character.zone, character.position);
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
      <CharacterCreator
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
    <div className="select-screen">
      <h1 className="select-title">OnlineRPG</h1>
      <section className="panel menu characters">
        <h2>Vælg figur</h2>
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
                <span className="muted character-place">{ZONES[c.zone].name}</span>
              </button>
              <button type="button" className="delete" aria-label={`Slet ${c.name}`} onClick={() => void remove(c)}>
                ×
              </button>
            </li>
          ))}
        </ul>
        {characters.length < MAX_CHARACTERS_PER_ACCOUNT && (
          <button type="button" className="secondary" onClick={() => setCreating(true)}>
            Ny figur
          </button>
        )}
        <ServerList />
        <div className="account-line muted">
          Logget ind som {me.account.username} ·{" "}
          <button type="button" className="link" onClick={onLogout}>
            Log ud
          </button>
        </div>
      </section>
      <section className="select-figure">
        {selected && <Stage character={selected} />}
        <div className="select-enter">
          {shownError && <div className="panel error">{shownError}</div>}
          <button type="button" className="enter-world" disabled={!selected} onClick={() => selected && enter(selected)}>
            {selected ? `Spil som ${selected.name}` : "Vælg en figur"}
          </button>
        </div>
      </section>
      <Version />
    </div>
  );
}

/** Den valgte figur med sit udstyr. Koden til den hentes først her. */
function Stage({ character }: { character: CharacterSummary }) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<CharacterStage | null>(null);
  const [ready, setReady] = useState(false);
  const latest = useRef(character);
  latest.current = character;

  useEffect(() => {
    let gone = false;
    import("../engine/characterStage")
      .then(({ CharacterStage }) => {
        if (gone || !host.current) return;
        stage.current = new CharacterStage(host.current, () => setReady(true));
        stage.current.show(latest.current);
      })
      // Uden figuren kan man stadig vælge og spille.
      .catch((err: unknown) => console.error(err));
    return () => {
      gone = true;
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);
  useEffect(() => stage.current?.show(character), [character]);

  return <div className={`select-stage ${ready ? "ready" : ""}`} ref={host} role="img" aria-label={`${character.name}, ${CLASSES[character.model].name}`} />;
}
