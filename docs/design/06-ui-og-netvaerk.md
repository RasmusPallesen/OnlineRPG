# Brugerflade, chat, kompas og forbindelse

_Del af det tekniske design; indekset står i [../DESIGN.md](../DESIGN.md). Afsnitsnumrene er uændrede._

### 6.23 Latency og tab af forbindelse (v0.27)

Spillere oplevede lag og at blive smidt af serveren. Årsager og rettelser:

- **For stramme ping-timeouts:** Colyseus' standard er ping hvert 3. s og afbrydelse efter 2 ubesvarede (~9 s stilhed). Nu `pingInterval: 5000`, `pingMaxRetries: 4` (~20 s) i `index.ts`, så wifi-hik og bremsede browserfaner ikke koster forbindelsen.
- **Genforbindelse i stedet for øjeblikkelig fjernelse:** `ZoneRoom.onDrop` kalder `allowReconnection(client, 30)`. Figuren bliver stående (uden input) og beholder sin session, gruppe og claim; klienten (SDK'ets indbyggede auto-reconnect, 12 forsøg med backoff) kommer tilbage på samme session. Kun hvis det mislykkes, kører `onLeave` (gem, gruppe, "er rejst"). Logger man ind andre steder fra under en tabt forbindelse, opgives genforbindelsen straks (`session.dropped.reject()`), så der ikke ventes 30 s. UI viser "Forbindelsen blev tabt – genopretter…" (`reconnecting`).
- **Lagspidser uden rubber-banding:** `MAX_STEP_CREDIT` 8 → 30 (op til 0,5 s forsinkede input indhentes), `MAX_STEPS_PER_TICK` 3 → 4, `MAX_QUEUED_INPUTS` 30 → 60. Kredit optjenes kun af ægte tid uden input, så det er ingen speedhack-åbning. Interpolation af andre spillere 100 → 150 ms (tre snapshots ved 20 Hz) giver jævnere bevægelse ved jitter.
- **Verificeret live:** socket lukket midlertidigt → `DROP` → `RECONNECT` efter 0,2 s; brat død klient → serveren gemmer efter 30 s, og nyt login overtager med det samme.
- **Proxy:** står Caddy/nginx foran, skal websocket-idle-timeouten være over ~60 s (Caddy har ingen som standard; nginx `proxy_read_timeout` bør sættes til mindst 120s).
- **Målt på rpg.hookup.dk (v0.28):** `scripts/netprobe.ts` (klient-pakken) forbinder som en rigtig klient og forudsiger med samme fysik. Fra en sky-maskine med ~136 ms ping: patch-afstand median 51 ms (p99 60–77 ms), input→ack ≈ ping + 35 ms, ~8–11 KiB/s ind, genforbindelse på 0,8–1,3 s og 0 cm korrektion under normalt spil, også med 5 samtidige klienter. Serveren og netværket er altså ikke flaskehalsen.
- **Eneste rubber-banding var efter et tab:** klienten fortsatte med at gå, mens forbindelsen var nede, men de input gik tabt (SDK'et gemmer kun de sidste 10 beskeder), så figuren sprang 1,7–4 m tilbage ved genforbindelse. Nu fryses egen figur (`LocalPlayer.frozen`), mens forbindelsen genoprettes; målt bagefter: 0 cm.
- **Caddy:** `stream_close_delay 5m`, så en genindlæsning af Caddy ikke lukker alle WebSockets på én gang.

### 6.25 Chatvinduer (v0.30)

- **Flere vinduer (op til seks):** `Chat.tsx` er nu en samling af selvstændige vinduer i stedet for ét panel med faner. Standard er de to gamle (Chat nederst til venstre, Kamp nederst til højre); `+` i titellinjen eller "Nyt vindue" i indstillingerne laver flere. Et vindue flyttes ved at trække i titellinjen, og størrelsen ændres i hjørnet nederst til højre (220–900 × 90–700 px); vinduerne holdes på skærmen, også når browseren ændrer størrelse.
- **Indstillinger (⚙ eller dobbeltklik på titellinjen):** navn (op til 24 tegn), skriftstørrelse (10–28 px), grundfarve for tale, baggrundens uigennemsigtighed (0–100 %), klokkeslæt foran linjerne, og om vinduet har et skrivefelt (mindst ét vindue skal have det). Pr. vindue vælges, hvilke slags information det viser, og hver slags kan have sin egen farve: *Zonen (sig)*, *Private beskeder*, *Gruppe*, *System*, *Skade du gør*, *Skade du tager*, *Helbredelse*, *Drab*, *Erfaring og niveauer*, *Bytte og guld*, *Nye evner og håndværk*, *Anseelse (fraktioner og huse)* (se 6.144). Samme linje kan stå i flere vinduer.
- **Hverdag:** Enter (eller `/`) åbner skrivefeltet i det vindue, man sidst brugte (ellers det første med felt). Vinduet ruller altid ned til den nyeste linje (6.144). Chatten gemmer 500 linjer.
- **Lagring:** opsætningen ligger i browserens `localStorage` (`onlinerpg.chatWindows.v2`) og renses ved indlæsning (`sanitizeWindows`: ugyldige farver, størrelser og slags kasseres, og man får altid mindst ét vindue). Logikken (`chatSettings.ts`) er ren og har egne tests (`chatSettings.test.ts`).

### 6.37 Tooltips på handlingslinjen (v0.39)

Evnerne på handlingslinjen viste en almindelig browsertekst (`title`) med en flad sætning. De bruger nu samme tooltip som genstandene (`.item-tooltip`): navn, en grå linje med slags evne, specialisering og niveau, grønne tal for skade eller helbred, ressourcepris (rød, hvis man ikke har råd), casttid, rækkevidde, område, nedkøling, statuseffekter med varighed og beskrivelsen i kursiv. Nederst står en lille vejledning (klik, højreklik, træk).

- `AbilityTooltip` og `TooltipBox` i `ui/Hud.tsx`. Tooltippen følger musen og sidder *over* den, fordi linjen er nederst, og tegnes med en portal i `document.body`, så `position: fixed` regnes fra skærmen og ikke fra linjens panel.
- Drik, Taske og Figur har fået samme udseende med navn og en kort tekst.
- Tooltippen skjules, mens højreklik-menuen er åben, og når man begynder at trække en evne.

### 6.45 Kompas

Et kompas er altid synligt øverst i midten (`ui/Compass.tsx`, ren logik i `shared/src/compass.ts`). Det viser et bånd på ±100° med hjørnerne (N, NØ, Ø, SØ, S, SV, V, NV), retningen i grader og zonens navn. Steder i zonen, som spilmesteren har skabt (`WorldSummary.places`, se 6.47), vises som ⚑ med navn og afstand.

- **Retninger følger spillets egne navne:** nord er +z og øst er +x (Nordlejren ligger ved +z, Østlejren ved +x, som i alle quest-tekster). Peilingen regnes fra nord mod øst. Kameraets `yaw` er peilingen (0 = nord).
- **Verden er højrehåndet** (Three.js, y op): vender man mod nord (+z), ligger øst (+x) på venstre hånd. Kompasbåndet viser derfor Ø til venstre for N, når man ser mod nord. Det passer med stedernes navne, men er spejlvendt i forhold til et almindeligt kort. Vil man have et ægte kompas, skal enten nord/syd eller øst/vest byttes i alle navne og quest-tekster (kræver en migration af quest-teksterne); testen i `compass.test.ts` fastlægger den nuværende regel.
- Begivenheder og nyskabte monstre vises ikke på kompasset (de er kun for GM-skærmen), så spillerne skal selv finde dem ud fra teksterne.

### 6.54 Kompasset rettet, tooltips og begivenhedssøjler

- **Kompas:** verden er højrehåndet, så med nord = +z stod øst (+x) til venstre, når man vendte mod nord. Nu er **øst = -x** (nord er stadig +z): `bearingTo`, `compassOffset`, `compass()` i `gmReport.ts`, kameraets heading (`-yaw`), GM-kortet (`px = MAP/2 - x`) og solens bane (`sunDirection`, solen står op i -x) er rettet, så øst står til højre. Lejrenes id'er er uændrede, men visningsnavnene er byttet: lejren `vest` (x -50) hedder nu *Østlejren* og `øst` (x 60) *Vestlejren*; Gravhøjen (x -62) ligger i øst, og startquesten siger "mod øst". Quests, der allerede ligger i databasen, har den gamle tekst "mod vest", til de rettes der.
- **Tooltips:** `title`-attributter er erstattet af `data-tip` (valgfri `data-tip-title`), som `TipLayer` (`ui/Tip.tsx`, monteret i `main.tsx`) viser i genstandstooltippens stil.
- **Begivenhedssøjler:** GM-konti får rapporten hvert 20. sekund; `EventBeacons` (`client/src/eventBeacons.ts`) tegner en lysende søjle, en ring og et skilt for hver begivenhed i den zone, man står i. Andre konti får intet svar og ser intet.

### 6.78 Førsteperson og kommandohistorik

- **Førsteperson:** scroller man ind forbi tredjepersons nærmeste afstand (1,6 m), springer kameraet til førsteperson (afstand 0) i `ThirdPersonCamera.ts`: kameraet sidder i øjenhøjde (1,6 m over fødderne), man ser langs blikretningen, og figuren og dens navneskilt skjules (`firstPerson`, sat på `local.view.root.visible` i `game.ts`). Man kigger fra -80° til +80° (i tredjeperson som før). Scroll ud igen springer til 2,2 m. Kameraet drejes som før ved at holde en museknap nede og trække; der er ingen musefangst. Der er ingen kollisionstjek i førsteperson (kameraet er inde i figuren).
- **Kommandohistorik:** i chatfeltet bladrer pil op og pil ned i de sidst sendte linjer (op til 50, fælles for alle chatvinduer, kun i hukommelsen, ikke gentagne dubletter). Det, man var i gang med at skrive, bevares og kommer tilbage ved pil ned efter den nyeste. Skriver man selv i en hentet linje, forlades historikken.

## 6.80 Evnebogen: kun lærte evner, søgning, filter og sortering

Evnebogen (P) viste før alle klassens evner og alle tre vejes evner i én lang liste, også dem man først lærer på et højere niveau eller kun får med en anden specialisering. Det røbede for meget og var svært at overskue. Nu viser den kun det, figuren kan bruge: listen bygges af `knownAbilities(model, level, spec)`, den samme funktion som serveren bruger til at rense handlingslinjen, så bogen og linjen altid er enige. Andre veje vises slet ikke; har man nået niveau 10 uden at vælge vej, står der blot, at træneren kan hjælpe.

Vinduet er delt i to sider. Til venstre er en kompakt liste med et farvet segl efter evnens slags (rød skade, grøn helbredelse, blå støtte), navn, en kort linje med casttid, rækkevidde og nedkøling og evnens niveau ("niv. 5"). Mærket "ny" står på evner, der ikke ligger på handlingslinjen endnu, så man kan se, hvad der mangler at blive trukket derover. Til højre står den valgte evne i detaljer (beskrivelse, pris, tal, statuseffekter, "lært på niveau N") og vejens passive bonus. Over listen er en søgning (navn og beskrivelse), et typefilter (Alle, Skade, Helbredelse, Støtte) og sortering efter niveau, navn eller type; klassens evner og vejens evner står stadig hver for sig, og sorteringen gælder inden for hver gruppe. Logikken ligger i `ui/spellbookFilter.ts` med egen test. Tal skrives med dansk komma (1,5 s).

Evnebogen kan flyttes og minimeres: man trækker i titellinjen, og knappen "–" (eller dobbeltklik på titellinjen) folder den sammen til kun titellinjen, så den kan ligge fremme uden at fylde. Placering og minimering huskes i browseren (nu den fælles ramme i 6.84), og titellinjen holdes altid inden for skærmen, så vinduet ikke kan tabes ud over kanten, heller ikke hvis det blev gemt på en større skærm. Trækket er det samme som chatvinduernes, nu flyttet til `ui/useDrag.ts`.

## 6.84 Regel for vinduer; karakterskema og fraktionsskema

**Reglen:** Alle spillets vinduer, som spilleren åbner og lukker (evnebog, karakterskema, fraktionsskema, taske, quests og nye vinduer fremover), bygges i den fælles ramme `ui/GameWindow.tsx` og opfører sig ens:

- **Flyt:** man trækker i titellinjen.
- **Minimér:** knappen "–" eller et dobbeltklik på titellinjen folder vinduet sammen til kun titellinjen; "▢" folder det ud igen. × lukker.
- **Husk:** placering og minimering gemmes i browseren pr. vindue (`onlinerpg.<id>.window`, logikken i `ui/windowPlacement.ts`). Første gang står vinduet på en fast plads, der regnes ud fra skærmen.
- **Bliv på skærmen:** titellinjen holdes altid inden for skærmen, også når en placering fra en større skærm læses, eller vinduet bliver mindre.
- **Øverst:** det vindue, man sidst rørte eller åbnede, lægges over de andre.
- **Esc** lukker det øverste af de åbne vinduer i den faste rækkefølge i `game.ts`, og vinduet har en genvejstast og en knap ved handlingslinjen.

Et nyt vindue skal altså kun give `GameWindow` et id, en titel, en startplads og sit indhold; det skal ikke selv lave træk, knapper eller lagring. Indhold, der kan blive langt, lægges i `window-body`, som ruller. NPC-samtalen, handelsvinduet, spilmesterskærmen og menuerne følger ikke reglen endnu; de hører til en samtale eller dækker hele skærmen og flyttes over, når der alligevel arbejdes i dem.

**Karakterskemaet (C)** samler figuren ét sted: navn, niveau, klasse, vej og en erfaringsbjælke øverst; til venstre det udstyr, man bærer, plads for plads med ikon, navn i sjældenhedens farve, våbentype og hvad genstanden giver, og nederst hvad udstyret giver i alt; til højre egenskaberne med frie point og kampværdierne. Holdes musen over en genstand, vises den samme beskrivelse som i tasken. Udstyret skiftes stadig i tasken, men en genstand kan trækkes fra skemaet over i tasken. Linjen med en genstands værdier laves af `statSummary` (`ui/characterSheet.ts`, med test).

**Fraktionsskemaet (O)** er anseelsen hos fraktionerne og husene (hus, omdømme, krigsfase, styrke og forhold), som før stod nederst i karaktervinduet og gjorde det langt. Det åbner første gang i højre side, så det kan stå ved siden af karakterskemaet.

### 6.92 Stakke i tasken (højst 20)

Alt, der kan stables (drikke, begklude, fakler, bytte, relikvier fra spilmesteren), stables nu til højst 20 i én plads (`MAX_STACK` i `items/items.ts`); udstyr og rygsække stables ikke. Før var grænsen 5, 10 eller 20 alt efter genstanden. Antallet stod der allerede, men knapper arver ikke tekstfarven, så tallet var sort med sort skygge og kunne ikke ses; nu står det i lys tekst på et lille mørkt mærke nederst til højre i pladsen.

### 6.95 Sammenlign udstyr ved hover

Holder man musen over udstyr, man ikke har på (i tasken, hos en købmand eller i en handel), står det, man har på i samme plads, ved siden af tooltippen med overskriften "Har på nu · <plads>". Ringe og øreringe viser begge pladser, og et tohåndsvåben viser også det, der sidder i venstre hånd, fordi det tages af. Den nye genstands tooltip får et afsnit "Hvis du tager den på:" med forskellen i kraft, rustning, liv og egenskaber (grøn for mere, rød for mindre), regnet mod det, der faktisk erstattes. Hvilken plads der bruges og hvad der tages af, regnes af `equipTarget` i `items/items.ts`, som tasken selv bruger, når man tager noget på, så sammenligningen altid passer med det, der sker ved klik. Udstyr, man allerede har på (tasken og karakterskemaet), sammenlignes ikke. Er der ikke plads til højre for musen, kommer tooltipperne til venstre for den.

### 6.121 Minimap

Minimappet står i øverste venstre hjørne og bruger vinduesrammen fra 6.84: det kan flyttes, minimeres og lukkes, og **M** (eller knappen "Kort" ved handlingslinjen) henter det frem igen. Nord er altid op, og pilen viser, hvor kameraet kigger, så det passer med kompasset.

- **Zoom:** hjulet over kortet eller + og −, i trin fra 40 m til hele zonen (5,1 km i dalen). Zoomet huskes pr. zone. Kortet følger spilleren, men viser ikke noget uden for zonen; helt zoomet ud står kortet stille, og pilen flytter sig.
- **Selve kortet** er ikke et billede, men males ud fra zonens egne formler og rekvisitter (`ui/mapPaint.ts`): højder med lys fra nordvest, vand, veje, skov, marker, is, huse og mure. Det passer derfor altid med verden, og en ny zone får et kort af sig selv; en ny slags landskab (`look`) skal kun have en farve i `groundColor`. I krypten og slottet findes rummene ved at fylde udefra (`insideMask`), så alt uden for murene er mørkt.
- **Ydelse:** kortet males i felter på 64 x 64 pixels, højst cirka 5 ms pr. billede, og felterne huskes (`ui/mapTiles.ts`). Mens et felt mangler, ses et grovere felt nedenunder.
- **Mærker:** porte (blå, røde når de er låst), gruppen (grøn), andre spillere (blå), NPC'er (gule, med ! og ? som over hovedet), spilmesterens steder og monstre inden for 40 m (røde). Porte og gruppen bliver stående i kanten, når de er uden for udsnittet, så man kan finde dem i den store dal. Usynlige administratorer og sovende monstre vises ikke. Holdes musen over et mærke, står navnet der, og nederst står koordinaterne (x, z) for spilleren eller punktet under musen.
- **Plads:** står kortet i hjørnet, rykker figurrammerne, gruppen og NPC-samtalen til side (`--map-w` og `--map-h`). Flyttes eller lukkes kortet, går de tilbage. Kortet hører til HUD'et og ligger altid under de andre vinduer, og Esc lukker det ikke.

Test: `ui/mapView.test.ts` (zoomtrin, udsnit, mærker i kanten) og `ui/mapPaint.test.ts` (farver i alle zoner, rum og mure).

### 6.144 Chatfiltre for anseelse, erfaring, bytte og nye evner

"Drab, erfaring og bytte" var ét filter, og ændringer i anseelse lå gemt i "System". De har nu hver sit filter og sin egen farve: *Drab*, *Erfaring og niveauer*, *Bytte og guld* (også gruppens terningkast), *Nye evner og håndværk* og *Anseelse (fraktioner og huse)*.

- **Emne på linjen:** serveren sætter et emne (`topic`: `faction`, `xp` eller `loot`) på systembeskeden, så klienten ikke skal gætte ud fra teksten. Et ukendt emne vises som en almindelig linje.
- **Nye evner:** et nyt niveau eller en specialisering skriver nu "Du har lært: …". Sporingens linjer (6.159) bruger emnet `skill`, og det skal kommende håndværk også.
- **Gamle opsætninger:** de løftes fra `v1` til `v2` (`upgradeV1`), så hvert vindue viser det samme som før: de nye slags følger den, de før var en del af, også farven. Eneste forskel er, at "Niveau X! Du har nye attributpoint" nu følger erfaringen i stedet for systemet.
- **Rulning:** vinduet ruller altid ned ved en ny linje, også hvis man har rullet op, og "▼ Nye linjer" er væk. Før kunne det gå i stå på to måder: når chatten var fuld (500 linjer), ændrede antallet sig ikke, og flere linjer lige efter hinanden kunne få vinduet til at tro, at man selv havde rullet op.

### 6.159 Sporing: en færdighed, der trænes

Skyggen (og begge hendes veje) lærer evnen **Spor** på niveau 5, og præsten på vejen Straf får den sammen med vejen på niveau 10. Den er spillets første færdighed, der bliver bedre af at blive brugt. Færdigheden gør minimappet (6.121) til et redskab: andre ser stadig kun monstre inden for 40 m.

- **Tallet** går fra 1 til 100, men højst til `10 + 3 x niveau` (25 på niveau 5, 100 på niveau 30), så det følger figuren. Det står i karakterskemaet (C) under Færdigheder.
- **Rækkevidden** er 62 m for en begynder og 300 m for en mester. Evnen (1,5 s casttid, 10 energi/mana, 20 s nedkøling) lægger statussen Sporing på i et minut, som gør den halvanden gang så lang. En stiplet ring på kortet viser den.
- **Trinene** (`TRACKING_TIERS`): fra 1 ses fjender længere væk som "Ukendt spor", fra 15 ses arten, fra 30 viser farven styrken i forhold til en selv (de samme farver som i målrammen) og niveauet, fra 50 får elitefjender og sjældne fjender en stjerne, og fra 75 bliver stjernerne stående i kanten af kortet, så man kan gå efter dem.
- **Større kort:** en sporer kan trække kortet større i dets nederste højre hjørne, fra 243 px for en begynder til 500 px for en mester (andre har 200 px), dog aldrig mere, end skærmen har plads til. Er der ikke plads til figurrammerne mellem kortet og kompasset, rykker de ned under kompasset.
- **Træning:** hvert friskt spor inden for rækkevidden giver øvelse. En ny art giver 5, en elitefjende eller sjælden fjende 3, en almindelig 1, og en kendt art, der er mere end otte niveauer under en, giver intet; højst 12 pr. gang. Det samme monsters spor lærer først fra sig igen efter ti minutter, så man skal flytte sig for at blive bedre. At nedlægge et bytte, man har læst sporene af, giver 3. Chatten fortæller, hvad man fandt, hvor langt væk og i hvilken retning, med emnet `skill` (6.144).
- **Lagring:** færdigheder ligger samlet i `characters.skills` (jsonb, migration 42) som `{ tracking: { xp, seen } }` (`shared/src/skills.ts`), så kommende håndværk kan få deres egen nøgle uden en ny migration. Skifter en præst væk fra Straf, sover sporingen, men er ikke glemt.
- **Begrænsning:** serveren afgør træningen, men alle klienter får i forvejen alle monstre i zonen, så det er klienten, der skjuler dem, man ikke kan mærke. En ændret klient kunne altså vise dem. Skal det lukkes, skal tilstanden filtreres pr. spiller. Sovende monstre røbes aldrig af sporingen i spillet.

Test: `shared/src/skills.test.ts`, `server/src/game/tracking.test.ts` og `ui/mapView.test.ts`.

### 6.168 Startskærm, karaktervælger og indlæsningsskærm

Før lå login og figurvalg oven på Lindevang, som derfor altid blev bygget først, også når figuren stod et andet sted. Verden kom til syne, mens den endnu blev hentet. Nu er der tre skærme uden for verden:

- **Startskærmen** (`ui/Menu.tsx`): et billede, titlen og login/opret konto. Der bygges ingen zone, og motoren hviler (`Engine.active`): intet opdateres eller tegnes, og alle lyde holder pause (`WeatherAudio.setSilent`). Det gælder også, når man kommer tilbage med "Skift figur"; den sidste zone bliver liggende, så det går hurtigt at vende tilbage til den.
- **Karaktervælgeren** viser den valgte figur i 3D med udseende, våben og tøj, som den ser ud i spillet (`engine/characterStage.ts` bruger `CharacterView`). `/api/me` sender derfor også udseende, udstyr og sted (`CharacterSummary`). Karakteroprettelsen og vælgeren deler atelieret i `engine/figureStudio.ts`. Motoren hviler her, så atelieret skal selv køre køen med påklædning (`figureQueue`, 6.179) og sætte figurernes øje (`figureEye`, 6.180) for hvert billede; ellers bliver figuren aldrig klædt på og vises ikke. Ændres noget i figurernes vej fra hentet til synlig, skal karaktervælgeren prøves med.
- **Indlæsningsskærmen** (`ui/LoadingScreen.tsx`): zonens billede, navn, en linje om stedet, et råd og en bjælke. Den bruges også, når man går gennem en port.

**Hvornår er scenen klar?** `SettleWatch` (`engine/arrival.ts`) ser på hvert billede bag skærmen. Scenen er klar, når der i 0,7 sekund og mindst seks billeder i træk ikke hentes filer eller bygges træer, der ikke kommer nye modeller, teksturer eller shadere til grafikkortet, og billederne kommer jævnt: højst 34 ms, eller på en langsom maskine højst 1,6 gange det hurtigste for nylig. En svag maskine lukkes altså også ind, når den er så jævn, som den bliver.

**Rækkefølgen** er valgt, så figuren står kortest muligt i verden uden at kunne se den: (1) scenen bygges og tegnes omkring figurens sted, højst 60 s, (2) først derefter går man ind i zonens rum, (3) figurer og monstre i nærheden hentes, højst 25 s. Imens bygger Dalen med et større budget pr. billede (`ValleyFrame.hurry`), fordi ingen ser det hakke. Monstre og figurer, der kun hentes på forhånd, venter til bagefter og hentes én ad gangen (`preload` i `engine/assets.ts`).

**Fred under ankomsten:** klienten siger ved indgangen, at den indlæser (`ZoneJoinOptions.loading`), og sender `Msg.Ready`, når verden vises. Indtil da opdager monstrene ikke spilleren. Freden slutter også, hvis spilleren bevæger sig eller bruger en evne, og senest efter 40 s (`ARRIVAL_GRACE_S`), så den ikke kan misbruges.

**Billederne** ligger i `public/artwork` (ét pr. zone og `title`) og er malet ud fra skærmbilleder af spillet med `scripts/artwork/paint.py` (vejledning øverst i scriptet). En ny zone skal have et billede og en linje i `ui/zoneArt.ts`; ellers fejler typetjekket.

**Afprøvning uden login:** `?zone=`, `?at=` og `?view=` viser stadig zonen bag login-boksen.

Test: `engine/arrival.test.ts` og `server/src/game/arrival.test.ts`.

### 6.174 Spilnavn og serverliste i karaktervælgeren

Karaktervælgeren viser spilnavnet over listen med figurer og nederst i boksen de servere, der kører, med antal spillere online og befolkning (lav under 10, middel fra 10, høj fra 30; `shared/src/serverStatus.ts`). Tallet hentes igen hvert 10. sekund fra `GET /api/servers`, som kræver login. Svarer serveren ikke, står den som nede.

- **Der er kun én server**, så listen har én linje og kan ikke vælges. API'et svarer med en liste, så flere kan komme til. Skal man kunne skifte, skal klienten også kunne logge ind og forbinde til en anden adresse.
- **Navnet** kommer fra `SERVER_NAME`; ellers "Gairim", og uden for produktion "Gairim (lokal)", så man kan se, hvor man er.
- **Bots tæller ikke som spillere** (`onlineSnapshot`), men vises for sig, mens `/bots` kører.

Test: `shared/src/serverStatus.test.ts` og `server/src/auth/servers.test.ts`.

### 6.182 Drikke og måltider på handlingslinjen

Drikke, måltider og andet, man bruger op (også brænde og begklude), kan trækkes fra tasken til en plads på handlingslinjen og bruges med pladsens tast eller et klik. Pladsen viser ikonet, hvor mange man har i tasken, og drikkenes fælles nedkøling. Den flyttes og fjernes som en evne; højreklik fjerner den også. Genstanden selv bliver i tasken.

- **Pladsen peger på slagsen, ikke på stakken.** Den gemmes som `item:<id>` i den samme liste som evnerne (`characters.action_bar`), så der er ingen migration. Er man løbet tør, bliver pladsen stående i gråt med 0 og virker igen, når man får flere.
- **Flere kvaliteter af samme slags** deler pladsen. Et tryk bruger den bedste kvalitet først og så den mindste stak (`stackForBar`).
- **Serveren bestemmer stadig, om den kan bruges** (fx ingen mad midt i en kamp); et tryk er det samme som et klik i tasken. `sanitizeBar` lader kun ting til forbrug komme på linjen.
- Måltider står nu som "Måltid" og ikke "Drik" i beskrivelsen.

Test: `shared/src/items/barItems.test.ts`.

### 6.184 Navneskilte og livsbjælker

Skiltene over figurerne (`engine/Nameplate.ts`) var store og fede, og alle monstre viste deres livsbjælke hele tiden.

- **Hvornår bjælken ses** (`showsHealth`): et monsters kun, når det er spillerens valgte mål. Spillere og vagter viser den, når de er sårede eller valgt, så en helbreder kan se, hvem der mangler liv. Almindelige NPC'er har ingen.
- **Navnet** står i brugerfladens overskriftsskrift med en blød skygge og dæmpede farver; niveauet er mindre og gråt. Det valgte mål står med fed skrift og uden udtoning. Lange navne presses sammen i stedet for at blive skåret af.
- **Størrelsen** (`plateWidth`): tættere på end 8 m fylder skiltet det samme på skærmen; længere væk bliver det mindre, men langsommere end figuren. Fra 14 til 45 m toner det ud (`plateOpacity`).
- **Bjælken** er en smal klinge med spidse ender og en guldkant. Det liv, figuren netop mistede, står et øjeblik som et lyst spor og løber ud. Fjender er røde; venner er grønne og ravgule under 35 %. Eliter og sjældne har en lille rombe for hver ende.
- **Højden over hovedet:** skiltet står 10 cm over issen med bjælkens underkant som fast punkt (`PLATE_FOOT`). Figuren måles i hvilestillingen, når modellen hentes (`measureCrown`): de faste modeller én gang pr. slags, og de formede figurer ved hovedets led plus det, der rager op over det (hår, hjelm eller hat). Skifter man hovedtøj, flytter skiltet sig med (`placePlate`). Dyrene har faste mål i deres rig (`heights.nameplate`). Figuren skal stå på jorden i hvilestillingen, før der måles: mens den hentes, kan den være løftet op til en meter. Byens folk og andre NPC'er følger samme regel; sidder eller ligger de, følger skiltet hovedet ned (`followHead`), og questmærket svæver lige over skiltet.
- Størrelse, udtoning og bjælkens bevægelser regnes i `onBeforeRender`, altså kun for skilte på skærmen, og lærredet tegnes kun om, mens noget ændrer sig. Steder og begivenheder har fast størrelse (`fixedWidth`).

Test: `client/src/engine/nameplate.test.ts`.

### 6.186 Fagtasken: overblik over fagenes ting

Materialerne stod som én lang liste i hvert fagvindue, og de håndlavede ting lå mellem alt det andet i tasken. Fagtasken (V, knap på handlingslinjen, i tasken og i fagvinduerne) er et særskilt vindue med tre faner. Det flyttes og minimeres som de andre vinduer.

- **Materialer:** syv grupper med en tegning og et antal for hver slags. Man kan søge, vælge et fag og få vist det, man mangler. Det valgte materiale fortæller, hvor det findes, hvem der sælger det, hvad hvert fag bruger det til, og hvad man har nok til. Det, en igangværende quest skal have, har et udråbstegn, som bliver grønt, når man har nok. Skrammel, der kan skilles ad, står nederst.
- **Håndlavet:** det, man har på, og det, man bærer, med kvalitet, mester, tal, grundstof, sten og rune. Tingene ligger stadig i tasken; vinduet viser dem kun samlet. Banken er ikke med.
- **Hvad kan jeg lave?** Opskrifterne, man er dygtig nok til, holdt op mod pungen, og dem, der kun mangler én slags materiale. Af brygge vises kun dem, man selv har fundet vejen til, så alkymiens gåde ikke bliver røbet.

Teksterne om fundsteder og brug regnes ud fra opskrifterne og byttet (`shared/src/crafting/stock.ts`), så de følger med, når noget ændres. Undtagelsen er de korte ord om, hvor malm, træ og urter findes. Tegningerne er SVG i `client/src/ui/MaterialIcon.tsx` og farves af materialets egen farve. Fagvinduerne viser nu kun de materialer, faget har brug for.

Overblikket viste, at ingen opskrift bruger kvadersten og ben endnu; testen holder øje med, at der ikke kommer flere af den slags.

**Stats ved navnet:** Under "Hvad kan jeg lave?" viser navnet, hvad tingen giver af hvert råstof, man kan bruge, og selve råstoffet viser den færdige ting sammenlignet med det, man har på. Tallene er for god kvalitet. Under "Håndlavet" virker navnet som ikonet.

**Størrelser:** Fagtasken kan trækkes større og mindre i hjørnet (`resizable` i `GameWindow`), og størrelsen huskes sammen med placeringen. Arbejdsvinduet og fagvinduet følger i stedet deres indhold (`fit`): de skubbes op og ind, når teksten fylder mere, og først når indholdet er højere end skærmen, skal man rulle. Har et arbejde mere end seks greb (krydderier og urter), bliver vinduet bredere og får tre spalter.

Test: `shared/src/crafting/stock.test.ts`, `client/src/ui/windowPlacement.test.ts`.

### 6.191 Valget efter en boss

Vinduet "Din første sejr" (reglerne står i 6.165) viser nu ét kort pr. ting side om side: et stort ikon i sjældenhedens skær, navn, plads og våbentype, tallene og forskellen til det, man har på i samme plads (▲/▼), og hvilken ting den afløser. Er tingens niveau for højt, står det med rødt. Ikonerne tegnes i 384 px til det (`LARGE_ICON` i `itemIcons.ts`).

**To trin:** Et klik på et kort vælger det, og "Tag …" nederst tager tingen. Før tog ét klik på ikonet tingen med det samme, og valget kan ikke gøres om. Er tasken fuld, er knappen slået fra, og der står hvorfor.

Rammen er stadig `GameWindow` (6.84), og placeringen huskes under et nyt navn (`bossReward`), fordi vinduet er blevet bredere. På smalle skærme står kortene under hinanden, og knappen bliver på skærmen, mens kortene ruller. Kode: `client/src/ui/BossGift.tsx`.

### 6.205 Seneste ændring på startskærmen
- Nederst til højre på login og i karaktervælgeren står navnet og koden på den seneste commit, så man kan se, hvilken udgave man spiller, og om en udrulning er nået frem. Sammenfletninger springes over, fordi deres navne intet siger spilleren. **Commit-overskrifter kan altså læses af spillerne.**
- Navnet skrives i `index.html`, når klienten bygges, og under udvikling hver gang siden hentes. `index.html` gemmes ikke af browseren, så teksten følger altid den udgave, der er hentet.
- Hele git-historikken er for stor til Docker-bygningen, så kun commit'ens kode følger med, og navnet hentes fra GitHub. Svarer GitHub ikke, vises kun koden; bygningen fortsætter.
