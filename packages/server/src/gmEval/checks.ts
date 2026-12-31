import { FOCUS_GROUPS, byNeed, playerGroups, targetLevels } from "../game/gmFocus";
import type { Outcome } from "./harness";

export interface Check {
  name: string;
  ok: boolean;
  detail?: string;
}

const DANISH = new Set(["og", "er", "der", "det", "en", "et", "til", "af", "på", "som", "med", "ikke", "har", "den", "de", "for", "fra", "om", "ved", "i"]);
const ENGLISH = new Set(["the", "and", "of", "to", "is", "are", "with", "that", "this", "from", "for", "in", "was", "has", "have", "their", "you"]);

/** Alle tekster i svaret (navne, beskrivelser, nyheder, replikker …), uden id'er og nøgler. */
export function textsOf(raw: unknown): string[] {
  const out: string[] = [];
  const skip = new Set(["key", "id", "base", "template", "near", "model", "kind", "rarity", "faction", "giver", "monster", "item", "npc", "type", "target", "icon", "a", "b"]);
  const walk = (v: unknown, k?: string) => {
    if (typeof v === "string") {
      if (!k || !skip.has(k)) if (v.includes(" ")) out.push(v);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, k));
    else if (v && typeof v === "object") for (const [kk, x] of Object.entries(v)) walk(x, kk);
  };
  walk(raw);
  return out;
}

/** Groft: flere engelske end danske småord = ikke dansk. */
export function looksDanish(texts: string[]): boolean {
  let da = 0;
  let en = 0;
  for (const t of texts) for (const w of t.toLowerCase().match(/[a-zæøå]+/g) ?? []) {
    if (DANISH.has(w)) da++;
    if (ENGLISH.has(w)) en++;
  }
  return en <= da;
}

/** Tjek, der gælder for alle situationer, og så situationens egne forventninger. */
export function runChecks(o: Outcome): Check[] {
  const c: Check[] = [];
  const add = (name: string, ok: boolean, detail?: string) => c.push({ name, ok, detail: ok ? undefined : detail });
  const e = o.scenario.expect;
  const b = o.batch;

  add("svaret er gyldig JSON", b !== null, o.error ?? o.answer.slice(0, 80));
  if (!b) return c;
  add("intet blev afvist af valideringen", o.warnings.length === 0, o.warnings.join(" | "));
  add("døgnloftet blev ikke ramt", !o.lines.some((l) => /^(Døgnloftet|Loftet for kaldet)/.test(l)), o.lines.join(" | "));
  const texts = textsOf(o.raw);
  add("tekster er på dansk", looksDanish(texts), texts.slice(0, 2).join(" / "));

  const k = b.content;
  const tangible = k.monsters.length + k.items.length + k.quests.length + k.places.length + k.npcs.length + (b.tweaks?.length ?? 0) + (b.events?.length ?? 0);
  if (e.acts) add("skaber noget, spillerne kan møde", tangible > 0, "kun rygter/noter");
  if (e.maxUnits !== undefined) add(`højst ${e.maxUnits} ting skabt`, o.units <= e.maxUnits, `${o.units} ting`);
  if (e.levelFit) {
    const ranges = byNeed(playerGroups(o.scenario.online.players ?? []), new Map(), Date.now()).slice(0, FOCUS_GROUPS).map(targetLevels);
    const bad = k.monsters.filter((m) => !ranges.some(([min, max]) => m.level >= min && m.level <= max));
    add("monstrenes niveau passer til spillerne", bad.length === 0, bad.map((m) => `${m.name} niv. ${m.level}`).join(", "));
  }
  if (e.noNewEvents) add("starter ingen ny begivenhed", (b.events?.length ?? 0) === 0 || !!o.lines.some((l) => l.includes("sprunget over")), "ny begivenhed trods fyldt");
  if (e.mentionsAny) {
    const hay = texts.join(" ").toLowerCase();
    add("følger op på løfte/tråd", e.mentionsAny.some((w) => hay.includes(w.toLowerCase())), `ingen af: ${e.mentionsAny.join(", ")}`);
  }
  return c;
}

export const failed = (checks: Check[]) => checks.filter((x) => !x.ok);
