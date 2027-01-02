import type { MonsterDef } from "@onlinerpg/shared";

/**
 * Hvilken stemme et monster har. Den findes ud fra monstrets id og model, så et nyt monster i databasen får lyd uden
 * ny kode. Rammer navnet intet mønster, bruges en dyrestemme eller en menneskestemme.
 */
export type VoiceFamily = "skeleton" | "zombie" | "human" | "vampire" | "ghost" | "wolf" | "bear" | "elk" | "boar" | "bat" | "rat" | "hare" | "spider" | "stone" | "slime";
/** Det, målet er lavet af: afgør, hvordan et slag lyder. */
export type Material = "flesh" | "bone" | "stone" | "ghost" | "armor";

/** Rækkefølgen tæller: det første ord, der passer, vinder. */
const PATTERNS: ReadonlyArray<readonly [RegExp, VoiceFamily]> = [
  [/skelet|bone|ossuary|knogle/, "skeleton"],
  [/zombie|ghoul|stitched|prisoner|drowned|silent_brother|chained_brother|nameless_dead|called_dead|kings_hird|nameless_king|cellar_master/, "zombie"],
  [/wisp|spirit|wraith|ghost|shade|phantom|specter|spectre|whisper|scribe/, "ghost"],
  [/gargoyle|golem|statue|elemental|the_listener|forest_demon/, "stone"],
  [/wolf|hound|dog|fox|jackal|coyote/, "wolf"],
  [/bat(_|$)/, "bat"],
  // Slanger hvæser som edderkopperne.
  [/viper|snake|serpent|adder/, "spider"],
  [/spider|beetle|crab|insect|wasp|scorpion/, "spider"],
  [/(^|_)rat(_|$)|mouse|weasel|badger/, "rat"],
  [/bear|troll|ogre|(^|_)orc(_|$)/, "bear"],
  [/boar|piglet|tusker|(^|_)pig(_|$)|swine|(^|_)hog/, "boar"],
  [/elk|deer|stag|(^|_)doe(_|$)|moose|goat|(^|_)ram(_|$)|cow|bull/, "elk"],
  [/hare|rabbit|squirrel/, "hare"],
  [/leech|slime|slug|toad|worm/, "slime"],
  [/vampire|progenitor|kin_|maiden|thrall|blood/, "vampire"],
  [/human|frostalf|elf|bandit|robber|thief|poacher|brigand|raider|smuggler|deserter|outlaw|cultist|vagabond|jailer|warden|surgeon|tormentor|madman|witch|^mad_|goblin|kobold|nisse|ellepige/, "human"],
];

export interface MonsterVoice {
  family: VoiceFamily;
  /** Afspilningens hastighed: store monstre er dybere. */
  rate: number;
  material: Material;
}

/** Familien, eller null, hvis intet mønster passer. Id'et går forud for modellen, som kan være en stedfortræder. */
export function voiceFamily(def: Pick<MonsterDef, "kind" | "model">): VoiceFamily | null {
  for (const name of [def.kind, def.model ?? ""]) for (const [pattern, family] of PATTERNS) if (pattern.test(name)) return family;
  return null;
}

const MATERIAL: Partial<Record<VoiceFamily, Material>> = { skeleton: "bone", stone: "stone", ghost: "ghost" };

/** `model` er den figur, netop dette monster har fået (frostalferne og bjørnene har flere). */
export function monsterVoice(def: Pick<MonsterDef, "kind" | "model" | "scale" | "attackAnimation">, model = def.model ?? def.kind): MonsterVoice {
  const family = voiceFamily(def) ?? (/^Spellcast|Ranged/.test(def.attackAnimation) ? "human" : "wolf");
  const woman = (family === "human" || family === "vampire") && /female|woman|bride|maiden|witch|ellepige/.test(`${def.kind} ${model}`);
  const size = Math.min(2.2, Math.max(0.5, def.scale ?? 1));
  return { family, rate: (woman ? 1.4 : 1) / size ** 0.45, material: MATERIAL[family] ?? "flesh" };
}
