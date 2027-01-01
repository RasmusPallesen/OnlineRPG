/**
 * Chatkommandoer. Alt der starter med "/" er en kommando; resten er almindelig
 * tale til zonen. Serveren fortolker dem (klienten sender teksten som den er).
 */
import { CRAFTS, CRAFT_IDS, MAX_CRAFT_LEVEL, MAX_GRIP, type CraftId } from "./crafting/progress";
import { ZONE_IDS, type ZoneId } from "./world/zones";
import { WEATHER_IDS, WEATHER_NAMES, type WeatherId } from "./world/weather";
import { parseClock, sunWord } from "./world/daycycle";
import { parseDateJump, type DateJump } from "./world/calendar";

export type ChatCommand =
  | { kind: "say"; text: string }
  | { kind: "tell"; to: string; text: string }
  | { kind: "reply"; text: string }
  | { kind: "group"; text: string }
  | { kind: "invite"; name: string }
  | { kind: "accept" }
  | { kind: "decline" }
  | { kind: "leave" }
  | { kind: "kick"; name: string }
  | { kind: "promote"; name: string }
  | { kind: "help" }
  /** Kun for spilmesterens administratorer (se ZoneRoom): bed spilmesteren om et kald. */
  | { kind: "ai" }
  /** Gør makkerens (eller det valgte medlems) mål til ens eget; klienten klarer det selv. */
  | { kind: "assist" }
  /** Bed en spiller om at handle (/handel navn). */
  | { kind: "trade"; name: string }
  /** Kun for administratorerne: sæt vejret (/vejr skyfrit 20) eller se det nuværende (/vejr). */
  | { kind: "weather"; id: WeatherId | null; minutes: number }
  /**
   * Kun for administratorerne: døgnet for alle. /tid viser klokken; /tid 22 stiller den (døgnet kører videre);
   * /tid 22 fast fastholder den; /tid nulstil giver døgnet tilbage til naturen.
   */
  | { kind: "clock"; action: "show" }
  | { kind: "clock"; action: "reset" }
  | { kind: "clock"; action: "set"; phase: number; sun?: "rise" | "set"; freeze: boolean }
  /** /dato 14 marts 3, /dato år 2, /dato +10 dage, /dato fuldmåne: spring i kalenderen for alle. */
  | { kind: "clock"; action: "jump"; jump: DateJump; freeze: boolean }
  /** Kun for administratorerne: gå til en zone (/gaa slot) eller se zonerne (/gaa). `zone` er null uden argument. */
  | { kind: "goto"; zone: ZoneId | null }
  /** Kun for administratorerne: teleportér til et punkt i den zone, man står i (/gå 120 -45). */
  | { kind: "teleport"; x: number; z: number }
  /** Kun for administratorerne: skift usynlighed (/usynlig) så monstre og andre spillere ikke ser dig. */
  | { kind: "invisible" }
  /** Kun for administratorerne: sæt et fags niveau og håndelag (/fag smedning 12 3). */
  | { kind: "craft"; craft: CraftId; level: number; grip: number | null }
  /** Kun for administratorerne: fyld materialepungen (/materialer). */
  | { kind: "materials"; n: number }
  /** Kun for administratorerne: goblinernes trussel (/pagt), sæt den (/pagt 95), slut pagten (/pagt start) eller bryd den (/pagt slut). */
  | { kind: "pact"; set: number | "start" | "end" | null }
  /** Kun for administratorerne på en udviklers egen maskine: simulerede spillere (/bots). `who` er et navn eller et nummer. */
  | { kind: "bots"; action: "status" | "list" | "stop" | "clear" }
  | { kind: "bots"; action: "start"; n: number | null }
  | { kind: "bots"; action: "info" | "goto"; who: string }
  /** Uden navn: at holde op med at følge (follow), eller det, de ved tilsammen (lore). */
  | { kind: "bots"; action: "follow" | "lore"; who: string | null }
  | { kind: "error"; message: string };

/** Ord til /tid og /dato. */
const RESET_WORDS = ["nulstil", "normal", "natur", "reset", "slip"];
const FREEZE_WORDS = ["fast", "lås", "laas", "stop", "frys"];

/** Kaldenavne til /gå. */
const ZONE_ALIASES: Record<string, ZoneId> = {
  lindevang: "start", ravneskoven: "ravenwood", skoven: "ravenwood", dalen: "valley", floddal: "valley", byen: "start", krypten: "catacombs", katakomberne: "catacombs", lindevangskrypten: "crypt", askeheden: "wastes", heden: "wastes", slot: "castle_ground", slottet: "castle_ground", castle: "castle_ground", kælder: "castle_dungeon", kaelder: "castle_dungeon", kælderen: "castle_dungeon", fangekælderen: "castle_dungeon", fangekaelderen: "castle_dungeon",
};

const ALIASES: Record<string, string> = {
  s: "say", say: "say",
  t: "tell", tell: "tell", w: "tell", whisper: "tell", hvisk: "tell",
  r: "reply", reply: "reply", svar: "reply",
  g: "group", gruppe: "group", p: "group", party: "group",
  invite: "invite", inviter: "invite", inv: "invite",
  accept: "accept", acceptér: "accept", accepter: "accept",
  decline: "decline", afvis: "decline",
  leave: "leave", forlad: "leave",
  kick: "kick", smid: "kick",
  lead: "promote", leder: "promote", overdrag: "promote", promote: "promote",
  help: "help", hjælp: "help", "?": "help",
  ai: "ai",
  vejr: "weather", weather: "weather",
  tid: "clock", klokken: "clock", time: "clock", døgn: "clock",
  dato: "date", dag: "date", kalender: "date",
  gaa: "goto", gå: "goto", goto: "goto", tp: "goto", teleport: "goto", teleporter: "goto", teleportér: "goto",
  usynlig: "invisible", usynlighed: "invisible", invis: "invisible", invisible: "invisible",
  pagt: "pact", goblinpagt: "pact",
  assist: "assist", assister: "assist", ass: "assist",
  fag: "craft", materialer: "materials", materiale: "materials",
  bots: "bots", bot: "bots",
  handel: "trade", trade: "trade", handle: "trade",
};

/** Ordene efter /bots. */
const BOT_WORDS: Record<string, "status" | "list" | "stop" | "clear" | "start" | "goto" | "follow" | "info" | "lore"> = {
  status: "status", liste: "list", list: "list", alle: "list", stop: "stop", start: "start", slet: "clear",
  gå: "goto", gaa: "goto", til: "goto", følg: "follow", foelg: "follow", info: "info", viden: "lore",
};
export const BOTS_HELP =
  "Bots: /bots start [antal]: slip simulerede spillere løs i Dalen · /bots: overblik og serverens belastning · /bots liste: dem alle · /bots navn (eller nummer): alt om én · /bots gå navn: gå hen til den · /bots følg navn: følg efter den (/bots følg stop) · /bots gå bål: hen til et lejrbål, de sidder ved · /bots viden [navn]: hvad de har lært, og af hvem · /bots stop · /bots slet: slet deres figurer";

export const CHAT_HELP = [
  "/t navn tekst: privat besked · /r tekst: svar på den sidste · /g tekst: skriv til gruppen · /s tekst: sig det til alle",
  "/assist: gør din makkers mål til dit (tast T) · /handel navn: bed en spiller om at bytte udstyr og penge",
  "/invite navn: inviter til gruppe (op til 6) · /accept og /decline · /leave: forlad gruppen · /kick navn: smid ud (lederen) · /leder navn: overdrag lederskabet",
];

/** Et koordinat til /gå: "120 -45", "120,-45", "(120, -45)" eller "x 120 z -45". Decimaler skrives med punktum. */
const COORDINATE = /^\(?\s*(?:x\s*[:=]?\s*)?([-+]?\d+(?:\.\d+)?)\s*(?:[,;]\s*|\s)(?:z\s*[:=]?\s*)?([-+]?\d+(?:\.\d+)?)\s*\)?$/;

/** Fortolker en (renset) chattekst. */
export function parseChat(text: string): ChatCommand {
  if (!text.startsWith("/")) return { kind: "say", text };
  const [head = "", ...rest] = text.slice(1).split(" ");
  const cmd = ALIASES[head.toLocaleLowerCase("da")];
  const arg = rest.join(" ").trim();
  switch (cmd) {
    case "say":
      return arg ? { kind: "say", text: arg } : { kind: "error", message: "Skriv noget efter /s." };
    case "tell": {
      const [to = "", ...message] = arg.split(" ");
      const body = message.join(" ").trim();
      return to && body ? { kind: "tell", to, text: body } : { kind: "error", message: "Brug: /t navn tekst" };
    }
    case "reply":
      return arg ? { kind: "reply", text: arg } : { kind: "error", message: "Brug: /r tekst" };
    case "group":
      return arg ? { kind: "group", text: arg } : { kind: "error", message: "Skriv noget efter /g." };
    case "invite":
      return arg ? { kind: "invite", name: arg } : { kind: "error", message: "Brug: /invite navn" };
    case "promote":
      return arg ? { kind: "promote", name: arg } : { kind: "error", message: "Brug: /leder navn" };
    case "kick":
      return arg ? { kind: "kick", name: arg } : { kind: "error", message: "Brug: /kick navn" };
    case "accept":
    case "decline":
    case "leave":
    case "help":
    case "ai":
      return { kind: cmd };
    case "assist":
      return { kind: "assist" };
    case "trade":
      return arg ? { kind: "trade", name: arg } : { kind: "error", message: "Brug: /handel navn" };
    case "weather": {
      const [word = "", mins = ""] = arg.toLocaleLowerCase("da").split(/\s+/);
      if (!word) return { kind: "weather", id: null, minutes: 0 };
      const id = WEATHER_IDS.find((w) => w === word) ?? WEATHER_IDS.find((w) => WEATHER_NAMES[w].toLocaleLowerCase("da").replace(/\s/g, "") === word.replace(/\s/g, ""));
      const aliases: Record<string, WeatherId> = { skyfrit: "clear", klart: "clear", sol: "clear", let: "fair", skyet: "overcast", regn: "drizzle", uvejr: "storm", storm: "storm", tåge: "fog", taage: "fog" };
      const found = id ?? aliases[word];
      if (!found) return { kind: "error", message: `Brug: /vejr [${WEATHER_IDS.join("|")}] [minutter]` };
      const minutes = Number(mins);
      return { kind: "weather", id: found, minutes: Number.isFinite(minutes) && minutes >= 1 ? Math.min(Math.round(minutes), 240) : 30 };
    }
    case "clock": {
      const words = arg.toLocaleLowerCase("da").split(/\s+/).filter(Boolean);
      if (words.length === 0) return { kind: "clock", action: "show" };
      if (RESET_WORDS.includes(words[0]!)) return { kind: "clock", action: "reset" };
      const freeze = words.slice(1).some((w) => FREEZE_WORDS.includes(w));
      const phase = parseClock(words[0]!);
      const sun = sunWord(words[0]!);
      if (phase === null) return { kind: "error", message: "Brug: /tid [timer, fx 22 eller 6:30, eller nat|morgen|middag|solnedgang|aften] [fast] · /tid nulstil" };
      return { kind: "clock", action: "set", phase, ...(sun && { sun }), freeze };
    }
    case "date": {
      const words = arg.toLocaleLowerCase("da").split(/\s+/).filter(Boolean);
      if (words.length === 0) return { kind: "clock", action: "show" };
      if (RESET_WORDS.includes(words[0]!)) return { kind: "clock", action: "reset" };
      const jump = parseDateJump(words.filter((w) => !FREEZE_WORDS.includes(w)).join(" "));
      if (!jump) return { kind: "error", message: "Brug: /dato 14 marts 3 (også bare 14, marts eller år 3) · /dato +10 dage|måneder|år · /dato sommer · /dato fuldmåne|nymåne · evt. kl 22 og fast · /dato nulstil. Hver måned har 30 dage." };
      return { kind: "clock", action: "jump", jump, freeze: words.some((w) => FREEZE_WORDS.includes(w)) };
    }
    case "craft": {
      const [word = "", lvl = "", grip = ""] = arg.toLocaleLowerCase("da").split(/\s+/);
      const craft = CRAFT_IDS.find((c) => c === word || CRAFTS[c].name.toLocaleLowerCase("da") === word);
      const level = Number(lvl);
      if (!craft || !Number.isInteger(level) || level < 1 || level > MAX_CRAFT_LEVEL) return { kind: "error", message: `Brug: /fag ${CRAFT_IDS.map((c) => CRAFTS[c].name.toLowerCase()).join("|")} 1-${MAX_CRAFT_LEVEL} [håndelag 1-${MAX_GRIP}]` };
      const g = Number(grip);
      return { kind: "craft", craft, level, grip: grip && Number.isInteger(g) ? Math.min(Math.max(g, 1), MAX_GRIP) : null };
    }
    case "materials": {
      const n = Number(arg);
      return { kind: "materials", n: Number.isInteger(n) && n > 0 ? Math.min(n, 999) : 50 };
    }
    case "bots": {
      const [word = "", ...more] = arg.split(/\s+/);
      const action = word ? BOT_WORDS[word.toLocaleLowerCase("da")] : "status";
      // Alt andet er et navn eller et nummer: /bots Frida, /bots 7.
      if (!action) return { kind: "bots", action: "info", who: word };
      const who = more[0] ?? "";
      if (action === "start") {
        const n = Number(who);
        if (who && !(Number.isInteger(n) && n > 0)) return { kind: "error", message: "Brug: /bots start [antal]" };
        return { kind: "bots", action, n: who ? n : null };
      }
      if (action === "follow" && who.toLocaleLowerCase("da") === "stop") return { kind: "bots", action, who: null };
      if (action === "lore") return { kind: "bots", action, who: who || null };
      if (action === "goto" || action === "follow" || action === "info") return who ? { kind: "bots", action, who } : { kind: "error", message: `Brug: /bots ${word} navn (eller nummer)` };
      return { kind: "bots", action };
    }
    case "invisible":
      return { kind: "invisible" };
    case "pact": {
      const word = arg.toLocaleLowerCase("da");
      if (!word) return { kind: "pact", set: null };
      if (word === "start" || word === "slut") return { kind: "pact", set: word === "start" ? "start" : "end" };
      const n = Number(word);
      return Number.isFinite(n) && n >= 0 && n <= 100 ? { kind: "pact", set: n } : { kind: "error", message: "Brug: /pagt [0-100|start|slut]" };
    }
    case "goto": {
      if (!arg) return { kind: "goto", zone: null };
      const word = arg.toLocaleLowerCase("da");
      const point = COORDINATE.exec(word);
      if (point) return { kind: "teleport", x: Number(point[1]), z: Number(point[2]) };
      if (/\d/.test(word)) return { kind: "error", message: "Brug: /gå x z, fx /gå 120 -45 (decimaler med punktum)." };
      const zone = ZONE_IDS.find((z) => z === word) ?? ZONE_ALIASES[word];
      return zone ? { kind: "goto", zone } : { kind: "error", message: `Ukendt zone. Brug: /gå ${ZONE_IDS.join("|")} eller /gå x z` };
    }
    default:
      return { kind: "error", message: `Ukendt kommando: /${head}. Skriv /hjælp for en oversigt.` };
  }
}
