import type { CharacterModel } from "../constants";

/**
 * De gamle specialiseringer: på niveau 10 valgte man én af to veje. Siden 6.187 træner alle klasser linjer (lines.ts),
 * og vejen læses kun for at give en figur fra før den linje, der har de samme evner (SPEC_LINE).
 */
const SPEC_MODEL = {
  paladin: "knight",
  warden: "knight",
  beast: "barbarian",
  bastion: "barbarian",
  assassin: "rogue",
  marksman: "rogue",
  battlemage: "mage",
  wavemage: "mage",
  holy: "priest",
  retribution: "priest",
} as const satisfies Record<string, CharacterModel>;

export type SpecId = keyof typeof SPEC_MODEL;

/** Niveauet, hvor man kunne vælge specialisering. */
export const SPEC_LEVEL = 10;

/** Gør en gemt værdi til en gyldig specialisering for klassen (ellers null). */
export function sanitizeSpec(value: unknown, model: CharacterModel, level: number): SpecId | null {
  return typeof value === "string" && Object.hasOwn(SPEC_MODEL, value) && SPEC_MODEL[value as SpecId] === model && level >= SPEC_LEVEL ? (value as SpecId) : null;
}
