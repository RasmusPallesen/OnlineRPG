import { Callbacks, Client, type Room } from "@colyseus/sdk";
import { DEFAULT_SERVER_PORT, ZONE_ROOM, ZoneState, type CharacterModel } from "@onlinerpg/shared";

export type ZoneRoom = Room<any, ZoneState>;

/**
 * Hvor spilserveren findes:
 * - VITE_SERVER_URL, hvis den er sat ved build.
 * - Under udvikling: samme maskine, port 2567 (Vite kører selv på 5173).
 * - I produktion: samme domæne som siden, fordi serveren også leverer klienten.
 */
function serverUrl(): string {
  const fromEnv = import.meta.env.VITE_SERVER_URL;
  if (fromEnv) return fromEnv;
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  if (import.meta.env.DEV) return `${protocol}://${location.hostname}:${DEFAULT_SERVER_PORT}`;
  return `${protocol}://${location.host}`;
}

const client = new Client(serverUrl());

export async function joinZone(name: string, model: CharacterModel): Promise<ZoneRoom> {
  return client.joinOrCreate(ZONE_ROOM, { name, model }, ZoneState);
}

export { Callbacks };
