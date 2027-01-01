import type { PerfSample } from "../engine/perf";
import { useSyncExternalStore } from "react";
import { ACTION_BAR_SLOTS } from "@onlinerpg/shared";
import type { ArrivalInfo } from "../engine/arrival";
import type { ChatLineTopic } from "./chatSettings";
import type { LineRanks, AbilityId, Attributes, BarSlot, BankSnapshot, CharacterModel, CraftId, MaterialId, GroupSnapshot, GmReport, HouseSnapshot, InventorySnapshot, QuestLogData, Skills, TradeSnapshot, WorkSnapshot } from "@onlinerpg/shared";

/** `combat` vises kun i kamp-loggen; resten i almindelig chat. */
export type ChatLineChannel = "say" | "tell" | "group" | "system" | "combat";

export interface ChatLine {
  id: number;
  from: string | null;
  /** Ved en privat besked: modtageren. */
  to?: string;
  text: string;
  channel: ChatLineChannel;
  /** Tidspunktet (ms), linjen kom. */
  at: number;
  /** Kamp-loggen farver linjer efter hvem der gør hvad. */
  tone?: "out" | "in" | "heal" | "info";
  /** Emnet, når linjen har sit eget filter (anseelse, erfaring, bytte, nye evner). */
  topic?: ChatLineTopic;
}

export type ConnectionStatus = "idle" | "connecting" | "connected" | "transferring";

export interface SelfInfo {
  name: string;
  model: CharacterModel;
  level: number;
  xp: number;
  xpToNext: number;
  hp: number;
  maxHp: number;
  /** Energi eller mana (se CLASSES). */
  resource: number;
  maxResource: number;
  /** Valgt specialisering (SpecId), eller tom. */
  spec: string;
  /** Kombinationspoint (Skygge). */
  combo: number;
  /** Aktive statuseffekter, se StatusSet.encode. */
  statuses: string;
  dead: boolean;
  /** Målet (monster-id) for auto-angrebet, eller tom. */
  auto: string;
}

export interface TargetInfo {
  id: string;
  type: "player" | "monster";
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  dead: boolean;
  statuses: string;
  /** Det tunge angreb, målet er ved at varsle (performance.now(), ms). */
  heavy: EnemyCast | null;
}

/** Det, en fjende er ved at gøre (performance.now(), ms): et tungt angreb eller (`spell`) en formular for gruppen. */
export interface EnemyCast {
  name: string;
  start: number;
  end: number;
  spell?: boolean;
}

/** Bossen, der kæmpes mod i nærheden (6.152). */
export interface BossInfo {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  /** Knæk-bjælken, 0-100; null, når fjenden ingen har. */
  poise: number | null;
  broken: boolean;
  /** Andelene af livet, hvor en ny fase begynder. */
  marks: readonly number[];
  heavy: EnemyCast | null;
}

/** Et cast i gang (performance.now(), ms). */
export interface CastInfo {
  a: AbilityId;
  start: number;
  end: number;
}

/** Nedkølinger som tidspunkter (performance.now(), ms) hvor de udløber. */
export interface Cooldowns {
  gcdStart: number;
  gcdEnd: number;
  ends: Partial<Record<AbilityId, { start: number; end: number }>>;
}

export interface Feedback {
  id: number;
  text: string;
  tone: "error" | "info";
}

/** Samtalen med en NPC: forsiden, en quest eller butikken. */
export interface DialogState {
  npc: string;
  page: "talk" | "quest" | "shop" | "spec";
  quest?: string;
}

export interface GameUiState {
  status: ConnectionStatus;
  error: string | null;
  /** Ankomsten til en zone, mens indlæsningsskærmen dækker spillet; null, når man kan spille. */
  arrival: ArrivalInfo | null;
  playerName: string | null;
  zoneId: string | null;
  playerCount: number;
  fps: number;
  drawCalls: number;
  /** Målingen af grafikkortet (null = slået fra). */
  perf: PerfSample | null;
  /** Rundturstid til serveren i ms (null før første måling). */
  ping: number | null;
  /** Forbindelsen er tabt, og klienten forsøger at komme tilbage. */
  reconnecting: boolean;
  /** Seneste korrektion af egen figur fra serveren (meter). */
  correction: number;
  chat: ChatLine[];
  /** Ens gruppe (fra serveren), eller null. */
  group: GroupSnapshot | null;
  /** En ventende gruppeinvitation (until: performance.now() ms), eller null. */
  invite: { from: string; until: number } | null;
  self: SelfInfo | null;
  target: TargetInfo | null;
  boss: BossInfo | null;
  /** Ens handel med en anden spiller, eller null. */
  trade: TradeSnapshot | null;
  /** Bankboksen, man har åben hos en bankør (6.167). */
  bank: BankSnapshot | null;
  cooldowns: Cooldowns;
  cast: CastInfo | null;
  /** Kort besked ved fx "for langt væk". */
  feedback: Feedback | null;
  /** Hvornår man døde (performance.now(), ms), eller null. */
  deadSince: number | null;
  /** Egen taske og udstyr (fra serveren). */
  inventory: InventorySnapshot | null;
  inventoryOpen: boolean;
  /** Hvornår man kan drikke igen (performance.now(), ms). */
  potionReadyAt: number;
  /** Hvornår (performance.now) faklen i venstre hånd brænder ud; 0 uden fakkel. */
  torchOutAt: number;
  /** Egne quests (fra serveren). */
  quests: QuestLogData | null;
  dialog: DialogState | null;
  questLogOpen: boolean;
  /** Egne fordelte attributpoint (fra serveren). */
  attributes: Attributes | null;
  /** Egen anseelse hos fraktionerne (fra serveren). */
  factions: Record<string, number> | null;
  /** Trænede færdigheder (6.159). */
  skills: Skills | null;
  /** Linjer, man prøver hos en træner; null uden prøve (6.177). */
  trial: LineRanks | null;
  /** Stilarter, hvis åbning er der lige nu mod ens mål. */
  open: readonly AbilityId[];
  /** Hvornår (performance.now) de af dem, der er på tid, lukker igen. */
  openEnds: Partial<Record<AbilityId, number>>;
  /** Målet er for tæt på til kast og skud (6.178). */
  tooClose: boolean;
  /** Skaden på øvelsesfægterne siden den første, og hvornår (sekunder). */
  sparring: { damage: number; start: number; last: number } | null;
  /** Eget hus, omdømme hos husene og verdenstilstanden (fra serveren). */
  houses: HouseSnapshot | null;
  /** Hvornår `houses` kom fra serveren (ms), så tiden tilbage i begivenheder kan tælles ned. */
  housesAt: number;
  /** Spilmesterskærmen (kun GM-konti): rapporten fra serveren og om skærmen er åben. */
  gmReport: GmReport | null;
  gmOpen: boolean;
  characterOpen: boolean;
  /** Fraktionsskemaet (O). */
  factionsOpen: boolean;
  spellbookOpen: boolean;
  /** Minimappet (M); huskes i browseren. */
  mapOpen: boolean;
  /** Handlingslinjen: evnen eller genstanden på hver plads (tasterne 1–9, 0, - og =). */
  bar: Array<BarSlot | null>;
  /** Porten man står ved: om man må gå igennem, og ellers hvad der mangler. */
  gate: GateHint | null;
  /** Døren, man står ved (6.155). */
  door: DoorHint | null;
  /** Hjemstenen, man står ved, og den, man har valgt at genopstå ved (id i RESPAWN_POINTS). */
  homestone: string | null;
  home: string | null;
  /** Lejrbålet, man genopstår ved, så længe det brænder; går forud for hjemstenen. */
  homeFire: string | null;
  /** Lejrbålet, man står ved (6.158). */
  campfire: CampfireHint | null;
  /** Fagene (K), 6.161. */
  craftsOpen: boolean;
  /** Fagtasken (V), 6.186. */
  craftBagOpen: boolean;
  /** Værkstedet, hvis vindue er åbent. */
  workshop: WorkshopCraft | null;
  /** Arbejdet, man er i gang med. */
  work: WorkSnapshot | null;
  /** Hvornår (performance.now) man kan tage næste greb. */
  workReadyAt: number;
  /** Det arbejdssted, man står ved: et værksted, en klippe eller noget, der kan sankes. */
  /** Navnet på den, F taler med i stedet for at arbejde, fordi vedkommende står nærmest. */
  workTalk: string | null;
  workSpot: "rock" | `shop:${WorkshopCraft}` | `plant:${MaterialId}` | null;
}

/** Fagene, der har et værksted (alle undtagen minedrift). */
export type WorkshopCraft = Exclude<CraftId, "mining">;

export interface CampfireHint {
  id: string;
  owner: string;
  /** Minutter, det brænder endnu; 0 = kun gløder. */
  minutes: number;
  /** Hvad F gør: vælger bålet som det sted, man genopstår, lægger brænde på, eller ingenting. */
  act: "home" | "feed" | null;
  /** Man genopstår her. */
  own: boolean;
}

export interface DoorHint {
  id: string;
  name: string;
  open: boolean;
  /** Nøglen, der mangler; tom, hvis man kan åbne døren. */
  missing: string;
}

export interface GateHint {
  id: string;
  name: string;
  open: boolean;
  /** Det, der mangler (fx "Nøgle: Kryptnøgle"); tom hvis porten er åben. */
  missing: string;
}

const MAP_OPEN_KEY = "onlinerpg.minimap.open";

/** Minimappet er fremme, til spilleren selv lukker det. */
function loadMapOpen(): boolean {
  try {
    return localStorage.getItem(MAP_OPEN_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setMapOpen(open: boolean) {
  setUiState({ mapOpen: open });
  try {
    localStorage.setItem(MAP_OPEN_KEY, open ? "1" : "0");
  } catch {
    /* privat tilstand eller fuld lagring: så huskes det bare ikke */
  }
}

/**
 * Minimal store der bygger bro mellem spil-/netværkskoden og React.
 * Spilkoden kalder `setUiState`; React-komponenter læser med `useUiState`.
 */
let state: GameUiState = {
  status: "idle",
  error: null,
  arrival: null,
  playerName: null,
  zoneId: null,
  playerCount: 0,
  fps: 0,
  drawCalls: 0,
  perf: null,
  ping: null,
  reconnecting: false,
  correction: 0,
  chat: [],
  group: null,
  invite: null,
  self: null,
  target: null,
  boss: null,
  trade: null,
  bank: null,
  cooldowns: { gcdStart: 0, gcdEnd: 0, ends: {} },
  cast: null,
  feedback: null,
  deadSince: null,
  inventory: null,
  inventoryOpen: false,
  potionReadyAt: 0,
  torchOutAt: 0,
  quests: null,
  dialog: null,
  questLogOpen: false,
  attributes: null,
  factions: null,
  skills: null,
  trial: null,
  open: [],
  openEnds: {},
  tooClose: false,
  sparring: null,
  houses: null,
  housesAt: 0,
  gmReport: null,
  gmOpen: false,
  characterOpen: false,
  factionsOpen: false,
  spellbookOpen: false,
  mapOpen: loadMapOpen(),
  bar: Array<BarSlot | null>(ACTION_BAR_SLOTS).fill(null),
  gate: null,
  door: null,
  homestone: null,
  home: null,
  homeFire: null,
  campfire: null,
  craftsOpen: false,
  craftBagOpen: false,
  workshop: null,
  work: null,
  workReadyAt: 0,
  workTalk: null,
  workSpot: null,
};
const listeners = new Set<() => void>();

export function setUiState(patch: Partial<GameUiState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export function getUiState(): GameUiState {
  return state;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useUiState<T>(selector: (s: GameUiState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

const MAX_CHAT_LINES = 500;
let chatId = 0;

export function addChatLine(
  from: string | null,
  text: string,
  extra: { channel?: ChatLineChannel; to?: string; tone?: ChatLine["tone"]; topic?: ChatLineTopic } = {},
) {
  const channel = extra.channel ?? (from === null ? "system" : "say");
  const chat = [...state.chat, { id: ++chatId, from, text, channel, at: Date.now(), to: extra.to, tone: extra.tone, topic: extra.topic }];
  setUiState({ chat: chat.slice(-MAX_CHAT_LINES) });
}

/** En linje i kamp-loggen. */
export function addCombatLine(text: string, tone: ChatLine["tone"] = "info", topic?: ChatLineTopic) {
  addChatLine(null, text, { channel: "combat", tone, topic });
}

let feedbackId = 0;

export function showFeedback(text: string, tone: Feedback["tone"] = "error") {
  setUiState({ feedback: { id: ++feedbackId, text, tone } });
}

/** Sammenligner to flade objekter, så vi kun opdaterer React når noget ændrer sig. */
export function shallowEqual<T extends object>(a: T | null, b: T | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a) as Array<keyof T>;
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
}
