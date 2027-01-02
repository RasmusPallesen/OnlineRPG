import { MERIT_QUESTS } from "./meritQuests";
import type { CharacterModel } from "../constants";
import { MONSTERS, type MonsterKind } from "../combat/monsters";
import type { ItemStack } from "../items/inventory";
import { ITEMS, versionGroups, versionsFor, type ItemId } from "../items/items";
import type { FactionId } from "../factions";
import type { HouseId } from "../houses";
import type { Requirement } from "../progression";
import type { NpcId } from "./npcs";
import { NPCS } from "./npcs";
import type { ZoneId } from "../world/zones";
import { CRAFT_QUESTS } from "./craftQuests";
import { CRYPT_QUESTS } from "./cryptQuests";
import { FLODDAL_QUESTS } from "./floddalQuests";
import { GOBLIN_QUESTS } from "./goblinQuests";
import { ORC_QUESTS } from "./orcQuests";
import { RAVEN_QUESTS } from "./ravenQuests";
import type { MadeQuality } from "../crafting/made";
import { MATERIALS, type MaterialId, type Pouch } from "../crafting/materials";
import type { CraftId } from "../crafting/progress";

export type QuestObjective =
  | { type: "kill"; monster: MonsterKind; count: number }
  /** Genstandene skal være i tasken, når questen afleveres, og tages fra en. */
  | { type: "collect"; item: ItemId; count: number }
  /** Tal med en NPC: `text` er det, spilleren siger/bringer (vises hos NPC'en, hvor man trykker for at aflevere beskeden). */
  | { type: "talk"; npc: NpcId; text: string; count: 1 }
  /** Materialer fra pungen, som tages, når questen afleveres. */
  | { type: "material"; material: MaterialId; count: number }
  /** Lav noget i et fag, mens questen er i gang: en bestemt ting (`recipe`) eller hvad som helst af den sværhed og kvalitet. */
  | { type: "craft"; craft: CraftId; recipe?: string; level?: number; quality?: MadeQuality; label: string; count: number }
  /** Nå frem til et sted (inden for `radius` meter af punktet i zonen). `found` er det, man finder eller læser der. */
  | { type: "visit"; zone: ZoneId; x: number; z: number; radius: number; label: string; found?: string; count: 1 };

export interface QuestRewards {
  xp: number;
  gold: number;
  items?: readonly ItemStack[];
  /** Spilleren vælger én af disse (2-4) ved aflevering. Genstande, klassen ikke kan bruge, vises ikke. */
  choose?: readonly ItemId[];
  /** Materialer til pungen. */
  materials?: Pouch;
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
      "Ved ruinerne står en jernport, som ingen har åbnet i hundrede år. Nøglen bærer kaptajn Ragnvald, som stadig vandrer rundt ved gravhøjen mod øst. Nedkæmp ham, og kryptens port er din.",
    progress: "Ragnvald er ikke som de andre. Han er større, og han giver ikke op. Gå ikke alene derud, hvis du er i tvivl.",
    complete: "Du har den! Gå til ruinerne, når du er klar. Men husk: Det, der ligger bag porten, har ventet længe.",
    summary: "Halvard vil have dig til at nedkæmpe kaptajn Ragnvald ved gravhøjen mod øst og tage kryptnøglen.",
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
      "Skeletkongen styrer dem alle. Så længe han står, rejser de sig igen. Gå ind i kongens sal og gør en ende på ham. Hans segl vil åbne mit kammer for dig.",
    progress: "Kongen er stadig derinde. Hør efter, før han slår: Han rammer hårdt, men langsomt.",
    complete: "Så er det forbi. Kongens segl er dit, og det betyder noget for dem, der kan læse det. Kom til mig igen, så finder vi ud af, hvad det åbner.",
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
  // --- Vampyrfyrstens slot (stueetagen, niveau 12-16) ---
  {
    id: "spejderens_rute",
    name: "Spejderens rute",
    giver: "aksel",
    level: 12,
    offer:
      "Før jeg kan føre nogen længere ind, må jeg vide, hvad der står i hallerne. Jeg tør ikke selv. Gå gennem Vestibulen og ind i Gildesalen, og vend tilbage med, hvad du så. Rør ikke noget, og gør ikke vagterne vrede.",
    progress: "Vestibulen og Gildesalen. Gå ind, se dig om og kom tilbage i live.",
    complete: "Så tæt på, og de bemærkede dig ikke. Du har nerver. Her, det er til besværet.",
    summary: "Aksel vil have dig til at spejde i Vestibulen og Gildesalen.",
    objectives: [
      { type: "visit", zone: "castle_ground", x: 0, z: -49, radius: 6, label: "Vestibulen", count: 1 },
      { type: "visit", zone: "castle_ground", x: 0, z: -2, radius: 8, label: "Gildesalen", count: 1 },
    ],
    rewards: { xp: 700, gold: 50, items: [{ id: "potion", n: 2 }], factions: { hedevogterne: 100 } },
  },
  {
    id: "slottets_blodtraelle",
    name: "Slottets blodtrælle",
    giver: "aksel",
    level: 12,
    requires: "spejderens_rute",
    offer:
      "Dem med de tomme øjne er thralls: tjenere, der er drænet og lænket til fyrsten. De arbejder i køkkenet, i kaserne og i våbenkammeret. Slå seks af dem ned, så bliver der plads til at komme videre. Det er ikke mord. Der er ikke noget tilbage.",
    progress: "Seks blodthralls. Kasernen, våbenkammeret og køkkenet er fulde af dem.",
    complete: "Seks færre i lænker. Jeg ville ønske, vi kunne have givet dem fred, men det her er den eneste måde. Tag det her.",
    summary: "Aksel vil have seks blodthralls nedkæmpet.",
    objectives: [{ type: "kill", monster: "vampire_thrall", count: 6 }],
    rewards: { xp: 1500, gold: 90, items: [{ id: "blood_flask", n: 2 }], factions: { hedevogterne: 150 } },
  },
  {
    id: "svaermen",
    name: "Sværmen",
    giver: "aksel",
    level: 13,
    requires: "slottets_blodtraelle",
    offer:
      "Flagermusene i Vestibulen og Nordgangen er ikke dyr; de er fyrstens øjne. Skaf mig otte vinger som bevis, og dræb den store, Vampyrflagermusen, der leder dem. Uden dem hører han ikke, når nogen går rundt hernede.",
    progress: "Otte flagermusvinger og den store flagermus. Hold dig lavt, når de kommer.",
    complete: "Nu er der stille. Næsten for stille. Det er det bedste, vi kan håbe på. Tak.",
    summary: "Aksel vil have otte flagermusvinger og Vampyrflagermusen.",
    objectives: [
      { type: "collect", item: "bat_wing", count: 8 },
      { type: "kill", monster: "giant_bat", count: 1 },
    ],
    rewards: { xp: 1300, gold: 80, items: [{ id: "potion", n: 3 }], factions: { hedevogterne: 120 } },
  },
  {
    id: "stenens_vagter",
    name: "Stenens vagter",
    giver: "aksel",
    level: 14,
    requires: "svaermen",
    offer:
      "Statuerne i Trappehallen og ved Mausoleet bevæger sig, når man vender dem ryggen. Gargoyler. Slå to af dem ned og bring mig tre skærver af deres sten; jeg vil se, om det er den samme sten som fyrstens mure. Kom ikke til skade; de slår hårdere end noget, du har mødt.",
    progress: "To gargoyler og tre skærver. Vend dem aldrig ryggen.",
    complete: "Samme sten. Så er murene levende, hele vejen op. Det forklarer meget. Vælg, hvad du vil have; det er fra Hedevogternes skat.",
    summary: "Aksel vil have to gargoyler nedkæmpet og tre gargoyleskærver.",
    objectives: [
      { type: "kill", monster: "gargoyle", count: 2 },
      { type: "collect", item: "gargoyle_shard", count: 3 },
    ],
    rewards: { xp: 2000, gold: 120, choose: ["bloodline_helm", "bloodline_plate", "bloodline_greaves"], factions: { hedevogterne: 180 } },
  },
  {
    id: "spind_og_gift",
    name: "Spind og gift",
    giver: "anselm",
    level: 13,
    offer:
      "I Spisekammeret, Orangeriet og Portrætgalleriet har edderkopperne spundet vægge, så man ikke kan se dem. Jeg skal bruge seks stykker af deres silke til at sy forbindinger af, og to af Væverspinderne, der skyder fra afstand, skal væk. Giften er langsom, men den slipper ikke taget.",
    progress: "Seks stykker edderkoppespind og to Væverspindere. Pas på spindene; de holder fast.",
    complete: "Silken holder, og gangene er frie. Gud velsigne dig, barn. Tag det her.",
    summary: "Frater Anselm vil have seks stykker edderkoppespind og to Væverspindere.",
    objectives: [
      { type: "collect", item: "spider_silk", count: 6 },
      { type: "kill", monster: "spider_weaver", count: 2 },
    ],
    rewards: { xp: 1300, gold: 80, items: [{ id: "potion", n: 3 }], factions: { hedevogterne: 120 } },
  },
  {
    id: "den_doede_have",
    name: "Den døde have",
    giver: "anselm",
    level: 14,
    requires: "spind_og_gift",
    offer:
      "Før i tiden var haven bag slottet min stolthed. Nu løber der en flok varulve rundt mellem de sorte roser; fyrstens hunde, forvandlet af hans blod. Slå tre af dem ned, og gå ikke ind alene: de angriber i flok og lader dig bløde.",
    progress: "Tre varulve i haven. Tag venner med og tag din forbinding med.",
    complete: "Haven er stille igen, om end kun for en stund. Du har gjort et helligt arbejde.",
    summary: "Frater Anselm vil have tre varulve i Den døde have nedkæmpet.",
    objectives: [{ type: "kill", monster: "werewolf", count: 3 }],
    rewards: { xp: 2300, gold: 140, items: [{ id: "blood_flask", n: 2 }], factions: { hedevogterne: 150 } },
  },
  {
    id: "bibliotekarens_noegle",
    name: "Bibliotekarens nøgle",
    giver: "anselm",
    level: 14,
    requires: "den_doede_have",
    offer:
      "Bag Bibliotekets hylder ligger det forbudte bibliotek, og dér står, hvordan fyrsten kan skades. Nøglen bærer Bibliotekaren selv: en gammel vampyr, der har læst alt og glemt, hvad en sjæl er. Han står for en hel flok; tag gode folk med og slå ham ned.",
    progress: "Bibliotekaren vogter nøglen i Biblioteket. Han er en elite og kommer ikke alene.",
    complete: "Nøglen er din, og med den vejen til hans hemmelighed. Brug den klogt. Vælg dit våben; de er fundet i slottets våbenkammer.",
    summary: "Frater Anselm vil have Bibliotekaren nedkæmpet.",
    objectives: [{ type: "kill", monster: "vampire_librarian", count: 1 }],
    rewards: {
      xp: 3500,
      gold: 220,
      choose: ["bloodline_blade", "bloodline_cleaver", "bloodline_crossbow", "bloodline_scepter"],
      factions: { hedevogterne: 250 },
    },
  },
  // --- Frostplateauet (niveau 15-24, 6.87): tre tråde hos frostalferne i Alfelunden ---
  {
    id: "rimlygterne",
    name: "Lys over isen",
    giver: "ylvara",
    level: 16,
    offer:
      "Om natten driver der lys over søerne. De ligner lygter, men de er kulde, der har lært at lokke. Rimlygterne trækker varmen ud af alt, de rører. Slå seks af dem ud ved Storsøen eller Gransøen.",
    progress: "Seks rimlygter. De holder sig ved søbredden.",
    complete: "Søerne er mørkere i nat, og det er godt. Mørke kan vi leve med. Tag teen; den holder kulden ude.",
    summary: "Ylvara vil have seks rimlygter ved søerne slukket.",
    objectives: [{ type: "kill", monster: "frost_wisp", count: 6 }],
    rewards: { xp: 2200, gold: 90, items: [{ id: "pine_tea", n: 2 }], factions: { frostalferne: 100 } },
  },
  {
    id: "frostessensen",
    name: "Kuldens dråber",
    giver: "ylvara",
    level: 17,
    requires: "rimlygterne",
    offer:
      "Når en ånd falder, bliver der en dråbe tilbage, der ikke vil smelte. Vi bruger dem i runerne, så de husker, hvad de skal holde ude. Bring mig otte dråber frostessens.",
    progress: "Otte dråber frostessens. Ånderne bærer dem alle.",
    complete: "Otte. De synger, kan du høre det? Nej, selvfølgelig ikke. Vælg, hvad du vil have; vi syr det selv.",
    summary: "Ylvara vil have otte dråber frostessens.",
    objectives: [{ type: "collect", item: "frost_essence", count: 8 }],
    rewards: { xp: 2400, gold: 100, choose: ["rimeweave_hood", "bearhide_cap", "rime_tome"], factions: { frostalferne: 120 } },
  },
  {
    id: "snestormen",
    name: "Stormen, der går",
    giver: "ylvara",
    level: 20,
    requires: "frostessensen",
    offer:
      "Ude på fladerne går snestormen på to ben. Det er ånder af blæst og sne, der blænder alt, de møder. Fælder du tre af dem, får vores jægere et par stille dage.",
    progress: "Tre snestormsånder på de åbne flader. Hold øjnene på dem, ikke på sneen.",
    complete: "Jægerne kom hjem i aftes, alle sammen. Det er længe siden. Tak.",
    summary: "Ylvara vil have tre snestormsånder fældet.",
    objectives: [{ type: "kill", monster: "snowstorm_spirit", count: 3 }],
    rewards: { xp: 3400, gold: 140, items: [{ id: "pine_tea", n: 3 }], factions: { frostalferne: 150 } },
  },
  {
    id: "skovens_aander",
    name: "Kulden i skoven",
    giver: "ylvara",
    level: 20,
    requires: "snestormen",
    offer:
      "I den tætte granskov står frostånderne mellem træerne, så stille, at man går lige ind i dem. Deres berøring fryser en fast. Fem af dem, og skoven kan ånde igen.",
    progress: "Fem frostånder i den tætte skov. Lyt efter knitren i stammerne.",
    complete: "Granerne knitrer ikke længere om natten. Vælg noget, der kan holde kulden ude.",
    summary: "Ylvara vil have fem frostånder i skoven fældet.",
    objectives: [{ type: "kill", monster: "frost_spirit", count: 5 }],
    rewards: { xp: 3600, gold: 150, choose: ["rimeweave_robe", "bearhide_jerkin", "ice_shield", "ice_dagger"], factions: { frostalferne: 150 } },
  },
  {
    id: "kaempegenfaerdet",
    name: "Den sidste kæmpe",
    giver: "ylvara",
    level: 24,
    requires: "skovens_aander",
    offer:
      "Ikke alle kæmper gik, da frosten kom. Én blev ved sine sten, og frosten tog ham i stedet for at jage ham bort. Nu er han dens hjerte. Så længe Kæmpegenfærdet står i ruinen, vågner ånderne igen. Tag stærke venner med.",
    progress: "Kæmpegenfærdet i ruinen. Han er en elite; gå ikke alene.",
    complete: "Så er han gået, endelig. Frosten vil komme igen, men den har mistet sit hjerte. Mit folk står i gæld til dig.",
    summary: "Ylvara vil have Kæmpegenfærdet i ruinen fældet.",
    objectives: [{ type: "kill", monster: "giant_wraith", count: 1 }],
    rewards: {
      xp: 8000,
      gold: 400,
      classItem: { knight: "giant_blade", barbarian: "giant_axe", rogue: "rime_crossbow", mage: "aurora_staff", priest: "aurora_scepter" },
      factions: { frostalferne: 300 },
    },
  },
  {
    id: "kaempernes_sten",
    name: "Kæmpernes sten",
    giver: "thalion",
    level: 16,
    offer:
      "Før jeg betror dig noget, skal du have set, hvad vi vogter. Gå til kæmpernes ruin, og gå derefter ned til Storsøens bred. Se på stenene og isen, og kom tilbage og fortæl mig, om runerne stadig lyser.",
    progress: "Kæmpernes ruin og Storsøens bred. Se, om runerne lyser.",
    complete: "De lyser stadig. Svagt, men de lyser. Så er der tid endnu.",
    summary: "Thalion vil have dig til at se kæmpernes ruin og Storsøen.",
    objectives: [
      { type: "visit", zone: "frost", x: -18, z: -34, radius: 10, label: "Kæmpernes ruin", count: 1 },
      { type: "visit", zone: "frost", x: 0, z: 30, radius: 8, label: "Storsøens bred", count: 1 },
    ],
    rewards: { xp: 1800, gold: 70, factions: { frostalferne: 80 } },
  },
  {
    id: "rimkrystallerne",
    name: "Runernes næring",
    giver: "thalion",
    level: 18,
    requires: "kaempernes_sten",
    offer:
      "Runerne tærer på sig selv i kulden. Rimkrystaller giver dem ny kraft. Ånderne bærer dem i sig, som om de stjal dem fra stenene. Seks krystaller, tak.",
    progress: "Seks rimkrystaller. Ånderne har dem, især dem fra stormen.",
    complete: "Se, hvordan de gløder i min hånd. Runerne vil takke dig, på deres måde.",
    summary: "Thalion vil have seks rimkrystaller.",
    objectives: [{ type: "collect", item: "rime_crystal", count: 6 }],
    rewards: { xp: 2800, gold: 110, items: [{ id: "pine_tea", n: 2 }], factions: { frostalferne: 120 } },
  },
  {
    id: "de_forladte_hytter",
    name: "De forladte hytter",
    giver: "thalion",
    level: 19,
    requires: "rimkrystallerne",
    offer:
      "Der stod engang mennesker heroppe. De byggede hytter af gran ved søen og ved lunden, og så en vinter var de væk. Gå ind i Søhytten og Lundhytten, og fortæl mig, hvad du finder.",
    progress: "Søhytten og Lundhytten. Gå helt ind.",
    complete: "Tomme. Sengene redte, gryderne frosne. De gik ikke; de blev taget. Det er frostens værk, ikke vores.",
    summary: "Thalion vil vide, hvad der er i Søhytten og Lundhytten.",
    objectives: [
      { type: "visit", zone: "frost", x: 50, z: 30, radius: 4, label: "Søhytten", count: 1 },
      { type: "visit", zone: "frost", x: -48, z: -26, radius: 4, label: "Lundhytten", count: 1 },
    ],
    rewards: { xp: 2600, gold: 100, factions: { frostalferne: 100 } },
  },
  {
    id: "kaemperuneskaar",
    name: "Kæmperunen",
    giver: "thalion",
    level: 24,
    requires: "de_forladte_hytter",
    offer:
      "Kæmpegenfærdet bærer et skår af den største runesten i sit bryst. Med det kan jeg læse, hvad kæmperne skrev, før de forsvandt. Bring mig skåret. Du skal fælde ham for at få det.",
    progress: "Kæmperune-skåret. Kæmpegenfærdet bærer det.",
    complete: "Endelig. Her står det, i kæmpernes eget sprog. Vælg din løn; jeg har læsning at gøre.",
    summary: "Thalion vil have Kæmperune-skåret fra Kæmpegenfærdet.",
    objectives: [{ type: "collect", item: "giant_rune_shard", count: 1 }],
    rewards: { xp: 6000, gold: 300, choose: ["giantsteel_helm", "giantsteel_greaves", "rimeweave_robe", "bearhide_jerkin"], factions: { frostalferne: 250 } },
  },
  {
    id: "hvorfor_kaemperne_gik",
    name: "Hvorfor kæmperne gik",
    giver: "thalion",
    level: 24,
    requires: "kaemperuneskaar",
    offer:
      "Runen siger, at kæmperne ikke flygtede. De lagde sig til at sove under isen for at holde frosten nede, og frosten voksede, mens de sov. Ylvara må vide det. Bring hende ordene.",
    progress: "Bring Ylvara kæmpernes ord.",
    complete: "Så sover de derunder endnu. Tak, fordi du bar det til mig. Vi har meget at tænke over.",
    summary: "Thalion beder dig bringe kæmpernes ord til Ylvara.",
    objectives: [{ type: "talk", npc: "ylvara", text: "Kæmperne flygtede ikke. De sover under isen for at holde frosten nede.", count: 1 }],
    rewards: { xp: 3000, gold: 120, items: [{ id: "alfsilver_circlet", n: 1 }], factions: { frostalferne: 200 } },
  },
  {
    id: "kaninskind",
    name: "Bløde skind",
    giver: "eirlin",
    level: 15,
    offer:
      "Snekaninerne er hvide som sneen og lige så bløde. Jeg syr foer af dem til vores hætter. Seks skind; de løber i den lette skov ved passet.",
    progress: "Seks snekaninskind. De er hurtige, men de bider ikke.",
    complete: "Fine skind, og rene. Her, en kop te for besværet.",
    summary: "Eirlin vil have seks snekaninskind.",
    objectives: [{ type: "collect", item: "hare_pelt", count: 6 }],
    rewards: { xp: 1600, gold: 60, items: [{ id: "pine_tea", n: 2 }], factions: { frostalferne: 60 } },
  },
  {
    id: "elgtakker",
    name: "Takker til runerne",
    giver: "eirlin",
    level: 18,
    requires: "kaninskind",
    offer:
      "Thalion skærer runer i elgtak, når stenene ikke rækker. Fire takker. Pas på: elgene går ikke selv til angreb, men rører du én, kommer hele flokken.",
    progress: "Fire elgtakker. Elgene går ved Storsøen og ved stien mod øst.",
    complete: "Fire gode takker. Thalion bliver glad. Vælg noget varmt.",
    summary: "Eirlin vil have fire elgtakker.",
    objectives: [{ type: "collect", item: "elk_antler", count: 4 }],
    rewards: { xp: 2600, gold: 100, choose: ["bearhide_cap", "bearhide_leggings", "rimeweave_leggings"], factions: { frostalferne: 100 } },
  },
  {
    id: "bjoernene",
    name: "Bjørnene i skoven",
    giver: "eirlin",
    level: 21,
    requires: "elgtakker",
    offer:
      "Frostbjørnene er sultne i år. Én tog en af vores ved Bjørnehiet, og de går længere og længere ind mod lundene. Fæld tre af dem, før de finder vejen hertil.",
    progress: "Tre frostbjørne. De lever i den tætte skov, mod nord og ved Bjørnehiet i vest.",
    complete: "Tre. Det gør ondt at jage dem, men det gør mere ondt at begrave sine egne.",
    summary: "Eirlin vil have tre frostbjørne fældet.",
    objectives: [{ type: "kill", monster: "frost_bear", count: 3 }],
    rewards: { xp: 4200, gold: 160, items: [{ id: "pine_tea", n: 3 }], factions: { frostalferne: 150 } },
  },
  {
    id: "bjoernepelse",
    name: "Pels mod vinteren",
    giver: "eirlin",
    level: 21,
    requires: "bjoernene",
    offer:
      "Når bjørnene alligevel skal fældes, skal intet gå til spilde. Fire bjørnepelse holder en hel familie varm en vinter. Jeg betaler godt.",
    progress: "Fire bjørnepelse.",
    complete: "Tunge og varme. Vælg, hvad du vil have af mit bedste.",
    summary: "Eirlin vil have fire bjørnepelse.",
    objectives: [{ type: "collect", item: "bear_pelt", count: 4 }],
    rewards: { xp: 3600, gold: 140, choose: ["bearhide_jerkin", "rimeweave_robe", "ice_dagger", "ice_shield"], factions: { frostalferne: 150 } },
  },
  // --- Fangekælderen (niveau 20-25, 6.98): Aksel sender spilleren ned til Ebbe; Ebbes kæde ender ved Stamfaderen.
  // Husenes udsendinge giver hver ét ærinde, og Stamfaderens hjerte går enten til Vampyrkulten eller til Lysets kamp. ---
  {
    id: "ebbes_spor",
    name: "Ebbes spor",
    giver: "aksel",
    level: 20,
    offer:
      "Jeg sagde, jeg kom ind med tre andre. Den ene var min bror, Ebbe. Vagterne tog ham ned ad Kældertrappen i Køkkenet, og siden har jeg ikke hørt noget. Om natten hører jeg nogen banke på rørene. Tre slag, pause, tre slag. Det er vores tegn. Gå ned og find ham. Han er sej, men ingen er sej for evigt dernede.",
    progress: "Kældertrappen i Køkkenet. Tre slag, pause, tre slag. Find ham.",
    complete: "Han lever? Han lever! Tak. Tag det her, og gå tilbage til ham; han ved mere om det dernede end nogen af os.",
    summary: "Aksel vil have dig til at finde sin bror Ebbe i fangekælderen.",
    objectives: [{ type: "talk", npc: "ebbe", text: "Aksel sendte mig. Tre slag, pause, tre slag.", count: 1 }],
    rewards: { xp: 2500, gold: 100, items: [{ id: "blood_flask", n: 2 }], factions: { hedevogterne: 150 } },
  },
  {
    id: "noeglerne_til_cellerne",
    name: "Nøglerne til cellerne",
    giver: "ebbe",
    level: 20,
    requires: "ebbes_spor",
    offer:
      "Fangeknægtene går runder med hundene hver time. Så længe de går her, kommer ingen ud af cellerne, heller ikke mig. Slå otte knægte og fire af deres hunde ned. Deres jern er godt; tag det, der passer dig.",
    progress: "Otte fangeknægte og fire kædehunde. Lyt efter kæderne; hundene kommer først.",
    complete: "Stille. For første gang i uger er der stille på gangen. Vælg, hvad du vil have fra deres kister.",
    summary: "Ebbe vil have otte fangeknægte og fire kædehunde nedkæmpet.",
    objectives: [
      { type: "kill", monster: "jailer_grunt", count: 8 },
      { type: "kill", monster: "chain_hound", count: 4 },
    ],
    rewards: { xp: 4500, gold: 180, choose: ["warden_greaves", "warden_gauntlets", "tormentor_apron", "tapper_smock"], factions: { hedevogterne: 150 } },
  },
  {
    id: "de_glemte",
    name: "De glemte",
    giver: "ebbe",
    level: 21,
    requires: "ebbes_spor",
    offer:
      "Ikke alle i cellerne er døde, men ingen af dem er levende heller. Fyrsten glemte dem, og så kom noget andet og huskede dem. De har sult i øjnene. Læg seks af dem til hvile. Det er det mindste, man kan gøre for dem.",
    progress: "Seks af de glemte. Gør det hurtigt; de har lidt nok.",
    complete: "Tak. Jeg kunne høre dem om natten. Nu kan jeg ikke. Det er bedre, tror jeg.",
    summary: "Ebbe vil have seks glemte fanger lagt til hvile.",
    objectives: [{ type: "kill", monster: "forgotten_prisoner", count: 6 }],
    rewards: { xp: 4000, gold: 150, items: [{ id: "ghoul_salve", n: 3 }], factions: { lindevang: 100 }, houses: { lysets_kamp: 50 } },
  },
  {
    id: "under_risten",
    name: "Under risten",
    giver: "ebbe",
    level: 21,
    requires: "ebbes_spor",
    offer:
      "Risten i celle S2 fører ned i kloakken. Det var sådan, vi skulle være kommet ud. Men rotterne dernede er ikke almindelige rotter. Nogle siger, de har en konge: en klump af dem, der er vokset sammen ved halerne. Bring mig ti haler, så ved jeg, at vejen er fri.",
    progress: "Ti rottehaler fra kloakken. Og hvis du ser kongen, så løb. Eller lad være.",
    complete: "Ti haler. Ugh. Vejen er fri, og det her fandt jeg i en sprække i min celle. Det passer bedre til dig.",
    summary: "Ebbe vil have ti rottehaler fra kloakken under celle S2.",
    objectives: [{ type: "collect", item: "rat_tail", count: 10 }],
    rewards: { xp: 4200, gold: 160, items: [{ id: "ghoul_salve", n: 2 }], factions: { hedevogterne: 120 } },
  },
  {
    id: "fluer_til_mesteren",
    name: "Fluer til mesteren",
    giver: "renfield",
    level: 22,
    offer:
      "Liv er liv! Fluerne i Blodkælderen er fede af det. Igler suger, fluer sværmer, og jeg spiser. Tyve, bring mig tyve. Så fortæller jeg dig om Mesteren. Ikke fyrsten. Fyrsten er et barn. Mesteren var her først.",
    progress: "Tyve blodfluer! Iglerne i Blodkælderen har dem. Tyve, ikke nitten.",
    complete:
      "Mmm. Tak. Nu skal du høre: Stamfaderen hedder Vrad, den Første. Fyrsten lagde ham i jern i Slægtens krypt, bag den sorte dør. Han sover ikke. Han venter. Og når han vågner, vil han have sin søn tilbage i jorden. Tag ringen; jeg bruger den ikke.",
    summary: "Renfield vil have tyve blodfluer fra Blodkælderen.",
    objectives: [{ type: "collect", item: "blood_fly", count: 20 }],
    rewards: { xp: 4500, gold: 120, items: [{ id: "fly_earring", n: 1 }] },
  },
  {
    id: "fangevogterens_noeglering",
    name: "Fangevogterens nøglering",
    giver: "ebbe",
    level: 23,
    requires: "noeglerne_til_cellerne",
    offer:
      "Fangevogteren sover aldrig. Han sidder i Torturkammeret på en stol, der er for stor til et menneske, og han er heller ikke et menneske længere. Han bærer en nøglering med en sort nøgle, der åbner jerndøren i Pinegangen. Bag den ligger krypten. Tag folk med; han kaster sin kæde og trækker dig ind til sig.",
    progress: "Fangevogteren i Torturkammeret. Pas på kæden.",
    complete: "Nøgleringen. Den sorte nøgle er kold som is. Med den kommer du gennem jerndøren. Vælg noget af hans jern først.",
    summary: "Ebbe vil have Fangevogteren nedkæmpet og hans nøglering.",
    objectives: [{ type: "kill", monster: "the_warden", count: 1 }],
    rewards: { xp: 7000, gold: 260, choose: ["warden_helm", "warden_plate", "tormentor_apron", "tapper_smock"], factions: { hedevogterne: 250 } },
  },
  {
    id: "ridderen_i_jernjomfruen",
    name: "Ridderen i jernjomfruen",
    giver: "ser_vigdis",
    level: 23,
    offer:
      "For ti år siden gik Ser Halvard ned i Vampyrfyrstens kælder og kom aldrig op. Fanger, der slap ud, fortæller om en jernjomfru, der aldrig blev åbnet igen. Find den. Find hans skjold. Drageordenen lader ikke sine døde ligge i en fyrstes kælder.",
    progress: "Jernjomfruen i Torturkammeret. Halvards skjold, ikke mindre.",
    complete: "Halvards skjold. Rusten bliver brændt væk i dragens ild, og så er det dit. Drageordenen glemmer det ikke.",
    summary: "Ser Vigdis vil have Ser Halvards skjold fra jernjomfruen i fangekælderen.",
    objectives: [
      { type: "kill", monster: "iron_maiden", count: 1 },
      { type: "collect", item: "rusted_dragon_shield", count: 1 },
    ],
    rewards: { xp: 6500, gold: 240, choose: ["dragon_shield", "dragon_amulet"], houses: { drageordenen: 300 } },
  },
  {
    id: "blodrubinen",
    name: "Blodrubinen",
    giver: "snerle",
    level: 22,
    offer:
      "Fyrsten gemmer sine rubiner i Blodkælderen, mellem karrene. Blodtapperne vogter dem. Lavet vil have én. Kloakken går under hele kælderen; den var vores vej ind længe før fyrsten. Slå fire tappere ned og bring mig en rubin. Lavet betaler, og Lavet husker.",
    progress: "En blodrubin og fire blodtappere. Kloakvejen er den stille vej.",
    complete: "Smuk. Den slår, kan du mærke det? Lavet er tilfreds. Tag masken; den har været på mere end ét ansigt.",
    summary: "Snerle vil have en blodrubin fra Blodkælderen og fire blodtappere nedkæmpet.",
    objectives: [
      { type: "kill", monster: "blood_tapper", count: 4 },
      { type: "collect", item: "blood_ruby", count: 1 },
    ],
    rewards: { xp: 5500, gold: 320, items: [{ id: "thieves_mask", n: 1 }], houses: { tyvenes_lav: 300 } },
  },
  {
    id: "velsign_benhuset",
    name: "Velsign benhuset",
    giver: "serafine",
    level: 24,
    offer:
      "Under Vampyrfyrstens slot ligger et benhus. Tusinder af døde er stablet i mønstre, og nogen har lært dem at synge. Knoglekoret skal tie, og det, der vogter benhuset, skal falde. Gør det, og jeg velsigner hver knogle, du har rørt.",
    progress: "Seks af Knoglekoret og Benhusets vogter. Lyset går med dig.",
    complete: "Sangen er holdt op. Jeg mærkede det herfra. Tag det her; det er vævet af de døde, der fik fred.",
    summary: "Serafine vil have seks af Knoglekoret og Benhusets vogter nedkæmpet.",
    objectives: [
      { type: "kill", monster: "bone_choir", count: 6 },
      { type: "kill", monster: "ossuary_colossus", count: 1 },
    ],
    rewards: { xp: 8000, gold: 300, items: [{ id: "blessed_shroud", n: 1 }], houses: { lysets_kamp: 300 } },
  },
  {
    id: "mesteren_kalder",
    name: "Mesteren kalder",
    giver: "ebbe",
    level: 24,
    requires: "fluer_til_mesteren",
    offer:
      "Renfield er væk. I nat sang han for sig selv, og så gik han gennem jerndøren, som om den ikke var låst for ham. Jeg tror, han er gået hjem til sin mester. Find ham i katakomberne. Hvis der er noget menneske tilbage i ham, så sig farvel fra mig.",
    progress: "Renfield er i Katakombegangen. Han er ikke den samme længere.",
    complete: "Så han nåede at blive en af dem. Stakkels tosse. Han var den eneste, der talte med mig.",
    summary: "Ebbe vil have dig til at finde Renfield i Katakombegangen.",
    objectives: [{ type: "kill", monster: "renfield_thrall", count: 1 }],
    rewards: { xp: 7000, gold: 220, items: [{ id: "ghoul_salve", n: 3 }], factions: { hedevogterne: 200 } },
  },
  {
    id: "den_tomme_sarkofag",
    name: "Den tomme sarkofag",
    giver: "ebbe",
    level: 25,
    requires: "fangevogterens_noeglering",
    offer:
      "Bag jerndøren, bag benhuset og katakomberne, ligger Slægtens krypt. Fyrstens forfædre ligger der i sten, alle undtagen én. Hans sarkofag står åben. Stamfaderen, Vrad den Første. Fyrsten lagde ham i jern, fordi han var bange for ham, og han har ret i at være bange. Han skal ikke op. Saml en gruppe. Gå ikke alene.",
    progress: "Stamfaderen i Slægtens krypt. Saml en gruppe; han kalder sine riddere.",
    complete:
      "Det er slut? Det gamle blod er spildt? Så kan Aksel og jeg gå hjem. Vælg det, du vil have af hans ting. Og hjertet, du bærer: Både kulten og Lysets kamp vil have det. Tænk dig om, før du vælger.",
    summary: "Ebbe vil have Stamfaderen, Vrad den Første, nedkæmpet i Slægtens krypt.",
    objectives: [{ type: "kill", monster: "progenitor", count: 1 }],
    rewards: { xp: 12000, gold: 500, choose: ["progenitor_signet", "progenitor_shroud", "vrad_blade", "blood_chalice"], factions: { hedevogterne: 400 } },
  },
  {
    id: "det_gamle_hjerte_kulten",
    name: "Det gamle hjerte (kulten)",
    giver: "mortimer",
    level: 25,
    offer:
      "Fyrsten ved, hvad der ligger i hans kælder. Han ved også, hvad der sker, hvis hans forfader vågner. Bring mig Stamfaderens hjerte, og fyrsten drikker hans styrke. Så er der kun én i slægten, og det er ham. Den, der bringer hjertet, får fyrstens gunst for evigt.",
    progress: "Stamfaderens hjerte. Fyrsten venter, og fyrsten er ikke tålmodig.",
    complete: "Det slår stadig. Fyrsten vil være meget tilfreds. Bær denne ring; den viser alle, at du står i blodpagt med ham. Lysets kamp vil ikke tilgive dig. Det er deres problem.",
    summary: "Mortimer vil have Stamfaderens hjerte til Vampyrfyrsten.",
    objectives: [{ type: "collect", item: "progenitor_heart", count: 1 }],
    rewards: { xp: 6000, gold: 400, items: [{ id: "blood_pact_ring", n: 1 }], houses: { vampyrkulten: 500, lysets_kamp: -250 } },
  },
  {
    id: "det_gamle_hjerte_lyset",
    name: "Det gamle hjerte (lyset)",
    giver: "serafine",
    level: 25,
    offer:
      "Du bærer Stamfaderens hjerte. Giv det ikke til kulten. Drikker fyrsten af det, bliver han stærkere end noget, vi kan stå imod. Bring det til mig, så brænder vi det, og asken bliver til et segl, mørket ikke kan røre.",
    progress: "Stamfaderens hjerte. Bring det til mig, før kulten finder dig.",
    complete: "Det brænder. Hør, hvordan det skriger. Bær seglet; det er lavet af det, mørket mistede i dag. Kulten vil hade dig. Lad dem.",
    summary: "Serafine vil have Stamfaderens hjerte til at brænde det.",
    objectives: [{ type: "collect", item: "progenitor_heart", count: 1 }],
    rewards: { xp: 6000, gold: 400, items: [{ id: "light_seal", n: 1 }], houses: { lysets_kamp: 500, vampyrkulten: -250 } },
  },
  // --- Floddal i Dalen: startquestene (6.139) ---
  ...FLODDAL_QUESTS,
  ...CRAFT_QUESTS,
  ...ORC_QUESTS,
  ...GOBLIN_QUESTS,
  ...MERIT_QUESTS,
  // --- Krypten under klosteret (6.195) ---
  ...CRYPT_QUESTS,
  // --- Skovbrynet i Ravneskoven (6.197) ---
  ...RAVEN_QUESTS,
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
  if (o.type === "craft") return o.label;
  if (o.type === "material") return MATERIALS[o.material]?.name ?? o.material;
  if (o.type === "visit") return o.label || "Nå frem til stedet";
  return ITEMS[o.item]?.name ?? o.item;
}

/** Belønningens genstande for en klasse. */
export function rewardItems(rewards: QuestRewards, model: CharacterModel, choice?: number): ItemStack[] {
  const items = [...(rewards.items ?? [])].map((s) => ({ ...s, id: versionsFor(s.id, model)[0] ?? s.id }));
  const classItem = rewards.classItem?.[model];
  if (classItem) items.unshift({ id: classItem, n: 1 });
  const picked = rewardChoices(rewards, model);
  if (picked.length === 1) items.push({ id: picked[0]!, n: 1 });
  else if (picked.length > 1 && choice !== undefined && picked[choice]) items.push({ id: picked[choice]!, n: 1 });
  return items;
}

/**
 * Det spilleren kan vælge mellem: belønningens `choose` med rustning i klassens egen type, uden det klassen ikke kan bruge (er der ingen tilbage,
 * vises alle). Er der kun én, får spilleren den uden at vælge.
 */
export function rewardChoices(rewards: QuestRewards, model: CharacterModel): ItemId[] {
  const all = rewards.choose ?? [];
  const usable = versionGroups(all, model).map((versions) => versions[0]!);
  return usable.length > 0 ? usable : [...all];
}
