import { useEffect, useState } from "react";
import {
  HOUSES,
  NOTE_KIND_NAMES,
  HOUSE_IDS,
  WAR_PHASE_NAMES,
  ZONES,
  ZONE_IDS,
  campName,
  isZoneId,
  relationKey,
  type GmEventView,
  type GmLandmarkView,
  type GmNpcView,
  type GmPlace,
  type GmRunView,
  type GmPlayersView,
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
          <GmMap game={game} zone={zone} places={report.places} events={report.events} landmarks={report.landmarks} npcs={report.npcs} showPlayer={here} />
          <h3>Begivenheder der kører</h3>
          {report.events.length === 0 && <div className="muted">Ingen lige nu.</div>}
          {report.events.map((e) => (
            <div key={e.id} className="gm-event">
              <strong>🔥 {e.name}</strong> <span className="muted">· {Math.max(0, Math.ceil((e.endsAt - now) / 60_000))} min tilbage</span>
              <div className="muted">
                {e.place}
                {e.wave && ` · bølge: ${e.wave}`}
                {e.xpBonus > 0 && ` · +${Math.round(e.xpBonus * 100)} % erfaring`}
                {e.goldBonus > 0 && ` · +${Math.round(e.goldBonus * 100)} % penge`}
              </div>
            </div>
          ))}
          <h3>Skabte steder og NPC'er</h3>
          {report.landmarks.length + report.npcs.length === 0 && <div className="muted">Ingen endnu.</div>}
          {report.landmarks.map((p) => (
            <div key={p.id} className="gm-event">
              <strong>⚑ {p.name}</strong> <span className="muted">· {p.kind}</span>
              <div className="muted">
                {p.place} · x {Math.round(p.x)}, z {Math.round(p.z)}
              </div>
            </div>
          ))}
          {report.npcs.map((n) => (
            <div key={n.id} className="gm-event">
              <strong>● {n.name}</strong> <span className="muted">· {n.title}</span>
              <div className="muted">{n.place}</div>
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
          {report.runs.find((r) => r.forecast) && (
            <div className="gm-note">
              <b>🔮 Spilmesterens forventning</b>
              <div>{report.runs.find((r) => r.forecast)!.forecast}</div>
            </div>
          )}
          {report.runs.length === 0 && <div className="muted">Ingen kald endnu i denne session.</div>}
          {report.runs.map((r) => (
            <GmRun key={r.id} run={r} onUndo={() => game.gmCommand("undo", r.id)} />
          ))}
        </section>
        <section className="gm-log-col">
          <h3>Spilmesterens huskeliste</h3>
          {report.notes.length === 0 && <div className="muted">Tom.</div>}
          {report.notes.map((n, i) => (
            <div key={i} className="gm-note">
              🗒 <b>{NOTE_KIND_NAMES[n.kind]}</b>
              {n.daysLeft !== null && <span className="muted"> ({n.daysLeft >= 0 ? `${n.daysLeft} d` : "overskredet"})</span>}: {n.text}{" "}
              <button type="button" className="gm-x" data-tip="Slet noten" onClick={() => game.gmCommand("note", i)}>
                ✕
              </button>
            </div>
          ))}
          <h3>Fortællebuer</h3>
          {report.arcs.length === 0 && <div className="muted">Ingen.</div>}
          {report.arcs.map((a, i) => (
            <div key={a.id} className="gm-note">
              📖 <b>{a.title}</b> <span className="muted">({a.done ? "afsluttet" : `kapitel ${a.chapter}/${a.chapters}`})</span>
              <div>{a.summary}</div>
              {a.next && !a.done && <div className="muted">Næste: {a.next}</div>}
              <button type="button" className="gm-x" data-tip="Slet buen" onClick={() => game.gmCommand("arc", i)}>
                ✕
              </button>
            </div>
          ))}
          <h3>Spillerne</h3>
          <GmPlayers players={report.players} budget={report.budget} />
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

function GmPlayers({ players, budget }: { players: GmPlayersView; budget: { used: number; cap: number } }) {
  return (
    <div className="gm-note">
      <div>
        {players.online} online · skabt det seneste døgn: {budget.used}/{budget.cap}
      </div>
      {players.byZone.map((z) => (
        <div key={z.zone} className="muted">
          {z.zone}: {z.count} (gns. niv. {z.avgLevel})
        </div>
      ))}
      {players.nearCreated.map((n, i) => (
        <div key={i} className="muted">
          {n.what}: {n.players} i nærheden
        </div>
      ))}
      <div className="muted">Døde og færdige quests siden sidste kald vises kun for spilmesteren.</div>
    </div>
  );
}

function GmRun({ run, onUndo }: { run: GmRunView; onUndo: () => void }) {
  const by = run.reason.startsWith("manual:") ? `bedt af ${run.reason.slice(7)}` : run.reason === "manual" ? "bedt om" : run.reason === "kill" ? "efter et vigtigt drab" : "timer";
  return (
    <div className="gm-run">
      <div className="muted">
        {fmtTime(run.at)} · {by}
        {run.undone ? (
          <b> · fortrudt</b>
        ) : (
          <button type="button" className="gm-x" data-tip="Tag det, kaldet skabte, ud igen" onClick={() => window.confirm("Fortryd dette kald? Monstre, steder og NPC'er tages ud.") && onUndo()}>
            ↶ fortryd
          </button>
        )}
      </div>
      {run.news.length > 0 && run.monsters.length + run.items.length + run.quests.length + run.places.length + run.npcs.length + run.tweaks.length + run.events.length === 0 && <div className="muted">💬 kun rygter og tekst</div>}
      {run.focus && <div className="muted">🎚 til {run.focus.join(" og ")}</div>}
      {run.forecast && <div className="muted">🔮 {run.forecast}</div>}
      {run.arcs?.map((a, i) => (
        <div key={i}>📖 {a}</div>
      ))}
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
      {run.places.map((p, i) => (
        <div key={i}>
          ⚑ {p.name} – {p.place}
        </div>
      ))}
      {run.npcs.map((n, i) => (
        <div key={i}>
          ● {n.name}, {n.title} – {n.place}
        </div>
      ))}
      {run.tweaks.map((t, i) => (
        <div key={i}>🔧 {t}</div>
      ))}
      {run.events.map((e, i) => (
        <div key={i}>
          🔥 {e.name} ({e.minutes} min) – {e.place}
        </div>
      ))}
      {run.quests.map((q, i) => (
        <div key={i}>
          ❗ {q.name}{q.after && <span className="muted"> (efter {q.after})</span>}
          {q.goals && q.goals.length > 0 && <div className="muted">🎯 {q.goals.join(" · ")}</div>}
          {q.reward && <div className="muted">🎁 {q.reward}</div>}
        </div>
      ))}
    </div>
  );
}

const MAP = 360;

/** Kort over zonen set oppefra (nord er op): lejrene i gråt, det skabte med numre og en selv i blåt. */
function GmMap({ game, zone, places, events, landmarks, npcs, showPlayer }: { game: Game; zone: ZoneId; places: GmPlace[]; events: GmEventView[]; landmarks: GmLandmarkView[]; npcs: GmNpcView[]; showPlayer: boolean }) {
  const [me, setMe] = useState(game.playerXZ());
  useEffect(() => {
    if (!showPlayer) return;
    const id = setInterval(() => setMe(game.playerXZ()), 500);
    return () => clearInterval(id);
  }, [game, showPlayer]);
  const def = ZONES[zone];
  const scale = MAP / def.size;
  const px = (x: number) => MAP / 2 - x * scale; // øst (-x) til højre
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
      {landmarks.map((p) =>
        p.zone === zone ? (
          <g key={p.id}>
            <text x={px(p.x)} y={pz(p.z) + 5} textAnchor="middle" className="gm-flag">
              ⚑
            </text>
            <text x={px(p.x)} y={pz(p.z) + 16} textAnchor="middle" className="gm-camp-label">
              {p.name}
            </text>
          </g>
        ) : null,
      )}
      {npcs.map((n) =>
        n.zone === zone ? (
          <g key={n.id}>
            <circle cx={px(n.x)} cy={pz(n.z)} r={3.5} className="gm-npc" />
          </g>
        ) : null,
      )}
      {showPlayer && me && <circle cx={px(me.x)} cy={pz(me.z)} r={4} className="gm-me" />}
    </svg>
  );
}
