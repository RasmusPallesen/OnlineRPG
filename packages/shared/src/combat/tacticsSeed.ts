import type { HeavyAttack, MonsterDef, MonsterTraits } from "./monsters";
import type { SupportSpell } from "./tactics";

/**
 * STARTDATA for forstand, formularer, stormløb og bosskampen mod Grashk (6.151 og 6.152), lagt oven i monstrenes
 * andre særlige evner. Som monsterSeed.ts er det en kopi: databasen fik det samme med migration 38, og Jernborgens
 * folk (6.155) kom med migration 39.
 */
const heal = (name: string, part: number, cooldown = 13): SupportSpell => ({ name, kind: "heal", cast: 2.2, cooldown, range: 18, heal: part });
const buff = (name: string, status: string, duration: number, cooldown = 24): SupportSpell => ({ name, kind: "buff", cast: 1.8, cooldown, range: 14, radius: 14, status: { id: status, duration } });
const ward = (name: string, status: string, duration: number, cooldown = 18): SupportSpell => ({ name, kind: "ward", cast: 1.6, cooldown, range: 18, status: { id: status, duration } });
const control = (name: string, status: string, duration: number, cooldown = 22): SupportSpell => ({ name, kind: "control", cast: 1.8, cooldown, range: 18, status: { id: status, duration } });

const charge = (name: string, radius: number, damage: number, stun = 0): HeavyAttack => ({
  name, radius, angle: 30, width: 2, charge: true, from: 3.5, windup: 1.1, cooldown: 16, damage, animation: "1H_Melee_Attack_Slice_Diagonal",
  ...(stun ? { status: { id: "stunned", duration: stun } } : {}),
});

const SHAMAN: MonsterTraits = {
  support: [heal("Blodets sang", 0.25), control("Sejdens rødder", "rooted", 3), buff("Krigstrommen", "blood_frenzy", 10)],
};
const WOLF: MonsterTraits = { mind: "pack" };
const MONK: MonsterTraits = { mind: "trained", support: [control("Mørk litani", "silenced", 3), ward("Sort bøn", "protected", 8)] };

/** Kampen mod Grashk Jernkæbe: skabelonen for en boss (docs/CONTENT.md). */
export const GRASHK: MonsterTraits = {
  poise: { share: 0.3, seconds: 6 },
  phases: [
    { at: 1, say: "Grashk Jernkæbe: »Endnu en flok, der vil dø i Jernborgen!«" },
    { at: 0.7, say: "Grashk Jernkæbe: »Jernkæber! Til mig!«", summon: { kind: "orc_ironguard", count: 2 } },
    { at: 0.45, say: "Grashk Jernkæbe: »Trommerne! Giv mig trommerne!«", summon: { kind: "orc_bloodshaman", count: 1 } },
    { at: 0.2, say: "Grashk Jernkæbe: »Så tager jeg jer med mig!«", self: "madness", selfSeconds: 600 },
  ],
  heavy: [
    { name: "Kløver", radius: 5.5, angle: 110, windup: 1.6, cooldown: 12, damage: 2, animation: "2H_Melee_Attack_Spin" },
    { name: "Stormløb", radius: 16, angle: 30, width: 3, charge: true, from: 6, windup: 1.5, cooldown: 14, damage: 1.7, animation: "2H_Melee_Attack_Chop" },
    { name: "Jordknuser", radius: 6.5, angle: 360, windup: 2.2, cooldown: 18, damage: 1.8, below: 0.6, status: { id: "slowed", duration: 4 }, animation: "2H_Melee_Attack_Chop" },
    { name: "Bjergets fald", radius: 11, angle: 360, windup: 3.6, cooldown: 24, damage: 3, below: 0.2, animation: "2H_Melee_Attack_Chop" },
  ],
};

/** Vorgul Halvkæbe holder den gamle lejr: Grashks greb i en mindre udgave. */
const VORGUL: MonsterTraits = {
  poise: { share: 0.3, seconds: 5 },
  phases: [
    { at: 1, say: "Vorgul Halvkæbe: »Høvdingen er gået hjem. Bakken er min!«" },
    { at: 0.5, say: "Vorgul Halvkæbe: »Hold porten! Hold den!«", summon: { kind: "orc_warrior", count: 1 } },
  ],
  heavy: [
    { name: "Kløver", radius: 5.5, angle: 110, windup: 1.6, cooldown: 13, damage: 1.8, animation: "2H_Melee_Attack_Spin" },
    { name: "Stormløb", radius: 14, angle: 30, width: 3, charge: true, from: 6, windup: 1.5, cooldown: 16, damage: 1.5, animation: "2H_Melee_Attack_Chop" },
  ],
};
/** Drugga Essemester slår gløderne ud over gulvet. */
const DRUGGA: MonsterTraits = {
  poise: { share: 0.3, seconds: 5 },
  phases: [
    { at: 1, say: "Drugga Essemester: »Mere jern til essen!«" },
    { at: 0.3, say: "Drugga Essemester: »Nu gløder det!«", self: "blood_frenzy", selfSeconds: 20 },
  ],
  heavy: [
    { name: "Gnistregn", radius: 5, angle: 360, windup: 2, cooldown: 15, damage: 1.6, status: { id: "burning", duration: 6 }, animation: "2H_Melee_Attack_Chop" },
    { name: "Hammerslag", radius: 5.5, angle: 70, windup: 1.6, cooldown: 11, damage: 1.9, status: { id: "sundered", duration: 8 }, animation: "2H_Melee_Attack_Chop" },
  ],
};
/** Gammelmor Skygga kalder på dem, hun har opfostret. */
const SKYGGA: MonsterTraits = {
  phases: [
    { at: 1, say: "Gammelmor Skygga: »Jeg hørte dine fodtrin, før du blev født.«" },
    { at: 0.5, say: "Gammelmor Skygga: »Børn. Kom til mor.«", summon: { kind: "orc_bloodshaman", count: 1 } },
  ],
  heavy: [{ name: "Knoglering", radius: 7, angle: 360, windup: 2.4, cooldown: 17, damage: 1.7, status: { id: "slowed", duration: 4 }, animation: "Spellcast_Shoot" }],
  support: [heal("Moders sang", 0.12, 20), control("Navnenes greb", "rooted", 3)],
};
/** Barnas Guldtand (6.160): råber på hjælp, bliver bange og slår hårdere for det. */
const BARNAS: MonsterTraits = {
  poise: { share: 0.3, seconds: 5 },
  phases: [
    { at: 1, say: "Barnas Guldtand: »Vejen er min! Luften over den er også min! Det koster at trække vejret her!«" },
    { at: 0.6, say: "Barnas Guldtand: »Hvad betaler jeg jer for?! Kom her!«", summon: { kind: "barnas_warrior", count: 2 } },
    { at: 0.25, say: "Barnas Guldtand: »Det var Humbais idé! Alt sammen! Lad os tale om det!«", self: "blood_frenzy", selfSeconds: 20 },
  ],
  heavy: [
    { name: "Bomslag", radius: 5, angle: 120, windup: 1.6, cooldown: 12, damage: 1.8, animation: "2H_Melee_Attack_Spin" },
    { name: "Pengesækken", radius: 13, angle: 30, width: 2.5, charge: true, from: 5, windup: 1.4, cooldown: 16, damage: 1.5, status: { id: "stunned", duration: 1 }, animation: "2H_Melee_Attack_Chop" },
  ],
};
/** Jernborgens blodsejdere. */
const BLOODSHAMAN: MonsterTraits = {
  support: [heal("Blodets kor", 0.25), ward("Hudens værn", "protected", 8), buff("Krigstrommen", "blood_frenzy", 10)],
};
const IRONGUARD: MonsterTraits = { mind: "trained", heavy: [{ name: "Skulderstød", radius: 10, angle: 30, width: 2, charge: true, from: 4, windup: 1.2, cooldown: 18, damage: 1.1, animation: "2H_Melee_Attack_Chop" }] };
const CHAMPION: MonsterTraits = { mind: "trained", heavy: [{ name: "Livvagtens sving", radius: 4.5, angle: 140, windup: 1.4, cooldown: 14, damage: 1.5, animation: "2H_Melee_Attack_Spin" }] };

export const TACTIC_TRAITS: Readonly<Record<string, MonsterTraits>> = {
  // Dyrene i Dalen.
  wild_boar: { heavy: [charge("Stormløb", 13, 1.1)] },
  boar_sow: { heavy: [charge("Stormløb", 13, 1.1)] },
  tusker: { heavy: [charge("Ornens stormløb", 15, 1.2, 1)] },
  rut_stag: { heavy: [charge("Gevirstød", 14, 1.1)] },
  grey_wolf: WOLF,
  winter_wolf: WOLF,
  fell_wolf: WOLF,
  copse_wolf: WOLF,
  dusk_wolf: WOLF,
  mast_boar: { heavy: [charge("Oldensvinets stormløb", 15, 1.2, 1)] },
  // Røvere og gobliner.
  crow_captain: { mind: "trained", support: [buff("Krage-Pers ordre", "battle_roar", 15)] },
  goblin_chief: { support: [buff("Snotgabs pisk", "battle_roar", 15)] },
  barnas_tollmaster: { support: [buff("Skillings takst", "battle_roar", 15)], heavy: [{ name: "Told i hovedet", radius: 4.5, angle: 90, windup: 1.5, cooldown: 13, damage: 1.6, animation: "2H_Melee_Attack_Chop" }] },
  barnas_hexer: { support: [heal("Klister og spyt", 0.22), control("Sumpklister", "rooted", 2.5)] },
  barnas_chief: BARNAS,
  humbai_seer: { support: [ward("Det lukkede øje", "protected", 8), heal("Dybt åndedrag", 0.24)] },
  // De døde: de fleste tænker ikke, men nogle husker, hvordan man kæmper.
  skeleton_captain: { mind: "trained" },
  skeleton_king: { mind: "trained" },
  skeleton_mage: { support: [ward("Skyggeværn", "protected", 8)] },
  skeleton_necromancer: { support: [heal("Knoglesyning", 0.22), control("Gravens greb", "rooted", 2.5)] },
  cloister_monk: MONK,
  cloister_guard: { mind: "trained" },
  black_abbot: { mind: "trained", support: [control("Bandlysning", "silenced", 3), buff("Den sorte messe", "battle_roar", 15)] },
  barrow_warrior: { mind: "trained" },
  // Krypten under klosteret.
  bone_scribe: { mind: "trained", support: [control("Skrevet fast", "rooted", 2.5)] },
  kings_hird: { mind: "trained" },
  nameless_king: { mind: "trained" },
  // Jernkæberne.
  orc_shaman: SHAMAN,
  orc_warlord: GRASHK,
  orc_lieutenant: VORGUL,
  orc_smith: DRUGGA,
  orc_matriarch: SKYGGA,
  orc_archer: { mind: "trained" },
  orc_ironguard: IRONGUARD,
  orc_bloodshaman: BLOODSHAMAN,
  orc_champion: CHAMPION,
  // Vampyrfyrstens hof.
  vampire_thrall: { mind: "mindless" },
  vampire_alchemist: { support: [heal("Blodtransfusion", 0.22), buff("Rødt bryg", "blood_frenzy", 10)] },
  vampire_librarian: { support: [control("Stilhed!", "silenced", 3.5)] },
  gargoyle: { mind: "mindless" },
  werewolf: WOLF,
  bat: { mind: "beast" },
  giant_bat: { mind: "beast" },
  spider: { mind: "beast" },
  spider_weaver: { mind: "beast", support: [control("Spindelfælde", "rooted", 3)] },
  // Fangekælderen.
  chain_hound: WOLF,
  sewer_rat: { mind: "beast" },
  rat_king: { mind: "beast" },
  blood_tapper: { support: [heal("Aftapning", 0.22), control("Lammende serum", "rooted", 3)] },
  ghoul: WOLF,
  bone_warden: { mind: "trained" },
  bone_choir: { mind: "trained", support: [buff("Knoglesalme", "battle_roar", 15), ward("Benvæv", "protected", 8)] },
  kin_knight: { mind: "trained" },
  progenitor: { mind: "trained" },
  // Frostalferne.
  frostalf_priest: { support: [heal("Nordlysets kys", 0.24), ward("Rimskjold", "protected", 8)] },
  frostalf_lightwarden: { support: [heal("Nordlysets favn", 0.28), ward("Lysværn", "protected", 8)] },
  frostalf_tidemage: { support: [control("Isgreb", "rooted", 3)] },
  frostalf_rimemage: { support: [control("Frysning", "frozen", 1.5, 28)] },
  frostalf_judge: { support: [control("Dommens tavshed", "silenced", 3)] },
};

/** Lægger det oven i monstrene; en sjælden variant uden sit eget får det samme som sit forbillede. */
export function withTactics(defs: readonly MonsterDef[]): MonsterDef[] {
  const base = new Map(defs.flatMap((d) => (d.rareVariant ? [[d.rareVariant, d.kind] as const] : [])));
  return defs.map((def) => {
    const extra = TACTIC_TRAITS[def.kind] ?? TACTIC_TRAITS[base.get(def.kind) ?? ""];
    return extra ? { ...def, traits: { ...def.traits, ...extra } } : def;
  });
}
