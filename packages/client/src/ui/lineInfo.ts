import {
  ABILITIES,
  LINES,
  SPECS,
  isSpecId,
  knownAbilities,
  lineTitle,
  type AbilityDef,
  type AbilityId,
  type LineRanks,
  type Lines,
  type StyleOpening,
} from "@onlinerpg/shared";
import type { GameUiState } from "./store";

/** Linjerne, der gælder for en selv lige nu: dem, man prøver hos træneren, ellers ens egne (6.176). */
export function activeLines(s: Pick<GameUiState, "skills" | "trial">): Lines | undefined {
  const own = s.skills?.lines;
  return s.trial ? { ranks: s.trial, found: own?.found ?? [] } : own;
}

/** Evnerne, man kan lige nu. */
export const myAbilities = (s: Pick<GameUiState, "self" | "skills" | "trial">): AbilityId[] =>
  s.self ? knownAbilities(s.self.model, s.self.level, isSpecId(s.self.spec) ? s.self.spec : null, activeLines(s)) : [];

/** Vejen eller titlen efter niveauet: specialiseringen, eller det, Skyggens linjer gør en til. */
export const pathName = (spec: string, ranks: LineRanks | undefined): string => (isSpecId(spec) ? SPECS[spec].name : ranks ? lineTitle(ranks) : "");

/** Hvor en evne hører hjemme, fx "Snigmorder · niveau 12" eller "Klinger · trin 14". */
export function originText(a: AbilityDef): string {
  if (a.cross) return `krydsstil · ${a.cross.map((l) => LINES[l].name).join(" + ")} · trin ${a.level} i begge`;
  if (a.line) return `${LINES[a.line].name} · trin ${a.level}`;
  return `${a.spec ? `${SPECS[a.spec].name} · ` : ""}niveau ${a.level}`;
}

const requirement = (o: StyleOpening): string => {
  switch (o.kind) {
    case "chain": return `lige efter ${ABILITIES[o.after].name}`;
    case "thrown": return "lige efter et kast eller skud, der ramte";
    case "venom": return "mod et forgiftet mål";
    case "reaction": return "lige efter du har undveget eller pareret";
    case "side": return "fra siden eller bagfra";
    case "behind": return "bagfra";
    case "aside": return "mod en fjende, der ikke kæmper mod dig";
  }
};
/** Det, en stilart kræver, fx "bagfra og mod et forgiftet mål"; tom uden krav. */
export const openingText = (a: AbilityDef): string => (a.opening ?? []).map(requirement).join(" og ");
