import { MAX_LEVEL } from "./combat/stats";
import { FACTIONS, isFactionId, standingName, type FactionId } from "./factions";
import { ITEMS } from "./items/items";
import { QUESTS } from "./npc/quests";
import { ZONES, isZoneId, type ZoneId } from "./world/zones";
import { WASTES_ARRIVAL } from "./world/wastes";
import { FROST_ARRIVAL, FROST_EXIT } from "./world/frost";
import { FROST_PASS, VALLEY_PASS } from "./world/terrain";
import { RAVEN_ARRIVAL, RAVEN_EXIT } from "./world/ravenwood";
import { VALLEY_ARRIVAL, VALLEY_EXIT } from "./world/valley";
import { castleArrival } from "./world/castle";
import { CATACOMB_STAIR, monasteryPoint } from "./world/monastery";
import { FLODDAL_CART, FLODDAL_CART_STOP, LAKE_STOP } from "./npc/floddalNpcs";

/** Hvor man lander ved Kældertrappens fod (i kælderen) og ved skaktens låge (i Køkkenet). */
const CELLAR_FOOT = castleArrival("dungeon", "cellar_stairs");
const CELLAR_TOP = castleArrival("ground", "cellar_stairs");
/** Klosterets trappe i søndre korsarm: porten er nede i den hvælvede gang, og man kommer op på gulvet ved siden af trappen (uden for abbedens syn). */
const STAIR_MIDDLE = (CATACOMB_STAIR.e0 + CATACOMB_STAIR.e1) / 2;
const CLOISTER_GATE = monasteryPoint(STAIR_MIDDLE, CATACOMB_STAIR.n0 - 0.4);
const CLOISTER_TOP = monasteryPoint(CATACOMB_STAIR.e0 - 2.4, CATACOMB_STAIR.n1);

/**
 * Progression: hvad der kræves for at komme videre. Et krav kan sættes på en
 * port (et nyt område), en NPC (som først dukker op), en vare i en butik,
 * en linje i et monsters bytte og en quest. Alle krav skal være opfyldt.
 */

export type Requirement =
  | { type: "level"; level: number }
  /** Questen skal være afleveret. */
  | { type: "quest"; quest: string }
  /** Questen må ikke være afleveret: valget mellem to, hvor man kun kan få den ene (6.195). */
  | { type: "quest_not"; quest: string }
  /** Nøglen skal ligge på nøgleringen (den bruges ikke op). */
  | { type: "key"; item: string }
  /** Anseelsen hos fraktionen skal mindst være `min` (−2000 til 2000). */
  | { type: "faction"; faction: FactionId; min: number };

/** Det en spillers fremskridt kan svare på. */
export interface Progress {
  level: number;
  questDone(id: string): boolean;
  hasKey(id: string): boolean;
  /** Anseelse hos en fraktion. */
  standing(faction: FactionId): number;
}

export function isMet(req: Requirement, p: Progress): boolean {
  switch (req.type) {
    case "level":
      return p.level >= req.level;
    case "quest":
      return p.questDone(req.quest);
    case "quest_not":
      return !p.questDone(req.quest);
    case "key":
      return p.hasKey(req.item);
    case "faction":
      return p.standing(req.faction) >= req.min;
  }
}

/** De krav, der endnu ikke er opfyldt. */
export function unmet(reqs: readonly Requirement[] | undefined, p: Progress): Requirement[] {
  return (reqs ?? []).filter((r) => !isMet(r, p));
}

export const meets = (reqs: readonly Requirement[] | undefined, p: Progress) => unmet(reqs, p).length === 0;

/** Kravet som tekst til spilleren. */
export function describeRequirement(req: Requirement): string {
  switch (req.type) {
    case "level":
      return `Niveau ${req.level}`;
    case "quest":
      return `Quest: ${QUESTS[req.quest]?.name ?? req.quest}`;
    case "quest_not":
      return `Ikke klaret: ${QUESTS[req.quest]?.name ?? req.quest}`;
    case "key":
      return `Nøgle: ${ITEMS[req.item]?.name ?? req.item}`;
    case "faction":
      return `Anseelse hos ${FACTIONS[req.faction].name}: ${standingName(req.min)} eller bedre`;
  }
}

export const describeRequirements = (reqs: readonly Requirement[]) => reqs.map(describeRequirement).join(", ");

// --- Porte ---

/** En port: står man tæt på og opfylder kravene, flyttes man til målet. */
export interface GateDef {
  id: string;
  name: string;
  /** Zonen porten står i (udeladt: startzonen). */
  zone?: ZoneId;
  x: number;
  z: number;
  /** Zonen man kommer til (udeladt: samme zone). Er den en anden, skifter man rum. */
  toZone?: ZoneId;
  /** Hvor man står, når man er kommet igennem. */
  toX: number;
  toZ: number;
  toRotY: number;
  requires: Requirement[];
  /** Hvad der står, når man ikke må komme igennem. */
  locked: string;
}

/** Hvor tæt man skal stå på en port for at bruge den. */
export const GATE_RANGE = 4;

export const DEFAULT_GATES: readonly GateDef[] = [
  {
    id: "crypt_entrance",
    name: "Kryptens port",
    x: -34,
    z: -35,
    toZone: "crypt",
    toX: 0,
    toZ: -55,
    toRotY: 0,
    requires: [{ type: "level", level: 4 }, { type: "key", item: "crypt_key" }],
    locked: "Den tunge jernport er låst. Spalten til en stor nøgle sidder midt i den.",
  },
  {
    id: "wastes_entrance",
    name: "Askehedens pas",
    x: 66,
    z: 50,
    toZone: "wastes",
    toX: WASTES_ARRIVAL.x,
    toZ: WASTES_ARRIVAL.z,
    toRotY: Math.PI / 4,
    requires: [{ type: "level", level: 7 }],
    locked: "Passet bag den sorte sten er kun for dem, der har prøvet noget (kræver niveau 7). Heden hinsides æder svage sjæle.",
  },
  { id: "wastes_exit", name: "Ud af Askeheden", zone: "wastes", x: -98, z: -94, toZone: "start", toX: 62, toZ: 46, toRotY: -Math.PI * 0.75, requires: [], locked: "" },
  {
    id: "castle_entrance",
    name: "Vampyrfyrstens slot",
    zone: "wastes",
    x: 100,
    z: -20,
    toZone: "castle_ground",
    toX: 0,
    toZ: -74,
    toRotY: 0,
    requires: [{ type: "level", level: 12 }],
    locked: "Slotsporten er sort jern og tårner op i tågen. Kun de, der har prøvet noget (niveau 12), tør gå ind.",
  },
  { id: "castle_exit", name: "Ud af slottet", zone: "castle_ground", x: 0, z: -76.5, toZone: "wastes", toX: 96, toZ: -20, toRotY: Math.PI / 2, requires: [], locked: "" },
  // Kældertrappen: porten står foran skaktens låge i Køkkenet og ved trappens fod i Vagtstuen (castleArrival).
  {
    id: "cellar_down",
    name: "Kældertrappen",
    zone: "castle_ground",
    x: -50,
    z: -22.6,
    toZone: "castle_dungeon",
    toX: CELLAR_FOOT.x,
    toZ: CELLAR_FOOT.z,
    toRotY: CELLAR_FOOT.rotY,
    requires: [{ type: "level", level: 20 }],
    locked: "Fra skakten stiger en kulde, der ikke kommer fra stenen. Noget dernede er ældre end fyrsten. Kom tilbage, når du har prøvet mere (niveau 20).",
  },
  // Den sorte jerndør mellem Pinegangen og Ossuariet: Fangevogterens nøglering åbner til Den gamle slægts dyb.
  {
    id: "black_door",
    name: "Den sorte jerndør",
    zone: "castle_dungeon",
    x: 45,
    z: 6.2,
    toX: 45,
    toZ: 10.4,
    toRotY: 0,
    requires: [{ type: "key", item: "warden_keyring" }],
    locked: "Døren er sort jern, kold og fugtig. Bag den hvisker noget i takt med dit hjerte. Låsen er stor; nøglen hænger ved Fangevogterens bælte.",
  },
  { id: "black_door_exit", name: "Tilbage gennem jerndøren", zone: "castle_dungeon", x: 45, z: 9.8, toX: 45, toZ: 5.6, toRotY: Math.PI, requires: [], locked: "" },
  { id: "cellar_up", name: "Op til Køkkenet", zone: "castle_dungeon", x: -50, z: -31.4, toZone: "castle_ground", toX: CELLAR_TOP.x, toZ: CELLAR_TOP.z, toRotY: CELLAR_TOP.rotY, requires: [], locked: "" },
  {
    id: "library_door",
    name: "Det forbudte bibliotek",
    zone: "castle_ground",
    x: 54.5,
    z: -20,
    toX: 58.5,
    toZ: -20,
    toRotY: Math.PI / 2,
    requires: [{ type: "key", item: "library_key" }],
    locked: "Den sorte dør er låst med et sølvlås, kold at røre ved. Bibliotekaren bærer nøglen.",
  },
  { id: "library_door_exit", name: "Ud af det forbudte bibliotek", zone: "castle_ground", x: 57.5, z: -20, toX: 53.5, toZ: -20, toRotY: -Math.PI / 2, requires: [], locked: "" },
  // Frostplateauet: åbent for alle, mens det er en prøvezone.
  { id: "frost_pass", name: "Frostpasset", x: FROST_PASS.x, z: FROST_PASS.z, toZone: "frost", toX: FROST_ARRIVAL.x, toZ: FROST_ARRIVAL.z, toRotY: 0, requires: [], locked: "" },
  { id: "frost_exit", name: "Ned til Lindevang", zone: "frost", x: FROST_EXIT.x, z: FROST_EXIT.z, toZone: "start", toX: FROST_PASS.x, toZ: FROST_PASS.z - 7, toRotY: Math.PI, requires: [], locked: "" },
  // Dalen med Floddal: åben for alle.
  { id: "valley_pass", name: "Vejen til Floddal", x: VALLEY_PASS.x, z: VALLEY_PASS.z, toZone: "valley", toX: VALLEY_ARRIVAL.x, toZ: VALLEY_ARRIVAL.z, toRotY: -Math.PI / 2, requires: [], locked: "" },
  { id: "valley_exit", name: "Tilbage til Lindevang", zone: "valley", x: VALLEY_EXIT.x, z: VALLEY_EXIT.z, toZone: "start", toX: VALLEY_PASS.x + 7, toZ: VALLEY_PASS.z, toRotY: Math.PI / 2, requires: [], locked: "" },
  // Kærren mellem Floddals bro og skovsøen (2 km): klosteret ligger ellers syv minutters gang væk, også efter hvert dødsfald.
  { id: "valley_cart_south", name: "Kærren til skovsøen", zone: "valley", x: FLODDAL_CART.x, z: FLODDAL_CART.z, toX: LAKE_STOP.toX, toZ: LAKE_STOP.toZ, toRotY: LAKE_STOP.toRotY, requires: [{ type: "level", level: 7 }], locked: "Esben ryster på hovedet. Han kører ikke nogen til søen, som ikke kan passe på sig selv." },
  { id: "valley_cart_north", name: "Kærren til Floddal", zone: "valley", x: LAKE_STOP.x, z: LAKE_STOP.z, toX: FLODDAL_CART_STOP.x, toZ: FLODDAL_CART_STOP.z, toRotY: FLODDAL_CART_STOP.rotY, requires: [], locked: "" },
  // Ravneskoven (6.196): porten står ved siden af vejen til Lindevang, til den bliver udfaset.
  {
    id: "ravenwood_entrance",
    name: "Vejen til Ravneskoven",
    zone: "valley",
    x: VALLEY_ARRIVAL.x + 8,
    z: VALLEY_ARRIVAL.z + 12,
    toZone: "ravenwood",
    toX: RAVEN_ARRIVAL.x,
    toZ: RAVEN_ARRIVAL.z,
    toRotY: Math.PI / 2,
    requires: [{ type: "level", level: 12 }],
    locked: "Stien forsvinder ind mellem stammerne, og derinde er der ingen fugle. Skovvagten lader kun øvede gå videre (niveau 12).",
  },
  { id: "ravenwood_exit", name: "Tilbage til Dalen", zone: "ravenwood", x: RAVEN_EXIT.x, z: RAVEN_EXIT.z, toZone: "valley", toX: VALLEY_ARRIVAL.x + 1, toZ: VALLEY_ARRIVAL.z + 8, toRotY: -Math.PI / 2, requires: [], locked: "" },
  { id: "crypt_exit", name: "Ud af krypten", zone: "crypt", x: 0, z: -58.5, toZone: "start", toX: -34, toZ: -31, toRotY: 0, requires: [], locked: "" },
  {
    id: "crypt_inner",
    name: "Kongens sal",
    zone: "crypt",
    x: 0,
    z: 45.5,
    toX: 0,
    toZ: 52.5,
    toRotY: 0,
    requires: [{ type: "quest", quest: "crypt_cleansing" }],
    locked: "Porten til kongens sal rører sig ikke. Først når krypten er renset, åbner den sig.",
  },
  // Krypten under klosteret (6.189): ned ad trappen i klosteret, op samme vej eller ad den kolde trappe bag kongen.
  {
    id: "catacombs_entrance",
    name: "Krypten under klosteret",
    zone: "valley",
    x: CLOISTER_GATE.x,
    z: CLOISTER_GATE.z,
    toZone: "catacombs",
    toX: 0,
    toZ: -89,
    toRotY: 0,
    requires: [{ type: "level", level: 10 }, { type: "quest", quest: "floddal_abbeden" }],
    locked: "Porten er låst indefra, og nogen messer bag den, uden ord. Så længe den sorte abbed vogter klosteret, åbner den sig ikke (kræver niveau 10).",
  },
  { id: "catacombs_exit", name: "Op til klosteret", zone: "catacombs", x: 0, z: -92.5, toZone: "valley", toX: CLOISTER_TOP.x, toZ: CLOISTER_TOP.z, toRotY: 0, requires: [], locked: "" },
  { id: "catacombs_king_exit", name: "Den kolde trappe op", zone: "catacombs", x: 18.5, z: 51, toZone: "valley", toX: CLOISTER_TOP.x, toZ: CLOISTER_TOP.z, toRotY: 0, requires: [], locked: "" },
  { id: "crypt_inner_exit", name: "Ud af kongens sal", zone: "crypt", x: 0, z: 50, toX: 0, toZ: 43, toRotY: Math.PI, requires: [], locked: "" },
];

/** Portene, der er i spillet nu (udskiftes på stedet, se NPCS). */
export const GATES: Record<string, GateDef> = Object.fromEntries(DEFAULT_GATES.map((g) => [g.id, g]));

/** Zonen en port står i. */
export const gateZone = (gate: GateDef): ZoneId => gate.zone ?? "start";

export function gateInRange(gate: GateDef, p: { x: number; z: number }, tolerance = 0): boolean {
  return Math.hypot(p.x - gate.x, p.z - gate.z) <= GATE_RANGE + tolerance;
}

/** Den nærmeste port inden for rækkevidde. */
export function nearestGate(p: { x: number; z: number }, tolerance = 0, zone: ZoneId = "start"): GateDef | undefined {
  let best: GateDef | undefined;
  let bestDist = Infinity;
  for (const g of Object.values(GATES)) {
    if (gateZone(g) !== zone) continue;
    const d = Math.hypot(p.x - g.x, p.z - g.z);
    if (d <= GATE_RANGE + tolerance && d < bestDist) {
      best = g;
      bestDist = d;
    }
  }
  return best;
}

// --- Rensning (bruges af content.ts) ---

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Renser en liste af krav. Returnerer null, hvis noget i den er ugyldigt. */
export function sanitizeRequirements(raw: unknown, knownQuests?: ReadonlySet<string>): Requirement[] | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 6) return null;
  const out: Requirement[] = [];
  for (const r of raw) {
    if (!isObj(r)) return null;
    if (r.type === "level" && Number.isInteger(r.level) && (r.level as number) >= 1 && (r.level as number) <= MAX_LEVEL) {
      out.push({ type: "level", level: r.level as number });
    } else if (r.type === "quest" && typeof r.quest === "string" && (!knownQuests || knownQuests.has(r.quest))) {
      out.push({ type: "quest", quest: r.quest });
    } else if (r.type === "quest_not" && typeof r.quest === "string") {
      // Den anden halvdel af valget kan godt stå længere nede i listen, så den slås ikke op.
      out.push({ type: "quest_not", quest: r.quest });
    } else if (r.type === "key" && typeof r.item === "string" && ITEMS[r.item]?.kind === "key") {
      out.push({ type: "key", item: r.item });
    } else if (r.type === "faction" && isFactionId(r.faction) && Number.isInteger(r.min) && Math.abs(r.min as number) <= 2000) {
      out.push({ type: "faction", faction: r.faction, min: r.min as number });
    } else return null;
  }
  return out;
}

export function sanitizeGate(raw: unknown, warn: (m: string) => void): GateDef | null {
  if (!isObj(raw)) return null;
  const id = typeof raw.id === "string" && /^[a-z][a-z0-9_]{0,39}$/.test(raw.id) ? raw.id : null;
  if (!id) return warn(`Port med ugyldigt id "${String(raw.id)}" er sprunget over.`), null;
  if (raw.zone !== undefined && raw.zone !== null && !isZoneId(raw.zone)) return warn(`Port ${id} er sprunget over: ukendt zone.`), null;
  if (raw.toZone !== undefined && raw.toZone !== null && !isZoneId(raw.toZone)) return warn(`Port ${id} er sprunget over: ukendt målzone.`), null;
  const zone = isZoneId(raw.zone) ? raw.zone : undefined;
  const toZone = isZoneId(raw.toZone) ? raw.toZone : undefined;
  const limit = (z: ZoneId | undefined) => ZONES[z ?? "start"].size / 2;
  const n = (v: unknown, within: number) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= within ? v : null);
  const [x, z, toX, toZ] = [
    n(raw.x, limit(zone)), n(raw.z, limit(zone)),
    n(raw.toX, limit(toZone ?? zone)), n(raw.toZ, limit(toZone ?? zone)),
  ];
  const toRotY = typeof raw.toRotY === "number" && Math.abs(raw.toRotY) <= 100 ? raw.toRotY : 0;
  const name = typeof raw.name === "string" && raw.name.trim() && raw.name.length <= 40 ? raw.name : null;
  const locked = typeof raw.locked === "string" && raw.locked.length <= 300 ? raw.locked : "";
  if (x === null || z === null || toX === null || toZ === null || !name) {
    return warn(`Port ${id} er sprunget over: navn eller placering er ugyldig.`), null;
  }
  const requires = sanitizeRequirements(raw.requires);
  if (!requires) return warn(`Port ${id} er sprunget over: et krav er ugyldigt.`), null;
  return { id, name, ...(zone && zone !== "start" ? { zone } : {}), x, z, ...(toZone ? { toZone } : {}), toX, toZ, toRotY, requires, locked };
}
