import type { CraftId } from "../crafting/progress";
import type { MadeQuality } from "../crafting/made";
import type { MaterialId } from "../crafting/materials";
import type { QuestDef } from "./quests";

const bring = (material: MaterialId, count: number) => ({ type: "material" as const, material, count });
const craft = (id: CraftId, label: string, more: { recipe?: string; level?: number; quality?: MadeQuality } = {}) => ({ type: "craft" as const, craft: id, label, count: 1 as const, ...more });
const liked = { factions: { floddal: 25 } };

/**
 * Fagenes quests (6.163). Hver mester har fire: skaf råvaren, lav det første stykke, en jagt på et sjældent grundstof og
 * et svendestykke. Jagterne giver altid grundstoffet, så alle kommer til at prøve et; ellers falder de sjældent.
 */
export const CRAFT_QUESTS: readonly QuestDef[] = [
  // --- Brand: malm og jern ---
  {
    id: "fag_malm", name: "Grønt i klippen", giver: "brand", level: 3,
    offer:
      "Jeg banker det flade af verden, men nogen skal først grave den op. Se efter grønne striber i klippen øst for byen. Slå på den, og lyt, for stenen siger til, før den giver efter. Kom tilbage med seks stykker kobber.",
    progress: "Grønne striber, lyt til stenen, og slå ikke på den som en gal. Det sidste er det sværeste.",
    complete: "Rent kobber. Du lyttede altså. Her er kul og skæfter, så du kan komme i gang ved min ambolt.",
    summary: "Brand vil have seks stykker kobber, som du selv har hugget ud af klippen.",
    objectives: [bring("copper", 6)],
    rewards: { xp: 60, gold: 12, materials: { coal: 6, haft: 3 }, ...liked },
  },
  {
    id: "fag_foerste_jern", name: "Det første slag", giver: "brand", level: 3, requires: "fag_malm",
    offer:
      "Ambolten står fri, når jeg ikke bruger den. Smed noget. Hvad som helst. Det første bliver grimt, og det skal det være, for ellers lærer du ikke noget.",
    progress: "Varm det, læs farven, og slå, mens det vil. Ikke bagefter.",
    complete: "Hm. Jeg har set værre. Jeg har lavet værre. Fortsæt sådan.",
    summary: "Smed et stykke arbejde ved Brands ambolt.",
    objectives: [craft("smithing", "Smed et stykke arbejde")],
    rewards: { xp: 60, gold: 10, materials: { coal: 6, oil: 1 }, ...liked },
  },
  {
    id: "fag_krigsstaal", name: "Stål, der vil i krig", giver: "brand", level: 12, requires: "fag_foerste_jern",
    offer:
      "Orkernes krigere bærer noget i deres klinger, som jeg ikke kan lave. Stål, der har smagt så mange slag, at det længes efter det næste. Tag otte af dem, så skiller jeg våbnene ad og ser, om der er et stykke, der er værd at gemme.",
    progress: "Otte orkkrigere. Deres klinger skal være brugte, ellers er de ingenting værd.",
    complete: "Hør på det. Det summer. Læg det i næste ting, du smeder, så husker tingen det resten af sit liv. Den slags stål får du ikke to gange på en uge.",
    summary: "Brand vil have otte orkkrigere nedkæmpet for at finde et stykke krigsstål.",
    objectives: [{ type: "kill", monster: "orc_warrior", count: 8 }],
    rewards: { xp: 240, gold: 70, materials: { war_steel: 1 }, ...liked },
  },
  {
    id: "fag_smedesvend", name: "Svendestykket: jern", giver: "brand", level: 8, requires: "fag_foerste_jern",
    offer:
      "Nu kan du slå. Kan du også slå rigtigt? Lav noget, der er værd at sætte dit navn på, i jern eller bedre. Fint arbejde, ikke bare helt. Så skriver jeg dig i laugets bog.",
    progress: "Fint arbejde i jern eller bedre. Tag dig tid. Jeg har kul nok.",
    complete: "Ja. Den dér kan jeg godt hænge ved siden af mine egne. Du er svend i lauget nu, og smede skylder hinanden kul.",
    summary: "Smed noget svært i fin kvalitet.",
    objectives: [craft("smithing", "Fint smedearbejde i jern eller bedre", { level: 8, quality: 2 })],
    rewards: { xp: 200, gold: 60, materials: { coal: 12, oil: 3, silver: 2 }, ...liked },
  },
  // --- Hedvig: skind, garn og stof ---
  {
    id: "fag_skind", name: "Skind til klippebordet", giver: "hedvig", level: 2,
    offer:
      "Min hylde er tom, og jægerne sælger til karavanen i stedet. Dyrene derude har skind nok. Bring mig fire stykker, så viser jeg dig, hvad man kan få ud af dem.",
    progress: "Fire skind. Hjorte, svin og selv rotterne har noget at give af.",
    complete: "Føl her på ryggen, hvor det er tykt, og her ved bugen, hvor det er tyndt. Et skind er et landkort. Tag lærred og garn med til bordet, så prøver du selv.",
    summary: "Hedvig vil have fire stykker skind fra dyrene i Dalen.",
    objectives: [bring("hide", 4)],
    rewards: { xp: 50, gold: 10, materials: { linen: 5, thread: 4 }, ...liked },
  },
  {
    id: "fag_foerste_soem", name: "Den første søm", giver: "hedvig", level: 2, requires: "fag_skind",
    offer:
      "Klippebordet er dit, når jeg ikke bruger det. Læg delene, så du undgår de tynde steder, og sy efter, hvor hårdt sømmen trækker. Lav mig et par handsker eller noget andet småt.",
    progress: "Se på stoffet, før du klipper. Man kan ikke klippe det helt igen.",
    complete: "Den holder. Den er skæv, men den holder. De pæne kommer af sig selv, når du har lavet ti skæve.",
    summary: "Sy noget ved Hedvigs klippebord.",
    objectives: [craft("tailoring", "Sy et stykke arbejde")],
    rewards: { xp: 60, gold: 10, materials: { linen: 4, thread: 4, sinew: 1 }, ...liked },
  },
  {
    id: "fag_vildhjerte", name: "Kronhjortens hjerte", giver: "hedvig", level: 8, requires: "fag_foerste_soem",
    offer:
      "Der er dyr, som ikke dør, selv om man fælder dem. Noget bliver ved med at banke i skindet. Min mormor syede et af dem ind i en kappe, og den blev aldrig våd, og han, der bar den, blev aldrig træt. Fæld seks kronhjorte, og lad mig se skindene igennem.",
    progress: "Kronhjortene holder til højt oppe i skoven. Gå med vinden i ansigtet.",
    complete: "Dér. Læg hånden på. Kan du mærke det? Sy det ind i noget, du holder af. Man finder kun et vildhjerte sjældent, og oftest hos de største dyr.",
    summary: "Hedvig vil have seks kronhjorte nedlagt for at finde et vildhjerte.",
    objectives: [{ type: "kill", monster: "stag", count: 6 }],
    rewards: { xp: 200, gold: 40, materials: { wild_heart: 1, sinew: 2 }, ...liked },
  },
  {
    id: "fag_skraeddersvend", name: "Svendestykket: nål og tråd", giver: "hedvig", level: 8, requires: "fag_foerste_soem",
    offer:
      "Lauget tager ikke nogen ind på grund af flid. Sy mig noget svært, og sy det fint. Så skal jeg nok selv gå op til Asmund med det.",
    progress: "Noget svært, og det skal være fint. Jeg kigger på indersiden. Det gør jeg altid.",
    complete: "Du har syet vrangen lige så pænt som retten. Så er der ikke mere at diskutere. Velkommen, svend.",
    summary: "Sy noget svært i fin kvalitet.",
    objectives: [craft("tailoring", "Fint skrædderarbejde, sværhed 7 eller mere", { level: 7, quality: 2 })],
    rewards: { xp: 200, gold: 60, materials: { silk: 3, thread: 8, sinew: 3 }, ...liked },
  },
  // --- Halla: træ ---
  {
    id: "fag_pil", name: "Træ, der bøjer sig", giver: "halla", level: 2,
    offer:
      "Fyr kan alle hugge. Pil skal man bede om. Den står ved vandet, og den giver sig, når man tager den rigtigt. Skær fem stykker fyr og tre stykker pil, og kom tilbage hertil.",
    progress: "Fyrren står i skoven og pilen langs åen. Tag kun en gren hist og her, så får du lov at komme igen.",
    complete: "Se, her løber årerne. Følger du dem, bliver træet din ven. Går du imod dem, får du en flis i hånden og en dårlig dag.",
    summary: "Halla vil have fem stykker fyrretræ og tre stykker piletræ.",
    objectives: [bring("pine", 5), bring("willow", 3)],
    rewards: { xp: 50, gold: 10, materials: { beech: 4, sinew: 2 }, ...liked },
  },
  {
    id: "fag_foerste_spaan", name: "Den første spån", giver: "halla", level: 2, requires: "fag_pil",
    offer:
      "Høvlebænken er din. Vend emnet i lyset, og se, hvor årerne løber, før du sætter kniven i. Skær lidt ad gangen. Man kan altid tage mere af, men aldrig mindre.",
    progress: "Opad eller nedad. Det er hele hemmeligheden, og den tager et helt liv.",
    complete: "Glat dér, og flænset dér. Du kan selv se, hvor du havde travlt. Godt. Så har du lært det.",
    summary: "Lav noget ved Hallas høvlebænk.",
    objectives: [craft("woodworking", "Lav et stykke træarbejde")],
    rewards: { xp: 60, gold: 10, materials: { beech: 4, sinew: 2, hide: 1 }, ...liked },
  },
  {
    id: "fag_lygtemaend", name: "Lys mellem stammerne", giver: "halla", level: 7, requires: "fag_foerste_spaan",
    offer:
      "Egene ved mosen vil ikke fældes. Øksen preller af, og om natten står der lys mellem dem. Lygtemændene passer på noget. Sluk fem af dem, og kom tilbage, inden de tænder igen.",
    progress: "De kommer, når det er mørkt. Følg dem ikke ud i vandet. Det er det, de vil have.",
    complete: "En alvetåre. Så var det dén, de sørgede over. Læg den i noget, du skærer, så bliver træet ved med at lyse en smule indefra.",
    summary: "Halla vil have fem lygtemænd slukket ude ved mosen om natten.",
    objectives: [{ type: "kill", monster: "will_o_wisp", count: 5 }],
    rewards: { xp: 190, gold: 35, materials: { elf_tear: 1, oak: 3 }, ...liked },
  },
  {
    id: "fag_toemrersvend", name: "Svendestykket: ved og åre", giver: "halla", level: 8, requires: "fag_foerste_spaan",
    offer:
      "En svend skal kunne lave noget, der er bedre end det træ, det kom af. Skær mig noget svært, og skær det fint. Ingen splinter, ingen undskyldninger.",
    progress: "Fint og svært. Brug lyset, og brug raspen på knasterne.",
    complete: "Den ligger i hånden, som om den altid havde været der. Du er svend. Og nu fejer du gulvet, for det gør svende også.",
    summary: "Lav noget svært i træ i fin kvalitet.",
    objectives: [craft("woodworking", "Fint træarbejde, sværhed 7 eller mere", { level: 7, quality: 2 })],
    rewards: { xp: 200, gold: 60, materials: { oak: 6, sinew: 4, horn: 2 }, ...liked },
  },
  // --- Sunniva: sten og guld ---
  {
    id: "fag_kobberring", name: "Kobber og krystal", giver: "sunniva", level: 3,
    offer:
      "Folk tror, at det er guldet, der koster. Det er øjnene. Mine er ikke, hvad de har været, så jeg leder efter et par nye. Bring mig fire stykker kobber og en bjergkrystal, så får vi se, om du kan se.",
    progress: "Krystallen gemmer sig i klippen sammen med malmen. Vær forsigtig med de sidste slag.",
    complete: "Hold den op mod lyset. Der er en revne, ser du den? Godt. Så kan du lære det. De fleste siger bare, at den er pæn.",
    summary: "Sunniva vil have fire stykker kobber og en bjergkrystal.",
    objectives: [bring("copper", 4), bring("quartz", 1)],
    rewards: { xp: 70, gold: 14, materials: { copper: 4, quartz: 1 }, ...liked },
  },
  {
    id: "fag_foerste_sten", name: "Ild og spænding", giver: "sunniva", level: 3, requires: "fag_kobberring",
    offer:
      "Hver facet giver stenen ild, og hver facet gør den mere spændt. Det gælder om at holde op, mens den stadig er hel. Lav en ring eller noget andet småt ved mit slibebord.",
    progress: "Lyt til den. Den klirrer, før den springer. Vend den, når den bliver nervøs.",
    complete: "Du holdt op i tide. Det er dét, ingen kan lære fra sig. Resten er bare tålmodighed.",
    summary: "Lav et smykke ved Sunnivas slibebord.",
    objectives: [craft("jewelcrafting", "Lav et smykke")],
    rewards: { xp: 60, gold: 14, materials: { silver: 2, quartz: 2 }, ...liked },
  },
  {
    id: "fag_snotgab", name: "Snotgabs lykke", giver: "sunniva", level: 7, requires: "fag_foerste_sten",
    offer:
      "Goblinen Snotgab har været ved at dø elleve gange, og hver gang er det en anden, det gik ud over. Det er ikke held. Det er noget, han har i lommen. Skaf mig ham, så ser vi efter.",
    progress: "Snotgab holder til hos goblinerne og kommer helst frem om natten. Han er stærkere, end han ser ud.",
    complete: "En skæv lykke! Den lille klump her bøjer verden en anelse. Fat den i sølv, så bøjer den verden for dig. Bare ikke altid den vej, du troede.",
    summary: "Sunniva vil have goblinhøvdingen Snotgab nedkæmpet.",
    objectives: [{ type: "kill", monster: "goblin_chief", count: 1 }],
    rewards: { xp: 230, gold: 60, materials: { odd_luck: 1, garnet: 1 }, ...liked },
  },
  {
    id: "fag_guldsmedesvend", name: "Svendestykket: den hele sten", giver: "sunniva", level: 8, requires: "fag_foerste_sten",
    offer:
      "Nu skal du risikere noget. Tag et stykke arbejde, der er svært nok til at gøre ondt, hvis det går galt, og gør det fint. En svend er en, der har turdet.",
    progress: "Svært og fint. Brug luppen, når du er i tvivl, og lad være, når du er sikker.",
    complete: "Den slår gnister. Jeg har ikke mere at sige, og det er længe siden, det er sket. Du er svend.",
    summary: "Lav et svært smykke i fin kvalitet.",
    objectives: [craft("jewelcrafting", "Fint guldsmedearbejde, sværhed 6 eller mere", { level: 6, quality: 2 })],
    rewards: { xp: 200, gold: 80, materials: { gold: 2, garnet: 1, moonstone: 1 }, ...liked },
  },
  // --- Maren: urter og bryg ---
  {
    id: "fag_urter", name: "Det, der gror af sig selv", giver: "maren", level: 2,
    offer:
      "Jeg har ryg til at brygge, men ikke til at bukke mig. Røllike står i græsset, og brændenælder dér, hvor nogen har boet. Pluk mig fire af hver. Tag handsker på til den ene. Du finder selv ud af hvilken.",
    progress: "Røllike og brændenælde, fire af hver. Du går forbi dem hele dagen uden at se dem.",
    complete: "Duft til dem. Husk det, for når de ligger i kedlen, er det for sent at spørge. Her er lidt til din egen bryg.",
    summary: "Maren vil have fire røllike og fire brændenælder.",
    objectives: [bring("yarrow", 4), bring("nettle", 4)],
    rewards: { xp: 50, gold: 10, materials: { yarrow: 4, mint: 4, mushroom: 3 }, ...liked },
  },
  {
    id: "fag_foerste_bryg", name: "Ud i tågen", giver: "maren", level: 2, requires: "fag_urter",
    offer:
      "Ingen har fortalt mig, hvad der er i den kedel. Jeg fandt det selv, én dårlig drik ad gangen. Hver urt fører bryggen sin egen vej. Læg i, rør, smag, og tap den, når du tror, du er fremme. Skriv vejen ned, for du glemmer den.",
    progress: "Du kan ikke ødelægge kedlen. Mange har prøvet.",
    complete: "Nå, og hvad lærte du? Præcis. Nu findes der ét sted mindre i tågen, du ikke kender.",
    summary: "Bryg noget i Marens kedel.",
    objectives: [craft("alchemy", "Bryg noget, der virker")],
    rewards: { xp: 70, gold: 10, materials: { mint: 4, henbane: 2, nettle: 3 }, ...liked },
  },
  {
    id: "fag_noekkens_kulde", name: "Kulden på bunden", giver: "maren", level: 8, requires: "fag_foerste_bryg",
    offer:
      "Skovsøen er for kold. Selv midt om sommeren bliver ens fødder blå. Nøkken sover på noget dernede, som aldrig er tøet, siden isen gik. Jeg vil gerne vide, hvad det er. Jeg vil ikke gerne derned.",
    progress: "Nøkken holder til ved skovsøen. Lyt ikke for længe til sangen.",
    complete: "Evig rim. Den smelter ikke, heller ikke over ilden, jeg har lige prøvet. Den hører hjemme i en rustning, ikke i en gryde. Behold den, og tak, fordi jeg slap.",
    summary: "Maren vil have Nøkken nedkæmpet og vide, hvorfor skovsøen er så kold.",
    objectives: [{ type: "kill", monster: "noekken", count: 1 }],
    rewards: { xp: 230, gold: 50, materials: { ever_rime: 1, moonflower: 2 }, ...liked },
  },
  {
    id: "fag_alkymistsvend", name: "Svendestykket: den lange vej", giver: "maren", level: 8, requires: "fag_foerste_bryg",
    offer:
      "Lægedrikken finder enhver, der falder i kedlen. Find noget, der ligger længere ude, og ram det så rent, at man kan se bunden gennem flasken. Så kan du kalde dig alkymist.",
    progress: "Længere ude i tågen. Følg de veje, du kender, og gå så ét skridt til.",
    complete: "Klar som en decembermorgen. Jeg brugte fire år på den dér. Lad være med at sige til nogen, hvor hurtigt du gjorde det.",
    summary: "Bryg noget svært i fin kvalitet.",
    objectives: [craft("alchemy", "En fin bryg, sværhed 7 eller mere", { level: 7, quality: 2 })],
    rewards: { xp: 200, gold: 60, materials: { moonflower: 3, henbane: 3, venom: 2 }, ...liked },
  },
  // --- Kirstine: gryden ---
  {
    id: "fag_koed", name: "Kød til kroen", giver: "kirstine", level: 2,
    offer:
      "Jeg har en stue fuld af folk og en gryde fuld af vand. Bring mig fem stykker kød, så skal jeg lære dig at lave noget, der er bedre end det, du spiser derude. Det lugter jeg nemlig, når du kommer ind.",
    progress: "Fem stykker kød. Vildsvin er bedst. Rotte spørger jeg ikke til.",
    complete: "Så er aftenen reddet. Tag det her med hen til ildstedet. Et lejrbål kan også bruges, når du er på farten.",
    summary: "Kirstine vil have fem stykker kød til kroens gryde.",
    objectives: [bring("meat", 5)],
    rewards: { xp: 50, gold: 10, materials: { meat: 2, grain: 4, roots: 2 }, ...liked },
  },
  {
    id: "fag_foerste_ret", name: "Pas på bunden", giver: "kirstine", level: 2, requires: "fag_koed",
    offer:
      "Mad er ild og tid. For lidt ild, og den bliver aldrig færdig, for meget, og den sætter sig fast. Lyt, når det syder, og rør, når det lugter. Lav noget til mig.",
    progress: "Husk at røre. Det er altid den, der ikke rører, der skal skrubbe gryden.",
    complete: "Den er god! Lidt for tyndt salt, men god. Spis den, før du går ud at slås, så mærker du forskellen. Og del den. Mad virker bedst, når man er flere.",
    summary: "Lav en ret ved kroens ildsted eller et lejrbål.",
    objectives: [craft("cooking", "Lav en ret")],
    rewards: { xp: 60, gold: 10, materials: { salt: 3, roots: 3, meat: 2 }, ...liked },
  },
  {
    id: "fag_svinejagt", name: "Efterårets svin", giver: "kirstine", level: 5, requires: "fag_foerste_ret",
    offer:
      "Laugets middag nærmer sig, og Asmund har lovet gæsterne vildsvin. Han har ikke spurgt mig, og han har slet ikke spurgt svinene. Nedlæg seks, og tag det bedste til dig selv.",
    progress: "Seks vildsvin. De løber lige på, så stå ikke lige for.",
    complete: "Seks! Så bliver der også til hunden. Her er salt, og her er noget, jeg selv gemmer til de gode dage.",
    summary: "Kirstine vil have seks vildsvin nedlagt til laugets middag.",
    objectives: [{ type: "kill", monster: "wild_boar", count: 6 }],
    rewards: { xp: 130, gold: 30, materials: { meat: 6, salt: 4, mushroom: 3 }, ...liked },
  },
  {
    id: "fag_kokkesvend", name: "Svendestykket: tre skåle", giver: "kirstine", level: 8, requires: "fag_foerste_ret",
    offer:
      "En svend er en, folk kommer tilbage efter. Lav en ret, der er svær, og lav den så godt, at jeg bliver sur. Så hænger jeg dit navn op over ildstedet.",
    progress: "Noget svært, og det skal være fint. Hver egn har sin smag, og Dalen har også sin.",
    complete: "Jeg er sur. Tillykke. Du er svend, og næste gang, der er gæster, kommer du og hjælper.",
    summary: "Lav en svær ret i fin kvalitet.",
    objectives: [craft("cooking", "En fin ret, sværhed 5 eller mere", { level: 5, quality: 2 })],
    rewards: { xp: 200, gold: 60, materials: { meat: 8, salt: 6, grain: 6 }, ...liked },
  },
  // --- Eskil: runer ---
  {
    id: "fag_aeter", name: "Støv, der husker", giver: "eskil", level: 4,
    offer:
      "De døde på kirkegården falder ikke bare sammen. Der er noget tilbage, et støv, som glimter, når man ikke ser på det. Det er æter, og det er det, runer er skrevet med. Bring mig fem gange så meget, som man kan holde mellem to fingre.",
    progress: "De udøde har det i sig, og lygtemændene også. Hold posen lukket.",
    complete: "Pas på, det prøver at stave noget. Her er blæk. Det holder støvet nede på linjen, det meste af tiden.",
    summary: "Eskil vil have fem gange æterstøv fra de døde.",
    objectives: [bring("aether", 5)],
    rewards: { xp: 80, gold: 14, materials: { ink: 3, aether: 6 }, ...liked },
  },
  {
    id: "fag_foerste_rune", name: "En sætning, der virker", giver: "eskil", level: 4, requires: "fag_aeter",
    offer:
      "En rune er en sætning: Når noget sker, så gør noget. Vælg et stykke udstyr, vælg ordene, og skriv. Den vil blive vild undervejs. Du kan holde den tam, eller du kan se, hvad der sker. Jeg har stadig begge mine øjenbryn. Det er ikke alle, der har det.",
    progress: "Sig hvornår, og sig hvad. Tal ikke til den, mens den trækker.",
    complete: "Se, den ånder. En vild rune gør af og til noget helt andet, end der står. Nogle af os synes, det er en fejl. Nogle af os er kloge.",
    summary: "Skriv en rune på et stykke udstyr ved Eskils skrivepult.",
    objectives: [craft("runecraft", "Skriv en rune", { recipe: "rune" })],
    rewards: { xp: 80, gold: 14, materials: { ink: 3, aether: 4 }, ...liked },
  },
  {
    id: "fag_gravgloed", name: "Munkenes blæk", giver: "eskil", level: 9, requires: "fag_foerste_rune",
    offer:
      "Munkene i klosteret skrev noget om, der ikke måtte skrives om. Sig selv. Derfor går de der endnu. Nedkæmp otte af dem, og se, om der er en glød i asken bagefter. Den skal ud derfra.",
    progress: "Klosteret ligger bag kirkegården. Læs ikke noget højt derinde.",
    complete: "Gravglød. Den er varm, og den hvisker navne. Læg den i noget, du laver, så husker tingen dem, og så kan de holde op med at gøre det selv.",
    summary: "Eskil vil have otte af klosterets munke nedkæmpet for at finde en gravglød.",
    objectives: [{ type: "kill", monster: "cloister_monk", count: 8 }],
    rewards: { xp: 230, gold: 50, materials: { grave_glow: 1, ink: 2 }, ...liked },
  },
  {
    id: "fag_skriversvend", name: "Svendestykket: at skrive sig selv om", giver: "eskil", level: 10, requires: "fag_foerste_rune",
    offer:
      "Runer på jern er begyndelsen. En rigtig skriver tør skrive på det, han selv kan. Tag en af dine egne evner, og skriv den om. Den kan blive lettere, tungere, hurtigere, eller den kan få et ekko. Den bliver i hvert fald ikke den samme.",
    progress: "Vælg en evne, du bruger tit. Ellers mærker du ikke, hvad du har gjort.",
    complete: "Gør det igen. Kunne du se det? Der var en anelse mere af dig i den. Du er svend, og nu er du også din egen skyld.",
    summary: "Skriv en af dine egne evner om ved Eskils skrivepult.",
    objectives: [craft("runecraft", "Skriv en evne om", { recipe: "formula" })],
    rewards: { xp: 220, gold: 60, materials: { ink: 6, aether: 8 }, ...liked },
  },
];
