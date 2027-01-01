import {
  ABILITIES,
  LINES,
  knownAbilities,
  lineTitle,
  type AbilityDef,
  type AbilityId,
  type LineRanks,
  type Lines,
  type StatusMark,
  type StyleOpening,
} from "@onlinerpg/shared";
import type { GameUiState } from "./store";

/** Linjerne, der gælder for en selv lige nu: dem, man prøver hos træneren, ellers ens egne (6.177). */
export function activeLines(s: Pick<GameUiState, "skills" | "trial">): Lines | undefined {
  const own = s.skills?.lines;
  return s.trial ? { ranks: s.trial, found: own?.found ?? [] } : own;
}

/** Evnerne, man kan lige nu. */
export const myAbilities = (s: Pick<GameUiState, "self" | "skills" | "trial">): AbilityId[] =>
  s.self ? knownAbilities(s.self.model, s.self.level, null, activeLines(s)) : [];

/** Titlen efter niveauet: det, linjerne gør en til. */
export const pathName = (ranks: LineRanks | undefined): string => (ranks ? lineTitle(ranks) : "");

/** Hvor en evne hører hjemme, fx "niveau 5" eller "Klinger · trin 14". */
export function originText(a: AbilityDef): string {
  if (a.cross) return `krydsstil · ${a.cross.map((l) => LINES[l].name).join(" + ")} · trin ${a.level} i begge`;
  if (a.line) return `${LINES[a.line].name} · trin ${a.level}`;
  return `niveau ${a.level}`;
}

/** Mærkerne på et mål, hvem i gruppen der end har sat dem (6.187). */
export const MARK_TEXT: Readonly<Record<StatusMark, string>> = {
  fire: "brænder",
  frost: "er kølet ned",
  bleed: "bløder",
  daze: "er ude af balance",
  rune: "bærer en rune",
  light: "er mærket af lyset",
};

const requirement = (o: StyleOpening): string => {
  switch (o.kind) {
    case "chain": return `lige efter ${ABILITIES[o.after].name}`;
    case "thrown": return "lige efter et kast eller skud, der ramte";
    case "venom": return "mod et forgiftet mål";
    case "reaction": return "lige efter du har undveget, pareret eller blokeret";
    case "side": return "fra siden eller bagfra";
    case "behind": return "bagfra";
    case "aside": return "mod en fjende, der ikke kæmper mod dig";
    case "mark": return `mod et mål, der ${MARK_TEXT[o.mark]}`;
    case "after": return `lige efter ${ABILITIES[o.ability].name}`;
    case "mended": return "lige efter du har helet nogen";
    case "wounded": return `på en makker under ${Math.round(o.below * 100)} % liv`;
    case "hurt": return `når du selv har under ${Math.round(o.below * 100)} % liv`;
  }
};
/** Det, en stilart kræver, fx "bagfra og mod et forgiftet mål"; tom uden krav. */
export const openingText = (a: AbilityDef): string => (a.opening ?? []).map(requirement).join(" og ");
