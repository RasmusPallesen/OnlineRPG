import type { FactionId } from "../factions";
import type { MonsterDef } from "./monsters";

/**
 * Hvor kloge monstrene er, når de kæmper sammen (6.151). Forstanden afgør, hvordan en flok stiller sig op, hvem der
 * holder afstand, og om de passer på hinanden. Fraktionen giver en standard, og et enkelt monster kan have sin egen
 * (MonsterTraits.mind). Selve opførslen ligger i serverens game/tactics.ts.
 */
export type MonsterMind = "mindless" | "beast" | "pack" | "cunning" | "trained";

export interface MindDef {
  name: string;
  /** Opstillingen om målet: en vifte forfra, eller hele vejen rundt om det. */
  formation: "fan" | "circle";
  /** Grader mellem to naboer i en vifte. */
  spacing: number;
  /** Andel af nærkæmperne, der går på ad gangen; resten kredser og springer ind bagfra. */
  press: number;
  /** Skytter og magikere træder tilbage, når nogen kommer for tæt på. */
  keepsDistance: boolean;
  /** Vælger mål med omtanke: den sårede, helbrederen, og den, der er ude efter deres egen helbreder. */
  picksTargets: boolean;
  /** Flygter såret, helst hen til venner, der ikke er med i kampen endnu. */
  flees: boolean;
  /** Den sårede trækker sig hen til gruppens helbreder. */
  fallsBack: boolean;
  /** Råber til hinanden, så man kan høre planen. */
  speaks: boolean;
}

export const MINDS: Readonly<Record<MonsterMind, MindDef>> = {
  // Zombier, benrade og ånder: lige på, uden tanke for hinanden.
  mindless: { name: "Tankeløs", formation: "fan", spacing: 28, press: 1, keepsDistance: false, picksTargets: false, flees: false, fallsBack: false, speaks: false },
  // Vildsvin og bjørne: hver for sig og forfra.
  beast: { name: "Dyr", formation: "fan", spacing: 45, press: 1, keepsDistance: false, picksTargets: false, flees: false, fallsBack: false, speaks: false },
  // Ulve: nogle bider, mens de andre kredser om byttet.
  pack: { name: "Flokdyr", formation: "circle", spacing: 0, press: 0.6, keepsDistance: false, picksTargets: true, flees: false, fallsBack: false, speaks: false },
  // Gobliner og røvere: omringer, vælger den svage og stikker af, når det går galt.
  cunning: { name: "Snu", formation: "circle", spacing: 0, press: 1, keepsDistance: true, picksTargets: true, flees: true, fallsBack: false, speaks: true },
  // Orker, soldater og alfer: linje og flanker, helbrederen bagved, og de sårede skiftes ud.
  trained: { name: "Trænet", formation: "circle", spacing: 0, press: 1, keepsDistance: true, picksTargets: true, flees: false, fallsBack: true, speaks: true },
};

export const isMind = (v: unknown): v is MonsterMind => typeof v === "string" && Object.hasOwn(MINDS, v);

const FACTION_MIND: Readonly<Record<FactionId, MonsterMind>> = {
  lindevang: "trained",
  hedevogterne: "trained",
  floddal: "trained",
  fraktionslos: "trained",
  jernkaeberne: "trained",
  askefyrstens_horde: "trained",
  vampyrhoffet: "trained",
  frostalferne: "trained",
  kragebanden: "cunning",
  fredlose: "cunning",
  goblinerne: "cunning",
  humbai: "cunning",
  nisserne: "cunning",
  dalens_dyr: "beast",
  plateauets_dyr: "beast",
  kryptens_dode: "mindless",
  de_rastlose: "mindless",
  frostaanderne: "mindless",
  den_gamle_slaegt: "mindless",
  de_glemte: "mindless",
};

export const mindOf = (def: MonsterDef): MonsterMind => def.traits?.mind ?? FACTION_MIND[def.faction];

/**
 * En formular, et monster bruger for gruppen eller mod spilleren (MonsterTraits.support). Den har altid casttid og
 * kan afbrydes, så den er noget at gøre ved og ikke bare noget, der sker.
 */
export interface SupportSpell {
  name: string;
  /**
   * heal: helbreder en såret ven. buff: gør vennerne stærkere (inden for `radius`). ward: skærmer den ven, der bliver
   * slået på. control: lægger en status på en spiller.
   */
  kind: "heal" | "buff" | "ward" | "control";
  /** Casttid i sekunder (mindst 1). */
  cast: number;
  cooldown: number;
  range: number;
  /** heal: andelen af målets fulde liv, der kommer tilbage. Elitefjender får ELITE_HEAL af det. */
  heal?: number;
  /** buff: rækker til alle venner inden for så mange meter af magikeren. */
  radius?: number;
  /** Statussen (alle undtagen heal). */
  status?: { id: string; duration: number };
}

/** Så stor en del af en helbredelse virker på elitefjender: en boss skal ikke kunne heles op igen. */
export const ELITE_HEAL = 0.35;
/** Sekunder, en afbrudt magiker går uden formularer. */
export const SPELL_LOCKOUT_SECONDS = 5;
/** Så længe (sekunder) kan monstre højst bedøve en spiller og holde ham fast eller tavs. */
export const MAX_STUN_SECONDS = 2.5;
export const MAX_HOLD_SECONDS = 4;
/** Så længe (sekunder) kan monstrene ikke tage kontrollen fra en spiller igen, når den sidste er udløbet. */
export const CONTROL_REST_SECONDS = 12;

/** Det, præsten og magikeren blandt mennesker kan, når monstret ikke har sit eget. */
export const CLASS_SUPPORT: Readonly<Record<string, readonly SupportSpell[]>> = {
  priest: [{ name: "Hastig bøn", kind: "heal", cast: 2.2, cooldown: 14, range: 18, heal: 0.22 }],
  mage: [{ name: "Frostlænker", kind: "control", cast: 1.8, cooldown: 22, range: 18, status: { id: "rooted", duration: 2.5 } }],
};

export type BarkTopic = "surround" | "heal" | "guard" | "back" | "flee" | "help" | "lost" | "control";

type Voice = Readonly<Record<BarkTopic, readonly string[]>>;
const ORCS: Voice = {
  surround: ["Rundt om dem! Lad dem ikke vende sig!", "Luk ringen!", "Flankerne! Nu!"],
  heal: ["Sejdmand! Blod til blod!", "Stå op! Du er ikke færdig!"],
  guard: ["Rør ham ikke!", "Beskyt sejdmanden!"],
  back: ["Bagud! Få lukket det sår!", "Byt! Jeg tager din plads!"],
  flee: ["Tilbage!"],
  help: ["Jernkæber! Her!"],
  lost: ["Han er faldet! Hvem fører os nu?", "Nej! Ikke ham!"],
  control: ["Hold dem fast!", "Rødderne har dig nu!"],
};
const GOBLINS: Voice = {
  surround: ["Bagfra! Bagfra, dit fjols!", "Hihi! Se dig om!", "Du tager forsiden!"],
  heal: ["Av! Pust på den!"],
  guard: ["Hov! Lad ham være!"],
  back: ["Din tur!"],
  flee: ["Det her var ikke aftalen!", "Løb! Løb!", "Jeg skulle hjem nu!"],
  help: ["Hjæælp! De slår!", "Kom og hjælp, I dovne rodfrugter!"],
  lost: ["Høvdingen er død! Hvem får hans hat?"],
  control: ["Sidder du fast? Hihi!"],
};
const HUMBAIS: Voice = {
  surround: ["Stille. Gå om bag dem.", "Som vi øvede det. Rundt!"],
  heal: ["Øjet ser dig. Bliv her.", "Drik! Det er kun halvt gift."],
  guard: ["Væk fra seeren!"],
  back: ["Byt med mig!"],
  flee: ["Vi er for få til det her!"],
  help: ["Humbai! Til fanen!"],
  lost: ["Hun er væk! Hvem bestemmer så?"],
  control: ["Stå stille, og hør efter."],
};
const PEOPLE: Voice = {
  surround: ["Gå om bag dem!", "Del jer! Fra begge sider!", "Hold ham travlt, så tager jeg ryggen!"],
  heal: ["Hold ud, jeg har dig!", "Bliv stående!"],
  guard: ["Hold jer fra de sårede!", "Dæk bagtroppen!"],
  back: ["Jeg bløder! Tag over!", "Bagud, jeg har dig!"],
  flee: ["Det er det ikke værd!", "Red sig, hvem der kan!"],
  help: ["Hjælp! Vi bliver angrebet!", "Herover! Alle sammen!"],
  lost: ["De har fældet ham!", "Hvad gør vi nu?"],
  control: ["Hold dem fast!", "Nu! Mens de står stille!"],
};
const COURT: Voice = {
  surround: ["Omring dem. Langsomt.", "Der er ingen vej ud.", "Vend dig om, lille ven."],
  heal: ["Drik, og rejs dig.", "Du dør ikke uden tilladelse."],
  guard: ["Bliv fra alkymisten!"],
  back: ["Træd tilbage. Du drypper."],
  flee: ["Til skyggerne!"],
  help: ["Gæster! Vi har gæster!"],
  lost: ["Umuligt!", "Herren vil høre om det her!"],
  control: ["Stå stille.", "Du går ingen steder."],
};
const DEAD: Voice = {
  surround: ["Luk … ringen …", "Fra … alle … sider …"],
  heal: ["Rejs dig … igen …"],
  guard: ["Skærm … røsten …"],
  back: ["Vig …"],
  flee: ["Vig …"],
  help: ["Vågn …"],
  lost: ["Stilhed … endelig …"],
  control: ["Bliv … hos os …"],
};
const ALVES: Voice = {
  surround: ["Spred jer. Tag vinklerne.", "Bag dem, stille."],
  heal: ["Lyset holder dig.", "Ikke i dag."],
  guard: ["Skærm lysvogteren!"],
  back: ["Træd ud, jeg dækker dig."],
  flee: ["Fald tilbage!"],
  help: ["Plateauet kalder! Til os!"],
  lost: ["Frosten tager imod dig."],
  control: ["Isen holder dig.", "Stå, og hør dommen."],
};

const VOICES: Partial<Record<FactionId, Voice>> = {
  jernkaeberne: ORCS,
  goblinerne: GOBLINS,
  humbai: HUMBAIS,
  nisserne: GOBLINS,
  kragebanden: PEOPLE,
  fredlose: PEOPLE,
  fraktionslos: PEOPLE,
  lindevang: PEOPLE,
  floddal: PEOPLE,
  hedevogterne: PEOPLE,
  vampyrhoffet: COURT,
  frostalferne: ALVES,
  askefyrstens_horde: DEAD,
  de_rastlose: DEAD,
  kryptens_dode: DEAD,
  den_gamle_slaegt: DEAD,
};

/** Det, et monster kan råbe til de andre; tomt for dem, der ikke taler. */
export function barks(def: MonsterDef, topic: BarkTopic): readonly string[] {
  return MINDS[mindOf(def)].speaks ? (VOICES[def.faction]?.[topic] ?? []) : [];
}
