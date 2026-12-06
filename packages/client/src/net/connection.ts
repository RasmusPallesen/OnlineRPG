import { Callbacks, Client, type Room } from "@colyseus/sdk";
import { DEFAULT_SERVER_PORT, ZONE_ROOM, ZoneState, type CharacterModel } from "@onlinerpg/shared";

export type ZoneRoom = Room<any, ZoneState>;

function serverUrl(): string {
  const fromEnv = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (fromEnv) return fromEnv;
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  return `${protocol}://${location.hostname}:${DEFAULT_SERVER_PORT}`;
}

const client = new Client(serverUrl());

export async function joinZone(name: string, model: CharacterModel): Promise<ZoneRoom> {
  return client.joinOrCreate(ZONE_ROOM, { name, model }, ZoneState);
}

export { Callbacks };
