import type { MonsterDef } from "./monsters";
import { natural } from "./natural";

/**
 * STARTDATA for Dalens vilde natur og nattens væsner (6.145); lægges i databasen som resten af DEFAULT_MONSTERS.
 * Hvor og hvornår de er der, står i world/wildlife.ts. Hvert dyr har sit faste niveau: de milde bor ved Floddal og de
 * farlige langt oppe ad floden.
 */

const BITE = "1H_Melee_Attack_Slice_Diagonal";
const CHOP = "1H_Melee_Attack_Chop";
const beast = { faction: "dalens_dyr", attackRange: 2.2, attackInterval: 2.2, attackAnimation: BITE, respawn: 80 } as const;
const goblin = { faction: "goblinerne", model: "goblin", attackRange: 2.4, attackInterval: 2, attackAnimation: CHOP, scale: 0.72, socialRadius: 11, roam: 9, respawn: 60 } as const;
const light = { faction: "de_rastlose", model: "frost_wisp", attackAnimation: "Spellcast_Shoot", projectile: "frost", attackInterval: 2.8, roam: 16, respawn: 60 } as const;
const nisse = { faction: "nisserne", model: "nisse", attackRange: 2.2, attackInterval: 2, aggroRadius: 6, attackAnimation: CHOP, socialRadius: 14, roam: 7, respawn: 240 } as const;

const COMMON: readonly MonsterDef[] = [
  // --- Hjortevildt: sky, og kun kronhjorten vender sig med det samme ---
  { ...beast, kind: "roe_deer", name: "Rådyr", level: 3, maxHp: 105, damage: natural(6, 9), aggroRadius: 0, xp: 68, model: "deer_hind", scale: 0.72, socialRadius: 0, roam: 14, rareVariant: "rare_roe_deer", traits: { skittish: { radius: 15 } } },
  { ...beast, kind: "red_deer", name: "Hind", level: 7, maxHp: 270, damage: natural(16, 22), aggroRadius: 0, xp: 170, model: "deer_hind", socialRadius: 0, roam: 14, rareVariant: "rare_red_deer", traits: { skittish: { radius: 17 } } },
  { ...beast, kind: "stag", name: "Kronhjort", level: 9, maxHp: 430, damage: natural(24, 32), aggroRadius: 0, xp: 255, model: "deer_stag", attackAnimation: CHOP, scale: 1.08, socialRadius: 0, roam: 14, rareVariant: "rare_stag", traits: { skittish: { radius: 13, bold: true } } },
  // Om efteråret er hjortene i brunst: de brøler, slås og viger ikke for nogen.
  { ...beast, kind: "rut_stag", name: "Brunstig kronhjort", level: 10, maxHp: 490, damage: natural(28, 37), aggroRadius: 9, xp: 300, model: "deer_stag", attackAnimation: CHOP, scale: 1.14, socialRadius: 0, roam: 12, onHit: { status: "stunned", chance: 0.1, duration: 1 }, rareVariant: "rare_rut_stag", traits: { territorial: { radius: 15, say: "*brøler*" } } },
  // --- Slangerne: ved åer og søer, kun i den varme tid ---
  { ...beast, kind: "viper", name: "Hugorm", level: 3, maxHp: 82, damage: natural(6, 9), attackInterval: 2, aggroRadius: 3.5, xp: 74, model: "viper", scale: 0.8, speed: 0.6, socialRadius: 0, roam: 6, onHit: { status: "poisoned", chance: 0.3, duration: 8, value: 2 }, rareVariant: "rare_viper", traits: { territorial: { radius: 6.5, say: "Sss…" } } },
  { ...beast, kind: "black_viper", name: "Sort hugorm", level: 8, maxHp: 225, damage: natural(18, 24), attackInterval: 2, aggroRadius: 5, xp: 212, model: "viper_black", scale: 1.05, speed: 0.65, socialRadius: 0, roam: 6, onHit: { status: "poisoned", chance: 0.35, duration: 8, value: 6 }, rareVariant: "rare_black_viper", traits: { territorial: { radius: 8, say: "Sss…" } } },
  { ...beast, kind: "river_viper", name: "Kobberorm", level: 12, maxHp: 350, damage: natural(28, 37), attackInterval: 2, aggroRadius: 6, xp: 325, model: "viper_copper", scale: 1.35, speed: 0.7, socialRadius: 0, roam: 7, onHit: { status: "poisoned", chance: 0.4, duration: 10, value: 9 }, rareVariant: "rare_river_viper", traits: { territorial: { radius: 9, say: "Sss…" } } },
  // --- Vildsvin ---
  { ...beast, kind: "piglet", name: "Grisling", level: 2, maxHp: 58, damage: natural(3, 5), attackRange: 2, aggroRadius: 0, xp: 34, model: "boar_piglet", scale: 0.42, socialRadius: 12, roam: 6, traits: { skittish: { radius: 9 } } },
  { ...beast, kind: "wild_boar", name: "Vildsvin", level: 5, maxHp: 235, damage: natural(14, 19), attackRange: 2.4, aggroRadius: 6, xp: 138, model: "boar", scale: 0.95, socialRadius: 6, roam: 11, onHit: { status: "stunned", chance: 0.06, duration: 1 }, rareVariant: "rare_wild_boar", traits: { territorial: { radius: 11, say: "*skraber i jorden*" } } },
  { ...beast, kind: "boar_sow", name: "Vildso", level: 6, maxHp: 325, damage: natural(16, 22), attackRange: 2.4, aggroRadius: 9, xp: 190, model: "boar", scale: 1.05, socialRadius: 14, roam: 6, rareVariant: "rare_boar_sow", traits: { territorial: { radius: 14, say: "*grynter arrigt*" } } },
  { ...beast, kind: "tusker", name: "Orne", level: 10, maxHp: 480, damage: natural(28, 37), attackRange: 2.6, attackInterval: 2.4, aggroRadius: 8, xp: 300, model: "boar", scale: 1.25, socialRadius: 5, roam: 11, onHit: { status: "bleeding", chance: 0.2, duration: 8, value: 6 }, rareVariant: "rare_tusker", traits: { territorial: { radius: 14, say: "*skraber i jorden*" } } },
  // --- Ulve: jager i flok, også hjortene ---
  { ...beast, kind: "grey_wolf", name: "Ulv", level: 7, maxHp: 235, damage: natural(17, 23), attackInterval: 1.8, aggroRadius: 11, xp: 190, model: "wolf", socialRadius: 14, roam: 15, onHit: { status: "bleeding", chance: 0.18, duration: 6, value: 4 }, rareVariant: "rare_grey_wolf", traits: { territorial: { radius: 17, say: "*knurrer*" }, hunts: ["roe_deer", "red_deer"] } },
  { ...beast, kind: "winter_wolf", name: "Vinterulv", level: 9, maxHp: 315, damage: natural(23, 31), attackInterval: 1.8, aggroRadius: 13, xp: 250, model: "wolf_winter", scale: 1.08, socialRadius: 16, roam: 16, onHit: { status: "bleeding", chance: 0.2, duration: 6, value: 5 }, rareVariant: "rare_winter_wolf", traits: { territorial: { radius: 19, say: "*knurrer*" }, hunts: ["roe_deer", "red_deer", "stag"] } },
  { ...beast, kind: "fell_wolf", name: "Fjeldulv", level: 12, maxHp: 425, damage: natural(30, 40), attackInterval: 1.8, aggroRadius: 12, xp: 335, model: "wolf_dark", scale: 1.18, socialRadius: 14, roam: 15, onHit: { status: "bleeding", chance: 0.22, duration: 8, value: 7 }, rareVariant: "rare_fell_wolf", traits: { territorial: { radius: 18, say: "*knurrer dybt*" }, hunts: ["red_deer", "stag"] } },
  // --- Nattens væsner ---
  { ...light, kind: "cold_wisp", name: "Koldt lys", level: 6, maxHp: 180, damage: [17, 23], attackRange: 13, aggroRadius: 8, xp: 162, scale: 0.4, socialRadius: 0, onHit: { status: "slowed", chance: 0.25, duration: 3 }, rareVariant: "rare_cold_wisp" },
  { ...light, kind: "grave_wisp", name: "Dødningelys", level: 11, maxHp: 335, damage: [29, 38], attackRange: 14, aggroRadius: 9, xp: 315, scale: 0.52, socialRadius: 5, onHit: { status: "slowed", chance: 0.3, duration: 4 }, rareVariant: "rare_grave_wisp" },
  { ...goblin, kind: "goblin", name: "Goblin", level: 5, maxHp: 170, damage: [13, 18], aggroRadius: 9, xp: 128, rareVariant: "rare_goblin" },
  { ...goblin, kind: "goblin_archer", name: "Goblinskytte", level: 6, maxHp: 155, damage: [16, 21], attackRange: 15, attackInterval: 2.5, aggroRadius: 12, xp: 150, attackAnimation: "1H_Ranged_Shoot", projectile: "bolt", scale: 0.68, rareVariant: "rare_goblin_archer" },
  { ...goblin, kind: "goblin_raider", name: "Goblinrøver", level: 11, maxHp: 385, damage: [30, 39], aggroRadius: 10, xp: 318, scale: 0.82, onHit: { status: "bleeding", chance: 0.12, duration: 6, value: 5 }, rareVariant: "rare_goblin_raider" },
  { ...goblin, kind: "goblin_chief", name: "Snotgab", level: 8, maxHp: 720, damage: [23, 31], attackRange: 2.8, aggroRadius: 11, xp: 840, scale: 0.98, elite: true, dropBoost: 4, roam: 3, respawn: 240 },
  { ...nisse, kind: "farm_nisse", name: "Gårdnisse", level: 5, maxHp: 260, damage: [13, 18], xp: 60, scale: 0.52, rareVariant: "rare_farm_nisse", traits: { chatter: [
    { say: "Hys! Du vækker køerne." },
    { say: "Bonden tror, det er ham, der passer gården. Lad ham bare tro det." },
    { say: "Har du set min hue? Nå, jeg har den på." },
    { say: "Jeg har talt sækkene to gange. Der mangler én, og det er goblinernes skyld." },
    { say: "Gå ikke efter de kolde lys. De fører kun ud i vandet." },
    { say: "Ulvene er kommet tættere på. Sneen driver dem ned til folk.", season: "vinter" },
    { say: "Grød med smørklat i. Er det for meget at bede om, når det er vinter?", season: "vinter" },
    { say: "Pas på soen i krattet. Hun har små, og hun er ikke bange for nogen.", season: "forår" },
    { say: "Hugormene ligger og soler sig ved åen. Se, hvor du træder.", season: "sommer" },
    { say: "Hører du hjortene brøle? Så går man hjem ad vejen og ikke gennem skoven.", season: "efterår" },
  ] } },
  { ...nisse, kind: "forest_nisse", name: "Skovnisse", level: 9, maxHp: 480, damage: [24, 32], xp: 110, scale: 0.6, rareVariant: "rare_forest_nisse", traits: { chatter: [
    { say: "Du går på mit tag. Nej, bliv bare stående." },
    { say: "Egen her er ældre end byen. Den kan ikke lide økser." },
    { say: "Jeg lytter efter trommerne. De slår tættere nu." },
    { say: "Bjørnen sover ikke altid så tungt, som man tror." },
    { say: "Et lys, der flytter sig, når du gør, er ikke et lys." },
    { say: "Bjørnen er gået i hi. Sæt dig ikke på den bakke dér.", season: "vinter" },
    { say: "Anemonerne er fremme. Så varer det ikke længe, før slangerne er det.", season: "forår" },
    { say: "Lyse nætter. Jeg når næsten ingenting.", season: "sommer" },
    { say: "Bladene falder, og hjortene er gale. Den bedste tid på året.", season: "efterår" },
  ] } },
  // --- Ellepigerne danser i ring om natten (6.156). Fredelige, men de tåler ikke, at man bryder kredsen med våben. ---
  { kind: "ellepige", name: "Ellepige", faction: "fraktionslos", level: 9, maxHp: 390, damage: [23, 31], attackRange: 13, attackInterval: 2.6, aggroRadius: 0, xp: 130, attackAnimation: "Spellcast_Shoot", projectile: "frost", model: "ellepige", scale: 0.96, socialRadius: 16, roam: 3, respawn: 240, rareVariant: "rare_ellepige", onHit: { status: "slowed", chance: 0.3, duration: 3 }, traits: { neutral: true, dances: true, chatter: [
    { say: "Dans med os. Bare én dans." },
    { say: "Kun til solen står op. Hvad er en nat?" },
    { say: "Se ikke på vores ryg. Se på månen." },
    { say: "Den sidste, der dansede med, var ung. Det er længe siden nu." },
    { say: "Træd ikke på svampene. De husker det." },
    { say: "Lygtemændene er vores brødre. De finder aldrig hjem." },
    { say: "Duggen er varm i nat. Tag skoene af.", season: "sommer" },
    { say: "Vi vækker anemonerne. Hør, de er næsten vågne.", season: "forår" },
    { say: "Bladene danser også. De er bare ikke så gode til det.", season: "efterår" },
    { say: "Sneen har ingen spor efter os. Læg mærke til det.", season: "vinter" },
  ] } },
];

/** De meget sjældne slægtninge: et niveau over, godt dobbelt så meget liv og en tredjedel mere skade (som i 6.142). */
const RARE: ReadonlyArray<readonly [of: string, name: string]> = [
  ["roe_deer", "Den Hvide Rå"], ["red_deer", "Skovfruens Hind"], ["stag", "Sankt Huberts Hjort"], ["rut_stag", "Brølekongen"],
  ["viper", "Snogemor"], ["black_viper", "Søens Skygge"], ["river_viper", "Lindormens Unge"],
  ["wild_boar", "Rodeknud"], ["boar_sow", "Gylte Gammelmor"], ["tusker", "Særimners Søn"],
  ["grey_wolf", "Gråben"], ["winter_wolf", "Fimbul"], ["fell_wolf", "Hatis Hvalp"],
  ["cold_wisp", "Det Sidste Lys"], ["grave_wisp", "Højens Vogterlys"],
  ["goblin", "Klods-Kringle"], ["goblin_archer", "Skeløje"], ["goblin_raider", "Blikspand"],
  ["farm_nisse", "Nissefar"], ["forest_nisse", "Mosskæg"], ["ellepige", "Ellekongens Datter"],
];

export const rareOf = (of: readonly MonsterDef[], [kind, name]: readonly [of: string, name: string]): MonsterDef => {
  const { rareVariant, ...m } = of.find((c) => c.kind === kind)!;
  return {
    ...m, kind: rareVariant!, name, level: m.level + 1, maxHp: Math.round(m.maxHp * 2.2), damage: [Math.round(m.damage[0] * 1.28), Math.round(m.damage[1] * 1.28)],
    xp: m.xp * 3, scale: Math.round((m.scale ?? 1) * 125) / 100, respawn: 90, rare: true, dropBoost: 6,
  };
};

export const WILDLIFE_MONSTERS: readonly MonsterDef[] = [...COMMON, ...RARE.map((r) => rareOf(COMMON, r))];
