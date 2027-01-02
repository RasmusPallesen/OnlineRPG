import type { QuestDef, QuestObjective } from "./quests";
import { FLODDAL_NPCS } from "./floddalNpcs";
import { NAME_PLAQUES } from "../world/catacombs";
import { townPoint } from "../world/valley";

type Visit = Extract<QuestObjective, { type: "visit" }>;
/** Et sted i krypten, man skal nå hen til; `found` er det, man finder eller læser der. */
const below = (x: number, z: number, radius: number, label: string, found: string): Visit => ({ type: "visit", zone: "catacombs", x, z, radius, label, found, count: 1 });
/** Et sted i Dalen. */
const above = (p: { x: number; z: number }, radius: number, label: string, found: string): Visit => ({ type: "visit", zone: "valley", x: Math.round(p.x), z: Math.round(p.z), radius, label, found, count: 1 });
const liked = (n: number) => ({ factions: { floddal: n } });

/** Hvad der er tilbage på hver navnetavle, i samme rækkefølge som NAME_PLAQUES, og den side af muren, man læser den fra. */
const PLAQUES: ReadonlyArray<readonly [dx: number, dz: number, label: string, found: string]> = [
  [0, 1.4, "Tavlen med kornakset", "»Her hviler ____, som bagte vores brød.« Kornakset er helt. Navnet er hugget ud med tre rene slag."],
  [0, 1.4, "Tavlen med de to hænder", "»Her hviler ____ og ____, gift i fyrre år.« Der er kun støv, hvor navnene stod. Støvet er friskt."],
  [-1.4, 0, "Tavlen med barnefoden", "»Her hviler vores lille ____.« Mejslen er gledet her. Den, der huggede, må have rystet på hånden."],
  [1.4, 0, "Tavlen med klokken", "»Her hviler ____, som ringede for de andre.« Nogen har skrevet navnet igen med kul, og nogen har visket det ud."],
  [0, -1.4, "Tavlen med sværdet", "»Her hviler ____, kongens mand.« Under hullet står med små bogstaver: Tilgiv mig."],
  [0, -1.4, "Den tomme tavle", "Her har aldrig stået et navn. Kun en linje, der er gjort klar, og et årstal, der ikke er kommet endnu."],
];

/**
 * Lamberts quests i krypten under klosteret, niveau 10-15 (6.195). De fortsætter efter "Den sorte abbed" og følger rummene
 * mod kongen; undervejs går det op for en, hvem Lambert er. Til sidst får enten Alban eller Eskil Navnebogen.
 */
export const CRYPT_QUESTS: readonly QuestDef[] = [
  {
    id: "krypten_trappen", name: "Trappen, han låste", giver: "lambert", level: 10, requires: "floddal_abbeden",
    offer:
      "Du hørte det også, ikke? Da du sagde Ansgars navn, gik der en lås op. Porten til trappen har været lukket, siden han lukkede den, og han brugte sit eget navn som nøgle. Der står en læsepult i forkammeret. Brødrene læste fra den hver nat. Gå ned, og se, hvad der ligger på den. Lægbrødrene dernede taler ikke. De vil heller ikke have, at du gør det.",
    progress: "Trappen er i korsarmen i kirken. Pulten står lige før døren ned til Stenkredsen.",
    complete: "En side af Navnebogen. Så skrev de i den til det sidste. Hver nat læste vi de dødes navne højt, så de vidste, at nogen huskede dem. Så længe de levende siger dit navn, kan intet andet kalde på dig. Jeg mener, de læste. Brødrene. Du må undskylde, det er sent.",
    summary: "Gå ned i krypten under klosteret, og læs siden på pulten i forkammeret for Lambert.",
    objectives: [
      { type: "kill", monster: "silent_brother", count: 3 },
      below(3.6, -73.2, 2.6, "Siden på læsepulten", "»Læs dem højt, hver nat, alle sammen. Det, der kalder nedefra, kan kun tage dem, vi har glemt.« Resten af siden er revet af."),
    ],
    rewards: { xp: 300, gold: 100, items: [{ id: "potion", n: 3 }], ...liked(50) },
  },
  {
    id: "krypten_lyttende", name: "Dem, der stadig lytter", giver: "lambert", level: 10, requires: "krypten_trappen",
    offer:
      "Under trappen ligger Stenkredsen. Den er ældre end klosteret. Brødrene lagde dem, der ikke kunne finde ro, omkring stenene, så de kunne høre oplæsningen. Så holdt oplæsningen op, og de blev ved med at lytte. Nu lytter de efter hvem som helst. Giv otte af dem lov til at holde op.",
    progress: "De ligger helt stille, til nogen går forbi. Gå langs væggen, og væk dem to ad gangen.",
    complete: "De ventede på at høre deres eget navn. I alle de år. Man skulle tro, at nogen kunne være gået ned og have sagt dem. Det er jo ikke mange trin.",
    summary: "Lambert vil have otte af de lyttende omkring Stenkredsen lagt til hvile.",
    objectives: [{ type: "kill", monster: "the_listener", count: 8 }],
    rewards: { xp: 380, gold: 110, items: [{ id: "potion", n: 3 }], ...liked(50) },
  },
  {
    id: "krypten_navne", name: "Navne i støv", giver: "lambert", level: 11, requires: "krypten_lyttende",
    offer:
      "Mod vest ligger Nischegangene, hvor klosteret begravede sine egne og landsbyens folk. Hver niche har en tavle. Læs seks af dem for mig. Jeg vil vide, om der er noget tilbage af navnene, eller om fugten har taget dem. Skriv ned, hvad du ser. Også hvis det er ingenting.",
    progress: "Seks tavler, alle i gangenes ydermure. Gangene går i ring, så du kan ikke fare helt vild.",
    complete: "Hugget ud. Nej, det var ikke fugten. Det var en mejsel. Kongens navn blev taget først, og da det ikke hjalp, tog de alle de andre. De troede, at den, der ikke har et navn, ikke kan kaldes på. Det er rigtigt. Men han kan heller ikke hvile. Spørg mig ikke, hvem der holdt mejslen. Ikke i aften.",
    summary: "Lambert vil vide, hvad der står på de seks navnetavler i Nischegangene.",
    objectives: NAME_PLAQUES.map((p, i) => below(p.x + PLAQUES[i]![0], p.z + PLAQUES[i]![1], 2.4, PLAQUES[i]![2], PLAQUES[i]![3])),
    rewards: { xp: 420, gold: 120, items: [{ id: "potion", n: 3 }], ...liked(50) },
  },
  {
    id: "krypten_regnskabet", name: "Regnskabet i Benhuset", giver: "lambert", level: 12, requires: "krypten_navne",
    offer:
      "For enden af gangene ligger Benhuset. Der var en broder, som førte regnskab over de døde, og han var så grundig, at han blev ved, da han selv var en af dem. Han skriver på knogler nu. Stands ham. Hvis der står noget om en konge i hans regnskab, så vil jeg vide det.",
    progress: "Hans bensamlere bringer ham det, han skriver på. Tag dem først, ellers bringer de dig.",
    complete: "Fire hundrede og elleve grave og én streg. Stregen er kongen. Han ligger i en gravhøj, der var her, før vi byggede oven på den. Og det her, ridset i et skulderblad: AL. Det er en tredjedel af et navn. Ansgar delte det i tre, så ingen kunne komme til at sige det. Behold stykket. En af dørene dernede kender det.",
    summary: "Lambert vil have Benskriveren og fire af hans bensamlere i Benhuset nedkæmpet.",
    objectives: [{ type: "kill", monster: "bone_gatherer", count: 4 }, { type: "kill", monster: "bone_scribe", count: 1 }],
    rewards: { xp: 520, gold: 150, choose: ["ash_shoulders", "ash_belt", "ash_boots"], ...liked(75) },
  },
  {
    id: "krypten_kaeder", name: "Kældermesterens kæder", giver: "lambert", level: 13, requires: "krypten_regnskabet",
    offer:
      "Nord for gangene er Bodskælderen. Det var der, man gik ned og fastede, når man havde noget at angre. Siden blev den brugt til noget andet. Nogle af brødrene nægtede at glemme. De blev ved med at sige navnene, højt, også om dagen. Kældermesteren fik dem til at holde op. Løs dem. Og giv ham, hvad han har fortjent.",
    progress: "Han har en krog, og han hiver folk til sig med den. Bliv ikke stående midt på gulvet.",
    complete: "De blev lænket, fordi de huskede. Seks af dem. Jeg kan sige dem alle sammen: Torben, Hjalte, Mads, Lave, Peder og unge Rolf. Hvor jeg ved det fra? Jeg har boet her længe. Det, der er hamret ind i kæden, er DE. Nu har du to stykker, og så kan du komme til Kulen.",
    summary: "Lambert vil have seks lænkede brødre og Kældermesteren i Bodskælderen nedkæmpet.",
    objectives: [{ type: "kill", monster: "chained_brother", count: 6 }, { type: "kill", monster: "cellar_master", count: 1 }],
    rewards: { xp: 620, gold: 170, choose: ["ash_bracers", "ash_gloves", "ember_amulet"], ...liked(75) },
  },
  {
    id: "krypten_aander", name: "Det, der ånder", giver: "lambert", level: 13, requires: "krypten_kaeder",
    offer:
      "Bag de to navnedøre er Kulen. Vi gravede den ikke. Den var der, og om vinteren kunne man høre den trække vejret. Ansgar gik derned alene den sidste nat og kom op uden sit brev. Han havde skrevet et, det ved jeg. Find det. Det ligger sikkert på stenen i bunden. Dem, der er blevet kaldt, samler sig dernede, og de kommer alle på én gang.",
    progress: "Rampen går ned langs kanten. Ryd den ene ende af bunden ad gangen, og hold ryggen mod væggen.",
    complete: "Læs det for mig. Nej, det hele. »Den, der skrabede navnet ud, lever endnu. Jeg har ikke kunnet få mig selv til at skrive ham ud med os andre.« Ja. Så skrev han det altså. Giv mig et øjeblik. Der er røg i øjnene fra lygten.",
    summary: "Find abbed Ansgars brev i bunden af Kulen, og giv otte af de kaldte fred.",
    objectives: [
      { type: "kill", monster: "called_dead", count: 8 },
      below(-2, 4.6, 3, "Ansgars brev på stenen", "»Den, der skrabede navnet ud, lever endnu. Jeg har ikke kunnet få mig selv til at skrive ham ud med os andre. Må nogen tilgive os begge. Ansgar.«"),
    ],
    rewards: { xp: 620, gold: 160, items: [{ id: "potion", n: 4 }], ...liked(75) },
  },
  {
    id: "krypten_skriver", name: "Den sidste skriver", giver: "lambert", level: 14, requires: "krypten_aander",
    offer:
      "Fra bunden af Kulen går der en gang til Skriverens kapel. Den sidste skriver sidder der endnu med Navnebogen, og han retter i den. Hvert navn, han stryger, rejser sig et andet sted. Tag bogen fra ham, og bring den herop. Jeg beder dig om én ting: Slå ikke op i den på vejen.",
    progress: "Ånderne ved pultene hjælper ham. Når han tier, tænker han, og det er dér, du skal slå til.",
    complete: "Der er den. Den er tungere, end jeg husker. Her er de alle sammen, streget over, én for én, og så et sted, hvor der ikke er en streg, men et hul i siden. Du har set efter, ikke? Du har set skriften i margenen. Og du har set min, når jeg skriver regning på en eliksir. Kom tilbage, når du har hvilet dig. Så skal du få det at vide.",
    summary: "Lambert vil have Den sidste skriver nedkæmpet og Navnebogen bragt op fra kapellet.",
    objectives: [{ type: "kill", monster: "last_scribe", count: 1 }, { type: "collect", item: "name_book", count: 1 }],
    rewards: { xp: 900, gold: 220, choose: ["ash_cloak", "ash_ring", "ember_earring"], ...liked(100) },
  },
  {
    id: "krypten_navnet", name: "Navnet, der mangler", giver: "lambert", level: 14, requires: "krypten_skriver",
    offer:
      "Det var mig. Jeg var den yngste og havde den roligste hånd, og Ansgar gav mig kniven. Jeg skrabede kongens navn ud, og da det gik galt, huggede jeg alle de andre. Så skrev de sig selv ud. Jeg løb. Mit navn står ikke i bogen, og derfor har ingen kaldt på mig, heller ikke døden. Det er hundrede år siden. Her er en side med mit navn. Læg den på alteret i skriverens kapel. Gå så gennem den tredje navnedør, og bryd hirdens vagt. Jeg vil stå i bogen, når kongen falder.",
    progress: "Alteret er for enden af kapellet. Hirden ligger i kisterne i hallen bagved, og de vågner, når man går forbi.",
    complete: "Jeg mærkede det, da du lagde den. Som når nogen siger ens navn i et andet rum. Og lidt efter var der en, der sagde det igen, og det var ikke dig. Så kan den altså også kalde på mig nu. Godt. Det er sådan, det skal være. Jeg har været bange i hundrede år, og jeg er træt af det.",
    summary: "Læg siden med Lamberts navn på alteret i Skriverens kapel, og nedkæmp seks af kongens hirdmænd.",
    objectives: [
      below(-50.2, 3, 2.8, "Alteret i Skriverens kapel", "Du lægger siden på alteret. Blækket løber et øjeblik og falder til ro: Lambert, den sidste af brødrene. Dybt nede bliver der stille, som når nogen holder vejret."),
      { type: "kill", monster: "kings_hird", count: 6 },
    ],
    rewards: { xp: 850, gold: 220, items: [{ id: "potion", n: 5 }], ...liked(100) },
  },
  {
    id: "krypten_kongen", name: "Kongen uden navn", giver: "lambert", level: 15, requires: "krypten_navnet",
    offer:
      "Nu har du det hele. AL, DE, MAR. Jeg siger det ikke højt her, og det skal du heller ikke, før du står foran ham. Han var ikke ond. Han blev kaldt på, og vi tog det eneste, han kunne have holdt fast i. Gå ned i gravhøjen, og giv ham hans navn tilbage på den måde, man giver det til en konge, der ikke vil lægge sig. Tag folk med. Og se bag tronen. Det, der kaldte på ham, kom et sted fra.",
    progress: "Han trækker folk til sig og vækker sin hird, når han bliver presset. Når han husker sit navn, slår han hårdest.",
    complete: "Aldemar. Så hed han det. Jeg har båret på det så længe, og jeg havde glemt, hvor smukt det er. Han ligger stille nu, siger du, men stemmen gør ikke. Så var den aldrig hans. Tag bogen. Jeg kan ikke passe på den alene. Alban i Floddal vil læse navnene op, så de døde kan hvile. Eskil vil bruge den til at finde den, der kalder. Det er begge dele rigtigt, men der er kun én bog. Jeg bliver her ved lygten.",
    summary: "Lambert vil have Kongen uden navn nedkæmpet i gravhøjen og vide, hvad der er bag hans trone.",
    objectives: [
      { type: "kill", monster: "nameless_king", count: 1 },
      below(18, 48, 3, "Revnen bag tronen", "Der kommer kulde op af revnen, og der er langt ned. Så siger en stemme dernede et navn, venligt og lidt forkert, som om den øver sig. Det er dit."),
    ],
    rewards: { xp: 1500, gold: 400, choose: ["aldemar_cloak", "aldemar_belt", "aldemar_ring"], ...liked(200) },
  },
  // Valget til sidst: bogen kan kun gives til én (kravet `quest_not`), og den, der ikke fik den, tilbyder ikke længere sin quest.
  {
    id: "krypten_alban", name: "Læs det højt (Alban)", giver: "alban", level: 15, requires: "krypten_kongen",
    requirements: [{ type: "quest_not", quest: "krypten_eskil" }],
    offer:
      "Er det den? Jeg troede, den var brændt. Giv den til mig, så skal hvert navn blive læst op i Floddal, hver aften, så længe der er en præst i byen. Men den første gang skal det være dig. Læs dem på vores kirkegård, og læs dem ved lygten hos Lambert. De kender din stemme nu. Jeg ved, at Eskil også vil have bogen. Giver du den til mig, får han den ikke.",
    progress: "Stil dig bag kirken, midt mellem gravene. Gå bagefter til dødslygten ved klosteret, og tag dig god tid. Der er mange navne.",
    complete: "Jeg stod i døren og lyttede. Der var nogen, der gik hjem, mens du læste. Jeg så dem ikke, men lågen gik. Tag denne bedekrans. Brødrene bad med den, da de stadig kunne huske ordene, og de døde vil tænke sig om, før de rører dig.",
    summary: "Giv Navnebogen til Alban, og læs navnene op på Floddals kirkegård og ved dødslygten hos Lambert. Så får Eskil den ikke.",
    objectives: [
      above(townPoint(0, 84), 5, "Navnene læst på kirkegården", "Du læser, til stemmen er hæs. Ved det sidste navn lægger vinden sig, og et sted bag dig går en låge i."),
      above(FLODDAL_NPCS.find((n) => n.id === "lambert")!, 6, "Navnene læst ved dødslygten", "Lambert siger navnene sammen med dig uden at se i bogen. Han kan dem alle sammen. Flammen i lygten står helt lige."),
    ],
    rewards: { xp: 1100, gold: 250, items: [{ id: "brothers_beads", n: 1 }], ...liked(200) },
  },
  {
    id: "krypten_eskil", name: "Læs det højt (Eskil)", giver: "eskil", level: 15, requires: "krypten_kongen",
    requirements: [{ type: "quest_not", quest: "krypten_alban" }],
    offer:
      "Læg den på bordet. Forsigtigt. Ved du, hvad det er? Det er ikke en liste. Det er en samtale, og der er nogen, der har svaret. Alban vil synge de døde i søvn, og det er pænt af ham, men så længe noget kalder på dem, vågner de igen. Giv bogen til mig, og læs et navn højt to steder: på stenen i Kulen og ved revnen bag tronen. Lyt efter, hvor svaret kommer fra. Giver du den til mig, får Alban den ikke.",
    progress: "Stenen i bunden af Kulen og revnen bag kongens trone. Læs et navn, der ikke er dit eget.",
    complete: "Længere nede begge gange? Og den gentog navnet, som om den prøvede det på? Så leder den. Den, der kalder, har ikke noget navn selv, og den håber, at et af vores passer. Det er det uhyggeligste, jeg har skrevet ned i år. Her, en ring af blækket fra bogen. Det er ikke tørt. Det bliver det aldrig.",
    summary: "Giv Navnebogen til Eskil, og læs et navn højt ved stenen i Kulen og ved revnen bag tronen. Så får Alban den ikke.",
    objectives: [
      below(-2, 4.6, 3, "Et navn læst ved stenen i Kulen", "Du læser et navn. Kulen trækker vejret ind, og svaret kommer nedefra, langt under gulvet: det samme navn, sagt som et spørgsmål."),
      below(18, 48, 3, "Et navn læst ved revnen", "Du læser et navn ned i mørket. Stemmen siger det to gange, den anden gang næsten rigtigt. Så tier den, som om den ikke var den, den ledte efter."),
    ],
    rewards: { xp: 1100, gold: 250, items: [{ id: "living_ink_ring", n: 1 }], ...liked(100) },
  },
];
