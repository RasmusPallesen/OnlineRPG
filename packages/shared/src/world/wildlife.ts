import type { MonsterKind } from "../combat/monsters";
import type { SpawnRow, SpawnWhen } from "./spawns";
import { TERRITORY_ROUTES, TERRITORY_ROWS } from "./wildlifeTerritories";

/**
 * Dalens vilde natur (6.145): hvor dyrene og nattens væsner holder til, og hvornår de er der. Selve dyrene står i
 * combat/wildlifeSeed.ts. Rejsen er den samme som i lejrene: niveau 2-6 omkring Floddal, 6-9 i midten og ved skovsøen
 * og 10-12 vest for Karavanepladsen. Pladserne er fundet med en søgning og holdes på plads af wildlife.test.ts: tørt og
 * frit, uden for vejens og markernes rækkevidde, og ikke oven i de lejre, questene bruger.
 *
 * `when` styrer tiden (updateWhen i ZoneWorld): dyr kommer og går kun, når ingen ser dem.
 *
 * De fleste har et revir, de går rundt i (6.154): pladserne her har en rækkevidde (`reach`), og rundturene selv og de
 * mange øvrige revirer lægges af server/scripts/territories.ts i wildlifeTerritories.ts.
 */

const NIGHT: SpawnWhen = { time: "night" };
/** Slangerne ligger i dvale om vinteren og soler sig om dagen. */
const SNAKES: SpawnWhen = { time: "day", seasons: ["forår", "sommer", "efterår"] };
/** De nye bjørne går i hi. Bjørnene, som questene spørger efter, bliver ude hele året. */
const AWAKE: SpawnWhen = { seasons: ["forår", "sommer", "efterår"] };
/** Soen med de små: født i foråret og store nok til at gå selv, når bladene falder. */
const YOUNG: SpawnWhen = { seasons: ["forår", "sommer"] };
const RUT: SpawnWhen = { seasons: ["efterår"] };
const WINTER: SpawnWhen = { seasons: ["vinter"] };

type Beasts = Partial<Record<MonsterKind, number>>;
/** En flok eller nogle enlige dyr på et sted. */
export interface WildlifePlace {
  id: string;
  x: number;
  z: number;
  radius: number;
  beasts: Beasts;
  when?: SpawnWhen;
  respawn: number;
  /** Revirets størrelse (m fra midten); 0 = de bliver ved deres plads. */
  reach: number;
}

/** Så stort et revir har de forskellige dyr. Goblinerne holder sig ved hullet og nisserne ved gården. */
const REACH: Readonly<Record<string, number>> = {
  roe_deer: 85, red_deer: 95, stag: 100, rut_stag: 55, viper: 24, black_viper: 24, river_viper: 24, wild_boar: 75, boar_sow: 45, tusker: 85,
  grey_wolf: 110, winter_wolf: 105, fell_wolf: 115, brown_bear: 85, grey_bear: 90, cold_wisp: 70, grave_wisp: 70, goblin: 50, goblin_raider: 60,
};
/** Dem, der følges ad i flok. Resten går alene. */
const HERDS: ReadonlySet<string> = new Set(["roe_deer", "red_deer", "stag", "boar_sow", "grey_wolf", "winter_wolf", "fell_wolf", "goblin", "goblin_raider"]);
const RESTLESS: ReadonlySet<string> = new Set(["cold_wisp", "grave_wisp"]);

const herd = (id: string, x: number, z: number, radius: number, beasts: Beasts, when?: SpawnWhen, respawn = 90): WildlifePlace => ({
  id, x, z, radius, beasts, respawn, reach: REACH[Object.keys(beasts)[0]!] ?? 0, ...(when && { when }),
});

export const WILDLIFE_PLACES: readonly WildlifePlace[] = [
  // --- Hjortevildt. Rådyr ved byen, hinder på engene længere ude og kronhjorte i skovbrynet. ---
  herd("raadyr_enge", 1500, -60, 14, { roe_deer: 4 }),
  herd("raadyr_syd", 1935, -425, 14, { roe_deer: 4 }),
  herd("raadyr_nord", 1850, 190, 14, { roe_deer: 4 }),
  herd("raadyr_vest", 1299, -212, 14, { roe_deer: 3 }),
  herd("raadyr_soevejen", 1127, -433, 14, { roe_deer: 4 }),
  // Når sneen ligger, søger rådyrene ned til markerne.
  herd("raadyr_vinter", 1720, 140, 12, { roe_deer: 4 }, WINTER),
  herd("hinder_aasen", 1016, 321, 16, { red_deer: 5 }),
  herd("hinder_engen", 752, -304, 16, { red_deer: 5 }),
  herd("hinder_dalen", 379, -42, 16, { red_deer: 5 }),
  herd("hinder_nord", 335, 1102, 16, { red_deer: 5 }),
  herd("hinder_passet", -420, 1250, 16, { red_deer: 4 }),
  herd("hinder_vest", -908, 556, 16, { red_deer: 4 }),
  herd("hjorte_midt", 620, 480, 14, { stag: 1, red_deer: 2 }),
  herd("hjorte_soen", -120, -873, 14, { stag: 1, red_deer: 2 }),
  herd("hjorte_nord", -150, 1050, 14, { stag: 2, red_deer: 1 }),
  // Brunsten: hjortene samles på faste pladser om efteråret.
  herd("brunst_midt", 850, -102, 13, { rut_stag: 2, red_deer: 1 }, RUT),
  herd("brunst_nord", 77, 879, 13, { rut_stag: 2, red_deer: 1 }, RUT),
  herd("brunst_syd", 640, -1067, 13, { rut_stag: 3 }, RUT),
  // --- Slanger på brinkerne: hugorme ved Floddal, de sorte ved skovsøen og kobberormene oppe ad floden. ---
  herd("hugorme_floden", 1580, -49, 9, { viper: 4 }, SNAKES, 70),
  herd("hugorme_broen", 2015, -163, 9, { viper: 4 }, SNAKES, 70),
  herd("hugorme_aaen", 1456, 62, 9, { viper: 4 }, SNAKES, 70),
  herd("slanger_midtfloden", 682, 89, 6, { black_viper: 3 }, SNAKES, 70),
  herd("slanger_baekken", 300, 209, 9, { black_viper: 3 }, SNAKES, 70),
  herd("slanger_soe_oest", -264, -1480, 9, { black_viper: 4 }, SNAKES, 70),
  herd("slanger_soe_vest", -471, -1417, 9, { black_viper: 4 }, SNAKES, 70),
  herd("slanger_soe_syd", -292, -1508, 9, { black_viper: 3 }, SNAKES, 70),
  herd("kobberorme_oest", -142, 275, 9, { river_viper: 3 }, SNAKES, 70),
  herd("kobberorme_floden", -820, 682, 9, { river_viper: 3 }, SNAKES, 70),
  herd("kobberorme_nord", -1094, 866, 9, { river_viper: 3 }, SNAKES, 70),
  // --- Vildsvin ---
  herd("vildsvin_egene", 1666, -411, 13, { wild_boar: 4 }),
  herd("vildsvin_vest", 1163, 223, 13, { wild_boar: 4 }),
  herd("vildsvin_nord", 1950, 375, 13, { wild_boar: 3 }),
  herd("vildsvin_soevejen", 1230, -650, 13, { wild_boar: 4 }),
  herd("vildso_oest", 2080, -480, 6, { boar_sow: 1, piglet: 4 }, YOUNG),
  herd("vildso_vest", 1443, 314, 6, { boar_sow: 1, piglet: 5 }, YOUNG),
  herd("orner_nord", 250, 620, 13, { tusker: 3 }),
  herd("orner_vest", -900, 268, 13, { tusker: 3 }),
  herd("orner_syd", 820, -900, 13, { tusker: 3 }),
  // --- Ulve. Hver flok har et par hinder i nærheden at jage. ---
  herd("ulve_midt", 981, -538, 14, { grey_wolf: 4 }),
  herd("ulve_nord", 900, 560, 14, { grey_wolf: 4 }),
  herd("ulve_soen", -700, -1150, 14, { grey_wolf: 4 }),
  herd("ulve_soevejen", 224, -541, 14, { grey_wolf: 4 }),
  herd("bytte_midt", 962, -508, 8, { red_deer: 2 }, undefined, 240),
  herd("bytte_nord", 900, 596, 8, { red_deer: 2 }, undefined, 240),
  herd("bytte_soevejen", 188, -541, 8, { red_deer: 2 }, undefined, 240),
  // Vinteren driver flokkene ned fra højlandet, helt ned mod Floddal.
  herd("vinterulve_marken", 1600, 260, 12, { winter_wolf: 4 }, WINTER),
  herd("vinterulve_syd", 1700, -591, 12, { winter_wolf: 4 }, WINTER),
  herd("vinterulve_vest", 1071, 105, 12, { winter_wolf: 4 }, WINTER),
  herd("fjeldulve_syd", -420, 60, 14, { fell_wolf: 4 }),
  herd("fjeldulve_nord", -150, 1380, 14, { fell_wolf: 4 }),
  herd("fjeldulve_passet", -1150, 1480, 14, { fell_wolf: 4 }),
  herd("fjeldulve_vest", -1077, 434, 14, { fell_wolf: 4 }),
  // --- Bjørne ---
  herd("bjoerne_syd", 1375, -775, 14, { brown_bear: 3 }, AWAKE),
  herd("bjoerne_nord", 1300, 480, 14, { brown_bear: 3 }, AWAKE),
  herd("graabjoerne_vest", -1250, 150, 14, { grey_bear: 3 }, AWAKE),
  herd("graabjoerne_nord", 350, 1400, 14, { grey_bear: 3 }, AWAKE),
  // --- Nat: kolde lys over vandet og de våde enge ---
  herd("kolde_lys_floden", 1199, 54, 13, { cold_wisp: 4 }, NIGHT, 60),
  herd("kolde_lys_engen", 1900, -470, 13, { cold_wisp: 4 }, NIGHT, 60),
  herd("kolde_lys_soen", -427, -1328, 12, { cold_wisp: 4 }, NIGHT, 60),
  herd("kolde_lys_soestien", 519, -845, 12, { cold_wisp: 3 }, NIGHT, 60),
  herd("kolde_lys_baekken", 880, -6, 13, { cold_wisp: 4 }, NIGHT, 60),
  herd("doedningelys_floden", -658, 486, 12, { grave_wisp: 3 }, NIGHT, 60),
  herd("doedningelys_hoejen", -420, 540, 12, { grave_wisp: 3 }, NIGHT, 60),
  // --- Nat: goblinerne kommer op af deres huller ---
  herd("gobliner_oest", 1480, -411, 9, { goblin: 4, goblin_archer: 1 }, NIGHT, 70),
  herd("gobliner_nord", 1677, 317, 9, { goblin: 4, goblin_archer: 1 }, NIGHT, 70),
  herd("gobliner_vest", 1188, 305, 9, { goblin: 3, goblin_archer: 2 }, NIGHT, 70),
  herd("gobliner_soevejen", 1008, -735, 9, { goblin: 3, goblin_archer: 2 }, NIGHT, 70),
  herd("snotgabs_hule", 1120, 480, 6, { goblin_chief: 1, goblin_archer: 2, goblin: 1 }, NIGHT, 240),
  herd("goblinroevere_vejen", 157, 485, 9, { goblin_raider: 4 }, NIGHT, 70),
  herd("goblinroevere_syd", -308, -55, 9, { goblin_raider: 4 }, NIGHT, 70),
  herd("goblinroevere_nord", -850, 1180, 9, { goblin_raider: 4 }, NIGHT, 70),
  // --- Nat: nisserne. Én ved hver gård året rundt og flere, når vinteren driver dem ind til folk. ---
  herd("nisse_soendergaard", 1685, -238, 6, { farm_nisse: 1 }, NIGHT, 240),
  herd("nisse_vestergaard", 2010, -27, 6, { farm_nisse: 1 }, NIGHT, 240),
  herd("nisse_marken", 1684, 60, 6, { farm_nisse: 1 }, NIGHT, 240),
  herd("vinternisser_soendergaard", 1683, -240, 6, { farm_nisse: 2 }, { time: "night", seasons: ["vinter"] }, 240),
  herd("vinternisser_vestergaard", 2008, -25, 6, { farm_nisse: 2 }, { time: "night", seasons: ["vinter"] }, 240),
  herd("vinternisser_marken", 1682, 62, 6, { farm_nisse: 2 }, { time: "night", seasons: ["vinter"] }, 240),
  herd("skovnisser_egene", 1380, -480, 8, { forest_nisse: 3 }, NIGHT, 240),
  herd("skovnisser_soen", 44, -969, 8, { forest_nisse: 3 }, NIGHT, 240),
  herd("skovnisser_nord", 576, 691, 8, { forest_nisse: 3 }, NIGHT, 240),
];

const row = (p: Omit<WildlifePlace, "reach">, territory?: SpawnRow["territory"]): SpawnRow => {
  const members = Object.entries(p.beasts).map(([kind, count]) => ({ kind, count: count! }));
  return {
    id: `valley_vild_${p.id}`, zone: "valley", x: p.x, z: p.z, radius: p.radius, mode: "fixed", members, max: members.reduce((n, m) => n + m.count, 0),
    respawn: p.respawn, jitter: 0.3, enabled: true, ...(p.when && { when: p.when }), ...(territory && { territory }),
  };
};

/** Fraktionsløse vandringsmænd ved landevejen (6.146): de passer sig selv, til nogen slår på dem. */
export const WANDERER_SPAWNS: readonly SpawnRow[] = [
  row(herd("lejesvend_vejen", 590, 180, 6, { road_sellsword: 1 }, undefined, 180)),
  row(herd("lejesvend_pladsen", -235, 375, 6, { road_sellsword: 1 }, undefined, 180)),
];

export const WILDLIFE_SPAWNS: readonly SpawnRow[] = [
  ...WILDLIFE_PLACES.map((p) => {
    const route = TERRITORY_ROUTES[p.id];
    const lead = Object.keys(p.beasts)[0]!;
    return row(p, route && { route, ...(HERDS.has(lead) && { together: true }), ...(RESTLESS.has(lead) && { restless: true }) });
  }),
  ...TERRITORY_ROWS.map((r) => row({ ...r, radius: r.territory.dance ?? 6, respawn: r.territory.dance ? 240 : 90, when: r.when && { AWAKE, SNAKES, NIGHT }[r.when] }, r.territory)),
];
