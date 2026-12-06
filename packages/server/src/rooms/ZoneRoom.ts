import { Room, type Client } from "@colyseus/core";
import {
  MAX_PLAYERS_PER_ZONE,
  PlayerState,
  SERVER_TICK_RATE,
  ZoneState,
  isCharacterModel,
  normalizePlayerName,
  terrainHeight,
  type CharacterModel,
} from "@onlinerpg/shared";

export interface JoinOptions {
  name?: string;
  model?: string;
}

interface AuthData {
  name: string;
  model: CharacterModel;
}

/** Radius omkring spawnpunktet hvor nye spillere placeres. */
const SPAWN_RADIUS = 6;

/**
 * Én zone i den delte verden. Serveren ejer al state; klienter
 * modtager ændringer automatisk via Colyseus' state-synkronisering.
 */
export class ZoneRoom extends Room<{ state: ZoneState }> {
  override maxClients = MAX_PLAYERS_PER_ZONE;

  override onCreate(options: { zoneId?: string }) {
    this.setState(new ZoneState({ zoneId: options.zoneId ?? "start" }));
    this.patchRate = 1000 / SERVER_TICK_RATE;
  }

  override onAuth(_client: Client, options: JoinOptions) {
    const name = normalizePlayerName(options?.name);
    if (!name) throw new Error("Ugyldigt navn");
    const model = isCharacterModel(options?.model) ? options.model : "knight";
    return { name, model } satisfies AuthData;
  }

  override onJoin(client: Client, _options: JoinOptions, auth: AuthData) {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.random() * SPAWN_RADIUS;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const player = new PlayerState({
      name: auth.name,
      model: auth.model,
      x,
      y: terrainHeight(x, z),
      z,
      rotY: Math.random() * Math.PI * 2,
    });
    this.state.players.set(client.sessionId, player);
    console.log(`[zone:${this.state.zoneId}] ${auth.name} kom ind (${this.clients.length} online)`);
  }

  override onLeave(client: Client) {
    const player = this.state.players.get(client.sessionId);
    this.state.players.delete(client.sessionId);
    console.log(`[zone:${this.state.zoneId}] ${player?.name ?? client.sessionId} forlod zonen`);
  }
}
