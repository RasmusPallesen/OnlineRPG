import type { QuestDef } from "./quests";

const floddal = (n: number) => ({ factions: { floddal: n } });
const humbai = (n: number, f = 25) => ({ factions: { humbai: n, floddal: f } });

/**
 * Questene om handelsvejen og de to goblinfraktioner, niveau 7-12 (6.160). Toke vil have sin vej tilbage, sporet fører
 * til Humbai, og med dem kan man få Barnas smidt på porten. Nogle af dem flytter den fælles trussel (QUEST_SHIFT i
 * goblinPact.ts). Ingen af dem kræver, at goblinpagten er sluttet eller brudt, så man kan altid komme videre.
 */
export const GOBLIN_QUESTS: readonly QuestDef[] = [
  // --- Toke og vejen ---
  {
    id: "goblin_bommen", name: "Told på min vej", giver: "toke", level: 7,
    offer:
      "Følg vejen herfra, forbi skoven, så kommer du til en bom. Den har jeg ikke sat op. Det har Barnas' toldere. De tager en tiendedel af alt, der ruller, og har du ingen vogn, tager de støvlerne. Tynd ud i dem, otte stykker. Bommen må du godt lade stå. Det er godt tømmer, og det er mit.",
    progress: "Bommen står et godt stykke nordpå ad handelsvejen. Du kan lugte deres bål, før du ser det.",
    complete: "Otte? Så kan bagerens vogn nå op og ned igen. Men de sender nye. Det gør de altid, når nogen betaler dem for det.",
    summary: "Toke vil have otte af Barnas' toldere ved bommen på handelsvejen nedkæmpet.",
    objectives: [{ type: "kill", monster: "barnas_tollman", count: 8 }],
    rewards: { xp: 160, gold: 55, items: [{ id: "potion", n: 2 }], ...floddal(50) },
  },
  {
    id: "goblin_skilling", name: "Skillings toldbog", giver: "toke", level: 8, requires: "goblin_bommen",
    offer:
      "Den, der styrer bommen, hedder Skilling. Toldmester kalder han sig, og han skriver alt ned. Hver vogn, hver sæk, hver støvle. Den bog vil jeg have. Ikke for pengenes skyld. Jeg vil vide, hvordan de altid ved, hvornår der kommer en vogn.",
    progress: "Skilling står ved hytterne bag bommen. Tag ikke imod en kvittering.",
    complete: "Lad mig se ... her er bageren, her er Jeppe ... og her, på sidste side. Der står, hvem der har solgt ham vognenes tider. Det navn beholder jeg for mig selv, til jeg har talt med manden. Og hvad er det her? \"Betalt til de andre, for fred: nul.\" Hvilke andre?",
    summary: "Toke vil have Toldmester Skilling nedkæmpet og hans toldbog bragt tilbage.",
    objectives: [{ type: "kill", monster: "barnas_tollmaster", count: 1 }, { type: "collect", item: "toll_ledger", count: 1 }],
    rewards: { xp: 260, gold: 90, choose: ["wight_helm", "wight_greaves", "heath_shoulders"], ...floddal(75) },
  },
  {
    id: "goblin_tyvene", name: "Det, der faldt af vognen", giver: "toke", level: 8, requires: "goblin_bommen",
    offer:
      "Ikke alle vogne når bommen. I skoven øst for vejen, et stykke længere oppe, ligger Barnas' lurere med armbrøster. Dem ser du først, når hesten er væk. Folk i byen mangler deres pakker, og de mangler dem højlydt, og de mangler dem hos mig. Bring mig seks af dem.",
    progress: "Lejren ligger øst for vejen, længere mod nord end bommen. De skyder godt, men de kan ikke lide, når man kommer tæt på.",
    complete: "Seks pakker, og kun den ene har de spist af. Jeppe græder, når han ser det. Det gør han også, når han ikke ser det.",
    summary: "Toke vil have seks pakker stjålne varer fra Barnas' lurere i skoven øst for handelsvejen.",
    objectives: [{ type: "collect", item: "stolen_goods", count: 6 }],
    rewards: { xp: 220, gold: 80, choose: ["heath_bracers", "heath_gloves", "heath_boots"], ...floddal(50) },
  },
  {
    id: "goblin_sporet", name: "De andre", giver: "toke", level: 9, requires: "goblin_skilling",
    offer:
      "\"De andre\" i bogen. Jeg har tænkt over det. En hyrde har set gobliner slås med gobliner langt mod nord, ved nogle gamle sten, og de ene var blå. Jeg har kendt hyrden længe, og han drikker kun om søndagen. Se på stedet. Finder du nogen af de blå, der vil tale, så tal med dem. Bare tal.",
    progress: "Tag vejen mod nord, og gå så mod øst, når du ser den store lejr. De slås ved stenene. De blå bor længere mod nordøst.",
    complete: "De har en leder, siger du, og hun har en bedre stol end mig? Humbai. Så er der altså to slags. Så længe de slås med hinanden, slås de ikke med os. Husk det, når du slår.",
    summary: "Toke vil have dig til at se på grænselandet, hvor goblinerne slås med hinanden, og tale med de blå gobliners leder.",
    objectives: [
      { type: "visit", zone: "valley", x: 1150, z: 1455, radius: 14, label: "Bakken syd for grænselandets sten", count: 1 },
      { type: "talk", npc: "zirka", text: "Toke Vejmester i Floddal vil vide, hvem I er, og hvorfor I slås med Barnas.", count: 1 },
    ],
    rewards: { xp: 240, gold: 70, items: [{ id: "potion", n: 3 }], ...humbai(50, 50) },
  },
  // --- Zirka og Humbai ---
  {
    id: "goblin_tilliden", name: "En hånd, der ikke tager", giver: "zirka", level: 10, requires: "goblin_sporet",
    offer:
      "Du kom, og du stjal ikke noget. Vi talte efter. Men ord er luft, og luft er det eneste, Barnas endnu ikke tager penge for. Hans røvere brænder vores hytter af ved stenene. Slå ti af dem ned. Ikke for guld. Nå, også for guld.",
    progress: "Røverne ligger ved stenene, ved vejposten og i krigslejren vest for os. Rør ikke de blå. Vi husker den slags, og vi glemmer det ikke bagefter.",
    complete: "Ti. Jeg så to af dem selv, fra et træ. Du må købe hos Pik nu. Det måtte du også før, men nu siger han, hvad det rigtigt koster.",
    summary: "Zirka vil have ti af Barnas' goblinrøvere nedkæmpet som bevis på, at du mener det.",
    objectives: [{ type: "kill", monster: "goblin_raider", count: 10 }],
    rewards: { xp: 280, gold: 90, items: [{ id: "potion", n: 3 }], ...humbai(150) },
  },
  {
    id: "goblin_fanerne", name: "Fem fingre mindre", giver: "zirka", level: 11, requires: "goblin_tilliden",
    offer:
      "Kender du fanen med hånden? Jeg syede den. Dengang betød den: vi rækker hinanden hånden. Så blev Barnas høvding, og nu betyder den: giv mig. Hans knogleknusere bærer den. Tag seks. Når folk ikke kan se fanen, begynder de at tænke selv, og det kan Barnas ikke holde til.",
    progress: "Knogleknuserne er i krigslejren og foran Barnasborg. De er store. For gobliner.",
    complete: "Se, her er mine egne sting. Jeg laver dem til tæpper. Tre af hans folk kom over til os i nat. De var sultne. Han tager også told af suppen.",
    summary: "Zirka vil have seks af Barnas' faner, som hans knogleknusere bærer.",
    objectives: [{ type: "collect", item: "barnas_standard", count: 6 }],
    rewards: { xp: 340, gold: 120, choose: ["ash_bracers", "ash_gloves", "ash_belt"], ...humbai(150) },
  },
  {
    id: "goblin_heksene", name: "Brevet om pagten", giver: "zirka", level: 12, requires: "goblin_tilliden",
    offer:
      "Nu siger jeg noget, og så har jeg ikke sagt det. Der er nogen i min egen lejr, der vil hjem. De skriver til Barnas, og hans hekse skriver tilbage: Kom, så tager vi Floddal sammen. Og de har ret i, at vi kunne. Det er det værste ved det. Fem af heksene bærer brevene. Sørg for, at de ikke når frem.",
    progress: "Der er én heks i krigslejren og to i Barnasborg, og der kommer nye. Gå ikke alene ind i borgen.",
    complete: "Det her er skrevet af min søster. Nå. Så ved jeg det. Jeg brænder det, og i morgen giver jeg hende min suppe. Man kan ikke smide alle ud, så er man bare Barnas igen.",
    summary: "Zirka vil have fem af Barnas' hekse nedkæmpet, før brevene om en pagt når frem.",
    objectives: [{ type: "kill", monster: "barnas_hexer", count: 5 }],
    rewards: { xp: 380, gold: 130, choose: ["ash_mask", "ember_earring", "ash_ring"], ...humbai(150, 50) },
  },
  {
    id: "goblin_barnas", name: "Barnas på porten", giver: "zirka", level: 12, requires: "goblin_fanerne",
    requirements: [{ type: "faction", faction: "humbai", min: 300 }],
    offer:
      "Barnasborg ligger for enden af din vejmesters vej. Porten vender mod sydøst, og den står åben, fordi han tager entré. Barnas sidder på en stol, der er stjålet, med en tand i munden, der er falsk. Smid ham på porten. Vi kan ikke selv gøre det. Så ville halvdelen af os sige, at det bare var en ny Barnas. Tag folk med, og tag tanden.",
    progress: "Tag vagterne ved porten først. Når han råber på hjælp, så kommer der nogen. Når han siger, at det var min idé, så slå videre.",
    complete: "Ha! Messing! Jeg har sagt det i seks år! De finder en ny, der vil sidde på stolen, det gør de altid. Men han skal først lære at tælle, og imens er vejen din. Vælg noget. Humbai skylder dig, og det siger vi ikke til nogen. Bogstaveligt talt.",
    summary: "Zirka vil have høvdingen Barnas Guldtand nedkæmpet i Barnasborg og hans guldtand som bevis.",
    objectives: [{ type: "kill", monster: "barnas_chief", count: 1 }, { type: "collect", item: "guldtanden", count: 1 }],
    rewards: { xp: 640, gold: 240, choose: ["ash_shoulders", "ember_amulet", "ash_cloak"], ...humbai(250, 150) },
  },
  // --- Den umage alliance ---
  {
    id: "goblin_alliancen", name: "En umage alliance", giver: "asmund", level: 11, requires: "goblin_sporet",
    offer:
      "Luk døren. Toke har fortalt mig om de to slags gobliner. Bliver de enige, har de tre gange så mange spyd, som jeg har vagter. Og nu har jeg fået et bud fra nogen, jeg aldrig havde regnet med at høre fra: orkerne. De vil heller ikke have en goblinhær i ryggen. Deres udsending venter ved en sten nordvest for Karavanepladsen. Hør, hvad hun vil. Og sig det til Ulrik bagefter, før han skyder på hende.",
    progress: "Stenen står et stykke nordøst for vejen til Karavanepladsen. Hun hedder Morga. Læg våbnet fra dig, eller lad i det mindste være med at trække det.",
    complete: "Våbenhvile, hvis goblinerne går sammen. Og kun så længe. Hun lagde hånden på stenen, og det gjorde du også? Så gælder det. Lauget vil hade det her. Skriv det ned et sted: den dag Floddal blev reddet af nogen, vi ikke kan lide.",
    summary: "Asmund vil have dig til at høre, hvad orkernes udsending Morga har at sige, og give det videre til Ulrik på Karavanepladsen.",
    objectives: [
      { type: "talk", npc: "morga", text: "Asmund i Floddal spørger, hvad orkerne vil gøre, hvis goblinerne går sammen.", count: 1 },
      { type: "talk", npc: "ulrik", text: "Orkerne tilbyder våbenhvile, hvis goblinerne slutter pagt. Hold igen med pilene, når du ser Morga.", count: 1 },
    ],
    rewards: { xp: 320, gold: 110, items: [{ id: "potion", n: 4 }], ...floddal(100) },
  },
];
