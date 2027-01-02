import type { QuestDef } from "./quests";
import { LUMBER_TRACKS, LUMBER_YARD, OLD_OAKS, RAVEN_POST, SKOV_CAMP } from "../world/ravenCamp";

const see = (p: { x: number; z: number }, radius: number, label: string, found: string) => ({ type: "visit" as const, zone: "ravenwood" as const, x: p.x, z: p.z, radius, label, found, count: 1 as const });
const inYard = (dx: number, dz: number) => ({ x: LUMBER_YARD.x + dx, z: LUMBER_YARD.z + dz });
const inCamp = (dx: number, dz: number) => ({ x: SKOV_CAMP.x + dx, z: SKOV_CAMP.z + dz });
const liked = (n: number) => ({ factions: { hedevogterne: n } });
const oak = (i: 0 | 1 | 2, label: string, found: string) => see(OLD_OAKS[i], 6, label, found);

/**
 * Skovbrynets quests, niveau 12-13 (6.197). Hovedlinjen "Det sidste bål" går fra de fældede ege til det forsvundne
 * tømmerhold og brevet, ravnen kommer med. Her begynder også to linjer, der fortsætter dybere inde i skoven: "Brænde
 * til saltet" og "De fire huse i skoven". Temaet er indbydelsen: Fyrsten kan kun tage dem, der siger ja.
 */
export const RAVEN_QUESTS: readonly QuestDef[] = [
  // --- Det sidste bål ---
  {
    id: "skov_falder", name: "Skovbrynet falder", giver: "torunn", level: 12,
    offer:
      "Vi holdt vagt på heden, til der ikke var mere at vogte. Så gik vi hertil, fordi nogen skal stå mellem landsbyerne og det dér. Det er en god skov om dagen. Hør, man kan høre økserne. Men de gamle ege ved kanten har stået, siden før der var en vej, og nu fælder de dem. Gå ned på tømmerpladsen, og se på stubbene. Og spørg Asger, hvem der har bestilt det.",
    progress: "Tømmerpladsen ligger syd for vejen. Følg sporet, hvor vognene drejer af. Asger er ham, der ikke griner.",
    complete: "Breve med et segl, en krone og intet navn? Og tre hundrede ringe i stubben, og så én, der var sort. Jeg har hørt det sagt, at egene holdt noget ude. Jeg troede, det var noget, man sagde til børn. Sæt dig ved bålet. Jeg skal lige tænke.",
    summary: "Torunn vil have dig til at se på de fældede ege på Hugstens tømmerplads og spørge Asger, hvem der har bestilt dem.",
    objectives: [
      see(inYard(2.5, -21), 7, "Stubbene af de gamle ege", "Du tæller ringene. Omkring den tre hundrede og tolvte er der én, der er helt sort, og den er våd, når du rører ved den. Resten af stubben er tør."),
      { type: "talk", npc: "asger", text: "Skovfogden vil vide, hvem der betaler for de gamle ege.", count: 1 },
    ],
    rewards: { xp: 360, gold: 110, items: [{ id: "potion", n: 3 }], ...liked(60) },
  },
  {
    id: "skov_hugst", name: "Den forsvundne hugst", giver: "asger", level: 12, requires: "skov_falder",
    offer:
      "Jeg sagde ikke det hele til dig. Forleden gik syv af mine mænd i seng derovre i teltene. Om morgenen var de væk. Der var ikke blod, og der var ikke larm, og Laust sov ti skridt derfra. Men se på økserne. Jeg har råbt ad de folk i fjorten år om at stille deres økser ordentligt. Det har de aldrig gjort. Gå det igennem, og sig, at jeg har overset noget.",
    progress: "Økserne står for enden af pladsen mod vest. Bordet står ved teltene. Derfra går der spor ind under træerne.",
    complete: "I gåsegang. Syv voksne mænd i gåsegang, og de gik. De løb ikke. Man løber, hvis man er bange, og man går, hvis ... hvis nogen har sagt værsgo. Gå tilbage til Torunn med det. Jeg bliver her, til de kommer hjem. Nogen skal holde ild i bålet.",
    summary: "Asger vil have dig til at undersøge, hvor hans tømmerhold på syv mand er blevet af.",
    objectives: [
      see(LUMBER_TRACKS[0], 4, "Økserne for enden af pladsen", "Syv økser i en række med lige lang afstand og æggen samme vej. Skafterne er tørret af. Der er plads til én mere."),
      see(LUMBER_TRACKS[1], 3.5, "Det dækkede bord", "Der er øst op til syv. Ingen har rørt maden. Stolene er ikke væltet; de er skubbet pænt ind, som man gør, når man er på besøg."),
      see(LUMBER_TRACKS[2], 6, "Sporene ind i skoven", "Syv par støvler i gåsegang, og de første har trådt så roligt, at mosset har rejst sig igen. Ved siden af dem går der ingen. Men alle syv har holdt til højre, som man gør, når man følges med nogen."),
    ],
    rewards: { xp: 440, gold: 130, items: [{ id: "potion", n: 3 }, { id: "torch", n: 2 }], ...liked(60) },
  },
  {
    id: "skov_brevet", name: "Brevet", giver: "torunn", level: 13, requires: "skov_hugst",
    offer:
      "Så kommer den tredje regel. Du svarer ikke, hvis nogen kalder dit navn derinde. Heller ikke, hvis du kender stemmen. Jeg havde en bror, der syntes, at det var en tåbelig regel. Følg vejen mod vest til den sidste milepæl, hvor de store træer begynder. Ikke længere. Liv siger, at der har siddet en ravn på den siden i går, og at den ikke flytter sig. Se, hvad den vil.",
    progress: "Den sidste milepæl på Skovvejen, lige før skoven lukker sig. Gå mens det er lyst.",
    complete: "Dit navn. Ikke til den, der finder det, og ikke til skovvagten. Dit. Hvor længe har du været her, tre dage? Min bror fik også sådan et. Jeg fandt det i hans støvle. Det står ikke i brevet, men jeg siger det: Han kan kun tage dem, der siger ja. Så sig ikke ja til noget. Elna vil brænde det. Leonora vil bede dig om at gemme det. Det er dit brev, og det er det, der er hele sagen.",
    summary: "Torunn vil have dig til at se, hvad ravnen på den sidste milepæl før Den Tavse Skov vil.",
    objectives: [see({ x: RAVEN_POST.x, z: RAVEN_POST.z + 2 }, 4, "Ravnen på den sidste milepæl", "Ravnen ser på dig, først med det ene øje og så med det andet, som om den sammenligner. Så lægger den et foldet brev på stenen foran dig. Dit navn står på det, skrevet af en, der har øvet sig.")],
    rewards: { xp: 520, gold: 150, items: [{ id: "raven_letter", n: 1 }], choose: ["ash_bracers", "ash_gloves", "ash_belt"], ...liked(100) },
  },
  // Valget: brevet kan kun brændes eller gemmes (quest_not), og skoven husker, hvad man gjorde.
  {
    id: "skov_braend", name: "Brænd det", giver: "soester_elna", level: 13, requires: "skov_brevet",
    requirements: [{ type: "quest_not", quest: "skov_gem" }],
    offer:
      "Må jeg se? Nej, hold det selv. Jeg vil ikke røre det, det er ikke mit navn. Et brev er en dør, barn. Den står på klem, så længe du har det i lommen. Læg det på bålet, mens andre ser på, og sig højt, at du ikke kommer. Så er der svaret, og svaret var nej. Leonora vil sige, at det er uhøfligt. Det er det også. Brænder du det, kan du ikke gemme det.",
    progress: "Bålet midt i lejren. Sig det højt. Det er meningen, at nogen skal høre det.",
    complete: "Så du flammen? Den blev ikke blå, og den hvislede ikke. Det var bare papir, der brændte. Det er derfor, det virker. Han kan leve med had, men ikke med et nej tak. Her. Den lyser ikke mere, end et lys skal.",
    summary: "Brænd brevet på bålet i Skovvagtens lejr, og sig højt, at du ikke kommer. Så kan du ikke gemme det for Leonora.",
    objectives: [
      { type: "collect", item: "raven_letter", count: 1 },
      see(inCamp(0, 0), 5, "Et nej, sagt højt ved bålet", "Du siger det højt. Snakken rundt om bålet holder op. Vidar tager hjelmen af, og et sted ude i mørket letter en ravn."),
    ],
    rewards: { xp: 380, gold: 90, choose: ["ember_amulet", "ember_earring"], houses: { lysets_kamp: 150, vampyrkulten: -75 } },
  },
  {
    id: "skov_gem", name: "Gem det", giver: "leonora", level: 13, requires: "skov_brevet",
    requirements: [{ type: "quest_not", quest: "skov_braend" }],
    offer:
      "Nej, hvor smukt. Han har skrevet det selv, kan du se det? Han gør det ellers aldrig mere. Søster Elna vil have dig til at brænde det, og det er selvfølgelig din ret. Men et nej kan kun siges én gang, og så er døren lukket, også for dig. Gem det. Det forpligter ikke til noget. Gå blot hen til den store eg ude mod vest, hold papiret op mod lyset, og læs det én gang til. Gemmer du det, kan du ikke brænde det bagefter.",
    progress: "Egen nærmest lejren mod vest. Du behøver ikke at svare. Det er kun høfligt at læse det, man får.",
    complete: "Der stod mere, ikke? Det gør der altid, når man læser ordentligt. Du har ikke sagt ja. Det vil jeg gerne have, at du lægger mærke til, at jeg sagde. Men du sagde heller ikke nej, og det er der heller ingen derinde, der glemmer. Tag den her. Den er fra huset.",
    summary: "Gem brevet, og læs det igen ved den store eg vest for lejren, som Leonora beder om. Så kan du ikke brænde det hos Elna.",
    objectives: [oak(0, "Brevet læst igen ved egen", "Mod lyset er der en linje til, skrevet med noget, der ikke er blæk: Tag endelig en ven med. Nederst er der sat plads af til et svar.")],
    rewards: { xp: 380, gold: 90, choose: ["ash_ring", "ash_mask"], houses: { vampyrkulten: 150, lysets_kamp: -75 } },
  },
  // --- Lejrens egne ærinder ---
  {
    id: "skov_ulve", name: "De tæller os", giver: "vidar", level: 13,
    offer:
      "Om dagen er det almindelige ulve. Dem kan man snakke med. Om natten kommer de andre. De er større, og de hyler ikke, og de går rundt om gærdet, den samme vej, hele natten. Liv siger, at de leder efter et hul. Jeg siger, at de tæller os. Hjælp mig med at få dem til at tælle forkert. De kommer først, når det er mørkt.",
    progress: "Seks af de mørke. De kommer helt op til gærdet, når solen er nede. Om dagen er de der ikke, og der er heller ingen spor.",
    complete: "Seks! Og jeg tog selv én. En halv. Liv skubbede. Gå ind og få noget at spise, og gå så ikke ud igen, før jeg kan se træerne.",
    summary: "Vidar vil have seks af de mørke ulve, der går rundt om lejren om natten, nedkæmpet.",
    objectives: [{ type: "kill", monster: "dusk_wolf", count: 6 }],
    rewards: { xp: 460, gold: 140, items: [{ id: "potion", n: 3 }], ...liked(75) },
  },
  {
    id: "skov_skinke", name: "Skinke til tyve", giver: "rikke", level: 12,
    offer:
      "Ved du, hvad skovens bedste hemmelighed er? Agern. Svinene har ædt dem siden september, og nu er de så fede, at de er sure over det. Bring mig fem skinker, så er der til hele lejren, til skovhuggerne og til hende den blege, som aldrig spiser noget, men altid siger pænt tak.",
    progress: "Fem skinker. Svinene roder i skoven på begge sider af vejen. Når de skraber i jorden, så gå til siden.",
    complete: "Se dem lige! I aften synger Vidar, og det er din skyld. Jeg sætter en skål til side til de syv. Man ved jo aldrig, hvornår folk kommer hjem.",
    summary: "Rikke vil have fem skinker fra oldensvinene omkring Skovbrynet.",
    objectives: [{ type: "collect", item: "boar_ham", count: 5 }],
    rewards: { xp: 380, gold: 110, items: [{ id: "potion", n: 4 }], ...liked(50) },
  },
  {
    id: "skov_groed", name: "Ingen smørklat", giver: "laust", level: 12,
    offer:
      "Du må ikke grine. Der bor en nisse på pladsen. Han flyttede ind, da vi kom, og han passede på værktøjet, og vi satte grød ud til ham. Men den aften, de andre gik ... der var der ingen, der huskede smørret. Og jeg tænker, at hvis nogen så noget den nat, så var det ham. Få en skål af Rikke. Med smørklat! Sæt den på stubben helt mod øst, og gå så væk og kig den anden vej.",
    progress: "Rikke laver grød i lejren. Stubben står i den østlige ende af pladsen. Du skal kigge den anden vej, ellers gælder det ikke.",
    complete: "Spiste han den? Og han lagde syv knapper? I en række? Det er Oles knap, den dér. Og Mikkels. Så så han dem gå. Han har talt dem, ligesom man tæller får. Jeg sætter grød ud hver aften nu. Det er det mindste.",
    summary: "Laust vil have dig til at hente grød med smørklat hos Rikke og stille den på nissens stub på tømmerpladsen.",
    objectives: [
      { type: "talk", npc: "rikke", text: "Har du en skål grød til en nisse? Med smørklat?", count: 1 },
      see(inYard(-22.5, -4), 3.5, "Grøden sat på nissens stub", "Du kigger den anden vej. Der lyder en ske mod træ, meget hurtigt. Da du vender dig, er skålen tom, og på stubben ligger der syv knapper i en lige række."),
    ],
    rewards: { xp: 340, gold: 90, items: [{ id: "nisse_button", n: 2 }, { id: "potion", n: 2 }], ...liked(40) },
  },
  {
    id: "skov_soevn", name: "Joar sover ikke", giver: "liv", level: 13, requires: "skov_ulve",
    offer:
      "Ikke så højt. Det er Joar. Han siger, at han ikke sover, men han snorker, så teltdugen flagrer, og så pludselig gør han ikke. Jeg har været oppe for at se efter to gange, og begge gange var hans plads tom, og om morgenen lå han der igen. Jeg vil ikke sige det til Torunn, hvis det ikke er noget. Se på hans ting i hytten mod vest, og se på gærdet bag ved den. Og sig ikke til ham, at jeg har spurgt.",
    progress: "Hytten mod vest i lejren, og gærdet lige bag ved den. Gør det, mens han står vagt.",
    complete: "Våde støvler og grå hår på gærdet. Og på indersiden, siger du. Ikke en, der er brudt ind, så. Lad mig lige ... nej. Vi siger det ikke til nogen. Han bar mig hjem fra heden på ryggen, da jeg havde fået en pil i benet. Vi venter og ser. Det er sikkert ingenting.",
    summary: "Liv vil have dig til at se på Joars plads i hytten og på gærdet bag den, uden at han opdager det.",
    objectives: [
      see(inCamp(15.4, 1.2), 3.5, "Joars plads ved hytten", "Støvlerne står pænt ved døren. De er våde til knæene, og det har ikke regnet. I kanten af tæppet sidder der en rød tråd, tygget over."),
      see(inCamp(26.4, -3.6), 4, "Gærdet bag hytten", "Øverst på to af pælene er barken skrabet af, og der hænger grå, stride hår. Sporene begynder på indersiden."),
    ],
    rewards: { xp: 400, gold: 110, items: [{ id: "potion", n: 3 }], ...liked(75) },
  },
  // --- Brænde til saltet: hvor meget skov må det koste? Man kan kun gøre én af delene ---
  {
    id: "skov_salt", name: "Brænde til saltet", giver: "henning", level: 12,
    requirements: [{ type: "quest_not", quest: "skov_maerker" }],
    offer:
      "Sølvkysten fryser ikke, men den koger. Hundrede pander salt, dag og nat, og uden salt er der ikke fisk i Floddal til vinter. Det er ikke griskhed, det er regnestykker. Der står tre store ege tilbage heromkring. Sæt mit mærke i dem, så fælder Asger dem til foråret, og jeg betaler godt. Liv vil bede dig om noget andet. Hun er sød, men hun har aldrig saltet en sild.",
    progress: "Én eg vest for lejren, én mellem vejen og tømmerpladsen, og én længst mod sydvest. Mærket skal sidde i brysthøjde.",
    complete: "Tre styks, og alle tre er sunde. Det bliver fyrre tønder! Her er din del. Hvad sagde du? At den ene sukkede? Det er saften, min ven. Det er kun saften.",
    summary: "Sæt Hennings mærke i de tre store ege, så saltsyderne kan få dem. Så kan du ikke hjælpe Liv med at redde dem.",
    objectives: [
      oak(0, "Mærket i egen vest for lejren", "Kniven går let ind. Der løber saft ud af mærket, mørkere end den burde være, og alle fugle i kronen letter på én gang."),
      oak(1, "Mærket i egen ved tømmerpladsen", "Under barken er der et andet mærke, meget gammelt og groet til. Det er ikke et, man sætter for at fælde. Det er et, man sætter for at bede om noget."),
      oak(2, "Mærket i egen mod sydvest", "Da du trækker kniven ud, giver stammen et suk. Det er kun vinden. Der er bare ingen vind."),
    ],
    rewards: { xp: 380, gold: 240, factions: { floddal: 75, hedevogterne: -40 } },
  },
  {
    id: "skov_maerker", name: "De tre, der står endnu", giver: "liv", level: 12,
    requirements: [{ type: "quest_not", quest: "skov_salt" }],
    offer:
      "Har du talt med Henning? Han har ret i det med silden. Det er det værste ved ham. Men der står kun tre af de gamle ege igen, og jeg har gået herude længe nok til at vide, at det bliver stille, hver gang en af dem falder. Bind vagtens bånd om dem. Dem tør Asgers folk ikke hugge i, og der er nok døde træer til hans salt, hvis han gider gå efter dem. Hjælper du mig, får han ikke sit mærke sat.",
    progress: "Én eg vest for lejren, én mellem vejen og tømmerpladsen, og én længst mod sydvest. Bind båndet så højt, du kan nå.",
    complete: "Tak. Henning kommer til at være sur, og i Floddal kommer silden til at være dyr, og det er også min skyld nu. Men jeg sov ude ved den første i nat, og der var et rådyr, der lagde sig lige ved siden af mig. Det har de ikke gjort siden i sommer.",
    summary: "Bind Skovvagtens bånd om de tre store ege, så de ikke bliver fældet. Så kan du ikke mærke dem for Henning.",
    objectives: [
      oak(0, "Båndet om egen vest for lejren", "Barken er varm, der hvor solen ikke når. Da knuden er bundet, begynder fuglene igen, én ad gangen."),
      oak(1, "Båndet om egen ved tømmerpladsen", "Der hænger allerede et bånd, så gammelt, at barken er vokset hen over det. Nogen har gjort det samme før dig."),
      oak(2, "Båndet om egen mod sydvest", "Herfra kan man se helt ind, hvor træerne står tæt. Noget derinde har også set dig, men det bliver, hvor det er."),
    ],
    rewards: { xp: 380, gold: 90, items: [{ id: "potion", n: 3 }], factions: { hedevogterne: 100, nisserne: 50 } },
  },
  // --- De fire huse i skoven: hver udsending har sin egen grund til at være her ---
  {
    id: "skov_drage", name: "En vej til en hær", giver: "ser_torben", level: 12,
    offer:
      "Jeg skal bruge en, der kan måle med fødderne og slå fra sig imens. Ordenen vil have Fyrsten død, og den vil have det gjort ad hoveddøren. Så jeg må vide, om Skovvejen kan bære vogne. Ulvene har opdaget, at jeg går alene, når jeg måler. Tynd ud i dem, og gå så ned til vejen, hvor hugstvejen drejer fra, og se på jorden for mig.",
    progress: "Skovulvene jager om dagen i skoven nord og syd for vejen. Hugstvejen drejer fra Skovvejen mod syd, et stykke vest for lejren.",
    complete: "Hjulspor, dybe som en hånd, og de går alle sammen kun den ene vej? Ind. Ikke ud. Så kører der altså vogne til slottet, og nogen betaler for dem. Det skriver jeg hjem. Ordenen kan lide fjender, der får leveret varer.",
    summary: "Ser Torben vil have seks skovulve nedkæmpet og Skovvejen undersøgt, hvor hugstvejen drejer fra.",
    objectives: [
      { type: "kill", monster: "copse_wolf", count: 6 },
      see({ x: -1040, z: -290 }, 7, "Hjulsporene, hvor hugstvejen drejer fra", "Sporene er friske og dybe, og de er kørt af tunge vogne. Alle peger mod vest. Der er ikke et eneste, der kommer tilbage."),
    ],
    rewards: { xp: 420, gold: 130, items: [{ id: "potion", n: 3 }], houses: { drageordenen: 150 } },
  },
  {
    id: "skov_lys", name: "Syv lys", giver: "soester_elna", level: 12, requires: "skov_hugst",
    offer:
      "Du har set bordet. Jeg har ikke kunnet få mig selv til at gå derned. Lysets folk siger, at man skal bede for de døde, men ingen kan fortælle mig, om de syv er døde, og der findes ikke en bøn for folk, der er gået til selskab. Så jeg har skrevet en. Læs den ved økserne, og sig deres navne til Asger, så han hører, at nogen har skrevet dem ned.",
    progress: "Bønnen skal læses ved økserne på tømmerpladsen. Bagefter skal Asger høre navnene.",
    complete: "Græd han? Nej, han hostede, siger du. Ja. Det gør de store mænd. Jeg tænder de syv lys i aften og lader dem stå i vinduet mod skoven. Man skal kunne finde hjem.",
    summary: "Søster Elna vil have en bøn læst ved de syv økser og navnene sagt til Asger.",
    objectives: [
      see(LUMBER_TRACKS[0], 4, "Bønnen læst ved økserne", "Du læser bønnen. Ved det fjerde navn hører du en, der læser med, lige bag dig og en halv stavelse foran. Der er ingen."),
      { type: "talk", npc: "asger", text: "Søster Elna har skrevet dem ned: Ole, Mikkel, Store Jens, Anders, Poul, Sivert og drengen.", count: 1 },
    ],
    rewards: { xp: 380, gold: 100, items: [{ id: "potion", n: 3 }], houses: { lysets_kamp: 150 } },
  },
  {
    id: "skov_loen", name: "Dobbelt løn", giver: "flinke_per", level: 12, requires: "skov_falder",
    offer:
      "Der er en regel i Lavet: Når nogen betaler dobbelt, så find ud af, hvad de får den anden halvdel for. Asgers folk fik løn i mønter, jeg ikke kender, og jeg kender mønter. Der står en pung under sækkene ved teltene. Du skal ikke tage den. Bare kig. Og spørg så Henning, om det er hans penge. Se på hans øjne, når han svarer.",
    progress: "Pungen ligger ved sækkene bag teltene på tømmerpladsen. Henning står ved sin bod i lejren.",
    complete: "To hundrede år gamle og blanke som nye. Dem har der ikke ligget støv på, for de har aldrig ligget stille. Og Henning vidste det ikke, siger du. Han blev bleg. Godt. En bleg købmand er en ærlig købmand. Så er der kun én i nabolaget, der sidder på så gammelt sølv og ikke bruger det til mad.",
    summary: "Flinke Per vil vide, hvem der har betalt skovhuggerne dobbelt: se på mønterne ved teltene, og spørg Henning, om de er hans.",
    objectives: [
      see(inYard(20.4, -1.4), 3.5, "Pungen under sækkene", "Mønterne har et hoved på den ene side, og det ligner ikke nogen konge, du har set. De er slået for to hundrede år siden, og der er ikke en ridse på dem."),
      { type: "talk", npc: "henning", text: "Er det dig, der har betalt skovhuggerne med gammelt sølv?", count: 1 },
    ],
    rewards: { xp: 380, gold: 170, houses: { tyvenes_lav: 150 } },
  },
  {
    id: "skov_hilsen", name: "En venlig hilsen", giver: "leonora", level: 12,
    offer:
      "Jeg vil bede dig om noget meget lille. Gå rundt og spørg, om nogen har lyst til at spise til aften hos min herre. Bare det. Ingen trusler, ingen hårde ord, og siger de nej, så siger du tak. Spørg kokken, den søvnige og ham smeden. Du kan jo lytte til, hvad de svarer. Jeg synes, at det er så interessant, hvad folk svarer.",
    progress: "Rikke ved bålet, Joar ved tårnet og Tjalfe ved sin bod. Husk at sige tak.",
    complete: "Rikke lo. Tjalfe spyttede. Og Joar ... han spurgte, hvad man får at spise. Det er et helt almindeligt spørgsmål. Tak. Du har været en fin gæst, og det siger jeg ikke til alle, der kun er på besøg.",
    summary: "Leonora vil have dig til at spørge Rikke, Joar og Tjalfe, om de vil spise til aften hos hendes herre.",
    objectives: [
      { type: "talk", npc: "rikke", text: "Leonora spørger, om du vil spise til aften på slottet.", count: 1 },
      { type: "talk", npc: "joar", text: "Leonora spørger, om du vil spise til aften på slottet.", count: 1 },
      { type: "talk", npc: "tjalfe", text: "Leonora spørger, om du vil spise til aften på slottet.", count: 1 },
    ],
    rewards: { xp: 320, gold: 120, houses: { vampyrkulten: 150 } },
  },
];
