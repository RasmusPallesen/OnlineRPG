import { useState } from "react";
import { ZONES, isZoneId, respawnPoint } from "@onlinerpg/shared";
import type { Game } from "../game";
import { CraftBagWindow } from "./CraftBag";
import { CraftsWindow, WorkPrompt, WorkWindow } from "./Crafts";
import { CharacterWindow, FactionWindow } from "./Character";
import { Compass } from "./Compass";
import { GmScreen } from "./GmScreen";
import { ActiveEvents } from "./Events";
import { Spellbook } from "./Spellbook";
import { TrialPanel } from "./Training";
import { Chat } from "./Chat";
import { ActionBar, BossBar, CastBar, DeathOverlay, FeedbackText, GroupFrame, InvitePopup, LowHealthEdge, PlayerFrame, TargetFrame } from "./Hud";
import { BankWindow } from "./Bank";
import { InventoryWindow } from "./Inventory";
import { LoadingScreen } from "./LoadingScreen";
import { Menu } from "./Menu";
import { Minimap } from "./Minimap";
import { BossGiftWindow } from "./BossGift";
import { TradeWindow } from "./Trade";
import { NpcDialog, QuestLogWindow, QuestTracker } from "./Npc";
import { setUiState, useUiState } from "./store";
import { RENDER_STYLES, isRenderStyle } from "../engine/paintStyles";
import { graphicsSettings, useQuality, useRenderStyle, useViewDistance } from "./graphicsSettings";
import { QUALITY, isQuality, type Quality } from "../engine/quality";
import { VIEW, isViewDistance, type ViewDistance } from "../engine/viewDistance";
import { perf, type PerfSample } from "../engine/perf";
import { audioSettings, useVolume } from "./audioSettings";
import { combatSettings, useCombatLook } from "./combatSettings";

export function App({ game }: { game: Game }) {
  const status = useUiState((s) => s.status);
  const arriving = useUiState((s) => s.arrival !== null);
  return (
    <>
      {status === "idle" && !arriving && <Menu game={game} />}
      {status === "connected" && !arriving && <Playing game={game} />}
      <LoadingScreen />
    </>
  );
}

function Playing({ game }: { game: Game }) {
  return (
    <>
      <LowHealthEdge />
      <div className="unit-frames">
        <PlayerFrame />
        <TargetFrame game={game} />
      </div>
      <Compass game={game} />
      <BossBar />
      <Minimap game={game} />
      <GroupFrame game={game} />
      <InvitePopup onReply={(accept) => game.replyToInvite(accept)} />
      <div className="right-column">
        <StatusPanel onLeave={() => game.leave()} />
        <QuestTracker />
        <ActiveEvents />
        <ControlsHint />
      </div>
      <CastBar />
      <ActionBar game={game} />
      <InventoryWindow game={game} />
      <BossGiftWindow game={game} />
      <TradeWindow game={game} />
      <BankWindow game={game} />
      <NpcDialog game={game} />
      <QuestLogWindow game={game} />
      <CharacterWindow game={game} />
      <FactionWindow game={game} />
      <Spellbook game={game} />
      <TrialPanel game={game} />
      <CraftsWindow game={game} />
      <CraftBagWindow game={game} />
      <WorkWindow game={game} />
      <GmScreen game={game} />
      <DeathOverlay game={game} />
      <GatePrompt />
      <DoorPrompt />
      <HomestonePrompt />
      <CampfirePrompt game={game} />
      <WorkPrompt />
      <FeedbackText />
      <Chat onSend={(text) => game.sendChat(text)} />
    </>
  );
}

/** Står man ved en hjemsten, kan man vælge at genopstå dér. */
function HomestonePrompt() {
  const point = respawnPoint(useUiState((s) => s.homestone));
  const home = useUiState((s) => (s.homeFire ? null : s.home));
  const gate = useUiState((s) => s.gate);
  const door = useUiState((s) => s.door);
  if (!point || gate || door) return null;
  return (
    <div className={`panel gate-prompt ${home === point.id ? "homestone-own" : "gate-open"}`}>
      <strong>Hjemsten: {point.name}</strong>
      {home === point.id ? (
        <div>Du genopstår her, når du dør i {ZONES[point.zone].name}</div>
      ) : (
        <div>
          Tryk <kbd>F</kbd> for at genopstå her fremover
        </div>
      )}
    </div>
  );
}

/** Står man ved et lejrbål: hvor længe det brænder, og hvad F gør. */
function CampfirePrompt({ game }: { game: Game }) {
  const fire = useUiState((s) => s.campfire);
  const other = useUiState((s) => !!(s.gate || s.door || s.homestone));
  if (!fire || other) return null;
  return (
    <div className={`panel gate-prompt ${fire.own ? "homestone-own" : "gate-open"}`}>
      <strong>Lejrbål ({fire.owner})</strong>
      <div>{fire.minutes > 0 ? `Brænder ${fire.minutes} min. endnu${fire.own ? " · du genopstår her" : ""}` : "Kun gløder tilbage"}</div>
      {fire.act ? (
        <div>
          Tryk <kbd>F</kbd> for at {fire.act === "home" ? "genopstå her, så længe det brænder" : fire.minutes > 0 ? "lægge brænde på" : "puste liv i det med mere brænde"}
        </div>
      ) : fire.minutes === 0 ? (
        <div className="muted">Du skal bruge brænde for at redde det</div>
      ) : null}
      {fire.minutes > 0 && (
        <button type="button" className="craft-button" onClick={() => game.openWorkshop("cooking")}>
          Lav mad
        </button>
      )}
    </div>
  );
}

/** Står man ved en dør, kan man åbne eller lukke den; en låst dør viser, hvilken nøgle der mangler. */
function DoorPrompt() {
  const door = useUiState((s) => s.door);
  const gate = useUiState((s) => s.gate);
  if (!door || gate) return null;
  return (
    <div className={`panel gate-prompt ${door.missing ? "gate-locked" : "gate-open"}`}>
      <strong>{door.name}</strong>
      {door.missing ? (
        <div>
          Låst · kræver {door.missing}
          <div className="muted">Tryk F for at prøve</div>
        </div>
      ) : (
        <div>
          Tryk <kbd>F</kbd> for at {door.open ? "lukke" : "åbne"}
        </div>
      )}
    </div>
  );
}

/** Står man ved en port, vises hvad den hedder, og om man kan gå igennem. */
function GatePrompt() {
  const gate = useUiState((s) => s.gate);
  if (!gate) return null;
  return (
    <div className={`panel gate-prompt ${gate.open ? "gate-open" : "gate-locked"}`}>
      <strong>{gate.name}</strong>
      {gate.open ? (
        <div>
          Tryk <kbd>F</kbd> for at gå igennem
        </div>
      ) : (
        <div>
          Låst · kræver {gate.missing}
          <div className="muted">Tryk F for at prøve</div>
        </div>
      )}
    </div>
  );
}

/** Slår målingen af grafikkortet til og fra; tallene kommer med næste opdatering af statuslinjen. */
function togglePerf() {
  perf.setEnabled(!perf.enabled);
  setUiState({ perf: perf.enabled ? perf.sample() : null });
}

function PerfPanel({ sample }: { sample: PerfSample }) {
  const ms = (v: number) => `${v.toLocaleString("da-DK", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ms`;
  return (
    <table className="muted perf">
      <tbody>
        {sample.gpu.map((s) => (
          <tr key={s.label}>
            <td>{s.label}</td>
            <td>{ms(s.ms)}</td>
          </tr>
        ))}
        <tr>
          <th>Grafikkort</th>
          <th>{!sample.supported ? "kan ikke måles her" : sample.gpu.length > 0 ? ms(sample.gpuTotal) : "måler…"}</th>
        </tr>
        <tr>
          <td>Processor</td>
          <td>{ms(sample.cpu)}</td>
        </tr>
        <tr>
          <td>Trekanter</td>
          <td>{sample.triangles.toLocaleString("da-DK")}</td>
        </tr>
      </tbody>
    </table>
  );
}

function StatusPanel({ onLeave }: { onLeave: () => void }) {
  const playerName = useUiState((s) => s.playerName);
  const zoneId = useUiState((s) => s.zoneId);
  const playerCount = useUiState((s) => s.playerCount);
  const fps = useUiState((s) => s.fps);
  const drawCalls = useUiState((s) => s.drawCalls);
  const ping = useUiState((s) => s.ping);
  const reconnecting = useUiState((s) => s.reconnecting);
  const renderStyle = useRenderStyle();
  const quality = useQuality();
  const view = useViewDistance();
  const sample = useUiState((s) => s.perf);
  const volume = useVolume();
  const steps = useVolume("steps");
  const combat = useVolume("combat");
  const music = useVolume("music");
  const look = useCombatLook();
  return (
    <div className="panel status">
      {reconnecting && <div className="reconnecting">Forbindelsen blev tabt – genopretter…</div>}
      <div>
        <span className="dot connected" />
        {playerName} · <strong>{zoneId && isZoneId(zoneId) ? ZONES[zoneId].name : zoneId}</strong>
      </div>
      <div>
        {playerCount} {playerCount === 1 ? "spiller" : "spillere"} i zonen
      </div>
      <div className="muted">
        {fps} FPS · {ping ?? "–"} ms ping · {drawCalls} draw calls
      </div>
      <label className="muted render-style">
        Stil{" "}
        <select value={renderStyle} onChange={(e) => isRenderStyle(e.target.value) && graphicsSettings.setStyle(e.target.value)}>
          {RENDER_STYLES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>{" "}
        <kbd>F9</kbd>
      </label>
      <label className="muted render-style">
        Kvalitet{" "}
        <select value={quality} onChange={(e) => isQuality(e.target.value) && graphicsSettings.setQuality(e.target.value)}>
          {(Object.keys(QUALITY) as Quality[]).map((id) => (
            <option key={id} value={id}>
              {QUALITY[id].label}
            </option>
          ))}
        </select>{" "}
        <button type="button" className="link" onClick={togglePerf}>
          {sample ? "Skjul måling" : "Mål"}
        </button>
      </label>
      {sample && <PerfPanel sample={sample} />}
      <label className="muted render-style" data-tip="Hvor langt landskab, træer og figurer ses i Dalen. Kort giver flere billeder i sekundet. I de andre zoner gør det ingen forskel">
        Synsafstand{" "}
        <select value={view} onChange={(e) => isViewDistance(e.target.value) && graphicsSettings.setView(e.target.value)}>
          {(Object.keys(VIEW) as ViewDistance[]).map((id) => (
            <option key={id} value={id}>
              {VIEW[id].label}
            </option>
          ))}
        </select>
      </label>
      <label className="muted render-style">
        Lyd{" "}
        <input type="range" min={0} max={100} step={5} value={volume} onChange={(e) => audioSettings.setVolume(Number(e.target.value))} data-tip="Lydstyrke for vejret og naturen (regn, vind, fugle, insekter og dyr)" />
      </label>
      <label className="muted render-style">
        Fodtrin{" "}
        <input type="range" min={0} max={100} step={5} value={steps} onChange={(e) => audioSettings.setVolume(Number(e.target.value), "steps")} data-tip="Lydstyrke for fodtrin" />
      </label>
      <label className="muted render-style">
        Kamp{" "}
        <input type="range" min={0} max={100} step={5} value={combat} onChange={(e) => audioSettings.setVolume(Number(e.target.value), "combat")} data-tip="Lydstyrke for våben, magi, monstre og niveau op" />
      </label>
      <label className="muted render-style">
        Musik{" "}
        <input type="range" min={0} max={100} step={5} value={music} onChange={(e) => audioSettings.setVolume(Number(e.target.value), "music")} data-tip="Lydstyrke for musikken (Dalen har et tema om natten)" />
      </label>
      <label className="muted render-style">
        Rystelser{" "}
        <input type="range" min={0} max={100} step={5} value={look.shake} onChange={(e) => combatSettings.set({ shake: Number(e.target.value) })} data-tip="Hvor meget kameraet ryster ved hårde slag, og hvor tydelig den røde kant er, når du er ved at dø. 0 slår begge fra" />
      </label>
      <label className="muted render-style" data-tip="Stænk af blod, når våben rammer levende fjender og spillere">
        Blod <input type="checkbox" checked={look.blood} onChange={(e) => combatSettings.set({ blood: e.target.checked })} />
      </label>
      <button type="button" className="link" onClick={onLeave}>
        Skift figur
      </button>
    </div>
  );
}

function ControlsHint() {
  const [open, setOpen] = useState(true);
  const covered = useUiState((s) => s.inventoryOpen || s.questLogOpen || s.characterOpen || s.factionsOpen || s.spellbookOpen || s.craftsOpen || s.craftBagOpen);
  if (!open || covered) return null;
  return (
    <div className="panel controls">
      <button className="close" onClick={() => setOpen(false)} aria-label="Luk">
        ×
      </button>
      <div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> bevæg dig</div>
      <div><kbd>Mellemrum</kbd> hop · <kbd>Shift</kbd> gå</div>
      <div><kbd>Tab</kbd> eller klik: vælg mål · <kbd>Esc</kbd> fravælg</div>
      <div><kbd>R</kbd> auto-angreb (slår med våbnet, når ingen evne bruges)</div>
      <div><kbd>1</kbd>–<kbd>9</kbd> <kbd>0</kbd> brug evner · <kbd>Q</kbd> drik</div>
      <div><kbd>F</kbd> eller klik: tal med folk, saml bytte op, bank på klipper, åbn døre og gå gennem porte</div>
      <div><kbd>B</kbd> taske · <kbd>C</kbd> karakter · <kbd>O</kbd> fraktioner · <kbd>K</kbd> fag · <kbd>V</kbd> fagtaske · <kbd>P</kbd> evnebog · <kbd>L</kbd> quests · <kbd>M</kbd> kort</div>
      <div>Træk med musen for at dreje kameraet (højre knap: hurtigere og uden musepil)</div>
      <div>Scroll for at zoome (helt ind = førsteperson)</div>
      <div><kbd>F9</kbd> skift grafikstil</div>
      <div><kbd>Enter</kbd> chat · <kbd>/</kbd> kommando (/t, /g, /invite, /hjælp)</div>
    </div>
  );
}
