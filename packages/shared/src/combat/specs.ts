import { SILVER } from "../coins";
import type { CharacterModel } from "../constants";

/** Specialiseringer: ved niveau 10 vælger man én af to veje for sin klasse. */

export type SpecId =
  | "paladin"
  | "warden"
  | "beast"
  | "bastion"
  | "assassin"
  | "marksman"
  | "battlemage"
  | "wavemage"
  | "holy"
  | "retribution";

/** Niveauet hvor man kan vælge specialisering. */
export const SPEC_LEVEL = 10;
/** Sølv for at skifte specialisering, pr. niveau (det første valg er gratis). */
export const RESPEC_COST_PER_LEVEL = 25;

/** Faste bonusser, der følger med specialiseringen. Multiplikatorer er 1 = ingen ændring. */
export interface SpecPassive {
  /** Skade fra våbenevner. */
  weapon?: number;
  /** Skade og helbredelse fra magi. */
  spell?: number;
  /** Kun helbredelse (oven i `spell`): Hellig heler mere, Straf mindre. */
  heal?: number;
  /** Max liv. */
  health?: number;
  /** Max mana (eller energi). */
  resource?: number;
  /** Ekstra rustning. */
  armor?: number;
}

export interface SpecDef {
  id: SpecId;
  model: CharacterModel;
  name: string;
  description: string;
  /** Hvad bonussen er, som tekst til vinduet. */
  passiveText: string;
  passive: SpecPassive;
}

const LIST: SpecDef[] = [
  {
    id: "paladin",
    model: "knight",
    name: "Paladin",
    description: "Hellig beskytter, der heler og værner sine makkere.",
    passiveText: "+15 % magisk kraft og +10 % liv.",
    passive: { spell: 1.15, health: 1.1 },
  },
  {
    id: "warden",
    model: "knight",
    name: "Vagtridder",
    description: "Ren tank, der tåler utroligt meget og holder fjenderne på sig.",
    passiveText: "+15 % liv og +10 rustning.",
    passive: { health: 1.15, armor: 10 },
  },
  {
    id: "beast",
    model: "barbarian",
    name: "Vilddyr",
    description: "Rasende skadesgiver, der slagter alt på sin vej.",
    passiveText: "Ingen ekstra bonus: skaden ligger i evnerne.",
    passive: {},
  },
  {
    id: "bastion",
    model: "barbarian",
    name: "Bastion",
    description: "En mur af kød og raseri, der holder fjenderne fast.",
    passiveText: "+30 % liv, men −20 % våbenskade.",
    passive: { health: 1.3, weapon: 0.8 },
  },
  {
    id: "assassin",
    model: "rogue",
    name: "Snigmorder",
    description: "Nærkampens skygge: stor åbningsskade og undvigelse.",
    passiveText: "+10 % våbenskade.",
    passive: { weapon: 1.1 },
  },
  {
    id: "marksman",
    model: "rogue",
    name: "Skytte",
    description: "Dræber på afstand med præcise skud og fælder.",
    passiveText: "+5 % våbenskade.",
    passive: { weapon: 1.05 },
  },
  {
    id: "battlemage",
    model: "mage",
    name: "Kampmagiker",
    description: "Ren skade: meteorer og eksplosioner.",
    passiveText: "+30 % magisk kraft.",
    passive: { spell: 1.3 },
  },
  {
    id: "wavemage",
    model: "mage",
    name: "Bølgemager",
    description: "Støtte: styrker makkernes våben, giver skadeskjolde og holder gruppen i gang.",
    passiveText: "+25 % mana, men −15 % magisk kraft: styrken ligger i støtten.",
    passive: { resource: 1.25, spell: 0.85 },
  },
  {
    id: "holy",
    model: "priest",
    name: "Hellig",
    description: "Helbreder gruppen med stærke, stille formularer.",
    passiveText: "+15 % magisk kraft og +15 % helbredelse.",
    passive: { spell: 1.15, heal: 1.15 },
  },
  {
    id: "retribution",
    model: "priest",
    name: "Straf",
    description: "Lysets vrede: brænder fjender og heler sig selv.",
    passiveText: "+5 % magisk kraft, men −30 % helbredelse.",
    passive: { spell: 1.05, heal: 0.7 },
  },
];

export const SPECS: Readonly<Record<SpecId, SpecDef>> = Object.fromEntries(LIST.map((s) => [s.id, s])) as Record<
  SpecId,
  SpecDef
>;

export function isSpecId(value: unknown): value is SpecId {
  return typeof value === "string" && Object.hasOwn(SPECS, value);
}

/** De to specialiseringer en klasse kan vælge. */
export function specsFor(model: CharacterModel): SpecDef[] {
  return LIST.filter((s) => s.model === model);
}

/** Gør en gemt eller modtaget værdi til en gyldig specialisering for klassen (ellers null). */
export function sanitizeSpec(value: unknown, model: CharacterModel, level: number): SpecId | null {
  return isSpecId(value) && SPECS[value].model === model && level >= SPEC_LEVEL ? value : null;
}

/** Hvad det koster (kobber) at skifte til en anden specialisering. Det første valg er gratis. */
export function respecCost(level: number, current: SpecId | null): number {
  return current ? level * RESPEC_COST_PER_LEVEL * SILVER : 0;
}
