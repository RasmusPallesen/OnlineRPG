# Serverens grundlag: zoner, monstre, kamp, bytte, persistens, quests og grupper

_Del af det tekniske design; indekset står i [../DESIGN.md](../DESIGN.md). Afsnitsnumrene er uændrede._

## 6. Server

### 6.1 ZoneRoom
- Holder alle entities i zonen: spillere, NPC'er, monstre, loot på jorden.
- Pr. tick: anvend køet input → fysik-step (Rapier) → AI → kamp → respawn → state flushes til klienter.
- Validering: hastighed, cooldowns, rækkevidde og line-of-sight tjekkes altid på serveren.
- **Buffer til tilstanden:** når en spiller kommer ind, pakkes hele zonen i én buffer. Colyseus' standard på 16 KB blev for lille, da Dalen fik dyr, folk og vagter, og serveren skrev "buffer overflow" (harmløst: bufferen udvides, og der pakkes igen). Målt 29/12: Dalen ca. 26 KB om dagen og 30 KB om natten (321-356 væsner), de andre zoner 2-5 KB, plus ca. 250 byte pr. spiller. Bufferen er derfor 128 KB, så Dalen også kan være der med 200 spillere (ca. 80 KB). En test fejler, hvis det ikke længere passer.

### 6.2 Monstre og AI
- Monstertyper er data i databasen (tabellen `monsters`, se `docs/CONTENT.md` og 6.23): niveau, livspoint, skade, rækkevidde, aggro-radius, erfaring, animation, udseende og sjælden variant. Lejrene er spawn-rækker i databasen (startdata i `shared/src/world/spawns.ts`).
- Tilstandsmaskine (`server/src/game/MonsterEntity.ts`): `idle` (går lidt rundt om spawnpunktet, opdager spillere inden for aggro-radius med frit udsyn) → `chase` (løber efter og angriber målet med mest "threat") → `return` (går hjem, glemmer alt og får fulde livspoint; kan ikke angribes imens) → `idle`. Dør monstret: `dead`, liget ligger 8 s (60 s, hvis nogen ikke har samlet deres bytte op), og et nyt dukker op efter 30 s.
- "Snor": et monster forfølger højst 32 m fra sit spawnpunkt.
- Monstre bevæger sig med samme `CharacterBody` som spillere (glider langs mure, går op ad trin). Er der frit fra monstret til målet, går det direkte; ellers finder det vej med A* på et gitter (`shared/src/world/navgrid.ts`, celler på 0,5 m, hvor huse, træer, sten, mure og stejle skråninger er blokeret, med lidt luft omkring). Vejen regnes ud igen hvert sekund, eller når målet flytter sig mere end 1,5 m. Et rigtigt navmesh (recast-navigation-js) er fravalgt indtil videre: gitteret er nemt at teste, bygges på ~0,1 s ved opstart og er rigeligt til åben natur med spredte huse.
- Modeller: KayKit Skeletons (CC0), som har samme skelet som eventyrerne og derfor bruger de samme animationer.

### 6.3 Kamp
**Besluttet: tab-target.** Sammenligningen er bevaret som baggrund:

| | Tab-target (anbefalet til start) | Action-kamp |
|---|---|---|
| Sådan føles det | Vælg mål, brug abilities fra action bar | Sigt og sving; ramte du, eller ramte du ikke |
| Netværk | Tilgivende over for latency; nemt at gøre server-autoritativt | Kræver lag-kompensation (tilbagespoling af hitboxe) |
| Indsats | Lav | Høj |

Anbefaling: start med tab-target. Data-modellen (abilities med cooldown, rækkevidde og effekter) kan genbruges, hvis vi senere vil gøre kampen mere actionpræget.

**Sådan virker det nu (M4):**
- Figurtypen er klassen. Hver klasse har 6–8 evner, der læres ved bestemte niveauer og ligger på tasterne 1–9 og 0 (`shared/src/combat/abilities.ts`; drikken på Q). Evner er data: mål (fjende, makker, en selv, område), casttid, trusselsfaktor, provokation, statuseffekter, raseri og kombinationspoint. Detaljer og kits i `docs/CLASSES.md`.
- Mål vælges med Tab (nærmeste levende monster foran kameraet, gentagne tryk går videre), med klik eller automatisk, når man bruger et angreb uden mål. `Esc` fravælger.
- Klienten sender `{ a: evne, t: mål }`. Serveren tjekker klasse, død, energi/mana, fælles nedkøling (1 s) og evnens egen nedkøling (0,15 s tolerance for jitter), om målet lever, afstand (+1,5 m tolerance, fordi klient og server ser positioner lidt forskudt) og sigtelinje (stråle mod den statiske verden). Afviste evner får en grund tilbage, og klienten nulstiller sin nedkøling.
- Alle evner virker med det samme (ingen cast-tid). Projektiler er kun grafik; skaden er afgjort, når de flyver.
- Skade og helbredelse skalerer 12 % pr. niveau og med attributterne (se 6.8). Erfaring til næste niveau: 100 · niveau^1,5; max niveau 30 (hævet fra 20, se 6.79). Alle, der har gjort skade på et monster, får fuld erfaring; monstre langt under ens niveau giver mindre.
- Livspoint regenereres langsomt i kamp og hurtigt (4 %/s) efter 6 s uden kamp.
- Død: man står stille (serveren ignorerer bevægelse, og forudsigelsen gør det samme), monstrene mister interessen, og efter 3 s kan man genopstå ved startpladsen med fulde livspoint. Ingen straf endnu.
- Al simulering ligger i `ZoneWorld` (`server/src/game`), som ikke kender til netværk eller database. `ZoneRoom` er et tyndt lag ovenpå. Det gør kamp og AI testbart med rigtig fysik (`ZoneWorld.test.ts`).

### 6.4 Bytte, taske og udstyr (M5)
**Princip: det, man ser, er det, man får.** Udstyr ses altid på den, der bærer det, både spillere og monstre, og monstre taber præcis det, de bærer.

- Genstande er data i `shared/src/items/items.ts`: plads (hoved, bryst, ben, højre og venstre hånd), sjældenhed, klasser, krævet niveau, bonusser og udseende. Drikke og skrammel kan stables.
- Udseende: våben, skjolde og hatte er små modeller (`models/items`, lavet af `scripts/optimize-items.mjs`), der hænges på knoglerne `handslot.r`, `handslot.l` og `head`. Alle KayKit-figurer deler skelet, så en skeletkrigers hjelm passer på en ridder og omvendt. Rustning på bryst og ben farver kroppen (bryst og arme, eller ben) med en shader, der bevarer teksturens lyshed. Figurernes og skeletternes egne indbyggede våben og hatte skjules; kun det, de faktisk bærer, vises.
- Bonusser: **kraft** (+% skade og helbredelse), **rustning** (mindsker skade med rustning / (rustning + 50), højst 75 %) og **liv** (ekstra max livspoint). Det gælder også monstre.
- **Monstres udstyr** (tabellen `monster_gear`; startdata `DEFAULT_MONSTER_GEAR` i `shared/src/items/loot.ts`): når et monster dukker op, rulles hver plads for sig (chance plus vægtet valg). De fleste skeletter har intet våben; nogle har en klinge, en økse, et skjold eller en hjelm, og sjældent noget fint. Skytter har altid en armbrøst. Et nærkampsmonster uden våben slår 25 % svagere og med knytnæverne. Det samme gælder spillere: uden våben i hånden bliver nærkampsevner til knytnæveslag (to forskellige animationer på skift), mens trylleri, kast og helbredelse er uændrede. Udstyret ligger i `MonsterState` og vises på klienten.
- **Bytte**: det monstret bar, findes kun én gang og går til den spiller, der gjorde mest skade. Derudover får hver spiller, der var med, sit eget guld, skrammel og evt. drikke. Byttet ligger på liget; klienten viser et glimt, og man samler op med `F` eller et klik inden for 5 m. Udstyr, der samles op, forsvinder fra liget. Er tasken fuld, bliver resten liggende (liget ligger op til 60 s).
- Tasken har 20 pladser. Al logik (stakke, tage på/af, tohåndsvåben der tager skjoldet af, plads i tasken) ligger i klassen `Inventory` i `shared`, og serveren er den eneste, der ændrer tasken. Klienten sender handlinger og får hele tasken tilbage (privat besked, ikke i den delte state).
- Andre ser ens udstyr: det ligger i `PlayerState` (`mainHand`, `offHand`, `head`, `chest`, `legs`).
- Nye figurer får klassens startudstyr og tre små drikke. Figurer fra før M5 får det samme første gang, de logger ind.
- Ikoner tegnes i browseren ud fra de samme modeller (én gang pr. genstand); rustning og drikke har enkle SVG-tegninger i rustningens farve.
- Guld bruges hos landsbyens handelsfolk (se 6.7).

### 6.5 Persistens
- Figuren gemmes, når spilleren forlader zonen, hvert 60. sekund og når serveren lukker ned (`docker compose stop` giver den 20 s). Et nedbrud koster altså højst et minuts fremskridt.
- Al persistens går gennem interfacet `Store` (`server/src/data`). `PostgresStore` bruges i produktion; uden `DATABASE_URL` bruges `MemoryStore`, så `pnpm dev` virker uden database.
- Skemaet oprettes af migrationer i koden, som spilserveren kører ved opstart (`schema_migrations`, med advisory lock). Nye ændringer tilføjes sidst i listen og ændres aldrig bagefter.
- Tabeller nu: `accounts`, `sessions`, `characters` (navn, model, zone, position, niveau, erfaring, og taske, quests og attributpoint som `jsonb`). Quests gemmes som ét dokument pr. figur (aktive quests med tællere og de afleverede) og læses igennem `sanitizeQuestLog`, så quests, der er fjernet fra spillet, forsvinder. Tasken gemmes som ét JSON-dokument pr. figur; den læses altid igennem `sanitizeInventory`, så ukendte eller ødelagte genstande fjernes. Livspoint gemmes ikke; man logger ind med fulde. Spillets indhold har egne tabeller, se 6.9.
- Navne (brugernavn og figurnavn) er unikke uden hensyn til store og små bogstaver. Max 5 figurer pr. konto.
- Hele spillets statiske indhold (items, monstre, quests) ligger som data i `shared/data`, ikke i databasen. Det er nemt at versionere og teste.

### 6.6 Sikkerhed og anti-snyd
- Klienten logger ind via `/api/auth/login` og får et tilfældigt token (32 byte), som gemmes i `localStorage`. Databasen kender kun tokenets SHA-256-hash. Sessioner udløber efter 30 dage.
- Kodeord hashes med scrypt (indbygget i Node). Login og oprettelse er begrænset til 10 forsøg pr. minut pr. IP.
- Ved join sender klienten tokenet og figurens id. Serveren tjekker i `onAuth`, at tokenet er gyldigt, og at figuren tilhører kontoen.
- En figur kan kun være i spillet én gang. Logger den ind et andet sted, smides den gamle forbindelse ud (lukkekode 4100), og den nye venter, til den gamle har gemt.
- Al input rate-limites. Bevægelse, der er umulig, afvises og "snappes" tilbage.
- Loot og XP tildeles kun af serveren. Chatten saneres og har en længdegrænse.

### 6.7 Landsby, NPC'er og quests (M6)
- **Landsbyen Lindevang** ligger om startpladsen: kro, marked, smedje, kirke, huse, mølle, brønd og et hegn mod skeletlejren mod nord (med en åbning til stien). Placeringerne står i `shared/src/world/village.ts`; modellerne er fra KayKit Medieval Hexagon Pack (CC0) og skaleres 5 gange op (de er i brætspilsskala). Terrænet er helt fladt inden for 30 m. Hver bygning får en kasse som kollision (lidt mindre end modellen, så tagudhæng ikke stopper en), og samme kasser bruges i navigationsgitteret. Ruinerne er flyttet sydvest for landsbyen og står på et lille fladt stykke.
- En figur, der blev gemt et sted, hvor der nu står et hus, starter ved startpladsen (serveren tjekker med en kapsel mod den statiske verden).
- **NPC'er** er data (tabellen `npcs`; startdata i `shared/src/npc/npcs.ts`): navn, titel, model, udstyr, placering foran en bygning, hilsen og evt. varer. De er ikke i serverens state; klienten tegner dem ud fra de samme data, og serveren tjekker afstanden (5 m), når man vil noget med dem. De drejer sig mod en, når man taler med dem.
  - **Ingrid** (høvding, ved kroen), **Gunnar** (smed; sælger startudstyr), **Bertil** (handelsmand ved markedet; sælger drikke) og **Halvard** (præst ved kirken).
- **Quests** er data (tabellen `quests`; startdata i `shared/src/npc/quests.ts`) med mål af to slags: *dræb* (tælles, når man får erfaring for et drab) og *saml* (tælles i tasken og tages, når man afleverer). En quest kan kræve et niveau og en tidligere quest. Belønning: erfaring, guld, genstande og evt. en genstand efter klasse.
  - *Skeletplagen* (Ingrid, niveau 1): nedkæmp 6 skeletlakajer.
  - *Knogler til essen* (Gunnar, niveau 2): saml 8 skeletknogler; giver et våben til ens klasse.
  - *Den mørke magi* (Halvard, niveau 4, efter Skeletplagen): nedkæmp 3 skeletmagikere og saml 4 mørke krystaller.
- Logikken ligger i klassen `QuestLog` i `shared` og bruges af serveren (regler) og klienten (status). Serveren sender hele questloggen privat (`Msg.Quests`), når den ændrer sig. Klienten viser "!" over en NPC med en ny quest, et gult "?" når man kan aflevere og et gråt "?" mens man er i gang, en tracker i højre side, beskeder som "Skeletlakaj nedkæmpet: 3/6" og questloggen på `L`.
- **Handel:** varer koster 4 gange genstandens værdi, og handelsfolk køber alt for værdien. Man sælger ved at klikke i tasken, mens butikken er åben, eller med "Sælg skrammel". Ting, en aktiv quest skal bruge, kan ikke sælges.
- Samtaler åbnes med `F` (nærmeste NPC) eller et klik, og lukkes med `Esc` eller når man går væk.

### 6.8 Karakteropbygning
- Reglerne ligger i `shared/src/combat/attributes.ts` og bruges af både serveren og karaktervinduet, så tallene altid er de samme.
- **Klasser** (`CLASSES`): ridder, barbar, magiker, skygge og **præst**. Hver klasse har startværdier for de seks attributter, vokser automatisk i sine hovedattributter (fx ridderen +1 styrke og +1 resiliens pr. niveau; brøker samles op) og bruger enten energi eller mana. Præsten er KayKits hættede skygge med en omfarvet tekstur (hvid og guld), laves af `scripts/optimize-characters.mjs`, og deler trylleudstyr (stave, tryllestave, bøger) med magikeren.
- **Frie point:** 3 pr. niveau over 1, som man fordeler i karakterskemaet (`C`). Ændringerne vises først som forhåndsvisning og sendes, når man trykker Gem; serveren tjekker, at der ikke bruges flere point, end man har. De gemmes i `characters.attributes` (jsonb) og læses igennem `sanitizeAttributes`; er der brugt for mange (fx efter ændrede regler), nulstilles de, så de kan fordeles igen.
- **Attributterne** (klasse + frie point + udstyr):
  - *Styrke:* våbenskade, 0,7 + 0,03 pr. point (10 = normal).
  - *Resiliens:* liv = 60 + 14 pr. niveau over 1 + 4 pr. point + liv fra udstyr.
  - *Agilitet:* 1 % undvigelse pr. point (højst 25 %) og, med et våben i hånden, 0,7 % parering pr. point (højst 20 %). Et undveget eller pareret monsterangreb gør ingen skade.
  - *Intelligens:* magikerens mana (40 + 10 pr. point + 5 pr. niveau) og magiske kraft (samme formel som styrke).
  - *Visdom:* det samme for præsten.
  - *Charme:* 1,5 % rabat pr. point hos handelsfolk (højst 30 %), og lige så meget mere, når man sælger.
- **Energi og mana:** våbenklasser har 100 energi, som kommer igen med 10/s i kamp og 30/s uden for kamp. Mana kommer igen med 1,5 % af max pr. sekund i kamp og 6 % uden for kamp, og manapriser stiger 8 % pr. niveau (v0.19, se `docs/CLASSES.md` §6.1). Begge er fulde efter level-up, genopståen og login (de gemmes ikke). Basisangrebet er billigt, det kraftige angreb og helbredelsen dyre.
- Udstyr kan give attributter (fx Skyggedolken +3 agilitet, den åbne grimoire +3 intelligens og visdom).
- Serveren sender de fordelte point privat (`Msg.Attributes`); energi/mana og max ligger i spillerens state (`resource`, `maxResource`).

### 6.9 Indhold i databasen
NPC'er, quests, bytte og monstres udstyr ligger i databasen og kan ændres uden at udgive en ny version.
- **Tabeller:** `npcs` (navn, titel, model, position, hilsen, udstyr og varer som `jsonb`), `quests` (tekster, niveau, giver, krævet quest, mål og belønning som `jsonb`, `position` for rækkefølgen), `loot_tables` (guld og bytte-linjer pr. monstertype) og `monster_gear` (chance og vægtet liste pr. monstertype og plads). En quest skal have en giver, der findes (fremmednøgle), og en krævet quest skal findes; man kan derfor ikke slette en NPC, der stadig har quests.
- **Startdata:** migration 6 laver tabellerne, og migration 7 lægger spillets oprindelige indhold ind (det der står som `DEFAULT_*` i koden). Det sker kun én gang: det man senere ændrer eller sletter, bliver ved med at gælde. Nyt standardindhold i koden lægges ind ved serverstart af `seedMissingContent` (se 6.10).
- **Indlæsning:** serveren læser tabellerne ved start og udskifter `NPCS`, `QUESTS`, `LOOT_TABLES` og `MONSTER_GEAR` på stedet (`applyContent` i `shared/src/content.ts`). **Ændringer slår igennem, når serveren genstartes** (`docker compose restart game`).
- **Rensning:** alt fra databasen går gennem `sanitizeContent`. En række med en ukendt genstand, et ukendt monster, en NPC der ikke findes, en forkert klasse eller et forkert tal bliver sprunget over, og serveren skriver en advarsel (`[indhold] ...`) i loggen; resten af spillet kører videre. Genstande og monstertyper (`items.ts`, `monsters.ts`) er stadig kode, så de kan henvises til, men ikke oprettes i databasen.
- **Klienten:** henter NPC'er og quests fra `GET /api/content` (kun for indloggede) hver gang den går ind, så klient og server altid er enige. Bytte og udstyr sendes aldrig til klienten.

### 6.10 Progression: krav, nøgler, porte og elitefjender
Nye områder, NPC'er, varer og bytte kan låses bag **krav** (`shared/src/progression.ts`). Et krav er ét af: `{type:"level"}`, `{type:"quest"}` (skal være afleveret) eller `{type:"key"}` (skal ligge på nøgleringen). Alle krav på en række skal være opfyldt.
- **Nøglering:** nøgler (`kind: "key"`, fx `crypt_key`, `kings_seal`) lægges i `InventoryData.keys`, aldrig i tasken. De fylder intet, bruges ikke op, kan ikke sælges eller smides væk, og gemmes sammen med tasken (i `inventory`-jsonb, så ingen kolonne er ændret). `Inventory.add` sender selv nøgler til ringen, så quest-belønninger og bytte virker uændret. Vises i tasken (B).
- **Porte (`gates`):** står man inden for 4 m af en port og trykker F, sender klienten `useGate`; serveren tjekker rækkevidde og krav og flytter spilleren (`ZoneWorld.useGate`). Går porten til en anden zone (`toZone`), skifter man rum (se §6.16); ellers flyttes man i samme verden uden indlæsning. Portene lyser blåt (åben) eller rødt (låst), og et hint viser, hvad der mangler. Nøglen bruges ikke op.
- **Krav på indhold:** `npcs.requires` (NPC'en er usynlig og kan ikke tales med, før kravet er opfyldt), `npcs.shop_locked` (varer, der kan ses men ikke købes), `quests.requirements` (ud over `requires`) og `requires` på en linje i en bytte-tabel (kun spillere, der opfylder det, kan få linjen, så ens bytte kan afhænge af hvad man har gjort).
- **Elitefjender:** `MonsterDef` har `model`, `scale`, `elite` og `respawn`. Kaptajn Ragnvald (`skeleton_captain`, niveau 6) og Skeletkongen (`skeleton_king`, niveau 8) er store krigere med guldnavn og lang respawn.
- **Kæden i spillet:** Halvards "Kaptajnens nøgle" (dræb kaptajnen ved gravhøjen) giver `crypt_key` → porten ved ruinerne (niveau 4 og nøglen) fører til krypten → "Rens krypten" åbner porten til kongens sal og gør Eira synlig i kirken → kongen dropper `kings_seal` og (kun for dem, der har renset krypten) sit udstyr → Eira sælger det bedste udstyr til dem med seglet.
- **Krypten** er en zone for sig (v0.20, se §6.16): man kommer ind gennem porten ved ruinerne, og kongens sal ligger bag en port inde i krypten.
- **Startdata til eksisterende databaser:** migration 7 lægger kun indholdets første version, migration 8 tilføjer kolonnerne og tabellerne `gates` og `content_seeds`, og `seedMissingContent` lægger ved hver serverstart de standardrækker, der ikke er registreret i `content_seeds` (NPC'er, quests, porte, bytte, udstyr). En række registreres, når den lægges, så noget man selv har ændret eller slettet, ikke kommer tilbage.

### 6.11 Chat, private beskeder og grupper
Al tekst går som `Msg.Chat` til serveren, som fortolker den (`parseChat` i `shared/src/chat.ts`); en tekst, der starter med `/`, er en kommando.
- **Kanaler:** almindelig tale (`say`, til hele zonen), private beskeder (`tell`) og gruppechat (`group`). `ChatMessage` har `channel` og `to`. Private beskeder og gruppechat sendes kun til dem, de gælder, så andre spillere ser dem aldrig. Systembeskeder har `from: null`.
- **Kommandoer:** `/t navn tekst` (også `/w`, `/hvisk`), `/r tekst` (svar til den sidste, der skrev privat), `/g tekst` (kun gruppen), `/s tekst`, `/invite navn`, `/accept`, `/decline`, `/leave`, `/kick navn` (lederen) og `/hjælp`. Ukendte kommandoer siges ikke højt, men afvises med en besked.
- **Grupper:** op til 6 spillere (`GROUP_MAX_SIZE`), i hukommelsen på serveren (`game/groups.ts`; en gruppe lever, så længe medlemmerne er i zonen). Invitationer gælder 60 sekunder. Den inviterede får en pop-up med Ja og Nej (`Msg.GroupInvite` og `Msg.GroupReply`; `/accept` og `/decline` virker også). `/invite` alene inviterer den spiller, man har som mål (klienten sætter navnet ind). Kun lederen kan invitere og smide ud; går lederen, overtager den næste, og står der kun én tilbage, opløses gruppen. Klienten får `Msg.Group` (medlemmer med niveau og livspoint) ved ændringer og hvert sekund og viser en grupperamme.
- **Kamp-log:** adskilt fra chatten. Klienten laver den selv ud fra kamphændelserne, der angår en selv (skade, helbredelse, undvigelse, parering, drab, erfaring og bytte), og viser dem i fanen "Kamp". Fanen "Chat" viser resten; en prik markerer nyt i den fane, man ikke ser. `/` åbner chatfeltet med en skråstreg.

### 6.12 Gruppedynamik: erfaring, guld og bytte
Når et monster dør, regnes belønningen pr. *enhed*: en spiller alene eller en hel gruppe (`ZoneWorld.rewardKill`). Alene gælder reglerne som før.
- **Hvem deler:** gruppens medlemmer, der enten har været med i kampen eller lever og står højst `GROUP_SHARE_RANGE` (60 m) fra monstret. Er der under to, er spilleren alene.
- **At have været med** (`MonsterEntity.fought`): man har skadet monstret, lagt en evne på det, provokeret det eller helet en, det var efter. At blive set af det er ikke nok. Det gælder også uden gruppe. Den, der dør undervejs, skal gøre noget igen.
- **Erfaring:** den, der var med, får det samme som uden gruppe, regnet ud fra sit eget niveau. Et medlem, der kæmper ved siden af (et slag, en evne eller et sår inden for `GROUP_ACTIVE_SECONDS`, 30 s), får 10 % (`GROUP_XP_BONUS`) af det, den højeste i gruppen ville få, og intet, hvis monstret er **trivielt** (`TRIVIAL_LEVEL_DIFF` = 5 niveauer under) for blot ét medlem. En, der bare står der, får ingen erfaring og intet bytte. Før 6.170 blev én pulje delt lige, så seks i gruppe fik 17 hver, hvor seks uden gruppe fik 63.
- **Mønter:** hver, der var med, finder sine egne. De andre i gruppen får ingen.
- **Udstyr af kvalitet** (usædvanligt, sjældent og episk *udstyr*, også det monstret bar): rulles der om. Hver, der kan bruge det (klassen, og kravene i bytte-tabellen), slår 1–100, den højeste vinder (lige tal slås om), og resultatet står i gruppens chat. Drikke, skrammel og nøgler er personlige og rulles for hvert medlem, der kæmper med.
- **Det monstret bar** går til den enhed (spiller eller gruppe), der gjorde mest samlet skade.
- **Quest-drab** tæller for alle, der deler drabet, så længe de har questen aktiv (også dem, der ikke selv slog).

### 6.169 Regnetid med mange spillere i Dalen
Serveren har 16,7 ms til hvert trin (60 i sekundet). Med 20 spillere spredt i Dalen brugte den 16-19 ms om dagen og 20,5 ms om natten, så verden ville gå langsommere end uret. 78 % af tiden gik til monstrene, mest til kollisionen for de ca. 900 dyr, også når de stod stille. To ændringer bragte det ned på 6-7 ms, og data til hver spiller faldt fra 124-163 til 51-57 KB/s:

- **Den, der står stille, koster ikke kollision** (`CharacterBody.stand`): er figuren faldet til ro på jorden og ikke flyttet siden, springes trinnet over. Flyttes den (skub, `setPosition`), regnes der igen, så den ikke bliver hængende i luften. Det gælder kun dem, serveren styrer; spillernes trin skal være ens på server og klient.
- **Fredelige monstre hviler ved 120 m** (`REST_CALM`), ikke først ved 220 m. De, der slås, flygter, truer eller er på vej hjem, regnes stadig ud til 220 m (`REST_DISTANCE`), fordi klienten viser figurer ud til 180 m. Prisen er, at rolige dyr mellem 120 og 180 m står stille. Flokkens sted venter på dem, og de bliver stadig kun sat hen på nye steder uden for synsvidde (`AWAKE`, 230 m).

Målt i en cloudmaskine med simulerede spillere på niveau 1-15, uden netværk, login og database; ikke på VPS'en. Loftet på 200 spillere pr. zone (`MAX_PLAYERS_PER_ZONE`) er ikke sat ned: er et rum fuldt, åbner Colyseus et nyt, og så ville der være to udgaver af Dalen.

### 6.170 Tilpasning til antallet af spillere
Med 20 spillere døde bosser på ca. 2 sekunder, goblinpagten kunne afgøres på få minutter, og lejre stod tomme. Monstrenes niveau og skade ændres stadig aldrig. Reglerne står i `combat/crowd.ts`:

- **Bossers liv** (elitefjender, ikke vagter): hver spiller ud over den første lægger 60 % til (`CROWD_STEP`). Det er under 100 %, så det altid går hurtigere at være flere. De, der tæller, har gjort noget i kampen, lever, står inden for 60 m og er mindre end 5 niveauer under bossen, så en lav spiller ikke kan gøre den sejere for andre. Andelen af liv, der er tilbage, bevares, når nogen kommer til eller går. Monstres `hp` og `maxHp` er nu 32 bit; 14.000 liv gange fem spillere ville ellers løbe over.
- **Goblintruslen** (6.160): et drab eller en quest flytter måleren det samme divideret med `crowdFactor` af, hvor mange der har fældet nogen i striden de seneste 10 minutter (kun i hukommelsen). Fem jægere flytter den altså ca. 1,5 gange så hurtigt som én, ikke fem gange. Tiden (0,5 pr. minut) er uændret.
- **Lejre:** fra den fjerde levende spiller inden for 60 m af det døde monster kommer det næste 20 % hurtigere pr. spiller, højst tre gange så hurtigt. Bosser og sjældne monstre kommer i samme tempo som før.

Målt på Den sorte abbed med simulerede spillere på niveau 12: 11,7 s mod én, 9,9 mod fem og 9,0 mod tyve. De simulerede spillere undviger ikke og bruger ikke bossens pauser, så rigtige kampe tager længere.
