import { ABILITIES, type AbilityDef, type AbilityId } from "@onlinerpg/shared";

export type SpellKind = AbilityDef["kind"];
export type SpellSort = "level" | "name" | "kind";

export interface SpellFilter {
  /** Søgetekst; matcher navn og beskrivelse uden hensyn til store og små bogstaver. */
  text: string;
  /** Kun disse slags; null = alle. */
  kind: SpellKind | null;
  sort: SpellSort;
}

export const DEFAULT_SPELL_FILTER: SpellFilter = { text: "", kind: null, sort: "level" };

/** Rækkefølgen for "Type": skade, helbredelse, støtte. */
const KIND_ORDER: Record<SpellKind, number> = { damage: 0, heal: 1, buff: 2 };

const byName = (a: AbilityDef, b: AbilityDef) => a.name.localeCompare(b.name, "da");

/** Filtrerer og sorterer evnebogens liste. Lige niveau eller type sorteres efter navn. */
export function filterSpells(ids: readonly AbilityId[], f: SpellFilter): AbilityId[] {
  const q = f.text.trim().toLocaleLowerCase("da");
  const defs = ids
    .map((id) => ABILITIES[id])
    .filter((a) => (f.kind ? a.kind === f.kind : true))
    .filter((a) => !q || a.name.toLocaleLowerCase("da").includes(q) || a.description.toLocaleLowerCase("da").includes(q));
  const compare =
    f.sort === "name"
      ? byName
      : f.sort === "kind"
        ? (a: AbilityDef, b: AbilityDef) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.level - b.level || byName(a, b)
        : (a: AbilityDef, b: AbilityDef) => a.level - b.level || byName(a, b);
  return defs.sort(compare).map((a) => a.id);
}
