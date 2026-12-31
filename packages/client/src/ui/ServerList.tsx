import { useEffect, useState } from "react";
import { POPULATION_NAMES, populationOf, type ServerInfo } from "@onlinerpg/shared";
import { api } from "../net/api";

const REFRESH_MS = 10_000;

/** Serverne med antal spillere, hentet igen hvert 10. sekund. Svarer serveren ikke, bliver den stående som nede. */
export function ServerList() {
  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [down, setDown] = useState(false);

  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const res = await api.servers();
        if (gone) return;
        setServers(res.servers);
        setDown(false);
      } catch {
        if (gone) return;
        setDown(true);
      }
      timer = setTimeout(() => void refresh(), REFRESH_MS);
    };
    void refresh();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, []);

  return (
    <div className="server-list">
      <h2>Servere</h2>
      {servers.length === 0 && <div className="muted">{down ? "Serveren svarer ikke." : "Henter…"}</div>}
      <ul>
        {servers.map((s) => {
          const population = populationOf(s.players);
          return (
            <li key={s.name} className={down ? "down" : population}>
              <span className="server-name">{s.name}</span>
              <span>{down ? "Svarer ikke" : `${s.players} online`}</span>
              {!down && (
                <span className="muted server-population">
                  Befolkning: {POPULATION_NAMES[population]}
                  {s.bots > 0 && ` · ${s.bots} bots`}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
