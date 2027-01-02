import type { MonsterDef } from "./monsters";
import { natural } from "./natural";
import { rareOf } from "./wildlifeSeed";

/**
 * STARTDATA for Skovbrynet i Ravneskoven, niveau 12-13 (6.197); lægges i databasen som resten af DEFAULT_MONSTERS.
 * Hvor og hvornår de er der, står i world/ravenSpawns.ts.
 */
const beast = { faction: "dalens_dyr", attackInterval: 1.8, attackAnimation: "1H_Melee_Attack_Slice_Diagonal", respawn: 80 } as const;

const COMMON: readonly MonsterDef[] = [
  { ...beast, kind: "copse_wolf", name: "Skovulv", level: 12, maxHp: 415, damage: natural(29, 39), attackRange: 2.2, aggroRadius: 11, xp: 335, model: "wolf", scale: 1.1, socialRadius: 14, roam: 15, onHit: { status: "bleeding", chance: 0.2, duration: 8, value: 7 }, rareVariant: "rare_copse_wolf", traits: { territorial: { radius: 17, say: "*knurrer*" }, hunts: ["red_deer", "stag"] } },
  // Om natten kommer de helt op til gærdet. De er ikke bange for bålet, kun for mænd med økser.
  { ...beast, kind: "dusk_wolf", name: "Mørk ulv", level: 13, maxHp: 480, damage: natural(33, 43), attackRange: 2.3, aggroRadius: 13, xp: 375, model: "wolf_dark", scale: 1.24, socialRadius: 16, roam: 15, onHit: { status: "bleeding", chance: 0.24, duration: 8, value: 8 }, rareVariant: "rare_dusk_wolf", traits: { territorial: { radius: 19, say: "*knurrer dybt*" }, hunts: ["red_deer", "stag"] } },
  { ...beast, kind: "mast_boar", name: "Oldensvin", level: 12, maxHp: 530, damage: natural(32, 42), attackRange: 2.6, attackInterval: 2.4, aggroRadius: 8, xp: 350, model: "boar", scale: 1.3, socialRadius: 5, roam: 11, onHit: { status: "bleeding", chance: 0.2, duration: 8, value: 7 }, rareVariant: "rare_mast_boar", traits: { territorial: { radius: 14, say: "*skraber i jorden*" } } },
];

/** De meget sjældne slægtninge, som i Dalen. */
const RARE = [["copse_wolf", "Halvøre"], ["dusk_wolf", "Fyrstens Hund"], ["mast_boar", "Agernkongen"]] as const;

export const RAVEN_MONSTERS: readonly MonsterDef[] = [
  ...COMMON,
  ...RARE.map((r) => rareOf(COMMON, r)),
  // Nissen, der er flyttet ind hos skovhuggerne og er utilfreds med grøden.
  { kind: "lumber_nisse", name: "Hugstnissen", faction: "nisserne", model: "nisse", level: 12, maxHp: 620, damage: [30, 40], attackRange: 2.2, attackInterval: 2, aggroRadius: 6, attackAnimation: "1H_Melee_Attack_Chop", xp: 150, scale: 0.56, socialRadius: 0, roam: 4, respawn: 240, traits: { chatter: [
    { say: "Ingen smørklat. Igen." },
    { say: "Syv mand gik. Syv skåle stod tilbage. Jeg spiste de seks." },
    { say: "Den store eg talte i søvne. Nu er der ingen, der gør det." },
    { say: "Jeg flyttede ind hos dem for varmens skyld. Ikke for kokkens." },
    { say: "Hørte du nogen kalde? Nej? Det gjorde jeg heller ikke. Vi hørte det ikke." },
    { say: "De satte økserne pænt. Skovhuggere sætter aldrig økserne pænt." },
    { say: "Man kan ikke fælde et træ, der er ældre end ens navn. Nå, det kan man så." },
    { say: "Der er sne i grøden. Det er i det mindste noget nyt.", season: "vinter" },
  ] } },
  // Skovvagten: Hedevogterne, der er flyttet med. NPC-vagterne i lejren kæmper som denne.
  { kind: "forest_guard", name: "Skovvagt", faction: "hedevogterne", level: 14, maxHp: 1600, damage: [22, 31], attackRange: 2.6, attackInterval: 2.2, aggroRadius: 16, xp: 280, attackAnimation: "1H_Melee_Attack_Chop", model: "human_male", socialRadius: 25, respawn: 60, traits: { guard: true } },
];
