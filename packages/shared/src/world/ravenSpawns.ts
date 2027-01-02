import type { MonsterKind } from "../combat/monsters";
import { LUMBER_YARD } from "./ravenCamp";
import type { SpawnRow, SpawnWhen } from "./spawns";

/**
 * Skovbrynets dyr (6.197). Om dagen er der skovulve, svin og hjorte et stykke fra vejen. Om natten lægger skovulvene sig,
 * og de mørke ulve går rundt om lejrens gærde, tømmerpladsen og på vejen. Hver flok har en rundtur, som er fundet med
 * en søgning og holdes på plads af ravenSpawns.test.ts: fri, tør og uden for det, questene sender folk hen til om dagen.
 */
const DAY: SpawnWhen = { time: "day" };
const NIGHT: SpawnWhen = { time: "night" };

function flock(id: string, beasts: Partial<Record<MonsterKind, number>>, when: SpawnWhen | undefined, route: Array<[x: number, z: number]>): SpawnRow {
  const members = Object.entries(beasts).map(([kind, count]) => ({ kind, count: count! }));
  return {
    id: `ravenwood_${id}`, zone: "ravenwood", x: route[0]![0], z: route[0]![1], radius: 4, mode: "fixed", members, max: members.reduce((n, m) => n + m.count, 0), respawn: 90, jitter: 0.3, enabled: true,
    ...(when && { when }),
    // Svinene går hver for sig; resten følges ad.
    territory: { route, ...(!beasts.mast_boar && { together: true }) },
  };
}

export const RAVEN_SPAWNS: readonly SpawnRow[] = [
  flock("ulve_nordoest", { copse_wolf: 2 }, DAY, [[-1220, -99], [-1229, -62], [-1260, -49], [-1277, -62], [-1287, -82], [-1288, -109], [-1267, -129], [-1236, -109]]),
  flock("ulve_lien", { copse_wolf: 2 }, DAY, [[-963, 49], [-981, 85], [-1009, 86], [-1035, 83], [-1041, 41], [-1025, 22], [-1000, 22], [-988, 24]]),
  flock("ulve_syd", { copse_wolf: 2 }, DAY, [[-1058, -602], [-1060, -577], [-1087, -571], [-1108, -571], [-1129, -590], [-1114, -621], [-1096, -629], [-1060, -623]]),
  flock("ulve_stien", { copse_wolf: 2 }, DAY, [[-1268, -561], [-1274, -530], [-1295, -532], [-1325, -540], [-1333, -557], [-1319, -581], [-1301, -606], [-1278, -589]]),
  flock("ulve_oegene", { copse_wolf: 2 }, DAY, [[-898, -65], [-911, -35], [-935, -32], [-969, -41], [-972, -60], [-962, -82], [-931, -100], [-909, -81]]),
  flock("svin_toemmer", { mast_boar: 3 }, undefined, [[-1262, -403], [-1272, -374], [-1296, -375], [-1308, -390], [-1307, -405], [-1290, -430], [-1270, -411]]),
  flock("svin_vejen", { mast_boar: 3 }, undefined, [[-1122, -313], [-1126, -289], [-1146, -279], [-1166, -304], [-1167, -314], [-1156, -334], [-1127, -334]]),
  flock("svin_nord", { mast_boar: 3 }, undefined, [[-1198, -10], [-1208, 8], [-1223, 23], [-1252, -2], [-1249, -29], [-1238, -37], [-1209, -35]]),
  flock("svin_sydvest", { mast_boar: 3 }, undefined, [[-990, -559], [-998, -549], [-1033, -539], [-1047, -548], [-1040, -576], [-1027, -600], [-1007, -597]]),
  flock("svin_vest", { mast_boar: 3 }, undefined, [[-894, -210], [-915, -179], [-934, -185], [-943, -193], [-946, -210], [-939, -233], [-911, -226]]),
  flock("hinder_nord", { red_deer: 4 }, undefined, [[-1035, 105], [-1052, 130], [-1078, 141], [-1111, 130], [-1117, 99], [-1091, 71], [-1055, 83]]),
  flock("hinder_syd", { red_deer: 4 }, undefined, [[-1138, -681], [-1139, -655], [-1168, -649], [-1200, -673], [-1189, -699], [-1169, -726], [-1153, -712]]),
  flock("hinder_vest", { red_deer: 4 }, undefined, [[-868, -290], [-876, -268], [-905, -266], [-923, -276], [-925, -295], [-910, -318], [-888, -308]]),
  flock("hjorte_oest", { stag: 1, red_deer: 2 }, undefined, [[-1287, -29], [-1303, -4], [-1338, 5], [-1345, -1], [-1350, -27], [-1325, -55], [-1295, -42]]),
  flock("nat_lejren", { dusk_wolf: 2 }, NIGHT, [[-1054, -154], [-1077, -137], [-1092, -128], [-1124, -100], [-1150, -115], [-1177, -131], [-1166, -157], [-1158, -190], [-1161, -216], [-1121, -231], [-1096, -206], [-1064, -189]]),
  flock("nat_toemmer", { dusk_wolf: 2 }, NIGHT, [[-1129, -455], [-1139, -424], [-1151, -402], [-1189, -397], [-1211, -393], [-1238, -423], [-1251, -459], [-1223, -476], [-1215, -494], [-1184, -493], [-1163, -491], [-1140, -483]]),
  flock("nat_vejen", { dusk_wolf: 2 }, NIGHT, [[-1011, -354], [-1008, -334], [-1045, -321], [-1069, -337], [-1082, -358], [-1060, -374], [-1040, -394], [-1009, -378]]),
  flock("nat_nord", { dusk_wolf: 2 }, NIGHT, [[-1146, -25], [-1149, 5], [-1170, 18], [-1207, -3], [-1226, -8], [-1201, -45], [-1188, -58], [-1142, -46]]),
  flock("nat_vest", { dusk_wolf: 2 }, NIGHT, [[-883, -139], [-911, -99], [-936, -93], [-960, -90], [-975, -120], [-965, -152], [-937, -175], [-909, -158]]),
  // Hugstnissen kommer frem, når det er mørkt, og ser efter sin skål.
  { id: "ravenwood_hugstnissen", zone: "ravenwood", x: LUMBER_YARD.x - 20, z: LUMBER_YARD.z - 1, radius: 1, mode: "fixed", members: [{ kind: "lumber_nisse", count: 1 }], max: 1, respawn: 240, jitter: 0.3, enabled: true, when: NIGHT },
];
