import { SILVER } from "../coins";
import type { CharacterModel } from "../constants";
import type { AbilityDef, AbilityId } from "./abilities";
import type { SpecId } from "./specs";
import type { StatusMark } from "./statuses";

/**
 * Linjer (6.177): våben og magi trænes i trin, og man vælger selv blandingen. Hvert niveau giver point, og det næste
 * trin i en linje koster lige så mange point som trinnets tal, så man kan blive mester i én linje eller dygtig i flere.
 * Hver klasse har fire linjer (6.187). De afløser specialiseringerne (specs.ts), som kun bruges til at læse gamle figurer.
 */
export type LineId =
  // Skygge
  | "blades" | "venom" | "gloom" | "marks"
  // Ridder
  | "shield" | "light" | "sword" | "greatsword"
  // Barbar
  | "wild" | "stone" | "greataxe" | "twinaxe"
  // Magiker
  | "fire" | "tide" | "frost" | "arcane"
  // Præst
  | "life" | "verdict" | "ward" | "staff";
export type LineRanks = Readonly<Record<LineId, number>>;

export interface Lines {
  ranks: LineRanks;
  /** Krydsstile, man selv har fundet. De glemmes ikke, selv om man træner om. */
  found: AbilityId[];
}

export interface LineDef {
  id: LineId;
  model: CharacterModel;
  name: string;
  /** Hvad man bliver kaldt, når linjen er ens største. */
  title: string;
  description: string;
  /** Det, hvert trin giver, ud over stilarterne. */
  passive: (rank: number) => string;
}

const percent = (x: number) => `${Math.round(x * 100)} %`;

/** En bonus i procent, der vokser jævnt til `full` på trin 30, fx "+7,5 %". */
const growing = (full: number, rank: number): string => {
  const v = Math.round((full * rank) / 3) / 10;
  return `${v < 0 ? "−" : "+"}${Math.abs(v).toLocaleString("da-DK")} %`;
};

/** Så stor er chancen for, at våbnet i venstre hånd slår med (linjerne Klinger og To økser). Uden træning slår det slet ikke. */
export const offhandChance = (rank: number): number => (rank > 0 ? Math.min(0.8, 0.2 + 0.02 * rank) : 0);
/** Trinnet, der styrer venstre hånd. */
export const offhandRank = (ranks: LineRanks): number => Math.max(ranks.blades, ranks.twinaxe);
/** Venstre hånd gør så stor en del af et almindeligt slag. */
export const OFFHAND_DAMAGE = 0.5;
/** Gift gør så meget mere skade over tid. */
export const venomBonus = (venom: number): number => 1 + 0.01 * venom;
/** Blødninger gør så meget mere skade over tid (linjen Vildskab). */
export const bleedBonus = (wild: number): number => 1 + 0.015 * wild;
/** Skjolde, der optager skade, holder så meget længere (linjen Værn). */
export const wardBonus = (ward: number): number => 1 + 0.01 * ward;
/** Chancen for at gribe et slag helt med et skjold (linjen Skjold). Det åbner for reaktionerne, ligesom en parering. */
export const blockChance = (shield: number): number => 0.004 * shield;

/** Hvad figuren har i hænderne, så vidt linjernes bonusser ser på det. */
export interface Wield {
  armed: boolean;
  twoHanded?: boolean;
  shield?: boolean;
}

/** Linjernes faste bonusser. Multiplikatorer er 1 = ingen ændring. */
export interface LinePassive {
  /** Skade med våben. */
  weapon: number;
  /** Skade og helbredelse fra magi. */
  spell: number;
  /** Kun helbredelse, oven i `spell`. */
  heal: number;
  /** Max liv og max mana. */
  health: number;
  resource: number;
  armor: number;
  /** Tillæg til chancen for at parere. */
  parry: number;
  /** Chancen for at gribe et slag med skjoldet. */
  block: number;
  /** Staven føres med visdom: så meget af den magiske kraft tæller som våbenkraft; 0 uden linjen Stav. */
  staff: number;
}

/** Linjernes faste bonusser, alt efter hvad man har i hænderne. Dem fra de gamle veje er de samme som før på trin 30. */
export function linePassive(r: LineRanks, wield: Wield): LinePassive {
  const at = (full: number, rank: number) => 1 + full * (rank / LINE_MAX_RANK);
  const big = wield.twoHanded ? 1 : 0;
  return {
    weapon: at(0.1, r.gloom) * at(0.05, r.marks) * at(0.1, r.sword) * at(0.15 * big, r.greatsword) * at(-0.1, r.stone) * at(0.15 * big, r.greataxe),
    spell: at(0.15, r.light) * at(0.3, r.fire) * at(-0.05, r.tide) * at(0.2, r.frost) * at(0.07, r.arcane) * at(0.05, r.life) * at(0.07, r.ward) * at(0.05, r.verdict),
    heal: at(0.25, r.life) * at(-0.3, r.verdict),
    health: at(0.1, r.light) * at(0.15, r.shield) * at(0.3, r.stone) * at(0.1, r.ward),
    resource: at(0.25, r.tide) * at(0.15, r.arcane),
    armor: Math.round((10 * r.shield) / LINE_MAX_RANK),
    parry: wield.armed ? 0.004 * (big ? 0 : r.sword) + 0.005 * r.staff : 0,
    block: wield.shield ? blockChance(r.shield) : 0,
    staff: r.staff > 0 ? at(0.15, r.staff) : 0,
  };
}

const LINE_LIST: LineDef[] = [
  // --- Skygge ---
  {
    id: "blades", model: "rogue", name: "Klinger", title: "Klingemester",
    description: "To våben og kæder af hug. Det ene stik åbner for det næste, og venstre hånd slår med.",
    passive: (r) => `Venstre hånd slår med ${percent(offhandChance(r))} af gangene (halv skade)`,
  },
  {
    id: "venom", model: "rogue", name: "Gift", title: "Giftblander",
    description: "Gifte, der svækker, ætser og æder. Jo flere der virker på målet, jo farligere bliver du.",
    passive: (r) => `+${percent(venomBonus(r) - 1)} skade fra gift over tid`,
  },
  {
    id: "gloom", model: "rogue", name: "Mørke", title: "Snigmorder",
    description: "Baghold, skyggeskridt og drab, før nogen ser dig.",
    passive: (r) => `${growing(10, r)} våbenskade`,
  },
  {
    id: "marks", model: "rogue", name: "Skud", title: "Skytte",
    description: "Knive og skud på afstand, fælder og velrettede kast.",
    passive: (r) => `${growing(5, r)} våbenskade`,
  },
  // --- Ridder ---
  {
    id: "shield", model: "knight", name: "Skjold", title: "Vagtridder",
    description: "Du bliver stående, når andre falder. Skjoldet griber slag og holder fjenderne på dig.",
    passive: (r) => `${growing(15, r)} liv, +${Math.round(r / 3)} rustning, og et skjold griber ${growing(12, r).slice(1)} af slagene helt`,
  },
  {
    id: "light", model: "knight", name: "Lys", title: "Paladin",
    description: "Hellig kraft, der heler, værner og dømmer.",
    passive: (r) => `${growing(15, r)} magisk kraft og ${growing(10, r)} liv`,
  },
  {
    id: "sword", model: "knight", name: "Enhånd", title: "Sværdmester",
    description: "Fægtning i kæder. Et pareret slag er begyndelsen på dit eget.",
    passive: (r) => `${growing(10, r)} våbenskade, og med et enhåndsvåben parerer du ${growing(12, r).slice(1)} flere slag`,
  },
  {
    id: "greatsword", model: "knight", name: "Tohånd", title: "Banebryder",
    description: "Tunge sving, der knuser rustning og vælter dem, der står sammen.",
    passive: (r) => `${growing(15, r)} våbenskade med et tohåndsvåben`,
  },
  // --- Barbar ---
  {
    id: "wild", model: "barbarian", name: "Vildskab", title: "Vilddyr",
    description: "Blod og raseri. Du jager, flår og slipper ikke.",
    passive: (r) => `${growing(45, r)} skade fra blødninger`,
  },
  {
    id: "stone", model: "barbarian", name: "Stenhud", title: "Bastion",
    description: "En mur af kød, der holder fjenderne fast.",
    passive: (r) => `${growing(30, r)} liv, men ${growing(-10, r)} våbenskade`,
  },
  {
    id: "greataxe", model: "barbarian", name: "Storøkse", title: "Øksemester",
    description: "Langsomme, enorme hug. Få fjenden ud af balance, og fæld den.",
    passive: (r) => `${growing(15, r)} våbenskade med et tohåndsvåben`,
  },
  {
    id: "twinaxe", model: "barbarian", name: "To økser", title: "Tvillingøkse",
    description: "En økse i hver hånd og hug på hug, så fjenden aldrig får ro.",
    passive: (r) => `Venstre hånd slår med ${percent(offhandChance(r))} af gangene (halv skade)`,
  },
  // --- Magiker ---
  {
    id: "fire", model: "mage", name: "Ild", title: "Kampmagiker",
    description: "Meteorer og brande, der breder sig.",
    passive: (r) => `${growing(30, r)} magisk kraft`,
  },
  {
    id: "tide", model: "mage", name: "Tidevand", title: "Bølgemager",
    description: "Strømme, der bærer gruppen: skjolde, mana og stærkere våben.",
    passive: (r) => `${growing(25, r)} mana, men ${growing(-5, r)} magisk kraft`,
  },
  {
    id: "frost", model: "mage", name: "Frost", title: "Frostmagiker",
    description: "Køl fjenden ned, hold den fast, og splintr isen.",
    passive: (r) => `${growing(20, r)} magisk kraft`,
  },
  {
    id: "arcane", model: "mage", name: "Arkan", title: "Arkanist",
    description: "Runer på fjenden, der kan vækkes, udlades og drænes.",
    passive: (r) => `${growing(7, r)} magisk kraft og ${growing(15, r)} mana`,
  },
  // --- Præst ---
  {
    id: "life", model: "priest", name: "Liv", title: "Helbreder",
    description: "Store og stille helbredelser, der holder gruppen oppe.",
    passive: (r) => `${growing(5, r)} magisk kraft og ${growing(25, r)} helbredelse`,
  },
  {
    id: "verdict", model: "priest", name: "Straf", title: "Dommer",
    description: "Lysets vrede. Du finder de skyldige og brænder dem.",
    passive: (r) => `${growing(5, r)} magisk kraft, men ${growing(-30, r)} helbredelse`,
  },
  {
    id: "ward", model: "priest", name: "Værn", title: "Værner",
    description: "Skjolde, før slaget falder. Det, der aldrig rammer, skal ikke heles.",
    passive: (r) => `Dine skjolde holder til ${percent(wardBonus(r) - 1)} mere, ${growing(10, r)} liv og ${growing(7, r)} magisk kraft`,
  },
  {
    id: "staff", model: "priest", name: "Stav", title: "Stavmester",
    description: "Præsten i forreste række. Staven slår, parerer og ringer som en klokke.",
    passive: (r) => (r > 0 ? `Du slår selv med staven, og visdom giver kraft i slaget (${growing(15, r)}). Du parerer ${growing(15, r).slice(1)} flere slag` : "Du slår selv med staven, og visdom giver kraft i slaget"),
  },
];
export const LINES = Object.fromEntries(LINE_LIST.map((l) => [l.id, l])) as Readonly<Record<LineId, LineDef>>;
export const LINE_IDS = Object.keys(LINES) as LineId[];
/** Klassens fire linjer. */
export const linesOf = (model: CharacterModel): LineId[] => LINE_LIST.filter((l) => l.model === model).map((l) => l.id);
export const isLineId = (v: unknown): v is LineId => typeof v === "string" && Object.hasOwn(LINES, v);

export const LINE_MAX_RANK = 30;
/** Fra dette niveau kan pointene bruges; de er sparet op fra niveau 2. */
export const LINE_LEVEL = 5;
/** Så højt skal begge linjer være, før deres krydsstil kan findes og bruges. */
export const CROSS_RANK = 15;
/** Til og med dette niveau er det gratis at træne om. */
export const FREE_RETRAIN_LEVEL = 15;
/** Sølv pr. niveau for at træne om derefter. */
const RETRAIN_COST_PER_LEVEL = 25;

export const noRanks = (): Record<LineId, number> => Object.fromEntries(LINE_IDS.map((id) => [id, 0])) as Record<LineId, number>;
export const emptyLines = (): Lines => ({ ranks: noRanks(), found: [] });

/** Point i alt på et niveau: halvanden gange niveauet for hvert niveau. */
export const linePoints = (level: number): number => (level < LINE_LEVEL ? 0 : Math.floor(1.5 * ((level * (level + 1)) / 2 - 1)));
/** Hvad en linje har kostet i alt. Det første trin er gratis. */
export const rankCost = (rank: number): number => (rank < 1 ? 0 : (rank * (rank + 1)) / 2 - 1);
export const lineSpent = (ranks: LineRanks): number => LINE_IDS.reduce((sum, id) => sum + rankCost(ranks[id]), 0);
export const freePoints = (ranks: LineRanks, level: number): number => linePoints(level) - lineSpent(ranks);

/** Er der point nok til mindst ét trin mere? */
export const canTrain = (model: CharacterModel, ranks: LineRanks, level: number): boolean =>
  linesOf(model).some((id) => ranks[id] < Math.min(level, LINE_MAX_RANK) && rankCost(ranks[id] + 1) - rankCost(ranks[id]) <= freePoints(ranks, level));

/** Kan figuren have disse trin? Returnerer, hvad der er galt, ellers null. */
export function ranksProblem(model: CharacterModel, ranks: LineRanks, level: number): string | null {
  if (level < LINE_LEVEL) return `Du skal være mindst niveau ${LINE_LEVEL}.`;
  if (LINE_IDS.some((id) => ranks[id] > 0 && LINES[id].model !== model)) return "Den linje passer ikke til din klasse.";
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

/** De gamle veje er blevet til hver sin linje med de samme evner. */
export const SPEC_LINE: Readonly<Record<SpecId, LineId>> = {
  warden: "shield", paladin: "light", beast: "wild", bastion: "stone", assassin: "gloom", marksman: "marks",
  battlemage: "fire", wavemage: "tide", holy: "life", retribution: "verdict",
};

/** En figur fra før linjerne: dens specialisering bliver til den linje, der har de samme evner, og resten af pointene er fri. */
export function linesFromSpec(spec: SpecId | null, level: number): Lines {
  const ranks = noRanks();
  if (spec && level >= LINE_LEVEL) ranks[SPEC_LINE[spec]] = Math.min(level, LINE_MAX_RANK);
  return { ranks, found: [] };
}

/** Figurens linjer, som de gælder på dens niveau. Passer de gemte ikke (længere), bruges specialiseringen fra før. */
export const linesFor = (model: CharacterModel, level: number, spec: SpecId | null, lines: Lines | undefined): Lines => {
  if (lines && !ranksProblem(model, lines.ranks, level)) return lines;
  return { ...linesFromSpec(spec && LINES[SPEC_LINE[spec]].model === model ? spec : null, level), found: lines?.found ?? [] };
};

/** Nye trin er gratis. Skal en linje ned, koster det, men er gratis til og med niveau 15. */
export const retrainCost = (from: LineRanks, to: LineRanks, level: number): number =>
  level > FREE_RETRAIN_LEVEL && LINE_IDS.some((id) => to[id] < from[id]) ? level * RETRAIN_COST_PER_LEVEL * SILVER : 0;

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
  "light+shield": "Korsridder",
  "shield+sword": "Våbendrager",
  "greatsword+shield": "Murbryder",
  "light+sword": "Lysets fægter",
  "greatsword+light": "Solridder",
  "greatsword+sword": "Våbenmester",
  "stone+wild": "Bersærk",
  "greataxe+wild": "Bøddel",
  "twinaxe+wild": "Ulveblod",
  "greataxe+stone": "Bjergbryder",
  "stone+twinaxe": "Grænsevogter",
  "greataxe+twinaxe": "Øksehøvding",
  "fire+tide": "Dampmager",
  "fire+frost": "Tøbrudsmager",
  "arcane+fire": "Runebrænder",
  "frost+tide": "Ishavsmager",
  "arcane+tide": "Kildevogter",
  "arcane+frost": "Krystalmager",
  "life+verdict": "Nådens dommer",
  "life+ward": "Skytshelgen",
  "life+staff": "Vandrende læge",
  "verdict+ward": "Gengælder",
  "staff+ward": "Tempelvogter",
  "staff+verdict": "Klokkemester",
};

/** Færdige forslag til dem, der hellere vil i gang. De skaleres til niveauet (fitRanks). */
const preset = (id: string, model: CharacterModel, name: string, text: string, goal: Partial<LineRanks>) => ({ id, model, name, text, goal: { ...noRanks(), ...goal } as LineRanks });
export const LINE_PRESETS = [
  preset("duelist", "rogue", "Duellant", "To klinger, og gift på dem begge.", { blades: 30, venom: 21 }),
  preset("killer", "rogue", "Snigmorder", "Skyggens vej fra før, med en hurtig venstre hånd.", { blades: 21, gloom: 30 }),
  preset("hunter", "rogue", "Jæger", "Skud på afstand og gift, der arbejder imens.", { venom: 21, marks: 30 }),
  preset("bulwark", "knight", "Bolværk", "Skjoldet forrest og klingen lige bagved. Til dig, der vil beskytte.", { shield: 30, sword: 21 }),
  preset("crusader", "knight", "Korsridder", "Heler og værner gruppen fra forreste række.", { light: 30, shield: 21 }),
  preset("breaker", "knight", "Banebryder", "Tohåndssværd og fægtning. Ridderen, der selv fælder fjenden.", { greatsword: 30, sword: 21 }),
  preset("berserker", "barbarian", "Bøddel", "Få fjenden til at bløde, og fæld den med storøksen.", { greataxe: 30, wild: 21 }),
  preset("wolf", "barbarian", "Ulveblod", "To økser og rovdyrets raseri.", { twinaxe: 30, wild: 21 }),
  preset("mountain", "barbarian", "Bjerg", "Tåler alt, og slår igen med storøksen.", { stone: 30, greataxe: 21 }),
  preset("pyromancer", "mage", "Runebrænder", "Ild fra himlen og runer, der antænder den.", { fire: 30, arcane: 21 }),
  preset("thaw", "mage", "Tøbrud", "Frys fjenden, og lad ilden gøre isen til damp.", { frost: 30, fire: 21 }),
  preset("current", "mage", "Ishav", "Støtter gruppen og holder fjenderne i kulden.", { tide: 30, frost: 21 }),
  preset("healer", "priest", "Skytshelgen", "Helbredelse, og skjolde før slaget falder.", { life: 30, ward: 21 }),
  preset("judge", "priest", "Nådens dommer", "Brænder de skyldige og kan stadig hele.", { verdict: 30, life: 21 }),
  preset("bell", "priest", "Klokkemester", "Staven i hænderne og dommen i slaget.", { staff: 30, verdict: 21 }),
] as const;
export const presetsOf = (model: CharacterModel) => LINE_PRESETS.filter((p) => p.model === model);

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
  | { kind: "aside" }
  /** Der er et mærke på målet, uanset hvem i gruppen der har sat det: brand, kulde, blødning ... */
  | { kind: "mark"; mark: StatusMark }
  /** Det seneste, man selv gjorde, uanset hvem det gjaldt (til formularer, der ikke rammer en fjende). */
  | { kind: "after"; ability: AbilityId }
  /** Man har lige helbredt nogen. */
  | { kind: "mended" }
  /** Den, evnen gælder, har mindre end denne andel af sit liv. */
  | { kind: "wounded"; below: number }
  /** Man har selv mindre end denne andel af sit liv. */
  | { kind: "hurt"; below: number };

/** Åbninger, der kun kan aflæses på en fjende. */
const ON_ENEMY: ReadonlySet<StyleOpening["kind"]> = new Set(["chain", "thrown", "venom", "side", "behind", "aside", "mark"]);
export const needsEnemy = (openings: readonly StyleOpening[] | undefined): boolean => !!openings?.some((o) => ON_ENEMY.has(o.kind));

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
  /** Mærkerne på målet. */
  marks: ReadonlySet<StatusMark>;
  /** Den seneste evne, man brugte, dens slags, og hvor længe siden (s). */
  used: AbilityId | null;
  usedKind: AbilityDef["kind"] | null;
  usedAgo: number;
  /** Andelen af liv hos en selv og hos den, en venlig evne ville gælde. */
  health: number;
  allyHealth: number;
}

/** Kampen, når der ikke er nogen fjende som mål: kun det, man selv har gjort, tæller. */
export const noEnemy = { last: null, lastThrown: false, lastAgo: Infinity, venoms: 0, angle: 0, aside: false, marks: new Set<StatusMark>() } as const;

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
      case "mark": return c.marks.has(o.mark);
      case "after": return c.used === o.ability && c.usedAgo <= OPENING_WINDOW + slack;
      case "mended": return c.usedKind === "heal" && c.usedAgo <= OPENING_WINDOW + slack;
      case "wounded": return c.allyHealth < o.below;
      case "hurt": return c.health < o.below;
    }
  });

/** Sekunder, før en åben stilart lukker igen; uendelig, når den afhænger af målet eller pladsen og ikke af tiden. */
export const openingLeft = (openings: readonly StyleOpening[] | undefined, c: OpeningContext): number =>
  Math.min(Infinity, ...(openings ?? []).map((o) => {
    switch (o.kind) {
      case "chain": case "thrown": return OPENING_WINDOW - c.lastAgo;
      case "reaction": return OPENING_WINDOW - c.reactionAgo;
      case "after": case "mended": return OPENING_WINDOW - c.usedAgo;
      default: return Infinity;
    }
  }));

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
  // Ridder
  mirror_light: "Når slaget preller af, så lad lyset løbe samme vej tilbage.",
  shield_and_blade: "Bank først på med skjoldet. Gå så ind med klingen, mens han leder efter døren.",
  wall_breaker: "En mur vælter lettest, når den allerede vakler.",
  shining_blade: "Hel først. Lad så hånden, der endnu lyser, føre sværdet.",
  solstice_blow: "Fæld dommen i lyset, og lad det største stål fuldbyrde den.",
  shifting_grip: "Begynd let med følgehugget, og slut tungt med begge hænder.",
  // Barbar
  stone_wrath: "Når det halve af dig er væk, skal den anden halvdel bide.",
  felling: "Træet bløder harpiks, før det falder. Find den store økse.",
  blood_rain: "Hvor det allerede bløder, skal to økser danse.",
  landslide: "Lad slaget glide af stenen, og svar med hele fjeldsiden.",
  axe_wall: "Såret, men ikke ramt: gå ud ad slagets bane og ind med begge økser.",
  fetched_axe: "Kast den lette økse først. Hent den med den tunge.",
  // Magiker
  warm_current: "Lad strømmen løbe ud til dine venner, mens du ser på en, der brænder.",
  thaw: "Ild på is. Hvad bliver der af vandet?",
  fire_rune: "Tegn først runen på ham. Runer er tørre og brænder godt.",
  ice_floe: "Se på den, der fryser, og kald på havet.",
  wellspring: "Der løber kraft under hver rune. Kald på vandet, mens den lyser.",
  crystal: "Kulde og rune på samme krop, og så et slag af ren magi.",
  // Præst
  twin_grace: "Den hånd, der lige har helet, kan også dømme.",
  life_shield: "Når din ven er under det halve, kommer helbredelsen for sent. Stil dig imellem med et værn.",
  wanderers_mercy: "Par slaget, og giv det videre som liv.",
  retaliation: "Sig værneordet. Sig så dommen i samme åndedrag.",
  staff_guard: "Staven tog slaget for dig. Lad et værn tage det næste for de andre.",
  bell_strike: "Par slaget fra den, lyset har mærket, og lad staven svare som en klokke.",
};

/**
 * Det, der løser gåderne for de nye klasser (6.187): en evne fra linjen `line`, brugt mens åbningerne står der.
 * Skyggens gåder ser på mere end det og står i serverens training.ts.
 */
export const CROSS_DEEDS: Readonly<Partial<Record<AbilityId, { line: LineId; when: readonly StyleOpening[] }>>> = {
  mirror_light: { line: "light", when: [{ kind: "reaction" }] },
  shield_and_blade: { line: "sword", when: [{ kind: "chain", after: "shield_bash" }] },
  wall_breaker: { line: "greatsword", when: [{ kind: "mark", mark: "daze" }] },
  shining_blade: { line: "sword", when: [{ kind: "mended" }] },
  solstice_blow: { line: "greatsword", when: [{ kind: "chain", after: "righteous_judgement" }] },
  shifting_grip: { line: "greatsword", when: [{ kind: "chain", after: "quick_cut" }] },
  stone_wrath: { line: "wild", when: [{ kind: "hurt", below: 0.5 }] },
  felling: { line: "greataxe", when: [{ kind: "mark", mark: "bleed" }] },
  blood_rain: { line: "twinaxe", when: [{ kind: "mark", mark: "bleed" }] },
  landslide: { line: "greataxe", when: [{ kind: "reaction" }] },
  axe_wall: { line: "twinaxe", when: [{ kind: "reaction" }, { kind: "hurt", below: 0.8 }] },
  fetched_axe: { line: "greataxe", when: [{ kind: "chain", after: "axe_throw" }] },
  warm_current: { line: "tide", when: [{ kind: "mark", mark: "fire" }] },
  thaw: { line: "fire", when: [{ kind: "mark", mark: "frost" }] },
  fire_rune: { line: "fire", when: [{ kind: "mark", mark: "rune" }] },
  ice_floe: { line: "tide", when: [{ kind: "mark", mark: "frost" }] },
  wellspring: { line: "tide", when: [{ kind: "mark", mark: "rune" }] },
  crystal: { line: "arcane", when: [{ kind: "mark", mark: "frost" }, { kind: "mark", mark: "rune" }] },
  twin_grace: { line: "verdict", when: [{ kind: "mended" }] },
  life_shield: { line: "ward", when: [{ kind: "wounded", below: 0.5 }] },
  wanderers_mercy: { line: "life", when: [{ kind: "reaction" }] },
  retaliation: { line: "verdict", when: [{ kind: "after", ability: "ward_word" }] },
  staff_guard: { line: "ward", when: [{ kind: "reaction" }] },
  bell_strike: { line: "staff", when: [{ kind: "reaction" }, { kind: "mark", mark: "light" }] },
};
/** Så langt væk (m) skal man stå for at løse gåden om Skud fra mørket. */
export const FAR_SHOT = 18;
