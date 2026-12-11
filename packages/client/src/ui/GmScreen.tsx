import { useEffect, useState } from "react";
import {
  HOUSES,
  HOUSE_IDS,
  WAR_PHASE_NAMES,
  ZONES,
  ZONE_IDS,
  campName,
  isZoneId,
  relationKey,
  type GmEventView,
  type GmPlace,
  type GmRunView,
  type ZoneId,
} from "@onlinerpg/shared";
import type { Game } from "../game";
import { useUiState } from "./store";

const fmtTime = (t: number) => new Date(t).toLocaleString("da-DK", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Spilmesterskærmen (G): kun for GM-konti. Dagbog, hus, hvad AI'en har skabt – og et kort over, hvor det står. */
export function GmScreen({ game }: { game: Game }) {
  const open = useUiState((s) => s.gmOpen);
  const report = useUiState((s) => s.gmReport);
  const zoneId = useUiState((s) => s.zoneId);
  const [zone, setZone] = useState<ZoneId>("start");
  const [now, setNow] = useState(Date.now());

  // Rapporten hentes igen, mens skærmen er åben, og uret tikker.
  useEffect(() => {
    if (!open) return;
    const refresh = setInterval(() => game.refreshGm(), 10_000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(refresh);
      clearInterval(tick);
    };
  }, [open, game]);
  useEffect(() => {
    if (open && zoneId && isZoneId(zoneId)) setZone(zoneId);
  }, [open, zoneId]);

  if (!open || !report) return null;
  const minutes = report.nextAt ? Math.max(0, Math.ceil((report.nextAt - now) / 60_000)) : null;
  const here = zoneId === zone;
  return (
    <div className="gm-screen" role="dialog" aria-label="Spilmesteren">
      <header>
        <h2>Spilmesteren</h2>
        <span className="muted">
          {report.label} · krigen: {WAR_PHASE_NAMES[report.phase]} ·{" "}
          {minutes === null ? "timeren er slået fra" : `næste kald om ca. ${minutes} min`} · <kbd>/ai</kbd> kalder nu
        </span>
        <button type="button" className="close" onClick={() => game.toggleGm(false)} aria-label="Luk">
          ×
        </button>
      </header>
      <div className="gm-columns">
        <section className="gm-map-col">
          <div className="gm-tabs">
            {ZONE_IDS.map((z) => (
              <button key={z} type="button" className={z === zone ? "active" : ""} onClick={() => setZone(z)}>
                {ZONES[z].name}
                {report.places.filter((p) => p.zone === z).length > 0 && ` (${report.places.filter((p) => p.zone === z).length})`}
              </button>
            ))}
          </div>
          <GmMap game={game} zone={zone} places={report.places} events={report.events} showPlayer={here} />
          <h3>Begivenheder der kører</h3>
          {report.events.length === 0 && <div className="muted">Ingen lige nu.</div>}
          {report.events.map((e) => (
            <div key={e.id} className="gm-event">
              <strong>🔥 {e.name}</strong> <span className="muted">· {Math.max(0, Math.ceil((e.endsAt - now) / 60_000))} min tilbage</span>
              <div className="muted">
                {e.place}
                {e.wave && ` · bølge: ${e.wave}`}
                {e.xpBonus > 0 && ` · +${Math.round(e.xpBonus * 100)} % erfaring`}
                {e.goldBonus > 0 && ` · +${Math.round(e.goldBonus * 100)} % guld`}
              </div>
            </div>
          ))}
          <h3>Skabte monstre</h3>
          {report.places.length === 0 && <div className="muted">Spilmesteren har ikke skabt monstre i denne session endnu.</div>}
          {report.places.map((p, i) => (
            <div key={p.id} className="gm-place" onClick={() => setZone(p.zone)}>
              <span className="gm-pin">{i + 1}</span>
              <span>
                <strong>{p.name}</strong> (niv. {p.level}, {p.count} stk.)
                <div className="muted">
                  {p.zoneName}: {p.place} · x {Math.round(p.x)}, z {Math.round(p.z)}
                </div>
              </span>
            </div>
          ))}
        </section>
        <section className="gm-runs-col">
          <h3>Kald</h3>
          {report.runs.length === 0 && <div className="muted">Ingen kald endnu i denne session.</div>}
          {report.runs.map((r) => (
            <GmRun key={r.id} run={r} />
          ))}
        </section>
        <section className="gm-log-col">
          <h3>Spilmesterens huskeliste</h3>
          {report.notes.length === 0 && <div className="muted">Tom.</div>}
          {report.notes.map((n, i) => (
            <div key={i} className="gm-note">
              🗒 {n}
            </div>
          ))}
          <h3>Verdensdagbog</h3>
          <div className="gm-log">
            {report.log.length === 0 && <div className="muted">Tom.</div>}
            {[...report.log].reverse().map((e, i) => (
              <div key={i}>
                <span className="muted">{fmtTime(e.t)}</span> {e.text}
              </div>
            ))}
          </div>
          <h3>Husene</h3>
          {HOUSE_IDS.map((id) => (
            <div key={id} className="gm-house">
              <span style={{ color: HOUSES[id].color }}>{HOUSES[id].name}</span> · styrke {report.strength[id]}
              <div className="muted">
                {HOUSE_IDS.filter((o) => o !== id)
                  .map((o) => `${HOUSES[o].name.split(" ")[0]} ${report.relations[relationKey(id, o)] ?? 0}`)
                  .join(" · ")}
              </div>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

function GmRun({ run }: { run: GmRunView }) {
  const by = run.reason.startsWith("manual:") ? `bedt af ${run.reason.slice(7)}` : run.reason === "manual" ? "bedt om" : "timer";
  return (
    <div className="gm-run">
      <div className="muted">
        {fmtTime(run.at)} · {by}
      </div>
      {run.news.map((n, i) => (
        <div key={i}>📜 {n}</div>
      ))}
      {run.notes && <div className="muted">🗒 huskelisten opdateret ({run.notes.length})</div>}
      {run.relations.map((r, i) => (
        <div key={i}>
          ⚔ {HOUSES[r.a].name} og {HOUSES[r.b].name}: {r.delta > 0 ? "+" : ""}
          {r.delta}
        </div>
      ))}
      {run.monsters.map((m, i) => (
        <div key={i}>
          👹 {m.name} (niv. {m.level}) – {m.place}
        </div>
      ))}
      {run.items.map((m, i) => (
        <div key={i}>
          🗡 {m.name} ({m.rarity}, niv. {m.level})
        </div>
      ))}
      {run.events.map((e, i) => (
        <div key={i}>
          🔥 {e.name} ({e.minutes} min) – {e.place}
        </div>
      ))}
      {run.quests.map((q, i) => (
        <div key={i}>
          ❗ {q.name}
        </div>
      ))}
    </div>
  );
}

const MAP = 360;

/** Kort over zonen set oppefra (nord er op): lejrene i gråt, det skabte med numre og en selv i blåt. */
function GmMap({ game, zone, places, events, showPlayer }: { game: Game; zone: ZoneId; places: GmPlace[]; events: GmEventView[]; showPlayer: boolean }) {
  const [me, setMe] = useState(game.playerXZ());
  useEffect(() => {
    if (!showPlayer) return;
    const id = setInterval(() => setMe(game.playerXZ()), 500);
    return () => clearInterval(id);
  }, [game, showPlayer]);
  const def = ZONES[zone];
  const scale = MAP / def.size;
  const px = (x: number) => MAP / 2 + x * scale;
  const pz = (z: number) => MAP / 2 - z * scale;
  return (
    <svg className="gm-map" width={MAP} height={MAP} viewBox={`0 0 ${MAP} ${MAP}`}>
      <rect x={0} y={0} width={MAP} height={MAP} className="gm-map-bg" />
      <text x={MAP / 2} y={12} className="gm-map-n" textAnchor="middle">
        N
      </text>
      {def.camps.map((c) => (
        <g key={c.id}>
          <circle cx={px(c.x)} cy={pz(c.z)} r={Math.max(3, c.radius * scale)} className="gm-camp" />
          <text x={px(c.x)} y={pz(c.z) + Math.max(5, c.radius * scale) + 10} className="gm-camp-label" textAnchor="middle">
            {campName(c.id)}
          </text>
        </g>
      ))}
      {places.map((p, i) =>
        p.zone === zone ? (
          <g key={p.id}>
            <circle cx={px(p.x)} cy={pz(p.z)} r={9} className="gm-marker" />
            <text x={px(p.x)} y={pz(p.z) + 4} textAnchor="middle" className="gm-marker-n">
              {i + 1}
            </text>
          </g>
        ) : null,
      )}
      {events.map((e) =>
        e.zone === zone ? (
          <g key={e.id}>
            <circle cx={px(e.x)} cy={pz(e.z)} r={16} className="gm-event-ring" />
            <text x={px(e.x)} y={pz(e.z) + 5} textAnchor="middle" className="gm-event-icon">
              🔥
            </text>
          </g>
        ) : null,
      )}
      {showPlayer && me && <circle cx={px(me.x)} cy={pz(me.z)} r={4} className="gm-me" />}
    </svg>
  );
}
