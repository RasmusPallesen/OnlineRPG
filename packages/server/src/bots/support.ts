import { CLASSES, STATUSES, decodeStatuses, type AbilityDef, type CharacterModel, type PlayerState } from "@onlinerpg/shared";
import { distance } from "./world";

export interface Friend {
  id: string;
  p: PlayerState;
  /** I samme gruppe (eller botten selv)? Velsignelserne når kun gruppen. */
  group: boolean;
}

/** En velsignelse, der varer mindst så længe (s), gives også mellem kampene. */
const LASTING = 60;

const has = (p: PlayerState, status: string) => decodeStatuses(p.statuses).some((s) => s.id === status);
const share = (p: PlayerState) => p.hp / Math.max(1, p.maxHp);

/**
 * Den hjælp, der er mest brug for lige nu, blandt de evner, botten kan bruge: helbredelse, rensning, skjold om en i kamp,
 * kraft til den udmattede og (i ro) velsignelser til gruppen. Gælder alle i nærheden, også rigtige spillere.
 */
export function nextHelp(self: Friend, others: readonly Friend[], ready: readonly AbilityDef[], calm: boolean): { ability: AbilityDef; target: string } | null {
  const near = (a: AbilityDef) => others.filter((f) => !f.p.dead && !f.p.invisible && distance(f.p, self.p) <= a.range).sort((a, b) => share(a.p) - share(b.p));
  const best = (list: AbilityDef[]) => [...list].sort((a, b) => b.power[1] - a.power[1]);
  const ally = ready.filter((a) => a.target === "ally");

  for (const a of best(ally.filter((a) => a.kind === "heal"))) {
    const gives = a.apply?.[0]?.status;
    const hurt = near(a).find((f) => share(f.p) < (calm ? 0.75 : 0.6) && !(gives && has(f.p, gives)));
    if (hurt) return { ability: a, target: hurt.id };
  }
  for (const a of ally.filter((a) => a.cleanse)) {
    const sick = near(a).find((f) => decodeStatuses(f.p.statuses).some((s) => STATUSES[s.id]?.harmful));
    if (sick) return { ability: a, target: sick.id };
  }
  for (const a of ally.filter((a) => a.kind === "buff" && !a.cleanse && !a.restore)) {
    const gives = a.apply?.find((s) => s.to === "target")?.status;
    // Hast er spildt på en, der står og slås.
    if (!gives || STATUSES[gives].speed) continue;
    const fighting = near(a).find((f) => f.p.auto !== "" && share(f.p) < 0.85 && !has(f.p, gives));
    if (fighting) return { ability: a, target: fighting.id };
  }
  for (const a of ally.filter((a) => a.restore)) {
    const tired = near(a).find((f) => CLASSES[f.p.model as CharacterModel]?.resource !== "rage" && f.p.resource < f.p.maxResource * 0.35);
    if (tired) return { ability: a, target: tired.id };
  }
  if (calm && self.p.resource > self.p.maxResource * 0.5)
    for (const a of ready.filter((a) => a.kind === "buff" && a.target === "area")) {
      const gives = a.apply?.find((s) => s.to === "group" && (s.duration ?? STATUSES[s.status].duration) >= LASTING)?.status;
      if (!gives) continue;
      const without = [self, ...others.filter((f) => f.group && !f.p.dead && distance(f.p, self.p) <= (a.radius ?? 30))].filter((f) => !has(f.p, gives));
      if (without.length > 0) return { ability: a, target: without.at(-1)!.id };
    }
  return null;
}
