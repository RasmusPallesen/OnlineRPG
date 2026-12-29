import type { QuestDef } from "./quests";
import { LAKE_STOP } from "./floddalNpcs";
import { townPoint } from "../world/valley";

/** Et sted i Dalen, man skal nå hen til (byens koordinater). */
const spot = (a: number, b: number, radius: number, label: string) => {
  const p = townPoint(a, b);
  return { type: "visit" as const, zone: "valley" as const, x: Math.round(p.x), z: Math.round(p.z), radius, label, count: 1 as const };
};
const liked = (n: number) => ({ factions: { floddal: n } });

/**
 * Startquestene i og omkring Floddal, niveau 1-10 (6.139). Rejsen går fra torvet ud i markerne, over møllen og
 * røverne ved vejen til kirkegården, skoven, søen og klosteret, og slutter med et bud til Lindevang.
 */
export const FLODDAL_QUESTS: readonly QuestDef[] = [
  // --- Niveau 1-2: byen og markerne ---
  {
    id: "floddal_velkommen", name: "Ny i Floddal", giver: "asmund", level: 1,
    offer:
      "Lauget skylder dig et ærligt svar, før du slår dig ned: Vi har det ikke let. Der er rotter i kornet, røvere på vejen, og de døde ligger uroligt. Men her er plads til folk med mod. Hils på Bodil i bageriet lige over torvet og på Brand i smedjen ude ad Storgade mod vest. De ved, hvor der er brug for hænder.",
    progress: "Bageriet ligger på torvets sydside, og smedjen ude mod Vesterport. Du kan høre den, før du kan se den.",
    complete: "Så kender de dit ansigt. Det er mere værd end et pas her på egnen. Tag en fakkel med; nætterne ved floden er mørke.",
    summary: "Asmund vil have dig til at hilse på Bodil i bageriet og Brand i smedjen.",
    objectives: [
      { type: "talk", npc: "bodil", text: "Asmund sender mig. Jeg er ny i byen.", count: 1 },
      { type: "talk", npc: "brand", text: "Asmund sender mig. Jeg er ny i byen.", count: 1 },
    ],
    rewards: { xp: 40, gold: 8, items: [{ id: "torch", n: 2 }, { id: "minor_potion", n: 2 }], ...liked(25) },
  },
  {
    id: "floddal_byvandring", name: "Dagnys byvandring", giver: "dagny", level: 1,
    offer:
      "Vil du kende en by, så gå den igennem. Se vandmøllen ved floden, kirken for enden af Kirkegade og den gamle Vesterport. Kom så tilbage, og fortæl mig, hvilken af dem der er ældst.",
    progress: "Møllen, kirken og porten. Følg brostenene, så kan du næsten ikke gå galt.",
    complete: "Kirken, siger du? Det tror alle. Men porten stod her, før der var nogen by at lukke inde. Ingen husker, hvad den skulle holde ude.",
    summary: "Dagny vil have dig til at se vandmøllen, kirken og Vesterport.",
    objectives: [spot(56, -42, 9, "Vandmøllen ved floden"), spot(0, 48, 8, "Kirken for enden af Kirkegade"), spot(-84, 0, 9, "Vesterport")],
    rewards: { xp: 40, gold: 6, ...liked(25) },
  },
  {
    id: "floddal_broed", name: "Brød til marken", giver: "bodil", level: 1, requires: "floddal_velkommen",
    offer:
      "Østen på Østergård har ikke hentet sit brød i to dage. Han går nok og vogter på sin hvede. Vil du tage et par brød med ud til ham? Gå op ad Nørregade, og følg markvejen mod øst til den røde lade.",
    progress: "Brødet bliver ikke blødere af at vente. Østergård ligger øst for byen, ved hvedemarken.",
    complete: "Så lever han da. Rotter, siger du? Så er det ikke underligt, at der kommer mindre mel fra møllen.",
    summary: "Bring Bodils brød til Østen på Østergård øst for byen.",
    objectives: [{ type: "talk", npc: "oesten", text: "Bodil sender brød. Hun var bange for, at du sultede.", count: 1 }],
    rewards: { xp: 40, gold: 6, items: [{ id: "minor_potion", n: 1 }], ...liked(25) },
  },
  {
    id: "floddal_rotter", name: "Rotter i hveden", giver: "oesten", level: 1,
    offer:
      "Se på de strå. Gnavet over i hoften, alle sammen. Markrotterne er blevet store som katte i år, og de er ikke bange for mig længere. Slå otte af dem ihjel, så der er noget at høste.",
    progress: "Det pusler stadig derinde. Hvedemarken ligger lige vest for laden.",
    complete: "Otte! Jeg har kun set kragerne arbejde så hårdt. Tak. Her er lidt til pungen, og sig til Kirstine på kroen, at jeg betaler min regning, når kornet er solgt.",
    summary: "Østen vil have otte markrotter i hvedemarken nedkæmpet.",
    objectives: [{ type: "kill", monster: "field_rat", count: 8 }],
    rewards: { xp: 40, gold: 12, items: [{ id: "minor_potion", n: 2 }], ...liked(50) },
  },
  {
    id: "floddal_haler", name: "Halerne tæller", giver: "kirstine", level: 1,
    offer:
      "Lauget giver en mønt for hver rottehale, og kroen tager imod dem. Nej, de kommer ikke i suppen. Bring mig seks, så giver jeg dig pengene og et varmt måltid oveni.",
    progress: "Seks haler. Der er rotter i hvedemarken mod øst og i kålmarken nord for byen.",
    complete: "Læg dem på bænken. Ikke på bordet! Sådan. Lauget takker, og det gør mine gæster også.",
    summary: "Kirstine på kroen vil have seks markrottehaler.",
    objectives: [{ type: "collect", item: "field_rat_tail", count: 6 }],
    rewards: { xp: 40, gold: 14, items: [{ id: "minor_potion", n: 2 }], ...liked(25) },
  },
  {
    id: "floddal_laden", name: "Lyden i laden", giver: "vibeke", level: 2,
    offer:
      "Hver aften letter de fra taget, og hver morgen er der en ko, der bløder. Flagermusene fra stubmarken er ikke, som de plejer at være. Slå syv af dem ned, så dyrene kan sove. Og jeg med.",
    progress: "De flyver over stubmarken lige nord for laden. Du hører dem, før du ser dem.",
    complete: "Så stille har her ikke været siden høsten. Mærk efter: Man kan høre floden herfra.",
    summary: "Vibeke vil have syv ladeflagermus på stubmarken ved Vestergård nedkæmpet.",
    objectives: [{ type: "kill", monster: "barn_bat", count: 7 }],
    rewards: { xp: 60, gold: 16, items: [{ id: "leather_belt", n: 1 }], ...liked(50) },
  },
  {
    id: "floddal_skaeftet", name: "Et ordentligt våben", giver: "brand", level: 2, requires: "floddal_velkommen",
    offer:
      "Det der kalder du et våben? Jeg har noget liggende, der passer bedre til dig, men skæftet mangler læder. Flagermusskind er det bedste: tyndt, sejt, og det glipper ikke, når hånden sveder. Skaf mig fem stykker.",
    progress: "Fem flagermusskind. Prøv Vestergård mod vest eller Søndergård på den anden side af broen.",
    complete: "Fint skind. Giv mig et øjeblik ... sådan. Mærk vægten. Den er din, og den er lavet til en som dig.",
    summary: "Brand skal bruge fem flagermusskind til et nyt våben til dig.",
    objectives: [{ type: "collect", item: "bat_leather", count: 5 }],
    rewards: { xp: 60, gold: 10, classItem: { knight: "bone_blade", barbarian: "hand_axe", mage: "wand", rogue: "sharp_knife", priest: "holy_rod" }, ...liked(25) },
  },
  // --- Niveau 3-4: møllen ---
  {
    id: "floddal_melet", name: "Melet, der forsvinder", giver: "sidsel", level: 3,
    offer:
      "Jeg vejer hver sæk om aftenen og igen om morgenen, og hver nat mangler der mel. Sporene går over broen til den pløjede mark. Rotterne dernede er ædt fede af mit arbejde. Slå otte af dem ned, og bring mig fire af sækkene, så jeg kan vise lauget, at jeg ikke snyder på vægten.",
    progress: "Den pløjede mark ligger sydvest for broen. Husk sækkene; det er dem, lauget vil se.",
    complete: "Mit eget mærke, og tandaftryk så brede som min hånd. Nu kan ingen kalde mig for tyv. Men så store rotter kommer ikke af sig selv ...",
    summary: "Sidsel vil have otte møllerotter syd for floden nedkæmpet og fire gnavede melsække bragt tilbage.",
    objectives: [{ type: "kill", monster: "mill_rat", count: 8 }, { type: "collect", item: "flour_sack", count: 4 }],
    rewards: { xp: 100, gold: 22, items: [{ id: "minor_potion", n: 3 }], ...liked(50) },
  },
  {
    id: "floddal_rottemor", name: "Rottemor", giver: "sidsel", level: 3, requires: "floddal_melet",
    offer:
      "Møllersvendene har set hende. De kalder hende Rottemor, og de griner ikke, når de siger det. Hun har gravet sig ned vest for marken. Så længe hun lever, kommer de andre igen. Tag gerne en ven med.",
    progress: "Hun ligger i sit hul vest for den pløjede mark. Hun er ikke alene dernede.",
    complete: "Så er det forbi med hende. Vælg noget fra kisten; det er pant fra folk, der aldrig kom efter deres mel.",
    summary: "Sidsel vil have Rottemor nedkæmpet vest for den pløjede mark.",
    objectives: [{ type: "kill", monster: "rat_mother", count: 1 }],
    rewards: { xp: 110, gold: 30, choose: ["chainmail", "leather_leggings", "skeleton_mage_hat", "skeleton_helmet"], ...liked(75) },
  },
  // --- Niveau 4-6: Kragebanden ---
  {
    id: "floddal_krager", name: "Krager ved vejen", giver: "palle", level: 4,
    offer:
      "Tre vogne på en måned. De kalder sig Kragebanden, og de sidder mellem vejen og floden, lidt vest for Vesterport, og holder øje med, hvem der kommer. Jeg kan ikke forlade porten. Men det kan du. Nedkæmp otte af røverne.",
    progress: "Gå ud ad porten, og hold til venstre, hvor vejen drejer mod nord. De har en udkigspost først, og lejren ligger længere inde.",
    complete: "Otte krager mindre på hegnet. Måske tør købmændene køre igen. Men deres høvding sidder der endnu.",
    summary: "Palle vil have otte kragerøvere mellem vejen og floden vest for byen nedkæmpet.",
    objectives: [{ type: "kill", monster: "crow_robber", count: 8 }],
    rewards: { xp: 140, gold: 35, items: [{ id: "potion", n: 2 }], ...liked(75) },
  },
  {
    id: "floddal_varer", name: "Jeppes stjålne varer", giver: "jeppe", level: 4,
    offer:
      "Salt, søm og et parti fine knapper. Væk! Kragerne tog det hele for næsen af min kusk. Pakkerne har mit segl. Bring mig seks af dem, så får du en rygsæk, der er bedre end den, du slæber på.",
    progress: "Seks pakker med mit segl. Røverne har dem på sig; de når aldrig at sælge noget, før de er fulde.",
    complete: "Knapperne! Alle sammen! Undskyld, det betyder meget for mig. Her er rygsækken, som lovet.",
    summary: "Jeppe vil have seks pakker stjålne varer tilbage fra Kragebanden.",
    objectives: [{ type: "collect", item: "stolen_goods", count: 6 }],
    rewards: { xp: 120, gold: 30, items: [{ id: "leather_pack", n: 1 }], ...liked(50) },
  },
  {
    id: "floddal_krage_per", name: "Krage-Per", giver: "palle", level: 5, requires: "floddal_krager",
    offer:
      "Krage-Per var vægter ligesom mig. Vi stod ved den samme port. Så fandt han ud af, at det betaler sig bedre at stå på den anden side af den. Slå tre af hans skytter ned, og gør så en ende på ham. Han sidder ved bålet længst inde.",
    progress: "Han bruger sin store økse, og skytterne dækker ham. Tag dem først, hvis du kan.",
    complete: "Så er det gjort. Jeg burde være glad. Tag noget fra våbenskabet; han havde alligevel nøglen til det engang.",
    summary: "Palle vil have Krage-Per og tre af hans skytter nedkæmpet i lejren vest for byen.",
    objectives: [{ type: "kill", monster: "crow_archer", count: 3 }, { type: "kill", monster: "crow_captain", count: 1 }],
    rewards: { xp: 190, gold: 60, classItem: { knight: "badge_shield", barbarian: "offhand_axe", mage: "spellbook", rogue: "sharp_offhand_knife", priest: "blessed_robe" }, ...liked(100) },
  },
  // --- Niveau 5-6: kirkegården ---
  {
    id: "floddal_uro", name: "Uro på kirkegården", giver: "ib", level: 5,
    offer:
      "Jeg lægger dem ned, og de står op igen. Det var sjovt den første gang. Nej, det var det ikke. De går rundt om koret bag kirken og finder ikke hjem. Læg otte af dem til hvile. Ordentligt denne gang.",
    progress: "Bag kirken, på begge sider af koret. De er langsomme, men de slår hårdt.",
    complete: "Jeg dækker dem til i aften. Med sten på. Tak skal du have.",
    summary: "Ib vil have otte rastløse døde på Floddals kirkegård lagt til hvile.",
    objectives: [{ type: "kill", monster: "restless_dead", count: 8 }],
    rewards: { xp: 170, gold: 40, items: [{ id: "potion", n: 2 }], ...liked(75) },
  },
  {
    id: "floddal_kirkesoelv", name: "Kirkens sølv", giver: "anselm", level: 5, requires: "floddal_uro",
    offer:
      "De døde bærer på noget. Ib har set det glimte. For længe siden gemte brødrene fra klosteret deres sølv i vores grave, da de måtte flygte. Bring mig fem stykker, så jeg kan se, hvem der kalder på det.",
    progress: "Fem stykker sølv. De holder fast i det, som om de var sat til at vogte det.",
    complete: "Mærket her er abbedens. Han døde i klosteret syd for søen, og ingen læste over ham. Er det ham, der kalder? Jeg må tænke. Kom til mig igen, når du er blevet stærkere.",
    summary: "Anselm vil have fem stykker kirkesølv fra de rastløse døde.",
    objectives: [{ type: "collect", item: "church_silver", count: 5 }],
    rewards: { xp: 160, gold: 45, items: [{ id: "silver_amulet", n: 1 }], ...liked(75) },
  },
  {
    id: "floddal_bud", name: "Bud til Lindevang", giver: "asmund", level: 5, requires: "floddal_krager",
    offer:
      "Nu, hvor vejen er åben, skal Lindevang have besked. Gå ud ad Vesterport og følg vejen til passet. På den anden side ligger landsbyen. Find høvdingen Ingrid ved kroen, og sig, at vognene kører igen. De har også brug for folk som dig derovre.",
    progress: "Vejen mod vest, gennem passet og ned til Lindevang. Ingrid er ikke svær at finde; hun er den, alle spørger.",
    complete: "Så er vi ikke alene længere. Kom og gå, som du vil. Der er arbejde i begge byer.",
    summary: "Bring Asmunds bud til Ingrid i Lindevang, gennem passet vest for Floddal.",
    objectives: [{ type: "talk", npc: "ingrid", text: "Floddals laug hilser: Vejen er åben, og vognene kører igen.", count: 1 }],
    rewards: { xp: 130, gold: 40, factions: { floddal: 50, lindevang: 50 } },
  },
  // --- Niveau 6-7: skoven og engen ---
  {
    id: "floddal_honning", name: "Honningtyven", giver: "kvist", level: 6,
    offer:
      "Først tog den én kube. Så tre. Nu kommer der flere, og bierne er flyttet ud i skoven af skræk. Bjørnene holder til syd for floden, inde mellem træerne. Nedkæmp seks af dem, før de lærer at gå over broen.",
    progress: "Skoven sydøst for broen. Hold dig fra dem, når de rejser sig på bagbenene.",
    complete: "Hør! De summer igen. Tag de her honningtavler. De læger bedre end noget, Maren koger sammen. Sig ikke, at jeg sagde det.",
    summary: "Kvist vil have seks brunbjørne i skoven syd for floden nedkæmpet.",
    objectives: [{ type: "kill", monster: "brown_bear", count: 6 }],
    rewards: { xp: 230, gold: 40, items: [{ id: "honeycomb", n: 5 }], choose: ["heath_cloak", "heath_gloves", "heath_boots", "heath_belt"], ...liked(75) },
  },
  {
    id: "floddal_urter", name: "Marens urter", giver: "maren", level: 6,
    offer:
      "Honning trækker feber ud, og bjørnene har samlet mere, end godt er. Bring mig fem tavler. Og kig ud over lygteengen syd for floden, når du alligevel er derude. Jeg vil vide, om lysene er kommet tilbage. Gå ikke hen til dem.",
    progress: "Fem honningtavler, og et blik ud over engen. Kun et blik.",
    complete: "Så de er der igen. Lygtemænd. Min mor lærte mig at vende trøjen om og gå hjem. Men nogen må gøre noget ved dem denne gang.",
    summary: "Maren vil have fem honningtavler fra bjørnene og besked om lysene på lygteengen.",
    objectives: [{ type: "collect", item: "honeycomb", count: 5 }, spot(-166, -132, 14, "Kanten af lygteengen")],
    rewards: { xp: 210, gold: 35, items: [{ id: "potion", n: 4 }], ...liked(50) },
  },
  {
    id: "floddal_lygtemaend", name: "Lys over engen", giver: "maren", level: 7, requires: "floddal_urter",
    offer:
      "En lygtemand er en, der gik vild og nu vil have selskab. De har allerede lokket Sidsels yngste svend halvvejs ud i floden. Sluk syv af dem, og bring mig fire af de gløder, de efterlader. Dem kan jeg brænde, så de ikke tænder igen.",
    progress: "Følg dem ikke. Lad dem komme til dig.",
    complete: "Se, hvordan de trækker mod syd, selv her i skålen. Mod søen. Noget dernede kalder på dem, og det er ældre end jeg er.",
    summary: "Maren vil have syv lygtemænd slukket på engen syd for floden og fire lygtegløder bragt til sig.",
    objectives: [{ type: "kill", monster: "will_o_wisp", count: 7 }, { type: "collect", item: "wisp_glow", count: 4 }],
    rewards: { xp: 300, gold: 60, items: [{ id: "potion", n: 3 }], ...liked(75) },
  },
  // --- Niveau 7-10: søen og klosteret ---
  {
    id: "floddal_soeen", name: "Kærren mod syd", giver: "niels", level: 7,
    offer:
      "Jeg lagde nogle ruser ud ved skovsøen i foråret. Nu tør jeg ikke hente dem. Tal med Esben på broens sydside, kør med hans kærre, og se, om badebroen står endnu. Mere beder jeg ikke om. Ikke endnu.",
    progress: "Esben holder syd for broen. Gå ud til badebroen, når I er fremme, men bliv på land.",
    complete: "Så står broen, men ruserne er flået i stykker? Det var det, jeg var bange for. Så er han vågen.",
    summary: "Tag kærren til skovsøen, og se til badebroen for Niels.",
    objectives: [{ type: "talk", npc: "esben", text: "Niels har brug for et par øjne ved søen. Kører du derned?", count: 1 }, { type: "visit", zone: "valley", x: Math.round(LAKE_STOP.toX), z: Math.round(LAKE_STOP.toZ), radius: 9, label: "Badebroen ved skovsøen", count: 1 }],
    rewards: { xp: 140, gold: 30, ...liked(50) },
  },
  {
    id: "floddal_noekken", name: "Nøkken", giver: "niels", level: 8, requires: "floddal_soeen",
    offer:
      "Min bror hørte en violin fra søen en aften og gik ud for at finde den, der spillede. Det var Nøkken. Jeg er for gammel og for bange, men du er ingen af delene. Find ham på bredden ved badebroen, og lad ham spille sin sidste vise.",
    progress: "Lyt efter musikken, og gå så mod den med våbnet trukket. Han vil have dig ud i vandet. Bliv på bredden.",
    complete: "Jeg sejlede ud i aften og lyttede. Kun siv og vand. Tak. Det her var min brors; han ville have, at det blev brugt.",
    summary: "Niels vil have Nøkken nedkæmpet på bredden ved badebroen i skovsøen.",
    objectives: [{ type: "kill", monster: "noekken", count: 1 }],
    rewards: { xp: 320, gold: 80, choose: ["silver_ring", "silver_earring", "heath_shoulders", "heath_bracers"], ...liked(100) },
  },
  {
    id: "floddal_doedslygten", name: "Lyset i dødslygten", giver: "anselm", level: 8, requires: "floddal_kirkesoelv",
    offer:
      "Klosteret syd for søen har stået tomt i hundrede år. Alligevel brænder der lys på dets kirkegård hver nat. Følg stien rundt om søen, og find ud af, hvem der tænder det. Spørg pænt. Ensomme folk er sjældent farlige.",
    progress: "Tag kærren til søen, og følg pilgrimsstien mod vest og op ad højen.",
    complete: "En eremit! Og jeg, der har bedt for ham som for en død. Hvis han siger, at abbeden går igen, så tror jeg ham.",
    summary: "Find den, der holder dødslygten tændt ved det forladte kloster, for Anselm.",
    objectives: [{ type: "talk", npc: "lambert", text: "Anselm i Floddal har set dit lys. Hvem er du?", count: 1 }],
    rewards: { xp: 200, gold: 40, items: [{ id: "potion", n: 3 }], ...liked(50) },
  },
  {
    id: "floddal_broedrene", name: "Brødrenes hvile", giver: "lambert", level: 8,
    offer:
      "De var gode mænd, de fleste af dem. Nu går munkene mellem gravene og beder en bøn uden ord, og vogterne står i kirken og venter på en ordre, der aldrig kommer. Giv seks munke og fire vogtere den hvile, jeg ikke kan give dem.",
    progress: "Munkene går på kirkegården og i klostergården. Vogterne står inde i kirken. Tag ikke for mange ad gangen.",
    complete: "Jeg hørte dem holde op, én efter én. Det er mange år siden, her har været så stille.",
    summary: "Lambert vil have seks munkegengangere og fire klostervogtere ved det forladte kloster lagt til hvile.",
    objectives: [{ type: "kill", monster: "cloister_monk", count: 6 }, { type: "kill", monster: "cloister_guard", count: 4 }],
    rewards: { xp: 400, gold: 80, items: [{ id: "potion", n: 3 }], ...liked(75) },
  },
  {
    id: "floddal_bedekranse", name: "Den sidste bøn", giver: "lambert", level: 9, requires: "floddal_broedrene",
    offer:
      "Der er én, jeg ikke har nævnt. Abbeden. Han lukkede porten til katakomberne indefra og ud og mistede sit navn på den forkerte side. Skal han kunne dø, må brødrene bede for ham. Bring mig seks af deres bedekranse, så beder jeg i deres sted.",
    progress: "Seks bedekranse. Perlerne husker ordene, selv om brødrene har glemt dem.",
    complete: "Seks kranse, seks stemmer. Det er nok til at gøre ham sårbar. Det, der er tilbage, er dit arbejde og ikke mit.",
    summary: "Lambert vil have seks bedekranse fra klosterets døde.",
    objectives: [{ type: "collect", item: "monk_rosary", count: 6 }],
    rewards: { xp: 370, gold: 70, items: [{ id: "potion", n: 3 }], ...liked(50) },
  },
  {
    id: "floddal_abbeden", name: "Den sorte abbed", giver: "lambert", level: 9, requires: "floddal_bedekranse",
    offer:
      "Han står i koret, hvor alteret var. Han er større, end han var i live, og koldere. Slå ham ned, og sig hans navn, når han falder: Ansgar. Gå ikke alene, hvis du kan undgå det.",
    progress: "I koret, bag den store bue. Når du hører mig bede, så skynd dig.",
    complete: "Ansgar. Ja. Nu kan jeg også høre det. Lygten får lov at brænde ud i nat. Tag det her fra klosterets kiste. Det blev smedet til en, der skulle beskytte det.",
    summary: "Lambert vil have Den sorte abbed nedkæmpet i koret i klosterkirken.",
    objectives: [{ type: "kill", monster: "black_abbot", count: 1 }],
    rewards: {
      xp: 600, gold: 150, items: [{ id: "potion", n: 3 }],
      classItem: { knight: "knights_longsword", barbarian: "reaver_axe", mage: "ash_wand", rogue: "dusk_dagger", priest: "ash_wand" },
      ...liked(200),
    },
  },
  {
    id: "floddal_laugets_bog", name: "Laugets bog", giver: "asmund", level: 9, requires: "floddal_abbeden",
    offer:
      "Rygtet løb hurtigere end kærren. Dit navn skal stå i laugets bog. Men først skal du tale med Thora. Hun siger, at du er ved at være klar til at vælge din vej, og hun tager sjældent fejl. Hun venter ved siden af mig, som altid.",
    progress: "Thora står lige derovre. Hun bider ikke. Ikke dem, hun kan lide.",
    complete: "Sådan. Blækket er tørt. Floddal vil altid være et hjem for dig. Men verden er større end vores dal: I Lindevang fortæller de om krypten under ruinerne og om Askeheden bag den. Gå med laugets velsignelse.",
    summary: "Tal med Thora, laugets våbenmester, og kom tilbage til Asmund.",
    objectives: [{ type: "talk", npc: "thora", text: "Asmund siger, at jeg skal finde min vej.", count: 1 }],
    rewards: { xp: 320, gold: 100, items: [{ id: "hiker_pack", n: 1 }], factions: { floddal: 150, lindevang: 100 } },
  },
];
