import type { CharacterModel } from "../constants";
import { MONSTERS, type MonsterKind } from "../combat/monsters";
import type { ItemStack } from "../items/inventory";
import { ITEMS, type ItemId } from "../items/items";
import type { FactionId } from "../factions";
import type { HouseId } from "../houses";
import type { Requirement } from "../progression";
import type { NpcId } from "./npcs";
import { NPCS } from "./npcs";
import type { ZoneId } from "../world/zones";

export type QuestObjective =
  | { type: "kill"; monster: MonsterKind; count: number }
  /** Genstandene skal være i tasken, når questen afleveres, og tages fra en. */
  | { type: "collect"; item: ItemId; count: number }
  /** Tal med en NPC: `text` er det, spilleren siger/bringer (vises hos NPC'en, hvor man trykker for at aflevere beskeden). */
  | { type: "talk"; npc: NpcId; text: string; count: 1 }
  /** Nå frem til et sted (inden for `radius` meter af punktet i zonen). */
  | { type: "visit"; zone: ZoneId; x: number; z: number; radius: number; label: string; count: 1 };

export interface QuestRewards {
  xp: number;
  gold: number;
  items?: readonly ItemStack[];
  /** Spilleren vælger én af disse (2-4) ved aflevering. Genstande, klassen ikke kan bruge, vises ikke. */
  choose?: readonly ItemId[];
  /** En genstand, der afhænger af klassen. */
  classItem?: Readonly<Partial<Record<CharacterModel, ItemId>>>;
  /** Ændring af anseelsen hos fraktioner (kan også være negativ). */
  factions?: Readonly<Partial<Record<FactionId, number>>>;
  /** Ændring af omdømmet hos husene. */
  houses?: Readonly<Partial<Record<HouseId, number>>>;
}

export interface QuestDef {
  id: string;
  name: string;
  /** NPC'en, der giver og modtager questen. */
  giver: NpcId;
  /** Mindste niveau for at få den. */
  level: number;
  /** En quest, der skal være afleveret først. */
  requires?: string;
  /** Andre krav for at få den (niveau, en afleveret quest, en nøgle). */
  requirements?: Requirement[];
  /** Hvad NPC'en fortæller, når den tilbyder questen. */
  offer: string;
  /** Hvad NPC'en siger, mens man er i gang. */
  progress: string;
  /** Hvad NPC'en siger, når man afleverer. */
  complete: string;
  /** Kort beskrivelse til questloggen. */
  summary: string;
  objectives: readonly QuestObjective[];
  rewards: QuestRewards;
}

/** Startdata: lægges i databasen første gang, og kan derefter ændres der. */
export const DEFAULT_QUESTS: readonly QuestDef[] = [
  {
    id: "skeleton_plague",
    name: "Skeletplagen",
    giver: "ingrid",
    level: 1,
    offer:
      "Siden kirkegården nord for landsbyen blev forstyrret, er de døde begyndt at gå igen. Skeletlakajerne driver rundt lige på den anden side af hegnet. Nedkæmp seks af dem, før de finder vej herind.",
    progress: "Lakajerne er stadig derude. Hegnet holder ikke evigt.",
    complete: "Seks færre knoglebunker at bekymre sig om. Lindevang står i gæld til dig. Tag det her; du har fortjent det.",
    summary: "Ingrid vil have dig til at nedkæmpe skeletlakajerne nord for hegnet.",
    objectives: [{ type: "kill", monster: "skeleton_minion", count: 6 }],
    rewards: { xp: 100, gold: 15, items: [{ id: "minor_potion", n: 2 }] },
  },
  {
    id: "bones_for_the_forge",
    name: "Knogler til essen",
    giver: "gunnar",
    level: 2,
    offer:
      "Skeletknogler brænder varmere end trækul, hvis man ved, hvad man gør. Skaf mig otte, så smeder jeg dig noget, der passer til dine hænder.",
    progress: "Otte knogler. Hverken mere eller mindre. Nå, mere går også.",
    complete: "Fine knogler. Her, prøv den her. Den er lavet til en som dig.",
    summary: "Gunnar skal bruge otte skeletknogler til sin esse.",
    objectives: [{ type: "collect", item: "bone", count: 8 }],
    rewards: {
      xp: 150,
      gold: 10,
      classItem: { knight: "bone_blade", barbarian: "hand_axe", mage: "wand", rogue: "sharp_knife", priest: "holy_rod" },
    },
  },
  {
    id: "dark_magic",
    name: "Den mørke magi",
    giver: "halvard",
    level: 4,
    requires: "skeleton_plague",
    offer:
      "De døde rejser sig ikke af sig selv. Øst for landsbyen har skeletmagikere samlet sig om mørke krystaller. Nedkæmp tre af magikerne, og bring mig fire af krystallerne, så jeg kan rense dem.",
    progress: "Krystallerne summer stadig derude. Jeg kan mærke dem herfra.",
    complete: "Du har gjort mere for Lindevang, end de fleste ved. Lyset være med dig, og tag dette til vejen.",
    summary: "Halvard vil have magikerne øst for landsbyen nedkæmpet og fire mørke krystaller bragt til kirken.",
    objectives: [
      { type: "kill", monster: "skeleton_mage", count: 3 },
      { type: "collect", item: "dark_crystal", count: 4 },
    ],
    rewards: { xp: 400, gold: 40, items: [{ id: "potion", n: 3 }] },
  },
  {
    id: "captains_key",
    name: "Kaptajnens nøgle",
    giver: "halvard",
    level: 5,
    requires: "dark_magic",
    offer:
      "Ved ruinerne står en jernport, som ingen har åbnet i hundrede år. Nøglen bærer kaptajn Ragnvald, som stadig vandrer rundt ved gravhøjen mod vest. Nedkæmp ham, og kryptens port er din.",
    progress: "Ragnvald er ikke som de andre. Han er større, og han giver ikke op. Gå ikke alene derud, hvis du er i tvivl.",
    complete: "Du har den! Gå til ruinerne, når du er klar. Men husk: Det, der ligger bag porten, har ventet længe.",
    summary: "Halvard vil have dig til at nedkæmpe kaptajn Ragnvald ved gravhøjen mod vest og tage kryptnøglen.",
    objectives: [{ type: "kill", monster: "skeleton_captain", count: 1 }],
    rewards: { xp: 350, gold: 50, items: [{ id: "crypt_key", n: 1 }] },
  },
  {
    id: "crypt_cleansing",
    name: "Rens krypten",
    giver: "halvard",
    level: 5,
    requires: "captains_key",
    requirements: [{ type: "key", item: "crypt_key" }],
    offer:
      "Med nøglen kan du gå ned i krypten. Dødningerne dernede holder vagt over kongens sal. Nedkæmp fem krigere og tre magikere, så åbner portene sig.",
    progress: "Krypten er ikke ren endnu. Jeg mærker kulden helt herfra.",
    complete: "Kryptens vagter er faldet. Kongens sal står åben nu, og Eira, arkivaren, venter dig i kirken. Vær forsigtig derinde.",
    summary: "Halvard vil have kryptens vagter nedkæmpet: fem krigere og tre magikere.",
    objectives: [
      { type: "kill", monster: "skeleton_warrior", count: 5 },
      { type: "kill", monster: "skeleton_mage", count: 3 },
    ],
    rewards: { xp: 500, gold: 80, items: [{ id: "potion", n: 3 }] },
  },
  {
    id: "kings_end",
    name: "Kongens ende",
    giver: "eira",
    level: 6,
    requires: "crypt_cleansing",
    offer:
      "Skeletkongen styrer dem alle. Så længe han står, rejser de sig igen. Gå ind i kongens sal og gør en ende på ham. Hans segl vil åbne mine bedste varer for dig.",
    progress: "Kongen er stadig derinde. Hør efter, før han slår: Han rammer hårdt, men langsomt.",
    complete: "Så er det forbi. Kongens segl er dit, og det betyder noget for dem, der kan læse det. Se mine varer.",
    summary: "Eira vil have skeletkongen nedkæmpet i kongens sal.",
    objectives: [{ type: "kill", monster: "skeleton_king", count: 1 }],
    rewards: { xp: 900, gold: 150 },
  },
  // --- De fire huse (udsendingene i Lindevang) ---
  {
    id: "drageordenens_prove",
    name: "Drageordenens prøve",
    giver: "ser_vigdis",
    level: 3,
    offer:
      "Drageordenen tager ikke imod ord, kun gerninger. Gå ned i krypten og slå fem skeletkrigere ned; kultens knoglefolk. Så ved Ordenen, hvad du er værd.",
    progress: "Fem skeletkrigere. Ordenen venter ikke for evigt.",
    complete: "Fem er faldet, og du står stadig. Drageordenen har lagt mærke til dig.",
    summary: "Ser Vigdis vil have fem skeletkrigere i krypten nedkæmpet.",
    objectives: [{ type: "kill", monster: "skeleton_warrior", count: 5 }],
    rewards: { xp: 300, gold: 40, items: [{ id: "potion", n: 2 }], houses: { drageordenen: 150 } },
  },
  {
    id: "kultens_bud",
    name: "Kultens bud",
    giver: "mortimer",
    level: 8,
    offer:
      "Fyrsten er ikke vred på dig, rejsende. Men Ordenens riddere på stenvejen i Askeheden skrækker vores sendebud. Fjern seks af dem, og Fyrsten husker dit navn.",
    progress: "Ridderne står stadig på stenvejen. Fyrsten er tålmodig, men ikke uendeligt.",
    complete: "Seks riddere mindre. Fyrsten smiler. Det er ikke altid en god ting, men for dig er det.",
    summary: "Mortimer vil have seks skeletriddere på Askeheden nedkæmpet.",
    objectives: [{ type: "kill", monster: "skeleton_knight", count: 6 }],
    rewards: { xp: 900, gold: 60, items: [{ id: "potion", n: 3 }], houses: { vampyrkulten: 150 } },
  },
  {
    id: "lysets_udsendte",
    name: "Lysets udsendte",
    giver: "serafine",
    level: 5,
    offer:
      "Skyggerne i krypten rører på sig. Tre af magikerne dér trækker liv ud af jorden. Slå dem ned, og Lysets kamp skylder dig meget.",
    progress: "Magikerne trækker stadig i mørket. Tre, ikke færre.",
    complete: "Lyset vender tilbage til kirkegården. Tak, du er ikke alene i kampen.",
    summary: "Serafine vil have tre skeletmagikere i krypten nedkæmpet.",
    objectives: [{ type: "kill", monster: "skeleton_mage", count: 3 }],
    rewards: { xp: 450, gold: 50, items: [{ id: "potion", n: 2 }], houses: { lysets_kamp: 150 } },
  },
  {
    id: "lavets_gaeld",
    name: "Lavets gæld",
    giver: "snerle",
    level: 8,
    offer:
      "Dødsskytterne på heden har ladet sig hyre af folk, der skylder Lavet penge. Det går ikke. Find fire af dem og husk dem på regningen. Lavet betaler godt.",
    progress: "Skytterne har ikke betalt. Lavet glemmer aldrig en gæld.",
    complete: "Fire færre debitorer. Lavet siger tak, og Lavet betaler det, det skylder.",
    summary: "Snerle vil have fire dødsskytter på Askeheden nedkæmpet.",
    objectives: [{ type: "kill", monster: "skeleton_marksman", count: 4 }],
    rewards: { xp: 850, gold: 120, items: [{ id: "potion", n: 2 }], houses: { tyvenes_lav: 150 } },
  },
  // --- Hedevogterne i Askeheden ---
  {
    id: "hedevagt",
    name: "Hedevagt",
    giver: "hedda",
    level: 8,
    offer:
      "Ridderne, der patruljerer langs stenvejen, har taget vores kornkammer to gange. Slå seks af dem ned, så vi igen kan gå uden for lejren. Og husk: Hedevogterne betaler det tilbage, man gør for dem.",
    progress: "Stenvejen er stadig fuld af dem. Hold dig i skyggerne, og kom tilbage, når det er gjort.",
    complete: "Seks mindre at frygte. Lejren står i gæld til dig. Du hører nu til blandt os.",
    summary: "Hedda vil have seks skeletriddere ved stenvejen nedkæmpet.",
    objectives: [{ type: "kill", monster: "skeleton_knight", count: 6 }],
    rewards: { xp: 900, gold: 60, items: [{ id: "potion", n: 3 }], factions: { hedevogterne: 150 } },
  },
  {
    id: "snigskytterne",
    name: "Snigskytterne",
    giver: "rolf",
    level: 8,
    offer: "Skytterne på heden har skudt tre af mine jægere. Find fem af dem og stop dem. Gå gerne tæt på; de er værst på afstand.",
    progress: "Jeg kan stadig høre buestrengene. Fem skytter. Mindre duer ikke.",
    complete: "Heden er blevet stille. Jeg skylder dig en tjeneste, og jeg betaler mine gæld.",
    summary: "Rolf vil have fem skeletskytter nedkæmpet.",
    objectives: [{ type: "kill", monster: "skeleton_marksman", count: 5 }],
    rewards: { xp: 850, gold: 55, items: [{ id: "potion", n: 2 }], factions: { hedevogterne: 120 } },
  },
  {
    id: "nekromantens_krystaller",
    name: "Nekromantens krystaller",
    giver: "sigrun",
    level: 10,
    requirements: [{ type: "faction", faction: "hedevogterne", min: 100 }],
    offer:
      "Jeg stoler kun på dem, Hedevogterne kender. Du har vist, hvad du kan. Nedkæmp tre nekromantere og bring mig seks mørke krystaller, så jeg kan studere, hvad der driver dem.",
    progress: "Jeg har stadig ikke krystallerne. Nekromanterne vogter dem som deres egne hjerter.",
    complete: "Her er svaret: de drager på Askefyrstens kraft. Tag det her, og tak.",
    summary: "Sigrun vil have tre nekromantere nedkæmpet og seks mørke krystaller bragt til lejren.",
    objectives: [
      { type: "kill", monster: "skeleton_necromancer", count: 3 },
      { type: "collect", item: "dark_crystal", count: 6 },
    ],
    rewards: { xp: 1300, gold: 90, items: [{ id: "potion", n: 4 }, { id: "hiker_pack", n: 1 }], factions: { hedevogterne: 180 } },
  },
  {
    id: "askefyrstens_fald",
    name: "Askefyrstens fald",
    giver: "hedda",
    level: 12,
    requires: "hedevagt",
    requirements: [{ type: "faction", faction: "hedevogterne", min: 300 }],
    offer:
      "Du har vist, at du kan stole på. Nu beder jeg om det sidste: borgen mod øst, og fyrsten selv. Han kommer ikke alene, så tag gode folk med. Slå ham ned, og hordens skygge forlader heden.",
    progress: "Fyrsten sidder stadig i sin borg. Tag venner med, og gå ikke alene ind.",
    complete: "Du gjorde det. Hedevogterne vil synge om dig, så længe heden står. Tag min tak.",
    summary: "Hedda vil have Askefyrsten nedkæmpet i borggården.",
    objectives: [{ type: "kill", monster: "skeleton_warlord", count: 1 }],
    rewards: { xp: 4000, gold: 350, items: [{ id: "adventurer_pack", n: 1 }], factions: { hedevogterne: 400 } },
  },
];

export type QuestId = string;

/** De quests, der er i spillet nu (udskiftes på stedet, se NPCS). */
export const QUESTS: Record<QuestId, QuestDef> = Object.fromEntries(DEFAULT_QUESTS.map((q) => [q.id, q]));

export function isQuestId(value: unknown): value is QuestId {
  return typeof value === "string" && Object.hasOwn(QUESTS, value);
}

/** De quests en NPC giver, i rækkefølge. */
export function questsFrom(npc: NpcId): QuestDef[] {
  return Object.values(QUESTS).filter((q) => q.giver === npc);
}

/** Tekst for et mål, fx "Skeletlakaj dræbt" eller "Skeletknogle". */
export function objectiveLabel(o: QuestObjective): string {
  if (o.type === "kill") return `${MONSTERS[o.monster]?.name ?? o.monster} nedkæmpet`;
  if (o.type === "talk") return `Tal med ${NPCS[o.npc]?.name ?? o.npc}`;
  if (o.type === "visit") return o.label || "Nå frem til stedet";
  return ITEMS[o.item]?.name ?? o.item;
}

/** Belønningens genstande for en klasse. */
export function rewardItems(rewards: QuestRewards, model: CharacterModel, choice?: number): ItemStack[] {
  const items = [...(rewards.items ?? [])].map((s) => ({ ...s }));
  const classItem = rewards.classItem?.[model];
  if (classItem) items.unshift({ id: classItem, n: 1 });
  const picked = rewardChoices(rewards, model);
  if (picked.length === 1) items.push({ id: picked[0]!, n: 1 });
  else if (picked.length > 1 && choice !== undefined && picked[choice]) items.push({ id: picked[choice]!, n: 1 });
  return items;
}

/**
 * Det spilleren kan vælge mellem: belønningens `choose`, uden det klassen ikke kan bruge (er der ingen tilbage,
 * vises alle). Er der kun én, får spilleren den uden at vælge.
 */
export function rewardChoices(rewards: QuestRewards, model: CharacterModel): ItemId[] {
  const all = rewards.choose ?? [];
  const usable = all.filter((id) => {
    const classes = ITEMS[id]?.classes;
    return !classes || classes.includes(model);
  });
  return usable.length > 0 ? usable : [...all];
}
