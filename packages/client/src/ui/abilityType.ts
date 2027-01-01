import { STATUSES, isMagic, isRangedAbility, type AbilityDef } from "@onlinerpg/shared";

/** Evnens type: bestemmer farven på knappen og på seglet i evnebogen (6.178). */
export type AbilityType = "melee" | "ranged" | "magic" | "dot" | "control" | "heal" | "guard" | "boost" | "utility";

export const TYPE_NAMES: Readonly<Record<AbilityType, string>> = {
  melee: "Nærkamp",
  ranged: "Kast og skud",
  magic: "Angrebsformular",
  dot: "Gift, blødning og brand",
  control: "Kontrol og svækkelse",
  heal: "Helbredelse",
  guard: "Forsvar",
  boost: "Styrkelse",
  utility: "Andet",
};

/** Gør evnen mere direkte skade end dette (gennemsnit på niveau 1), er den først og fremmest et angreb. */
const MAINLY_DAMAGE = 15;

/** Typen regnes ud af evnens data, så en ny evne får sin farve af sig selv. */
export function abilityType(a: AbilityDef): AbilityType {
  if (a.kind === "heal") return "heal";
  const statuses = (a.apply ?? []).map((x) => ({ ...STATUSES[x.status], to: x.to }));
  const harm = statuses.filter((s) => s.harmful && s.to === "target");
  if (a.kind === "buff") {
    if (harm.length > 0 || (a.taunt && statuses.length === 0)) return "control";
    if (a.vanish || a.move || a.cleanse || statuses.some((s) => s.absorb || (s.taken ?? 1) < 1 || s.dodge)) return "guard";
    return a.track || a.conjure || a.toggle ? "utility" : "boost";
  }
  if ((a.power[0] + a.power[1]) / 2 <= MAINLY_DAMAGE) {
    if (harm.some((s) => s.tick)) return "dot";
    if (harm.some((s) => s.stun || s.fear || s.root || s.silence || (s.taken ?? 1) > 1 || (s.dealt ?? 1) < 1)) return "control";
    if (a.power[1] === 0) return "control";
  }
  return isMagic(a) ? "magic" : isRangedAbility(a) ? "ranged" : "melee";
}
