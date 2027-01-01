import { ABILITIES, LINE_ABILITIES, STATUSES, crossesOf, linesOf, type AbilityDef, type AbilityId, type CharacterModel, type LineId } from "@onlinerpg/shared";
import { abilityType, type AbilityType } from "./abilityType";

export interface SpellFilter {
  /** Søgetekst; matcher navn og beskrivelse uden hensyn til store og små bogstaver. */
  text: string;
  /** Kun denne type (farven); null = alle. */
  type: AbilityType | null;
}

export const DEFAULT_SPELL_FILTER: SpellFilter = { text: "", type: null };

export function matches(id: AbilityId, f: SpellFilter): boolean {
  const a = ABILITIES[id];
  const q = f.text.trim().toLocaleLowerCase("da");
  return (!f.type || abilityType(a) === f.type) && (!q || a.name.toLocaleLowerCase("da").includes(q) || a.description.toLocaleLowerCase("da").includes(q));
}

/** Den evne, en anden følger op på, hvis den gør det. */
export function parentOf(a: AbilityDef): AbilityId | null {
  for (const o of a.opening ?? []) {
    if (o.kind === "chain") return o.after;
    if (o.kind === "after") return o.ability;
  }
  return null;
}

/**
 * Lægger evnerne i kæder: en opfølgning står lige efter den, den følger op på, og resten kommer efter trin. En
 * opfølgning, hvis forgænger står et andet sted i bogen, begynder sin egen kæde.
 */
export function chainsOf(ids: readonly AbilityId[]): AbilityId[][] {
  const sorted = [...ids].sort((x, y) => ABILITIES[x].level - ABILITIES[y].level || ABILITIES[x].name.localeCompare(ABILITIES[y].name, "da"));
  const chains: AbilityId[][] = [];
  const waiting = sorted.filter((id) => {
    const parent = parentOf(ABILITIES[id]);
    if (parent && sorted.includes(parent)) return true;
    chains.push([id]);
    return false;
  });
  // Trinnene stiger gennem en kæde, så hver finder sin forgænger, når den kommer til.
  for (const id of waiting) {
    const parent = parentOf(ABILITIES[id])!;
    const chain = chains.find((c) => c.at(-1) === parent);
    if (chain) chain.push(id);
    else chains.push([id]);
  }
  return chains;
}

/** Det, en evne åbner for: dens opfølgninger og dem, der bruger det mærke, den sætter på målet. */
export function opensFor(id: AbilityId, model: CharacterModel): AbilityId[] {
  const a = ABILITIES[id];
  const marks = new Set((a.apply ?? []).flatMap((x) => (x.to === "target" && STATUSES[x.status].mark ? [STATUSES[x.status].mark] : [])));
  return [...linesOf(model).flatMap((l) => LINE_ABILITIES[l]), ...crossesOf(model)].filter(
    (other) => other !== id && (parentOf(ABILITIES[other]) === id || ABILITIES[other].opening?.some((o) => o.kind === "mark" && marks.has(o.mark))),
  );
}

export interface SpellSection {
  key: "class" | "cross" | LineId;
  ids: readonly AbilityId[];
}

/** Bogens afsnit: klassens egne evner, de fire linjer og krydsstilene. Delte evner (Spor) står under klassen. */
export function sectionsOf(model: CharacterModel, known: readonly AbilityId[]): SpellSection[] {
  const own = known.filter((id) => !ABILITIES[id].line && !ABILITIES[id].cross);
  return [
    { key: "class", ids: own },
    ...linesOf(model).map((l) => ({ key: l, ids: LINE_ABILITIES[l] })),
    { key: "cross", ids: crossesOf(model) },
  ];
}
