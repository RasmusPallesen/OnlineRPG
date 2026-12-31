import { defineRoom, defineServer } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { DEFAULT_SERVER_NAME, DEFAULT_SERVER_PORT, ZONE_IDS, type ServerInfo, applyContent, sanitizeContent, zoneRoomName } from "@onlinerpg/shared";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AccountService } from "./auth/AccountService";
import { createApiRouter } from "./auth/api";
import { BotManager, botsAllowed } from "./bots/BotManager";
import { MemoryStore } from "./data/memoryStore";
import { PostgresStore } from "./data/postgresStore";
import type { Store } from "./data/store";
import { OnlineCharacters } from "./rooms/OnlineCharacters";
import { ZoneRoom } from "./rooms/ZoneRoom";
import { setWorldTally } from "./game/worldTally";
import { GameMaster, GM_DEFAULTS, cliRunner, loadGeneratedContent } from "./game/GameMaster";
import { onlineSnapshot } from "./game/gmBus";
import { WorldService, chooseWorldSession, parseSessionChoice } from "./game/WorldService";
import { warmNavigation } from "./game/ZoneWorld";
import { TownEvents } from "./game/TownEvents";
import { WeatherService } from "./game/WeatherService";
import { BankService } from "./game/BankService";
import { ClockService } from "./game/ClockService";
import { setServices } from "./services";

const port = Number(process.env.PORT ?? DEFAULT_SERVER_PORT);

/**
 * Med DATABASE_URL gemmes konti og figurer i Postgres. Uden den (lokal
 * udvikling) bruges en database i hukommelsen, der tømmes ved genstart.
 */
async function createStore(): Promise<Store> {
  const url = process.env.DATABASE_URL;
  if (url) return PostgresStore.connect(url);
  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL skal være sat i produktion");
  }
  console.warn("DATABASE_URL er ikke sat: konti og figurer gemmes kun i hukommelsen.");
  return new MemoryStore();
}

const store = await createStore();

/** NPC'er, quests og bytte kommer fra databasen. Ændringer kræver, at serveren genstartes. */
const { content, warnings } = sanitizeContent(await store.loadContent());
for (const warning of warnings) console.warn(`[indhold] ${warning}`);
applyContent(content);
console.log(
  `Indhold: ${content.npcs.length} NPC'er, ${content.quests.length} quests, ${content.loot.length} bytte-tabeller, ${content.gear.length} udstyrsregler`,
);

/**
 * Verdenstilstanden (krigen mellem husene) hører til en session. Ved start vælges, om den
 * seneste session fortsætter (standard), eller en ny begynder: WORLD_SESSION=continue|new|<nummer>.
 * Spillernes figurer, udstyr og husomdømme berøres ikke af en ny session.
 */
const world = await WorldService.open(store, await chooseWorldSession(store, parseSessionChoice(process.env.WORLD_SESSION)));
world.start();
setWorldTally(world);
console.log(`Verden: ${world.session.label} (nr. ${world.session.id}). Sæt WORLD_SESSION=new for at begynde en ny, eller et nummer for at åbne en ældre.`);

// Det spilmesteren har skabt: genstande fra alle sessioner, resten fra den valgte.
const generated = await loadGeneratedContent(store, world.session.id);
console.log(
  `Spilmester: ${generated.items} genstande, ${generated.content.monsters.length} monstre og ${generated.content.quests.length} quests fra sessionen`,
);

/**
 * AI-spilmesteren kalder Claude Code CLI'en (abonnementet) højst hvert GM_INTERVAL_MINUTES (standard 30) minut,
 * når der er spillere online. GM_ENABLED=false slår timeren fra (/ai virker stadig for administratorerne).
 */
const gmInterval = Number(process.env.GM_INTERVAL_MINUTES) > 0 ? Number(process.env.GM_INTERVAL_MINUTES) * 60_000 : GM_DEFAULTS.intervalMs;
const gmTimeout = Number(process.env.GM_TIMEOUT_SECONDS) > 0 ? Number(process.env.GM_TIMEOUT_SECONDS) * 1000 : GM_DEFAULTS.timeoutMs;
const gm = new GameMaster(store, world, onlineSnapshot, cliRunner(gmTimeout), { ...GM_DEFAULTS, intervalMs: gmInterval, timeoutMs: gmTimeout });
if (process.env.GM_ENABLED !== "false") {
  gm.start();
  console.log(`Spilmester: kalder AI'en højst hvert ${Math.round(gmInterval / 60_000)}. minut, når der er spillere online`);
}

const clock = new ClockService();
gm.clock = clock;
const weather = new WeatherService(Math.random, Date.now, () => clock.days());
weather.start();
gm.weather = weather;
// Floddals faste begivenheder (kræver ingen AI).
const townEvents = new TownEvents(world, undefined, () => clock.days());
townEvents.start();

const online = new OnlineCharacters();
const accounts = new AccountService(store, (id) => online.isOnline(id));
const banks = new BankService(store);
// Simulerede spillere (/bots) til afprøvning; aldrig i produktion.
const bots = botsAllowed(process.env) ? new BotManager(accounts, online, `ws://127.0.0.1:${port}`) : undefined;
gm.paused = () => bots?.running ?? false;
setServices({ accounts, online, banks, world, gm, weather, clock, ...(bots ? { bots } : {}) });

/** Navnet i serverlisten: SERVER_NAME, ellers standardnavnet, mærket som lokalt uden for produktion. */
const serverName =
  process.env.SERVER_NAME?.trim() || (process.env.NODE_ENV === "production" ? DEFAULT_SERVER_NAME : `${DEFAULT_SERVER_NAME} (lokal)`);

/** Der er kun denne ene server i dag; listen er klar til flere. */
function servers(): ServerInfo[] {
  const players = onlineSnapshot().count;
  return [{ name: serverName, players, bots: bots?.running ? Math.max(0, online.count - players) : 0 }];
}

/**
 * Mappen med den byggede klient. I produktion leverer spilserveren selv
 * klientens filer, så alt kører på ét domæne og én port.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(process.env.CLIENT_DIST ?? path.join(here, "../../client/dist"));
const serveClient = fs.existsSync(path.join(clientDist, "index.html"));

const server = defineServer({
  // Standard er ping hvert 3. s og afbrydelse efter 2 ubesvarede (~9 s). Det er for
  // strengt for wifi/mobilnet og faner, som browseren bremser: 5 s × 4 giver ~20 s.
  transport: new WebSocketTransport({ pingInterval: 5000, pingMaxRetries: 4 }),
  // Hver zone er sit eget rum (startzonen hedder "zone", de andre "zone_<id>").
  rooms: Object.fromEntries(ZONE_IDS.map((id) => [zoneRoomName(id), defineRoom(ZoneRoom, { zoneId: id })])),
  express: (app) => {
    // Bag Caddy/nginx: brug den rigtige klient-IP (til begrænsning af loginforsøg).
    app.set("trust proxy", ["loopback", "linklocal", "uniquelocal"]);
    app.use("/api", createApiRouter(accounts, servers));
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

server.onShutdown(async () => {
  await bots?.stop();
  gm.stop();
  townEvents.stop();
  await world.stop();
  await banks.settled();
  await store.close();
});

await server.listen(port);
console.log(`Spilserver lytter på port ${port}`);
warmNavigation();
console.log(`Database: ${store.kind === "postgres" ? "Postgres" : "kun hukommelse"}`);
console.log(serveClient ? `Leverer klienten fra ${clientDist}` : "Klienten leveres ikke (ingen build fundet)");
