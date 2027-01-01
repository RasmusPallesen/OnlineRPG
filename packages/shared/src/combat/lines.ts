import { SILVER } from "../coins";
import type { CharacterModel } from "../constants";
import type { AbilityId } from "./abilities";
import { RESPEC_COST_PER_LEVEL, type SpecId } from "./specs";

/**
 * Linjer (6.177): våben og magi trænes i trin, og man vælger selv blandingen. Hvert niveau giver point, og det næste
 * trin i en linje koster lige så mange point som trinnets tal, så man kan blive mester i én linje eller dygtig i flere.
 * Kun Skyggen har linjer indtil videre; de andre klasser vælger stadig en specialisering (specs.ts).
 */
export type LineId = "blades" | "venom" | "gloom" | "marks";
export type LineRanks = Readonly<Record<LineId, number>>;

export interface Lines {
  ranks: LineRanks;
  /** Krydsstile, man selv har fundet. De glemmes ikke, selv om man træner om. */
  found: AbilityId[];
}

export interface LineDef {
  id: LineId;
  name: string;
  /** Hvad man bliver kaldt, når linjen er ens største. */
  title: string;
  description: string;
  /** Det, hvert trin giver, ud over stilarterne. */
  passive: (rank: number) => string;
}

const percent = (x: number) => `${Math.round(x * 100)} %`;

/** Så stor er chancen for, at våbnet i venstre hånd slår med. Uden træning slår det slet ikke. */
export const offhandChance = (blades: number): number => (blades > 0 ? Math.min(0.8, 0.2 + 0.02 * blades) : 0);
/** Venstre hånd gør så stor en del af et almindeligt slag. */
export const OFFHAND_DAMAGE = 0.5;
/** Gift gør så meget mere skade over tid. */
export const venomBonus = (venom: number): number => 1 + 0.01 * venom;
/** Mørke og Skud gør våbnet stærkere. */
export const lineWeapon = (ranks: LineRanks): number => (1 + 0.1 * (ranks.gloom / 30)) * (1 + 0.05 * (ranks.marks / 30));

export const LINES: Readonly<Record<LineId, LineDef>> = {
  blades: {
    id: "blades", name: "Klinger", title: "Klingemester",
    description: "To våben og kæder af hug. Det ene stik åbner for det næste, og venstre hånd slår med.",
    passive: (r) => `Venstre hånd slår med ${percent(offhandChance(r))} af gangene (halv skade)`,
  },
  venom: {
    id: "venom", name: "Gift", title: "Giftblander",
    description: "Gifte, der svækker, ætser og æder. Jo flere der virker på målet, jo farligere bliver du.",
    passive: (r) => `+${percent(venomBonus(r) - 1)} skade fra gift over tid`,
  },
  gloom: {
    id: "gloom", name: "Mørke", title: "Snigmorder",
    description: "Baghold, skyggeskridt og drab, før nogen ser dig.",
    passive: (r) => `+${Math.round(100 * r / 30) / 10} % våbenskade`.replace(".", ","),
  },
  marks: {
    id: "marks", name: "Skud", title: "Skytte",
    description: "Knive og skud på afstand, fælder og velrettede kast.",
    passive: (r) => `+${Math.round(50 * r / 30) / 10} % våbenskade`.replace(".", ","),
  },
};
export const LINE_IDS = Object.keys(LINES) as LineId[];
export const isLineId = (v: unknown): v is LineId => typeof v === "string" && Object.hasOwn(LINES, v);

export const LINE_MAX_RANK = 30;
/** Fra dette niveau kan pointene bruges; de er sparet op fra niveau 2. */
export const LINE_LEVEL = 5;
/** Så højt skal begge linjer være, før deres krydsstil kan findes og bruges. */
export const CROSS_RANK = 15;
/** Til og med dette niveau er det gratis at træne om. */
export const FREE_RETRAIN_LEVEL = 15;

export const hasLines = (model: CharacterModel): boolean => model === "rogue";
export const noRanks = (): Record<LineId, number> => ({ blades: 0, venom: 0, gloom: 0, marks: 0 });
export const emptyLines = (): Lines => ({ ranks: noRanks(), found: [] });

/** Point i alt på et niveau: halvanden gange niveauet for hvert niveau. */
export const linePoints = (level: number): number => (level < LINE_LEVEL ? 0 : Math.floor(1.5 * ((level * (level + 1)) / 2 - 1)));
/** Hvad en linje har kostet i alt. Det første trin er gratis. */
export const rankCost = (rank: number): number => (rank < 1 ? 0 : (rank * (rank + 1)) / 2 - 1);
export const lineSpent = (ranks: LineRanks): number => LINE_IDS.reduce((sum, id) => sum + rankCost(ranks[id]), 0);
export const freePoints = (ranks: LineRanks, level: number): number => linePoints(level) - lineSpent(ranks);

/** Er der point nok til mindst ét trin mere? */
export const canTrain = (ranks: LineRanks, level: number): boolean =>
  LINE_IDS.some((id) => ranks[id] < Math.min(level, LINE_MAX_RANK) && rankCost(ranks[id] + 1) - rankCost(ranks[id]) <= freePoints(ranks, level));

/** Kan figuren have disse trin? Returnerer, hvad der er galt, ellers null. */
export function ranksProblem(ranks: LineRanks, level: number): string | null {
  if (level < LINE_LEVEL) return `Du skal være mindst niveau ${LINE_LEVEL}.`;
  for (const id of LINE_IDS) if (ranks[id] > Math.min(level, LINE_MAX_RANK)) return "En linje kan ikke komme højere end dit niveau.";
  return lineSpent(ranks) > linePoints(level) ? "Du har ikke point nok." : null;
}

/** Trin udefra: hele tal fra 0 til 30 for hver linje, ellers null. */
export function readRanks(raw: unknown): LineRanks | null {
  if (!raw || typeof raw !== "object") return null;
  const out = noRanks();
  for (const id of LINE_IDS) {
    const v: unknown = (raw as Record<string, unknown>)[id] ?? 0;
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > LINE_MAX_RANK) return null;
    out[id] = v;
  }
  return out;
}

export function sanitizeLines(raw: unknown, isCross: (id: string) => boolean): Lines | undefined {
  const ranks = readRanks((raw as Partial<Lines> | null | undefined)?.ranks);
  if (!ranks) return undefined;
  const found = (raw as Partial<Lines>).found;
  return { ranks, found: Array.isArray(found) ? [...new Set(found.filter((id) => typeof id === "string" && isCross(id)))] : [] };
}

/** En figur fra før linjerne: dens specialisering bliver til den linje, der har de samme evner, og resten af pointene er fri. */
export function linesFromSpec(spec: SpecId | null, level: number): Lines {
  const ranks = noRanks();
  const main = spec === "assassin" ? "gloom" : spec === "marksman" ? "marks" : null;
  if (main && level >= LINE_LEVEL) ranks[main] = Math.min(level, LINE_MAX_RANK);
  return { ranks, found: [] };
}

/** Figurens linjer, som de gælder på dens niveau. Passer de gemte ikke (længere), bruges specialiseringen fra før. */
export const linesFor = (model: CharacterModel, level: number, spec: SpecId | null, lines: Lines | undefined): Lines | null => {
  if (!hasLines(model)) return null;
  if (lines && !ranksProblem(lines.ranks, level)) return lines;
  return { ...linesFromSpec(spec, level), found: lines?.found ?? [] };
};

/** Nye trin er gratis. Skal en linje ned, koster det det samme som at skifte vej, men er gratis til og med niveau 15. */
export const retrainCost = (from: LineRanks, to: LineRanks, level: number): number =>
  level > FREE_RETRAIN_LEVEL && LINE_IDS.some((id) => to[id] < from[id]) ? level * RESPEC_COST_PER_LEVEL * SILVER : 0;

/** Øvede linjer slår jævnere: det svageste slag ligger på mellem det halve og det hele, alt efter trinnet i forhold til niveauet. */
export const trainingFloor = (rank: number, level: number): number => 0.5 + 0.5 * Math.min(1, rank / Math.max(1, level));

/** Det, man kaldes, ud fra sine to største linjer. */
export function lineTitle(ranks: LineRanks): string {
  const [first, second] = [...LINE_IDS].sort((a, b) => ranks[b] - ranks[a]);
  if (ranks[first!] === 0) return "";
  const cross = CROSS_TITLES[[first, second].sort().join("+")];
  return ranks[second!] >= CROSS_RANK && cross ? cross : LINES[first!].title;
}
const CROSS_TITLES: Readonly<Record<string, string>> = {
  "blades+venom": "Hugorm",
  "blades+gloom": "Skyggedanser",
  "blades+marks": "Landevejsrøver",
  "gloom+venom": "Giftmorder",
  "marks+venom": "Giftskytte",
  "gloom+marks": "Nattejæger",
};

/** Færdige forslag til dem, der hellere vil i gang. De skaleres til niveauet (fitRanks). */
export const LINE_PRESETS: ReadonlyArray<{ id: string; name: string; text: string; goal: LineRanks }> = [
  { id: "duelist", name: "Duellant", text: "To klinger, og gift på dem begge.", goal: { blades: 30, venom: 21, gloom: 0, marks: 0 } },
  { id: "killer", name: "Snigmorder", text: "Skyggens vej fra før, med en hurtig venstre hånd.", goal: { blades: 21, venom: 0, gloom: 30, marks: 0 } },
  { id: "hunter", name: "Jæger", text: "Skud på afstand og gift, der arbejder imens.", goal: { blades: 0, venom: 21, gloom: 0, marks: 30 } },
];

/** Bygger mod et mål med det, niveauet rækker til: hele tiden et trin i den linje, der er længst fra målet. */
export function fitRanks(goal: LineRanks, level: number): LineRanks {
  const out = noRanks();
  if (level < LINE_LEVEL) return out;
  for (;;) {
    let next: LineId | null = null;
    for (const id of LINE_IDS) {
      if (out[id] >= Math.min(goal[id], level) || out[id] + 1 > freePoints(out, level) + (out[id] === 0 ? 1 : 0)) continue;
      if (!next || out[id] / goal[id] < out[next] / goal[next] || (out[id] / goal[id] === out[next] / goal[next] && goal[id] > goal[next])) next = id;
    }
    if (!next) return out;
    out[next]++;
  }
}

// --- Åbninger ---

/** Det, der skal være sket, før en stilart kan bruges. Flere krav skal alle være opfyldt. */
export type StyleOpening =
  /** Den seneste evne, der ramte målet. */
  | { kind: "chain"; after: AbilityId }
  /** Det seneste, der ramte målet, blev kastet eller skudt. */
  | { kind: "thrown" }
  /** Der er gift på målet. */
  | { kind: "venom" }
  /** Man har lige undveget eller pareret. */
  | { kind: "reaction" }
  | { kind: "side" }
  | { kind: "behind" }
  /** Målet kæmper ikke mod en selv. */
  | { kind: "aside" };

/** Så længe (s) står en kæde eller en reaktion åben. */
export const OPENING_WINDOW = 5;
/** Så langt fra næsen (radianer) er man ved siden af målet og bag det. */
export const SIDE_ANGLE = (50 * Math.PI) / 180;
export const BEHIND_ANGLE = (115 * Math.PI) / 180;

/** Kampen lige nu, set fra den, der slår. Serveren og klienten fylder den ud hver for sig. */
export interface OpeningContext {
  /** Den seneste evne, der ramte netop dette mål, og hvor længe siden (s). */
  last: AbilityId | null;
  lastThrown: boolean;
  lastAgo: number;
  /** Sekunder siden man undveg eller parerede. */
  reactionAgo: number;
  /** Gifte på målet. */
  venoms: number;
  /** Vinklen fra målets næse hen til en selv (0 = lige foran, pi = bagved). */
  angle: number;
  /** Målet kæmper ikke mod en selv. */
  aside: boolean;
}

export const openingMet = (openings: readonly StyleOpening[] | undefined, c: OpeningContext, slack = 0): boolean =>
  (openings ?? []).every((o) => {
    switch (o.kind) {
      case "chain": return c.last === o.after && c.lastAgo <= OPENING_WINDOW + slack;
      case "thrown": return c.lastThrown && c.lastAgo <= OPENING_WINDOW + slack;
      case "venom": return c.venoms > 0;
      case "reaction": return c.reactionAgo <= OPENING_WINDOW + slack;
      case "side": return c.angle >= SIDE_ANGLE - slack * 0.3;
      case "behind": return c.angle >= BEHIND_ANGLE - slack * 0.3;
      case "aside": return c.aside;
    }
  });

/** Sekunder, før en åben stilart lukker igen; uendelig, når den afhænger af målet eller pladsen og ikke af tiden. */
export const openingLeft = (openings: readonly StyleOpening[] | undefined, c: OpeningContext): number =>
  Math.min(Infinity, ...(openings ?? []).map((o) => (o.kind === "chain" || o.kind === "thrown" ? OPENING_WINDOW - c.lastAgo : o.kind === "reaction" ? OPENING_WINDOW - c.reactionAgo : Infinity)));

/** Vinklen fra `who`s næse hen til `other` (0 = lige foran). */
export function angleFrom(who: { x: number; z: number; rotY: number }, other: { x: number; z: number }): number {
  const off = Math.atan2(other.x - who.x, other.z - who.z) - who.rotY;
  return Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
}

// --- Krydsstile ---

/** Gåden i stilbogen. Først når man har gjort det, den beskriver, i kamp, kender man stilen. */
export const CROSS_RIDDLES: Readonly<Partial<Record<AbilityId, string>>> = {
  twin_bite: "To slanger i samme sår. Først når stålet rører dem begge, bider de sammen.",
  double_shadow: "Gå væk fra hugget, og stå så der, hvor han ikke ser dig. Skyggen følger med.",
  throw_pull: "Lad kniven gå forrest, og vær der selv, før den er holdt op med at dirre.",
  choked_scream: "Han er allerede syg. Kom bagfra med snoren, så ingen hører det.",
  poison_cloud: "Når tre hoster på samme tid, hænger der noget i luften.",
  shadow_shot: "Langt væk står en, der intet aner. Kast fra det fjerneste sted, du kan se fra.",
};
/** Så langt væk (m) skal man stå for at løse gåden om Skud fra mørket. */
export const FAR_SHOT = 18;
