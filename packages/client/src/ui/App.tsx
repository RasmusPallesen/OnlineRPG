import { useState } from "react";
import { ZONES, isZoneId } from "@onlinerpg/shared";
import type { Game } from "../game";
import { CharacterWindow, FactionWindow } from "./Character";
import { Compass } from "./Compass";
import { GmScreen } from "./GmScreen";
import { ActiveEvents } from "./Events";
import { Spellbook } from "./Spellbook";
import { Chat } from "./Chat";
import { ActionBar, CastBar, DeathOverlay, FeedbackText, GroupFrame, InvitePopup, PlayerFrame, TargetFrame } from "./Hud";
import { InventoryWindow } from "./Inventory";
import { Menu } from "./Menu";
import { TradeWindow } from "./Trade";
import { NpcDialog, QuestLogWindow, QuestTracker } from "./Npc";
import { useUiState } from "./store";
import { RENDER_STYLES, isRenderStyle } from "../engine/paintStyles";
import { graphicsSettings, useRenderStyle } from "./graphicsSettings";
import { audioSettings, useVolume } from "./audioSettings";

export function App({ game }: { game: Game }) {
  const status = useUiState((s) => s.status);
  const zoneId = useUiState((s) => s.zoneId);
  if (status === "transferring") {
    const name = zoneId && isZoneId(zoneId) ? ZONES[zoneId].name : "";
    return <div className="panel zone-loading">Går ind i {name}…</div>;
  }
  if (status !== "connected") return <Menu game={game} />;
  return (
    <>
      <div className="unit-frames">
        <PlayerFrame />
        <TargetFrame game={game} />
      </div>
      <Compass game={game} />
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
      <TradeWindow game={game} />
      <NpcDialog game={game} />
      <QuestLogWindow game={game} />
      <CharacterWindow game={game} />
      <FactionWindow game={game} />
      <Spellbook game={game} />
      <GmScreen game={game} />
      <DeathOverlay game={game} />
      <GatePrompt />
      <FeedbackText />
      <Chat onSend={(text) => game.sendChat(text)} />
    </>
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

function StatusPanel({ onLeave }: { onLeave: () => void }) {
  const playerName = useUiState((s) => s.playerName);
  const zoneId = useUiState((s) => s.zoneId);
  const playerCount = useUiState((s) => s.playerCount);
  const fps = useUiState((s) => s.fps);
  const drawCalls = useUiState((s) => s.drawCalls);
  const ping = useUiState((s) => s.ping);
  const reconnecting = useUiState((s) => s.reconnecting);
  const renderStyle = useRenderStyle();
  const volume = useVolume();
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
        Lyd{" "}
        <input type="range" min={0} max={100} step={5} value={volume} onChange={(e) => audioSettings.setVolume(Number(e.target.value))} data-tip="Lydstyrke for vejret (regn, vind og torden)" />
      </label>
      <button type="button" className="link" onClick={onLeave}>
        Skift figur
      </button>
    </div>
  );
}

function ControlsHint() {
  const [open, setOpen] = useState(true);
  const covered = useUiState((s) => s.inventoryOpen || s.questLogOpen || s.characterOpen || s.factionsOpen || s.spellbookOpen);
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
      <div><kbd>F</kbd> eller klik: tal med folk, saml bytte op og gå gennem porte</div>
      <div><kbd>B</kbd> taske · <kbd>C</kbd> karakter · <kbd>O</kbd> fraktioner · <kbd>P</kbd> evnebog · <kbd>L</kbd> quests</div>
      <div>Træk med musen for at dreje kameraet</div>
      <div>Scroll for at zoome (helt ind = førsteperson)</div>
      <div><kbd>F9</kbd> skift grafikstil</div>
      <div><kbd>Enter</kbd> chat · <kbd>/</kbd> kommando (/t, /g, /invite, /hjælp)</div>
    </div>
  );
}
