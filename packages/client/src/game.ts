import * as THREE from "three";
import {
  CHARACTER_MODELS,
  LeaveCode,
  Msg,
  ZonePhysics,
  isCharacterModel,
  loadRapier,
  type ChatMessage,
  type InputPacket,
  type Locomotion,
  type PlayerState,
  type WireInput,
} from "@onlinerpg/shared";
import { CharacterView } from "./engine/CharacterView";
import { Engine } from "./engine/Engine";
import { ThirdPersonCamera } from "./engine/ThirdPersonCamera";
import { preloadCharacters } from "./engine/assets";
import { createProps, createSky, createTerrain } from "./engine/environment";
import { Keyboard } from "./input/Keyboard";
import { Callbacks, joinZone, type ZoneRoom } from "./net/connection";
import { LocalPlayer, type ServerCharacterState } from "./player/LocalPlayer";
import { RemotePlayer } from "./player/RemotePlayer";
import { addChatLine, setUiState } from "./ui/store";

const asLocomotion = (value: string): Locomotion => (value || "idle") as Locomotion;

function serverCharacterState(p: PlayerState): ServerCharacterState {
  return { x: p.x, y: p.y, z: p.z, rotY: p.rotY, vy: p.vy, grounded: p.grounded, ack: p.ack };
}

/**
 * Binder motor, fysik, netværk og UI sammen. Egen figur forudsiges lokalt
 * og rettes ind efter serveren; andre spillere interpoleres.
 */
export class Game {
  readonly engine: Engine;
  private readonly keyboard = new Keyboard();
  private readonly camera: ThirdPersonCamera;
  private readonly sun: THREE.DirectionalLight;
  private readonly physicsReady: Promise<ZonePhysics>;
  private room: ZoneRoom | null = null;
  private local: LocalPlayer | null = null;
  private readonly remotes = new Map<string, RemotePlayer>();
  private idleOrbit = 0;
  private statsTime = 0;
  private statsFrames = 0;
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas);
    this.sun = createSky(this.engine.scene);
    this.engine.scene.add(createTerrain());
    this.camera = new ThirdPersonCamera(this.engine.camera, canvas);

    this.physicsReady = loadRapier().then((rapier) => {
      const physics = new ZonePhysics(rapier);
      this.engine.scene.add(createProps(physics.layout));
      this.camera.physics = physics;
      return physics;
    });
    preloadCharacters(CHARACTER_MODELS);

    this.engine.onUpdate((dt) => this.update(dt));
    this.engine.start();
  }

  /** Går ind i verden med en figur. */
  async connect(token: string, characterId: number) {
    if (this.room) return;
    setUiState({ status: "connecting", error: null, chat: [] });
    try {
      const [physics, room] = await Promise.all([this.physicsReady, joinZone(token, characterId)]);
      this.room = room;
      this.bindRoom(room, physics);
      setUiState({ status: "connected" });
    } catch (err) {
      console.error(err);
      setUiState({ status: "idle", error: describeJoinError(err) });
    }
  }

  /** Forlader verden (figuren gemmes af serveren) og går tilbage til menuen. */
  leave() {
    void this.room?.leave(true);
  }

  private update(dt: number) {
    if (this.local) {
      this.local.update(dt);
      this.camera.update(this.local.renderPosition, dt);
      this.followSun(this.local.renderPosition);
    } else {
      // Før login: langsom kameratur rundt om landsbypladsen.
      this.idleOrbit += dt * 0.05;
      const cam = this.engine.camera;
      cam.position.set(Math.sin(this.idleOrbit) * 28, 12, Math.cos(this.idleOrbit) * 28);
      cam.lookAt(0, 2, 0);
    }
    this.local?.view.update(dt);
    const now = performance.now();
    for (const r of this.remotes.values()) {
      r.update(now);
      r.view.update(dt);
    }
    this.updateStats(dt);
  }

  private updateStats(dt: number) {
    this.statsFrames++;
    this.statsTime += dt;
    if (this.statsTime < 0.5) return;
    setUiState({
      fps: Math.round(this.statsFrames / this.statsTime),
      drawCalls: this.engine.renderer.info.render.calls,
      correction: this.local?.lastCorrection ?? 0,
    });
    this.statsFrames = 0;
    this.statsTime = 0;
  }

  /** Skyggekameraet følger spilleren, så skyggerne er skarpe omkring figuren. */
  private followSun(center: THREE.Vector3) {
    this.sun.target.position.copy(center);
    this.sun.position.set(center.x + 30, center.y + 50, center.z + 20);
  }

  private bindRoom(room: ZoneRoom, physics: ZonePhysics) {
    const callbacks = Callbacks.get(room);

    callbacks.listen("zoneId", (zoneId) => setUiState({ zoneId }));

    // onChange kan kaldes, mens en opdatering stadig afkodes (fx ny position
    // men gammelt `ack`). Derfor noteres ændrede spillere her og behandles
    // først i onStateChange, når hele opdateringen er læst.
    const changed = new Map<string, () => void>();
    room.onStateChange(() => {
      for (const apply of changed.values()) apply();
      changed.clear();
    });

    callbacks.onAdd("players", (player, sessionId) => {
      const model = isCharacterModel(player.model) ? player.model : "knight";
      const isLocal = sessionId === room.sessionId;
      const view = new CharacterView(player.name, model, isLocal);
      this.engine.scene.add(view.root);

      if (isLocal) {
        // Serveren normaliserer navnet, så vi viser dens version.
        setUiState({ playerName: player.name });
        const send = (inputs: WireInput[]) => room.send(Msg.Input, { inputs } satisfies InputPacket);
        const local = new LocalPlayer(physics, view, this.keyboard, this.camera, send, serverCharacterState(player));
        this.local = local;
        callbacks.onChange(player, () => changed.set(sessionId, () => local.reconcile(serverCharacterState(player))));
      } else {
        const remote = new RemotePlayer(view);
        const snapshot = () => ({
          x: player.x,
          y: player.y,
          z: player.z,
          rotY: player.rotY,
          locomotion: asLocomotion(player.locomotion),
        });
        remote.push(snapshot());
        callbacks.onChange(player, () => changed.set(sessionId, () => remote.push(snapshot())));
        this.remotes.set(sessionId, remote);
      }
      setUiState({ playerCount: room.state.players.size });
    });

    callbacks.onRemove("players", (_player, sessionId) => {
      changed.delete(sessionId);
      this.remotes.get(sessionId)?.view.dispose();
      this.remotes.delete(sessionId);
      setUiState({ playerCount: room.state.players.size });
    });

    room.onMessage(Msg.Chat, (msg: ChatMessage) => addChatLine(msg.from, msg.text));

    const measurePing = () => room.ping((ms) => setUiState({ ping: Math.round(ms) }));
    measurePing();
    this.pingTimer = setInterval(measurePing, 3000);

    room.onLeave((code) => {
      if (this.pingTimer) clearInterval(this.pingTimer);
      for (const r of this.remotes.values()) r.view.dispose();
      this.remotes.clear();
      this.local?.dispose();
      this.local = null;
      this.room = null;
      setUiState({ status: "idle", error: describeLeave(code), playerCount: 0, ping: null });
    });
  }

  /** Send en chatbesked til zonen. */
  sendChat(text: string) {
    const trimmed = text.trim();
    if (trimmed) this.room?.send(Msg.Chat, { text: trimmed });
  }

  /** Til debug-overlay og tests. */
  debugInfo(): { x: number; y: number; z: number; locomotion: Locomotion } | null {
    if (!this.local) return null;
    const s = this.local.body.state;
    return { x: s.x, y: s.y, z: s.z, locomotion: s.locomotion };
  }
}

/** Serverens egne fejlbeskeder er på dansk og slutter med punktum; dem viser vi direkte. */
function describeJoinError(err: unknown): string {
  const message = err instanceof Error ? err.message : "";
  if (/^[A-ZÆØÅ].*\.$/.test(message)) return message;
  return "Kunne ikke forbinde til serveren. Kører den?";
}

function describeLeave(code: number): string | null {
  switch (code) {
    case LeaveCode.Consented:
      return null;
    case LeaveCode.LoggedInElsewhere:
      return "Figuren blev logget ind et andet sted.";
    case LeaveCode.ServerShutdown:
    case LeaveCode.DevRestart:
      return "Serveren genstarter. Prøv igen om lidt.";
    default:
      return "Forbindelsen til serveren blev afbrudt.";
  }
}
