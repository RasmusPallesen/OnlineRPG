/**
 * Fraktioner (inspireret af EverQuests anseelsessystem). Hver figur har en
 * anseelse hos hver fraktion, fra -2000 (fjendtlig) til +2000 (allieret).
 * Drab på en fraktions medlemmer forringer anseelsen hos den og forbedrer
 * den hos dens fjender. Anseelsen bestemmer, om monstre angriber på syne og
 * kalder hinanden til hjælp, og hvad NPC'er vil sælge, sige og give af quests.
 */

export type FactionId =
  | "lindevang"
  | "hedevogterne"
  | "kryptens_dode"
  | "askefyrstens_horde"
  | "fredlose"
  | "vampyrhoffet"
  | "frostalferne"
  | "frostaanderne"
  | "plateauets_dyr"
  | "den_gamle_slaegt"
  | "de_glemte"
  | "floddal"
  | "dalens_dyr"
  | "kragebanden"
  | "de_rastlose"
  | "jernkaeberne"
  | "goblinerne"
  | "humbai"
  | "nisserne"
  | "fraktionslos";

export interface FactionDef {
  id: FactionId;
  name: string;
  description: string;
  /** Anseelsen en ny figur starter med. */
  base: number;
  /** Fraktioner, der er fjender: et drab på deres medlemmer forbedrer anseelsen hos denne. */
  enemies: readonly FactionId[];
  /** Hvor meget anseelsen falder pr. drab på et medlem (ellers KILL_FACTION_HIT); frostalferne husker længe. */
  killHit?: number;
  /** Medlemmerne kommer kun deres egen art til hjælp (dyrene: en bjørn kalder ikke på elgene). */
  kinOnly?: boolean;
  /**
   * Monsterfraktioner, denne altid er i krig med, uanset husenes forhold (factionsAtWar): deres monstre angriber
   * hinanden på syne. Bruges af Den gamle slægt mod Vampyrfyrstens hof i fangekælderen.
   */
  feuds?: readonly FactionId[];
  /** Ingen fraktion: medlemmerne angriber ingen af sig selv, og et drab flytter ingen anseelse (6.146). */
  none?: boolean;
}

export const MIN_STANDING = -2000;
export const MAX_STANDING = 2000;

const LIST: FactionDef[] = [
  {
    id: "lindevang",
    name: "Lindevangs borgere",
    description: "Landsbyen og dens håndværkere. De værdsætter dem, der holder de døde fra døren.",
    base: 100,
    enemies: ["kryptens_dode", "askefyrstens_horde", "fredlose", "vampyrhoffet", "den_gamle_slaegt"],
  },
  {
    id: "hedevogterne",
    name: "Hedevogterne",
    description: "En lille flok jægere og lærde, der holdt vagt ved kanten af Askeheden. Nogle af dem er gået til Ravneskoven og kalder sig Skovvagten.",
    base: 0,
    enemies: ["askefyrstens_horde", "vampyrhoffet", "den_gamle_slaegt"],
  },
  {
    id: "kryptens_dode",
    name: "Kryptens døde",
    description: "Skeletterne i ruinerne og den gamle krypt. De angriber alt levende.",
    base: -1000,
    enemies: [],
  },
  {
    id: "askefyrstens_horde",
    name: "Askefyrstens horde",
    description: "De sortnede krigere, der gør krav på Askeheden.",
    base: -1000,
    enemies: [],
  },
  {
    id: "fredlose",
    name: "De fredløse",
    description: "Dem, ingen vil have: landstrygere, der er jaget ud af Lindevang, og krybskytter og klanløse gobliner i Ravneskoven.",
    base: -1000,
    enemies: ["lindevang"],
  },
  {
    id: "vampyrhoffet",
    name: "Vampyrfyrstens hof",
    description: "Vampyrerne, deres thralls og de væsner, der holder slottet for dem: gargoyler, varulve, flagermus og edderkopper.",
    base: -1000,
    enemies: [],
  },
  {
    id: "frostalferne",
    name: "Frostalferne",
    description:
      "Frostplateauets alfer, magikere og præster, der holder frosten i ave med runer og nordlys. De lader fremmede i fred, men glemmer aldrig dem, der slår deres folk ned.",
    base: 0,
    enemies: ["frostaanderne"],
    killHit: 40,
  },
  {
    id: "frostaanderne",
    name: "Frostånderne",
    description: "Kulden selv, der har fået form: rimlygter, frostånder, snestorme og genfærdet af de kæmper, frosten fortrængte.",
    base: -1000,
    enemies: [],
  },
  {
    id: "den_gamle_slaegt",
    name: "Den gamle slægt",
    description:
      "Det, Stamfaderen har vakt under slottet: knoglerne i Ossuariet, ghulerne og hans egne riddere. De hader fyrstens hof, der lagde ham i jern.",
    base: -1000,
    enemies: ["vampyrhoffet"],
    feuds: ["vampyrhoffet"],
  },
  {
    id: "de_glemte",
    name: "De glemte",
    description:
      "Fangerne i fangekælderens celler: mennesker, som hoffet har glemt, og som mørket har gjort gale. Hverken hoffet eller Den gamle slægt gider røre dem; de angriber kun dem, der kommer for tæt på.",
    base: -1000,
    enemies: [],
  },
  {
    id: "plateauets_dyr",
    name: "Plateauets dyr",
    description: "Snekaniner, elge og frostbjørne. Kun bjørnene angriber af sig selv.",
    base: -1000,
    enemies: [],
    kinOnly: true,
  },
  // Dalen (6.139).
  {
    id: "floddal",
    name: "Floddals borgere",
    description: "Lauget, håndværkerne og bønderne i Floddal. De tager imod enhver, der vil gøre nytte.",
    base: 100,
    enemies: ["kragebanden", "de_rastlose", "fredlose", "jernkaeberne", "goblinerne"],
  },
  {
    id: "dalens_dyr",
    name: "Dalens dyr",
    description: "Hjorte, ulve, vildsvin, bjørne, slanger og alt det andet, der lever i Dalen. De fleste passer sig selv, til man kommer for tæt på.",
    base: -1000,
    enemies: [],
    kinOnly: true,
  },
  {
    id: "kragebanden",
    name: "Kragebanden",
    description: "Røvere, der holder til syd for vejen mellem Floddal og passet. De tager, hvad vognene har med.",
    base: -1000,
    enemies: [],
  },
  {
    id: "de_rastlose",
    name: "De rastløse",
    description: "De døde, der ikke har fået fred: på Floddals kirkegård, ved skovsøen og i det forladte kloster.",
    base: -1000,
    enemies: [],
  },
  // Karavanepladsen (6.142).
  {
    id: "jernkaeberne",
    name: "Jernkæbeklanen",
    description: "Orker fra højlandet bag stenskredet. Deres fortrop er allerede i Dalen: spejdere, krigere og sejdmænd, der tæller vogne, tegner kort og slår på tromme om natten.",
    base: -1000,
    enemies: [],
  },
  // Nattens væsner i Dalen (6.145).
  {
    id: "goblinerne",
    name: "Barnas-goblinerne",
    description: "Barnas' folk har sat sig på handelsvejen nord for Floddal og kræver told af alt, der ruller. Om natten sniger de sig helt ned til byen og tager det, der ikke er sømmet fast.",
    base: -1000,
    enemies: ["humbai"],
  },
  // Udbryderne (6.160): de angriber ikke fremmede, men de er gobliner, og de tæller efter.
  {
    id: "humbai",
    name: "Humbai",
    description: "Gobliner, der brød med Barnas og slog lejr længst mod nord i Dalen. De handler med folk, der behandler dem som folk. Bliver de presset for hårdt, går de tilbage til det, de kender.",
    base: 0,
    enemies: ["goblinerne"],
    killHit: 40,
  },
  {
    id: "nisserne",
    name: "Nisserne",
    description: "Det gamle folk i lader og skovbryn. De viser sig kun om natten, gør ingen fortræd og glemmer aldrig den, der gør.",
    base: 0,
    enemies: ["goblinerne"],
    killHit: 60,
  },
  // Dem uden fraktion (6.146): de slår kun fra sig, når de selv bliver angrebet.
  {
    id: "fraktionslos",
    name: "Fraktionsløs",
    description: "Hører ikke til nogen og vil have lov at passe sig selv.",
    base: 0,
    enemies: [],
    kinOnly: true,
    none: true,
  },
];

export const FACTIONS: Readonly<Record<FactionId, FactionDef>> = Object.fromEntries(LIST.map((f) => [f.id, f])) as Record<
  FactionId,
  FactionDef
>;
export const FACTION_IDS = LIST.map((f) => f.id) as readonly FactionId[];
/** Fraktionerne, man kan have anseelse hos (uden "fraktionsløs"): til fraktionsvinduet og belønninger. */
export const STANDING_FACTIONS = LIST.filter((f) => !f.none).map((f) => f.id) as readonly FactionId[];

export const isFactionId = (v: unknown): v is FactionId => typeof v === "string" && Object.hasOwn(FACTIONS, v);

export type StandingLevel =
  | "ally"
  | "warmly"
  | "kindly"
  | "amiably"
  | "indifferent"
  | "apprehensive"
  | "dubious"
  | "threatening"
  | "hostile";

/** Grænserne (nederste værdi) for hvert niveau, fra bedst til værst. */
const LEVELS: ReadonlyArray<readonly [StandingLevel, number]> = [
  ["ally", 1100],
  ["warmly", 750],
  ["kindly", 500],
  ["amiably", 100],
  ["indifferent", -100],
  ["apprehensive", -500],
  ["dubious", -750],
  ["threatening", -1100],
];

export const STANDING_NAMES: Record<StandingLevel, string> = {
  ally: "Allieret",
  warmly: "Hjerteligt",
  kindly: "Venligt",
  amiably: "Imødekommende",
  indifferent: "Ligegyldigt",
  apprehensive: "Betænkeligt",
  dubious: "Tvivlsomt",
  threatening: "Truende",
  hostile: "Fjendtligt",
};

/** Niveau for en anseelse. */
export function standingLevel(value: number): StandingLevel {
  for (const [level, min] of LEVELS) if (value >= min) return level;
  return "hostile";
}

export const standingName = (value: number) => STANDING_NAMES[standingLevel(value)];

/** Anseelsen en monstertype ikke angriber på syne over. */
export const KOS_BELOW = -100;
/** Hvor dårligt en NPC skal tænke om dig, før den ikke vil tale eller handle. */
export const REFUSE_BELOW = -750;

/** Anseelse hos alle fraktioner (kun afvigelser fra startværdien gemmes). */
export type Standings = Record<FactionId, number>;

export function baseStandings(): Standings {
  return Object.fromEntries(FACTION_IDS.map((id) => [id, FACTIONS[id].base])) as Standings;
}

const clamp = (v: number) => Math.min(MAX_STANDING, Math.max(MIN_STANDING, Math.round(v)));

/** Læser gemte anseelser og retter alt ugyldigt. */
export function sanitizeStandings(raw: unknown): Standings {
  const out = baseStandings();
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const id of FACTION_IDS) {
      const v = (raw as Record<string, unknown>)[id];
      if (typeof v === "number" && Number.isFinite(v)) out[id] = clamp(v);
    }
  }
  return out;
}

/** Hvor meget anseelsen skal ændres af at slå et medlem af `faction` ihjel. */
export const KILL_FACTION_HIT = 10;

/**
 * Ændringer (pr. fraktion) af et drab, ganget med `mult` (elite 3, sjælden 2). Fraktionen selv falder med sin
 * egen `killHit`; dens fjender stiger med det halve af KILL_FACTION_HIT (ikke af den egne straf). Ligger
 * fraktionen i bunden, falder den ikke yderligere.
 */
export function killHits(faction: FactionId, mult = 1): Array<[FactionId, number]> {
  if (FACTIONS[faction].none) return [];
  const own = (FACTIONS[faction].killHit ?? KILL_FACTION_HIT) * mult;
  const out: Array<[FactionId, number]> = [[faction, -own]];
  for (const id of FACTION_IDS) {
    if (FACTIONS[id].enemies.includes(faction)) out.push([id, Math.max(1, Math.round((KILL_FACTION_HIT * mult) / 2))]);
  }
  return out;
}

/** Ændrer en anseelse; returnerer den nye værdi. */
export function shiftStanding(s: Standings, id: FactionId, delta: number): number {
  s[id] = clamp(s[id] + delta);
  return s[id];
}

/** Prisfaktor hos NPC'er (1 = normal): venlige sælger billigere, uvenlige dyrere. */
export function priceFactor(value: number): number {
  const level = standingLevel(value);
  switch (level) {
    case "ally": return 0.85;
    case "warmly": return 0.9;
    case "kindly": return 0.95;
    case "amiably": return 0.98;
    case "indifferent": return 1;
    case "apprehensive": return 1.1;
    case "dubious": return 1.25;
    default: return 1.5;
  }
}
