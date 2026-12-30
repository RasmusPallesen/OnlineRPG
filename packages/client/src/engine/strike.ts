import type { AbilityDef } from "@onlinerpg/shared";

/**
 * Hvornår slaget falder i hver bevægelse (6.149). Tiderne er målt på klippene: der, hvor våbnets
 * spids er hurtigst og længst fremme. Skadetal, lyd, gnister og stød venter på netop det øjeblik.
 */
interface Timing {
  /** Sekunder inde i klippet, hvor slaget falder. */
  contact: number;
  /** Klippet begynder her (nogle har et helt slag før det, vi bruger). */
  from?: number;
}

const TIMING: Readonly<Record<string, Timing>> = {
  Sword_Regular_A: { contact: 0.24 },
  Sword_Regular_B: { contact: 0.26 },
  Sword_Regular_C: { contact: 0.67, from: 0.42 },
  Sword_Attack: { contact: 0.43 },
  Punch_Jab: { contact: 0.19 },
  Punch_Cross: { contact: 0.26 },
  Melee_Hook: { contact: 0.25 },
  OverhandThrow: { contact: 0.38 },
  Spell_Simple_Shoot: { contact: 0.12 },
  OrcWarrior_Chop: { contact: 0.33 },
  OrcWarrior_Cleave: { contact: 0.33 },
  OrcScout_Shoot: { contact: 0.28 },
  OrcScout_Slash: { contact: 0.27 },
  OrcShaman_Cast: { contact: 0.31 },
  OrcShaman_Raise: { contact: 0.85 },
  Human_Bow: { contact: 0.38, from: 0.1 },
  Human_Crossbow: { contact: 0.33, from: 0.1 },
  Human_Whirl: { contact: 0.5 },
  Human_ShieldBash: { contact: 0.28 },
  Human_Leap: { contact: 0.48 },
  Human_CastAttack: { contact: 0.58, from: 0.15 },
  Human_CastControl: { contact: 0.52, from: 0.12 },
  Human_CastWard: { contact: 0.68, from: 0.15 },
};

/** Fødderne laver selv arbejdet i disse klip, så de bruger hele kroppen, også mens man løber. */
export const WHOLE_BODY: ReadonlySet<string> = new Set(["Human_Whirl", "Human_Leap"]);

/** Et slag må højst være så længe (s) om at falde; langsommere klip sættes op i fart, så spillet stadig svarer med det samme. */
export const MAX_CONTACT = 0.4;
/** Ventetiden for figurer med egne klip (dyrene) og andre bevægelser, vi ikke har målt. */
export const DEFAULT_CONTACT = 0.25;

export interface Strike {
  /** Hvor i klippet bevægelsen begynder. */
  from: number;
  /** Sekunder fra bevægelsen begynder, til slaget falder. */
  contact: number;
  /** Klippets fart. */
  rate: number;
}

export function strikeTiming(clip: string, duration: number): Strike {
  const t = TIMING[clip];
  if (!t) return { from: 0, contact: Math.min(DEFAULT_CONTACT, duration), rate: 1 };
  const from = t.from ?? 0;
  const raw = Math.min(t.contact, duration) - from;
  const rate = Math.max(1, raw / MAX_CONTACT);
  return { from, contact: raw / rate, rate };
}

/** Så lang tid tager selve hugget i et varslet angreb, efter våbnet er løftet. */
const SWING_S = 0.2;

/**
 * Klippets tid i et varslet angreb: våbnet løftes hurtigt, holdes (med en lille bevægelse, så figuren
 * ikke ser frossen ud) og hugges ned, så slaget falder præcis `windup` sekunder inde.
 */
export function windupTime(strike: Strike, windup: number, elapsed: number): number {
  const contact = strike.from + strike.contact * strike.rate;
  const raised = strike.from + (contact - strike.from) * 0.5;
  if (elapsed >= windup) return contact + (elapsed - windup);
  const swing = Math.min(SWING_S, windup / 3);
  if (elapsed >= windup - swing) return raised + ((contact - raised) * (elapsed - (windup - swing))) / swing;
  const lift = Math.min(0.45, windup / 3);
  if (elapsed < lift) return strike.from + (raised - strike.from) * Math.sin(((elapsed / lift) * Math.PI) / 2);
  return raised + Math.sin((elapsed - lift) * 9) * 0.012;
}

/**
 * Klippets tid, når en figur uden sit eget klip vakler: det korte ryk løber hurtigt frem til sit yderpunkt, hænger dér
 * med en rystelse og slipper først til sidst.
 */
export function dazeTime(clip: number, seconds: number, elapsed: number): number {
  const peak = clip * 0.4;
  const snap = Math.min(0.1, seconds / 5);
  const back = seconds * 0.35;
  if (elapsed < snap) return (peak * elapsed) / snap;
  if (elapsed < seconds - back) return peak + Math.sin((elapsed - snap) * 14) * clip * 0.035;
  return Math.min(clip, peak + ((clip - peak) * (elapsed - (seconds - back))) / back);
}

/** Hvad figuren har i hænderne (modelnavne). */
export interface Held {
  mainHand: string;
  offHand: string;
}

/**
 * Den egne bevægelse (human/clips.ts) til en af spillets animationer, eller null, når det fælles
 * biblioteks er god nok. Kun figurer med eget udseende har dem.
 */
export function ownClip(animation: string, held: Held, ability?: AbilityDef): string | null {
  if (ability?.move === "leap") return "Human_Leap";
  if (/^shield_(bash|slam)$/.test(ability?.id ?? "") && held.offHand.includes("shield")) return "Human_ShieldBash";
  if (animation.endsWith("_Spin") || ability?.id === "fan_of_knives") return "Human_Whirl";
  if (animation.includes("Ranged")) return held.mainHand.includes("crossbow") ? "Human_Crossbow" : held.mainHand.includes("bow") ? "Human_Bow" : null;
  if (animation.startsWith("Spellcast")) {
    const atEnemy = ability ? ability.target === "enemy" : animation === "Spellcast_Shoot";
    if (!atEnemy) return "Human_CastWard";
    return ability?.kind === "buff" ? "Human_CastControl" : "Human_CastAttack";
  }
  return null;
}

export type Weight = "light" | "heavy" | "kill";

/** Så stor en del af målets liv skal et slag tage, før det er tungt. */
export const HEAVY_SHARE = 0.12;

/** Hvor hårdt et slag er for den, det rammer. */
export function weightOf(hit: { amount: number; maxHp: number; kill?: boolean; heavy?: boolean }): Weight {
  if (hit.kill) return "kill";
  return hit.heavy || hit.amount >= hit.maxHp * HEAVY_SHARE ? "heavy" : "light";
}

/** Hvor længe (s) begge figurer fryser, når slaget falder. */
export const HIT_STOP: Readonly<Record<Weight, number>> = { light: 0.05, heavy: 0.09, kill: 0.12 };
/** Hvor meget kameraet får (0-1, før spillerens egen indstilling). */
export const SHAKE: Readonly<Record<Weight, number>> = { light: 0.18, heavy: 0.5, kill: 0.6 };
