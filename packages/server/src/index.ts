import { defineRoom, defineServer } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { DEFAULT_SERVER_PORT, ZONE_ROOM } from "@onlinerpg/shared";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ZoneRoom } from "./rooms/ZoneRoom";

const port = Number(process.env.PORT ?? DEFAULT_SERVER_PORT);

/**
 * Mappen med den byggede klient. I produktion leverer spilserveren selv
 * klientens filer, så alt kører på ét domæne og én port.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(process.env.CLIENT_DIST ?? path.join(here, "../../client/dist"));
const serveClient = fs.existsSync(path.join(clientDist, "index.html"));

const server = defineServer({
  transport: new WebSocketTransport(),
  rooms: {
    [ZONE_ROOM]: defineRoom(ZoneRoom, { zoneId: "start" }),
  },
  express: (app) => {
    app.get("/health", (_req, res) => {
      res.json({ ok: true });
    });
    if (serveClient) {
      // Filnavne med hash kan caches for evigt; index.html skal altid hentes frisk.
      app.use(
        "/assets",
        express.static(path.join(clientDist, "assets"), { immutable: true, maxAge: "1y" }),
      );
      app.use(express.static(clientDist, { maxAge: "1h", index: false }));
      app.get("/", (_req, res) => {
        res.setHeader("Cache-Control", "no-cache");
        res.sendFile(path.join(clientDist, "index.html"));
      });
    }
  },
});

await server.listen(port);
console.log(`Spilserver lytter på port ${port}`);
console.log(serveClient ? `Leverer klienten fra ${clientDist}` : "Klienten leveres ikke (ingen build fundet)");
