import type { MonsterDef, MonsterTraits } from "./monsters";
import { natural } from "./natural";
import { rareOf } from "./wildlifeSeed";

/**
 * STARTDATA for Ravneskovens beboere, niveau 12-22 (6.203); lægges i databasen som resten af DEFAULT_MONSTERS.
 * Om dagen hører skoven til krybskytter, bjørne, klanløse gobliner og grævlinger. I skumringen kommer flagermusene, og
 * om natten de døde, lygtemændene og de smittede. Skovdæmonerne og strandens krabber er der hele døgnet (6.201).
 * Hvor og hvornår de er der, står i world/ravenWild.ts.
 *
 * Smitten (6.201): yderst i skoven har den kun taget forstanden (`mad_*`). Længere inde kan de forvandle sig, men kun
 * når månen er fuld eller næsten fuld.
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
/** De smittede længere inde i skoven: de bliver til det andet, når det gør ondt nok, og månen er stor nok (MonsterTraits.turns). */
const bitten = { faction: "vampyrhoffet" as const, model: "human_male", models: ["human_male", "human_female"], attackRange: 2.3, attackInterval: 2.1, attackAnimation: BITE, aggroRadius: 9, socialRadius: 9, roam: 9, respawn: 90 } satisfies Partial<MonsterDef>;
/** De gale i skovens udkant: smittede, som aldrig når til pelsen. De siger noget, før de går til angreb. */
const mad = (say: string) => ({ ...bitten, attackInterval: 1.9, traits: { mind: "beast", territorial: { radius: 12, say } } satisfies MonsterTraits });
const beastly = { faction: "vampyrhoffet", model: "werewolf", attackRange: 2.6, attackInterval: 1.9, attackAnimation: BITE, aggroRadius: 12, socialRadius: 9, roam: 9, respawn: 90 } as const;
const turns = (into: string, say: string[]): MonsterTraits => ({ mind: "beast", turns: { at: 0.5, into, say, moon: true } });
const PACK: MonsterTraits = { mind: "pack" };
const wards = (radius: number, say: string) => ({ territorial: { radius, say } });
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

  { ...mad("Har du set min hund? Den bed mig. Den bed mig!"), kind: "mad_wanderer", name: "Gal vandrer", ...size(12, { hp: 0.95, hit: 0.95, bare: true }), rareVariant: "rare_mad_wanderer" },
  { ...mad("Træerne skal ned. Alle sammen. De hvisker!"), kind: "mad_woodcutter", name: "Gal brændehugger", ...size(13), classes: ["barbarian"], attackRange: 2.8, attackInterval: 2.3, attackAnimation: "2H_Melee_Attack_Chop" },
  { ...mad("Den står derinde i mig og kradser. Luk den ud!"), kind: "mad_howler", name: "Den hylende", ...size(14, { hit: 1.05, bare: true }), socialRadius: 14 },

  { ...bitten, kind: "moonsick", name: "Månesyg", ...size(15, { hit: 0.95, bare: true }), traits: turns("wild_werewolf", ["Lad være at se på mig!", "Jeg havde en kone. Hvad hed hun?", "Den er så stor i nat."]) },
  { ...bitten, kind: "half_turned", name: "Halvt forvandlet", ...size(18, { bare: true }), scale: 1.05, traits: turns("raven_werewolf", ["Jeg … kan … lugte dig.", "Det gør ikke ondt mere.", "Sig mit navn. Sig det, før …"]) },
  { ...bitten, kind: "nearly_turned", name: "Næsten ulv", ...size(21, { bare: true }), scale: 1.08, traits: turns("edge_werewolf", ["Han kalder, og jeg kommer.", "Jeg sagde ja. Jeg sagde selv ja.", "Nu."]) },
  { ...beastly, kind: "wild_werewolf", name: "Vild varulv", ...size(15, { hit: 1.1, xp: 1.4, bare: true }), onHit: bleed(9), traits: PACK },
  { ...beastly, kind: "raven_werewolf", name: "Skovens varulv", ...size(18, { hit: 1.1, xp: 1.4, bare: true }), scale: 1.1, onHit: bleed(12), traits: PACK },
  { ...beastly, kind: "edge_werewolf", name: "Fyrstens varulv", ...size(21, { hit: 1.1, xp: 1.4, bare: true }), scale: 1.18, onHit: bleed(14, 0.26), traits: PACK },

  { ...light, kind: "forest_light", name: "Skovlygtemand", ...size(13, { hp: 0.72, hit: 0.9 }), scale: 0.5, onHit: { status: "slowed", chance: 0.25, duration: 3 }, rareVariant: "rare_forest_light" },
  { ...light, kind: "bog_light", name: "Moselygtemand", ...size(15, { hp: 0.72, hit: 0.9 }), scale: 0.55, onHit: { status: "slowed", chance: 0.35, duration: 4 } },
  { ...light, kind: "hill_light", name: "Bakkelygtemand", ...size(17, { hp: 0.72, hit: 0.92 }), scale: 0.58, onHit: { status: "slowed", chance: 0.3, duration: 4 } },
  { ...light, kind: "edge_light", name: "Kantens lygtemand", ...size(20, { hp: 0.75, hit: 0.94 }), scale: 0.64, onHit: { status: "chilled", chance: 0.3, duration: 4 }, rareVariant: "rare_edge_light" },
];

// --- Skumring og nat: flagermusene (6.201) ----------------------------------------------------------------
const bat = { model: "bat_brown", attackRange: 2.2, attackInterval: 1.7, attackAnimation: BITE, aggroRadius: 7, socialRadius: 6, roam: 12, respawn: 80 } as const;
/** De eneste, der er ude efter blod. De hører til slottet og helbreder sig på det, de tager. */
const vampireBat = { ...bat, faction: "vampyrhoffet", model: "bat", aggroRadius: 13, socialRadius: 10, traits: { mind: "pack" } } as const;
const DUSK: readonly MonsterDef[] = [
  { ...bat, faction: "dalens_dyr", kind: "dwarf_bat", name: "Dværgflagermus", ...size(12, { hp: 0.5, hit: 0.55, xp: 0.5, bare: true }), scale: 0.38, attackInterval: 1.5 },
  { ...bat, faction: "dalens_dyr", kind: "forest_bat", name: "Skovflagermus", ...size(14, { hp: 0.75, hit: 0.75, xp: 0.75, bare: true }), scale: 0.58 },
  { ...bat, faction: "dalens_dyr", kind: "corpse_bat", name: "Ligflagermus", ...size(16, { hp: 0.85, hit: 0.8, xp: 0.9, bare: true }), model: "bat_pale", scale: 0.74, onHit: { status: "poisoned", chance: 0.22, duration: 8, value: 9 }, rareVariant: "rare_corpse_bat" },
  { ...vampireBat, kind: "raven_vampire_bat", name: "Vampyrflagermus", ...size(18, { hp: 1.1, hit: 0.95, xp: 1.15, bare: true }), scale: 1, leech: 0.3, onHit: bleed(12, 0.25) },
  { ...vampireBat, kind: "edge_vampire_bat", name: "Fyrstens vampyrflagermus", ...size(21, { hp: 1.2, hit: 1, xp: 1.25, bare: true }), scale: 1.2, leech: 0.35, onHit: bleed(15, 0.28), rareVariant: "rare_edge_vampire_bat" },
];

// --- Hele døgnet: skovdæmonerne og krabberne (6.201) --------------------------------------------------------
/** Ranker i stedet for arme: de griber én på afstand, trækker ham ind og holder ham fast. */
const demon = { faction: "de_rastlose", model: "forest_demon", attackRange: 3.2, attackInterval: 2.6, attackAnimation: BITE, aggroRadius: 11, socialRadius: 0, roam: 10, respawn: 140, speed: 0.75 } as const;
const crab = { faction: "dalens_dyr", model: "crab", attackRange: 2.9, attackInterval: 2.5, attackAnimation: BITE, aggroRadius: 6, socialRadius: 5, roam: 10, respawn: 90, speed: 0.85 } as const;
const ALWAYS: readonly MonsterDef[] = [
  { ...demon, kind: "forest_demon", name: "Skovdæmon", ...size(18, { hp: 1.4, hit: 1.1, xp: 1.5, bare: true }), scale: 1.25, onHit: { status: "rooted", chance: 0.15, duration: 2.5 }, traits: { mind: "beast", pull: { range: 14, cooldown: 14 } } },
  { ...demon, kind: "old_forest_demon", name: "Ældgammel skovdæmon", ...size(20, { hp: 1.45, hit: 1.1, xp: 1.6, bare: true }), model: "forest_demon_old", scale: 1.42, onHit: { status: "rooted", chance: 0.18, duration: 2.5 }, traits: { mind: "beast", pull: { range: 16, cooldown: 13 } }, rareVariant: "rare_old_forest_demon" },
  { ...crab, kind: "shore_crab", name: "Kæmpekrabbe", ...size(15, { hp: 1.25, xp: 1.1, bare: true }), onHit: { status: "sundered", chance: 0.18, duration: 8 }, rareVariant: "rare_shore_crab", traits: wards(9, "*klaprer med saksen*") },
  { ...crab, kind: "stone_crab", name: "Stenkrabbe", ...size(18, { hp: 1.35, hit: 1.05, xp: 1.2, bare: true }), model: "crab_stone", scale: 1.25, onHit: { status: "sundered", chance: 0.22, duration: 8 }, traits: wards(10, "*hæver den store saks*") },
];

// --- Dagen --------------------------------------------------------------------------------------------
const poacher = { faction: "fredlose" as const, model: "human_male", models: ["human_male", "human_female"], attackRange: 16, attackInterval: 2.5, attackAnimation: "1H_Ranged_Shoot", projectile: "bolt" as const, classes: ["rogue"], aggroRadius: 12, socialRadius: 9, roam: 6, respawn: 80 } satisfies Partial<MonsterDef>;
/** Klanløse gobliner: hverken Barnas eller Humbai vil have dem, så de hører til de fredløse. */
const goblin = { faction: "fredlose", model: "goblin", attackRange: 2.4, attackInterval: 2, attackAnimation: CHOP, scale: 0.78, aggroRadius: 10, socialRadius: 9, roam: 8, respawn: 80 } as const;
const bear = { faction: "dalens_dyr", attackRange: 2.8, attackInterval: 2.4, attackAnimation: BITE, aggroRadius: 8, socialRadius: 0, roam: 12, respawn: 100 } as const;
const badger = { faction: "dalens_dyr", model: "badger", attackRange: 2, attackInterval: 1.9, attackAnimation: BITE, aggroRadius: 4, socialRadius: 6, roam: 8, respawn: 80 } as const;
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
  ["mad_wanderer", "Hundens Ven"], ["corpse_bat", "Ligklædet"], ["edge_vampire_bat", "Fyrstens Nattekys"], ["old_forest_demon", "Den, Skoven Voksede Om"], ["shore_crab", "Gamle Knibsak"],
] as const;

const COMMON = [...NIGHT, ...DUSK, ...ALWAYS, ...DAY];
export const RAVEN_DWELLERS: readonly MonsterDef[] = [...COMMON, ...RARE.map((r) => rareOf(COMMON, r))].map((m) => {
  // `undefined` hører ikke hjemme i databasens rækker.
  const { projectile, ...rest } = m;
  return projectile ? m : rest;
});
