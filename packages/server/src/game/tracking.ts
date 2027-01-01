import {
  TRACK_AGAIN_SECONDS,
  TRACK_HUNT_XP,
  TRACK_MAX_XP,
  canRead,
  canTrack,
  directionTo,
  learnKind,
  skillCap,
  skillValue,
  trackXp,
  trackingRange,
  trainSkill,
} from "@onlinerpg/shared";
import type { MonsterEntity } from "./MonsterEntity";
import type { PlayerEntity } from "./PlayerEntity";

/**
 * Sporing (6.159): evnen Spor læser sporene omkring figuren og træner færdigheden. Selve kortet tegner
 * klienten ud fra færdigheden; her afgøres kun, hvor god man bliver. Returnerer linjerne til chatten.
 */
export function readTracks(player: PlayerEntity, monsters: Iterable<MonsterEntity>, time: number): string[] {
  const skill = player.skills.tracking;
  const value = skillValue(skill.xp);
  const range = trackingRange(value, true);
  const me = player.body.state;
  const found: Array<{ m: MonsterEntity; d: number }> = [];
  for (const m of monsters) {
    if (!m.alive || m.hidden || m.npcName || m.def.traits?.sparring) continue;
    const d = Math.hypot(m.body.state.x - me.x, m.body.state.z - me.z);
    if (d <= range) found.push({ m, d });
  }
  if (found.length === 0) return [`Du finder ingen friske spor inden for ${range} meter.`];
  found.sort((a, b) => a.d - b.d);

  // De spor, man har læst for nylig, lærer én ingenting.
  for (const [id, at] of player.tracked) if (time - at >= TRACK_AGAIN_SECONDS) player.tracked.delete(id);
  let xp = 0;
  const fresh: string[] = [];
  for (const { m } of found) {
    if (player.tracked.has(m.id)) continue;
    // Resten gemmes til næste gang, når man har lært nok for denne.
    if (xp >= TRACK_MAX_XP) break;
    player.tracked.set(m.id, time);
    xp += trackXp(m.def, player.state.level, skill.seen);
    if (learnKind(skill, m.def.kind)) fresh.push(m.def.name);
  }

  const lines = [summary(found, me, value)];
  if (fresh.length > 0 && canRead(value, "kind")) lines.push(`Nye spor, du vil kende igen: ${fresh.join(", ")}.`);
  lines.push(...train(player, Math.min(xp, TRACK_MAX_XP)));
  return lines;
}

/** Et bytte, man selv har læst sporene af, er nedlagt: det lærer også noget. */
export function huntedDown(player: PlayerEntity, monster: MonsterEntity): string[] {
  if (!player.tracked.delete(monster.id) || !canTrack(player.model, player.state.level, player.spec, player.lines)) return [];
  if (trackXp(monster.def, player.state.level, player.skills.tracking.seen) === 0) return [];
  return train(player, TRACK_HUNT_XP);
}

function train(player: PlayerEntity, xp: number): string[] {
  if (xp <= 0) return [];
  const skill = player.skills.tracking;
  const { level } = player.state;
  const before = skill.xp;
  const risen = trainSkill(skill, xp, level);
  if (risen !== null) return [`Din sporing er steget til ${risen}.`];
  return skill.xp === before ? [`Du kan ikke lære mere om sporing på dit niveau (${skillCap(level)}).`] : [];
}

/** De nærmeste spor med retning og afstand; navn og niveau kun, hvis man er god nok til at læse dem. */
function summary(found: ReadonlyArray<{ m: MonsterEntity; d: number }>, me: { x: number; z: number }, value: number): string {
  const names = canRead(value, "kind");
  const levels = canRead(value, "strength");
  const groups: Array<{ name: string; level: number; n: number; m: MonsterEntity; d: number }> = [];
  for (const { m, d } of found) {
    const name = names ? m.def.name : "Ukendt spor";
    const same = groups.find((g) => g.name === name && (!levels || g.level === m.state.level));
    if (same) same.n++;
    else groups.push({ name, level: m.state.level, n: 1, m, d });
  }
  const text = groups
    .slice(0, 3)
    .map((g) => `${g.name}${levels ? ` (niveau ${g.level})` : ""}${g.n > 1 ? ` x ${g.n}` : ""}, nærmest ${Math.max(5, Math.round(g.d / 5) * 5)} m mod ${directionTo(me, g.m.body.state)}`)
    .join("; ");
  return `Du læser sporene: ${text}${groups.length > 3 ? "; og flere andre" : ""}.`;
}
