import { defineRoom, defineServer } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { DEFAULT_SERVER_PORT, ZONE_ROOM } from "@onlinerpg/shared";
import { ZoneRoom } from "./rooms/ZoneRoom";

const port = Number(process.env.PORT ?? DEFAULT_SERVER_PORT);

const server = defineServer({
  transport: new WebSocketTransport(),
  rooms: {
    [ZONE_ROOM]: defineRoom(ZoneRoom, { zoneId: "start" }),
  },
});

await server.listen(port);
console.log(`Spilserver lytter på port ${port}`);
