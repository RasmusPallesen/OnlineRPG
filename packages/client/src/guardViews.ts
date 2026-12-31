import { NPCS, NPC_LOOKS, TOWNSFOLK, isGoblin, mayAttackGuard, monsterModelFor, type CharacterModel, type MonsterDef, type Season } from "@onlinerpg/shared";
import { CharacterView } from "./engine/CharacterView";
import { folkLook } from "./folkLooks";

/**
 * Vagterne på klienten (6.146): figurer fra serveren (som monstrene), der ligner den NPC eller den af byens folk, de er.
 */
const FOLK_PREFIX = "folk:";

/** Personens id blandt byens folk, hvis vagten er en af dem. */
export const folkOfGuard = (npc: string): string | null => (npc.startsWith(FOLK_PREFIX) ? npc.slice(FOLK_PREFIX.length) : null);

const personOf = (npc: string) => NPCS[npc] ?? TOWNSFOLK.find((f) => f.id === folkOfGuard(npc));

export const guardName = (npc: string, def: MonsterDef): string => personOf(npc)?.name ?? def.name;

/** Støvler til dem med eget ansigt; resten af tøjet kommer fra serveren. */
export const guardFeet = (npc: string): string => (NPC_LOOKS[npc] ? "walking_boots" : "");

export function guardView(id: string, npc: string, def: MonsterDef, level: number, season: Season): CharacterView {
  const own = NPCS[npc];
  const folk = own ? undefined : TOWNSFOLK.find((f) => f.id === folkOfGuard(npc));
  const look = folk && folkLook(folk, season);
  // Gobliner og orker (6.160) er vagter med deres egen monstermodel og ikke mennesker i tøj.
  if (own && def.model && !def.model.startsWith("human_"))
    return new CharacterView({ id, name: own.name, level, kind: { type: "monster", kind: def.kind, model: isGoblin(def) ? monsterModelFor(def, npc) : undefined }, npcTitle: own.title, guard: true });
  const model: CharacterModel = own?.model ?? "knight";
  return new CharacterView({
    id,
    name: guardName(npc, def),
    level,
    kind: { type: "player", model, appearance: look?.appearance ?? NPC_LOOKS[npc] },
    npcTitle: own?.title ?? folk?.title ?? "Vagt",
    guard: true,
    ...(look && { folk: { gear: look.gear, scale: 1 } }),
  });
}

/**
 * Kan man angribe den? NPC-vagter kun, når deres fraktion er ens fjende (eller de allerede har fat i en);
 * serveren har samme regel.
 */
export const guardIsFoe = (standing: number, target: string, me: string | undefined): boolean => mayAttackGuard(standing) || (!!me && target === me);
