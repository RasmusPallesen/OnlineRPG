import type { Locomotion } from "@onlinerpg/shared";

/**
 * Firbenede dyr (frostbjørnen) har deres eget skelet og deres egne klip, indbygget i selve glb-filen
 * (scripts/blender/build_bear.py). Her står kontrakten mellem Blender og klienten.
 */

/** Klippene, modellen skal indeholde (præcise navne). */
export const QUADRUPED_CLIPS = ["Idle", "Walk", "Run", "Attack", "Hit", "Death"] as const;

/** Hvilket klip hver bevægelsestilstand afspiller. Et dyr har ingen sidelæns gang eller hop: det går eller løber. */
export const QUADRUPED_CLIP_FOR: Record<Locomotion, string> = {
  idle: "Idle",
  walk: "Walk",
  run: "Run",
  back: "Walk",
  strafeLeft: "Walk",
  strafeRight: "Walk",
  jump: "Run",
  fall: "Run",
};

/** Navne på klip fra `required`, der mangler i en model (tom liste = alt er på plads). */
export function missingClips(required: readonly string[], names: Iterable<string>): string[] {
  const have = new Set(names);
  return required.filter((c) => !have.has(c));
}
