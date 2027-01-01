import type { HouseId, WorldSummary } from "./houses";
import type { AbilityId } from "./combat/abilities";
import type { LineRanks } from "./combat/lines";
import type { SpecId } from "./combat/specs";
import type { StatusId } from "./combat/statuses";
import type { SupportSpell } from "./combat/tactics";
import type { Attributes } from "./combat/attributes";
import type { InventoryData, ItemStack } from "./items/inventory";
import type { EquipSlot } from "./items/items";
import type { Metal, MadeQuality, Made } from "./crafting/made";
import type { BenchAct, BenchCraft, BenchPicture, Meter } from "./crafting/bench";
import type { MaterialId, Pouch, RareId } from "./crafting/materials";
import type { FormulaMod, RunePower, RuneWhat, RuneWhen } from "./crafting/runes";
import type { MineAct } from "./crafting/mining";
import type { CraftId } from "./crafting/progress";
import type { SmithAct, SmithMood } from "./crafting/smithing";
import type { MoveInput } from "./movement/character";

/** Beskednavne mellem klient og server. */
export const Msg = {
  /** Klient → server: scenen er indlæst, og spilleren kan se verden (ingen data). Se ZoneJoinOptions.loading. */
  Ready: "ready",
  /** Klient → server: en pakke af input (InputPacket). */
  Input: "input",
  /** Klient → server: chatbesked ({ text }). Server → klient: ChatMessage. */
  Chat: "chat",
  /** Klient → server: brug en evne (UseAbility). */
  Ability: "ability",
  /** Server → klient: en evne blev afvist (AbilityRejected). */
  AbilityRejected: "abilityRejected",
  /** Klient → server: det mål man har valgt ({ t } = monster- eller spiller-id, tom = intet). Makkere ser det (assist). */
  Target: "target",
  /** Server → én klient: ens handel med en anden spiller (TradeSnapshot), eller null, når den er slut. */
  Trade: "trade",
  /** Klient → server: en handling i handelsvinduet (TradeAction). */
  TradeAction: "tradeAction",
  /** Klient → server: slå auto-angreb til mod et mål (AutoAttack.t = målets id) eller fra (t tom). */
  AutoAttack: "autoAttack",
  /** Server → klient: ens gemte handlingslinje (liste af evner eller null); klient → server: ny opsætning. */
  Bar: "bar",
  /** Klient → server: vælg eller skift specialisering hos en træner (SpecChoice). */
  Spec: "spec",
  /** Klient → server: træn linjer, prøv dem af eller stop prøven (LinesRequest). */
  Lines: "lines",
  /** Server → én klient: prøven på prøvepladsen begyndte eller sluttede (LineTrial). */
  Trial: "trial",
  /** Server → én klient: man begyndte at caste en evne (CastEvent), eller castet blev afbrudt (d = 0). */
  Cast: "cast",
  /** Server → alle: nogen forbereder, afbryder eller affyrer en evne (SpellEvent), til effekter. */
  Spell: "spell",
  /** Server → alle: et monster varsler, udfører eller mister et tungt angreb (HeavyEvent). */
  Heavy: "heavy",
  /** Server → alle: et monster kaster en formular for gruppen, råber til de andre eller bliver knækket (TacticEvent). */
  Tactic: "tactic",
  /** Server → én klient: ens gruppe (GroupSnapshot) eller null. */
  Group: "group",
  /** Server → én klient: man er inviteret til en gruppe (GroupInvite), eller invitationen er forbi (null). */
  GroupInvite: "groupInvite",
  /** Klient → server: svar på en gruppeinvitation ({ accept }). */
  GroupReply: "groupReply",
  /** Server → alle: nogen gjorde skade eller helbredte (CombatEvent). */
  Combat: "combat",
  /** Server → én klient: man fik erfaring (XpEvent). */
  Xp: "xp",
  /** Klient → server: genopstå efter døden (ingen data). */
  Respawn: "respawn",
  /** Klient → server: genopstå herefter ved den hjemsten, man står ved ({ point }: SetHome). */
  SetHome: "setHome",
  /** Klient → server: vælg én af de tre ting fra den første sejr over en boss (BossChoice). */
  BossChoice: "bossChoice",
  /** Klient → server: læg brænde på et lejrbål, eller vælg at genopstå ved det (CampfireAction). */
  Campfire: "campfire",
  /** Server → én klient: hjemstenen, man genopstår ved (HomeMessage); sendes ved indgang og når den ændres. */
  Home: "home",
  /** Server → én klient: hele ens taske og udstyr (InventorySnapshot). */
  Inventory: "inventory",
  /** Klient → server: gør noget med tasken (InventoryAction). */
  InventoryAction: "inventoryAction",
  /** Server → én klient: et lig har (eller har ikke længere) bytte til en (LootAvailable). */
  Loot: "loot",
  /** Klient → server: saml byttet op fra et lig ({ m }). */
  TakeLoot: "takeLoot",
  /** Server → én klient: man fik guld og/eller genstande (Received). */
  Received: "received",
  /** Klient → server: arbejde i et fag (CraftAction). */
  Craft: "craft",
  /** Server → én klient: arbejdet, man er i gang med (WorkSnapshot), eller null, når det er lagt væk. */
  Work: "work",
  /** Server → alle: nogen banker på en klippe, slår på ambolten eller lignende (WorkEvent), til lyd og bevægelse. */
  WorkEvent: "workEvent",
  /** Server → én klient: en kort besked, fx "Din taske er fuld." ({ text }). */
  Notice: "notice",
  /** Server → én klient: ens quests (QuestLogData). */
  Quests: "quests",
  /** Klient → server: tag imod, aflevér eller opgiv en quest (QuestAction). */
  QuestAction: "questAction",
  /** Klient → server: gå gennem en port (GateRequest). */
  UseGate: "useGate",
  /** Klient → server: åbn eller luk en dør (DoorRequest). */
  UseDoor: "useDoor",
  /** Server → én klient: figuren er gemt i en anden zone; gå ind i den ({ zone }). */
  Transfer: "transfer",
  /** Klient → server: køb eller sælg hos en handelsmand (ShopAction). */
  Shop: "shop",
  /** Klient → server: åbn, luk eller brug bankboksen hos en bankør (BankAction). */
  BankAction: "bankAction",
  /** Server → én klient: kontoens bankboks, mens man har den åben (BankSnapshot), eller null, når den er lukket. */
  Bank: "bank",
  /** Server → én klient: ens frie attributpoint (AttributeSnapshot). */
  Attributes: "attributes",
  /** Server → én klient: ens anseelse hos fraktionerne (FactionSnapshot). */
  Factions: "factions",
  /** Server → én klient: ens færdigheder, der trænes ved brug (Skills). */
  Skills: "skills",
  /** Server → én klient: ens hus, omdømmet hos husene og verdenstilstanden (HouseSnapshot). */
  Houses: "houses",
  /** Server → alle: vejret (WeatherMessage); sendes ved indgang og hver gang det skifter. */
  Weather: "weather",
  /** Server → alle: spilmesterens greb om døgnet (ClockMessage); sendes ved indgang og når det ændres. */
  Clock: "clock",
  /** Server → alle: nyt indhold skabt af spilmesteren (ClientContent). */
  Generated: "generated",
  /** Klient → server: bed om spilmesterens rapport (kun GM-konti får svar). */
  GmReportRequest: "gmReportRequest",
  /** Server → én GM-klient: spilmesterens rapport (GmReport). */
  GmReport: "gmReport",
  /** Klient → server: en GM-handling fra G-skærmen (GmCommand: fortryd et kald, slet en note eller en bue). */
  GmCommand: "gmCommand",
  /** Klient → server: slut sig til eller forlad et hus hos en udsending (HouseAction). */
  House: "house",
  /** Klient → server: fordel frie point (SpendPoints). */
  SpendPoints: "spendPoints",
} as const;

export interface AttributeSnapshot {
  /** De frie point man har lagt i hver attribut. */
  spent: Attributes;
}

export interface SpendPoints {
  /** Point der lægges til (kun ikke-negative heltal). */
  add: Partial<Attributes>;
}

export interface UseAbility {
  /** Evnens id. */
  a: AbilityId;
  /** Målets id (sessionId eller monster-id); tom for evner på en selv. */
  t: string;
}

export interface AutoAttack {
  /** Målets id (monster), eller tom for at slå auto-angreb fra. */
  t: string;
}

export type AbilityRejectReason =
  | "cooldown"
  | "resource"
  | "range"
  | "target"
  | "sight"
  | "dead"
  | "busy"
  | "stunned"
  | "silenced"
  | "combo"
  | "level"
  /** Skydevåben i hånden: nærkampsevner kan ikke bruges. */
  | "weapon"
  /** Målet er for tæt på til et skydevåben. */
  | "close"
  /** Tasken er fuld (fx når en fremmanet fakkel skal skubbe det i venstre hånd ned i tasken). */
  | "full"
  /** Stilarten kræver en åbning, der ikke er der. */
  | "opening"
  | "unknown";

/** Linjerne hos en træner (6.176). `try` koster intet og gemmer intet; den gælder kun mod øvelsesfægterne ved træneren. */
export interface LinesRequest {
  op: "learn" | "try" | "stop";
  npc: string;
  ranks?: LineRanks;
}

/** De trin, man prøver lige nu, eller null, når prøven er slut. */
export interface LineTrial {
  ranks: LineRanks | null;
}

export interface SpecChoice {
  /** Træneren man står ved. */
  npc: string;
  spec: SpecId;
}

export interface CastEvent {
  a: AbilityId;
  /** Casttid i sekunder; 0 betyder at castet blev afbrudt. */
  d: number;
}

/** Til effekterne hos alle i zonen: et cast begynder ("cast"), stopper uden at blive til noget ("stop") eller affyres ("fire"). */
export interface SpellEvent {
  /** Den der kaster. */
  s: string;
  a: AbilityId;
  p: "cast" | "stop" | "fire";
  /** Casttid i sekunder (kun ved "cast"). */
  d?: number;
  /** Dem evnen ramte (kun ved "fire"). */
  t?: string[];
}

/** Et tungt angreb (6.149): varslet begynder ("start"), slaget falder ("hit"), eller det bliver afbrudt ("stop"). */
export interface HeavyEvent {
  /** Monstret. */
  m: string;
  p: "start" | "hit" | "stop";
  /** Angrebets navn, feltet på jorden og varslets længde (kun ved "start"). */
  start?: { name: string; animation: string; x: number; y: number; z: number; rotY: number; radius: number; angle: number; width?: number; charge?: boolean; windup: number };
  /** Slaget ramte ingen, og monstret er blottet (kun ved "hit"). */
  miss?: boolean;
  /** Spilleren, der afbrød det (kun ved "stop"). */
  by?: string;
}

/** Monstrenes samarbejde (6.151) og bossens knæk-bjælke (6.152). */
export interface TacticEvent {
  /** Monstret. */
  m: string;
  /** "cast": en formular begynder. "done": den virker på `t`. "stop": den bliver afbrudt af `by`. "say": et råb. "break": bjælken er knækket. "threat": et dyr truer en fremmed i sit revir. */
  p: "cast" | "done" | "stop" | "say" | "break" | "threat";
  /** Formularens navn og art (cast, done og stop). */
  name?: string;
  kind?: SupportSpell["kind"];
  /** Casttid, eller hvor længe fjenden er knækket (sekunder). */
  d?: number;
  /** Dem, den er til eller rammer. */
  t?: string[];
  by?: string;
  text?: string;
}

export interface AbilityRejected {
  a: string;
  reason: AbilityRejectReason;
}

/**
 * Én handling i kampen. Kilde og mål er sessionId eller monster-id.
 * `a` er en evne (spillere), "attack" (monstre) eller "auto" (spillerens automatiske angreb med våbnet).
 */
export interface CombatEvent {
  s: string;
  t: string;
  a: AbilityId | StatusId | "attack" | "auto" | "item" | "rune";
  /** Hvor meget skade eller helbredelse (0 ved undvigelse og parering). */
  v: number;
  /** "dodge" og "parry": målet undgik angrebet. */
  k: "damage" | "heal" | "dodge" | "parry" | "absorb" | "resist";
  /** Døde målet af det? */
  kill?: boolean;
  /** Et monster slog i nærkamp (en skytte, der blev trængt og slår med hænder eller kniv). */
  m?: boolean;
  /** Navnet på det tunge angreb, skaden kom fra (HeavyAttack). */
  h?: string;
  /** Slaget fik målet til at vakle i så mange sekunder (6.157). */
  g?: number;
  /** Slaget kom fra våbnet i venstre hånd (6.176). */
  o?: boolean;
}

export interface XpEvent {
  gained: number;
  /** Navnet på monstret der gav erfaringen. */
  from: string;
  /** Nyt niveau, hvis man steg. */
  levelUp?: number;
  /** Så mange var der i gruppen ved drabet (udeladt hvis man var alene). */
  group?: number;
}

export interface HouseAction {
  /** Udsendingen man står ved. */
  npc: string;
  op: "join" | "leave";
}

export interface HouseSnapshot {
  house: HouseId | "";
  rep: Record<string, number>;
  world: WorldSummary;
}

export interface FactionSnapshot {
  standings: Record<string, number>;
}

export interface InventorySnapshot extends InventoryData {
  /** Sekunder til man kan drikke igen. */
  potionCooldown: number;
}

export type InventoryAction =
  /** `slot` vælger pladsen for ringe og øreringe (ellers den første ledige). */
  | { op: "equip"; i: number; slot?: EquipSlot }
  | { op: "unequip"; slot: EquipSlot; to?: number }
  | { op: "move"; from: number; to: number }
  | { op: "use"; i: number }
  /** Tag den n'te monterede rygsæk af. */
  | { op: "unbag"; n: number }
  | { op: "destroy"; i: number };

export type QuestAction =
  | { op: "accept"; q: string; npc: string }
  /** `choice` er nummeret på den valgte belønning (se rewardChoices), når questen giver et valg. */
  | { op: "turnIn"; q: string; npc: string; choice?: number }
  /** Aflevér en besked til en NPC (et "talk"-mål). */
  | { op: "talk"; q: string; npc: string }
  | { op: "abandon"; q: string };

export type ShopAction =
  /** Køb `n` stk. af en vare. */
  | { op: "buy"; npc: string; item: string; n?: number }
  /** Sælg hele stakken på en plads i tasken. */
  | { op: "sell"; npc: string; i: number };

export interface SetHome {
  /** Hjemstenens id (RESPAWN_POINTS). */
  point: string;
}

export interface HomeMessage {
  /** Den valgte hjemsten, eller null: zonens startplads. */
  point: string | null;
  /** Lejrbålet i zonen, man genopstår ved, så længe det brænder (id i ZoneState.campfires); går forud for hjemstenen. */
  fire?: string | null;
}

export interface CampfireAction {
  fire: string;
  act: "feed" | "home";
}

export interface GateRequest {
  gate: string;
}

export interface DoorRequest {
  /** Dørens id (DOORS). */
  door: string;
}

export interface LootAvailable {
  /** Monstrets id. */
  m: string;
  available: boolean;
}

export interface TakeLoot {
  m: string;
}

/** `boss` er bossens art, og `i` er tingens plads i valget (BossRecord.choice). */
export interface BossChoice {
  boss: string;
  i: number;
}

export interface Received {
  /** Mønter i kobber (coins.ts). */
  copper: number;
  items: ItemStack[];
}

export interface Notice {
  text: string;
}

/**
 * Ét input i kompakt form: [seq, forward, strafe, yaw, flags].
 * flags: bit 0 = hop, bit 1 = gå.
 */
export type WireInput = [number, number, number, number, number];

export interface InputPacket {
  inputs: WireInput[];
}

export interface SequencedInput extends MoveInput {
  seq: number;
}

/** Max antal input i én pakke (klienten sender ca. 3 pr. pakke ved 60 Hz / 20 Hz). */
export const MAX_INPUTS_PER_PACKET = 30;

/** Hele milliradianer på en omgang (2π afrundet). */
const YAW_STEPS = 6283;

/**
 * Afrunder en vinkel til hele milliradianer i intervallet [-3,141; 3,141].
 * Klienten forudsiger med præcis samme værdi, som den sender, så klient og
 * server regner bit-for-bit ens. Funktionen er idempotent.
 */
export function quantizeYaw(yaw: number): number {
  let k = Math.round(yaw * 1000) % YAW_STEPS;
  if (k < 0) k += YAW_STEPS;
  if (k > YAW_STEPS >> 1) k -= YAW_STEPS;
  return k / 1000;
}

const FLAG_JUMP = 1;
const FLAG_WALK = 2;

export function encodeInput(input: SequencedInput): WireInput {
  const flags = (input.jump ? FLAG_JUMP : 0) | (input.walk ? FLAG_WALK : 0);
  return [input.seq, input.forward, input.strafe, quantizeYaw(input.yaw), flags];
}

const axis = (v: unknown) => (typeof v === "number" ? Math.sign(v) : 0);

/**
 * Validerer en input-pakke fra en klient. Ugyldige elementer droppes;
 * kun input med sekvensnummer større end `lastSeq` beholdes.
 */
export function decodeInputPacket(packet: unknown, lastSeq: number): SequencedInput[] {
  const raw = (packet as InputPacket | null)?.inputs;
  if (!Array.isArray(raw)) return [];
  const result: SequencedInput[] = [];
  let seqFloor = lastSeq;
  for (const item of raw.slice(0, MAX_INPUTS_PER_PACKET)) {
    if (!Array.isArray(item) || item.length !== 5) continue;
    const [seq, forward, strafe, yaw, flags] = item as unknown[];
    if (!Number.isInteger(seq) || (seq as number) <= seqFloor || (seq as number) > 0xffffffff) continue;
    if (typeof yaw !== "number" || !Number.isFinite(yaw)) continue;
    const f = typeof flags === "number" ? flags : 0;
    seqFloor = seq as number;
    result.push({
      seq: seq as number,
      forward: axis(forward),
      strafe: axis(strafe),
      yaw: quantizeYaw(yaw),
      jump: (f & FLAG_JUMP) !== 0,
      walk: (f & FLAG_WALK) !== 0,
    });
  }
  return result;
}

export const CHAT_MAX_LENGTH = 200;
/** Mindste tid mellem to chatbeskeder fra samme spiller (ms). */
export const CHAT_MIN_INTERVAL_MS = 700;

export type ChatChannel = "say" | "tell" | "group";

/** Hvad en systembesked handler om, så chatvinduerne kan filtrere på den. */
export const CHAT_TOPICS = ["faction", "xp", "loot", "skill"] as const;
export type ChatTopic = (typeof CHAT_TOPICS)[number];

export interface ChatMessage {
  /** Afsenderens navn, eller null for systembeskeder. */
  from: string | null;
  text: string;
  /** Hvem der kan se den (udeladt: alle i zonen, eller en systembesked hvis `from` er null). */
  channel?: ChatChannel;
  /** Ved en privat besked (/t): modtagerens navn. */
  to?: string;
  /** Kun systembeskeder: emnet (udeladt: en almindelig systembesked). */
  topic?: ChatTopic;
}

/** Højst så mange i en gruppe (inklusive lederen). */
export const GROUP_MAX_SIZE = 6;

export interface GroupMember {
  /** sessionId, så klienten kan vælge medlemmet som mål. */
  id: string;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  /** Raseri, energi eller mana (efter klassen), og klassen så klienten kender slagsen. */
  resource: number;
  maxResource: number;
  model: string;
  /** Buffs og debuffs, kodet som i PlayerState.statuses. */
  statuses: string;
  dead: boolean;
}

export interface GroupInvite {
  from: string;
  /** Sekunder invitationen gælder. */
  seconds: number;
}

/** Ens gruppe, eller null når man ikke er i en. Sendes ved ændringer og ca. hvert sekund (livspoint). */
export interface GroupSnapshot {
  leader: string;
  members: GroupMember[];
}

/** Tegnkoder der fjernes fra chat: kontroltegn, usynlige tegn og retningsskift. */
const STRIPPED_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x0000, 0x0008],
  [0x000b, 0x001f],
  [0x007f, 0x009f],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2066, 0x2069],
  [0xfeff, 0xfeff],
];

const isStripped = (cp: number) => STRIPPED_RANGES.some(([lo, hi]) => cp >= lo && cp <= hi);

/** Renser en chatbesked: fjerner kontroltegn, samler mellemrum, begrænser længden. */
export function sanitizeChat(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const chars = [...raw.normalize("NFC")].filter((ch) => !isStripped(ch.codePointAt(0)!));
  const text = chars.join("").replace(/\s+/g, " ").trim();
  if (!text) return null;
  return [...text].slice(0, CHAT_MAX_LENGTH).join("");
}

/** Det mål spilleren har valgt (sendes, når det skifter). */
export interface TargetMessage {
  t: string;
}

/** Den ene parts side af en handel. */
export interface TradeSide {
  items: ItemStack[];
  /** Mønter i kobber. */
  copper: number;
  /** Har parten trykket "Accepter"? Ændres tilbuddet, nulstilles begge. */
  accepted: boolean;
}

/**
 * Ens handel med en anden spiller, set fra ens egen side.
 * `invited`: man har bedt den anden om at handle; `incoming`: man er blevet bedt; `open`: handelsvinduet er åbent.
 */
export interface TradeSnapshot {
  withId: string;
  withName: string;
  phase: "invited" | "incoming" | "open";
  mine: TradeSide;
  theirs: TradeSide;
}

/** Klient → server. */
export type TradeAction =
  | { op: "request"; to: string }
  | { op: "accept" }
  /** Afvis en invitation eller afbryd en handel. */
  | { op: "cancel" }
  /** Hele ens tilbud (erstatter det gamle). */
  | { op: "offer"; items: ItemStack[]; copper: number }
  | { op: "confirm"; on: boolean };

export type CraftAction =
  /** Bank på klippen, man står ved, og lyt. Løber der en åre i den, begynder arbejdet. */
  | { op: "knock" }
  | { op: "mine"; act: MineAct }
  | { op: "forge"; recipe: string; metal: Metal; rare?: RareId }
  /** Rutinearbejde: op til ti ad gangen af noget, man kan i forvejen. I alkymi er opskriften den virkning, man vil have. */
  | { op: "routine"; craft: CraftId; recipe: string; base?: string; n: number }
  /** Begynd på noget ved et arbejdsbord. `target` er pladsen i tasken (runer og sten) og `ability` den evne, der skal skrives om. */
  | { op: "begin"; craft: BenchCraft; recipe: string; base?: string; rare?: RareId; target?: number; rune?: { when: RuneWhen; what: RuneWhat; power: RunePower }; ability?: string; mod?: FormulaMod }
  | { op: "act"; act: string; aim?: number[] }
  /** Skær en gren af træet, eller pluk urten, man står ved. */
  | { op: "gather" }
  /** Glem en omskrevet evne. */
  | { op: "forget"; ability: string }
  /** Skil skrammel fra tasken ad til materialer. */
  | { op: "salvage"; i: number }
  | { op: "smith"; act: SmithAct }
  /** Læg arbejdet fra sig: minen giver det, man har hugget, og essen det halve metal. */
  | { op: "stop" }
  /** Giv det mesterværk, man lige har lavet, et navn. */
  | { op: "name"; name: string }
  | { op: "buy"; material: MaterialId; n: number };

export interface WorkSnapshot {
  craft: CraftId;
  title: string;
  /** Hvad der er set og hørt, det nyeste sidst. */
  log: string[];
  smith?: {
    recipe: string; metal: Metal; step: number; heat: number; form: number; score: number; quenched: boolean;
    /** Emnets sind, når værkbogen kender det. */
    mood: SmithMood | null;
    /** Om man kender metallets varme, så den kan vises på måleren. */
    known: boolean;
  };
  /** Et arbejdsbord i et af de andre fag. Serveren sender det, der kan ses og gøres, og klienten tegner det. */
  bench?: {
    recipe: string; step: number; steps: number; score: number; meters: Meter[]; acts: BenchAct[]; picture: BenchPicture; sign: string | null;
    /** Hvad værkbogen ved om det her emne. */
    lesson: string | null;
    /** Det, der skal til for at begynde på det samme igen. */
    again: CraftAction;
  };
  /** Man er ved at sanke: så mange sekunder tager det. */
  gather?: number;
  /** Rutinearbejde: så mange er lavet af så mange. */
  routine?: { done: number; of: number };
  mine?: { ore: MaterialId; layer: number; effort: number; roof: number; sign: string; strain: number | null; haul: Pouch };
  /** Når arbejdet er slut. */
  result?: { ok: boolean; xp: number; item?: string; made?: Made; quality?: MadeQuality; n?: number; haul?: Pouch; nameable?: boolean; text?: string };
}

export interface WorkEvent {
  /** Hvem. */
  s: string;
  a: "knock" | "collapse" | "crack" | MineAct | SmithAct | "gather" | "bench" | "broken" | "finished";
  /** Faget, når det er et arbejdsbord, og det, der blev sanket. */
  craft?: CraftId;
  /** Bankelydens klarhed (0-1): 1 er en åre lige her. */
  clear?: number;
}
