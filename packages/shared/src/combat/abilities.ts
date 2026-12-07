import type { CharacterModel } from "../constants";
import type { StatusId } from "./statuses";

/** Kamp: tab-target. Evner koster energi, mana eller raseri; store trylleformularer har casttid. */

/** Fælles nedkøling efter enhver evne (sekunder). */
export const GLOBAL_COOLDOWN = 1.0;
/** Ekstra rækkevidde serveren tillader, fordi klient og server ser positioner lidt forskudt i tid. */
export const RANGE_TOLERANCE = 1.5;
/** Hvor tidligt (sekunder) en evne må komme før nedkølingen er slut, pga. netværksjitter. */
export const COOLDOWN_TOLERANCE = 0.15;
/** Pladser på handlingslinjen (tasterne 1–9 og 0). */
export const ACTION_BAR_SLOTS = 10;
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
  // Barbar
  | "axe_chop"
  | "cleave"
  | "war_cry"
  | "enrage"
  | "bloodthirst"
  | "savage_mend"
  // Skygge
  | "stab"
  | "throw_knife"
  | "rend"
  | "poison_dagger"
  | "evade"
  | "eviscerate"
  | "kidney_shot"
  // Magiker
  | "firebolt"
  | "frost_lance"
  | "mend"
  | "barrier"
  | "ignite"
  | "firestorm"
  | "arcane_intellect"
  | "frost_nova"
  // Præst
  | "smite"
  | "holy_light"
  | "judgement"
  | "renew"
  | "faith_shield"
  | "prayer"
  | "holy_nova"
  | "doomsday";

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
  /** Animation figuren afspiller. */
  animation: string;
  /** Vises et projektil fra figuren til målet? */
  projectile?: "fire" | "frost" | "knife" | "holy";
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
    cost: 15,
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
    cost: 30,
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
    power: [10, 15],
    cost: 0,
    level: 1,
    scaling: "weapon",
    gain: 10,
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
    power: [13, 19],
    cost: 25,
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
    cooldown: 8,
    power: [24, 32],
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
    cost: 25,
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
    cost: 30,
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
    power: [36, 48],
    cost: 45,
    level: 9,
    scaling: "spell",
    animation: "Spellcast_Long",
    projectile: "holy",
  },
];

export const ABILITIES: Readonly<Record<AbilityId, AbilityDef>> = Object.fromEntries(
  ABILITY_LIST.map((a) => [a.id, a]),
) as Record<AbilityId, AbilityDef>;

export function isAbilityId(value: unknown): value is AbilityId {
  return typeof value === "string" && Object.hasOwn(ABILITIES, value);
}

/** Evnerne hver klasse har, i den rækkefølge de ligger på handlingslinjen. */
export const CLASS_ABILITIES: Readonly<Record<CharacterModel, readonly AbilityId[]>> = {
  knight: ["slash", "shield_bash", "challenge", "second_wind", "shield_wall", "protect"],
  barbarian: ["axe_chop", "cleave", "war_cry", "enrage", "bloodthirst", "savage_mend"],
  rogue: ["stab", "throw_knife", "rend", "poison_dagger", "evade", "eviscerate", "kidney_shot"],
  mage: ["firebolt", "frost_lance", "mend", "barrier", "ignite", "firestorm", "arcane_intellect", "frost_nova"],
  priest: ["smite", "holy_light", "judgement", "renew", "faith_shield", "prayer", "holy_nova", "doomsday"],
};

/** Evnerne en figur har lært på et niveau, i handlingslinjens rækkefølge. */
export function knownAbilities(model: CharacterModel, level: number): AbilityId[] {
  return CLASS_ABILITIES[model].filter((id) => ABILITIES[id].level <= level);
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
