import type { ThingKind } from "./floddal";
import type { CampThingKind } from "./tradeCamp";
import { FORT } from "./fort";

/**
 * Orkernes spor i Dalen (6.142): Jernkæbeklanen er på vej. Bag stenskredet samler hæren sig, og foran det ligger deres
 * fortrop. Her står kun tingene og deres pladser, så server og klient bygger det samme; monstrene er i orcCamps.ts.
 * Jo tættere på passet, jo tydeligere spor: ved Floddal er det en kold bålplads og en totem hos røverne, ved
 * Karavanepladsen brændte vogne og faner, og ved skredet er de i gang med at grave.
 */
export const ORC_THINGS = {
  orc_tent: [3.4, 2.4, 3.4],
  orc_totem: [0.6, 3.2, 0.6],
  orc_banner: [0.3, 4.2, 0.3],
  palisade: [3.2, 2.2, 0.5],
  war_drum: [1.5, 1.4, 1.5],
  burnt_wagon: [2.2, 1.2, 4.2],
  /** En forladt bålplads. */
  cold_fire: [1.4, 0, 1.4],
  orc_fire: [1.5, 0.5, 1.5],
  weapon_rack: [2, 1.4, 0.6],
  black_arrows: [0.8, 0, 0.8],
  standing_stone: [0.9, 2.4, 0.6],
  dolmen: [3.4, 2.1, 2.8],
  /** Den friske jord ved skredet, med planker og hakker. */
  dig: [4.6, 1.1, 3.2],
  // Fortroppens lejr og Jernborgen (6.154).
  /** Udkigstårn på fire stolper. */
  watchtower: [2.8, 6.4, 2.8],
  /** Løjtnantens store telt af skind. */
  command_tent: [6.4, 3.6, 5],
  /** Spidse pæle, der læner sig udad. */
  spikes: [3, 1.1, 1],
  /** Bur af jern og stammer. */
  cage: [2.2, 2.3, 2.2],
  /** Ildfad på tre ben. */
  brazier: [0.8, 1.1, 0.8],
  /** Grashks sæde af skjolde, kæber og en karavanevogn. */
  orc_throne: [3, 3, 2.2],
  /** Esse med blæsebælg og ambolt. */
  orc_forge: [3.4, 2, 2.2],
  /** Brikse i to lag. */
  bunk: [1.1, 1.7, 2.3],
  /** Byttet fra karavanerne. */
  spoils: [2.8, 1.2, 2],
} as const satisfies Record<string, readonly [number, number, number]>;
export type OrcThingKind = keyof typeof ORC_THINGS;

export interface OrcSite {
  id: string;
  x: number;
  z: number;
  /** Så langt ud vokser der ingen træer (m). */
  clear: number;
  /** Slags, plads i forhold til midten (m, verdens akser) og drejningen (0 = forsiden mod +z). */
  things: ReadonlyArray<readonly [OrcThingKind | CampThingKind | ThingKind, dx: number, dz: number, rotY: number]>;
}

const TAU = Math.PI * 2;
/** `n` ens ting i en ring med forsiden ind mod midten; `skip` er pladserne, der står tomme. */
const ringOf = (kind: OrcThingKind, n: number, r: number, turn = 0, skip: readonly number[] = []): OrcSite["things"] =>
  Array.from({ length: n }, (_, i) => i).filter((i) => !skip.includes(i)).map((i) => {
    const a = turn + (i / n) * TAU;
    return [kind, Math.sin(a) * r, Math.cos(a) * r, a + Math.PI] as const;
  });

export const ORC_SITES: readonly OrcSite[] = [
  // --- Lejrene ---
  {
    id: "fortroppen", x: -645, z: 1282, clear: 21,
    things: [
      ["orc_fire", 0, 0, 0], ...ringOf("orc_tent", 5, 9.5, 0.3, [3]), ...ringOf("palisade", 32, 16.5, 0, [16]),
      ["orc_totem", -3.4, 4.6, 0], ["orc_banner", 3.6, 5, 0], ["war_drum", -4.6, -3, 0.8], ["war_drum", 4.8, -2.4, -0.8], ["weapon_rack", 0.4, -7.6, 0],
      ["orc_banner", -5.4, -17.6, Math.PI], ["orc_banner", 5.4, -17.6, Math.PI],
      // Vorgul Halvkæbe har gjort lejren til en post (6.154): udkig, kommandotelt og pigge foran porten.
      ["watchtower", -9.6, -10.2, 0], ["watchtower", 11, 8.6, 0], ["command_tent", 0, 12.2, Math.PI], ["spoils", 6.6, 11.4, 2.6], ["cage", -11.8, 5.4, 1.2],
      ["brazier", -2.8, -14.6, 0], ["brazier", 2.8, -14.6, 0], ["spikes", -8.6, -18.4, 2.9], ["spikes", 8.6, -18.4, -2.9], ["spikes", -13.6, -15.2, 2.4], ["spikes", 13.6, -15.2, -2.4],
    ],
  },
  {
    id: "fortet", x: FORT.x, z: FORT.z, clear: 76,
    things: [
      // Foran hovedporten.
      ...[-1, 1].flatMap((s) => [["spikes", s * 10, -55, Math.PI], ["spikes", s * 14, -56, Math.PI], ["spikes", s * 20, -55.4, Math.PI - s * 0.2], ["spikes", s * 28, -55, Math.PI], ["brazier", s * 3.4, -54.2, 0], ["orc_banner", s * 8.8, -53.6, Math.PI], ["orc_totem", s * 7, -63, Math.PI]] as const),
      // Ydergården.
      ["orc_fire", 4, -30, 0], ["orc_tent", -8, -41, 0.6], ["orc_tent", -16, -42.5, 0.2], ["orc_tent", -25, -43, -0.2], ["orc_tent", 10, -20, -2.6], ["weapon_rack", -4, -21.5, 0], ["weapon_rack", 14, -44.5, 0],
      ["war_drum", 7.5, -46, 0.4], ["war_drum", -7.5, -46, -0.4], ["brazier", 18.6, -13.6, 0], ["brazier", 25.4, -13.6, 0], ["spoils", -33, -15.5, 0.8], ["burnt_wagon", -24, -15.6, 1.4], ["cage", 33, -15, 0], ["watchtower", 12, -14, 0],
      // Barakken og smedjen.
      ...[-42, -38.6, -29.4, -26].map((dz) => ["bunk", 31.6, dz, -Math.PI / 2] as const), ...[-42, -26].map((dz) => ["bunk", 25.6, dz, 0] as const), ["orc_fire", 29.6, -34, 0],
      ["orc_forge", -31.6, -28, Math.PI / 2], ["weapon_rack", -27, -33.6, 0], ["weapon_rack", -30.4, -22.6, Math.PI], ["brazier", -22, -33.2, 0], ["spoils", -24.6, -22.9, Math.PI],
      // Mellemgården og sejdhuset.
      ...[[17, 9], [24, 11.5], [31, 8], [33.5, 0], [29, -5.5]].map(([dx, dz], i) => ["orc_totem", dx!, dz!, i * 1.3] as const), ["orc_fire", 26, 3, 0], ["cage", -34, -5.6, 0], ["cage", -34, -1.6, 0], ["cage", -34, 2.4, 0], ["brazier", -16.6, 12.4, 0], ["brazier", -23.4, 12.4, 0],
      ["orc_tent", -14, -5, 0], ["orc_banner", -16, 13.8, Math.PI], ["orc_banner", -24, 13.8, Math.PI],
      ["orc_fire", -2.4, 3, 0], ["orc_totem", -6, 0, Math.PI / 2], ["orc_totem", -6, 6, Math.PI / 2], ["war_drum", 5.6, 8.4, -2.4], ["brazier", 7.6, -2.4, 0],
      // Tingpladsen.
      ["orc_throne", 6, 46, Math.PI], ["orc_banner", 1.6, 47, Math.PI], ["orc_banner", 10.4, 47, Math.PI], ["brazier", 2.6, 43.4, 0], ["brazier", 9.4, 43.4, 0], ["spoils", 14.6, 46, Math.PI], ["spoils", -3, 46.4, Math.PI],
      ...[-1, 1].flatMap((s) => [["war_drum", s * 34, 26, -s * 1.5], ["brazier", s * 34.4, 33, 0], ["orc_banner", s * 35.6, 29.5, -s * Math.PI * 0.5], ["orc_totem", s * 33, 40, -s * 2.2]] as const), ["cage", -33, 46, 0], ["weapon_rack", 24, 46.6, Math.PI],
    ],
  },
  { id: "sejdkredsen", x: -660, z: 1140, clear: 15, things: [["orc_fire", 0, 0, 0], ...ringOf("orc_totem", 7, 8, 0.2), ["war_drum", 3.4, 1.8, 0], ["orc_tent", -11, 2, 1.6]] },
  { id: "krigerposten", x: -740, z: 920, clear: 14, things: [["orc_fire", 0, 0, 0], ["orc_tent", -7, 3, 2], ["orc_tent", 6, 6, -2.4], ["weapon_rack", 5, -4, -0.9], ["orc_banner", -2.6, 6.4, 0], ...ringOf("palisade", 16, 11.5, 0, [6, 7, 8, 9, 10, 13, 2])] },
  { id: "stenbruddet", x: -560, z: 960, clear: 10, things: [["orc_fire", 0, 0, 0], ["orc_tent", 5.4, 4, -2.3], ["weapon_rack", -4.6, 2, 1.8], ["orc_banner", -1.5, 5.6, 0]] },
  { id: "spejderne_vest", x: -250, z: 680, clear: 9, things: [["cold_fire", 0, 0, 0], ["orc_tent", 4.6, 3, -2.2], ["black_arrows", -3, 1, 0]] },
  { id: "spejderne_oest", x: -600, z: 750, clear: 10, things: [["orc_fire", 0, 0, 0], ["orc_tent", -5, 2.6, 2], ["orc_totem", 3.8, 4.4, 0]] },
  // Kragernes smuglere bytter varer og kort med orkerne.
  { id: "smuglerlejren", x: -130, z: 490, clear: 13, things: [["campfire", 0, 0, 0], ["caravan", -8, 3, 0.6], ["tent_ridge", 6.5, 5.5, -2.3], ["crates", 4, -4, 0], ["barrels", -4.5, -4.2, 0], ["sacks", 1.2, 6, 0], ["orc_banner", -4.2, 7.4, 0]] },
  { id: "hoejen", x: -330, z: 620, clear: 14, things: [["dolmen", 0, 0, 0.4], ...ringOf("standing_stone", 9, 9.5, 0.15, [4])] },
  // --- Sporene ---
  { id: "vognen", x: 154, z: 347, clear: 5, things: [["burnt_wagon", 0, 0, 1.1], ["black_arrows", 3, 2, 0], ["cold_fire", -3.6, 2.6, 0]] },
  { id: "udkigget", x: -520, z: 530, clear: 5, things: [["cold_fire", 0, 0, 0], ["black_arrows", 2.6, -1, 0]] },
  { id: "fanen", x: -909, z: 877, clear: 4, things: [["orc_banner", 0, 0, 0], ["black_arrows", 1.8, 0.6, 0]] },
  { id: "advarslen", x: -1318, z: 1300, clear: 5, things: [["orc_totem", 0, 0, 0], ["orc_totem", 2.6, 2.2, 0], ["burnt_wagon", -4, 5, 0.4]] },
  // Ved Floddal er sporene små; dem, der ikke leder, går forbi.
  { id: "kragernes_gave", x: 2183, z: -98, clear: 3, things: [["orc_totem", 0, 0, 0]] },
  { id: "udsigten_over_byen", x: 1664, z: 168, clear: 4, things: [["cold_fire", 0, 0, 0], ["black_arrows", 2.4, 0.8, 0]] },
  { id: "totemet_ved_soen", x: -238, z: -1286, clear: 4, things: [["orc_totem", 0, 0, 0], ["cold_fire", 2.8, 0.6, 0]] },
  // Skredet: nogen graver fra den anden side.
  {
    id: "skredet", x: -2128, z: 2156, clear: 8,
    things: [["dig", 0, 0, 2.4], ["war_drum", 5.4, 3.8, 0], ["orc_banner", 7.4, 0.4, 0], ["orc_banner", -5.6, -6.6, 0], ["weapon_rack", 2.6, -6.2, 0.6], ["cold_fire", 8.4, -5, 0]],
  },
];

/** Bålene og ildfadene, der brænder: de ses langt væk om natten. `up` er ildens højde over jorden (m). */
export const ORC_FIRES = ORC_SITES.flatMap((s) => s.things.filter(([k]) => k === "orc_fire" || k === "campfire" || k === "brazier").map(([k, dx, dz]) => ({ x: s.x + dx, z: s.z + dz, up: k === "brazier" ? 0.95 : 0 })));

/** Er der ryddet for træer og sten her? */
export const orcCleared = (x: number, z: number) => ORC_SITES.some((s) => Math.abs(x - s.x) < s.clear && Math.abs(z - s.z) < s.clear && Math.hypot(x - s.x, z - s.z) < s.clear);

export const orcSite = (id: string) => ORC_SITES.find((s) => s.id === id)!;
/** Her slår de på tromme om natten: fortroppen begynder, og de andre svarer. */
export const WAR_DRUMS = [orcSite("fortroppen"), orcSite("skredet"), orcSite("fortet")].map(({ x, z }) => ({ x, z }));
