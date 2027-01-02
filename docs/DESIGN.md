# OnlineRPG – Teknisk design

Browserbaseret high fantasy online RPG. Tredjepersonskamera, low-poly grafik, én delt verden (shared world), skrevet i TypeScript fra ende til anden.


---

> Status: M0–M6 er færdige, og spillet kører på rpg.hookup.dk. Siden er kommet evner og klasseroller, flere zoner (krypten, Askeheden), en realistisk grafikstil fra Blender, vejr, grupper med handel og en AI-spilmester; se tabellerne nedenfor.

Dette er et **indeks**. Selve designet ligger i `docs/design/`, ét dokument pr. emne, så en session kun behøver at læse det, den arbejder med. Afsnitsnumrene (fx 6.28) er uændrede og bruges stadig i kommentarer og andre dokumenter.

**Når du har lavet noget nyt:** skriv noten i det emnedokument, ændringen hører til (nyt afsnit med næste ledige nummer 6.x, eller et punkt under et eksisterende), og tilføj en linje i tabellen nedenfor. Skriv hvad og hvorfor, ikke en liste over filer. **Næste ledige nummer: 6.206.**

## [Grundlag: mål, stak, struktur, drift, milepæle og beslutninger](design/01-grundlag.md)

| Afsnit | Emne | Kort |
|---|---|---|
| 1 | Mål og afgrænsning | Mål for første spilbare version (MVP) |
| 2 | Teknologistak | Bevidst fravalgt indtil videre: ECS-bibliotek. |
| 3 | Projektstruktur | │  ├─ shared/        # Kode der kører begge steder |
| 7 | Drift | Domæne: rpg.hookup.dk på egen Linux-server. |
| 8 | Milepæle |  |
| 9 | Beslutninger | Stadig åbent: spillets verden – navn og tone. |
| 10 | Versionsnoter | Indhold i databasen (v0.9): migration 6 og 7 tilføjer npcs, quests, loot_tables og monster_gear med startdata. |

## [Netværksarkitektur og klientens opbygning](design/02-netvaerk-og-klient.md)

| Afsnit | Emne | Kort |
|---|---|---|
| 4 | Netværksarkitektur |  |
| 4.1 | Model | Server-autoritativ med fast tick på 20 Hz (50 ms). |
| 4.2 | Egen figur: client-side prediction | 3. Når serveren svarer med "bekræftet position efter input #N", sammenlignes den med klientens forudsigelse. |
| 4.3 | Andre spillere og monstre: interpolation | Klienten viser andre entities ~100 ms "bagud" og interpolerer mellem de to seneste server-snapshots. |
| 4.4 | Shared world og skalering | Én Colyseus-room pr. zone (ZoneRoom). |
| 4.5 | Hvad der synkroniseres |  |
| 5 | Klient |  |
| 5.1 | Game loop |  |
| 5.2 | Tredjepersonskamera | Orbit-kamera bag figuren: højreklik/træk roterer, scroll zoomer (2–12 m). Højre museknap skjuler musepilen og drejer dobbelt så hurtigt. |
| 5.3 | Grafik (low-poly) | Flat/toon shading (MeshToonMaterial eller MeshLambertMaterial), få farver pr. |
| 5.4 | Terræn | MVP: heightmap-terræn genereret fra et billede + vertex colors. |
| 5.5 | UI | React-rod oven på canvas. Klik går igennem til spillet, medmindre de rammer et UI-panel. |
| 6.204 | Jævn gang på terrænet | Figuren tabte hele trin ved kanterne i terrænet, så løbet hakkede som lag; nu tages resten af trinnet med det samme, og jorden længere fremme gøres klar i små bidder (`CharacterBody.step`, `ZonePhysics.prepareAhead`) |

## [Serverens grundlag: zoner, monstre, kamp, bytte, persistens, quests og grupper](design/03-server-grundlag.md)

| Afsnit | Emne | Kort |
|---|---|---|
| 6 | Server |  |
| 6.1 | ZoneRoom | Holder alle entities i zonen: spillere, NPC'er, monstre, loot på jorden.; bufferen til zonens tilstand (128 KB) |
| 6.2 | Monstre og AI | Monstertyper er data i databasen (tabellen monsters, se docs/CONTENT.md og 6.23) |
| 6.3 | Kamp | Besluttet: tab-target. Sammenligningen er bevaret som baggrund |
| 6.4 | Bytte, taske og udstyr (M5) | Princip: det, man ser, er det, man får. |
| 6.5 | Persistens | Figuren gemmes, når spilleren forlader zonen, hvert 60. |
| 6.6 | Sikkerhed og anti-snyd | Klienten logger ind via /api/auth/login og får et tilfældigt token (32 byte), som gemmes i localStorage. |
| 6.7 | Landsby, NPC'er og quests (M6) | Landsbyen Lindevang ligger om startpladsen |
| 6.8 | Karakteropbygning | Reglerne ligger i shared/src/combat/attributes.ts og bruges af både serveren og karaktervinduet, så tallene altid er de samme. |
| 6.9 | Indhold i databasen | NPC'er, quests, bytte og monstres udstyr ligger i databasen og kan ændres uden at udgive en ny version. |
| 6.10 | Progression: krav, nøgler, porte og elitefjender | Nye områder, NPC'er, varer og bytte kan låses bag krav (shared/src/progression.ts). |
| 6.11 | Chat, private beskeder og grupper | Al tekst går som Msg.Chat til serveren, som fortolker den (parseChat i shared/src/chat.ts); en tekst, der starter med /, er en kommando. |
| 6.12 | Gruppedynamik: erfaring, guld og bytte | Når et monster dør, regnes belønningen pr. |
| 6.169 | Regnetid med mange spillere i Dalen | 20 spredte spillere tog 16-21 ms pr. trin og tager nu 6-7: ingen kollision for monstre, der står stille, og fredelige hviler ved 120 m |
| 6.170 | Tilpasning til antallet af spillere | Bossers liv, goblintruslen og lejrenes ventetid følger, hvor mange der er med; niveau og skade ændres aldrig |

## [Kamp, evner, klasser og grupper](design/04-kamp-og-klasser.md)

| Afsnit | Emne | Kort |
|---|---|---|
| 6.13 | Evner, statuseffekter og klasseroller (v0.14) | Roller: Ridder (tank, energi), Barbar (tank/skade, raseri), Skygge (nærkampsskade, energi + kombinationspoint), Magiker (skade/støtte, mana), Præst (helbreder, mana). |
| 6.14 | Specialisering (v0.15) | Ved niveau 10 vælger man en af to specialiseringer for sin klasse hos træneren Torvald (NPC med trainer |
| 6.15 | Balancering (v0.16) | Se docs/CLASSES.md §6 og skriptet packages/server/scripts/balance.ts. |
| 6.19 | Grupper, social aggro, crowd control, fraktioner og Askeheden 2.0 (v0.23) | Social aggro: når et monster går fra hvile til jagt, kalder det naboer af samme fraktion inden for 14 m (SOCIAL_RADIUS) til hjælp. |
| 6.38 | Tohåndsvåben, skydevåben og auto-angreb (v0.40) | Våbentyper (items/weapons.ts): hver våbenmodel er melee (nærkamp), ranged (buer og armbrøster) eller focus (stave og tryllestave). |
| 6.39 | Bærechance i stedet for dropchance (v0.41) | Det, et monster har i hænderne, falder nu altid. |
| 6.59 | Gruppedynamik: assist, målskift og handel | Mål på serveren: klienten sender sit valgte mål (Msg.Target), og serveren gemmer det i PlayerState.target (kun id'er på en kendt spiller eller et kendt monster). |
| 6.60 | Støtte, svækkelser og kontrol | Klasserne har fået flere evner med fokus på støtte frem for skade (alle er data i shared/src/combat/abilities.ts og statuses.ts) |
| 6.79 | Niveauloftet hævet til 30 | `MAX_LEVEL` 30 med samme erfaringskurve; slottets boss (25) er nu under loftet; evner, udstyr og monstre over niveau 16 mangler endnu |
| 6.93 | Specialiseringer til niveau 30 | En ny evne hvert andet niveau (10-30, 15 → 14): 80 nye evner med signaturevne på 30; nye mekanikker (spring, skyggeskridt, blink, Forsvind, skadeskjold, angrebshastighed, våbenstyrke, kædehelbredelse); Bølgemageren er nu våbenstøtte; balance (Vilddyr og Bastion ned, Kampmagiker op, Straf heler mindre) |
| 6.149 | Tunge slag og varslede angreb | Slag lander, når våbnet rammer, og figurerne fryser et øjeblik; stød, våbenspor, gnister og kamerastød (skyderen Rystelser); egne bevægelser til bue, magi, skjold og hvirvelhug; Grashk Jernkæbes to varslede angreb, som kan undgås eller afbrydes |
| 6.151 | Monstrenes forstand og samarbejde | Fem slags forstand afgør vinkler, afstand, valg af mål og flugt; helbredelse, styrke, værn og kontrol med casttid, som kan afbrydes; monstrenes kontrol virker nu på spillere |
| 6.152 | Grashk som bosskamp | Faser, tilkaldte orker, stormløb, knæk-bjælke, finale og bossbjælke; skabelonen for andre bosser |
| 6.153 | Kampmusik | Kamp og boss i to lag, der følger faren; laves af `scripts/music/battle.py` |
| 6.157 | Stagger | Tunge slag får målet til at vakle i et sekund med egne bevægelser; 8 sekunders pause bagefter, så ingen kan holdes fast; bosser mister af knæk-bjælken i stedet |

## [Verden, zoner, udstyr og indhold i databasen](design/05-verden-og-indhold.md)

| Afsnit | Emne | Kort |
|---|---|---|
| 6.16 | Zoner og krypten som egen zone (v0.20) | Spillet har nu flere zoner. Hver zone er et eget Colyseus-rum med sin egen fysik, sit eget terræn, sine rekvisitter og monstre. |
| 6.17 | Rygsække og sjældnere udstyr (v0.21) | Dropchance for udstyr: monstre bærer stadig deres udstyr (det ses og påvirker styrken), men om det falder, afgøres af sjældenhed (GEAR_DROP_CHANCE i items/loot.ts) |
| 6.18 | Sjældne varianter, Askeheden og færre drops (v0.22) | Dropchance (skærpet): monsterudstyr falder med 100 % (almindeligt), 15 % (usædvanligt), 4 % (sjældent) og 1,5 % (episk). |
| 6.20 | Dag/nat, lyssætning og fakler (v0.24) | Døgnet: shared/src/world/daycycle.ts |
| 6.21 | Spawn-rækker, NPC-højde og strammere ressourcer (v0.25) | NPC'er på jorden: klienten placerede alle NPC'er i højden for startzonens terræn; nu bruges den zone, NPC'en står i (ZONES[zone].height). |
| 6.22 | Balance af spawn-grupper og respawn-tider (v0.26) | Nye standardtider (defaultRespawn, migration 18 for eksisterende rækker) |
| 6.82 | Frostplateauet (prøvezone) og glat is | Zonen `frost` (240 m) med skov i tre tætheder, frosne søer, lunde, kæmpernes ruin og tre hytter; port i et bjergpas nord i Lindevang; glid på is i den fælles bevægelse; sne, isshader, snefald og nordlys i den realistiske stil |
| 6.87 | Flere udstyrspladser | 17 pladser (ansigt, hals, ører, skuldre, ryg, arme, hænder, bælte, fødder, fingre m.fl.); ringe og øreringe passer i to pladser; kun de fem synlige pladser sendes i tilstanden; ingen migration |
| 6.88 | Frostplateauets beboere | 16 lejre (niveau 15-25), neutrale frostalfer (-40 pr. drab, fjendtlige efter 3, ingen handel efter 19), frostånder og dyr (`kinOnly`), Ylvara/Thalion/Eirlin og 14 quests, kolonnen `models` (migration 27) for kvinder og mænd |
| 6.89 | Frostånderne: slør, der driver | `build_frost_spirits.py`: frostånd, snestormsånd, kæmpegenfærd (menneskeskelettet, intet vægtet til benene) og rimlygten (flagermusens skelet); `_Slor`-materialer får drivende 3D-støj i alfa, lysende kanter og bølgende slør (`ghostMaterial.ts`) |
| 6.89 | Fakler i venstre hånd og den fremmanede fakkel | Fakkel fra Blender (`build_items.py`), brænder 10 min i venstre hånd, resttid følger faklen i tasken, begklude giver +5 min (højst 30); magikerens "Fremman fakkel" forsvinder ved log ud; levende flamme og en fast pulje af punktlys |
| 6.91 | Frostbjørnen: firbenet skelet i tre farver | `build_bear.py`: eget skelet, krop af metaballs, pels bagt i hvid, brun og grå, seks klip lavet i scriptet; klienten giver den riggen `BEAR` (`quadrupedRig.ts`), og hver frostbjørn får en tilfældig farve |
| 6.94 | Gargoylens model kommer med i git | Gargoylen var kun bygget lokalt; script, kildefiler og pakket model er committet, og listen over realistiske monstre har den igen (den viste ellers KayKit-skelettet) |
| 6.92 | Stakke i tasken (højst 20) | Alt, der kan stables, stables til 20 (`MAX_STACK`); antallet i pladsen havde sort tekst og var usynligt, nu lys tekst på mørkt mærke |
| 6.95 | Sammenlign udstyr ved hover | Tooltippen viser det udstyr, man har på i samme plads (begge ringe, venstre hånd ved tohåndsvåben), ved siden af, og forskellen i tallene ved at tage det på; `equipTarget` deles med tasken |
| 6.96 | Fangekælderen som zone | `castle_dungeon` med kassevægge fra layoutet, Kældertrappen som zoneskift begge veje (`cellar_down`, `cellar_up`), inventar med kollision i alle rum og en sænket kloakrende; ingen fjender endnu; layout-JSON til Blender |
| 6.97 | Fangekælderen i den realistiske stil | `castle_dungeon.glb` (5,81 MB) vises i spillet; alle rum og Kældertrappen er gået igennem, kameraet bliver under loftet, og tegningen tager 8-11 ms i Full HD |
| 6.98 | Fangekælderens fjender, quests og bytte | Niveau 20-25: 20 fjender i 27 lejre op til Stamfaderen, ny fraktion Den gamle slægt (`feuds`), Den sorte jerndør med nøgleringen, Ebbe og Renfield, 13 quests med hjertets valg mellem Mortimer og Serafine; Kældertrappen kræver niveau 20 (migration 30) |
| 6.99 | Sovende fjender, kædetræk og bossfaser | `MonsterDef.traits` (migration 31): Jomfruen, Benhusets vogter og ridderne sover skjult; Fangevogteren trækker med kæden; Stamfaderen vækker ridderne, opløses i flagermus og koger over med blodtåge; han ligger kun i sarkofagen om natten |
| 6.100 | Ebbe, de glemte fanger og monstre i murene | Kælderen viser sine NPC'er; fangerne er mennesker i fraktionen De glemte, som ingen andre angriber (migration 32); vandremål skal være frie og synlige fra pladsen, og uden vej står et monster stille eller giver op |
| 6.101 | Stamfaderen (realistisk) | `build_progenitor.py`: skaldet Nosferatu med flagermusører, gnavertænder, klør og laset ligklæde; hud malet i 3D-rum, trævler og huller med klippet alfa, 3 materialer (13.724 trekanter) |
| 6.102 | Fangevogteren (realistisk) | `build_jailer.py`: bred bøddel med læderhætte, blodigt forklæde, kæde med kødkrog og nøglering; passer til hjelmen fra spillet (12.480 trekanter). Fælles hjælpere i `monster_kit.py` |
| 6.103 | Benhusets vogter (realistisk) | `build_bone_colossus.py`: kolos af kranier og lårbensknogler med vokslys og sjælelys; kraniet er en formel, og skyggen mellem knoglerne ligger i farvekanalen (19.416 trekanter) |
| 6.104 | Ghulen (realistisk) | `build_ghoul.py`: rådden ligæder med flænget hoved som formel, udgravede sår og giftbylder; `stiffen_fingers` mod bagvendte kløer (18.226 trekanter) |
| 6.105 | Kloakrotten og Rottekongen (realistisk) | `build_rat.py`: eget firbenet skelet med hale i seks led og egne klip, hvor poterne følger faste punkter på gulvet; kongen slæber fem rotter bundet sammen i halerne (11.604 og 19.868 trekanter) |
| 6.90 | Udstyr til de nye pladser | 30 genstande i tre trin (niveau 2, 6, 12); trin 1 hos Gunnar og Bertil; alle monstre kan tabe trinnet for deres niveau (migration 29); tegnede ikoner efter pladsen |
| 6.24 | Monstre i databasen (v0.29) | Kode kender ingen monstre: MonsterKind er nu bare en string (id på en række i monsters, migration 19), ikke en union. |
| 6.115 | Dalen og landsbyen Floddal | Ny zone på 5 x 5 km som formler (`world/valley.ts`): flod, skovsø, skove, enge og stien mod højlandet; kollision og vejfinding bygges i felter omkring figurerne; man kan svømme; Floddal er klar som startzone (`NEW_CHARACTER_ZONE`) |
| 6.125 | Floddal: byplan, marker og lader | Ca. 30 bygninger, brostens- og grusgader, fem marker, tre lader og rekvisitter som data (`world/floddal.ts`) med kollision; testen holder øje med, at døre og gader er frie |
| 6.127 | Det forladte kloster og kirkegården | Ruin på højen syd for skovsøen: kirke med tårn, korsgang, sale og en forsømt kirkegård; planen er data (`world/monastery.ts`), som kollision og Blender-model deler; trappe ned til de kommende katakomber |
| 6.139 | Floddal som startzone | 18 NPC'er, 25 quests (niveau 1-10), 15 monstre i 20 lejre, seks faste begivenheder uden AI og Esbens kærre til skovsøen; fjerne monstre hviler i store zoner |
| 6.140 | Levende by i Floddal | 41 folk med dagsrytme efter klokken, årstiden, vejret og festdage; ti vagter, flest om natten; nye bevægelser og redskaber; taleboble. Kun på klienten, styret af verdens ur |
| 6.141 | Karavanepladsen og hjemsten | Teltlejr og handelsplads ved flodvejen med seks handlende; hjemsten i Floddal og lejren, hvor man vælger, hvor man genopstår i Dalen |
| 6.142 | Orkernes spor, niveau 10-15 og sjældne monstre | Jernkæbeklanens fortrop omkring Karavanepladsen, spor gennem hele Dalen, trommer om natten, 12 quests, fire begivenheder og en meget sjælden slægtning til hvert almindeligt monster |
| 6.143 | Orkerne: kriger, spejder og shaman | Tre Blender-modeller med 26 egne animationer (tohåndsøkse, bue og stav), skrevet som nøglepositurer med IK |
| 6.145 | Vild natur i Dalen | Hjorte, vildsvin, slanger, ulve og bjørne i niveau 2-12, som følger årstiden; kolde lys, gobliner og nisser om natten; sky dyr flygter og ulve jager; tolv nye modeller |
| 6.146 | Vagter, neutrale og fraktionsløse | NPC'er med betegnelsen vagt angriber rivaler og fjendtlige væsner, forsvarer sig, kan falde og kommer igen; Floddals ti vagter går deres runder på serveren; neutrale og fraktionsløse slår kun igen; reglen for belønning, når en vagt hjælper |
| 6.155 | Jernborgen, og døre der kan åbnes | Grashk på level 20 i et fort med tre låste porte, løjtnanten Vorgul i den gamle lejr, nye orker 16-19 og fem quests; døre åbnes med F, kræver nøgle udefra og falder i igen (`world/doors.ts`) |
| 6.156 | Dyrenes revirer og elledansen | Ca. 900 dyr og nattevæsner i Dalen går faste rundture: ulve og hjorte i flok, resten alene; de truer, før de angriber; ellepiger danser i ring og lygtemænd vandrer om natten (`server/game/territories.ts`) |
| 6.158 | Lejrbål og lysende kugle | Brænde fra handelsmændene bliver til et bål, som holdes i live, og som man kan genopstå ved; røvere, orker og udøde tramper det ud, og dyr holder sig væk. Magikere og præster kan fremmane en lysende kugle over hovedet (`server/game/campfires.ts`) |
| 6.160 | Handelsvejen, Barnas og Humbai, og goblinpagten | Vej fra Floddal mod nordvest med to goblinfraktioner i krig; en fælles trussel for hele serveren, som ved 100 bliver til en pagt med angreb på Floddal og våbenhvile med orkerne; ni quests (niveau 7-12) og `/pagt` til afprøvning |
| 6.161 | Fag: minedrift og smedning i Dalen | Man lærer af nyt og ikke af gentagelse; årer i Dalens klipper, fem greb ved Brands ambolt, og udstyr der husker kvalitet, mester, metal og navn (`shared/src/crafting/`, `server/game/crafting.ts`) |
| 6.163 | De seks andre fag, bytte til fagene, og quests | Skrædderi, træarbejde, juvelkunst, alkymi, madlavning og runekunst med hver sin gåde; materialer og sjældne grundstoffer fra monstre, sankning, runer på udstyr, omskrevne evner, mad og bryg, og 28 quests hos syv mestre (`shared/src/crafting/`, `npc/craftQuests.ts`) |
| 6.176 | Fagquests er deres egen slags | Egne ti pladser og egen tæller i questloggen, grønne mærker over hovedet, på kortet og i samtalen; en mester kan have et gult og et grønt mærke på én gang |
| 6.185 | Urterne er modelleret hver for sig | Røllike, brændenælde, mynte, skovsvamp, bulmeurt og natlys efter de rigtige planter, tre udgaver af hver, årer og skjolder i shaderen, vind, og natlys, der lyser om natten; grov udgave på afstand |
| 6.188 | Udstyr til niveau 30: fire sæt | 183 genstande på niveau 16, 22, 26 og 30 (`items/arsenal.ts`), 72 bagte modeller med slid og normalmaps, slidt rustning i shaderen, migration 48 |
| 6.189 | Krypten under klosteret (første udkast) | Ny zone `catacombs` til niveau 10-15: ni rum med nøgledøre, 13 nye fjender, porten i klosterets trappe og en medtaget Blender-model med hvælv, bagt skygge og normalmaps (`world/catacombs.ts`, `crypt_decay.py`) |
| 6.195 | Lamberts quests i krypten | Ni quests i én kæde på niveau 10-15 og et valg til sidst mellem Alban og Eskil (`npc/cryptQuests.ts`); tekst, når man når et sted (`found`), og kravet `quest_not`; migration 53 |
| 6.196 | Ravneskoven, etape 1: landskabet uden fjender | Ny zone `ravenwood` på 3 x 3 km til niveau 12-22: syv områder med hver sin skov, farve og luft, havet, to broer og slottets silhuet; Dalens teknik deles nu gennem `Land` (`engine/land.ts`) |
| 6.197 | Ravneskoven, etape 2: Skovbrynet | Skovvagtens lejr med hjemsten, tømmerpladsen, dyr om dagen og mørke ulve om natten, 13 nye folk og 15 quests (niveau 12-13) med to valg |
| 6.203 | Ravneskovens beboere, dag og nat | Krybskytter, klanløse gobliner, bjørne og grævlinger om dagen; udøde, lygtemænd og bidte, der bliver til varulve midt i kampen, om natten; 104 flokke i alle syv områder (`combat/ravenDwellers.ts`, `world/ravenWild.ts`) |
| 6.201 | Smitten, flagermus, skovdæmoner og kæmpekrabber | Gale yderst i Ravneskoven, varulve længere inde og kun tæt på fuldmåne, flagermus fra skumringen, skovdæmoner med ranker dybt i skoven og krabber på stranden (`combat/ravenDwellers.ts`, `build_forest_demon.py`, `build_crab.py`) |
| 6.165 | Langsommere tempo, sjældnere udstyr og fire mønter | Tre gange så meget erfaring til niveau 30, magisk udstyr er sjældent, bosser giver udstyr én gang i døgnet med voksende episk chance og et valg efter første sejr; kobber, sølv, guld og platin (`coins.ts`, `items/bossLoot.ts`) |
| 6.166 | Barnas og Humbai støder sammen | Grænselejrene inden for syn af hinanden, 15 vandrende patruljer (syv ruter, hvor begge klaner går hver sin vej rundt), råb og tre klanslag; ruterne lægges af scriptet `goblin-patrols` |
| 6.167 | Banken i Floddal | Kontoens figurer deler en boks til mønter, genstande og fyldte rygsække; en klassisk bank med søjler, dør og hvælving, og en fælles kø, så figur og boks altid gemmes sammen (`items/bank.ts`, `server/game/BankService.ts`, migration 47) |

## [Brugerflade, chat, kompas og forbindelse](design/06-ui-og-netvaerk.md)

| Afsnit | Emne | Kort |
|---|---|---|
| 6.23 | Latency og tab af forbindelse (v0.27) | Spillere oplevede lag og at blive smidt af serveren. |
| 6.25 | Chatvinduer (v0.30) | Flere vinduer (op til seks): Chat.tsx er nu en samling af selvstændige vinduer i stedet for ét panel med faner. |
| 6.37 | Tooltips på handlingslinjen (v0.39) | Evnerne på handlingslinjen viste en almindelig browsertekst (title) med en flad sætning. |
| 6.45 | Kompas | Et kompas er altid synligt øverst i midten (ui/Compass.tsx, ren logik i shared/src/compass.ts). |
| 6.54 | Kompasset rettet, tooltips og begivenhedssøjler | Kompas: verden er højrehåndet, så med nord = +z stod øst (+x) til venstre, når man vendte mod nord. |
| 6.168 | Startskærm, karaktervælger og indlæsningsskærm | Login og karaktervalg ligger uden for verden, mens motoren hviler; indlæsningsskærmen med zonens billede bliver stående, til scenen er hentet og kører jævnt, og monstrene lader en ankommende være imens |
| 6.174 | Spilnavn og serverliste i karaktervælgeren | Spilnavnet over figurerne og de kørende servere med antal online og befolkning (`GET /api/servers`, hvert 10. s); navnet fra `SERVER_NAME`, bots tæller for sig |
| 6.205 | Seneste ændring på startskærmen | Login og karaktervælger viser navn og kode på den seneste commit i den udgave, man spiller |
| 6.182 | Drikke og måltider på handlingslinjen | Trækkes fra tasken til en plads; viser antal og nedkøling, bruger bedste kvalitet først, og pladsen bliver stående, når man er løbet tør |
| 6.184 | Navneskilte og livsbjælker | Monstrets livsbjælke ses kun, når det er målet; dæmpede navne, der holder samme størrelse tæt på og toner ud med afstanden, og en smal bjælke, hvor tabet løber ud |
| 6.186 | Fagtasken | Særskilt vindue (V) med materialer i grupper, fundsteder og brug, håndlavede ting samlet, og hvad pungen rækker til lige nu (`crafting/stock.ts`, `ui/CraftBag.tsx`) |

## [Grafik, stile, Blender-modeller, partikler og vejr](design/07-grafik-og-blender.md)

| Afsnit | Emne | Kort |
|---|---|---|
| 6.26 | Malede stile – prototyper (v0.31) | Første skridt væk fra det rene low poly-look (retning 1 |
| 6.27 | Realistisk prøve i Lindevang (v0.32) | Retning 2 (glat, mere realistisk 3D) afprøvet uden at købe noget |
| 6.28 | Grundlag for realistiske monstre i Blender (v0.33) | Monstrene i den realistiske stil skal modelleres i Blender (lokalt, med Blender MCP) og genbruge figurernes animationer i stedet for at få nye. |
| 6.29 | Skeletmagikeren i Blender (v0.34) | Andet realistiske monster, bygget helt af et script i stedet for i hånden |
| 6.30 | Realistiske våben og udstyr i Blender (v0.35) | Alle 31 genstande, som udstyret bruger (visual.model i items.ts), er bygget af ét script, scripts/blender/build_items.py, og vises kun i den realistiske stil. |
| 6.31 | Skeletskytten og skeletlakajen i Blender (v0.36) | De to sidste KayKit-skeletter er erstattet i den realistiske stil. |
| 6.32 | Partikler til magi (v0.37) | Formularer har nu partikler i tre trin, i alle grafikstile. |
| 6.33 | Menneskemonstre: Landstryger og Landstrygerske (v0.38) | To grundmodeller for mennesker, som fremtidige menneskefjender kan bygge videre på |
| 6.34 | Krypten bygget om (v0.39, fase 1: grundrids) | Krypten er tegnet om med inspiration fra klassiske MMORPG-krypter |
| 6.35 | Lag og hak i krypten (v0.39) | Krypten hakkede, fordi serveren brugte for lang tid pr. |
| 6.36 | Fakkelflammen og lyset (v0.39) | Lyset på muren: vægfaklens punktlys sidder nu 0,9 m ude fra muren og har 55 % af en fritstående fakkels styrke (power pr. |
| 6.56 | Askeheden i den realistiske stil (fase 1: landskab) | Udgangspunkt: fire referencebilleder (udtørret hede, askegrå jord med lyse skorper, hvide kampesten, gamle snoede træer med få blade i gråt dis). |
| 6.57 | Askeheden i den realistiske stil (fase 2: borg, lejre og ruiner) | Klienten: createWastesStructures (realisticWastes.ts) går layoutets kasser igennem |
| 6.58 | Vejr (skyer, regn, tåge og spilmesteren) | Seks vejrtyper (shared/src/world/weather.ts) |
| 6.81 | Frostplateauets byggesæt fra Blender | `build_frost.py` → `frost_kit.glb`: monolitter med runer og is i sprækkerne, bjælkehytten, fem graner med bagte kvistkort og to døde træer; farvekanal med vind, himmel og AO; sneen lægges på i shaderen |
| 6.83 | Frostplateauets lys | Efterbehandling i den realistiske stil: drivende skyskygger, mørk tæt skov og solpletter i let skov, lav dis over søerne, solstråler mellem træerne, alfemagi i lundene om natten, farvetone efter døgnet og glød |
| 6.106 | Måling, kvalitet og farvetone i alle zoner | Knappen "Mål" viser grafikkortets tid pr. trin; kvalitet Lav, Mellem og Høj; farvekorrektionen fra plateauet gælder alle zoner som data i `GRADES`; `?perf=1` og `?grade=0` til afprøvning |
| 6.107 | Fraktaltræer i Lindevang | Eg, birk og gran bygget af formler (`fractalTree.ts`), procedural bark og løv, tre detaljetrin efter afstand (`treeField.ts`), mos og vind i shaderen; en tredjedel af de gamle træers trekanter |
| 6.108 | Græs, enge og jordfarver i Lindevang | Et fælles kort over eng, skygge, fugt og bar jord (`landCover.ts`) styrer både jordens farve og planterne (`plantField.ts`): græs, blomster, bregner og småsten i felter på 20 m; en fjerdedel af det gamle græs' trekanter |
| 6.109 | Miljølys fra himlen og volumetrisk tåge | Spillets egen himmel lyser på landskabet og giver genskin efter tid og vejr (`skyEnvironment.ts`); dis med rigtige lysstråler fra solens skyggekort i Lindevang og Askeheden (`volumetricFog.ts`); `?env=hdri` og `?fog=0` til sammenligning |
| 6.110 | Kalender og månefaser | Dato, måned og år ud fra døgnets ur (12 måneder à 30 dage, begynder 1. januar år 1); månen har faser, bane og lys (fuld den 1., ny den 16.); `/dato` springer i tiden for alle; dato, klokken og månen under kompasset |
| 6.111 | Scenen tegnes kun én gang | Ambient occlusion bruger dybden fra selve billedet og regner normalerne ud af den, så hverken scenen eller skyggekortet tegnes to gange; kantudjævning kun på scenen; `?msaa=2` til sammenligning |
| 6.112 | Fælles PBR-jord | Alle zoner deler seks fotoskannede jordlag med højde, normal, ruhed og AO i to teksturtabeller (2 af 16 teksturpladser); lagene blandes efter højde; ny skovbund og tørkerevner |
| 6.113 | Våde overflader | Regnen gør jord, huse og planter mørke og blanke; vandet samler sig i fuger og lavninger, spejler himlen og tørrer langsomt efter regnen; `?wet=våd,vand` til afprøvning |
| 6.114 | Pænere græs | Tyndere, runde strå i klumper med farvevariation, sollys gennem stråene, vindstød, blødt skift på afstand og græs, der viger for figurer; felter kun omkring kameraet, så store zoner kan bruge dem |
| 6.116 | Dalens grafik og stemning | Terræn, skov og vand i detaljetrin over 5 km: bøg, pil og fyr, træbilleder på afstand, egen vandshader, farvemasker, svævende partikler samt farvetone, tåge og lyd, der følger stedet |
| 6.122 | Dalens kampesten og levende flod | Fotoscannede sten (Poly Haven, CC0) med bagt skygge, der ligger nede i jorden og blandes med den; floden falder i trin med høller, grusbanker, våde bredder og skum om sten og siv |
| 6.123 | Musik: Dalens nattetema | Eget strygertema, der toner ind fra solnedgang og ud mod solopgang, går i ring med to afspillere og har sin egen lydstyrke |
| 6.124 | Højere og bredere træer, bagt bark | Løvtræerne er højere og har bredere kroner, enkelte er gamle kæmper; granen er tættere, og fyrren har bar stamme og åben krone; barken er fotoscannet (Poly Haven, CC0) og bagt med normal, højde og skygge; solen når skovbunden i pletter |
| 6.147 | Granernes form, gamle træer og gammel skov | Granen er en slank kegle af hængende grenkranse; gamle træer med tykke stammer (`old`), områder med gammel skov (`valleyForestAge`), større spredning i størrelsen, og kollisionen følger stammen (`trunkRadius`) |
| 6.126 | Floddals huse, afgrøder og belægning | Huse bygget ud fra planen med fotoscannede mure, tage og tømmer (Poly Haven, CC0) i ét materiale; lys i ruderne, grus og brosten, plovfurer og korn, der bølger i vinden |
| 6.128 | Klosteret: Blender-model og ruinens materialer | `build_monastery.py` bygger ruinen af planen; shaderen lægger mos, lav, løbestriber og jord op ad murene; vedbend, alliker, lav tåge og falmede farver |
| 6.129 | Måneskin, dis ved horisonten og regn | Hele natten følger månens fase; dis ved horisonten efter vejret og et lavt tæppe af morgendis efter en skyfri nat; regn i lag med dybde, byger og stænk; vådere græs og sten; solens og månens styrke |
| 6.130 | Årstider: dagslys og naturens farver | Solens højde og dagens længde (8-16 timer) følger datoen, og lyset følger solens fase i stedet for klokken; løv, græs, skovbund og luft skifter farve hen over året ud fra kurver; `/dato vinter` |
| 6.131 | Årstider: løvfald | Løvtræer og buske taber løvet blad for blad og står med fine kviste om vinteren, også på afstand og i skyggerne; faldne blade på jorden, gyldne og siden brune |
| 6.132 | Årstider: vejr og sne | Temperatur efter dato, klokkeslæt, skyer og højde (0,75 grader pr. 100 m); årstidens vejr; sne og slud i stedet for regn i kulde; snelag på alt, der vender op (undtagen figurer), forskelligt pr. zone; `?snow=` |
| 6.133 | Årstider: tøbrud og detaljer | Frisk sne smelter efter temperatur og højde; ingen sne i dalen om sommeren; rim, is langs bredden, markernes år, fodspor, årstidens lyde; højdemåler |
| 6.134 | Naturens lyde og fodtrin | Fugle, insekter, frøer og vilde dyr efter sted, årstid, tid på dagen, varme og vejr; fodtrin efter underlag i takt med animationen, med egen lydstyrke; filerne er siden lavet om i 6.154 |
| 6.135 | Landskabets skygge | Bakker og bjerge skygger for sol og måne i alle udendørs zoner: et kort over, hvor højt skyggen når, laves løbende på grafikkortet og bruges af alle materialer, tågen og disen; `?land=0` |
| 6.136 | Menneskelaboratoriet | Editor til mænd og kvinder (`menneskelab.html`, `src/human/`): skydere til krop og ansigt, hår, skæg, udskifteligt udstyr på alle pladser, 25 bevægelser og en opskrift som JSON; bruges af spillernes figurer (6.137) |
| 6.137 | Konfigurér din figur | "Ny figur" har en 3D-editor (køn, krop, ansigt, hår og farver, ikke udstyr); udseendet gemmes på serveren og ses af alle i den realistiske stil |
| 6.162 | Menneskelige fjender er forskellige personer | Hver fjende dannes ud fra sit id (krop, ansigt, hår, tøj); klassen påvirker størrelse og køn; kun udseendet, og kun i den realistiske stil |
| 6.164 | Goblinerne efter klasse | Ridder med gryde, barbar med hanekam, skygge med hætte, magiker med spids hat og præst med lysekrone, bygget på den almindelige goblin; Humbai i blåt; kun udseendet (`combat/goblinLooks.ts`) |
| 6.179 | Jævnere billeder i klienten | Lys i begge lag (Floddal fra 50 til 39 ms pr. billede), shadere gøres klar under indlæsningen, og figurer og græs bygges i bidder |
| 6.180 | Lettere figurer på afstand | Figurer uden for billedet tegnes ikke, skygger kun inden for 20 m, og fjerne figurer bevæges højst 20 eller 12 gange i sekundet |
| 6.181 | Synsafstand | Lang, Mellem eller Kort: hvor langt landskab, træer og figurer ses i Dalen; tåge og himmel følger med |
| 6.190 | Munkene i krypten under klosteret | Fem modeller af samme kutte: lægbroder med syet mund, lænket broder, tom hvisker, skriverånd med blæk og den sidste skriver i navnebogens blade (`build_monks.py`); migration 49 |
| 6.192 | Ligene i krypten under klosteret | Tre modeller uden ansigt: Navnløs død i ligklæde, Bensamler med kurv af knogler og De kaldte af ler og rødder (`build_corpses.py`); migration 50 |
| 6.193 | Kongen uden navn og hans hird | To døde krigere: hirdmand i brynje med brillehjelm og konge med krone, dødsmaske og tom navneplade (`build_warriors.py`); migration 51 |
| 6.194 | Den lyttende, Benskriveren og Kældermesteren | Sten med ører overalt, kranie ridset til med navne og krave af knogler, opsvulmet mester med en vintønde over hovedet (`build_keepers.py`); migration 52 |
| 6.183 | Elledansens trin og magiske lys | Ellepigerne løber ind mod midten og snurrer på skift; lysende kreds, lysslør, gnister og lysspor følger dansen; kjoler og hår svinger i shaderen |
| 6.138 | Kampens lyde | Våben, træffere, magi pr. art, 15 slags monsterstemmer valgt ud fra navnet, fare, død og niveau op; egen lydstyrke "Kamp"; filerne er siden lavet om i 6.154 |
| 6.148 | Slidte våben | Alle 38 genstande har fået slid, snavs og relief: procedurale overflader (`item_wear.py`) bages til farve, normalmap og ORM pr. genstand; nye øksehoveder og klinger med slebne ægge, hulkehl og hak |
| 6.150 | Udstyr går uden om kroppen | `gripGuard.ts` drejer håndled og flytter arm efter animationen, så våben og skjolde ikke skærer gennem figuren; `clipcheck.ts` måler det (6.149 er brugt på kampens gren) |
| 6.154 | Lydeffekter fra ElevenLabs | Alle lydeffekter (kamp, monstre, natur, fodtrin, vejr) er skabt med ElevenLabs og klippet af to scripts; vejret er løkker i stedet for formler; rå optagelser må ikke i git |
| 6.202 | Ravneskovens lyde | Egne stemmer til kæmpekrabber, skovdæmoner og de smittede, et skrig når et menneske bliver til varulv, og brænding ved havet efter afstand og vind |

## [AI-spilmesteren, verdenstilstand og begivenheder](design/08-spilmester.md)

| Afsnit | Emne | Kort |
|---|---|---|
| 6.40 | De fire huse og verdenstilstanden (v0.42, trin 1–2) | Et globalt lag oven på fraktionerne |
| 6.41 | AI-spilmesteren (v0.43) | Spilmesteren (server/src/game/GameMaster.ts) kalder Claude Code CLI'en (abonnementet, ingen API-nøgle) og anvender svaret på verdenen. |
| 6.42 | Spilmesterskærmen (tasten G) | Kun konti i GM_ADMINS (standard raspal) kan åbne den; isGmAdmin bruges både her og til /ai. |
| 6.43 | Spilmesterens bibel og hukommelse | Bibel: packages/server/gm/.md (på dansk |
| 6.44 | Begivenheder med varighed | En begivenhed er noget, spilmesteren sætter i gang i 10-120 minutter (shared/src/events.ts, WorldEvent / ActiveEvent). |
| 6.46 | Fraktionskrig mellem monstre | Monstre fra fraktioner, der hører til huse i krig (forhold under HOSTILE_BELOW = -50, factionsAtWar i houses.ts), angriber hinanden, når de ser hinanden. |
| 6.47 | Steder, personer og justeringer fra spilmesteren | Steder (shared/src/places.ts): lejr, ruin, helligsted, lund, tårn eller vadested med navn og beskrivelse. |
| 6.48 | Spillerindblik, fortællebuer og sikkerhed for spilmesteren | Spillerindblik: zonerne melder hver spillers zone, niveau og plads (PlayerSpot, aldrig navn) til gmBus. |
| 6.49 | Butiksjusteringer og sande rygter | NpcTweak kan nu også have priceFactor (0,8-1,25), addItems og removeItems (højst 3 af hver) for NPC'er med butik. |
| 6.50 | Spilmesteren skal handle, ikke kun love | Nye regler: hvert kald med spillere online skal skabe mindst én ting, spillerne kan møde (monster, begivenhed, sted, person, quest eller justering). |
| 6.51 | Kreative questbelønninger | Rammer: spilmesteren må skabe op til 5 genstande pr. |
| 6.52 | Valg mellem belønninger og questtråde | Valg: QuestRewards.choose (2-4 genstande; én vælges ved aflevering). |
| 6.53 | Flere slags quest-mål og verdensviden til spilmesteren | Nye mål i QuestObjective (shared/src/npc/quests.ts) |
| 6.55 | Spilmesteren reagerer på vigtige drab | Prompten får world.notableKillsSinceLastCalls (seneste 6 inden for 6 timer med minutter siden). |
| 6.171 | Kaldene følger niveautrin, ikke antallet af spillere | Hvert kald er til de to trin, der trænger mest; højst to kald i timen og fire ting pr. kald, og kataloget er skåret til |
| 6.172 | Spilmesteren skaber op til niveau 25 | Loftet er hævet fra 14; over 14 vokser genstande og monstre langsommere, så de passer til det håndlavede |

## [Skills, hooks, migrationslås og grene](design/09-udvikling-og-drift.md)

| Afsnit | Emne | Kort |
|---|---|---|
| 6.61 | Skills, hooks og migrationslås | Migrationslås: MIGRATIONS eksporteres, og migrationLock.ts laver et fingeraftryk (sha256, 16 tegn) af hver migrations SQL eller funktionskode, uden hensyn til mellemrum. |
| 6.62 | Grene: main er produktion | Arbejdsgrenen (claude/eloquent-euler-bobqzm) er der, hvor alle sessioner pusher, og hvor CI kører. |
| 6.63 | Dokumentationen delt i emner | `DESIGN.md` er et indeks, og `CLAUDE.md` er kortere med Blender i `packages/client/CLAUDE.md` |
| 6.64 | Evalueringssamling til spilmesteren | Faste situationer og tjek (`src/gmEval/`); CI med faste svar, `gm:eval` mod den rigtige AI manuelt |
| 6.65 | Zombien | Monsterfelterne `speed` og `onHit`, status Pest, spawn i udkanten af Lindevang; model følger fra Blender |
| 6.66 | Vampyrfyrstens slot | Fire zoner (én pr. niveau) forbundet med trapper; udvidet layout (160 m, over 60 rum, inspireret af vampyrfortællinger) i `world/castle.ts` med tests og plan; slottet samles af layout + byggesæt + fløje (stueetagen spilbar som `castle_ground` med kassevægge fra layoutet og port fra Askeheden; resten kun design) |
| 6.67 | /gå og slotsopgaven | Administratorkommandoen `/gå zone`, layout-eksport til Blender (`castle-layout`) og opgavebeskrivelsen til den lokale session (`docs/opgaver/slot-stueetage-blender.md`) |
| 6.68 | Zombiens model | Realistisk model bygget af `build_zombie.py` ud fra bonden: revet tøj, afrevet underarm, blottede ribben; 3 materialer via et hudatlas |
| 6.69 | Slottets stueetage (realistisk) | Blender-model af `castle_ground` fra layoutet (`build_castle.py`, byggesæt med GPU-instanser, 5,4 MB); inventar og trapper med kollision i `castleFurniture.ts`; snavs i vertex-farver, flere fakler, stenfigurer fra Quaternius' bonde og spejle med `Reflector` |
| 6.70 | Vampyrfyrstens hof: monstre og bytte | Analyse af vampyrer, gargoyle, varulv, flagermus og edderkop; 11 monstre (niveau 14-16), 18 lejre i stueetagen, fraktionen `vampyrhoffet`, blodsug (`leech`, migration 25) og tikkende statuser på spillere (`onHit.value`), Blodlinjens udstyr og skrammel |
| 6.71 | Slottets stueetage: NPC'er og quests | Aksel og Frater Anselm i Portbygningen, syv lænkede quests (niveau 12-16) med Blodlinjens udstyr som valg, test af at alle kan klares |
| 6.72 | Vampyrhoffets modeller (realistisk) | `build_vampires.py`: thrall, brud, garder, alkymist og Bibliotekaren ud fra bønderne; bleg hud, glødende røde øjne, hugtænder, skørter der følger benene, 3 materialer og tint kun på dragten |
| 6.73 | Låsen på Det forbudte bibliotek | Lukket gitter og porten `library_door` med krav om `library_key` fra Bibliotekaren, udgangsport og test |
| 6.74 | Usynlighed for administratorer | `/usynlig`: monstre opdager ikke figuren, og andre spillere ser den ikke; huskes mellem zoner, ikke i databasen |
| 6.75 | Flyvende væsner: flagermusens rig i klienten | Egen rig `BAT` med klippene Hover/Fly/Attack/Hit/Death læst fra selve glb'en, svæv i modellen, hitbox og navneskilt efter højden |
| 6.76 | Varulven (realistisk) | `build_werewolf.py`: fuldt forvandlet, krumbøjet ulv med lange arme (variant `ulv`) eller halvt menneske (`forvandling`), blodskudte øjne, pels af kegler og vredet støjtekstur, 3 materialer (ca. 12.900 trekanter) |
| 6.77 | Flagermusen (realistisk): grundmodel, klip og eksport | `build_bat_base.py`, `animate_bat.py`, `build_bat.py`, `export_bat.py`: eget skelet på 39 knogler, klippene Hover/Fly/Attack/Hit/Death, vingehud i to lag, `bat.glb` (4.588 trekanter, 3 materialer) |
| 6.78 | Førsteperson og kommandohistorik | Scroll helt ind giver førsteperson (figuren skjules); pil op/ned i chatfeltet bladrer i sendte linjer |
| 6.80 | Evnebogen: kun lærte evner, søgning, filter og sortering | Viser kun evner fra eget niveau og egen vej; liste med segl og niveau, detaljeside, søgning, typefilter og sortering |
| 6.84 | Regel for vinduer; karakterskema og fraktionsskema | Alle vinduer bruger rammen `GameWindow`: flyt i titellinjen, minimér med "–" eller dobbeltklik, placering huskes, titellinjen bliver på skærmen, sidst rørte øverst; karakterskemaet (C) med udstyr og værdier, fraktionsskemaet (O) for sig |
| 6.85 | Sne med detaljer, fodspor og udskårne kviste i AO | Sneens relief (driver, vindriller, klumper), runde glimt der falmer på afstand, fodspor der fyger til efter vejret, og GTAO der respekterer kvistkortenes udskæring |
| 6.121 | Minimap | Kort i øverste venstre hjørne (M) med zoom fra 40 m til hele zonen; malet ud fra zonens formler og rekvisitter i felter, med porte, NPC'er, gruppen og monstre tæt på |
| 6.159 | Sporing: en færdighed, der trænes | Skyggen fra niveau 5 og præsten på vejen Straf ser fjender længere væk på minimappet, med art, styrke og elitefjender efter færdighedens tal, og kan trække kortet større; færdigheder gemmes samlet i `characters.skills` |
| 6.144 | Chatfiltre for anseelse, erfaring, bytte og nye evner | Hver har sit eget filter og sin farve (emne på linjen fra serveren), "Du har lært: …" ved nye evner, gamle opsætninger løftes til v2, og vinduet ruller altid ned til den nyeste linje |
| 6.119 | Teleport til et koordinat (`/gå x z`) | Administratorerne teleporterer til et punkt i zonen; optagne punkter giver nærmeste frie plads, vand giver overfladen; `/gå` alene viser positionen |
| 6.86 | Døgnet for alle (`/tid`) | Administratorkommandoen `/tid 22 [fast]` og `/tid nulstil` stiller døgnet for hele verden (forskydning eller fastholdt fase fra serveren) til afprøvning af nat og dag |
| 6.173 | Simulerede spillere (`/bots`) | 20 bots på niveau 1-15 logger ind i Dalen som rigtige klienter fra egen proces; administratoren starter, følger og stopper dem i chatten; findes ikke i produktion, og verdens tilstand og spilmesteren mærker dem ikke |
| 6.175 | Bottene lærer af hinanden og hjælper hinanden | Hver bot husker, hvilken taktik der vandt eller tabte mod hver fjende, fortæller det ved rigtige lejrbål og retter sig efter det, den hører; de heler, skærmer, velsigner, redder og deler eliksirer; `/bots viden` viser det |
| 6.177 | Skyggens linjer (prøve) | Fire linjer med trin og point i stedet for to veje, stilarter med åbninger, seks krydsstile, man selv skal finde, venstre hånd, der slår, og øvelsesfægtere ved træneren |
| 6.178 | Evneknapperne | Åbninger lyser og tæller ned, farver efter evnens type, og kast og skud kan ikke bruges tættere på end 4 m |
| 6.187 | Linjer til alle klasser og ny evnebog | Ridder, Barbar, Magiker og Præst træner fire linjer hver som Skyggen (88 nye evner), mærker på målet som åbninger, blokering med skjold, præsten slår med staven; evnebogen viser hele klassen på én side |
| 6.198 | Fem rustningstyper | Stof, læder, knogle, ringbrynje og plade (`items/armorTypes.ts`) afgør, hvem der kan bære hvad; rustning findes i familier, så bytte, handlende og quests giver klassens egen type uden migration; gammel rustning byttes ved login |
| 6.199 | Sværere kampe på eget niveau | Monstrene har deres eget liv; spillerens skade, helbredelse og skjolde vokser kun 1,2 % pr. niveau i sig selv, monstrene slår hårdere med niveauet, bosser er hårdføre, og fjender over ens niveau er 8 % værre pr. niveau (bosser 15 %) (`combat/challenge.ts`); måles med `duels` |
| 6.191 | Valget efter en boss | Ét kort pr. ting med stort ikon, tal og forskellen til det, man har på; man vælger et kort og bekræfter med en knap |
| 6.200 | Pc-klienten | Electron-vindue om rpg.hookup.dk (`packages/desktop`): egen fuld skærm, browserens genveje væk, det stærke grafikkort; spillet hentes stadig fra serveren |
