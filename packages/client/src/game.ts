import * as THREE from "three";
import {
  CHARACTER_MODELS,
  ZonePhysics,
  isCharacterModel,
  loadRapier,
  terrainHeight,
  type CharacterModel,
  type Locomotion,
} from "@onlinerpg/shared";
import { CharacterView } from "./engine/CharacterView";
import { Engine } from "./engine/Engine";
import { ThirdPersonCamera } from "./engine/ThirdPersonCamera";
import { preloadCharacters } from "./engine/assets";
import { createProps, createSky, createTerrain } from "./engine/environment";
import { Keyboard } from "./input/Keyboard";
import { Callbacks, joinZone, type ZoneRoom } from "./net/connection";
import { LocalPlayer } from "./player/LocalPlayer";
import { setUiState } from "./ui/store";

interface RemotePlayer {
  view: CharacterView;
}

/**
 * Binder motor, fysik, netværk og UI sammen.
 * M1: egen figur styres lokalt; andre spillere vises hvor de spawnede.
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

  async connect(name: string, model: CharacterModel) {
    setUiState({ status: "connecting", error: null });
    try {
      const [physics, room] = await Promise.all([this.physicsReady, joinZone(name, model)]);
      this.room = room;
      this.bindRoom(room, physics);
      setUiState({ status: "connected" });
    } catch (err) {
      console.error(err);
      setUiState({ status: "error", error: describeError(err) });
    }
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
    for (const r of this.remotes.values()) r.view.update(dt);
    this.updateStats(dt);
  }

  private updateStats(dt: number) {
    this.statsFrames++;
    this.statsTime += dt;
    if (this.statsTime < 0.5) return;
    setUiState({
      fps: Math.round(this.statsFrames / this.statsTime),
      drawCalls: this.engine.renderer.info.render.calls,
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

    callbacks.onAdd("players", (player, sessionId) => {
      const model = isCharacterModel(player.model) ? player.model : "knight";
      const isLocal = sessionId === room.sessionId;
      const view = new CharacterView(player.name, model, isLocal);
      this.engine.scene.add(view.root);

      if (isLocal) {
        // Serveren normaliserer navnet, så vi viser dens version.
        setUiState({ playerName: player.name });
        this.local = new LocalPlayer(physics, view, this.keyboard, this.camera, player);
      } else {
        const place = () => view.setTransform(player.x, terrainHeight(player.x, player.z), player.z, player.rotY);
        place();
        callbacks.onChange(player, place);
        this.remotes.set(sessionId, { view });
      }
      setUiState({ playerCount: room.state.players.size });
    });

    callbacks.onRemove("players", (_player, sessionId) => {
      this.remotes.get(sessionId)?.view.dispose();
      this.remotes.delete(sessionId);
      setUiState({ playerCount: room.state.players.size });
    });

    room.onLeave(() => {
      for (const r of this.remotes.values()) r.view.dispose();
      this.remotes.clear();
      this.local?.dispose();
      this.local = null;
      this.room = null;
      setUiState({ status: "error", error: "Forbindelsen til serveren blev afbrudt.", playerCount: 0 });
    });
  }

  /** Til debug-overlay og tests. */
  debugInfo(): { x: number; y: number; z: number; locomotion: Locomotion } | null {
    if (!this.local) return null;
    const s = this.local.body.state;
    return { x: s.x, y: s.y, z: s.z, locomotion: s.locomotion };
  }
}

function describeError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (/navn/i.test(message)) return "Navnet skal være 3–16 bogstaver (ingen tal eller mellemrum).";
  return "Kunne ikke forbinde til serveren. Kører den?";
}
