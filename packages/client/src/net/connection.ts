import { Callbacks, Client, type Room } from "@colyseus/sdk";
import { DEFAULT_SERVER_PORT, ZONE_ROOM, ZoneState } from "@onlinerpg/shared";

export type ZoneRoom = Room<any, ZoneState>;

function serverUrl(): string {
  const fromEnv = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (fromEnv) return fromEnv;
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  return `${protocol}://${location.hostname}:${DEFAULT_SERVER_PORT}`;
}

const client = new Client(serverUrl());

export async function joinZone(name: string): Promise<ZoneRoom> {
  return client.joinOrCreate(ZONE_ROOM, { name }, ZoneState);
}

export { Callbacks };
