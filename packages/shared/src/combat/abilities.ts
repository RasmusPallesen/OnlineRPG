import type { CharacterModel } from "../constants";
import { itemOfBar, type BarSlot } from "../items/barItems";
import { CLASS_LINE_ABILITIES } from "./classLines";
import { CROSS_RANK, LINES, LINE_IDS, SPEC_LINE, linesFor, linesOf, type LineId, type Lines, type StyleOpening } from "./lines";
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
  | "track"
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
  | "conjure_torch"
  | "light_orb"
  // Specialiseringer, niveau 16-30
  | "consecrate"
  | "light_of_faithful"
  | "hammer_of_justice"
  | "purifying_hand"
  | "light_aura"
  | "divine_protection"
  | "intercession"
  | "lights_verdict"
  | "thunderclap"
  | "shield_throw"
  | "disarm"
  | "iron_will"
  | "shield_slam"
  | "hold_the_line"
  | "guardian_oath"
  | "last_bastion"
  | "pounce"
  | "maul"
  | "predator_instinct"
  | "bloody_roar"
  | "twin_strike"
  | "madness"
  | "call_of_blood"
  | "blood_storm"
  | "flesh_shield"
  | "defiant_strike"
  | "earthquake"
  | "devouring_strike"
  | "giant_grip"
  | "tribe_shield"
  | "thorns_rage"
  | "mountain_heart"
  | "shadowstep"
  | "adrenaline"
  | "crippling_poison"
  | "vanish"
  | "cheap_shot"
  | "fan_of_knives"
  | "shadow_cloak"
  | "execution"
  | "disengage"
  | "bola"
  | "poisoned_knives"
  | "knife_flurry"
  | "crippling_throw"
  | "focus"
  | "scatter_throw"
  | "knife_storm"
  | "flame_shield"
  | "starfire"
  | "cold_grip"
  | "blink"
  | "flame_pillar"
  | "soul_fire"
  | "burning_ground"
  | "starfall"
  | "current_shield"
  | "tide_strength"
  | "current_haste"
  | "maelstrom"
  | "gift_of_current"
  | "cleansing_wave"
  | "riverway"
  | "sea_embrace"
  | "flash_heal"
  | "purifying_light"
  | "life_bond"
  | "inner_calm"
  | "hope_light"
  | "chain_light"
  | "heavenly_ward"
  | "divine_hymn"
  | "purgatory"
  | "judgement_of_silence"
  | "lance_of_light"
  | "fanaticism"
  | "penance"
  | "light_beam"
  | "burning_halo"
  | "heavenly_judgement"
  // Skyggens linjer (6.177)
  | "cross_cut"
  | "riposte"
  | "hamstring_cut"
  | "flank_cut"
  | "blade_dance"
  | "double_thrust"
  | "blade_storm"
  | "thousand_cuts"
  | "numbing_poison"
  | "venom_bite"
  | "corroding_poison"
  | "venom_flask"
  | "festering_wound"
  | "antidote"
  | "nerve_poison"
  | "kings_death"
  | "twin_bite"
  | "double_shadow"
  | "throw_pull"
  | "choked_scream"
  | "poison_cloud"
  | "shadow_shot"
  // Linjerne for de fire andre klasser (6.187, classLines.ts)
  | "quick_cut" | "parry_thrust" | "low_cut" | "feint" | "duel_stance" | "heart_thrust" | "whirl_edge" | "masters_cut"
  | "heavy_swing" | "backswing" | "armor_breaker" | "charge" | "great_arc" | "crush" | "shockwave" | "executioner"
  | "mirror_light" | "shield_and_blade" | "wall_breaker" | "shining_blade" | "solstice_blow" | "shifting_grip" | "wide_chop" | "skull_splitter"
  | "bone_breaker" | "run_down" | "great_cleave" | "woodcutter" | "giant_fall" | "world_splitter" | "double_chop" | "twist_cut"
  | "evade_cut" | "axe_throw" | "axe_dance" | "flurry" | "whirlwind" | "blood_harvest" | "stone_wrath" | "felling"
  | "blood_rain" | "landslide" | "axe_wall" | "fetched_axe" | "ice_shard" | "shatter" | "ice_armor" | "hail"
  | "frost_breath" | "ice_spear" | "ice_prison" | "absolute_zero" | "arcane_dart" | "echo_bolt" | "mana_leech" | "silence_rune"
  | "arcane_wave" | "discharge" | "arcane_surge" | "void_gate" | "warm_current" | "thaw" | "fire_rune" | "ice_floe"
  | "wellspring" | "crystal" | "ward_word" | "ward_glow" | "thorn_prayer" | "sanctuary" | "ward_ring" | "last_prayer"
  | "light_wall" | "unbroken" | "staff_strike" | "sweep" | "staff_answer" | "blessed_staff" | "pivot" | "hammer_fall"
  | "pilgrims_step" | "bell_tower" | "twin_grace" | "life_shield" | "wanderers_mercy" | "retaliation" | "staff_guard" | "bell_strike";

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
  /** Afbryder et monsters tunge angreb, selv om evnen hverken bedøver eller gør tavs. */
  interrupt?: boolean;
  /** Får altid målet til at vakle, hvis det ikke lige har gjort det (6.157). */
  stagger?: boolean;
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
  /** Den gamle vej, evnen kom fra. Den hører nu til vejens linje (SPEC_LINE). */
  spec?: SpecId;
  /** Linjen, evnen hører til (`level` er så trinnet i linjen). */
  line?: LineId;
  /** En krydsstil: kræver begge linjer på CROSS_RANK, og at man har fundet den. */
  cross?: readonly [LineId, LineId];
  /** Det, der skal være sket, før evnen kan bruges. */
  opening?: readonly StyleOpening[];
  /** Afløser denne evne på dens knap, mens åbningen står der (kæder). Uden åbning bruges den almindelige evne. */
  on?: AbilityId;
  /** Giften på målet slår igennem på én gang: så stor en del af den skade, der er tilbage. */
  burst?: number;
  /** Så meget mere skade for hver gift på målet. */
  perVenom?: number;
  /** Fjerner alle skadelige statuser fra målet (eller gruppen). */
  cleanse?: boolean;
  /** Giver en selv så meget energi/mana, når evnen rammer en fjende. */
  refund?: readonly [number, number];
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
  /** Har man allerede denne status, slukker evnen den i stedet. */
  toggle?: StatusId;
  /**
   * Flytter figuren: "leap" springer ind foran målet, "behind" træder om bag målet,
   * "back" springer baglæns og "blink" teleporterer fremad (se `MOVE_DISTANCE`).
   */
  move?: "leap" | "behind" | "back" | "blink";
  /** Fjenderne glemmer en (vreden nulstilles, provokation ophører). */
  vanish?: boolean;
  /** Læser sporene af monstrene omkring en og træner sporingen (6.159). */
  track?: boolean;
  /** Helbreder også en selv med denne andel af helbredelsen på målet. */
  selfHeal?: number;
}

/** Hvor langt "back" og "blink" flytter figuren, i meter. */
export const MOVE_DISTANCE = { back: 10, blink: 12 } as const;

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
    description: "Fjender omkring dig gør 20 % mindre skade og vender sig mod dig. Afbryder tunge angreb.",
    interrupt: true,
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
    description: "Et vildt slag, der helbreder dig for halvdelen af skaden. Får målet til at vakle.",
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
    stagger: true,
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
    apply: [{ status: "slowed", to: "target" }, { status: "chilled", to: "target" }],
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
    id: "light_orb",
    name: "Lysende kugle",
    description: "Du fremmaner en lysende kugle, der svæver over dit hoved i 15 minutter og oplyser mørket. Kast den igen for at slukke den.",
    kind: "buff",
    target: "self",
    range: 0,
    cast: 1.5,
    cooldown: 5,
    power: [0, 0],
    cost: 20,
    level: 3,
    scaling: "none",
    threat: 0,
    apply: [{ status: "light_orb", to: "self" }],
    toggle: "light_orb",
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
    apply: [{ status: "slowed", to: "target", duration: 5 }, { status: "chilled", to: "target" }],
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
    apply: [{ status: "lit", to: "target" }],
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
    id: "track",
    name: "Spor",
    description: "Du læser sporene omkring dig. I et minut når din sporing længere på minimappet. Hver gang du finder friske spor, bliver du bedre til at spore; nye arter lærer dig mest.",
    kind: "buff",
    target: "self",
    range: 0,
    cast: 1.5,
    cooldown: 20,
    power: [0, 0],
    cost: 10,
    level: 5,
    scaling: "none",
    threat: 0,
    apply: [{ status: "tracking", to: "self" }],
    track: true,
    animation: "Spellcast_Raise",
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
    apply: [{ status: "chilled", to: "target" }, { status: "frozen", to: "target" }],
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

/** Evner man får af at vælge en specialisering (niveau 10, 12, 14 og hvert andet niveau til 30). */
const SPEC_ABILITY_LIST: AbilityDef[] = [
    // Paladin
    { id: "lay_on_hands", name: "Lægehånd", description: "Helbreder en makker meget kraftigt. Kræver casttid.", kind: "heal", target: "ally", range: 24, cast: 1.5, cooldown: 15, power: [75, 95], cost: 40, level: 10, scaling: "spell", threat: 0.5, spec: "paladin", animation: "Spellcast_Raise" },
    { id: "holy_bulwark", name: "Helligt skjold", description: "Et skjold om en makker, der optager meget skade og tiltrækker fjendernes vrede.", kind: "buff", target: "ally", range: 24, cooldown: 20, power: [0, 0], cost: 35, level: 12, scaling: "spell", threat: 2, statusPower: [55, 70], apply: [{ status: "holy_bulwark", to: "target" }], spec: "paladin", animation: "Spellcast_Raise" },
    { id: "righteous_judgement", name: "Retfærdig dom", description: "Et lysende slag, der helbreder dig for halvdelen af skaden.", kind: "damage", target: "enemy", range: 4, cooldown: 8, power: [32, 42], cost: 30, level: 14, scaling: "spell", threat: 1.5, lifesteal: 0.5, spec: "paladin", animation: "1H_Melee_Attack_Slice_Diagonal" },
    { id: "consecrate", name: "Indviet jord", description: "Helligt lys flammer op omkring dig, skader alle fjender i nærheden og tvinger dem til at angribe dig i 3 sekunder.", kind: "damage", target: "area", range: 0, radius: 6, cooldown: 10, power: [12, 16], cost: 30, level: 16, scaling: "spell", threat: 2.5, taunt: 3, spec: "paladin", animation: "Spellcast_Raise" },
    { id: "light_of_faithful", name: "Lys over de trofaste", description: "Helbreder alle i din gruppe i nærheden. Kræver casttid.", kind: "heal", target: "area", range: 0, radius: 20, cast: 2, cooldown: 12, power: [30, 40], cost: 45, level: 18, scaling: "spell", threat: 0.5, spec: "paladin", animation: "Spellcast_Raise" },
    { id: "hammer_of_justice", name: "Retfærdighedens hammer", description: "Kaster en hammer af lys, der bedøver målet i 3 sekunder.", kind: "damage", target: "enemy", range: 20, cooldown: 30, power: [10, 14], cost: 25, level: 20, scaling: "spell", threat: 1.5, apply: [{ status: "stunned", to: "target", duration: 3 }], spec: "paladin", animation: "Spellcast_Shoot", projectile: "holy" },
    { id: "purifying_hand", name: "Rensende hånd", description: "Fjerner alle skadelige virkninger fra en makker og heler lidt.", kind: "heal", target: "ally", range: 24, cooldown: 10, power: [20, 26], cost: 25, level: 22, scaling: "spell", threat: 0.5, cleanse: true, spec: "paladin", animation: "Spellcast_Raise" },
    { id: "light_aura", name: "Lysets aura", description: "Du og din gruppe heles lidt over tid i 30 sekunder.", kind: "heal", target: "area", range: 0, radius: 30, cooldown: 60, power: [0, 0], cost: 40, level: 24, scaling: "spell", threat: 0.5, statusPower: [6, 8], apply: [{ status: "light_aura", to: "group" }], spec: "paladin", animation: "Spellcast_Raise" },
    { id: "divine_protection", name: "Guddommelig beskyttelse", description: "Du tager 50 % mindre skade i 8 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 90, power: [0, 0], cost: 30, level: 26, scaling: "none", apply: [{ status: "divine_protection", to: "self" }], spec: "paladin", animation: "Block" },
    { id: "intercession", name: "Forbøn", description: "En makker tager 40 % mindre skade i 6 sekunder.", kind: "buff", target: "ally", range: 24, cooldown: 30, power: [0, 0], cost: 25, level: 28, scaling: "none", threat: 1, apply: [{ status: "intercession", to: "target" }], spec: "paladin", animation: "Spellcast_Raise" },
    { id: "lights_verdict", name: "Lysets dom", description: "Signaturevne: en vældig eksplosion af lys omkring dig skader alle fjender og heler din gruppe over tid.", kind: "damage", target: "area", range: 0, radius: 8, cooldown: 45, power: [40, 52], cost: 50, level: 30, scaling: "spell", threat: 2, statusPower: [8, 11], apply: [{ status: "renewing", to: "group" }], spec: "paladin", animation: "Spellcast_Raise" },
    // Vagtridder
    { id: "shield_block", name: "Skjoldblok", description: "Du tager 60 % mindre skade i 5 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 40, power: [0, 0], cost: 30, level: 10, scaling: "none", apply: [{ status: "shield_block", to: "self" }], spec: "warden", animation: "Block" },
    { id: "avenging_strike", name: "Hævnslag", description: "Et hårdt slag, der tiltrækker mange fjenders opmærksomhed. Får målet til at vakle.", kind: "damage", stagger: true, target: "enemy", range: 3.2, cooldown: 6, power: [28, 37], cost: 35, level: 12, scaling: "weapon", threat: 3, spec: "warden", animation: "1H_Melee_Attack_Slice_Horizontal" },
    { id: "unyielding", name: "Uigennemtrængelig", description: "Du tager 30 % mindre skade og undviger lettere i 12 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 60, power: [0, 0], cost: 40, level: 14, scaling: "none", apply: [{ status: "unyielding", to: "self" }], spec: "warden", animation: "Block" },
    { id: "thunderclap", name: "Tordenslag", description: "Et brag, der skader og sænker alle fjender omkring dig og trækker dem til dig.", kind: "damage", target: "area", range: 0, radius: 6, cooldown: 8, power: [14, 18], cost: 30, level: 16, scaling: "weapon", threat: 3, apply: [{ status: "slowed", to: "target", duration: 5 }], spec: "warden", animation: "1H_Melee_Attack_Slice_Horizontal" },
    { id: "shield_throw", name: "Skjoldkast", description: "Kaster skjoldet mod et mål på afstand: det bliver tavst i 3 sekunder og vender sig mod dig.", kind: "damage", target: "enemy", range: 20, cooldown: 15, power: [12, 16], cost: 25, level: 18, scaling: "weapon", threat: 3, taunt: 3, apply: [{ status: "silenced", to: "target", duration: 3 }], spec: "warden", animation: "1H_Ranged_Shoot" },
    { id: "disarm", name: "Afvæbn", description: "Slår våbnet ud af hånden på målet: det gør 30 % mindre skade i 10 sekunder.", kind: "damage", target: "enemy", range: 3.5, cooldown: 25, power: [6, 9], cost: 20, level: 20, scaling: "weapon", threat: 2, apply: [{ status: "disarmed", to: "target" }], spec: "warden", animation: "1H_Melee_Attack_Chop" },
    { id: "iron_will", name: "Jernvilje", description: "Bider smerten i dig og heler dig selv kraftigt.", kind: "heal", target: "self", range: 0, cooldown: 60, power: [60, 80], cost: 35, level: 22, scaling: "none", spec: "warden", animation: "Spellcast_Raise" },
    { id: "shield_slam", name: "Skjoldstød", description: "Et stød med skjoldet, der bedøver alle fjender tæt på dig i halvandet sekund.", kind: "damage", target: "area", range: 0, radius: 4, cooldown: 25, power: [8, 12], cost: 30, level: 24, scaling: "weapon", threat: 2, apply: [{ status: "stunned", to: "target", duration: 1.5 }], spec: "warden", animation: "1H_Melee_Attack_Slice_Horizontal" },
    { id: "hold_the_line", name: "Hold linjen", description: "Du og din gruppe tager 20 % mindre skade i 10 sekunder.", kind: "buff", target: "area", range: 0, radius: 30, cooldown: 90, power: [0, 0], cost: 40, level: 26, scaling: "none", apply: [{ status: "hold_the_line", to: "group" }], spec: "warden", animation: "Spellcast_Raise" },
    { id: "guardian_oath", name: "Vogterens ed", description: "En makker tager 30 % mindre skade i 10 sekunder, og fjender, der angriber makkeren, vender sig mod dig.", kind: "buff", target: "ally", range: 24, cooldown: 30, power: [0, 0], cost: 25, level: 28, scaling: "none", threat: 2, taunt: 4, apply: [{ status: "guardian_oath", to: "target" }], spec: "warden", animation: "Block" },
    { id: "last_bastion", name: "Sidste skanse", description: "Signaturevne: du tager 60 % mindre skade i 10 sekunder, og alle fjender omkring dig skal angribe dig i 5 sekunder.", kind: "buff", target: "area", range: 0, radius: 12, cooldown: 120, power: [0, 0], cost: 40, level: 30, scaling: "none", threat: 3, taunt: 5, apply: [{ status: "last_bastion", to: "self" }], spec: "warden", animation: "Block" },
    // Vilddyr
    { id: "killing_blow", name: "Dræberhug", description: "Et vildt hug, der gør dobbelt skade mod fjender med lavt liv. Får målet til at vakle og bløde.", kind: "damage", stagger: true, target: "enemy", range: 3.4, cooldown: 8, power: [30, 40], cost: 35, level: 10, scaling: "weapon", gain: 8, execute: { below: 0.3, factor: 2 }, statusPower: [2, 3], apply: [{ status: "bleeding", to: "target" }], spec: "beast", animation: "2H_Melee_Attack_Chop" },
    { id: "blood_frenzy", name: "Blodrus", description: "Du gør 20 % mere skade i 12 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 40, power: [0, 0], cost: 30, level: 12, scaling: "none", apply: [{ status: "blood_frenzy", to: "self" }], spec: "beast", animation: "Spellcast_Raise" },
    { id: "beast_roar", name: "Vilddyrsråb", description: "Du og din gruppe gør 10 % mere skade i 30 sekunder.", kind: "buff", target: "area", range: 0, radius: 30, cooldown: 45, power: [0, 0], cost: 30, level: 14, scaling: "none", apply: [{ status: "battle_roar", to: "group" }], spec: "beast", animation: "Spellcast_Raise" },
    { id: "pounce", name: "Rovdyrsspring", description: "Springer ind på målet og bedøver det et øjeblik. Giver raseri.", kind: "damage", target: "enemy", range: 20, cooldown: 20, power: [14, 18], cost: 0, level: 16, scaling: "weapon", gain: 10, apply: [{ status: "stunned", to: "target", duration: 1 }], move: "leap", spec: "beast", animation: "2H_Melee_Attack_Chop" },
    { id: "maul", name: "Flå", description: "Flår målet op, så det bløder kraftigt i 12 sekunder.", kind: "damage", target: "enemy", range: 3.5, cooldown: 10, power: [6, 9], cost: 25, level: 18, scaling: "weapon", statusPower: [3, 4], apply: [{ status: "bleeding", to: "target" }], spec: "beast", animation: "2H_Melee_Attack_Chop" },
    { id: "predator_instinct", name: "Rovdyrsinstinkt", description: "Du undviger meget lettere i 8 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 45, power: [0, 0], cost: 20, level: 20, scaling: "none", apply: [{ status: "predator_instinct", to: "self" }], spec: "beast", animation: "Spellcast_Raise" },
    { id: "bloody_roar", name: "Blodigt brøl", description: "Et brøl, der får fjenderne omkring dig til at flygte i 4 sekunder. Virker ikke på elitefjender.", kind: "buff", target: "area", range: 0, radius: 8, cooldown: 40, power: [0, 0], cost: 25, level: 22, scaling: "none", threat: 0.5, apply: [{ status: "feared", to: "target", duration: 4 }], spec: "beast", animation: "Spellcast_Raise" },
    { id: "twin_strike", name: "Tvillinghug", description: "To hårde hug lige efter hinanden. Får målet til at vakle.", kind: "damage", stagger: true, target: "enemy", range: 3.5, cooldown: 10, power: [26, 34], cost: 40, level: 24, scaling: "weapon", spec: "beast", animation: "2H_Melee_Attack_Chop" },
    { id: "madness", name: "Vanvid", description: "Du gør 20 % mere skade i 12 sekunder, men tager 20 % mere.", kind: "buff", target: "self", range: 0, cooldown: 60, power: [0, 0], cost: 30, level: 26, scaling: "none", apply: [{ status: "madness", to: "self" }], spec: "beast", animation: "Spellcast_Raise" },
    { id: "call_of_blood", name: "Blodets kald", description: "Gør raseri til liv: heler dig selv kraftigt.", kind: "heal", target: "self", range: 0, cooldown: 45, power: [70, 90], cost: 50, level: 28, scaling: "none", spec: "beast", animation: "Spellcast_Raise" },
    { id: "blood_storm", name: "Blodstorm", description: "Signaturevne: en rasende hvirvel af hug, der rammer alle omkring dig og heler dig for en del af skaden.", kind: "damage", target: "area", range: 0, radius: 6, cooldown: 30, power: [32, 44], cost: 60, level: 30, scaling: "weapon", lifesteal: 0.3, spec: "beast", animation: "2H_Melee_Attack_Spin" },
    // Bastion
    { id: "iron_skin", name: "Jernhud", description: "Du tager 30 % mindre skade i 15 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 45, power: [0, 0], cost: 30, level: 10, scaling: "none", apply: [{ status: "iron_skin", to: "self" }], spec: "bastion", animation: "Block" },
    { id: "taunting_roar", name: "Hånende brøl", description: "Alle fjender omkring dig vender sig mod dig i 5 sekunder.", kind: "buff", target: "area", range: 0, radius: 12, cooldown: 12, power: [0, 0], cost: 25, level: 12, scaling: "none", threat: 3, taunt: 5, spec: "bastion", animation: "Spellcast_Raise" },
    { id: "last_stand", name: "Standhaftighed", description: "Du heler dig selv over tid i 12 sekunder.", kind: "heal", target: "self", range: 0, cooldown: 60, power: [0, 0], cost: 40, level: 14, scaling: "none", statusPower: [10, 14], apply: [{ status: "fortitude", to: "self" }], spec: "bastion", animation: "Spellcast_Raise" },
    { id: "flesh_shield", name: "Kødskjold", description: "Gør raseri til et skjold, der optager skade i 12 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 30, power: [0, 0], cost: 35, level: 16, scaling: "none", statusPower: [50, 65], apply: [{ status: "flesh_shield", to: "self" }], spec: "bastion", animation: "Block" },
    { id: "defiant_strike", name: "Trodsigt hug", description: "Et hug med høj trussel: målet gør 20 % mindre skade i 10 sekunder.", kind: "damage", target: "enemy", range: 3.5, cooldown: 8, power: [17, 23], cost: 25, level: 18, scaling: "weapon", threat: 3, apply: [{ status: "daunted", to: "target" }], spec: "bastion", animation: "2H_Melee_Attack_Chop" },
    { id: "earthquake", name: "Jordrystelse", description: "Slår i jorden, så alle fjender omkring dig skades, sænkes og vender sig mod dig.", kind: "damage", target: "area", range: 0, radius: 7, cooldown: 15, power: [8, 11], cost: 30, level: 20, scaling: "weapon", threat: 3, apply: [{ status: "slowed", to: "target", duration: 5 }], spec: "bastion", animation: "2H_Melee_Attack_Chop" },
    { id: "devouring_strike", name: "Ædende hug", description: "Et bredt hug, der rammer alle omkring dig og heler dig for en del af skaden.", kind: "damage", target: "area", range: 0, radius: 5, cooldown: 12, power: [10, 14], cost: 35, level: 22, scaling: "weapon", threat: 2, lifesteal: 0.4, spec: "bastion", animation: "2H_Melee_Attack_Spin" },
    { id: "giant_grip", name: "Kæmpens greb", description: "Griber målet og holder det fast: det er bedøvet i 3 sekunder.", kind: "damage", target: "enemy", range: 3.5, cooldown: 30, power: [6, 9], cost: 25, level: 24, scaling: "weapon", threat: 2, apply: [{ status: "stunned", to: "target", duration: 3 }], spec: "bastion", animation: "2H_Melee_Attack_Chop" },
    { id: "tribe_shield", name: "Stammens skjold", description: "Du og din gruppe tager 15 % mindre skade i 15 sekunder.", kind: "buff", target: "area", range: 0, radius: 30, cooldown: 90, power: [0, 0], cost: 40, level: 26, scaling: "none", apply: [{ status: "tribe_shield", to: "group" }], spec: "bastion", animation: "Spellcast_Raise" },
    { id: "thorns_rage", name: "Vredens svar", description: "I 15 sekunder tager den, der slår dig, selv skade.", kind: "buff", target: "self", range: 0, cooldown: 45, power: [0, 0], cost: 30, level: 28, scaling: "weapon", statusPower: [8, 11], apply: [{ status: "thorns_rage", to: "self" }], spec: "bastion", animation: "Block" },
    { id: "mountain_heart", name: "Bjergets hjerte", description: "Signaturevne: du tager 50 % mindre skade og heles over tid i 15 sekunder.", kind: "heal", target: "self", range: 0, cooldown: 120, power: [0, 0], cost: 50, level: 30, scaling: "none", statusPower: [14, 18], apply: [{ status: "mountain_heart", to: "self" }], spec: "bastion", animation: "Block" },
    // Snigmorder
    { id: "ambush", name: "Baghold", description: "Et dødbringende overfald. Giver to kombinationspoint. Får målet til at vakle.", kind: "damage", stagger: true, target: "enemy", range: 3, cooldown: 10, power: [30, 40], cost: 30, level: 10, scaling: "weapon", combo: 2, spec: "assassin", animation: "Dualwield_Melee_Attack_Stab" },
    { id: "death_mark", name: "Dødsmærke", description: "Målet tager 25 % mere skade i 15 sekunder.", kind: "damage", target: "enemy", range: 10, cooldown: 30, power: [0, 0], cost: 25, level: 12, scaling: "none", apply: [{ status: "death_mark", to: "target" }], spec: "assassin", animation: "1H_Ranged_Shoot" },
    { id: "shadow_dance", name: "Skyggedans", description: "Du er næsten umulig at ramme i 6 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 40, power: [0, 0], cost: 30, level: 14, scaling: "none", apply: [{ status: "shadow_dance", to: "self" }], spec: "assassin", animation: "Spellcast_Raise" },
    { id: "shadowstep", name: "Skyggeskridt", description: "Træder gennem skyggerne og dukker op bag målet. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 20, cooldown: 20, power: [10, 14], cost: 20, level: 16, scaling: "weapon", combo: 1, move: "behind", spec: "assassin", animation: "Dualwield_Melee_Attack_Stab" },
    { id: "adrenaline", name: "Adrenalin", description: "Fylder din energi op.", kind: "buff", target: "self", range: 0, cooldown: 90, power: [0, 0], cost: 0, level: 18, scaling: "none", restore: [60, 60], spec: "assassin", animation: "Spellcast_Raise" },
    { id: "crippling_poison", name: "Lammende gift", description: "Et stik med gift, der også sænker målet i 12 sekunder. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 3.5, cooldown: 0, power: [4, 6], cost: 20, level: 20, scaling: "weapon", combo: 1, statusPower: [4, 6], apply: [{ status: "crippling_poison", to: "target" }], spec: "assassin", animation: "Dualwield_Melee_Attack_Stab" },
    { id: "vanish", name: "Forsvind", description: "Du forsvinder i skyggerne, og fjenderne glemmer dig.", kind: "buff", target: "self", range: 0, cooldown: 60, power: [0, 0], cost: 25, level: 22, scaling: "none", threat: 0, vanish: true, spec: "assassin", animation: "Spellcast_Raise" },
    { id: "cheap_shot", name: "Snigangreb", description: "Et lumskt overfald, der bedøver målet i 3 sekunder. Giver to kombinationspoint.", kind: "damage", target: "enemy", range: 3.5, cooldown: 30, power: [6, 9], cost: 30, level: 24, scaling: "weapon", combo: 2, apply: [{ status: "stunned", to: "target", duration: 3 }], spec: "assassin", animation: "Dualwield_Melee_Attack_Stab" },
    { id: "fan_of_knives", name: "Dolkevifte", description: "En vifte af dolke, der rammer alle fjender omkring dig. Giver to kombinationspoint.", kind: "damage", target: "area", range: 0, radius: 6, cooldown: 10, power: [14, 19], cost: 30, level: 26, scaling: "weapon", combo: 2, spec: "assassin", animation: "Dualwield_Melee_Attack_Stab" },
    { id: "shadow_cloak", name: "Skyggekappe", description: "Fjerner alle skadelige virkninger fra dig, og du undviger meget lettere i 5 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 60, power: [0, 0], cost: 20, level: 28, scaling: "none", cleanse: true, apply: [{ status: "shadow_cloak", to: "self" }], spec: "assassin", animation: "Spellcast_Raise" },
    { id: "execution", name: "Henrettelse", description: "Signaturevne og afslutning: stor skade, mere for hvert kombinationspoint og dobbelt mod mål under 35 % liv.", kind: "damage", target: "enemy", range: 3.5, cooldown: 20, power: [22, 30], cost: 30, level: 30, scaling: "weapon", finisher: true, execute: { below: 0.35, factor: 2 }, spec: "assassin", animation: "Dualwield_Melee_Attack_Stab" },
    // Skytte
    { id: "aimed_shot", name: "Skarpskydning", description: "Et velrettet skud med stor skade. Kræver casttid.", kind: "damage", target: "enemy", range: 26, cast: 2, cooldown: 8, power: [38, 50], cost: 40, level: 10, scaling: "weapon", combo: 2, spec: "marksman", animation: "1H_Ranged_Shoot", projectile: "knife" },
    { id: "snare_trap", name: "Fælde", description: "Rammer og sænker alle fjender i et område.", kind: "damage", target: "enemy", range: 20, radius: 5, cooldown: 15, power: [8, 12], cost: 30, level: 12, scaling: "weapon", apply: [{ status: "slowed", to: "target", duration: 6 }], spec: "marksman", animation: "1H_Ranged_Shoot", projectile: "knife" },
    { id: "volley", name: "Pilregn", description: "Et regn af knive over målet og alle omkring det. Kræver casttid.", kind: "damage", target: "enemy", range: 24, radius: 5, cast: 2.5, cooldown: 12, power: [16, 22], cost: 40, level: 14, scaling: "weapon", combo: 1, spec: "marksman", animation: "1H_Ranged_Shoot", projectile: "knife" },
    { id: "disengage", name: "Tilbagespring", description: "Springer baglæns væk fra fjenden.", kind: "buff", target: "self", range: 0, cooldown: 20, power: [0, 0], cost: 10, level: 16, scaling: "none", move: "back", spec: "marksman", animation: "Block" },
    { id: "bola", name: "Bolaskast", description: "En bola om benene: målet er rodfæstet i 4 sekunder. Virker ikke på elitefjender.", kind: "damage", target: "enemy", range: 24, cooldown: 20, power: [6, 9], cost: 20, level: 18, scaling: "weapon", apply: [{ status: "rooted", to: "target", duration: 4 }], spec: "marksman", animation: "1H_Ranged_Shoot", projectile: "knife" },
    { id: "poisoned_knives", name: "Giftede knive", description: "Knive dyppet i gift. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 24, cooldown: 6, power: [8, 12], cost: 20, level: 20, scaling: "weapon", combo: 1, statusPower: [4, 6], apply: [{ status: "poisoned", to: "target" }], spec: "marksman", animation: "1H_Ranged_Shoot", projectile: "knife" },
    { id: "knife_flurry", name: "Kasteserie", description: "Tre hurtige knive i træk, uden casttid. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 24, cooldown: 10, power: [24, 32], cost: 30, level: 22, scaling: "weapon", combo: 1, spec: "marksman", animation: "1H_Ranged_Shoot", projectile: "knife" },
    { id: "crippling_throw", name: "Lammekast", description: "Et kast mod et nervepunkt, der bedøver målet i 2 sekunder.", kind: "damage", target: "enemy", range: 24, cooldown: 25, power: [6, 9], cost: 25, level: 24, scaling: "weapon", apply: [{ status: "stunned", to: "target", duration: 2 }], spec: "marksman", animation: "1H_Ranged_Shoot", projectile: "knife" },
    { id: "focus", name: "Fokus", description: "Du gør 20 % mere skade i 15 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 60, power: [0, 0], cost: 20, level: 26, scaling: "none", apply: [{ status: "focus", to: "self" }], spec: "marksman", animation: "Spellcast_Raise" },
    { id: "scatter_throw", name: "Spredt kast", description: "En håndfuld knive, der rammer målet og alle omkring det, uden casttid. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 24, radius: 5, cooldown: 8, power: [14, 19], cost: 30, level: 28, scaling: "weapon", combo: 1, spec: "marksman", animation: "1H_Ranged_Shoot", projectile: "knife" },
    { id: "knife_storm", name: "Knivstorm", description: "Signaturevne: en storm af knive over et stort område, der skader og giver blødning. Kræver casttid.", kind: "damage", target: "enemy", range: 30, radius: 7, cast: 2, cooldown: 30, power: [40, 55], cost: 50, level: 30, scaling: "weapon", statusPower: [5, 7], apply: [{ status: "lacerated", to: "target" }], spec: "marksman", animation: "1H_Ranged_Shoot", projectile: "knife" },
    // Kampmagiker
    { id: "meteor", name: "Meteor", description: "En meteor styrter ned over målet og alle omkring det. Kræver lang casttid.", kind: "damage", target: "enemy", range: 26, radius: 6, cast: 3.5, cooldown: 20, power: [42, 56], cost: 60, level: 10, scaling: "spell", spec: "battlemage", animation: "Spellcast_Long", projectile: "fire" },
    { id: "arcane_blast", name: "Arkansk eksplosion", description: "En eksplosion af energi, der rammer alle omkring dig.", kind: "damage", target: "area", range: 0, radius: 7, cooldown: 12, power: [26, 34], cost: 45, level: 12, scaling: "spell", spec: "battlemage", animation: "Spellcast_Long" },
    { id: "spreading_flames", name: "Spredning af brand", description: "Sætter ild til målet og alle omkring det.", kind: "damage", target: "enemy", range: 22, radius: 6, cooldown: 14, power: [0, 0], cost: 40, level: 14, scaling: "spell", statusPower: [6, 8], apply: [{ status: "burning", to: "target" }], spec: "battlemage", animation: "Spellcast_Shoot", projectile: "fire" },
    { id: "flame_shield", name: "Flammeskjold", description: "Et skjold af ild om dig, der optager skade i 15 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 30, power: [0, 0], cost: 30, level: 16, scaling: "spell", statusPower: [45, 60], apply: [{ status: "flame_shield", to: "self" }], spec: "battlemage", animation: "Spellcast_Raise" },
    { id: "starfire", name: "Stjernebrand", description: "En glødende stjerne, der rammer målet hårdt og sætter ild til det. Kræver casttid.", kind: "damage", target: "enemy", range: 30, cast: 2.5, cooldown: 10, power: [50, 65], cost: 38, level: 18, scaling: "spell", statusPower: [5, 7], apply: [{ status: "starburn", to: "target" }], spec: "battlemage", animation: "Spellcast_Long", projectile: "fire" },
    { id: "cold_grip", name: "Kuldegreb", description: "Isnende kulde griber målet: det skades og er rodfæstet i 5 sekunder. Virker ikke på elitefjender.", kind: "damage", target: "enemy", range: 25, cooldown: 20, power: [12, 16], cost: 25, level: 20, scaling: "spell", apply: [{ status: "chilled", to: "target" }, { status: "rooted", to: "target", duration: 5 }], spec: "battlemage", animation: "Spellcast_Shoot", projectile: "frost" },
    { id: "blink", name: "Blink", description: "Teleporterer dig 12 meter frem.", kind: "buff", target: "self", range: 0, cooldown: 20, power: [0, 0], cost: 15, level: 22, scaling: "none", move: "blink", spec: "battlemage", animation: "Spellcast_Raise" },
    { id: "flame_pillar", name: "Flammesøjle", description: "En søjle af ild bryder op under målet og rammer alle omkring det, uden casttid.", kind: "damage", target: "enemy", range: 30, radius: 4, cooldown: 10, power: [24, 32], cost: 28, level: 24, scaling: "spell", spec: "battlemage", animation: "Spellcast_Shoot", projectile: "fire" },
    { id: "soul_fire", name: "Ildsjæl", description: "Du får 25 % mere magisk kraft i 15 sekunder.", kind: "buff", target: "self", range: 0, cooldown: 60, power: [0, 0], cost: 30, level: 26, scaling: "none", apply: [{ status: "soul_fire", to: "self" }], spec: "battlemage", animation: "Spellcast_Raise" },
    { id: "burning_ground", name: "Brændende jord", description: "Sætter jorden i brand: målet og alle omkring det brænder i 12 sekunder.", kind: "damage", target: "enemy", range: 30, radius: 7, cooldown: 15, power: [0, 0], cost: 28, level: 28, scaling: "spell", statusPower: [7, 9], apply: [{ status: "scorched", to: "target" }], spec: "battlemage", animation: "Spellcast_Shoot", projectile: "fire" },
    { id: "starfall", name: "Stjernefald", description: "Signaturevne: stjerner styrter ned over målet og alle omkring det, bedøver et øjeblik og sætter ild til dem. Kræver casttid.", kind: "damage", target: "enemy", range: 30, radius: 8, cast: 3, cooldown: 45, power: [70, 90], cost: 70, level: 30, scaling: "spell", statusPower: [6, 8], apply: [{ status: "burning", to: "target" }, { status: "stunned", to: "target", duration: 1 }], spec: "battlemage", animation: "Spellcast_Long", projectile: "fire" },
    // Bølgemager
    { id: "tidal_shield", name: "Tidevand", description: "Et skjold om hele gruppen, der optager skade.", kind: "buff", target: "area", range: 0, radius: 30, cooldown: 25, power: [0, 0], cost: 50, level: 10, scaling: "spell", threat: 0.5, statusPower: [32, 42], apply: [{ status: "barrier", to: "group" }], spec: "wavemage", animation: "Spellcast_Raise" },
    { id: "mana_surge", name: "Mana-bølge", description: "Giver en makker mana (eller energi).", kind: "buff", target: "ally", range: 24, cooldown: 30, power: [0, 0], cost: 20, level: 12, scaling: "spell", threat: 0.5, restore: [30, 40], spec: "wavemage", animation: "Spellcast_Raise" },
    { id: "clarity", name: "Arkan klarhed", description: "Du og din gruppe får 15 % mere magisk kraft i 30 sekunder.", kind: "buff", target: "area", range: 0, radius: 30, cooldown: 45, power: [0, 0], cost: 40, level: 14, scaling: "none", threat: 0.5, apply: [{ status: "clarity", to: "group" }], spec: "wavemage", animation: "Spellcast_Raise" },
    { id: "current_shield", name: "Strømskjold", description: "En strøm af vand om en makker i 20 sekunder: den, der slår makkeren, tager selv skade.", kind: "buff", target: "ally", range: 24, cooldown: 15, power: [0, 0], cost: 25, level: 16, scaling: "spell", threat: 0.5, statusPower: [6, 8], apply: [{ status: "current_shield", to: "target" }], spec: "wavemage", animation: "Spellcast_Raise" },
    { id: "tide_strength", name: "Tidevandets kraft", description: "En makker gør 15 % mere skade med sit våben i 30 sekunder.", kind: "buff", target: "ally", range: 24, cooldown: 15, power: [0, 0], cost: 25, level: 18, scaling: "none", threat: 0.5, apply: [{ status: "tide_strength", to: "target" }], spec: "wavemage", animation: "Spellcast_Raise" },
    { id: "current_haste", name: "Strømmens hast", description: "En makker slår 20 % hurtigere med sit våben i 15 sekunder.", kind: "buff", target: "ally", range: 24, cooldown: 30, power: [0, 0], cost: 25, level: 20, scaling: "none", threat: 0.5, apply: [{ status: "current_haste", to: "target" }], spec: "wavemage", animation: "Spellcast_Raise" },
    { id: "maelstrom", name: "Malstrøm", description: "En hvirvel af vand rodfæster målet og fjender tæt på det i 5 sekunder. Virker ikke på elitefjender.", kind: "damage", target: "enemy", range: 25, radius: 6, cooldown: 25, power: [8, 12], cost: 30, level: 22, scaling: "spell", threat: 0.7, apply: [{ status: "rooted", to: "target", duration: 5 }], spec: "wavemage", animation: "Spellcast_Shoot", projectile: "frost" },
    { id: "gift_of_current", name: "Strømmens gave", description: "Du og din gruppe får mana eller energi.", kind: "buff", target: "area", range: 0, radius: 30, cooldown: 60, power: [0, 0], cost: 30, level: 24, scaling: "spell", threat: 0.5, restore: [12, 16], spec: "wavemage", animation: "Spellcast_Raise" },
    { id: "cleansing_wave", name: "Rensende bølge", description: "Fjerner alle skadelige virkninger fra dig og din gruppe.", kind: "buff", target: "area", range: 0, radius: 30, cooldown: 20, power: [0, 0], cost: 30, level: 26, scaling: "none", threat: 0.5, cleanse: true, spec: "wavemage", animation: "Spellcast_Raise" },
    { id: "riverway", name: "Flodvej", description: "Du og din gruppe løber 30 % hurtigere i 10 sekunder.", kind: "buff", target: "area", range: 0, radius: 30, cooldown: 60, power: [0, 0], cost: 25, level: 28, scaling: "none", threat: 0.5, apply: [{ status: "riverway", to: "group" }], spec: "wavemage", animation: "Spellcast_Raise" },
    { id: "sea_embrace", name: "Havets favn", description: "Signaturevne: hele gruppen får Strømskjold, 15 % mere våbenskade og slår 20 % hurtigere i 15 sekunder.", kind: "buff", target: "area", range: 0, radius: 30, cooldown: 120, power: [0, 0], cost: 60, level: 30, scaling: "spell", threat: 0.5, statusPower: [8, 11], apply: [{ status: "current_shield", to: "group", duration: 15 }, { status: "tide_strength", to: "group", duration: 15 }, { status: "current_haste", to: "group", duration: 15 }], spec: "wavemage", animation: "Spellcast_Raise" },
    // Hellig
    { id: "fountain", name: "Lysets kilde", description: "Helbreder hele gruppen over tid. Kræver casttid.", kind: "heal", target: "area", range: 0, radius: 25, cast: 2, cooldown: 20, power: [0, 0], cost: 55, level: 10, scaling: "spell", threat: 0.5, statusPower: [8, 11], apply: [{ status: "renewing", to: "group" }], spec: "holy", animation: "Spellcast_Raise" },
    { id: "guardian_angel", name: "Vagtengel", description: "Et nødskjold om en makker, der optager meget skade i 8 sekunder.", kind: "buff", target: "ally", range: 24, cooldown: 60, power: [0, 0], cost: 45, level: 12, scaling: "spell", threat: 0.5, statusPower: [75, 95], apply: [{ status: "guardian_angel", to: "target" }], spec: "holy", animation: "Spellcast_Raise" },
    { id: "restoration", name: "Genskabelse", description: "Helbreder en makker næsten helt. Kræver casttid.", kind: "heal", target: "ally", range: 24, cast: 2.5, cooldown: 20, power: [85, 115], cost: 60, level: 14, scaling: "spell", threat: 0.5, spec: "holy", animation: "Spellcast_Raise" },
    { id: "flash_heal", name: "Lynhelbredelse", description: "En hurtig helbredelse uden casttid.", kind: "heal", target: "ally", range: 24, cooldown: 0, power: [30, 38], cost: 30, level: 16, scaling: "spell", threat: 0.5, spec: "holy", animation: "Spellcast_Raise" },
    { id: "purifying_light", name: "Rensende lys", description: "Fjerner skadelige virkninger fra din gruppe og heler den.", kind: "heal", target: "area", range: 0, radius: 20, cooldown: 15, power: [18, 24], cost: 40, level: 18, scaling: "spell", threat: 0.5, cleanse: true, spec: "holy", animation: "Spellcast_Raise" },
    { id: "life_bond", name: "Livsbånd", description: "Heler en makker og dig selv for halvdelen.", kind: "heal", target: "ally", range: 24, cooldown: 8, power: [36, 46], cost: 30, level: 20, scaling: "spell", threat: 0.5, selfHeal: 0.5, spec: "holy", animation: "Spellcast_Raise" },
    { id: "inner_calm", name: "Indre ro", description: "Samler tankerne og giver dig mana tilbage.", kind: "buff", target: "self", range: 0, cooldown: 90, power: [0, 0], cost: 0, level: 22, scaling: "spell", restore: [25, 30], spec: "holy", animation: "Spellcast_Raise" },
    { id: "hope_light", name: "Håbets lys", description: "En makker heles kraftigt over tid i 15 sekunder.", kind: "heal", target: "ally", range: 24, cooldown: 15, power: [0, 0], cost: 35, level: 24, scaling: "spell", threat: 0.5, statusPower: [14, 18], apply: [{ status: "hope_light", to: "target" }], spec: "holy", animation: "Spellcast_Raise" },
    { id: "chain_light", name: "Lysets kæde", description: "Lys springer fra makker til makker: heler målet og alle i gruppen tæt på det. Kræver casttid.", kind: "heal", target: "ally", range: 24, radius: 10, cast: 1.5, cooldown: 10, power: [30, 40], cost: 40, level: 26, scaling: "spell", threat: 0.5, spec: "holy", animation: "Spellcast_Raise" },
    { id: "heavenly_ward", name: "Himmelsk værn", description: "Du og din gruppe tager 20 % mindre skade i 8 sekunder.", kind: "buff", target: "area", range: 0, radius: 30, cooldown: 90, power: [0, 0], cost: 40, level: 28, scaling: "none", threat: 0.5, apply: [{ status: "heavenly_ward", to: "group" }], spec: "holy", animation: "Spellcast_Raise" },
    { id: "divine_hymn", name: "Guddommelig hymne", description: "Signaturevne: en hymne, der heler hele gruppen meget kraftigt. Kræver lang casttid.", kind: "heal", target: "area", range: 0, radius: 30, cast: 4, cooldown: 120, power: [90, 120], cost: 70, level: 30, scaling: "spell", threat: 0.5, spec: "holy", animation: "Spellcast_Long" },
    // Straf
    { id: "wrath", name: "Hellig vrede", description: "Lys eksploderer omkring dig og skader alle fjender i nærheden.", kind: "damage", target: "area", range: 0, radius: 8, cooldown: 12, power: [16, 22], cost: 50, level: 10, scaling: "spell", spec: "retribution", animation: "Spellcast_Long" },
    { id: "fire_from_heaven", name: "Ild fra himlen", description: "En flamme fra himlen, der brænder målet bagefter.", kind: "damage", target: "enemy", range: 22, cooldown: 8, power: [14, 18], cost: 40, level: 12, scaling: "spell", statusPower: [4, 5], apply: [{ status: "burning", to: "target" }], spec: "retribution", animation: "Spellcast_Shoot", projectile: "holy" },
    { id: "righteous_fury", name: "Retfærdig harme", description: "Et brag af lys, der helbreder dig for halvdelen af skaden.", kind: "damage", target: "enemy", range: 22, cooldown: 12, power: [20, 26], cost: 35, level: 14, scaling: "spell", lifesteal: 0.5, spec: "retribution", animation: "Spellcast_Long", projectile: "holy" },
    { id: "purgatory", name: "Skærsild", description: "Sætter en hellig ild i målet, der brænder kraftigt i 12 sekunder.", kind: "damage", target: "enemy", range: 25, cooldown: 8, power: [0, 0], cost: 30, level: 16, scaling: "spell", statusPower: [9, 12], apply: [{ status: "purgatory", to: "target" }], spec: "retribution", animation: "Spellcast_Shoot", projectile: "holy" },
    { id: "judgement_of_silence", name: "Tavshedens dom", description: "Et slag af lys, der gør målet tavst i 4 sekunder.", kind: "damage", target: "enemy", range: 25, cooldown: 20, power: [18, 24], cost: 30, level: 18, scaling: "spell", apply: [{ status: "silenced", to: "target", duration: 4 }], spec: "retribution", animation: "Spellcast_Shoot", projectile: "holy" },
    { id: "lance_of_light", name: "Lysets lanse", description: "En hurtig lanse af lys, uden casttid.", kind: "damage", target: "enemy", range: 25, cooldown: 6, power: [20, 26], cost: 28, level: 20, scaling: "spell", spec: "retribution", animation: "Spellcast_Shoot", projectile: "holy" },
    { id: "fanaticism", name: "Fanatisme", description: "Du får 25 % mere magisk kraft i 15 sekunder, men tager 10 % mere skade.", kind: "buff", target: "self", range: 0, cooldown: 60, power: [0, 0], cost: 25, level: 22, scaling: "none", apply: [{ status: "fanaticism", to: "self" }], spec: "retribution", animation: "Spellcast_Raise" },
    { id: "penance", name: "Bodsgang", description: "Fjender omkring dig skades, sænkes og gør 20 % mindre skade i 8 sekunder.", kind: "damage", target: "area", range: 0, radius: 8, cooldown: 20, power: [8, 12], cost: 30, level: 24, scaling: "spell", apply: [{ status: "penance", to: "target" }], spec: "retribution", animation: "Spellcast_Long" },
    { id: "light_beam", name: "Lysstråle", description: "En stråle af lys med stor skade; målet tager 15 % mere skade bagefter. Kræver casttid.", kind: "damage", target: "enemy", range: 30, cast: 2, cooldown: 12, power: [45, 58], cost: 45, level: 26, scaling: "spell", apply: [{ status: "vulnerable", to: "target" }], spec: "retribution", animation: "Spellcast_Long", projectile: "holy" },
    { id: "burning_halo", name: "Brændende glorie", description: "En glorie af ild omkring dig, der sætter ild til alle fjender i nærheden.", kind: "damage", target: "area", range: 0, radius: 7, cooldown: 15, power: [10, 14], cost: 35, level: 28, scaling: "spell", statusPower: [6, 8], apply: [{ status: "halo_fire", to: "target" }], spec: "retribution", animation: "Spellcast_Long" },
    { id: "heavenly_judgement", name: "Himmelsk dom", description: "Signaturevne: himlen dømmer målet og alle omkring det med stor skade og brand, og de flygter i panik. Kræver casttid.", kind: "damage", target: "enemy", range: 30, radius: 8, cast: 2.5, cooldown: 60, power: [65, 85], cost: 70, level: 30, scaling: "spell", statusPower: [6, 8], apply: [{ status: "burning", to: "target" }, { status: "feared", to: "target", duration: 4 }], spec: "retribution", animation: "Spellcast_Long", projectile: "holy" },
];

const LINE_ABILITY_LIST: AbilityDef[] = [
  // --- Skyggens linjer (6.177). `level` er trinnet i linjen; åbningens bonus er regnet med i skaden. ---
  // Klinger
  { id: "cross_cut", name: "Krydssnit", description: "Det andet hug i kæden, på tværs af det første. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 3, cooldown: 0, power: [14, 20], cost: 12, level: 4, scaling: "weapon", combo: 1, line: "blades", on: "stab", opening: [{ kind: "chain", after: "stab" }], animation: "1H_Melee_Attack_Slice_Diagonal" },
  { id: "riposte", name: "Svarstik", description: "Et hurtigt stik ind, hvor fjenden blottede sig. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 3, cooldown: 0, power: [20, 27], cost: 10, level: 7, scaling: "weapon", combo: 1, line: "blades", opening: [{ kind: "reaction" }], animation: "Dualwield_Melee_Attack_Stab" },
  { id: "hamstring_cut", name: "Senesnit", description: "Det tredje hug i kæden. Det skærer haserne over, så målet bevæger sig langsommere. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 3, cooldown: 0, power: [17, 23], cost: 12, level: 10, scaling: "weapon", combo: 1, line: "blades", on: "stab", opening: [{ kind: "chain", after: "cross_cut" }], apply: [{ status: "slowed", to: "target", duration: 5 }], animation: "1H_Melee_Attack_Slice_Horizontal" },
  { id: "flank_cut", name: "Flankesnit", description: "Et dybt snit under armen. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 3, cooldown: 6, power: [24, 32], cost: 20, level: 14, scaling: "weapon", combo: 1, line: "blades", opening: [{ kind: "side" }], animation: "1H_Melee_Attack_Slice_Horizontal" },
  { id: "blade_dance", name: "Klingedans", description: "I 10 sekunder slår du 25 % hurtigere, og venstre hånd slår med hver gang.", kind: "buff", target: "self", range: 0, cooldown: 45, power: [0, 0], cost: 25, level: 18, scaling: "none", line: "blades", apply: [{ status: "blade_dance", to: "self" }], animation: "Spellcast_Raise" },
  { id: "double_thrust", name: "Dobbeltstød", description: "Kædens slutning: begge klinger på én gang, så målet vakler. Giver to kombinationspoint.", kind: "damage", stagger: true, target: "enemy", range: 3, cooldown: 0, power: [28, 38], cost: 15, level: 22, scaling: "weapon", combo: 2, line: "blades", on: "stab", opening: [{ kind: "chain", after: "hamstring_cut" }], animation: "Dualwield_Melee_Attack_Stab" },
  { id: "blade_storm", name: "Klingestorm", description: "Du hvirvler rundt og rammer alle omkring dig. Giver et kombinationspoint.", kind: "damage", target: "area", range: 0, radius: 5, cooldown: 12, power: [16, 22], cost: 30, level: 26, scaling: "weapon", combo: 1, line: "blades", animation: "2H_Melee_Attack_Spin" },
  { id: "thousand_cuts", name: "Tusind snit", description: "Signaturstil og afslutning: stor skade, mere for hvert kombinationspoint, og sår, der bliver ved med at bløde.", kind: "damage", target: "enemy", range: 3, cooldown: 20, power: [27, 37], cost: 30, level: 30, scaling: "weapon", finisher: true, line: "blades", statusPower: [2, 3], apply: [{ status: "lacerated", to: "target" }], animation: "Dualwield_Melee_Attack_Stab" },
  // Gift
  { id: "numbing_poison", name: "Sløvende gift", description: "Et stik med gift, der gør målet tungt i armene: det gør 20 % mindre skade i 15 sekunder. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 3, cooldown: 6, power: [8, 12], cost: 18, level: 4, scaling: "weapon", combo: 1, line: "venom", apply: [{ status: "numbed", to: "target" }], animation: "Dualwield_Melee_Attack_Stab" },
  { id: "venom_bite", name: "Giftbid", description: "Et stik lige i det forgiftede sår. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 3, cooldown: 4, power: [17, 23], cost: 16, level: 7, scaling: "weapon", combo: 1, line: "venom", opening: [{ kind: "venom" }], animation: "Dualwield_Melee_Attack_Stab" },
  { id: "corroding_poison", name: "Ætsende gift", description: "Æder sig gennem rustningen: målet tager 15 % mere skade i 15 sekunder. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 3, cooldown: 6, power: [8, 12], cost: 20, level: 10, scaling: "weapon", combo: 1, line: "venom", apply: [{ status: "corroded", to: "target" }], animation: "Dualwield_Melee_Attack_Stab" },
  { id: "venom_flask", name: "Giftglas", description: "Et glas, der splintrer og forgifter målet og alle omkring det.", kind: "damage", target: "enemy", range: 18, radius: 4, cooldown: 12, power: [6, 9], cost: 28, level: 14, scaling: "weapon", line: "venom", statusPower: [4, 6], apply: [{ status: "poisoned", to: "target" }], animation: "1H_Ranged_Shoot", projectile: "knife" },
  { id: "festering_wound", name: "Betændelse", description: "Et snavset sår, der bliver værre og værre i 14 sekunder. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 3, cooldown: 0, power: [4, 6], cost: 20, level: 18, scaling: "weapon", combo: 1, line: "venom", statusPower: [5, 7], apply: [{ status: "festering", to: "target" }], animation: "Dualwield_Melee_Attack_Stab" },
  { id: "antidote", name: "Modgift", description: "Fjerner alle skadelige virkninger fra dig og giver dig lidt liv igen.", kind: "heal", target: "self", range: 0, cooldown: 45, power: [30, 40], cost: 20, level: 22, scaling: "none", line: "venom", cleanse: true, animation: "Spellcast_Raise" },
  { id: "nerve_poison", name: "Nervegift", description: "Giften når nerverne: et forgiftet mål er bedøvet i 2,5 sekunder.", kind: "damage", target: "enemy", range: 3, cooldown: 30, power: [8, 12], cost: 25, level: 26, scaling: "weapon", line: "venom", opening: [{ kind: "venom" }], apply: [{ status: "stunned", to: "target", duration: 2.5 }], animation: "Dualwield_Melee_Attack_Stab" },
  { id: "kings_death", name: "Kongedød", description: "Signaturstil og afslutning: stor skade, mere for hvert kombinationspoint og 20 % mere for hver gift på målet.", kind: "damage", target: "enemy", range: 3, cooldown: 20, power: [25, 34], cost: 30, level: 30, scaling: "weapon", finisher: true, line: "venom", perVenom: 0.2, animation: "Dualwield_Melee_Attack_Stab" },
  // Krydsstile
  { id: "twin_bite", name: "Tvillingebid", description: "Begge klinger i det forgiftede sår: al den gift, der er tilbage, slår igennem på én gang og en kvart gang til. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 3, cooldown: 12, power: [12, 17], cost: 20, level: CROSS_RANK, scaling: "weapon", combo: 1, cross: ["blades", "venom"], opening: [{ kind: "venom" }], burst: 1.25, animation: "Dualwield_Melee_Attack_Stab" },
  { id: "double_shadow", name: "Dobbeltskygge", description: "Fjenden hugger i din skygge, og du står allerede bag den. Giver to kombinationspoint.", kind: "damage", target: "enemy", range: 6, cooldown: 10, power: [26, 35], cost: 15, level: CROSS_RANK, scaling: "weapon", combo: 2, cross: ["blades", "gloom"], opening: [{ kind: "reaction" }], move: "behind", animation: "Dualwield_Melee_Attack_Stab" },
  { id: "throw_pull", name: "Kast og træk", description: "Du følger kniven ind og trækker den ud igen med et hug. Giver to kombinationspoint.", kind: "damage", target: "enemy", range: 18, cooldown: 12, power: [26, 35], cost: 15, level: CROSS_RANK, scaling: "weapon", combo: 2, cross: ["blades", "marks"], opening: [{ kind: "thrown" }], move: "leap", animation: "1H_Melee_Attack_Slice_Diagonal" },
  { id: "choked_scream", name: "Kvalt skrig", description: "Et stik bagfra i en forgiftet fjende, som hverken kan råbe eller kaste formularer i 6 sekunder. Vækker næsten ingen vrede.", kind: "damage", target: "enemy", range: 3, cooldown: 15, power: [30, 40], cost: 25, level: CROSS_RANK, scaling: "weapon", threat: 0.3, cross: ["venom", "gloom"], opening: [{ kind: "behind" }, { kind: "venom" }], apply: [{ status: "silenced", to: "target", duration: 6 }], animation: "Dualwield_Melee_Attack_Stab" },
  { id: "poison_cloud", name: "Giftsky", description: "Et skud i det forgiftede mål, så giften står ud som en sky over alle omkring det. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 24, radius: 5, cooldown: 12, power: [12, 17], cost: 28, level: CROSS_RANK, scaling: "weapon", combo: 1, cross: ["venom", "marks"], opening: [{ kind: "venom" }], statusPower: [5, 7], apply: [{ status: "poisoned", to: "target" }], animation: "1H_Ranged_Shoot", projectile: "knife" },
  { id: "shadow_shot", name: "Skud fra mørket", description: "Et skud mod en fjende, der ser den anden vej. Den opdager næsten ikke, hvem der ramte. Giver et kombinationspoint.", kind: "damage", target: "enemy", range: 26, cooldown: 10, power: [34, 45], cost: 25, level: CROSS_RANK, scaling: "weapon", threat: 0.3, combo: 1, cross: ["gloom", "marks"], opening: [{ kind: "aside" }], animation: "1H_Ranged_Shoot", projectile: "knife" },
];

export const ABILITIES: Readonly<Record<AbilityId, AbilityDef>> = Object.fromEntries(
  // De gamle vejes evner hører nu til hver sin linje.
  [...ABILITY_LIST, ...SPEC_ABILITY_LIST.map((a) => ({ ...a, line: SPEC_LINE[a.spec!] })), ...LINE_ABILITY_LIST, ...CLASS_LINE_ABILITIES].map((a) => [a.id, a]),
) as Record<AbilityId, AbilityDef>;

export function isAbilityId(value: unknown): value is AbilityId {
  return typeof value === "string" && Object.hasOwn(ABILITIES, value);
}

/** Evnerne hver klasse har, i den rækkefølge de ligger på handlingslinjen. */
export const CLASS_ABILITIES: Readonly<Record<CharacterModel, readonly AbilityId[]>> = {
  knight: ["slash", "shield_bash", "challenge", "second_wind", "shield_wall", "protect", "courage", "aegis"],
  barbarian: ["axe_chop", "cleave", "war_cry", "enrage", "bloodthirst", "savage_mend", "sunder", "hamstring"],
  rogue: ["stab", "throw_knife", "rend", "poison_dagger", "evade", "eviscerate", "kidney_shot", "garrote", "blind", "smoke_bomb", "track"],
  mage: ["firebolt", "frost_lance", "mend", "barrier", "ignite", "firestorm", "conjure_torch", "light_orb", "arcane_intellect", "hypnosis", "frost_nova", "entangle", "hex", "deep_freeze", "vulnerability"],
  priest: ["smite", "holy_light", "judgement", "light_orb", "renew", "faith_shield", "prayer", "swiftness", "turn_undead", "holy_nova", "doomsday", "cleanse", "blessing_might", "blessing_ward"],
};

/** En klasses evne, som en linje også giver, og på hvilket trin: Straf kan spore som Skyggen. */
const LINE_SHARED: Readonly<Partial<Record<LineId, { id: AbilityId; rank: number }>>> = { verdict: { id: "track", rank: 10 } };

const byRank = (ids: AbilityId[]) => ids.sort((a, b) => ABILITIES[a].level - ABILITIES[b].level);
/** Stilarterne i hver linje, i den rækkefølge man får dem. */
export const LINE_ABILITIES = Object.fromEntries(
  LINE_IDS.map((line) => [line, byRank(Object.values(ABILITIES).filter((a) => a.line === line).map((a) => a.id))]),
) as unknown as Record<LineId, readonly AbilityId[]>;
export const CROSS_ABILITIES: readonly AbilityId[] = Object.values(ABILITIES).filter((a) => a.cross).map((a) => a.id);
/** Klassens seks krydsstile. */
export const crossesOf = (model: CharacterModel): AbilityId[] => CROSS_ABILITIES.filter((id) => LINES[ABILITIES[id].cross![0]].model === model);
/** Klassen, der kan lære evnen (Spor: Skyggen). */
export const classOfAbility = (id: AbilityId): CharacterModel => {
  const line = ABILITIES[id].line ?? ABILITIES[id].cross?.[0];
  return line ? LINES[line].model : (Object.keys(CLASS_ABILITIES) as CharacterModel[]).find((m) => CLASS_ABILITIES[m].includes(id))!;
};

/** Kan linjerne bære krydsstilen, uanset om den er fundet? */
export const crossReady = (id: AbilityId, ranks: Lines["ranks"]): boolean => !!ABILITIES[id].cross?.every((l) => ranks[l] >= CROSS_RANK);

/** Det trin, figuren har i den linje, evnen hører til (den svageste for en krydsstil); null for klassens egne evner. */
export const rankOf = (ability: AbilityDef, ranks: Lines["ranks"]): number | null =>
  ability.line ? ranks[ability.line] : ability.cross ? Math.min(...ability.cross.map((l) => ranks[l])) : null;

/** Alle evner, en klasse kan lære, uanset niveau og linjer. */
export const abilitiesOf = (model: CharacterModel): AbilityId[] => {
  const lines = linesOf(model);
  return [
    ...new Set([...CLASS_ABILITIES[model], ...lines.flatMap((l) => LINE_SHARED[l]?.id ?? []), ...lines.flatMap((l) => LINE_ABILITIES[l]), ...crossesOf(model)]),
  ];
};

/**
 * Evnerne en figur har lært på et niveau og med sine linjer, i handlingslinjens rækkefølge.
 * En figur uden gemte linjer får dem, der svarer til dens gamle specialisering.
 */
export function knownAbilities(model: CharacterModel, level: number, spec: SpecId | null = null, lines?: Lines): AbilityId[] {
  const own = linesFor(model, level, spec, lines);
  const shared = linesOf(model).flatMap((l) => (own.ranks[l] >= (LINE_SHARED[l]?.rank ?? Infinity) ? LINE_SHARED[l]!.id : []));
  return abilitiesOf(model).filter((id) => {
    const a = ABILITIES[id];
    if (a.line) return own.ranks[a.line] >= a.level;
    if (a.cross) return own.found.includes(id) && crossReady(id, own.ranks);
    return CLASS_ABILITIES[model].includes(id) ? a.level <= level : shared.includes(id);
  });
}

/**
 * Evnen, en knap bruger lige nu: står der en åbning for en stilart i kæden, afløser den knappens egen evne.
 * `open` siger, om stilartens åbning er der.
 */
export function liveAbility(id: AbilityId, known: readonly AbilityId[], open: (a: AbilityDef) => boolean): AbilityId {
  return known.findLast((k) => ABILITIES[k].on === id && open(ABILITIES[k])) ?? id;
}

/**
 * Renser en gemt eller modtaget handlingslinje: kun evner man kender og ting til forbrug, hver højst én gang,
 * præcis ACTION_BAR_SLOTS pladser. Returnerer null, hvis der intet er at rense (ingen liste).
 */
export function sanitizeBar(value: unknown, model: CharacterModel, level: number, spec: SpecId | null, lines?: Lines): Array<BarSlot | null> | null {
  if (!Array.isArray(value)) return null;
  // Kædernes stilarter har ingen egen knap.
  const known = new Set(knownAbilities(model, level, spec, lines).filter((id) => !ABILITIES[id].on));
  const seen = new Set<string>();
  return Array.from({ length: ACTION_BAR_SLOTS }, (_, i) => {
    const id: unknown = value[i];
    const ok = isAbilityId(id) ? known.has(id) : itemOfBar(id) !== null;
    if (!ok || seen.has(id as BarSlot)) return null;
    seen.add(id as BarSlot);
    return id as BarSlot;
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

/** Kast og skud med våben: de kræver plads og kan ikke bruges tættere på end MIN_RANGED_DISTANCE (6.178). Formularer tæller ikke med. */
export const isRangedAbility = (ability: AbilityDef): boolean =>
  ability.target === "enemy" && ability.scaling === "weapon" && ability.range > 4 && !ability.move;

/** Magi: det, man ikke kan, når man er gjort tavs. */
export const isMagic = (ability: AbilityDef): boolean => ability.scaling === "spell" || (!!ability.projectile && ability.projectile !== "knife");

/** Animationen for en evne, alt efter om figuren har et våben i hånden. */
export function abilityAnimation(ability: AbilityDef, armed: boolean, random: () => number = Math.random): string {
  return !armed && isMeleeAbility(ability) ? unarmedAttackAnimation(random) : ability.animation;
}
