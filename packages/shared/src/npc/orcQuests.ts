import type { QuestDef } from "./quests";
import { FORT_PATH } from "../world/fort";
import { ORC_SITES, type OrcSite } from "../world/orcs";

/** Et af orkernes spor, man skal finde. */
const trace = (id: OrcSite["id"], radius: number, label: string, dx = 0, dz = 0) => {
  const s = ORC_SITES.find((o) => o.id === id)!;
  return { type: "visit" as const, zone: "valley" as const, x: s.x + dx, z: s.z + dz, radius, label, count: 1 as const };
};
const liked = (n: number) => ({ factions: { floddal: n } });

/**
 * Questene fra Karavanepladsen, niveau 10-15 (6.142). Hovedsporet følger orkernes spor fra den første brændte vogn til
 * skredet og fortroppen; imens har lejrens folk deres egne ærinder. Til sidst følger man Grashk hjem til Jernborgen (niveau 15-20, 6.155).
 */
export const ORC_QUESTS: readonly QuestDef[] = [
  // --- Lejrens egne ærinder ---
  {
    id: "karavane_smuglere", name: "Told uden ret", giver: "yrsa", level: 10,
    offer:
      "Du er den første i en uge, der er kommet hele vejen fra Floddal med støvlerne på. Kragebanden har flyttet sine folk herop. Smuglerne ligger lige vest for lejren, på den anden side af vejens sving, og de har råd til bedre våben end mine vagter. Røverbander får ikke råd til noget af sig selv. Tynd ud i dem, så finder vi ud af, hvem der betaler.",
    progress: "Deres lejr ligger mod vest, nord for vejen. De har endda en af mine egne vogne stående.",
    complete: "Otte mindre. Og du siger, at der hang en fane over deres telte? Ikke kragens? Det vil jeg have, at Ulrik hører.",
    summary: "Yrsa vil have otte kragesmuglere vest for Karavanepladsen nedkæmpet.",
    objectives: [{ type: "kill", monster: "crow_smuggler", count: 8 }],
    rewards: { xp: 220, gold: 90, items: [{ id: "potion", n: 3 }], ...liked(50) },
  },
  {
    id: "karavane_suppe", name: "En gryde til tyve", giver: "torkil", level: 10,
    offer:
      "Tyve munde, og det eneste, jeg har tilbage, er løg. Gråbjørnene i skoven mod nordvest er fede på denne tid, og deres skind holder lejren varm. Bring mig fem skind, så tager jeg mig af kødet bagefter. Gå ikke alene, hvis du kan lade være. Bjørnen gør det sjældent.",
    progress: "Fem skind. Skoven begynder nordvest for lejren, op ad bakken.",
    complete: "Se, det er en middag! Skindene går til de nye folk. De fryser, og de siger ikke hvorfor de kom til fods.",
    summary: "Torkil vil have fem gråbjørneskind fra skoven nordvest for lejren.",
    objectives: [{ type: "collect", item: "grey_pelt", count: 5 }],
    rewards: { xp: 240, gold: 80, items: [{ id: "adventurer_pack", n: 1 }], ...liked(50) },
  },
  {
    id: "karavane_hoejen", name: "Sølv under stenene", giver: "ragna", level: 11,
    offer:
      "Oppe bag lejren ligger en høj med stensætning. Den er ældre end Floddal. I tre generationer har min familie købt sølv af folk, der påstod, at de ikke havde gravet i den. Nu går de døde vagt derude, og de går i takt. Døde går aldrig i takt. Bring mig fem stykker af deres sølv, og læg ti af dem til ro.",
    progress: "Højen ligger på bakken lige nord for lejren. Hører du trommer, så vent, til de holder op.",
    complete: "Mærk her. Mønten er kold på den ene side og varm på den anden. Nogen kalder på dem, og de har ikke noget valg. Vælg et stykke. Det hører dig til nu, og det siger jeg ikke til mange.",
    summary: "Ragna vil have ti højkrigere nedkæmpet og fem stykker højsølv fra højen nord for lejren.",
    objectives: [{ type: "kill", monster: "barrow_warrior", count: 10 }, { type: "collect", item: "barrow_silver", count: 5 }],
    rewards: { xp: 320, gold: 120, choose: ["ember_amulet", "ash_ring", "ember_earring"], ...liked(50) },
  },
  // --- Sporet ---
  {
    id: "karavane_spor", name: "Spor i græsset", giver: "ulrik", level: 10,
    offer:
      "Kan du holde på noget? Yrsa ved det, men de andre behøver ikke at ligge vågne. For ni dage siden fandt vi en af vores vogne brændt ved vejen mod Floddal. Ingen havde rørt pengene. Siden har der ligget en bålplads på bakken lige over os, og der er sat en fane ved vejen mod passet. Se på alle tre, og fortæl mig, om jeg er ved at blive gammel.",
    progress: "Vognen ligger ved vejen et stykke mod vest. Bålpladsen er på bakken nordøst for lejren. Fanen står ved vejen mod passet.",
    complete: "Sorte fjer på pilene. En kæbe af jern på fanen. Så er jeg ikke gammel nok til at tage fejl. Det er orker. Der har ikke været orker i Dalen, siden min bedstefar var dreng.",
    summary: "Ulrik vil have dig til at se på den brændte vogn, bålpladsen over lejren og fanen ved vejen mod passet.",
    objectives: [trace("vognen", 9, "Den brændte vogn ved vejen mod Floddal"), trace("udkigget", 8, "Bålpladsen på bakken over lejren"), trace("fanen", 9, "Fanen ved vejen mod passet")],
    rewards: { xp: 200, gold: 60, items: [{ id: "potion", n: 2 }], ...liked(50) },
  },
  {
    id: "karavane_kort", name: "Kragernes kort", giver: "ulrik", level: 11, requires: "karavane_spor",
    offer:
      "Orkerne kender hver kro og hvert vadested, og de har kun været her i to uger. Nogen har tegnet for dem. Kragerne sælger alt, der ikke er sømmet fast. Slå til mod smuglerne igen, og tag det med, de har skrevet ned. Fire stykker, så kan jeg lægge dem sammen.",
    progress: "Smuglerne ligger vest for lejren, nord for vejen. Kortene er tegnet på bagsiden af toldsedler.",
    complete: "Læg dem her. Vesterport. Møllen. Smedjen. Og ved hvert hus et tal ... det er, hvor mange der sover der. Det er ikke et røveri, de planlægger.",
    summary: "Ulrik vil have fire af de kort, Kragebandens smuglere sælger til orkerne.",
    objectives: [{ type: "collect", item: "crow_map", count: 4 }],
    rewards: { xp: 260, gold: 90, items: [{ id: "potion", n: 3 }], ...liked(75) },
  },
  {
    id: "karavane_oejne", name: "Øjne i skoven", giver: "ulrik", level: 11, requires: "karavane_spor",
    offer:
      "De holder øje med os nu, mens vi taler. Du ser dem ikke, men fuglene er tavse mod nord. Jernkæbeklanens spejdere har to skjul, ét på bakken mod nordvest og ét i skoven mod nordøst. Slå otte af dem ned. Tag deres fjer med; de får en for hver melding, de bringer hjem.",
    progress: "Spejderne skyder, før de tænker. Brug træerne, og kom tæt på.",
    complete: "Seks fjer. Og hver af dem er en besked, der allerede er nået frem. Men nu er de blinde for en stund, og det kan vi bruge.",
    summary: "Ulrik vil have otte jernkæbespejdere nedkæmpet og seks af deres sorte fjer.",
    objectives: [{ type: "kill", monster: "orc_scout", count: 8 }, { type: "collect", item: "scout_feather", count: 6 }],
    rewards: { xp: 320, gold: 110, items: [{ id: "potion", n: 3 }], ...liked(75) },
  },
  {
    id: "karavane_staal", name: "Orkstål", giver: "halvdan", level: 12, requires: "karavane_oejne",
    offer:
      "Se på den spids, du trak ud af skjoldet. Det er ikke skrot. Det er foldet seks gange, og det er smedet i år. Nogen dernede bag bjergene holder ild i mange esser. Bring mig otte stykker fra krigerne, så smeder jeg noget til dig, de ikke har set før. Af deres eget stål.",
    progress: "Krigerne ligger i skoven nordøst for lejren og på bakken bag den. De er tungere end spejderne, og de løber ikke.",
    complete: "Det synger, når man slår på det. Hør! Her. Jeg har aldrig smedet noget bedre, og jeg er ikke sikker på, at det er min fortjeneste.",
    summary: "Halvdan skal bruge otte stykker orkstål fra jernkæbekrigerne til et våben til dig.",
    objectives: [{ type: "collect", item: "orc_steel", count: 8 }],
    rewards: { xp: 340, gold: 60, classItem: { knight: "orcsteel_sword", barbarian: "orcsteel_axe", mage: "orcsteel_staff", rogue: "orcsteel_knife", priest: "orcsteel_scepter" }, ...liked(50) },
  },
  {
    id: "karavane_krigere", name: "Hold vejen", giver: "yrsa", level: 13, requires: "karavane_oejne",
    offer:
      "I nat gik der en flok krigere hen over vejen, så tæt på, at hestene lagde sig ned. De angreb ikke. De talte vognene. Jeg har ført karavane i tyve år, og jeg ved, hvad det betyder, når nogen tæller. Slå ti af krigerne ned, så de må begynde forfra.",
    progress: "De har en post i skoven mod nordøst og en på bakken nord for den.",
    complete: "Ti. Så skal de tælle igen, og det giver os dage. Jeg har sendt de yngste med vognen mod Floddal. Sig det ikke til Torkil, han tror, at de er ude efter brænde.",
    summary: "Yrsa vil have ti jernkæbekrigere nordøst for Karavanepladsen nedkæmpet.",
    objectives: [{ type: "kill", monster: "orc_warrior", count: 10 }],
    rewards: { xp: 400, gold: 140, choose: ["ash_shoulders", "ash_cloak", "ash_boots"], ...liked(75) },
  },
  {
    id: "karavane_trommer", name: "Det, trommerne siger", giver: "ragna", level: 13, requires: "karavane_hoejen",
    offer:
      "Du har hørt dem om natten. Alle har hørt dem, og ingen siger det. Det er sejdmændene. De trommer for højens døde, og hver nat går der flere i takt. De har en kreds af totemer på bakken langt mod nord. Bryd den. Bring mig fem af deres knogleknipper, så skal jeg få højen til at tie.",
    progress: "Kredsen ligger på den åbne bakke mod nord. Sejdmændene forbander på afstand, så lad dem ikke få ro.",
    complete: "Fem. Der er navne ridset i dem. Orkernavne. De ofrer deres egne for at vække vores. Hvad er det for en krig, man betaler sådan for?",
    summary: "Ragna vil have seks af Jernkæbens sejdmænd nedkæmpet og fem af deres knogleknipper.",
    objectives: [{ type: "kill", monster: "orc_shaman", count: 6 }, { type: "collect", item: "shaman_fetish", count: 5 }],
    rewards: { xp: 460, gold: 150, choose: ["ash_mask", "ash_bracers", "ash_gloves"], ...liked(75) },
  },
  {
    id: "karavane_skredet", name: "Bag stenskredet", giver: "ulrik", level: 13, requires: "karavane_kort",
    offer:
      "Der er noget, der ikke passer. Fortroppen har telte til tyve. Men på kortene er der sat senge af til tusind. Skredet lukkede passet i foråret, og vi troede, at det var bjerget, der gjorde det. Følg vejen helt til enden. Rør ikke noget. Læg øret mod stenene, og kom tilbage.",
    progress: "Vejen mod nordøst ender ved skredet. Der er langt, og der sidder spejdere i bakkerne på det sidste stykke.",
    complete: "Hakker? Fra den anden side? Så er det ikke et skred, der holder dem ude. Det er en port, og de er ved at lukke den op.",
    summary: "Ulrik vil have dig til at lytte ved stenskredet for enden af vejen mod højlandet.",
    objectives: [trace("advarslen", 10, "Totemerne ved vejen op mod passet"), trace("skredet", 12, "Den friske jord foran stenskredet")],
    rewards: { xp: 440, gold: 120, items: [{ id: "potion", n: 4 }], ...liked(75) },
  },
  {
    id: "karavane_grashk", name: "Løjtnanten på bakken", giver: "ulrik", level: 14, requires: "karavane_skredet",
    offer:
      "Klanens høvding hedder Grashk. Han mistede kæben til en af vores, for mange år siden, og fik smedet en ny af jern. Han er ikke på bakken mere. Han har sat sin løjtnant til at holde lejren, Vorgul Halvkæbe, og Vorgul følger ham som en hund. Tag folk med. Tag Vorgul, og tag de ordrer, han har på sig. Jeg vil vide, hvor længe vi har, og hvor Grashk er gået hen.",
    progress: "Porten i palisaden vender mod syd. Den er lukket, men den har ingen lås. Tag vagterne først, ellers står du med dem i ryggen.",
    complete: "Så faldt han. Vælg, hvad du vil have af hans; ingen her vil bære det. Ordren er ridset i skind ... her er skredet, og her er en måne for hver nat, de graver. Der er ikke mange måner tilbage. Og hvad er det for en nøgle? Den er lige så lang som min underarm. Behold den. Den passer til noget, vi ikke har set endnu.",
    summary: "Ulrik vil have løjtnanten Vorgul Halvkæbe nedkæmpet i fortroppens lejr og Grashks krigsordre bragt tilbage.",
    objectives: [{ type: "kill", monster: "orc_lieutenant", count: 1 }, { type: "collect", item: "war_order", count: 1 }],
    rewards: { xp: 680, gold: 260, choose: ["ironjaw_helm", "ironjaw_shoulders", "ironjaw_belt"], ...liked(150) },
  },
  {
    id: "karavane_bud", name: "Før skredet giver efter", giver: "yrsa", level: 14, requires: "karavane_grashk",
    offer:
      "Vi bliver. Nogen skal tænde bålet, når de kommer, og herfra kan det ses fra kirketårnet. Men Floddal skal vide det nu. Sig det til Asmund, som det er. Og sig det til Palle ved Vesterport. Han skal vide, hvad kortene viser, for det er hans port, der er tegnet med rødt.",
    progress: "Asmund er ved lauget på torvet, og Palle står ved Vesterport. Pynt ikke på det.",
    complete: "Troede de dig? Godt. Så er der nu to steder, hvor nogen holder vagt om natten. Tak, ven. Når stenene ruller, og det gør de, så vil jeg gerne have dig på denne side af dem.",
    summary: "Yrsa sender dig til Floddal for at advare Asmund og Palle om orkerne bag skredet.",
    objectives: [
      { type: "talk", npc: "asmund", text: "Orkerne graver sig gennem skredet. Fortroppen er slået, men hæren venter bag stenene.", count: 1 },
      { type: "talk", npc: "palle", text: "Kragebanden har solgt et kort over byen til orkerne. Din port er tegnet med rødt.", count: 1 },
    ],
    rewards: { xp: 480, gold: 200, items: [{ id: "potion", n: 5 }], ...liked(200) },
  },
  // --- Jernborgen, niveau 15-20 (6.155) ---
  {
    id: "jern_spor", name: "Røgen i nordøst", giver: "ulrik", level: 15, requires: "karavane_grashk",
    offer:
      "Se på ordren igen. Den er ikke skrevet på bakken. Den er sendt til den. Lige før skredet er der ridset en sti op mod nord, og for enden af den er der en kæbe. Der er røg deroppe hver morgen, og det er ikke en lejr, der ryger sådan. Følg vejen næsten til skredet, og find stien. Se på det, og kom hjem. Du skal ikke banke på.",
    progress: "Stien går fra venstre side af vejen lige før skredet. Hold dig fra spejderne på den anden side.",
    complete: "Mure. Tårne. En port, som to mand skal skubbe til. Så er det dér, Grashk er gået hjem til. Folk kaldte det Jernborgen, da jeg var dreng, og jeg troede, at det var noget, man sagde for at få os i seng. Nøglen, du tog fra Vorgul ... mon ikke den passer.",
    summary: "Ulrik vil have dig til at følge orkernes sti fra vejen ved skredet og se, hvad der ligger for enden.",
    objectives: [
      { type: "visit", zone: "valley", x: FORT_PATH[2]![0], z: FORT_PATH[2]![1], radius: 14, label: "Orkernes sti ved skredet", count: 1 },
      { type: "visit", zone: "valley", x: FORT_PATH[6]![0], z: FORT_PATH[6]![1], radius: 14, label: "Udsigten til Jernborgen", count: 1 },
    ],
    rewards: { xp: 1100, gold: 220, items: [{ id: "potion", n: 3 }], ...liked(60) },
  },
  {
    id: "jern_porten", name: "Gennem porten", giver: "yrsa", level: 16, requires: "jern_spor",
    offer:
      "Tyve af mine vogne er forsvundet i år, og nu ved jeg, hvor de står. Jeg har ikke folk nok til at tage et fort. Men et fort kan heller ikke holdes uden folk. Vorguls nøgle åbner hovedporten. Tag skytterne på muren og garden i gården, og lad være med at gå alene derind. Porten falder i bag dig, så hold øje med, hvem der er med.",
    progress: "Hovedporten vender mod syd. Mangler du nøglen, så er der kommet en ny mand på Vorguls bakke, og han har sin egen.",
    complete: "Så er de færre på muren. Og mine vogne? Brændt? Alle sammen? ... Fint. Så skylder han mig for tyve vogne, og jeg fører regnskab.",
    summary: "Yrsa vil have Jernborgens murskytter og jerngardister nedkæmpet. Vorguls nøgle åbner hovedporten.",
    objectives: [{ type: "kill", monster: "orc_archer", count: 5 }, { type: "kill", monster: "orc_ironguard", count: 8 }],
    rewards: { xp: 1700, gold: 260, items: [{ id: "potion", n: 5 }], ...liked(80) },
  },
  {
    id: "jern_smeden", name: "Hånden bag stålet", giver: "halvdan", level: 17, requires: "jern_porten",
    offer:
      "Jeg har smedet i deres stål i en måned nu, og jeg har lært hånden at kende. Den, der folder sådan, er bedre end mig. Hun hedder Drugga, siger Ulrik, og hun har sin smedje lige inden for porten til højre. Så længe hun slår, har de våben til tusind. Få hende til at holde op. Og hvis der ligger en barre på ambolten, så tag den med.",
    progress: "Smedjen har en almindelig dør. Pas på, når hun løfter hammeren over hovedet. Så skal du ikke stå der.",
    complete: "Det er hendes sidste barre. Se, hvor lige den er. Den bliver til noget, du kan bruge, og jeg slår hendes mærke i den ved siden af mit. Det skylder man. Nøglen? Hun lavede låsene deroppe, så den passer nok til den næste.",
    summary: "Halvdan vil have Drugga Essemester standset i smedjen i Jernborgens ydergård.",
    objectives: [{ type: "kill", monster: "orc_smith", count: 1 }],
    rewards: { xp: 2000, gold: 280, classItem: { knight: "forgemaster_sword", barbarian: "forgemaster_axe", mage: "forgemaster_staff", rogue: "forgemaster_knife", priest: "forgemaster_scepter" }, ...liked(80) },
  },
  {
    id: "jern_sejd", name: "Navnene i benet", giver: "ragna", level: 18, requires: "jern_smeden",
    offer:
      "Knipperne fra sejdkredsen var gamle navne. De nye er mørkere, og jeg kender nogle af dem. En kusk. En vagt. En dreng fra Floddal. Det er den gamle deroppe, der binder dem, hende de kalder Gammelmor. Så længe hun synger, går de døde navne rundt i fortet og holder vagt. Kom til hende i sejdhuset. Og bring mig de knipper, du finder, så de kan blive lagt i jorden.",
    progress: "Sejdhuset står midt i fortet, bag smedeporten. Druggas nøgle åbner den. Lad ikke den gamle synge færdig.",
    complete: "Læg dem her. Jeg læser dem op ét for ét i nat, og i morgen er det bare ben. Kæbenøglen skal du beholde. Der er kun én dør tilbage.",
    summary: "Ragna vil have Gammelmor Skygga nedkæmpet i sejdhuset og fire blodknipper bragt tilbage.",
    objectives: [{ type: "kill", monster: "orc_matriarch", count: 1 }, { type: "collect", item: "blood_fetish", count: 4 }],
    rewards: { xp: 2300, gold: 300, items: [{ id: "potion", n: 5 }], ...liked(100) },
  },
  {
    id: "jern_grashk", name: "Grashk Jernkæbe", giver: "ulrik", level: 19, requires: "jern_sejd",
    offer:
      "Så er der kun ham. Jeg var der, da han mistede kæben. Det var min far, der tog den, og Grashk tog min far. Han sidder på tingpladsen bag Kæbeporten, og han har hørt dig komme i flere dage. Tag dine bedste folk med. Når jorden ryster, så løb. Når han vakler, så slå. Og bring mig kæben.",
    progress: "Kæbeporten er i den østlige ende af den inderste mur. Skyggas nøgle åbner den.",
    complete: "... Den er tungere, end jeg troede. Tak. Tag noget af hans; jeg skal kun bruge den her. Hæren bag skredet har stadig hænder nok til at grave. Men nu er der ingen, der fortæller dem, hvor de skal hen.",
    summary: "Ulrik vil have høvdingen Grashk Jernkæbe nedkæmpet på tingpladsen i Jernborgen og hans jernkæbe bragt tilbage.",
    objectives: [{ type: "kill", monster: "orc_warlord", count: 1 }, { type: "collect", item: "grashk_jaw", count: 1 }],
    rewards: { xp: 3000, gold: 500, choose: ["warlord_plate", "warlord_cloak", "jaw_collar"], ...liked(250) },
  },
];
