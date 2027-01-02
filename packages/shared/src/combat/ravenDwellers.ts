import type { MonsterDef, MonsterTraits } from "./monsters";
import { natural } from "./natural";
import { rareOf } from "./wildlifeSeed";

/**
 * STARTDATA for Ravneskovens beboere, niveau 12-22 (6.200); lægges i databasen som resten af DEFAULT_MONSTERS.
 * Om dagen hører skoven til krybskytter, bjørne, klanløse gobliner og grævlinger. Om natten kommer de døde, lygtemændene
 * og de bidte, der er ved at blive til varulve. Hvor og hvornår de er der, står i world/ravenWild.ts.
 */
const BITE = "1H_Melee_Attack_Slice_Diagonal";
const CHOP = "1H_Melee_Attack_Chop";

/** Liv, skade og erfaring for en almindelig fjende på niveau 12-22; resten er afvigelser herfra. */
const par = (level: number) => {
  const n = level - 12;
  return { hp: 430 + 47 * n + 1.4 * n * n, hit: 35 + 3.1 * n + 0.09 * n * n, xp: 335 + 30 * n + n * n };
};
/** `bare`: slår uden våben (se natural.ts). */
function size(level: number, { hp = 1, hit = 1, xp = 1, bare = false } = {}): Pick<MonsterDef, "level" | "maxHp" | "damage" | "xp"> {
  const p = par(level);
  const [lo, hi] = [Math.round(p.hit * hit * 0.87), Math.round(p.hit * hit * 1.13)];
  return { level, maxHp: Math.round((p.hp * hp) / 5) * 5, damage: bare ? natural(lo, hi) : [lo, hi], xp: Math.round((p.xp * xp) / 5) * 5 };
}

// --- Natten -------------------------------------------------------------------------------------------
const dead = { faction: "de_rastlose", attackRange: 2.4, attackInterval: 2.4, attackAnimation: BITE, aggroRadius: 9, socialRadius: 7, roam: 7, respawn: 80 } as const;
const light = { faction: "de_rastlose", model: "frost_wisp", attackAnimation: "Spellcast_Shoot", projectile: "frost", attackInterval: 2.8, attackRange: 15, aggroRadius: 11, socialRadius: 6, roam: 16, respawn: 80 } as const;
/** De bidte: mennesker, der bliver til det andet, når det gør ondt nok (MonsterTraits.turns). */
const bitten = { faction: "vampyrhoffet" as const, model: "human_male", models: ["human_male", "human_female"], attackRange: 2.3, attackInterval: 2.1, attackAnimation: BITE, aggroRadius: 9, socialRadius: 9, roam: 9, respawn: 90 } satisfies Partial<MonsterDef>;
const beastly = { faction: "vampyrhoffet", model: "werewolf", attackRange: 2.6, attackInterval: 1.9, attackAnimation: BITE, aggroRadius: 12, socialRadius: 9, roam: 9, respawn: 90 } as const;
const turns = (into: string, say: string[]): MonsterTraits => ({ mind: "beast", turns: { at: 0.5, into, say } });
const PACK: MonsterTraits = { mind: "pack" };
const bleed = (value: number, chance = 0.22) => ({ status: "bleeding", chance, duration: 8, value });

const NIGHT: readonly MonsterDef[] = [
  { ...dead, kind: "forest_revenant", name: "Genganger", ...size(13, { hp: 1.15, hit: 0.95, bare: true }), model: "zombie", speed: 0.7, rareVariant: "rare_forest_revenant" },
  // Hang i Galgeegen, til rebet rådnede. Hurtigere, end man skulle tro.
  { ...dead, kind: "gallows_dead", name: "Galgedød", ...size(15, { hp: 0.92, hit: 1.05, bare: true }), model: "ghoul", attackInterval: 2, aggroRadius: 11, scale: 0.95, onHit: { status: "slowed", chance: 0.2, duration: 3 } },
  { ...dead, kind: "bog_body", name: "Moselig", ...size(15, { hp: 1.3, bare: true }), model: "zombie", scale: 1.08, speed: 0.6, onHit: { status: "slowed", chance: 0.3, duration: 4 }, rareVariant: "rare_bog_body" },
  { ...dead, kind: "nameless_villager", name: "Navnløs landsbyboer", ...size(16, { bare: true }), model: "zombie", scale: 0.96, speed: 0.7 },
  { ...dead, kind: "nameless_watchman", name: "Navnløs vægter", ...size(17, { hp: 1.15 }), model: "skeleton_warrior", attackRange: 2.8, attackAnimation: CHOP, onHit: { status: "sundered", chance: 0.12, duration: 8 } },
  { ...dead, kind: "raven_picked", name: "Ravneædt", ...size(18, { hp: 0.85, hit: 0.95 }), model: "skeleton_minion", scale: 1.06, attackInterval: 1.9, aggroRadius: 11, rareVariant: "rare_raven_picked" },
  { ...dead, kind: "fallen_hunter", name: "Falden jæger", ...size(18, { hp: 0.9 }), model: "skeleton_rogue", attackRange: 17, attackInterval: 2.5, aggroRadius: 14, attackAnimation: "1H_Ranged_Shoot", projectile: "bolt" },
  { ...dead, kind: "corpse_eater", name: "Ligæder", ...size(19, { bare: true }), model: "ghoul", attackInterval: 1.9, aggroRadius: 11, onHit: { status: "poisoned", chance: 0.25, duration: 8, value: 12 } },
  // Gæsterne, der sagde ja til Fyrsten og aldrig nåede op til porten.
  { ...dead, kind: "frozen_guest", name: "Frossen gæst", ...size(21, { hp: 1.15, bare: true }), model: "zombie", speed: 0.7, onHit: { status: "chilled", chance: 0.3, duration: 5 }, rareVariant: "rare_frozen_guest" },
  { ...dead, kind: "invited_knight", name: "Den indbudte", ...size(22, { hp: 1.1, hit: 1.05 }), model: "skeleton_warrior", scale: 1.12, attackRange: 2.9, attackAnimation: CHOP, onHit: { status: "sundered", chance: 0.15, duration: 8 }, socialRadius: 6 },

  { ...bitten, kind: "bitten_wanderer", name: "Bidt vandrer", ...size(13, { hit: 0.9, xp: 0.4, bare: true }), traits: turns("newborn_werewolf", ["Det var bare en hund! Det var bare en hund!", "Løb. Jeg kan ikke holde den.", "Min hånd. Se på min hånd!"]) },
  { ...bitten, kind: "moonsick", name: "Månesyg", ...size(15, { hit: 0.9, xp: 0.4, bare: true }), traits: turns("wild_werewolf", ["Lad være at se på mig!", "Jeg havde en kone. Hvad hed hun?", "Den er så stor i nat."]) },
  { ...bitten, kind: "half_turned", name: "Halvt forvandlet", ...size(18, { hit: 0.95, xp: 0.4, bare: true }), scale: 1.05, traits: turns("raven_werewolf", ["Jeg … kan … lugte dig.", "Det gør ikke ondt mere.", "Sig mit navn. Sig det, før …"]) },
  { ...bitten, kind: "nearly_turned", name: "Næsten ulv", ...size(21, { xp: 0.4, bare: true }), scale: 1.08, traits: turns("edge_werewolf", ["Han kalder, og jeg kommer.", "Jeg sagde ja. Jeg sagde selv ja.", "Nu."]) },
  { ...beastly, kind: "newborn_werewolf", name: "Nyfødt varulv", ...size(13, { hit: 1.1, xp: 1.15, bare: true }), scale: 0.95, onHit: bleed(8), traits: PACK },
  { ...beastly, kind: "wild_werewolf", name: "Vild varulv", ...size(15, { hit: 1.1, xp: 1.15, bare: true }), onHit: bleed(9), traits: PACK },
  { ...beastly, kind: "raven_werewolf", name: "Skovens varulv", ...size(18, { hit: 1.1, xp: 1.15, bare: true }), scale: 1.1, onHit: bleed(12), traits: PACK },
  { ...beastly, kind: "edge_werewolf", name: "Fyrstens varulv", ...size(21, { hit: 1.1, xp: 1.15, bare: true }), scale: 1.18, onHit: bleed(14, 0.26), traits: PACK },

  { ...light, kind: "forest_light", name: "Skovlygtemand", ...size(13, { hp: 0.72, hit: 0.9 }), scale: 0.5, onHit: { status: "slowed", chance: 0.25, duration: 3 }, rareVariant: "rare_forest_light" },
  { ...light, kind: "bog_light", name: "Moselygtemand", ...size(15, { hp: 0.72, hit: 0.9 }), scale: 0.55, onHit: { status: "slowed", chance: 0.35, duration: 4 } },
  { ...light, kind: "hill_light", name: "Bakkelygtemand", ...size(17, { hp: 0.72, hit: 0.92 }), scale: 0.58, onHit: { status: "slowed", chance: 0.3, duration: 4 } },
  { ...light, kind: "edge_light", name: "Kantens lygtemand", ...size(20, { hp: 0.75, hit: 0.94 }), scale: 0.64, onHit: { status: "chilled", chance: 0.3, duration: 4 }, rareVariant: "rare_edge_light" },
];

// --- Dagen --------------------------------------------------------------------------------------------
const poacher = { faction: "fredlose" as const, model: "human_male", models: ["human_male", "human_female"], attackRange: 16, attackInterval: 2.5, attackAnimation: "1H_Ranged_Shoot", projectile: "bolt" as const, classes: ["rogue"], aggroRadius: 12, socialRadius: 9, roam: 6, respawn: 80 } satisfies Partial<MonsterDef>;
/** Klanløse gobliner: hverken Barnas eller Humbai vil have dem, så de hører til de fredløse. */
const goblin = { faction: "fredlose", model: "goblin", attackRange: 2.4, attackInterval: 2, attackAnimation: CHOP, scale: 0.78, aggroRadius: 10, socialRadius: 9, roam: 8, respawn: 80 } as const;
const bear = { faction: "dalens_dyr", attackRange: 2.8, attackInterval: 2.4, attackAnimation: BITE, aggroRadius: 8, socialRadius: 0, roam: 12, respawn: 100 } as const;
const badger = { faction: "dalens_dyr", model: "badger", attackRange: 2, attackInterval: 1.9, attackAnimation: BITE, aggroRadius: 4, socialRadius: 6, roam: 8, respawn: 80 } as const;
const wards = (radius: number, say: string) => ({ territorial: { radius, say } });
const DEER = ["red_deer", "stag"];

const DAY: readonly MonsterDef[] = [
  { ...poacher, kind: "poacher", name: "Krybskytte", ...size(12, { hp: 0.85, hit: 0.95 }), traits: { hunts: DEER }, rareVariant: "rare_poacher" },
  { ...poacher, kind: "trapper", name: "Fældesætter", ...size(14), classes: ["barbarian"], attackRange: 2.8, attackInterval: 2.3, attackAnimation: "2H_Melee_Attack_Chop", projectile: undefined, onHit: { status: "slowed", chance: 0.25, duration: 4 } },
  { ...poacher, kind: "fur_hunter", name: "Pelsjæger", ...size(17, { hp: 0.9 }), traits: { hunts: DEER } },
  { ...poacher, kind: "grey_hunter", name: "Ulvejæger", ...size(20, { hp: 0.95, hit: 1.05 }), onHit: bleed(13, 0.2), rareVariant: "rare_grey_hunter" },

  { ...goblin, kind: "stray_goblin", name: "Klanløs goblin", ...size(13, { hp: 0.9, hit: 0.95 }), rareVariant: "rare_stray_goblin" },
  { ...goblin, kind: "stray_slinger", name: "Klanløs skytte", ...size(14, { hp: 0.8, hit: 0.95 }), attackRange: 15, attackInterval: 2.5, attackAnimation: "1H_Ranged_Shoot", projectile: "bolt", scale: 0.74, aggroRadius: 12 },
  { ...goblin, kind: "stray_robber", name: "Klanløs røver", ...size(16), scale: 0.84, onHit: bleed(9, 0.14) },
  { ...goblin, kind: "stray_axe", name: "Klanløs øksesvinger", ...size(18, { hp: 1.1 }), attackRange: 2.7, attackInterval: 2.4, attackAnimation: "2H_Melee_Attack_Chop", scale: 0.92, rareVariant: "rare_stray_axe" },

  { ...bear, kind: "forest_bear", name: "Skovbjørn", ...size(13, { hp: 1.25, hit: 1.1, xp: 1.15, bare: true }), model: "frost_bear_brown", scale: 1.05, onHit: bleed(7, 0.2), rareVariant: "rare_forest_bear", traits: wards(14, "*brummer*") },
  { ...bear, kind: "old_bear", name: "Gammel skovbjørn", ...size(16, { hp: 1.3, hit: 1.1, xp: 1.2, bare: true }), model: "frost_bear_brown", scale: 1.16, onHit: bleed(9, 0.2), traits: wards(15, "*rejser sig og brummer*") },
  { ...bear, kind: "spruce_bear", name: "Granbjørn", ...size(19, { hp: 1.3, hit: 1.1, xp: 1.2, bare: true }), model: "frost_bear_grey", scale: 1.12, onHit: bleed(12, 0.2), traits: wards(15, "*brøler*") },
  { ...bear, kind: "edge_bear", name: "Fjeldbjørn", ...size(22, { hp: 1.35, hit: 1.1, xp: 1.25, bare: true }), model: "frost_bear_grey", scale: 1.24, onHit: bleed(15, 0.22), rareVariant: "rare_edge_bear", traits: wards(16, "*brøler, så det giver genlyd*") },

  // Grævlingen passer sig selv, men den går ikke af vejen.
  { ...badger, kind: "badger", name: "Grævling", ...size(12, { hp: 0.9, hit: 0.9, xp: 0.9, bare: true }), rareVariant: "rare_badger", traits: wards(7, "*hvæser*") },
  { ...badger, kind: "old_badger", name: "Gammel grævling", ...size(16, { hp: 1.05, hit: 0.95, bare: true }), scale: 1.2, onHit: bleed(8, 0.25), traits: wards(8, "*hvæser og viser tænder*") },
];

/** De meget sjældne slægtninge, som i Dalen. */
const RARE = [
  ["forest_revenant", "Herredsfogeden"], ["bog_body", "Mosekonens Mand"], ["raven_picked", "Ravnenes Lods"], ["frozen_guest", "Den Første Gæst"],
  ["forest_light", "Barnets Lygte"], ["edge_light", "Fyret uden Hav"], ["poacher", "Mester Løkke"], ["grey_hunter", "Sølvkuglen"],
  ["stray_goblin", "Nul og Niks"], ["stray_axe", "Ingens Konge"], ["forest_bear", "Gamle Bredpote"], ["edge_bear", "Granernes Farfar"], ["badger", "Grimbart"],
] as const;

const COMMON = [...NIGHT, ...DAY];
export const RAVEN_DWELLERS: readonly MonsterDef[] = [...COMMON, ...RARE.map((r) => rareOf(COMMON, r))].map((m) => {
  // `undefined` hører ikke hjemme i databasens rækker.
  const { projectile, ...rest } = m;
  return projectile ? m : rest;
});
