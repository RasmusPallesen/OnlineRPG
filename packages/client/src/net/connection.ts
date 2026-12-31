import { Callbacks, Client, type Room } from "@colyseus/sdk";
import { DEFAULT_SERVER_PORT, ZoneState, zoneRoomName, type ZoneId, type ZoneJoinOptions } from "@onlinerpg/shared";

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

/** Går ind i zonen med en figur. Tokenet sendes med, så serveren ved hvem vi er. */
export async function joinZone(token: string, characterId: number, zone: ZoneId = "start"): Promise<ZoneRoom> {
  client.auth.token = token;
  return client.joinOrCreate(zoneRoomName(zone), { characterId, loading: true } satisfies ZoneJoinOptions, ZoneState);
}

export { Callbacks };
