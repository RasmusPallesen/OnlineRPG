import type { MonsterCamp } from "./spawns";
import { monasteryPoint } from "./monastery";
import { LAKE_JETTY, VALLEY_LAKE, townPoint } from "./valley";
import type { MonsterKind } from "../combat/monsters";

/**
 * Monstrenes lejre i Dalen (niveau 1-10, 6.139). Rækkefølgen er rejsen: markerne og laden, møllens mark, røverne ved
 * vejen, kirkegården, skoven syd for floden, engen med lygtemænd og til sidst skovsøen og klosteret.
 * Lejre ved byen er skrevet i byens koordinater (a langs floden mod øst, b væk fra den mod nord, se floddal.ts).
 */
const round = (v: number) => Math.round(v * 10) / 10;
const many = (kind: MonsterKind, n: number): MonsterKind[] => Array<MonsterKind>(n).fill(kind);
const at = (id: string, p: { x: number; z: number }, radius: number, monsters: MonsterKind[]): MonsterCamp => ({ id, x: round(p.x), z: round(p.z), radius, monsters });
const town = (id: string, a: number, b: number, radius: number, monsters: MonsterKind[]) => at(id, townPoint(a, b), radius, monsters);
const cloister = (id: string, e: number, n: number, radius: number, monsters: MonsterKind[]) => at(id, monasteryPoint(e, n), radius, monsters);
/** Et punkt `out` meter fra skovsøens bred, i retningen `angle` (0 = mod nord). */
const shore = (angle: number, out: number) => ({ x: VALLEY_LAKE.x + Math.sin(angle) * (VALLEY_LAKE.r + out), z: VALLEY_LAKE.z + Math.cos(angle) * (VALLEY_LAKE.r + out) });

export const FLODDAL_CAMPS: readonly MonsterCamp[] = [
  // Niveau 1-2: rotterne i marken og kålen, flagermusene over stubmarken ved Vestergård.
  town("hvedemarken", 163, 96, 17, many("field_rat", 7)),
  town("kaalmarken", 58, 139, 14, many("field_rat", 5)),
  town("stubmarken", -174, 129, 13, many("barn_bat", 6)),
  town("soendergaards_lade", 62, -122, 8, many("barn_bat", 4)),
  // Niveau 3-4: møllerotterne i den pløjede mark syd for floden.
  town("broedmarken", -34, -132, 13, many("mill_rat", 7)),
  town("rottemors_hul", -88, -146, 3, ["rat_mother", "mill_rat", "mill_rat"]),
  // Niveau 4-6: Kragebanden mellem vejen til passet og floden.
  town("kragernes_udkig", -232, 52, 9, many("crow_robber", 5)),
  town("kragernes_lejr", -290, 96, 11, [...many("crow_robber", 4), ...many("crow_archer", 3)]),
  town("krage_pers_baal", -330, 128, 5, ["crow_captain", "crow_archer", "crow_archer"]),
  // Niveau 5: de rastløse bag kirken, inden for kirkegårdsmuren.
  town("kirkegaarden_oest", 14, 74, 4, many("restless_dead", 4)),
  town("kirkegaarden_vest", -14, 74, 4, many("restless_dead", 4)),
  // Niveau 6-7: bjørnene i skoven og lygtemændene på engen.
  town("bjoerneskoven", 178, -200, 16, many("brown_bear", 4)),
  town("honningskoven", 262, -170, 14, many("brown_bear", 3)),
  town("lygteengen", -196, -150, 14, many("will_o_wisp", 6)),
  // Niveau 7-8: skovsøen.
  at("noekkens_bred", { x: LAKE_JETTY.x + Math.sin(LAKE_JETTY.rotY + Math.PI) * 19 + Math.cos(LAKE_JETTY.rotY) * 24, z: LAKE_JETTY.z + Math.cos(LAKE_JETTY.rotY + Math.PI) * 19 - Math.sin(LAKE_JETTY.rotY) * 24 }, 2, ["noekken"]),
  at("soebredden", shore(-0.05, 26), 9, many("will_o_wisp", 5)),
  // Niveau 8-10: klosteret.
  cloister("klosterets_kirkegaard", 22, 28, 7, many("cloister_monk", 5)),
  cloister("klostergaarden", -7, -23, 6, many("cloister_monk", 4)),
  cloister("klosterkirken", -9, -0.5, 3, many("cloister_guard", 4)),
  cloister("klosterets_kor", 20.5, 0.5, 1, ["black_abbot"]),
];
