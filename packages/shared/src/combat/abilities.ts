import type { CharacterModel } from "../constants";

/** Kamp: tab-target. Alle evner virker med det samme og koster energi eller mana. */

/** Fælles nedkøling efter enhver evne (sekunder). */
export const GLOBAL_COOLDOWN = 1.0;
/** Ekstra rækkevidde serveren tillader, fordi klient og server ser positioner lidt forskudt i tid. */
export const RANGE_TOLERANCE = 1.5;
/** Hvor tidligt (sekunder) en evne må komme før nedkølingen er slut, pga. netværksjitter. */
export const COOLDOWN_TOLERANCE = 0.15;

export type AbilityId =
  | "slash"
  | "shield_bash"
  | "axe_chop"
  | "cleave"
  | "firebolt"
  | "frost_lance"
  | "stab"
  | "throw_knife"
  | "second_wind"
  | "mend"
  | "smite"
  | "judgement"
  | "holy_light";

export interface AbilityDef {
  id: AbilityId;
  name: string;
  description: string;
  /** "damage" kræver et fjendtligt mål; "heal" virker på en selv. */
  kind: "damage" | "heal";
  /** Rækkevidde i meter (0 for evner på en selv). */
  range: number;
  /** Egen nedkøling i sekunder (0 = kun den fælles). */
  cooldown: number;
  /** Skade/helbredelse på niveau 1. */
  power: readonly [number, number];
  /** Hvad den koster i klassens ressource (energi eller mana). */
  cost: number;
  /**
   * Hvad der gør den stærkere: "weapon" skalerer med styrke, "spell" med
   * klassens magiske attribut (intelligens eller visdom), "none" kun med niveau.
   */
  scaling: "weapon" | "spell" | "none";
  /** Animation figuren afspiller. */
  animation: string;
  /** Vises et projektil fra figuren til målet? */
  projectile?: "fire" | "frost" | "knife" | "holy";
}

const ABILITY_LIST: AbilityDef[] = [
  {
    id: "slash",
    name: "Sværdhug",
    description: "Et hurtigt hug med sværdet.",
    kind: "damage",
    range: 3.2,
    cooldown: 0,
    power: [9, 13],
    cost: 15,
    scaling: "weapon",
    animation: "1H_Melee_Attack_Chop",
  },
  {
    id: "shield_bash",
    name: "Skjoldslag",
    description: "Et kraftigt slag, der kræver lidt tid at gentage.",
    kind: "damage",
    range: 3.2,
    cooldown: 6,
    power: [18, 24],
    cost: 35,
    scaling: "weapon",
    animation: "1H_Melee_Attack_Slice_Horizontal",
  },
  {
    id: "axe_chop",
    name: "Øksehug",
    description: "Et tungt hug med øksen.",
    kind: "damage",
    range: 3.4,
    cooldown: 0,
    power: [10, 15],
    cost: 15,
    scaling: "weapon",
    animation: "2H_Melee_Attack_Chop",
  },
  {
    id: "cleave",
    name: "Hvirvelhug",
    description: "En snurrende øksesving med stor skade.",
    kind: "damage",
    range: 3.4,
    cooldown: 8,
    power: [22, 30],
    cost: 40,
    scaling: "weapon",
    animation: "2H_Melee_Attack_Spin",
  },
  {
    id: "firebolt",
    name: "Ildpil",
    description: "Kaster en ildkugle mod målet på afstand.",
    kind: "damage",
    range: 24,
    cooldown: 0,
    power: [8, 12],
    cost: 10,
    scaling: "spell",
    animation: "Spellcast_Shoot",
    projectile: "fire",
  },
  {
    id: "frost_lance",
    name: "Frostlanse",
    description: "En isnende lanse med stor skade.",
    kind: "damage",
    range: 24,
    cooldown: 6,
    power: [16, 22],
    cost: 28,
    scaling: "spell",
    animation: "Spellcast_Long",
    projectile: "frost",
  },
  {
    id: "stab",
    name: "Dolkestik",
    description: "To hurtige stik med dolkene.",
    kind: "damage",
    range: 3.0,
    cooldown: 0,
    power: [9, 14],
    cost: 12,
    scaling: "weapon",
    animation: "Dualwield_Melee_Attack_Stab",
  },
  {
    id: "throw_knife",
    name: "Kastekniv",
    description: "Kaster en kniv mod målet på afstand.",
    kind: "damage",
    range: 18,
    cooldown: 5,
    power: [14, 19],
    cost: 30,
    scaling: "weapon",
    animation: "1H_Ranged_Shoot",
    projectile: "knife",
  },
  {
    id: "second_wind",
    name: "Andet pust",
    description: "Samler kræfterne og helbreder dig selv.",
    kind: "heal",
    range: 0,
    cooldown: 20,
    power: [30, 40],
    cost: 50,
    scaling: "none",
    animation: "Spellcast_Raise",
  },
  {
    id: "mend",
    name: "Helbred",
    description: "Helbreder dig selv med magi.",
    kind: "heal",
    range: 0,
    cooldown: 12,
    power: [30, 40],
    cost: 35,
    scaling: "spell",
    animation: "Spellcast_Raise",
  },
  {
    id: "smite",
    name: "Hellig ild",
    description: "Kalder en flamme af helligt lys ned over målet.",
    kind: "damage",
    range: 22,
    cooldown: 0,
    power: [8, 12],
    cost: 10,
    scaling: "spell",
    animation: "Spellcast_Shoot",
    projectile: "holy",
  },
  {
    id: "judgement",
    name: "Dom",
    description: "Et brag af lys, der rammer hårdt.",
    kind: "damage",
    range: 22,
    cooldown: 7,
    power: [17, 23],
    cost: 28,
    scaling: "spell",
    animation: "Spellcast_Long",
    projectile: "holy",
  },
  {
    id: "holy_light",
    name: "Helligt lys",
    description: "Helbreder dig selv kraftigt.",
    kind: "heal",
    range: 0,
    cooldown: 8,
    power: [38, 50],
    cost: 30,
    scaling: "spell",
    animation: "Spellcast_Raise",
  },
];

export const ABILITIES: Readonly<Record<AbilityId, AbilityDef>> = Object.fromEntries(
  ABILITY_LIST.map((a) => [a.id, a]),
) as Record<AbilityId, AbilityDef>;

export function isAbilityId(value: unknown): value is AbilityId {
  return typeof value === "string" && Object.hasOwn(ABILITIES, value);
}

/** Hver figurtype er en klasse med tre evner på tasterne 1, 2 og 3. */
export const CLASS_ABILITIES: Readonly<Record<CharacterModel, readonly [AbilityId, AbilityId, AbilityId]>> = {
  knight: ["slash", "shield_bash", "second_wind"],
  barbarian: ["axe_chop", "cleave", "second_wind"],
  mage: ["firebolt", "frost_lance", "mend"],
  rogue: ["stab", "throw_knife", "second_wind"],
  priest: ["smite", "judgement", "holy_light"],
};

/** Uden våben slås man med knytnæverne: svagere og med andre animationer. */
export const UNARMED_DAMAGE_FACTOR = 0.75;
export const UNARMED_ATTACK_ANIMATIONS = ["Unarmed_Melee_Attack_Punch_A", "Unarmed_Melee_Attack_Punch_B"] as const;

/** Et tilfældigt knytnæveslag (skifter, så det ikke ser mekanisk ud). */
export function unarmedAttackAnimation(random: () => number = Math.random): string {
  return UNARMED_ATTACK_ANIMATIONS[random() < 0.5 ? 0 : 1];
}

/** Evner der rammer med det, man har i hånden (ikke trylleri, skud eller helbredelse). */
export function isMeleeAbility(ability: AbilityDef): boolean {
  return ability.kind === "damage" && !ability.projectile;
}

/** Animationen for en evne, alt efter om figuren har et våben i hånden. */
export function abilityAnimation(ability: AbilityDef, armed: boolean, random: () => number = Math.random): string {
  return !armed && isMeleeAbility(ability) ? unarmedAttackAnimation(random) : ability.animation;
}
