import { Callbacks, joinZone, type ZoneRoom } from "./net/connection";
import { Engine } from "./engine/Engine";
import { createEnvironment } from "./engine/environment";
import { PlayerView } from "./engine/PlayerView";
import { setUiState } from "./ui/store";

/**
 * Binder motor, netværk og UI sammen. I M0 viser vi blot alle
 * spillere i zonen; bevægelse kommer i M1/M2.
 */
export class Game {
  readonly engine: Engine;
  private room: ZoneRoom | null = null;
  private readonly views = new Map<string, PlayerView>();

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas);
    createEnvironment(this.engine.scene);
    this.engine.start();
  }

  async connect(name: string) {
    setUiState({ status: "connecting", error: null });
    try {
      const room = await joinZone(name);
      this.room = room;
      this.bindRoom(room);
      setUiState({ status: "connected" });
    } catch (err) {
      console.error(err);
      setUiState({ status: "error", error: describeError(err) });
    }
  }

  private bindRoom(room: ZoneRoom) {
    const callbacks = Callbacks.get(room);

    callbacks.listen("zoneId", (zoneId) => setUiState({ zoneId }));

    callbacks.onAdd("players", (player, sessionId) => {
      const isLocal = sessionId === room.sessionId;
      // Serveren normaliserer navnet, så vi viser dens version.
      if (isLocal) setUiState({ playerName: player.name });
      const view = new PlayerView(player.name, isLocal);
      view.setTransform(player.x, player.y, player.z, player.rotY);
      this.engine.scene.add(view.root);
      this.views.set(sessionId, view);
      callbacks.onChange(player, () => view.setTransform(player.x, player.y, player.z, player.rotY));
      setUiState({ playerCount: room.state.players.size });
    });

    callbacks.onRemove("players", (_player, sessionId) => {
      this.views.get(sessionId)?.dispose();
      this.views.delete(sessionId);
      setUiState({ playerCount: room.state.players.size });
    });

    room.onLeave(() => {
      for (const view of this.views.values()) view.dispose();
      this.views.clear();
      this.room = null;
      setUiState({ status: "error", error: "Forbindelsen til serveren blev afbrudt.", playerCount: 0 });
    });
  }
}

function describeError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (/navn/i.test(message)) return "Navnet skal være 3–16 bogstaver (ingen tal eller mellemrum).";
  return "Kunne ikke forbinde til serveren. Kører den?";
}
