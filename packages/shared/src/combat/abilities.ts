import type { CharacterModel } from "../constants";
import type { SpecId } from "./specs";
import type { StatusId } from "./statuses";

/** Kamp: tab-target. Evner koster energi, mana eller raseri; store trylleformularer har casttid. */

/** Fælles nedkøling efter enhver evne (sekunder). */
export const GLOBAL_COOLDOWN = 1.0;
/** Ekstra rækkevidde serveren tillader, fordi klient og server ser positioner lidt forskudt i tid. */
export const RANGE_TOLERANCE = 1.5;
/** Hvor tidligt (sekunder) en evne må komme før nedkølingen er slut, pga. netværksjitter. */
export const COOLDOWN_TOLERANCE = 0.15;
/** Pladser i én række af handlingslinjen (tasterne 1–9, 0, - og =). */
export const ACTION_BAR_ROW = 12;
/** Pladser i alt: nederste række (pladserne 0–11, tasterne alene) og en øverste (12–23, med Alt). */
export const ACTION_BAR_SLOTS = ACTION_BAR_ROW * 2;
/** Kombinationspoint (Skygge): højst så mange, og de forsvinder uden ny opbygning efter så mange sekunder. */
export const MAX_COMBO_POINTS = 5;
export const COMBO_DECAY_SECONDS = 10;
/** Raseri (Barbar): hvor meget man får af at tage et slag, og hvor hurtigt det falder uden for kamp. */
export const RAGE_PER_HIT_TAKEN = 6;
export const RAGE_DECAY_PER_SECOND = 4;

export type AbilityId =
  // Ridder
  | "slash"
  | "shield_bash"
  | "challenge"
  | "second_wind"
  | "shield_wall"
  | "protect"
  | "courage"
  | "aegis"
  // Barbar
  | "axe_chop"
  | "cleave"
  | "war_cry"
  | "enrage"
  | "bloodthirst"
  | "savage_mend"
  | "sunder"
  | "hamstring"
  // Skygge
  | "stab"
  | "throw_knife"
  | "rend"
  | "poison_dagger"
  | "evade"
  | "eviscerate"
  | "kidney_shot"
  | "garrote"
  | "blind"
  | "smoke_bomb"
  // Magiker
  | "firebolt"
  | "frost_lance"
  | "mend"
  | "barrier"
  | "ignite"
  | "firestorm"
  | "arcane_intellect"
  | "frost_nova"
  | "hypnosis"
  | "entangle"
  | "hex"
  | "deep_freeze"
  | "vulnerability"
  // Præst
  | "smite"
  | "holy_light"
  | "judgement"
  | "renew"
  | "faith_shield"
  | "prayer"
  | "swiftness"
  | "holy_nova"
  | "doomsday"
  | "turn_undead"
  | "cleanse"
  | "blessing_might"
  | "blessing_ward"
  // Specialiseringer (niveau 10+)
  | "lay_on_hands"
  | "holy_bulwark"
  | "righteous_judgement"
  | "shield_block"
  | "avenging_strike"
  | "unyielding"
  | "killing_blow"
  | "blood_frenzy"
  | "beast_roar"
  | "iron_skin"
  | "taunting_roar"
  | "last_stand"
  | "ambush"
  | "death_mark"
  | "shadow_dance"
  | "aimed_shot"
  | "snare_trap"
  | "volley"
  | "meteor"
  | "arcane_blast"
  | "spreading_flames"
  | "tidal_shield"
  | "mana_surge"
  | "clarity"
  | "fountain"
  | "guardian_angel"
  | "restoration"
  | "wrath"
  | "fire_from_heaven"
  | "righteous_fury"
  | "conjure_torch";

/** Hvem en evne virker på. */
export type AbilityTarget =
  /** Et fjendtligt mål (evt. med splash omkring det, se `radius`). */
  | "enemy"
  /** En spiller; uden gyldigt mål virker den på en selv. */
  | "ally"
  | "self"
  /** Alle fjender omkring en selv (skade/svækkelse) eller alle i gruppen omkring en selv (helbredelse/buff). */
  | "area";

export interface StatusApplication {
  status: StatusId;
  /** Hvem der får den: målet, en selv, eller hele gruppen omkring en selv. */
  to: "target" | "self" | "group";
  /** Anden varighed end statussens standard. */
  duration?: number;
  /** Ekstra sekunder pr. kombinationspoint (afslutninger). */
  durationPerPoint?: number;
}

export interface AbilityDef {
  id: AbilityId;
  name: string;
  description: string;
  /** Bruges til visning og til at vide, om evnen skader, heler eller støtter. */
  kind: "damage" | "heal" | "buff";
  target: AbilityTarget;
  /** Rækkevidde i meter (0 for evner på en selv). */
  range: number;
  /** Radius for splash (enemy) eller område (area), i meter. */
  radius?: number;
  /** Casttid i sekunder; bevægelse afbryder. */
  cast?: number;
  /** Egen nedkøling i sekunder (0 = kun den fælles). */
  cooldown: number;
  /** Skade/helbredelse på niveau 1 (0,0 = ingen direkte virkning). */
  power: readonly [number, number];
  /** Hvad den koster i klassens ressource. */
  cost: number;
  /** Hvilket niveau evnen læres på. */
  level: number;
  /**
   * Hvad der gør den stærkere: "weapon" skalerer med styrke, "spell" med
   * klassens magiske attribut (intelligens eller visdom), "none" kun med niveau.
   */
  scaling: "weapon" | "spell" | "none";
  /** Trusselsfaktor over for monstre (standard 1; tanke højere, helbredelse lavere). */
  threat?: number;
  /** Tvinger monstrene til at angribe en i så mange sekunder. */
  taunt?: number;
  /** Statuseffekter evnen lægger på. */
  apply?: readonly StatusApplication[];
  /** Størrelse på tik (skade/helbredelse over tid) eller skjold, som power men uden direkte virkning. */
  statusPower?: readonly [number, number];
  /** Raseri man får af at ramme. */
  gain?: number;
  /** Kombinationspoint evnen giver. */
  combo?: number;
  /** En afslutning: bruger alle kombinationspoint og bliver stærkere af dem. */
  finisher?: boolean;
  /** Andel af den givne skade man selv bliver helbredt med. */
  lifesteal?: number;
  /** Kun for denne specialisering (ellers for alle i klassen). */
  spec?: SpecId;
  /** Fjerner alle skadelige statuser fra målet (eller gruppen). */
  cleanse?: boolean;
  /** Giver mål (makker) så meget energi/mana (ikke raseri). */
  restore?: readonly [number, number];
  /** Skaden ganges med `factor`, når målets liv er under andelen `below`. */
  execute?: { below: number; factor: number };
  /** Animation figuren afspiller. */
  animation: string;
  /** Vises et projektil fra figuren til målet? */
  projectile?: "fire" | "frost" | "knife" | "holy";
  /** Fremmaner denne genstand i dens plads (fx en magisk fakkel i venstre hånd). */
  conjure?: string;
}

const ABILITY_LIST: AbilityDef[] = [
  // --- Ridder: tank og beskytter (energi) ---
  {
    id: "slash",
    name: "Sværdhug",
    description: "Et hurtigt hug med sværdet.",
    kind: "damage",
    target: "enemy",
    range: 3.2,
    cooldown: 0,
    power: [9, 13],
    cost: 14,
    level: 1,
    scaling: "weapon",
    threat: 1.5,
    animation: "1H_Melee_Attack_Chop",
  },
  {
    id: "shield_bash",
    name: "Skjoldslag",
    description: "Et kraftigt slag, der bedøver målet et kort øjeblik.",
    kind: "damage",
    target: "enemy",
    range: 3.2,
    cooldown: 8,
    power: [16, 22],
    cost: 25,
    level: 1,
    scaling: "weapon",
    threat: 2,
    apply: [{ status: "stunned", to: "target", duration: 2 }],
    animation: "1H_Melee_Attack_Slice_Horizontal",
  },
  {
    id: "challenge",
    name: "Udfordring",
    description: "Tvinger fjenden til at angribe dig et par sekunder.",
    kind: "buff",
    target: "enemy",
    range: 12,
    cooldown: 10,
    power: [0, 0],
    cost: 15,
    level: 2,
    scaling: "none",
    threat: 3,
    taunt: 4,
    animation: "Spellcast_Raise",
  },
  {
    id: "second_wind",
    name: "Andet pust",
    description: "Samler kræfterne og helbreder dig selv.",
    kind: "heal",
    target: "self",
    range: 0,
    cooldown: 20,
    power: [30, 40],
    cost: 50,
    level: 3,
    scaling: "none",
    animation: "Spellcast_Raise",
  },
  {
    id: "shield_wall",
    name: "Skjoldmur",
    description: "Du tager 40 % mindre skade i 8 sekunder.",
    kind: "buff",
    target: "self",
    range: 0,
    cooldown: 30,
    power: [0, 0],
    cost: 25,
    level: 4,
    scaling: "none",
    apply: [{ status: "shield_wall", to: "self" }],
    animation: "Block",
  },
  {
    id: "protect",
    name: "Beskyt",
    description: "En makker tager 25 % mindre skade i 15 sekunder.",
    kind: "buff",
    target: "ally",
    range: 16,
    cooldown: 15,
    power: [0, 0],
    cost: 20,
    level: 6,
    scaling: "none",
    threat: 2,
    apply: [{ status: "protected", to: "target" }],
    animation: "Spellcast_Raise",
  },

  // --- Barbar: raseri ---
  {
    id: "axe_chop",
    name: "Øksehug",
    description: "Et tungt hug med øksen. Giver raseri.",
    kind: "damage",
    target: "enemy",
    range: 3.4,
    cooldown: 0,
    power: [8, 12],
    cost: 0,
    level: 1,
    scaling: "weapon",
    gain: 8,
    animation: "2H_Melee_Attack_Chop",
  },
  {
    id: "cleave",
    name: "Hvirvelhug",
    description: "En snurrende øksesving, der rammer alle fjender omkring dig.",
    kind: "damage",
    target: "area",
    range: 0,
    radius: 5,
    cooldown: 6,
    power: [11, 16],
    cost: 30,
    level: 1,
    scaling: "weapon",
    gain: 4,
    animation: "2H_Melee_Attack_Spin",
  },
  {
    id: "war_cry",
    name: "Krigsråb",
    description: "Fjender omkring dig gør 20 % mindre skade og vender sig mod dig.",
    kind: "buff",
    target: "area",
    range: 0,
    radius: 10,
    cooldown: 20,
    power: [0, 0],
    cost: 20,
    level: 3,
    scaling: "none",
    threat: 2.5,
    taunt: 3,
    apply: [{ status: "war_cry", to: "target" }],
    animation: "Spellcast_Raise",
  },
  {
    id: "enrage",
    name: "Raseri",
    description: "Du gør 25 % mere skade i 10 sekunder.",
    kind: "buff",
    target: "self",
    range: 0,
    cooldown: 30,
    power: [0, 0],
    cost: 30,
    level: 4,
    scaling: "none",
    apply: [{ status: "enraged", to: "self" }],
    animation: "Spellcast_Raise",
  },
  {
    id: "bloodthirst",
    name: "Blodtørst",
    description: "Et vildt slag, der helbreder dig for halvdelen af skaden.",
    kind: "damage",
    target: "enemy",
    range: 3.4,
    cooldown: 10,
    power: [20, 26],
    cost: 30,
    level: 6,
    scaling: "weapon",
    lifesteal: 0.5,
    gain: 6,
    animation: "2H_Melee_Attack_Chop",
  },
  {
    id: "savage_mend",
    name: "Barbarisk helbredelse",
    description: "Bider tænderne sammen og heler dig selv.",
    kind: "heal",
    target: "self",
    range: 0,
    cooldown: 30,
    power: [45, 60],
    cost: 40,
    level: 8,
    scaling: "none",
    animation: "Spellcast_Raise",
  },

  // --- Skygge: kombinationspoint (energi) ---
  {
    id: "stab",
    name: "Dolkestik",
    description: "To hurtige stik med dolkene. Giver et kombinationspoint.",
    kind: "damage",
    target: "enemy",
    range: 3.0,
    cooldown: 0,
    power: [9, 14],
    cost: 12,
    level: 1,
    scaling: "weapon",
    combo: 1,
    animation: "Dualwield_Melee_Attack_Stab",
  },
  {
    id: "throw_knife",
    name: "Kastekniv",
    description: "Kaster en kniv mod målet på afstand. Giver et kombinationspoint.",
    kind: "damage",
    target: "enemy",
    range: 18,
    cooldown: 3,
    power: [12, 17],
    cost: 20,
    level: 1,
    scaling: "weapon",
    combo: 1,
    animation: "1H_Ranged_Shoot",
    projectile: "knife",
  },
  {
    id: "rend",
    name: "Blødning",
    description: "Afslutning: målet bløder i 12 sekunder, mere for hvert kombinationspoint.",
    kind: "damage",
    target: "enemy",
    range: 3.0,
    cooldown: 0,
    power: [0, 0],
    cost: 22,
    level: 2,
    scaling: "weapon",
    finisher: true,
    statusPower: [4, 6],
    apply: [{ status: "bleeding", to: "target" }],
    animation: "Dualwield_Melee_Attack_Stab",
  },
  {
    id: "poison_dagger",
    name: "Giftdolk",
    description: "Et stik med gift. Giver et kombinationspoint.",
    kind: "damage",
    target: "enemy",
    range: 3.0,
    cooldown: 0,
    power: [6, 9],
    cost: 18,
    level: 4,
    scaling: "weapon",
    combo: 1,
    statusPower: [3, 5],
    apply: [{ status: "poisoned", to: "target" }],
    animation: "Dualwield_Melee_Attack_Stab",
  },
  {
    id: "evade",
    name: "Undvig",
    description: "Meget større chance for at undvige angreb i 6 sekunder.",
    kind: "buff",
    target: "self",
    range: 0,
    cooldown: 25,
    power: [0, 0],
    cost: 25,
    level: 5,
    scaling: "none",
    apply: [{ status: "evasion", to: "self" }],
    animation: "Spellcast_Raise",
  },
  {
    id: "eviscerate",
    name: "Nådestød",
    description: "Afslutning: stor skade, mere for hvert kombinationspoint.",
    kind: "damage",
    target: "enemy",
    range: 3.0,
    cooldown: 0,
    power: [16, 22],
    cost: 25,
    level: 6,
    scaling: "weapon",
    finisher: true,
    animation: "Dualwield_Melee_Attack_Stab",
  },
  {
    id: "kidney_shot",
    name: "Bedøvende slag",
    description: "Afslutning: bedøver målet, længere for hvert kombinationspoint.",
    kind: "damage",
    target: "enemy",
    range: 3.0,
    cooldown: 20,
    power: [4, 6],
    cost: 25,
    level: 8,
    scaling: "weapon",
    finisher: true,
    apply: [{ status: "stunned", to: "target", duration: 1, durationPerPoint: 1 }],
    animation: "Dualwield_Melee_Attack_Stab",
  },

  {
    id: "garrote",
    name: "Kvælertag",
    description: "Et lydløst snøreangreb, der gør målet tavst: det kan ikke kaste formularer eller skyde.",
    kind: "damage",
    target: "enemy",
    range: 3.4,
    cooldown: 20,
    power: [10, 14],
    cost: 25,
    level: 7,
    scaling: "weapon",
    threat: 1,
    apply: [{ status: "silenced", to: "target", duration: 8 }],
    animation: "Dualwield_Melee_Attack_Stab",
  },

  // --- Magiker: skade og støtte (mana) ---
  {
    id: "firebolt",
    name: "Ildpil",
    description: "Kaster en ildkugle mod målet på afstand.",
    kind: "damage",
    target: "enemy",
    range: 24,
    cooldown: 0,
    power: [8, 12],
    cost: 10,
    level: 1,
    scaling: "spell",
    animation: "Spellcast_Shoot",
    projectile: "fire",
  },
  {
    id: "frost_lance",
    name: "Frostlanse",
    description: "En isnende lanse med stor skade, der sænker målet. Kræver casttid.",
    kind: "damage",
    target: "enemy",
    range: 24,
    cast: 1.5,
    cooldown: 0,
    power: [20, 27],
    cost: 25,
    level: 1,
    scaling: "spell",
    apply: [{ status: "slowed", to: "target" }],
    animation: "Spellcast_Long",
    projectile: "frost",
  },
  {
    id: "mend",
    name: "Helbred",
    description: "Helbreder dig selv med magi.",
    kind: "heal",
    target: "self",
    range: 0,
    cooldown: 10,
    power: [30, 40],
    cost: 30,
    level: 2,
    scaling: "spell",
    animation: "Spellcast_Raise",
  },
  {
    id: "barrier",
    name: "Barriere",
    description: "Et skjold om en makker, der optager skade i 10 sekunder.",
    kind: "buff",
    target: "ally",
    range: 20,
    cooldown: 8,
    power: [0, 0],
    cost: 25,
    level: 3,
    scaling: "spell",
    threat: 0.5,
    statusPower: [28, 36],
    apply: [{ status: "barrier", to: "target" }],
    animation: "Spellcast_Raise",
  },
  {
    id: "ignite",
    name: "Forbrænding",
    description: "Sætter ild til målet, så det brænder i 12 sekunder.",
    kind: "damage",
    target: "enemy",
    range: 22,
    cooldown: 4,
    power: [0, 0],
    cost: 22,
    level: 4,
    scaling: "spell",
    statusPower: [5, 7],
    apply: [{ status: "burning", to: "target" }],
    animation: "Spellcast_Shoot",
    projectile: "fire",
  },
  {
    id: "firestorm",
    name: "Ildstorm",
    description: "En kæmpe ildkugle, der rammer målet og alle omkring det. Kræver casttid.",
    kind: "damage",
    target: "enemy",
    range: 22,
    radius: 5,
    cast: 2.5,
    cooldown: 8,
    power: [18, 25],
    cost: 45,
    level: 5,
    scaling: "spell",
    animation: "Spellcast_Long",
    projectile: "fire",
  },
  {
    id: "conjure_torch",
    name: "Fremman fakkel",
    description: "Du fremmaner en fakkel i venstre hånd, der brænder i 10 minutter og lyser op i mørket. Den forsvinder, når du slipper den eller logger ud.",
    kind: "buff",
    target: "self",
    range: 0,
    cast: 1.5,
    cooldown: 30,
    power: [0, 0],
    cost: 20,
    level: 3,
    scaling: "none",
    threat: 0,
    conjure: "conjured_torch",
    animation: "Spellcast_Raise",
  },
  {
    id: "arcane_intellect",
    name: "Arkan intellekt",
    description: "Giver dig og din gruppe 10 % mere magisk kraft i to minutter.",
    kind: "buff",
    target: "area",
    range: 0,
    radius: 30,
    cooldown: 0,
    power: [0, 0],
    cost: 40,
    level: 6,
    scaling: "none",
    threat: 0.5,
    apply: [{ status: "arcane_intellect", to: "group" }],
    animation: "Spellcast_Raise",
  },
  {
    id: "frost_nova",
    name: "Frostnova",
    description: "En kuldebølge, der skader og sænker alle fjender omkring dig.",
    kind: "damage",
    target: "area",
    range: 0,
    radius: 6,
    cooldown: 15,
    power: [10, 14],
    cost: 30,
    level: 8,
    scaling: "spell",
    apply: [{ status: "slowed", to: "target", duration: 5 }],
    animation: "Spellcast_Long",
  },

  {
    id: "hypnosis",
    name: "Hypnose",
    description: "Sender et enkelt mål i trance i op til 12 sekunder. Skade vækker det. Virker ikke på elitefjender. Kræver casttid.",
    kind: "buff",
    target: "enemy",
    range: 20,
    cast: 1.5,
    cooldown: 8,
    power: [0, 0],
    cost: 30,
    level: 6,
    scaling: "none",
    threat: 0.5,
    apply: [{ status: "mesmerized", to: "target" }],
    animation: "Spellcast_Long",
  },
  {
    id: "entangle",
    name: "Frostlænker",
    description: "Rodfæster målet og fjender tæt på det i 8 sekunder: de kan ikke bevæge sig, men godt angribe. Virker ikke på elitefjender.",
    kind: "damage",
    target: "enemy",
    range: 20,
    radius: 4,
    cooldown: 20,
    power: [6, 9],
    cost: 28,
    level: 9,
    scaling: "spell",
    threat: 0.7,
    apply: [{ status: "rooted", to: "target" }],
    animation: "Spellcast_Shoot",
    projectile: "frost",
  },

  // --- Præst: helbreder (mana) ---
  {
    id: "smite",
    name: "Hellig ild",
    description: "Kalder en flamme af helligt lys ned over målet.",
    kind: "damage",
    target: "enemy",
    range: 22,
    cooldown: 0,
    power: [8, 12],
    cost: 10,
    level: 1,
    scaling: "spell",
    animation: "Spellcast_Shoot",
    projectile: "holy",
  },
  {
    id: "holy_light",
    name: "Helligt lys",
    description: "Helbreder en makker (eller dig selv) kraftigt. Kræver casttid.",
    kind: "heal",
    target: "ally",
    range: 24,
    cast: 1.5,
    cooldown: 0,
    power: [38, 50],
    cost: 28,
    level: 1,
    scaling: "spell",
    threat: 0.5,
    animation: "Spellcast_Raise",
  },
  {
    id: "judgement",
    name: "Dom",
    description: "Et brag af lys, der rammer hårdt.",
    kind: "damage",
    target: "enemy",
    range: 22,
    cooldown: 7,
    power: [17, 23],
    cost: 28,
    level: 2,
    scaling: "spell",
    animation: "Spellcast_Long",
    projectile: "holy",
  },
  {
    id: "renew",
    name: "Fornyelse",
    description: "En makker bliver helbredt over tid i 12 sekunder.",
    kind: "heal",
    target: "ally",
    range: 24,
    cooldown: 3,
    power: [0, 0],
    cost: 22,
    level: 3,
    scaling: "spell",
    threat: 0.5,
    statusPower: [6, 8],
    apply: [{ status: "renewing", to: "target" }],
    animation: "Spellcast_Raise",
  },
  {
    id: "faith_shield",
    name: "Troens skjold",
    description: "Et lysskjold om en makker, der optager skade i 12 sekunder.",
    kind: "buff",
    target: "ally",
    range: 24,
    cooldown: 10,
    power: [0, 0],
    cost: 25,
    level: 4,
    scaling: "spell",
    threat: 0.5,
    statusPower: [34, 44],
    apply: [{ status: "faith_shield", to: "target" }],
    animation: "Spellcast_Raise",
  },
  {
    id: "prayer",
    name: "Bøn",
    description: "Helbreder alle i din gruppe i nærheden. Kræver casttid.",
    kind: "heal",
    target: "area",
    range: 0,
    radius: 20,
    cast: 2.5,
    cooldown: 8,
    power: [22, 30],
    cost: 45,
    level: 5,
    scaling: "spell",
    threat: 0.5,
    animation: "Spellcast_Raise",
  },
  {
    id: "swiftness",
    name: "Hast",
    description: "En makker (eller dig selv) løber 40 % hurtigere i 10 sekunder.",
    kind: "buff",
    target: "ally",
    range: 24,
    cooldown: 20,
    power: [0, 0],
    cost: 20,
    level: 6,
    scaling: "none",
    threat: 0.5,
    apply: [{ status: "swiftness", to: "target" }],
    animation: "Spellcast_Raise",
  },
  {
    id: "holy_nova",
    name: "Hellig nova",
    description: "En eksplosion af lys, der skader alle fjender omkring dig.",
    kind: "damage",
    target: "area",
    range: 0,
    radius: 6,
    cooldown: 10,
    power: [12, 18],
    cost: 35,
    level: 7,
    scaling: "spell",
    animation: "Spellcast_Long",
  },
  {
    id: "doomsday",
    name: "Dommedag",
    description: "Et vældigt lys, der rammer målet med stor kraft. Kræver casttid.",
    kind: "damage",
    target: "enemy",
    range: 22,
    cast: 2,
    cooldown: 15,
    power: [32, 42],
    cost: 45,
    level: 9,
    scaling: "spell",
    animation: "Spellcast_Long",
    projectile: "holy",
  },
  {
    id: "turn_undead",
    name: "Fordriv de døde",
    description: "Skræmmer målet, så det flygter i panik i 8 sekunder. Virker ikke på elitefjender.",
    kind: "buff",
    target: "enemy",
    range: 18,
    cooldown: 20,
    power: [0, 0],
    cost: 30,
    level: 6,
    scaling: "none",
    threat: 0.5,
    apply: [{ status: "feared", to: "target" }],
    animation: "Spellcast_Raise",
  },

  // --- Støtte, svækkelser og kontrol (se DESIGN 6.60) ---
  {
    id: "courage",
    name: "Indgyd mod",
    description: "Giver dig og din gruppe 7 % mindre skade og lidt større chance for at undvige i to minutter.",
    kind: "buff",
    target: "area",
    range: 0,
    radius: 30,
    cooldown: 0,
    power: [0, 0],
    cost: 35,
    level: 5,
    scaling: "none",
    threat: 1,
    apply: [{ status: "courage", to: "group" }],
    animation: "Spellcast_Raise",
  },
  {
    id: "aegis",
    name: "Skjoldkreds",
    description: "Løfter skjoldet over gruppen: alle i nærheden får et skjold, der optager skade i 15 sekunder.",
    kind: "buff",
    target: "area",
    range: 0,
    radius: 15,
    cooldown: 60,
    power: [0, 0],
    cost: 50,
    level: 8,
    scaling: "weapon",
    threat: 2,
    statusPower: [38, 50],
    apply: [{ status: "aegis", to: "group" }],
    animation: "Spellcast_Raise",
  },
  {
    id: "sunder",
    name: "Knus rustning",
    description: "Et tungt hug, der knuser målets rustning: det tager 15 % mere skade i 15 sekunder (gælder ikke oven i andre rustningsbrud).",
    kind: "damage",
    target: "enemy",
    range: 3.4,
    cooldown: 8,
    power: [6, 9],
    cost: 20,
    level: 5,
    scaling: "weapon",
    threat: 1.5,
    gain: 6,
    apply: [{ status: "sundered", to: "target" }],
    animation: "2H_Melee_Attack_Chop",
  },
  {
    id: "hamstring",
    name: "Hamstring",
    description: "Et slag mod benene, der sænker målet i 8 sekunder.",
    kind: "damage",
    target: "enemy",
    range: 3.4,
    cooldown: 12,
    power: [10, 14],
    cost: 25,
    level: 7,
    scaling: "weapon",
    gain: 6,
    apply: [{ status: "slowed", to: "target", duration: 8 }],
    animation: "2H_Melee_Attack_Chop",
  },
  {
    id: "blind",
    name: "Sand i øjnene",
    description: "Blænder målet, så det kun gør halvt så meget skade i 8 sekunder.",
    kind: "buff",
    target: "enemy",
    range: 3.6,
    cooldown: 18,
    power: [0, 0],
    cost: 15,
    level: 5,
    scaling: "none",
    threat: 0.5,
    apply: [{ status: "blinded", to: "target" }],
    animation: "Dualwield_Melee_Attack_Stab",
  },
  {
    id: "smoke_bomb",
    name: "Røgbombe",
    description: "En sky af røg omkring dig: fjender i nærheden sænkes og blændes i 5 sekunder.",
    kind: "buff",
    target: "area",
    range: 0,
    radius: 6,
    cooldown: 30,
    power: [0, 0],
    cost: 30,
    level: 9,
    scaling: "none",
    threat: 0.5,
    apply: [
      { status: "slowed", to: "target", duration: 5 },
      { status: "blinded", to: "target", duration: 5 },
    ],
    animation: "Spellcast_Raise",
  },
  {
    id: "hex",
    name: "Svækkelse",
    description: "En forbandelse: målet gør 25 % mindre skade og går lidt langsommere i 20 sekunder. Kræver casttid.",
    kind: "buff",
    target: "enemy",
    range: 22,
    cast: 1.0,
    cooldown: 12,
    power: [0, 0],
    cost: 22,
    level: 5,
    scaling: "none",
    threat: 0.5,
    apply: [{ status: "hexed", to: "target" }],
    animation: "Spellcast_Long",
  },
  {
    id: "deep_freeze",
    name: "Dybfrost",
    description: "Fryser et mål fast i 3 sekunder. Virker ikke på elitefjender.",
    kind: "damage",
    target: "enemy",
    range: 20,
    cooldown: 25,
    power: [4, 6],
    cost: 35,
    level: 7,
    scaling: "spell",
    apply: [{ status: "frozen", to: "target" }],
    animation: "Spellcast_Shoot",
    projectile: "frost",
  },
  {
    id: "vulnerability",
    name: "Arkan sårbarhed",
    description: "Gør målet sårbart: det tager 15 % mere skade i 25 sekunder (gælder ikke oven i andre rustningsbrud).",
    kind: "buff",
    target: "enemy",
    range: 22,
    cooldown: 20,
    power: [0, 0],
    cost: 24,
    level: 8,
    scaling: "none",
    threat: 0.5,
    apply: [{ status: "vulnerable", to: "target" }],
    animation: "Spellcast_Long",
  },
  {
    id: "cleanse",
    name: "Rens",
    description: "Fjerner alle skadelige virkninger (gift, ild, blødning, sænkning …) fra en makker.",
    kind: "buff",
    target: "ally",
    range: 24,
    cooldown: 6,
    power: [0, 0],
    cost: 25,
    level: 5,
    scaling: "none",
    threat: 0.5,
    cleanse: true,
    animation: "Spellcast_Raise",
  },
  {
    id: "blessing_might",
    name: "Styrkens velsignelse",
    description: "Giver dig og din gruppe 10 % mere skade i to minutter.",
    kind: "buff",
    target: "area",
    range: 0,
    radius: 30,
    cooldown: 0,
    power: [0, 0],
    cost: 40,
    level: 7,
    scaling: "none",
    threat: 0.5,
    apply: [{ status: "blessing_might", to: "group" }],
    animation: "Spellcast_Raise",
  },
  {
    id: "blessing_ward",
    name: "Beskyttelsens velsignelse",
    description: "Giver dig og din gruppe 8 % mindre skade i to minutter.",
    kind: "buff",
    target: "area",
    range: 0,
    radius: 30,
    cooldown: 0,
    power: [0, 0],
    cost: 40,
    level: 8,
    scaling: "none",
    threat: 0.5,
    apply: [{ status: "blessing_ward", to: "group" }],
    animation: "Spellcast_Raise",
  },

];

/** Evner man får af at vælge en specialisering (niveau 10, 12 og 15). */
const SPEC_ABILITY_LIST: AbilityDef[] = [
    // Paladin
    { id: "lay_on_hands", name: "Lægehånd", description: "Helbreder en makker meget kraftigt. Kræver casttid.", kind: "heal", target: "ally", range: 24, cast: 1.5, cooldown: 15, power: [75, 95], cost: 40, level: 10, scaling: "spell", threat: 0.5, spec: "paladin", animation: "Spellcast_Raise" },
    { id: "holy_bulwark", name: "Helligt skjold", description: "Et skjold om en makker, der optager meget skade og tiltrækker fjendernes vrede.", kind: "buff", target: "ally", range: 24, cooldown: 20, power: [0, 0], cost: 35, level: 12, scaling: "spell", threat: 2, statusPower: [55, 70], apply: [{ status: "holy_bulwark", to: "target" }], spec: "paladin", animation: "Spellcast_Raise" },
    { id: "righteous_judgement", name: "Retfærdig dom", description: "Et lysende slag, der helbreder dig for halvdelen af skaden.", kind: "damage", target: "enemy", range: 4, cooldown: 8, power: [26, 34], cost: 30, level: 15, scaling: "spell", threat: 1.5, lifesteal: 0.5, spec: "paladin", animation: "1H_Melee_Attack_Slice_Diagonal" },
    // Vagtridder
    { id: "shield_block", name: "Skjoldblok", description: "Du tager 60 % mindre skade i 5 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 40, power: [0, 0], cost: 30, level: 10, scaling: "none", apply: [{ status: "shield_block", to: "self" }], spec: "warden", animation: "Block" },
    { id: "avenging_strike", name: "Hævnslag", description: "Et hårdt slag, der tiltrækker mange fjenders opmærksomhed.", kind: "damage", target: "enemy", range: 3.2, cooldown: 6, power: [26, 34], cost: 35, level: 12, scaling: "weapon", threat: 3, spec: "warden", animation: "1H_Melee_Attack_Slice_Horizontal" },
    { id: "unyielding", name: "Uigennemtrængelig", description: "Du tager 30 % mindre skade og undviger lettere i 12 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 60, power: [0, 0], cost: 40, level: 15, scaling: "none", apply: [{ status: "unyielding", to: "self" }], spec: "warden", animation: "Block" },
    // Vilddyr
    { id: "killing_blow", name: "Dræberhug", description: "Et vildt hug, der gør dobbelt skade mod fjender med lavt liv.", kind: "damage", target: "enemy", range: 3.4, cooldown: 8, power: [30, 40], cost: 35, level: 10, scaling: "weapon", gain: 8, execute: { below: 0.3, factor: 2 }, spec: "beast", animation: "2H_Melee_Attack_Chop" },
    { id: "blood_frenzy", name: "Blodrus", description: "Du gør 20 % mere skade i 12 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 40, power: [0, 0], cost: 30, level: 12, scaling: "none", apply: [{ status: "blood_frenzy", to: "self" }], spec: "beast", animation: "Spellcast_Raise" },
    { id: "beast_roar", name: "Vilddyrsråb", description: "Du og din gruppe gør 10 % mere skade i 30 sekunder.", kind: "buff", target: "area", range: 0, radius: 30, cooldown: 45, power: [0, 0], cost: 30, level: 15, scaling: "none", apply: [{ status: "battle_roar", to: "group" }], spec: "beast", animation: "Spellcast_Raise" },
    // Bastion
    { id: "iron_skin", name: "Jernhud", description: "Du tager 30 % mindre skade i 15 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 45, power: [0, 0], cost: 30, level: 10, scaling: "none", apply: [{ status: "iron_skin", to: "self" }], spec: "bastion", animation: "Block" },
    { id: "taunting_roar", name: "Hånende brøl", description: "Alle fjender omkring dig vender sig mod dig i 5 sekunder.", kind: "buff", target: "area", range: 0, radius: 12, cooldown: 12, power: [0, 0], cost: 25, level: 12, scaling: "none", threat: 3, taunt: 5, spec: "bastion", animation: "Spellcast_Raise" },
    { id: "last_stand", name: "Standhaftighed", description: "Du heler dig selv over tid i 12 sekunder.", kind: "heal", target: "self", range: 0, cooldown: 60, power: [0, 0], cost: 40, level: 15, scaling: "none", statusPower: [10, 14], apply: [{ status: "fortitude", to: "self" }], spec: "bastion", animation: "Spellcast_Raise" },
    // Snigmorder
    { id: "ambush", name: "Baghold", description: "Et dødbringende overfald. Giver to kombinationspoint.", kind: "damage", target: "enemy", range: 3, cooldown: 10, power: [30, 40], cost: 30, level: 10, scaling: "weapon", combo: 2, spec: "assassin", animation: "Dualwield_Melee_Attack_Stab" },
    { id: "death_mark", name: "Dødsmærke", description: "Målet tager 25 % mere skade i 15 sekunder.", kind: "damage", target: "enemy", range: 10, cooldown: 30, power: [0, 0], cost: 25, level: 12, scaling: "none", apply: [{ status: "death_mark", to: "target" }], spec: "assassin", animation: "1H_Ranged_Shoot" },
    { id: "shadow_dance", name: "Skyggedans", description: "Du er næsten umulig at ramme i 6 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 40, power: [0, 0], cost: 30, level: 15, scaling: "none", apply: [{ status: "shadow_dance", to: "self" }], spec: "assassin", animation: "Spellcast_Raise" },
    // Skytte
    { id: "aimed_shot", name: "Skarpskydning", description: "Et velrettet skud med stor skade. Kræver casttid.", kind: "damage", target: "enemy", range: 26, cast: 2, cooldown: 8, power: [38, 50], cost: 40, level: 10, scaling: "weapon", combo: 2, spec: "marksman", animation: "1H_Ranged_Shoot", projectile: "knife" },
    { id: "snare_trap", name: "Fælde", description: "Rammer og sænker alle fjender i et område.", kind: "damage", target: "enemy", range: 20, radius: 5, cooldown: 15, power: [8, 12], cost: 30, level: 12, scaling: "weapon", apply: [{ status: "slowed", to: "target", duration: 6 }], spec: "marksman", animation: "1H_Ranged_Shoot", projectile: "knife" },
    { id: "volley", name: "Pilregn", description: "Et regn af knive over målet og alle omkring det. Kræver casttid.", kind: "damage", target: "enemy", range: 24, radius: 5, cast: 2.5, cooldown: 12, power: [16, 22], cost: 40, level: 15, scaling: "weapon", combo: 1, spec: "marksman", animation: "1H_Ranged_Shoot", projectile: "knife" },
    // Kampmagiker
    { id: "meteor", name: "Meteor", description: "En meteor styrter ned over målet og alle omkring det. Kræver lang casttid.", kind: "damage", target: "enemy", range: 26, radius: 6, cast: 3.5, cooldown: 20, power: [42, 56], cost: 60, level: 10, scaling: "spell", spec: "battlemage", animation: "Spellcast_Long", projectile: "fire" },
    { id: "arcane_blast", name: "Arkansk eksplosion", description: "En eksplosion af energi, der rammer alle omkring dig.", kind: "damage", target: "area", range: 0, radius: 7, cooldown: 12, power: [26, 34], cost: 45, level: 12, scaling: "spell", spec: "battlemage", animation: "Spellcast_Long" },
    { id: "spreading_flames", name: "Spredning af brand", description: "Sætter ild til målet og alle omkring det.", kind: "damage", target: "enemy", range: 22, radius: 6, cooldown: 14, power: [0, 0], cost: 40, level: 15, scaling: "spell", statusPower: [6, 8], apply: [{ status: "burning", to: "target" }], spec: "battlemage", animation: "Spellcast_Shoot", projectile: "fire" },
    // Bølgemager
    { id: "tidal_shield", name: "Tidevand", description: "Et skjold om hele gruppen, der optager skade.", kind: "buff", target: "area", range: 0, radius: 30, cooldown: 25, power: [0, 0], cost: 50, level: 10, scaling: "spell", threat: 0.5, statusPower: [32, 42], apply: [{ status: "barrier", to: "group" }], spec: "wavemage", animation: "Spellcast_Raise" },
    { id: "mana_surge", name: "Mana-bølge", description: "Giver en makker mana (eller energi).", kind: "buff", target: "ally", range: 24, cooldown: 30, power: [0, 0], cost: 20, level: 12, scaling: "spell", threat: 0.5, restore: [30, 40], spec: "wavemage", animation: "Spellcast_Raise" },
    { id: "clarity", name: "Arkan klarhed", description: "Du og din gruppe får 15 % mere magisk kraft i 30 sekunder.", kind: "buff", target: "area", range: 0, radius: 30, cooldown: 45, power: [0, 0], cost: 40, level: 15, scaling: "none", threat: 0.5, apply: [{ status: "clarity", to: "group" }], spec: "wavemage", animation: "Spellcast_Raise" },
    // Hellig
    { id: "fountain", name: "Lysets kilde", description: "Helbreder hele gruppen over tid. Kræver casttid.", kind: "heal", target: "area", range: 0, radius: 25, cast: 2, cooldown: 20, power: [0, 0], cost: 55, level: 10, scaling: "spell", threat: 0.5, statusPower: [8, 11], apply: [{ status: "renewing", to: "group" }], spec: "holy", animation: "Spellcast_Raise" },
    { id: "guardian_angel", name: "Vagtengel", description: "Et nødskjold om en makker, der optager meget skade i 8 sekunder.", kind: "buff", target: "ally", range: 24, cooldown: 60, power: [0, 0], cost: 45, level: 12, scaling: "spell", threat: 0.5, statusPower: [75, 95], apply: [{ status: "guardian_angel", to: "target" }], spec: "holy", animation: "Spellcast_Raise" },
    { id: "restoration", name: "Genskabelse", description: "Helbreder en makker næsten helt. Kræver casttid.", kind: "heal", target: "ally", range: 24, cast: 2.5, cooldown: 20, power: [85, 115], cost: 60, level: 15, scaling: "spell", threat: 0.5, spec: "holy", animation: "Spellcast_Raise" },
    // Straf
    { id: "wrath", name: "Hellig vrede", description: "Lys eksploderer omkring dig og skader alle fjender i nærheden.", kind: "damage", target: "area", range: 0, radius: 8, cooldown: 12, power: [16, 22], cost: 50, level: 10, scaling: "spell", spec: "retribution", animation: "Spellcast_Long" },
    { id: "fire_from_heaven", name: "Ild fra himlen", description: "En flamme fra himlen, der brænder målet bagefter.", kind: "damage", target: "enemy", range: 22, cooldown: 8, power: [14, 18], cost: 40, level: 12, scaling: "spell", statusPower: [4, 5], apply: [{ status: "burning", to: "target" }], spec: "retribution", animation: "Spellcast_Shoot", projectile: "holy" },
    { id: "righteous_fury", name: "Retfærdig harme", description: "Et brag af lys, der helbreder dig for halvdelen af skaden.", kind: "damage", target: "enemy", range: 22, cooldown: 12, power: [20, 26], cost: 35, level: 15, scaling: "spell", lifesteal: 0.5, spec: "retribution", animation: "Spellcast_Long", projectile: "holy" },
];

export const ABILITIES: Readonly<Record<AbilityId, AbilityDef>> = Object.fromEntries(
  [...ABILITY_LIST, ...SPEC_ABILITY_LIST].map((a) => [a.id, a]),
) as Record<AbilityId, AbilityDef>;

export function isAbilityId(value: unknown): value is AbilityId {
  return typeof value === "string" && Object.hasOwn(ABILITIES, value);
}

/** Evnerne hver klasse har, i den rækkefølge de ligger på handlingslinjen. */
export const CLASS_ABILITIES: Readonly<Record<CharacterModel, readonly AbilityId[]>> = {
  knight: ["slash", "shield_bash", "challenge", "second_wind", "shield_wall", "protect", "courage", "aegis"],
  barbarian: ["axe_chop", "cleave", "war_cry", "enrage", "bloodthirst", "savage_mend", "sunder", "hamstring"],
  rogue: ["stab", "throw_knife", "rend", "poison_dagger", "evade", "eviscerate", "kidney_shot", "garrote", "blind", "smoke_bomb"],
  mage: ["firebolt", "frost_lance", "mend", "barrier", "ignite", "firestorm", "conjure_torch", "arcane_intellect", "hypnosis", "frost_nova", "entangle", "hex", "deep_freeze", "vulnerability"],
  priest: ["smite", "holy_light", "judgement", "renew", "faith_shield", "prayer", "swiftness", "turn_undead", "holy_nova", "doomsday", "cleanse", "blessing_might", "blessing_ward"],
};

/** Evnerne ved hver specialisering, i den rækkefølge man får dem. */
export const SPEC_ABILITIES: Readonly<Record<SpecId, readonly AbilityId[]>> = Object.fromEntries(
  [...new Set(SPEC_ABILITY_LIST.map((a) => a.spec!))].map((spec) => [
    spec,
    SPEC_ABILITY_LIST.filter((a) => a.spec === spec).map((a) => a.id),
  ]),
) as unknown as Record<SpecId, readonly AbilityId[]>;

/** Evnerne en figur har lært på et niveau (og med en specialisering), i handlingslinjens rækkefølge. */
export function knownAbilities(model: CharacterModel, level: number, spec: SpecId | null = null): AbilityId[] {
  const ids = [...CLASS_ABILITIES[model], ...(spec ? SPEC_ABILITIES[spec] : [])];
  return ids.filter((id) => ABILITIES[id].level <= level);
}

/**
 * Renser en gemt eller modtaget handlingslinje: kun evner man kender, hver højst én gang,
 * præcis ACTION_BAR_SLOTS pladser. Returnerer null, hvis der intet er at rense (ingen liste).
 */
export function sanitizeBar(value: unknown, model: CharacterModel, level: number, spec: SpecId | null): Array<AbilityId | null> | null {
  if (!Array.isArray(value)) return null;
  const known = new Set(knownAbilities(model, level, spec));
  const seen = new Set<string>();
  return Array.from({ length: ACTION_BAR_SLOTS }, (_, i) => {
    const id: unknown = value[i];
    if (!isAbilityId(id) || !known.has(id) || seen.has(id)) return null;
    seen.add(id);
    return id;
  });
}

/** Evner der giver eller bruger kombinationspoint eller raseri. */
export function usesCombo(ability: AbilityDef): boolean {
  return !!ability.combo || !!ability.finisher;
}

/** Uden våben slås man med knytnæverne: svagere og med andre animationer. */
export const UNARMED_DAMAGE_FACTOR = 0.75;
export const UNARMED_ATTACK_ANIMATIONS = ["Unarmed_Melee_Attack_Punch_A", "Unarmed_Melee_Attack_Punch_B"] as const;

/** Et tilfældigt knytnæveslag (skifter, så det ikke ser mekanisk ud). */
export function unarmedAttackAnimation(random: () => number = Math.random): string {
  return UNARMED_ATTACK_ANIMATIONS[random() < 0.5 ? 0 : 1];
}

/** Evner der rammer med det, man har i hånden (ikke trylleri, skud eller helbredelse). */
export function isMeleeAbility(ability: AbilityDef): boolean {
  return ability.kind === "damage" && !ability.projectile && ability.range <= 4;
}

/** Animationen for en evne, alt efter om figuren har et våben i hånden. */
export function abilityAnimation(ability: AbilityDef, armed: boolean, random: () => number = Math.random): string {
  return !armed && isMeleeAbility(ability) ? unarmedAttackAnimation(random) : ability.animation;
}
