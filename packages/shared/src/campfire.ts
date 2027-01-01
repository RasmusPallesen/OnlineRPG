import { isGuard, isNeutral, naturallyHostile } from "./combat/hostility";
import type { MonsterDef } from "./combat/monsters";
import { mindOf } from "./combat/tactics";
import type { ItemId } from "./items/items";
import { RESPAWN_POINTS } from "./respawn";
import type { ZoneDef } from "./world/zones";

/**
 * Lejrbål (6.158): spillerne tænder dem med brænde, holder dem i live med mere brænde og kan genopstå ved dem.
 * Reglerne, som både serveren og klienten bruger, står her; selve bålene lever i serverens game/campfires.ts.
 */
export const FIREWOOD: ItemId = "firewood";
/** Så mange stykker brænde koster et nyt bål. */
export const CAMPFIRE_LOGS = 3;
/** Sekunder et nyt bål brænder, hvor meget et stykke brænde giver, og det højeste, det kan rumme. */
export const CAMPFIRE_START = 600;
export const CAMPFIRE_PER_LOG = 300;
export const CAMPFIRE_MAX = 1800;
/** Så længe (s) gløder det, når brændet er brugt. Så længe kan det pustes op igen. */
export const CAMPFIRE_EMBERS = 120;
/** I regn går brændet så meget hurtigere. */
export const CAMPFIRE_RAIN = 1.5;
/** Så mange slag holder bålet til, før det er trampet ud. */
export const CAMPFIRE_HITS = 6;
/** Så tæt på (m) skal man stå for at lægge brænde på eller vælge bålet. */
export const CAMPFIRE_RANGE = 4;
/** Så langt (m) skal der være til folk og porte, til hjemsten og til andre bål. */
export const CAMPFIRE_CLEAR = 6;
export const CAMPFIRE_CLEAR_STONE = 12;
export const CAMPFIRE_CLEAR_FIRE = 12;
/** Så langt (m) fra bålet genopstår man. */
export const CAMPFIRE_SPOT = 2.4;
/** Så tæt på (m) kommer de sky dyr ikke, og inden for lyset opdager de heller ikke folk. */
export const CAMPFIRE_WARY = 9;
/** Så langt væk (m, fra monstrets egen plads) lokker bålet: længere, når det er mørkt. */
export const CAMPFIRE_LURE_DAY = 20;
export const CAMPFIRE_LURE_NIGHT = 28;

/** Hvad et monster synes om ild: "drawn" går efter bålet og tramper det ud, "wary" holder sig væk, null er ligeglad. */
export type FireMood = "drawn" | "wary" | null;

export function fireMood(def: MonsterDef): FireMood {
  if (isGuard(def)) return null;
  const mind = mindOf(def);
  // Alle dyr er bange for ild, også de fredelige, og frostens ånder smelter.
  if (mind === "beast" || mind === "pack" || def.faction === "frostaanderne") return "wary";
  // Bosser og kaptajner forlader ikke deres plads for et bål.
  if (isNeutral(def) || def.elite || !naturallyHostile(def)) return null;
  return "drawn";
}

const OPEN_SKY: ReadonlySet<ZoneDef["look"]> = new Set(["outdoor", "ash", "frost", "valley", "raven"]);

/**
 * Hvorfor der ikke kan tændes et bål på stedet, eller null, hvis der kan. `others` er folk og porte, og `fires` de bål,
 * der allerede er. Mure og tage kender kun serveren.
 */
export function campfireProblem(
  zone: ZoneDef,
  at: { x: number; z: number },
  others: Iterable<{ x: number; z: number }>,
  fires: Iterable<{ x: number; z: number }>,
): string | null {
  const near = (list: Iterable<{ x: number; z: number }>, range: number) => {
    for (const o of list) if (Math.hypot(o.x - at.x, o.z - at.z) < range) return true;
    return false;
  };
  if (!OPEN_SKY.has(zone.look)) return "Her er ikke luft nok til et bål.";
  const water = zone.water?.(at.x, at.z) ?? null;
  if (water !== null && water > zone.height(at.x, at.z) - 0.05) return "Et bål kan ikke brænde i vand.";
  if ((zone.ice?.(at.x, at.z) ?? 0) > 0.3) return "Isen ville smelte under bålet.";
  if (near(others, CAMPFIRE_CLEAR)) return "Du kan ikke tænde bål så tæt på folk og porte.";
  if (near(RESPAWN_POINTS.filter((p) => p.zone === zone.id), CAMPFIRE_CLEAR_STONE)) return "Du kan ikke tænde bål så tæt på en hjemsten.";
  if (near(fires, CAMPFIRE_CLEAR_FIRE)) return "Der er allerede et bål lige her.";
  return null;
}
