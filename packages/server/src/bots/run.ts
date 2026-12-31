import { ZONES, applyContent, createNavigation } from "@onlinerpg/shared";
import { Bot } from "./Bot";
import { Gatherings } from "./gathering";
import type { FromBots, ToBots } from "./protocol";
import { BOT_ZONE } from "./world";

/**
 * Bottenes egen proces, startet af BotManager. De er uden for spilserveren, så deres hjerner ikke tæller med i
 * serverens belastning, og de når den kun gennem en almindelig forbindelse. Dør serveren, stopper de selv.
 */
const STEP_MS = 50;
/** Tid mellem to, der logger ind, så de ikke kommer på én gang. */
const JOIN_EVERY_MS = 400;
const LORE_EVERY_MS = 3000;

const bots: Bot[] = [];
let stopping = false;
const tell = (message: FromBots) => void (process.connected && process.send?.(message));

async function start({ url, content, seats }: Extract<ToBots, { type: "start" }>) {
  applyContent(content);
  const zone = ZONES[BOT_ZONE];
  const nav = createNavigation(zone.layout(), zone);
  const circle = new Gatherings(nav, bots);
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.5);
    last = now;
    circle.step(dt);
    for (const b of bots) b.step(dt);
  }, STEP_MS);
  setInterval(() => tell({ type: "report", bots: bots.map((b) => b.report) }), 1000);
  // Det, de har lært, huskes af serveren, til bottene startes igen.
  const sent = new Map<Bot, number>();
  setInterval(() => {
    for (const b of bots) {
      if (sent.get(b) === b.lore.version) continue;
      sent.set(b, b.lore.version);
      tell({ type: "lore", characterId: b.report.characterId, lore: b.lore.toJSON() });
    }
  }, LORE_EVERY_MS);
  for (const seat of seats) {
    if (stopping) return;
    const mates = seat.leader === seat.name ? seats.filter((s) => s.leader === seat.name && s !== seat).map((s) => s.name) : [];
    const bot = new Bot(seat, url, nav, (characterId, goal) => tell({ type: "stuck", characterId, goal }), mates, circle);
    bots.push(bot);
    await bot.join().catch((err: unknown) => {
      bot.report.doing = "kunne ikke logge ind";
      console.warn(`[bots] ${seat.name} kunne ikke logge ind:`, err instanceof Error ? err.message : err);
    });
    await new Promise((r) => setTimeout(r, JOIN_EVERY_MS));
  }
}

async function stop() {
  if (stopping) return;
  stopping = true;
  await Promise.race([Promise.allSettled(bots.map((b) => b.leave())), new Promise((r) => setTimeout(r, 4000))]);
  process.exit(0);
}

process.on("message", (message: ToBots) => void (message.type === "start" ? start(message) : stop()));
// Forbindelsen til serverprocessen er væk: den er lukket eller startet igen.
process.on("disconnect", () => process.exit(0));
// Ctrl+C rammer begge processer; serveren beder selv om et ordentligt stop.
process.on("SIGINT", () => {});
