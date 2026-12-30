import type { AbilityDef } from "./abilities";
import { ITEMS } from "../items/items";

/**
 * Stagger (6.157): et tungt slag, der får den ramte til at vakle et øjeblik. Han kan intet imens, og det, han var i
 * gang med, bliver afbrudt. Hvert mål har sin egen pause bagefter, uanset hvem der slår, så ingen kan holdes fast.
 */
export const STAGGER_SECONDS = 1;
/** Elitefjender er tungere at rokke. */
export const STAGGER_ELITE_SECONDS = 0.6;
/** Så længe (s) efter er målet fodfast: ingen kan få det til at vakle igen. Tiden løber også efter en bedøvelse. */
export const STAGGER_REST_SECONDS = 8;
/** Så længe (s) efter kan monstrene heller ikke bedøve, rodfæste eller forstumme spilleren. */
export const STAGGER_CONTROL_REST_SECONDS = 4;
/** Så meget af en boss' knæk-bjælke tager et slag, der ellers fik ham til at vakle. */
export const STAGGER_POISE = 0.1;

/** Chancen pr. nærkampsslag, når det ikke er et slag, der altid gør det. */
const LIGHT = 0.08;
const TWO_HANDED = 0.2;
/** I ryggen er man dobbelt så let at vælte. */
const BEHIND = 2;
/** Monstre: kun de tunge, altså elitefjender og dem med tohåndsvåben. */
const MONSTER = 0.1;

/** Spillerens slag med `mainHand`; `ability` er null ved et automatisk slag. */
export function staggerChance(mainHand: string, ability: AbilityDef | null, behind: boolean): number {
  if (ability?.stagger) return 1;
  // En evne, der selv bedøver, skal ikke også få målet til at vakle.
  if (!mainHand || ability?.apply?.some((a) => a.status === "stunned")) return 0;
  return (ITEMS[mainHand]?.twoHanded ? TWO_HANDED : LIGHT) * (behind ? BEHIND : 1);
}

/** Et monsters almindelige slag i nærkamp. */
export function monsterStaggerChance(mainHand: string, elite: boolean, behind: boolean): number {
  return elite || ITEMS[mainHand]?.twoHanded ? MONSTER * (behind ? BEHIND : 1) : 0;
}
