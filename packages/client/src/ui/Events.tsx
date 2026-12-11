import { useEffect, useState } from "react";
import { ZONES, isZoneId } from "@onlinerpg/shared";
import { useUiState } from "./store";

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.max(0, sec % 60)).padStart(2, "0")}`;

/** Begivenheder, spilmesteren har sat i gang: navn, tid tilbage og hvad de giver. Vises for alle spillere. */
export function ActiveEvents() {
  const houses = useUiState((s) => s.houses);
  const at = useUiState((s) => s.housesAt);
  const [, setTick] = useState(0);
  const events = houses?.world.events ?? [];
  useEffect(() => {
    if (events.length === 0) return;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [events.length]);
  const live = events.filter((e) => e.left - Math.round((Date.now() - at) / 1000) > 0);
  if (live.length === 0) return null;
  return (
    <div className="panel events-panel">
      <strong>Begivenhed</strong>
      {live.map((e) => {
        const left = e.left - Math.round((Date.now() - at) / 1000);
        const bonus = [e.xpBonus ? `+${Math.round(e.xpBonus * 100)} % erfaring` : "", e.goldBonus ? `+${Math.round(e.goldBonus * 100)} % guld` : ""].filter(Boolean).join(" · ");
        return (
          <div key={e.id} className="event-row">
            <div>
              🔥 <strong>{e.name}</strong> <span className="muted">· {isZoneId(e.zone) ? ZONES[e.zone].name : e.zone} · {fmt(left)}</span>
            </div>
            {e.description && <div className="muted">{e.description}</div>}
            {bonus && <div className="event-bonus">{bonus} ved drab i zonen</div>}
          </div>
        );
      })}
    </div>
  );
}
