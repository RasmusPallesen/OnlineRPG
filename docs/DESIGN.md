# OnlineRPG – Teknisk design

Browserbaseret high fantasy online RPG. Tredjepersonskamera, low-poly grafik, én delt verden (shared world), skrevet i TypeScript fra ende til anden.

> Status: v0.13. M0–M6 er færdige: konti og figurer i Postgres, tab-target-kamp mod skeletter med erfaring, niveauer, død og genopståen, bytte, taske og synligt udstyr, og landsbyen Lindevang med NPC'er, quests og handel. Derudover karakteropbygning: fem klasser (med præsten), seks attributter, energi og mana. Spillet kører på rpg.hookup.dk.

---

## 1. Mål og afgrænsning

**Mål for første spilbare version (MVP):**
- Log ind, opret en figur, gå rundt i én zone sammen med andre spillere.
- Se andre spillere bevæge sig og animere flydende.
- Chat (zone-chat).
- Bekæmpe simple monstre, få XP og loot, gem fremskridt.
- Én landsby, ét område udenfor med monstre, én simpel quest.

**Ikke i MVP:** handel mellem spillere, guilds, crafting, dungeons/instanser, PvP, flere zoner (kom i v0.20), mobilstyring.

**Ikke-funktionelle krav:**
- Spillet starter fra et link uden installation. Første indlæsning er under ~15 MB.
- 60 FPS på en almindelig bærbar med integreret grafik.
- Serveren bestemmer alt (server-autoritativ). Klienten må ikke kunne snyde med position, skade eller loot.
- Mål: 100+ samtidige spillere i én zone.

---

## 2. Teknologistak

| Lag | Valg | Begrundelse |
|---|---|---|
| Sprog | TypeScript (strict) overalt | Samme sprog og delt kode på klient og server |
| Monorepo | pnpm workspaces | Enkelt; tre pakker (se §3) |
| Klient-build | Vite | Hurtig dev-server, god håndtering af assets |
| Rendering | Three.js (`WebGLRenderer`) | Modent; vi skifter til `WebGPURenderer` senere, når vi har noget at måle på |
| Fysik/kollision | Rapier (`@dimforge/rapier3d-compat`) | Kører i både browser og Node; samme kollisionslogik begge steder |
| Netværk/server | Colyseus (Node) | Rooms, automatisk state-synkronisering, filtrering af state pr. klient |
| UI | React i et HTML-lag over canvas | Inventory, chat og quest-log er almindelig UI og hører ikke hjemme i 3D |
| Database | PostgreSQL 18 i Docker på egen server (`postgres`-driveren) | Konti, figurer, senere inventory og quests. Kun spilserveren taler med den |
| Auth | Egen, i spilserveren | Brugernavn + kodeord (scrypt). Tilfældigt sessionstoken, som serveren tjekker i `onAuth` |
| Test | Vitest | Især til delt spillogik |
| Assets | glTF/GLB, Meshopt-komprimering, KTX2-teksturer | Små filer, hurtig indlæsning |

**Bevidst fravalgt indtil videre:** ECS-bibliotek. Vi starter med simple entity-klasser og indfører et ECS (fx miniplex), hvis antallet af systemer gør det nødvendigt.

---

## 3. Projektstruktur

```
OnlineRPG/
├─ packages/
│  ├─ shared/        # Kode der kører begge steder
│  │  ├─ protocol/   #   beskedtyper klient <-> server
│  │  ├─ movement/   #   bevægelse/fysik-step (bruges til prediction OG på server)
│  │  ├─ data/       #   statiske definitioner: items, monstre, abilities, quests
│  │  └─ rules/      #   skadeformler, XP-kurve, level-up
│  ├─ client/        # Vite + Three.js + React-UI
│  │  ├─ engine/     #   renderer, loop, asset-loader, input
│  │  ├─ world/      #   terræn, entities, animation
│  │  ├─ net/        #   Colyseus-klient, prediction, interpolation
│  │  └─ ui/         #   React-komponenter (HUD, chat, inventory)
│  └─ server/        # Colyseus + Node
│     ├─ rooms/      #   ZoneRoom, OnlineCharacters
│     ├─ auth/       #   konti, sessioner, REST-API
│     ├─ data/       #   persistens (Store: Postgres / hukommelse)
│     └─ systems/    #   AI, kamp, loot, respawn (kommer)
└─ docs/
```

Tommelfingerregel: **kan logikken påvirke spillets udfald, ligger den i `shared` eller `server`, aldrig kun i `client`.**

---

## 4. Netværksarkitektur

### 4.1 Model
- **Server-autoritativ** med fast tick på **20 Hz** (50 ms).
- Klienten sender **input**, ikke positioner: `{ seq, dt, moveX, moveZ, jump, cameraYaw }`.
- Serveren kører det samme bevægelseskode (`shared/movement`) og broadcaster resultatet.

### 4.2 Egen figur: client-side prediction
1. Klienten anvender input lokalt med det samme (så det føles responsivt).
2. Input gemmes i en buffer med sekvensnummer.
3. Når serveren svarer med "bekræftet position efter input #N", sammenlignes den med klientens forudsigelse. Ved afvigelse sættes positionen til serverens, og input efter #N afspilles igen (reconciliation).

### 4.3 Andre spillere og monstre: interpolation
- Klienten viser andre entities ~100 ms "bagud" og interpolerer mellem de to seneste server-snapshots. Det giver flydende bevægelse trods 20 Hz.

### 4.4 Shared world og skalering
- **Én Colyseus-room pr. zone** (`ZoneRoom`). MVP har én zone.
- **Interest management:** zonen opdeles i et grid (fx 32×32 m celler). Hver klient modtager kun state for entities i de omkringliggende celler (Colyseus `StateView`). Det holder trafikken nede, når der er mange spillere.
- Zoneskift: klienten forlader én room og joiner en anden; serveren gemmer figuren imellem (v0.20, se §6.16).
- Skalering ud over én proces: flere Node-processer med Colyseus' Redis-driver. Det er ikke nødvendigt i MVP.

### 4.5 Hvad der synkroniseres
| Data | Hvordan |
|---|---|
| Position, rotation, animationstilstand, HP | Colyseus schema-state (delta-komprimeret) |
| Chat, kamphændelser ("X ramte Y for 12"), loot-popups | Enkeltbeskeder (`room.send` / `broadcast`) |
| Inventory, quest-log, stats | Kun til ejeren (filtreret state eller beskeder) |

---

## 5. Klient

### 5.1 Game loop
- `requestAnimationFrame` til rendering; **fast simuleringstrin på 60 Hz** til lokal prediction (akkumulator-mønster), så bevægelsen er deterministisk i forhold til serverens kode.

### 5.2 Tredjepersonskamera
- Orbit-kamera bag figuren: højreklik/træk roterer, scroll zoomer (2–12 m).
- **Kamerakollision:** raycast fra figur til kamera; kameraet trækkes ind, hvis en mur er i vejen.
- WASD bevæger figuren relativt til kameraets retning.

### 5.3 Grafik (low-poly)
- Flat/toon shading (`MeshToonMaterial` eller `MeshLambertMaterial`), få farver pr. model og farvepaletter via teksturer.
- Én retningsbestemt sol med skygger (cascaded eller bare tæt på spilleren), hemisfærelys og tåge til dybde.
- Ydelse: `InstancedMesh` til træer, sten og græs; LOD for afstand; mål under ~300 draw calls.
- Udgangspunkt for assets: frie CC0-pakker i low-poly stil (fx Quaternius og KayKit), senere egne modeller. Alt skal være glTF med navngivne animationer (`Idle`, `Run`, `Attack`, `Death` …).

### 5.4 Terræn
- MVP: heightmap-terræn genereret fra et billede + vertex colors. Samme heightmap bruges af serveren til kollision (Rapier heightfield).
- Senere: verden bygget i Blender eller en simpel egen editor og eksporteret som glTF.

### 5.5 UI
- React-rod oven på canvas. Klik går igennem til spillet, medmindre de rammer et UI-panel.
- Komponenter: HUD (HP/mana, action bar), target frame, chat, inventory, quest-log, karaktervindue.
- Spiltilstand eksponeres til React via en lille store (`ui/store.ts`), som net-laget opdaterer.
- Før spillet: login/opret konto og valg/oprettelse/sletning af figurer (`ui/Menu.tsx`), via REST-API'et under `/api`.

---

## 6. Server

### 6.1 ZoneRoom
- Holder alle entities i zonen: spillere, NPC'er, monstre, loot på jorden.
- Pr. tick: anvend køet input → fysik-step (Rapier) → AI → kamp → respawn → state flushes til klienter.
- Validering: hastighed, cooldowns, rækkevidde og line-of-sight tjekkes altid på serveren.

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
- Skade og helbredelse skalerer 12 % pr. niveau og med attributterne (se 6.8). Erfaring til næste niveau: 100 · niveau^1,5; max niveau 20. Alle, der har gjort skade på et monster, får fuld erfaring; monstre langt under ens niveau giver mindre.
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
- **Frie point:** 3 pr. niveau over 1, som man fordeler i karaktervinduet (`C`). Ændringerne vises først som forhåndsvisning og sendes, når man trykker Gem; serveren tjekker, at der ikke bruges flere point, end man har. De gemmes i `characters.attributes` (jsonb) og læses igennem `sanitizeAttributes`; er der brugt for mange (fx efter ændrede regler), nulstilles de, så de kan fordeles igen.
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
- **Erfaring:** den samlede erfaring regnes ud fra det højeste niveau i gruppen, ganges med `1 + 0,1 × antal` (seks spillere: ×1,6) og deles lige (`groupKillXp`). Er monstret **trivielt** (`TRIVIAL_LEVEL_DIFF` = 5 niveauer under) for blot ét af de delende medlemmer, får ingen i gruppen erfaring, og gruppen får besked. En spiller alene får stadig mindst 10 % af trivielle drab.
- **Guld:** rulles én gang og deles lige (resten går til de første).
- **Udstyr af kvalitet** (usædvanligt, sjældent og episk *udstyr*, også det monstret bar): rulles der om. Hver, der kan bruge det (klassen, og kravene i bytte-tabellen), slår 1–100, den højeste vinder (lige tal slås om), og resultatet står i gruppens chat. Drikke, skrammel og nøgler er stadig personlige og rulles pr. medlem, så en gruppe aldrig får mindre end en spiller alene.
- **Det monstret bar** går til den enhed (spiller eller gruppe), der gjorde mest samlet skade.
- **Quest-drab** tæller for alle, der deler drabet, så længe de har questen aktiv (også dem, der ikke selv slog).

---

## 7. Drift
- Domæne: **rpg.hookup.dk** på egen Linux-server.
- Docker Compose: spilserveren (leverer også klienten, så alt er på ét domæne) og Postgres. Foran står værtens Caddy med HTTPS. Se `docs/DEPLOY.md`.
- Database: Postgres-container med data i et Docker-volume; natlig backup med `deploy/backup.sh`.
- CI: typecheck, test og build på hvert push.

## 8. Milepæle

| # | Milepæl | Færdig når … |
|---|---|---|
| M0 ✅ | Skelet | Monorepo kører; `pnpm dev` starter klient og server; tom Three.js-scene vises |
| M1 ✅ | Gå rundt alene | Terræn, figur med animationer, tredjepersonskamera og kollision |
| M2 ✅ | Gå rundt sammen | Flere browserfaner ser hinanden; prediction og interpolation virker; zone-chat |
| M3 ✅ | Login og gem | Login, opret figur, position gemmes og indlæses igen |
| M4 ✅ | Kamp | Monstre med AI, tab-target-kamp, død og respawn, XP og level |
| M5 ✅ | Loot og inventory | Monstre dropper items; inventory-UI; udstyr påvirker stats |
| M6 ✅ | Quest og landsby | NPC'er med dialog, én kill/collect-quest, landsby med bygninger (navmesh) |
| M7 | Online | Deployet; belastningstest med 100 simulerede klienter |

---

## 9. Beslutninger
| Emne | Valg |
|---|---|
| Kamera | Tredjeperson |
| Grafikstil | Low-poly (til en start) |
| Multiplayer | Shared world |
| Kampsystem | Tab-target |
| Auth og database | Egen login i spilserveren + Postgres på egen server (Supabase fravalgt: for tungt at selv-hoste på en 4 GB-server, og spillet bruger kun auth og database) |

**Stadig åbent:** spillets verden – navn og tone. Klasserne følger indtil videre figurtyperne (ridder, barbar, magiker, skygge).

## 10. Versionsnoter
- **Indhold i databasen (v0.9):** migration 6 og 7 tilføjer `npcs`, `quests`, `loot_tables` og `monster_gear` med startdata. En migration kan nu være en funktion (til at lægge data ind), og tabellerne skrives som tekst og castes til `jsonb` (`::text::jsonb`), fordi `postgres`-biblioteket ellers dobbeltkoder en streng til et jsonb-felt.
- **Karakteropbygning (v0.8):** migration 5 tilføjer `characters.attributes`. Livspoint beregnes nu ud fra resiliens i stedet for 100 + 20 pr. niveau, så eksisterende figurer kan få lidt andre tal end før.
- State-schema defineres med `schema()` og `t.*` fra `@colyseus/schema` 5 (ingen decorators), så samme klasser bruges på klient og server.
- **Netværk (M2):** serveren simulerer med fast trin på 60 Hz (`setFixedTimestep`) og sender state 20 gange i sekundet. Klienten sender input samlet 20 gange i sekundet. En "kredit" pr. spiller sikrer, at ingen kan få behandlet flere input end realtid tillader (speedhack), men tillader lidt indhentning efter jitter.
- **Bit-for-bit ens simulering:** position, retning og lodret fart synkroniseres som float64, og kameraets vinkel afrundes til hele milliradianer (`quantizeYaw`) både i forudsigelsen og på serveren. Ellers kan små afrundinger få figuren til at ramme en terrænkant forskelligt og give synlige korrektioner. Det er låst fast med en test.
- **Korrektion efter hel opdatering:** klienten korrigerer først i `onStateChange`, når hele opdateringen er læst. `onChange` kan nemlig kaldes, mens felterne stadig afkodes (ny position, gammelt `ack`).
- **Interest management** er endnu ikke slået til; alle i zonen får alles state. Det kommer, når antallet af spillere kræver det.
- Rapier (`@dimforge/rapier3d-compat`) importeres dynamisk, så klienten henter den (~1,7 MB gzip) som en separat fil parallelt med resten.
- `HeightFieldFlags.FIX_INTERNAL_EDGES` er bevidst fravalgt: med den registreres en figur, der står præcis på et gitterpunkt, ikke som stående på jorden.
- Rapiers heightfield forventer højderne transponeret i forhold til vores row-major gitter og deler hver celle langs diagonalen (1,0)–(0,1). Begge dele er verificeret med raycasts, og terrænmeshet bruger samme triangulering, så grafik og kollision ligger præcist oven i hinanden.
- Figurer kolliderer kun med den statiske verden, ikke med hinanden (kollisionsgrupper), ligesom i de fleste MMO'er.
- Styring i MMO-stil: figuren vender samme vej som kameraet, når den bevæger sig; `S` går baglæns, `A`/`D` strafer.
- Udstyr: hver KayKit-model indeholder sine våben og sin hat som ikke-skinnede dele på `handslot.r`/`handslot.l`/`head`. `optimize-items.mjs` trækker dem ud som separate filer (med deres placering i forhold til knoglen), så alle figurer og monstre kan bære alt. De indbyggede dele skjules i spillet.
- Colyseus 0.18: serveren bruger `defineServer`/`defineRoom` fra `@colyseus/core`; klienten bruger `@colyseus/sdk` og `Callbacks.get(room)`.
- **Konti (M3):** REST-API under `/api` (Express i samme proces som Colyseus). Klienten sætter tokenet med `client.auth.token`, så det når `onAuth` som `context.token` og ikke ligger i join-options.
- Colyseus bruger selv lukkekoderne 4000–4010 (fx 4001 ved nedlukning); vores egne starter ved 4100.
- `postgres` v4: parametres typer bestemmes af serveren; arrays sendes med eksplicit cast (`${ids}::int[]`).
- **Animationer i lag (M4):** bevægelse kører i én `AnimationMixer`, angreb og "ramt" i en anden ovenpå. Efter den første mixer gemmes knoglernes pose, den anden lægger angrebet ovenpå, og de to blandes med en ind/ud-toning. Mens figuren bevæger sig, blandes kun overkroppen, så den kan løbe og slå på samme tid.
- GLTFLoader renser knoglenavne (`upperarm.l` → `upperarml`), så filtre på knogler skal bruge de rensede navne.
- Skeletterne har deres våben som separate filer; de ligger nu sammen med alle andre genstande i `models/items`.
- **Landsby (M6):** KayKit Medieval Hexagon-modellerne er centreret på deres grundflade på klienten (bounding box), så den kasse, serveren kolliderer med, og den model, man ser, står samme sted uanset modellens egen nulpunkt. Døren vender mod +z i alle bygningerne.
- **Progression (v0.10):** krav (niveau, quest, nøgle) på porte, NPC'er, varer, bytte og quests; nøglering uafhængig af tasken; porte i samme verden; kaptajn og konge som elitefjender; krypten. Migration 8 og `seedMissingContent` giver eksisterende databaser det nye indhold uden at overskrive noget.
- **Chat og grupper (v0.11):** `/t`, `/r`, `/g` og gruppekommandoer fortolkes på serveren; kamp-loggen er en egen fane i klienten.
- **Gruppedynamik (v0.12):** delt erfaring med gruppebonus og trivialitetsregel, delt guld og rul om udstyr af kvalitet.
- **Grupper, finpudsning (v0.13):** quest-credit til hele gruppen, invitations-pop-up og `/invite` mod mål.

### 6.13 Evner, statuseffekter og klasseroller (v0.14)

- **Roller:** Ridder (tank, energi), Barbar (tank/skade, **raseri**), Skygge (nærkampsskade, energi + **kombinationspoint**), Magiker (skade/støtte, mana), Præst (helbreder, mana). Se `docs/CLASSES.md`.
- **Evnemodel:** `AbilityDef` har `target` (`enemy`/`ally`/`self`/`area`), `radius` (splash eller område), `cast` (casttid, bevægelse afbryder), `threat`, `taunt`, `apply` (statuser), `statusPower`, `gain` (raseri), `combo`/`finisher` (kombinationspoint), `lifesteal` og `level` (hvornår den læres). Handlingslinjen viser de evner, man har lært, i rækkefølge.
- **Statuseffekter** (`shared/src/combat/statuses.ts`): buffs/debuffs med varighed, som ændrer skade givet/taget, undvigelse, fart, magisk kraft, bedøver, giver skade/helbredelse over tid eller optager skade. Samme logik for spillere og monstre; synkroniseres som tekst (`statuses`).
- **Trussel:** monstre vælger mål efter `aggro` (skade × evnens trusselsfaktor + helbredelse × 0,5), ikke efter skade. Provokation tvinger dem over på en i nogle sekunder. Erfaring og bytte følger stadig `threat` (ren skade).
- **Casttid:** serveren starter et cast (`Msg.Cast` til castere), tjekker mål og ressource igen ved afslutningen, og afbryder ved bevægelse eller død.
- **Venlige mål:** klik på en spiller eller et gruppemedlem vælger vedkommende; helbredelse og buffs uden gyldigt mål virker på en selv.

### 6.14 Specialisering (v0.15)

- Ved niveau 10 vælger man en af to specialiseringer for sin klasse hos træneren Torvald (NPC med `trainer: true`). Valget (`spec`) gemmes på figuren (migration 9), synkroniseres i `PlayerState.spec` og giver tre evner (niveau 10, 12, 15) samt en passiv bonus, som `characterStats` regner ind (`SpecPassive`: våben-/magisk kraft, liv, mana, rustning).
- Det første valg er gratis; at skifte koster `25 × niveau` guld. Serveren tjekker niveau, klasse, afstand til træneren og guld (`ZoneWorld.chooseSpec`, `Msg.Spec`).
- Evner med `spec` kan kun bruges af dem, der har valgt den vej (`SPEC_ABILITIES`).

### 6.15 Balancering (v0.16)

Se `docs/CLASSES.md` §6 og skriptet `packages/server/scripts/balance.ts`. Smidighed giver Skyggen våbenskade (`ClassDef.weaponStat`), og regenerering af energi og mana i kamp er hævet.

- **Handlingslinjen** (v0.17): evner trækkes fra evnebogen (P) til en plads, flyttes eller byttes ved at trække mellem pladser, og fjernes ved at slippe dem uden for linjen. Højreklik åbner en menu med evnens detaljer og en knap til at fjerne den. Opsætningen gemmes på figuren i databasen (`characters.action_bar`, migration 10; klienten sender `Msg.Bar`, serveren renser og sender den ved indlogning); nye evner lægges på første ledige plads.

- **Hast** (v0.18): kun præsten kan give en fartbuff til spillere. Fartfaktoren (`StatusDef.speed`) indgår i `CharacterBody.step(input, dt, speedScale)`; serveren bruger spillerens statuser, klienten læser dem fra den synkroniserede `statuses` (`speedScaleOf`) og forudsiger med samme faktor, så små afvigelser ved start og slut rettes af den almindelige afstemning. Visuelt vises Hast på alle spillere (også andres) som en pulserende cyan ring ved fødderne og striber, der stiger op (`CharacterView.setHaste`).

### 6.16 Zoner og krypten som egen zone (v0.20)

Spillet har nu flere zoner. Hver zone er et eget Colyseus-rum med sin egen fysik, sit eget terræn, sine rekvisitter og monstre. En zone beskrives af en `ZoneDef` (`shared/src/world/zones.ts`): størrelse, terrænhøjde, layout, monsterlejre, startpunkt (også hvor man genopstår), om byens NPC'er findes dér, og om den ser ud som dag udendørs eller som den mørke krypt. Zonerne er `start` (Lindevang, rummet hedder `zone` som før) og `crypt` (rummet hedder `zone_crypt`). `ZonePhysics`, `CharacterBody` og `NavGrid` tager en zone som parameter; `terrainHeight` i `terrain.ts` er kun startzonens terræn.

**Zoneskift.** En port har `zone` (hvor den står) og `toZone` (hvortil; udeladt = samme zone). Fører den til en anden zone, gemmer `ZoneRoom` figuren med den nye zone og position (`transferPlayer`), sender `Msg.Transfer { zone }`, og klienten forlader rummet og går ind i det nye (`Game.beginTransfer`/`enterZone`; status `transferring` viser en lille tekst, mens scenen bygges). Skulle klienten ikke forlade rummet, gør serveren det efter 3 s. Står en figur gemt i en anden zone end den, klienten gik ind i (fx hvis menuens oplysning var gammel), sender rummet den videre med samme besked. Ved login bruger klienten figurens gemte zone (`CharacterSummary.zone`). Figuren er kun i ét rum ad gangen (`OnlineCharacters.claim`), så det nye rum venter, til det gamle har gemt.

**Begrænsninger.** Grupper og private beskeder er pr. rum: forlader man en zone, forlader man også sin gruppe. Zone-chat er pr. zone. Genopstandelse sker inde i zonen (i krypten ved indgangen), så døden aldrig skifter rum.

**Databasen.** Migration 11 giver `gates` kolonnerne `zone` og `to_zone` og flytter de fire kryptporte til den nye bygning, men kun hvis de stadig står, som startdata lagde dem.

**Kryptens første layout** (afløst af 6.34; `world/crypt.ts`, 140 × 140 m, flad bund, 6 m høje mure, døråbninger med overligger). Rummene hænger sammen i sløjfer, så man kan flygte og blive omringet:

- *Nedgangen* (indgang og genopstandelse) → *skibet*, en 14 m bred midtergang med søjler og tre sidegange.
- Mod vest: *Benhuset* (sarkofager, krigere) og en lang, smal vestgang, der løber nordpå til *Korshallens* vestdør og har en blindgyde (*cellen*, to lejemordere); *kapellet* ligger direkte ud for skibet (to magikere ved alteret).
- Mod øst: *Gravkammeret* (fire søjler, podie til skytterne) og en nordgang op til Korshallens østdør.
- *Korshallen* er knudepunktet: stor hal med to podier med trapper, krigere og magikere.
- Nordpå en gang til kongens port (kræver "Rens krypten") og *kongens sal* med søjler og podie.

Rekvisitterne er `block` (mure, søjler, sarkofager, podier) og `torch` (fakkel/ildfad; nogle kaster lys). Klienten bygger scenen pr. zone (`Game.showZone`), skifter himmel og lys (`createAtmosphere`: nær sort tåge og lidt måneskær i krypten) og animerer flammerne. `NavGrid` springer blokke over, der sidder højere end en figur (overliggere). Tests (`world/zones.test.ts`) kontrollerer, at alle monstre står frit og kan nås, at portene ligger på frie steder, og at der er nok krigere og magikere til "Rens krypten".

### 6.17 Rygsække og sjældnere udstyr (v0.21)

- **Dropchance for udstyr:** monstre bærer stadig deres udstyr (det ses og påvirker styrken), men om det *falder*, afgøres af sjældenhed (`GEAR_DROP_CHANCE` i `items/loot.ts`): almindeligt 100 %, usædvanligt 30 %, sjældent 10 %, episk 4 %. Drikke, skrammel og bossernes egne tabelposter berøres ikke.
- **Rygsække:** tasken har 20 faste pladser. Genstande af art `bag` (`cloth_pouch` +6, `leather_pack` +8, `hiker_pack` +10, `adventurer_pack` +12) monteres med et klik (`use`) og giver ekstra pladser, op til `MAX_EXTRA_BAGS` (4). `InventoryData.bags` gemmer de monterede; `bag` er altid `20 + summen` lang. En rygsæk tages af med `unbag`; indholdet af dens pladser flyttes til ledige pladser, og er der ikke plads, afvises det. Gamle gemte tasker uden `bags` læses uændret.
- **Bytte:** rygsække falder fra de fleste skeletter (1–2 % fra almindelige, 12 % fra kaptajnen, 35 % fra kongen); migration 12 tilføjer posterne til eksisterende tabeller.

### 6.18 Sjældne varianter, Askeheden og færre drops (v0.22)

- **Dropchance (skærpet):** monsterudstyr falder med 100 % (almindeligt), 15 % (usædvanligt), 4 % (sjældent) og 1,5 % (episk). Elitefjender og sjældne varianter har `dropBoost` (gange chancen). Kongens egne sæt-poster er sænket fra 50 til 30 %.
- **Sjældne varianter:** hver almindelig fjende kan ved fødsel (0,7 %, `RARE_SPAWN_CHANCE`) blive til en sjælden variant (`RARE_VARIANTS`): fx *Gamle Knokkel*, *Blodøkse Brage*, *Nattens Pil*, *Skyggeviser Mara*. De er 30 % større, har ca. 2,3× liv, +30 % skade, 3× erfaring, lilla navneskilt, serveren annoncerer dem, og de har egne bytte­tabeller med niveau­passende udstyr og god chance for rygsække. Drab tæller for quests som den almindelige fjende (`baseKind`).
- **Askeheden (zone `wastes`):** niveau 8+ (Skeletridder, Dødsskytte, Nekromant, Benbryder og bossen Askefyrsten Morgrath i en muret borggård). Porten *Askehedens pas* står i det nordøstlige hjørne af Lindevang (kræver niveau 7). Zonen har aske-udseende (rødgrå himmel, mørkt terræn) og eget udstyrstrin: usædvanligt niveau 8, sjældent 9–10, episk 11–12.
- **Bertil** sælger nu rygsække (migration 13 for eksisterende databaser; migration 12 for rygsæk-bytte; nye monstre/porte lægges ind via `seedMissingContent`).

**Balance af niveau 8+ (endurance-simulering):** `GEAR=uncommon|rare|epic` og `MONSTER=<type>` kan nu sættes på `pnpm --filter @onlinerpg/server endurance`, så figuren bærer det bedste udstyr af den sjældenhed, niveauet tillader. Første kørsel viste, at Benbryderen (17–20 s pr. kamp, døde 3/3 for ridder, magiker og præst på niveau 8) og Askefyrsten (30–58 s, døde på niveau 8–12) var for sejre; de er justeret (Benbryder 340 liv/19–25 skade, Skeletridder 230 liv/16–21, Nekromant 280 liv, Askefyrsten 1400 liv/28–37). Nu tager almindelige fjender ca. 5–10 s på niveau 8–10 med sjældent udstyr, Benbryderen 8–14 s, og Askefyrsten kan klares alene på niveau 12 (ridder og præst ender på 10–30 % liv).

### 6.19 Grupper, social aggro, crowd control, fraktioner og Askeheden 2.0 (v0.23)

- **Gruppe-balance:** `pnpm --filter @onlinerpg/server groups` (`scripts/groups.ts`) lader alle klasser trække en hel lejr (kald fra kamp, potions, 120 s grænse; `LEVELS`, `GEAR`, `SEEDS`, `CAMPS`, `CLASSES`). Første kørsel viste, at startzonens lejre var trivielle (0 dødsfald, 80–95 % liv tilbage). Alle monstre har derfor fået ca. 30 % mere liv og 45 % mere skade (`DIFFICULTY` i `combat/monsters.ts`; eliter kun 10 %). Der skaleres stadig *ikke* efter spillerens niveau. Nu er lejrene en reel udfordring (40–80 % liv tilbage, enkelte dødsfald), Askehedens lejre kan koste liv, og borggården er gruppeindhold.
- **Social aggro:** når et monster går fra hvile til jagt, kalder det naboer af samme fraktion inden for 14 m (`SOCIAL_RADIUS`) til hjælp. Andre fraktioner og fjerne monstre bliver stående.
- **Crowd control for supportklasser:** statuserne *hypnotiseret* (bryder ved skade), *rædselsslagen* (monstret flygter), *rodfæstet* (kan ikke bevæge sig, men angribe) og *tavs* (skytter/kastere kan ikke angribe). Nye evner: slyngeren *Kvælertag*, magikerens *Hypnose* og *Rodfæstelse*, præstens *Fordriv de døde*. Eliter og bosser modstår (`"resist"` i kampbeskeden, "Modstår" i klienten).
- **Fraktioner (EverQuest-inspireret):** `shared/src/factions.ts`: Lindevangs borgere, Hedevogterne, Kryptens døde og Askefyrstens horde. Anseelsen går fra −2000 til 2000 pr. figur (`characters.factions`, migration 14) og vises med navn (Allieret … Fjendtligt) i karaktervinduet. Et drab forringer anseelsen hos monstrets fraktion (−10, ×3 elite, ×2 sjælden) og forbedrer den hos dens fjender. Under −100 angriber monstre på syne, ellers lader de en være (men forsvarer sig). NPC'er har en fraktion: anseelsen ændrer prisen (`priceFactor`, 0,85–1,5) og under −750 vil de ikke tale. Nyt krav `{type:"faction", faction, min}` kan sættes på quests, porte, NPC'er og varer, og quests kan give eller tage anseelse (`rewards.factions`).
- **Askeheden 2.0:** zonen er 240×240 (før 160). Man ankommer i det sydvestlige hjørne ved **Hedevogternes lejr** (telte, bål, stakit) med tre NPC'er (zone `wastes`; NPC'er har nu `zone` og `faction`, migration 15): Hedda (anfører), Rolf (jæger, handel; bedre rustning låses op ved anseelse 500/1100) og Sigrun (lærd). Fire quests: *Hedevagt*, *Snigskytterne*, *Nekromantens krystaller* (kræver anseelse 100) og *Askefyrstens fald* (kræver *Hedevagt* og anseelse 300). Fjendelejrene er spredt ud over heden (nye: Stenvejen, Gravfeltet), og Askefyrstens borg ligger i nordøst. Portene er flyttet (migration 15 retter eksisterende databaser).

### 6.20 Dag/nat, lyssætning og fakler (v0.24)

- **Døgnet:** `shared/src/world/daycycle.ts`: et døgn varer 20 minutter (`DAY_LENGTH_S`) og udledes af uret, så alle ser samme tid uden netværk. Fase 0 = midnat, 0,25 solopgang, 0,5 middag, 0,75 solnedgang. Til afprøvning: `?time=19` fastholder klokken, `?speed=60` spoler tiden frem.
- **Himmel (`client/src/engine/sky.ts`):** farveforløb mellem 10 nøgleøjeblikke (nat, morgenrøde, morgen, middag, eftermiddag, solnedgang, tusmørke), blandet jævnt; himmelkuppel med gradient og glød ved solen, stjerner (der kommer frem om natten og drejer), sol (større og rødere nær horisonten) og måne med kratere. Tåge, hemisfærelys og nøglelys følger farverne; nøglelyset er solen om dagen og månen (blålig) om natten, og skyggekameraet følger det. Askeheden bruger samme døgn, men trukket mod en overskyet rødgrå himmel; krypten har ingen himmel og er konstant mørk.
- **Fakler:** alle fakler har flamme og skær (halo), men kun de 8 nærmeste `lit`-fakler lyser (en pulje af punktlys flyttes rundt; fast antal lys giver ens shaderprogrammer og toner ud mod grænsen). Lyset følger mørket: næsten væk om dagen, fuldt om natten; i krypten altid. Startzonen har fået 19 fakler (plads og huse, åbningen i hegnet, ruinerne og kryptporten, passet til Askeheden); de er placeret efter træerne, så den eksisterende tilfældige placering ikke flytter sig.
- **Balance af Askeheden-quests:** `QUESTS=1 pnpm --filter @onlinerpg/server groups` skønner træk, tid og dødsrisiko pr. quest og klasse. *Hedevagt* og *Snigskytterne* er ufarlige (3–5 træk, 2–5 min.). *Nekromantens krystaller* var for hård på niveau 9 (op til 100 % dødsrisiko) og kræver nu niveau 10; *Askefyrstens fald* kan kun klares af nogle klasser på niveau 12 og er sat til 12 (migration 16). Ridderen er svagest i simuleringen.

### 6.21 Spawn-rækker, NPC-højde og strammere ressourcer (v0.25)

- **NPC'er på jorden:** klienten placerede alle NPC'er i højden for startzonens terræn; nu bruges den zone, NPC'en står i (`ZONES[zone].height`). Det rettede NPC'erne i Askeheden, som svævede.
- **Spawn-rækker (databasestyrede monstre):** tabellen `spawns` (migration 17) erstatter de faste lejre i koden som kilde til monstre. En række (`SpawnRow` i `world/spawns.ts`) er ét monster eller en gruppe: `mode: "fixed"` holder en fast sammensætning (`members: [{kind, count}]`, fx 2 riddere + 1 skytte); `mode: "random"` holder højst `max` monstre og trækker arten for hver ledig plads efter `members` (antallet er vægten). `respawn` (sekunder, udeladt = monstrets egen tid) er tiden fra et monster dør, til pladsen fyldes igen, og `jitter` (0–0,9) varierer den tilfældigt, så en gruppe ikke kommer tilbage i takt. `enabled` slår en række fra. Serveren læser rækkerne ved start (`SPAWNS`/`spawnsIn(zone)`, renset af `sanitizeContent` som alt andet indhold; kun serveren kender dem), og `ZoneWorld.spawnStatus()` viser pr. række, hvor mange der lever, kapaciteten og tiden til næste. Eksisterende lejre er lagt ind som rækker (`campToSpawn`, id `zone_lejr`; positionerne er de samme som før) via `seedMissingContent`, og kan derefter ændres i databasen.
- **Mana og energi (strammere):** manapuljen er `40 + 9·spellStat + 5·(niveau−1)` (før 10·), mana-regen er 1,3 %/s i kamp og 5 %/s udenfor (før 1,5 og 6), energi-regen 9/s i kamp og 25/s udenfor (før 10 og 30), og magikerens formularer koster 15 % mere (`MAGE_COST_FACTOR`), fordi simuleringen viste, at magikeren aldrig løb tør (53 % mana tilbage efter seks træk på niveau 10). Nu løber magikeren tør 5–6 gange pr. seks træk på niveau 5–10, uden at tidlige niveauer er blevet sværere; slyngel og præst er stort set som før.

### 6.22 Balance af spawn-grupper og respawn-tider (v0.26)

- **Simulering:** `pnpm --filter @onlinerpg/server spawns` (`scripts/spawns.ts`) lader en figur "farme" en spawn-række i en tidsramme (trække, dræbe, hvile til 85 % liv og 60 % ressource, vente på nye monstre) og måler overlevelse, drab/min, erfaring/min og hvor stor en del af tiden der gik med kamp, hvile og venten. `MINUTES`, `LEVELS`, `GEAR`, `SEEDS`, `ROWS`, `CLASSES`, og `RESPAWN`/`JITTER` overstyrer rækkens tider.
- **Fund med 30 s overalt (før):** Askehedens tætte lejre (Rastepladsen, Gravfeltet, Knoglebakken) kom tilbage, før figuren nåede at hvile, og de fleste klasser døde inden for 8 minutter; startzonen gav 7–9 drab/min med op til 60 % ventetid, og kryptens store lejre var næsten uden pause.
- **Nye standardtider** (`defaultRespawn`, migration 18 for eksisterende rækker): startzonen 40 s, krypten 60 s, Askeheden 60 s (3 monstre) eller 90 s (4+), med 20–25 % jitter; rækker med eliter (gravhøjen, kongen, borggården) beholder fjendernes egne tider (120–420 s). Resultat: 2–5 drab/min og 250–500 XP/min i zonernes tempo, ingen dødsfald fra for hurtig tilbagekomst. De dødsfald, der er tilbage, er første træk i de tætte lejre (ridderen dør i 4 af 5 Askeheden-lejre på niveau 11 med usædvanligt udstyr) og borggården, som er gruppeindhold.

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

### 6.24 Monstre i databasen (v0.29)

- **Kode kender ingen monstre:** `MonsterKind` er nu bare en `string` (id på en række i `monsters`, migration 19), ikke en union. `MONSTERS` er et register, som `applyContent` (server) og `applyClientContent` (klient, via `/api/content`) udskifter på stedet, som NPCS og QUESTS. Stats, niveau, xp, angreb, model, størrelse, elite/sjælden, respawn og sjælden variant står i rækken; bytte og udstyr stod allerede i `loot_tables` og `monster_gear`.
- **Rene tal:** sværhedsfaktorerne (`DIFFICULTY`) og de sjældne varianters faktorer er regnet ind i rækkerne (`combat/monsterSeed.ts`), så databasen viser og styrer de rigtige værdier. Den sjældne variant er data: `rare_variant` (id) og `rare_chance` på den almindelige fjende; `baseKind`/`rareVariantOf` udledes af registret.
- **Rensning:** `sanitizeContent` renser monstre først og lader derefter quests, bytte, udstyr og spawns pege på de monstre, der findes i netop dette indhold; et slettet eller ødelagt monster tager kun sine egne rækker med sig (med advarsel). En sjælden variant, der ikke findes, kobles fra.
- **Klient:** monstre hentes sammen med NPC'er og quests, før man går ind; modeller forudindlæses derefter. Et monster klienten ikke kender (oprettet efter, den hentede indholdet) vises ikke, og siden skal opdateres. Ingen hårdkodet reservetype mere.
- **Startdata:** `DEFAULT_MONSTERS` (`monsterSeed.ts`) lægges i tabellen af `seedMissingContent` (én gang pr. række) og bruges af tests og udvikling uden database. Se `docs/CONTENT.md` for kolonner og et eksempel på et helt nyt monster med bytte og spawn.

### 6.25 Chatvinduer (v0.30)

- **Flere vinduer (op til seks):** `Chat.tsx` er nu en samling af selvstændige vinduer i stedet for ét panel med faner. Standard er de to gamle (Chat nederst til venstre, Kamp nederst til højre); `+` i titellinjen eller "Nyt vindue" i indstillingerne laver flere. Et vindue flyttes ved at trække i titellinjen, og størrelsen ændres i hjørnet nederst til højre (220–900 × 90–700 px); vinduerne holdes på skærmen, også når browseren ændrer størrelse.
- **Indstillinger (⚙ eller dobbeltklik på titellinjen):** navn (op til 24 tegn), skriftstørrelse (10–28 px), grundfarve for tale, baggrundens uigennemsigtighed (0–100 %), klokkeslæt foran linjerne, og om vinduet har et skrivefelt (mindst ét vindue skal have det). Pr. vindue vælges, hvilke slags information det viser, og hver slags kan have sin egen farve: *Zonen (sig)*, *Private beskeder*, *Gruppe*, *System*, *Skade du gør*, *Skade du tager*, *Helbredelse*, *Drab, erfaring og bytte*. Samme linje kan stå i flere vinduer.
- **Hverdag:** Enter (eller `/`) åbner skrivefeltet i det vindue, man sidst brugte (ellers det første med felt). Har man scrollet op, flyttes visningen ikke, og "▼ Nye linjer" fører ned igen. Chatten gemmer 500 linjer.
- **Lagring:** opsætningen ligger i browserens `localStorage` (`onlinerpg.chatWindows.v1`) og renses ved indlæsning (`sanitizeWindows`: ugyldige farver, størrelser og slags kasseres, og man får altid mindst ét vindue). Logikken (`chatSettings.ts`) er ren og har egne tests (`chatSettings.test.ts`).

### 6.26 Malede stile – prototyper (v0.31)

Første skridt væk fra det rene low poly-look (retning 1: maling oven på de eksisterende KayKit-modeller). To prøver kan vælges i statuspanelet ("Stil") eller med `F9`; valget gemmes i `localStorage` (`onlinerpg.graphics.style`).

- **Sådan virker det (`engine/paintStyles.ts`):** scenen tegnes til en HalfFloat-tekstur med dybde; en fuldskærms-shader tonemapper selv (ACES + sRGB som rendereren) og maler billedet. Dybden skrives videre (`gl_FragDepth`), så det, der tegnes bagefter, stadig gemmer sig bag vægge.
- **Oliemaleri:** Kuwahara-filter (radius 5) giver flader af farve med bevarede kanter; farven trækkes langs strøgretningen (vinkelret på lysstyrkens gradient), og et relief af aflange støjstriber belyses som tykke penselstrøg. Lærredsvævning, lidt mere mætning, mørke partier mod umbra og mørkere hjørner.
- **Pen og akvarel:** Kuwahara (radius 3) som vask, pigment der samler sig i kanten af vaskene, papirstruktur og pletter, farven lagt *multiplikativt* på papir (lyse partier er papiret), og blækstreger fra spring i dybden og tydelige farveskift, der tegnes svagere 40–110 m væk. Hånden ryster en smule (støj-forskydning).
- **Overlay-lag (`OVERLAY_LAYER` = 1):** navneskilte, flydende tal, faklernes skær, sol og måne males ikke men tegnes bagefter. Skær og himmellegemer er regnet i skærmfarver (`toneMapped: false`); lagt additivt i lineært lys før tonemapping blev de til store, skarpt afgrænsede skiver.
- **Pris:** ca. 150 teksturopslag pr. pixel i begge stile, plus en ekstra omgang for overlay-laget. Draw calls tælles nu for hele billedet (`info.autoReset = false`). Svage grafikkort med høj opløsning kan mærke det; mulige næste skridt er halv opløsning for filteret eller en separabel/anisotrop Kuwahara.
- **Ikke med endnu:** stilen påvirker ikke UI'et; modellerne har stadig KayKits farveflader, så de næste skridt i retning 1 er håndmalede teksturer/paletter pr. zone og en tilpasning af lys og tåge til hver stil.

### 6.27 Realistisk prøve i Lindevang (v0.32)

Retning 2 (glat, mere realistisk 3D) afprøvet uden at købe noget: alt er CC0. Vælges som "Realistisk (prøve)" i stilmenuen; da modeller og terræn skifter, indlæses siden igen (man kommer tilbage til figurvalget). Prøven gælder figurer overalt og verden i Lindevang; krypten, Askeheden og monstrene er stadig KayKit.

- **Figurer (`engine/CharacterView.ts`, `Rig`):** Quaternius' *Universal Base Characters* + *Modular Character Outfits – Fantasy* (gratisudgaverne: Superhero-krop, ranger- og bondetøj). Tøjet har intet hoved, så `scripts/realistic-assets.ts` tager hoved, hals, øjne og øjenbryn fra kroppen (trekanter vægtet til `Head`/`neck_01`) og binder dem til tøjets skelet (de deler skelet). Spillere bliver rangere, NPC'er bønder; ridder og barbar er mænd, de andre kvinder. Hår farves i materialet. Ca. 1–1,4 MB pr. figur (1024 px WebP, meshopt).
- **Animationer:** *Universal Animation Library* 1 og 2 (samme Unreal-skelet). UAL1 findes kun som FBX til Unreal; scriptet læser den med three's `FBXLoader` (ren JavaScript). Kun knoglernes drejning og hoftens position gemmes (31 klip, 1 MB). `Rig.action` oversætter spillets KayKit-navne (fx `1H_Melee_Attack_Chop` → `Sword_Regular_A`, `Spellcast_*` → `Spell_Simple_Shoot`); baglæns gang er gangen afspillet bagfra. Våben hænger på `hand_r`/`hand_l` via et mellemled (sværd fremad, stave opret); KayKits hjelme passer ikke og vises ikke.
- **Terræn (`engine/realisticWorld.ts`):** glat mesh fra samme højdegitter og diagonal som kollisionen. Pr. hjørne en blanding af græs, jord og klippe efter hældning og højde (+ pletter af bar jord); shaderen lægger Poly Havens 1K-materialer (farve, normal, ruhed) på i verdenskoordinater, i to skalaer mod gentagelse og med højdeblanding i overgangene.
- **Natur:** træer og sten fra *Stylized Nature MegaKit* på layoutets pladser (samme kollision), skaleret til de gamle træers højde; ca. 8.000 græstotter (instancing, 25–45 cm) på flade græsarealer uden for huse og mure.
- **Lys:** HDRI-himmel (Poly Haven, 1K) som `scene.environment` med styrke efter dagslyset; halvkuglelyset skrues ned tilsvarende. Ambient occlusion med three's `GTAOPass` (`engine/realisticPipeline.ts`); navneskilte, skadetal, fakkelskær, sol og måne tegnes bagefter, og scenens dybde kopieres fra GTAO, så de stadig skjules bag vægge.
- **Huse (`engine/realisticVillage.ts`):** samlet af moduler fra Quaternius' *Medieval Village MegaKit* (CC0): vægge på 2 × 3 m (puds med bindingsværk eller kampesten), vinduer med skodder, døre, hjørnestolper, tegltage med gavle og skorstene. En opskrift pr. hus (moduler i bredde og dybde, etager, materiale pr. etage, tag) bygges ved indlæsning, og hele landsbyen flettes til én mesh pr. materiale (ca. ti draw calls). Byggesættet er én fil (`village_kit.glb`, 1,5 MB med 1024 px WebP-teksturer). Møllen findes ikke i sættet og er blevet et stentårn; markedet en købmandsgård med brede vinduer.
- **Kirken:** et skib på 3 × 4 moduler, hvis vægge er strakt til 4,8 m (høje, smalle vinduer og en høj portal), med indgang i gavlen mod pladsen og et firkantet tårn i fire etager med spir bag skibet. Forsiden står hvor KayKit-kirkens gjorde, så præsterne foran beholder deres pladser; kollisionskassen (5,7 × 11,4 m, 18 m høj) er forskudt bagud med `footprint`s fjerde tal, som `pieceFootprint` nu regner med (den returnerer kassens centrum).
- **Lygtepæle:** faklerne er i denne stil en træstolpe (2,7 m) med Fantasy Props' væglygte, armen vendt mod pladsen. `createTorches` får lygtens placering og lægger en lille flamme (fakkelflammens kerne), skær og punktlys inde i lygten; selve pælene flettes med landsbyen. Lygtens metal har sin egen udgave af materialet, der kun tager 3 % af punktlysene (en linje i `lights_fragment_begin`); ellers lyser flammen, der sidder centimeter fra metallet, lygten helt hvid.
- **Småting:** tønder, kasser, sække, spande, våbenstativ, høvlebænk, træningsdukker og boden fra Quaternius' *Fantasy Props MegaKit* (kun modeller uden vertexfarver, så de kan flettes med husene), vognen og trægærdet fra *Medieval Village MegaKit*. Brønden er samlet af en lav stenkiste, to stolper og et bræddetag. De placeres på KayKit-tingenes pladser og har deres kollision.
- **Brosten:** en rund plads (radius 10,5 m) og 2,2 m brede stier fra hver husdør og nordpå gennem hegnsåbningen, med Poly Havens *cobblestone_floor_08*. Figuren beregnes i terrænshaderen ud fra verdenskoordinater (afstand til cirkel og linjestykker), så kanten er skarp uanset terrænnettet; stenene går lidt ud over kanten, og fugerne bliver til jord. Græsset spredes ikke på brostenene (samme funktion i TypeScript).
- **Kollision:** husene skaleres (0,9–1,1), så væggene står præcis på den kolliderende grundflade. Kassen står nu som mål i meter (`footprint` i `VILLAGE_MODELS`: bredde, dybde, højde med tag) for de syv huse og gælder også KayKit-stilene. Højden følger de realistiske tage, så kameraet ikke kan komme ind under dem; kasserne er lidt større end før (fx kroen 5,7 × 5,7 m mod 4,7 × 5,3), men stadig inden for KayKit-modellernes tagudhæng. NPC'erne står mindst 0,8 m fra væggene.
- **Pris:** ca. 6,6 MB modeller og 3,4 MB teksturer ekstra (hentes kun i denne stil); draw calls omtrent fordoblet (GTAO tegner scenen en ekstra gang for normaler). Ikke målt på et rigtigt grafikkort.
- **Mangler før en rigtig beslutning:** monstre (ingen gratis sæt i denne stil), hjelme og våben i samme stil, flere tøjsæt (de 10 andre er i den betalte udgave) og en himmel, der passer til HDRI-lyset.

### 6.28 Grundlag for realistiske monstre i Blender (v0.33)

Monstrene i den realistiske stil skal modelleres i Blender (lokalt, med Blender MCP) og genbruge figurernes animationer i stedet for at få nye.

- **Samme skelet, A-positur:** `scripts/blender/build_monster_base.py` bygger `art/monsters/monster_base.blend` af Quaternius' Superhero-krop (CC0) med Unreal-skelettet (65 knogler), som animationerne er lavet til, men med overarmene sænket 45° og gemt som hvilestilling. Ingen knogler ændres, tilføjes eller omdøbes. A-positur er lettere at modellere og vægte tøj, kutter og rustning i; for de bare knogler (stift bundet) betyder posituren næsten intet.
- **Hvorfor det virker:** klippene indeholder knoglernes lokale drejning (og hoftens position) og bindes efter navn. Bindingsstillingen ligger i figurens inverse bindingsmatricer og påvirker ikke afspilningen, så en A-bundet figur følger klippene, så længe knoglernes lokale akser er de samme som i skelettet.
- **Blender bevarer akserne** med standardimporten (`bone_heuristic="BLENDER"`); "Fortune" flytter knoglerne og må ikke bruges. Målt: kroppen sendt gennem Blender og tilbage deformerer præcis som originalen (0,00 mm) i Idle, Sword_Regular_A, Sprint og Death01.
- **Test:** `pnpm --filter @onlinerpg/client check-monster-rig <figur.glb>` gør to ting:
  1. Afspiller alle 31 klip på figurens skelet og det kanoniske (fra `animations.glb`) og sammenligner hver knogles drejning (tolerance 0,5°). Fanger forkerte navne, manglende knogler og ændret opbygning. Placeringen må afvige (andre proportioner) og vises kun som info.
  2. Sammenligner figurens bindingsstilling med grundfilens (`art/monsters/monster_base_bind.json`, committet). Klippene overskriver knoglernes drejning, så en ændret knogleakse (fx ny roll i Blender) ses kun på kroppen; derfor skal hver vægtet knogle vende som i grundfilen. Monstre skal altså bindes i grundfilens A-positur.
  Målt: grundfilen 0,06° / 0,09° → OK; en kopi med 0,5 rad ny roll på `lowerarm_l` → FEJL (28,6°); kroppen bundet i T-positur → FEJL (armene 45°). Testen nævner også vægtede knogler, der hviler anderledes end skelettet og ikke animeres i alle klip (Superhero-kroppens fingerspidser, 2–6°).
- **A-bundet krop:** i gennemsnit 0,1–0,2 mm fra den T-bundne original under animation; enkelte vertices med vægt på flere knogler afviger op til ca. 2 cm, fordi lineær vægtning ikke giver præcis samme form fra to bindingsstillinger. For nye monstre, der vægtes i A-positur, er det blot sådan vægtene virker, ikke en fejl.
- **Binding og eksport i ét hug:** `scripts/blender/bind_and_export.py` (kør med `blender -b <monster>.blend -P …`, i Text Editor eller via MCP). Dele med navnet `Del@knogle` (fx `Kranie@Head`) bindes stift til knoglen, andre synlige meshes blødt med automatiske vægte (højst 4 knogler pr. punkt, normaliseret); skjulte objekter og skabelonkroppen kommer ikke med. Bindingen sker i Rest Position (grundfilens A-positur), posituren nulstilles, .blend gemmes, `<navn>.glb` eksporteres ved siden af (uden Draco og animationer, alle 65 knogler), og rig-testen køres. Afprøvet med et poseret skelet: testen bestået.
- **I spillet:** `pnpm --filter @onlinerpg/client realistic-monsters` pakker hver `art/monsters/<model>.glb` (bundet til skelettet) til `public/models/realistic/monsters/` (WebP-teksturer, meshopt) og skriver listen i `src/engine/realisticMonsters.ts`; `bind_and_export.py` gør det selv, når rig-testen består. I den realistiske stil bruger monstre, hvis model er på listen, Quaternius-riggen i `CharacterView` (samme klip, angreb, død og våben i `hand_r` som figurerne); de øvrige er stadig KayKit. Opvågningen fra jorden findes kun til KayKit, så de nye monstre står bare op. Første monster: `skeleton_warrior` (Blender, 8.800 trekanter, 136 KB pakket), som også kaptajnen, kongen, ridderen og benbryderen bruger i større udgaver.
- **Filer:** grundfilen og dens testeksport genereres og committes ikke (`art/.gitignore`); kun bindingsstillingen (8 KB JSON). Selve monstrenes `.blend`-filer kan lægges i `art/monsters/`. Fremgangsmåden for et monster står øverst i `build_monster_base.py`. Eksporten pakkes senere af `realistic-assets.ts` som figurerne.

### 6.29 Skeletmagikeren i Blender (v0.34)

Andet realistiske monster, bygget helt af et script i stedet for i hånden: `scripts/blender/build_skeleton_mage.py` (kør på `monster_base.blend`; gemmer `art/monsters/skeleton_mage.blend`). Bruges af Skeletmagikeren, Nekromanten, Skyggeviser Mara og Sjælefanger Isolde.

- **Dele:** kåbe med V-hals og folder, vide ærmer, skulderkappe med guldkant, hætte, bælte med strimler; kranie med underkæbe og tænder, lysende pupiller, halshvirvler, ribben, fingerknogler (ét stykke pr. fingerled, stift til hvert led) og fødder. 9.400 trekanter, 4 materialer (knogle, stof, guld, øjenskær), 137 KB pakket.
- **Håndlavede vægte i scriptet:** alle dele får vægte, før `bind_and_export.py` kører, så det lader dem være. Kåben følger ryggen foroven; under hoften følger skørtet lårene højst 55 % og deles jævnt midt mellem benene, så det ikke rives over i skridt. Skulderkappen sidder på brystet, men følger overarmene op til 65 % ude ved skuldrene, så den hverken stritter, når armene hænger, eller gennembores, når de løftes. Ærmerne glider fra kroppen over i over- og underarm. Med `--rebind` får de Blenders automatiske vægte i stedet.
- **Faser:** `--fase 1` giver den grove form i gråt, `--preview <fil.glb>` en ubundet forhåndsvisning. Rig-testen: 0,06° → OK (31 klip).
- **Kendt:** skørtet spiler ud som en kegle ved lange skridt (ingen stofsimulering); ingen opvågning fra jorden.

### 6.30 Realistiske våben og udstyr i Blender (v0.35)

Alle 31 genstande, som udstyret bruger (`visual.model` i `items.ts`), er bygget af ét script, `scripts/blender/build_items.py`, og vises kun i den realistiske stil. KayKit-modellerne bruges stadig i de andre stile og som reserve.

- **Kørsel:** `blender -b -P packages/client/scripts/blender/build_items.py` skriver `art/items/<navn>.glb` og `items.blend`; `pnpm --filter @onlinerpg/client realistic-items` pakker dem (meshopt, WebP) til `public/models/realistic/items/` og skriver `src/engine/realisticItems.ts`. Valg: `--fase 1` (grå grov form), `--only a,b` og `--lineup F` (alle på række til skærmbilleder).
- **Mål og akser (Blender, meter):** grebet i origo; klinge og skaft langs +Z, æg, øksehoved og armbrøstbolt langs +X, skjoldets og bogens forside mod -Y. Hjelme har origo i `Head`-leddet, +Z op og front mod -Y. Sværd 0,96 m, tohåndssværd 1,43 m, stave 1,85 m, skjolde 0,45–0,97 m.
- **Klienten:** `instantiateItem(name, realistic)` henter den realistiske model, hvis navnet står i `REALISTIC_ITEM_MODELS`. Quaternius-riggen har `realisticGrip` pr. plads (akserne i hånd- og hovedknoglen, målt i spillet), så modellerne sidder uden skalering. Stave og tryllestave vippes 50° frem i hånden. Der er nu en hovedplads (`Head`); en hjelm skjuler figurens hætte (`_Head_Hood`). Monstre får ingen hjelm.
- **Materialer:** én fælles palet (stål, jern, rust, messing, træ, læder, knogle, pels, stof og glød). Rust, pels og planker veksler mellem to materialer i 3 cm-pletter eller 9 cm-striber, så de ikke ser ensfarvede ud. Ingen teksturer; 31 genstande fylder 375 KB pakket, højst ca. 2.100 trekanter (knoglestaven).
- **Kendt:** der er ingen skudanimation, så armbrøsten følger kastet (`OverhandThrow`) og peger mod jorden i hvile; tohåndsvåben svinges med én hånd som i animationerne.

### 6.31 Skeletskytten og skeletlakajen i Blender (v0.36)

De to sidste KayKit-skeletter er erstattet i den realistiske stil. Begge bygges af `scripts/blender/build_skeletons.py` (`-- --model skeleton_rogue` eller `skeleton_minion`, på `monster_base.blend`) og bindes med `bind_and_export.py` som magikeren (6.29).

- **Fælles skelet:** kranie med kæbe, tænder og lysende pupiller, halshvirvler, rygsøjle med torntappe, syv par ribben (de nederste når ikke frem), brystben, kraveben, skulderblade, bækken, overarm, to underarmsknogler, lårben, knæskal, skinneben og lægben, fingerled og tæer. Hver knogle er stift bundet til sin knogle i riggen, så intet strækkes.
- **Skytten** (Skeletskytte, Dødsskytte, Nattens Pil, Hvisken): sort-grøn hætte og maske over kæben, kort kappe med laset kant, læderkyrads med V-hals, slidser og bælte, armskinner, benviklinger, kogger med bolte og rem over brystet; grønne øjne. 11.360 trekanter, 4 materialer, 153 KB pakket.
- **Lakajen** (Skeletlakaj, Gamle Knokkel): reb om hoften, laset lændeklud foran og bagpå og en las over skulderen; orange øjne. 9.800 trekanter, 4 materialer, 111 KB pakket.
- **Tøjet** har bløde vægte (ryg, bækken og lår; kappen følger overarmene delvist). Rig-testen: 0,06° → OK (31 klip) for begge.
- **Lootglimtet** over nedlagte fjender er dæmpet til halv styrke (opacitet 0,5) og tegnes på overlay-laget, så den realistiske stils AO ikke gør det til sorte firkanter; questmærkerne over NPC'er ligeså.

### 6.32 Partikler til magi (v0.37)

Formularer har nu partikler i tre trin, i alle grafikstile. Koden er `src/engine/spellFx.ts` (`SpellEffects`).

- **Serveren** sender en ny besked til alle i zonen, `Msg.Spell` (`SpellEvent { s, a, p, d?, t? }`): `"cast"` når et cast begynder, `"stop"` når det afbrydes eller mislykkes, og `"fire"` når evnen udføres, med de ramte (fjender, makkere eller en selv). `Msg.Cast` går stadig kun til den, der kaster (castbaren).
- **Forberedelse:** partikler suges i en hvirvel ind mod højre hånd, og en ring drejer om fødderne. Strømmen og kuglen i hånden vokser, jo nærmere castet er færdigt. Ses også hos andre spillere.
- **Affyring:** glimt og gnister fra hånden mod målet. Magiske projektiler (også skeletmagikernes skyggebolte) slippes fra hånden og trækker et spor. Formularer om en selv, der rammer alle omkring (fx frostbølge), sender en ring ud langs jorden med evnens radius.
- **Træf:** fjender får et glimt, gnister der springer ud og falder, og lidt glød; venner (og en selv) får en ring ved fødderne og lys, der stiger op i knap et sekund. Med projektil kommer træfferen, når projektilet når frem.
- **Magiens art** bestemmer farven: ild, frost, arkansk, hellig, natur og skygge. Den følger af projektilet, en lille liste (`ELEMENT_OVERRIDE`) eller klassen (magiker: arkansk, præst og paladin: hellig). Våbenslag og knive giver ingen partikler.
- **Teknik:** én pulje på højst 4.000 punkter (`THREE.Points`, egen shader, additiv blanding) på overlay-laget, så AO ikke rammer dem, og de skjules bag vægge.
- **Kendt:** monstrene har ingen casttid, så de viser kun affyring og træf.

### 6.33 Menneskemonstre: Landstryger og Landstrygerske (v0.38)

To grundmodeller for mennesker, som fremtidige menneskefjender kan bygge videre på: `vagabond` ("Landstryger", modellen `human_male`) og `vagabond_woman` ("Landstrygerske", `human_female`).

- **Spil:** level 10, fraktionen "De fredløse" (`fredlose`, start -1000; Lindevang har den som fjende, så drab giver anseelse i landsbyen). De vandrer i udkanten af Lindevang i fire spawn-rækker (`VAGABOND_SPAWNS` i `world/spawns.ts`), lige uden for den flade plads: én ad gangen pr. række, mand eller kvinde, og de går op til 12 m fra deres plads (`roam`). Aggroradius 7 m, så man kan gå uden om dem.
- **Klasse ved fødslen:** `MonsterDef.classes` er de klasser monstret kan fødes som. Serveren trækker én i `spawnMonster` og gemmer den i `MonsterState.cls`. Klassen bestemmer:
  - angrebet (`MONSTER_CLASS_ATTACK` / `classedMonster` i `combat/monsters.ts`): ridder og barbar slår, skytten skyder med armbrøst, magikeren kaster ild, præsten kaster helligt lys;
  - udstyret (`CLASS_GEAR` i `items/loot.ts`, level 8–10-genstande), som også kan falde.
- **Database:** migration 20 tilføjer `classes` (jsonb) og `roam` til `monsters`. Projektilerne `fire` og `holy` kommer kun fra klasserne; tabellen tillader stadig kun `bolt` og `shadow`.
- **Klient:** navnet viser klassen, fx "Landstryger (Ridder)". Uden en realistisk model (de andre stile, og indtil Blender-modellen er pakket) vises monstret som klassens KayKit-figur med figurernes animationer.
- **Blender:** `scripts/blender/build_humans.py -- --model human_male|human_female` tager Quaternius' bonde-dele (CC0) og stiller dem i grundfilens A-positur på det fælles skelet, så de kan bindes med `bind_and_export.py`. Delene beholder Quaternius' egne vægte (samme skelet), så `bind_and_export.py` springer dem over (brug ikke `--rebind`: de automatiske vægte fejler på de tynde tøjlag).
- **Fase 2 (detaljer og materialer):** decimering pr. del (øjne og øjenbryn røres ikke), ens materialer slås sammen (hår og skæg), tøjet farves slidt (`WORN_TINT`, eksporteres som baseColorFactor), og hver figur får en rejsekappe (fra skuldrene til knæene, krave om halsen; vægte kopieret fra de nærmeste kropspunkter og forneden mest bækkenet) og en læderpung ved hoften (stift på `pelvis`). Kappe og pung bruger bondetøjets materiale: scriptet finder et roligt felt i teksturen med den ønskede farve og lægger UV'erne der, så der ikke kommer nye materialer. Resultat: `human_male` 12.664 trekanter (800 KB), `human_female` 14.999 (740 KB). Materialerne er 5 og 4 (tøj, hud, hår, øjne; manden har to hudteksturer); det kræver et teksturatlas at komme ned på 3.
- **Kendt:** monstre viser ingen hjelm i den realistiske stil (som skeletterne), så ridderens hjelm ses kun i de andre stile.

### 6.34 Krypten bygget om (v0.39, fase 1: grundrids)

Krypten er tegnet om med inspiration fra klassiske MMORPG-krypter: gravhøjen med stående sten og gravnicher (som Muire Tomb i Dark Age of Camelot) og det dybe, uhyggelige nekromantgravanlæg med celler og en kule, man kan springe ned i (som Befallen i EverQuest). Rummene og navnene er vores egne.

- **Tre niveauer** (`cryptHeight` i `world/crypt.ts`, højdefelt med 2 m mellem punkterne): *Forkammeret* (indgang og genopstandelse, højde 0), en rampe ned til selve anlægget (-3) og bunden af *Kulen* (-8), som nås ad en 6 m bred rampe langs vestsiden eller ved at springe ned fra gangbroen. Navigationen ser kanten som stejl, så monstre i dybet går ad rampen.
- **Rummene:** *Stenkredsen* (forhal med otte stående sten og en offersten), *Nischegangene* (smalle gange med gravnicher og en lille sløjfe), *Benhuset* (vægge af knogler), *Nekromantens kapel* (alter og ritualkreds), *Fangekælderen* (celler med gitre, to står åbne), *Kulen*, den store *Sarkofaghal* og *Kongens gravhøj* (ottekantet, båre på et podie). Porten til kongen og indgangen ligger, hvor de lå, så portene i databasen passer.
- **`part` på blokke:** `Prop`-blokke kan sige, hvad de forestiller (`niche`, `bones`, `standing_stone`, `sarcophagus`, `bars`, `parapet` ...). Kollisionen er stadig kun kasserne; Blender-modellen bruger mærkerne.
- **Blender:** `pnpm --filter @onlinerpg/client crypt-layout` skriver layoutet og højdefeltet til `art/crypt/crypt_layout.json`, og `scripts/blender/build_crypt.py` bygger krypten ud fra den (fase 1: gulv og klodser farvet efter `part`; skærmbilleder med Cycles, som også kører uden grafikkort). Modellen passer derfor altid til kollisionen.
- **Database:** migration 21 slår de gamle kryptlejre fra og flytter kongen; de nye lejre lægges af `seedMissingContent`.
- **Fase 2 (detaljer og materialer):** `build_crypt.py` (standard `--fase 2`) bygger alt som få samlede meshes i verdenskoordinater med kasseprojicerede UV'er i meter, så teksturen ligger ens på skrå og lige mure. Materialer: fire Poly Haven-teksturer (CC0, `art/crypt/textures`) til mur, gulv, mosbegroet sten og rustent jern samt ensfarvede knogler, stof, guld og glød.
  - En flodfyldning fra indgangen (0,5 m-celler, murene spærrer) afgør, hvad der er *indenfor*. Kun den side af en mur, der vender ind mod et rum, får sokkel, gesims, piller og flettebånd (to snoede stenbånd). Gulvet lægges kun indenfor, og lukkede huller mellem dobbelte mure får låg i murhøjde, så klippen mellem gangene står massiv.
  - Nichemure er trukket ind og har tre rækker gravnicher med kranier og knogler; benhusets vægge har tre rækker kranier med stablede knogler imellem. Søjler har fod, ottekantet skaft og kapitæl; sarkofager har låg med rygning (den store med guldbånd og en liggende skikkelse). Stående sten er støjforskudte, skrænterne ned i Kulen har stenbrokker, og der ligger knogler spredt på gulvet.
  - Ca. 144.000 trekanter. Fakkelfødderne er med i modellen, men flammerne tegner spillet selv. Nærbilleder: `-- --render F [--views hallen,kulen]`.
- **Fase 3 (eksport og pakning):** `build_crypt.py -- --export` skriver `art/crypt/crypt.glb` (ca. 23 MB, ikke i git), og `pnpm --filter @onlinerpg/client realistic-crypt` (`scripts/realistic-crypt.ts`) pakker den til `public/models/realistic/crypt.glb` med meshopt og WebP (højst 1024 px): ca. 4,4 MB, 21 tegnekald, 12 teksturer. glTF-eksporten vender Blenders akser tilbage, så modellen ligger direkte i spillets koordinater uden flytning; den er tjekket mod kollisionskasserne i three.js. UV'erne er i meter og kan derfor ikke kvantiseres.
- **Fase 4 (i spillet):** i stilen "Realistisk (prøve)" viser krypten modellen (`createRealisticCrypt` i `src/engine/realisticCrypt.ts`, indlæst med `loadRealisticCrypt`) i stedet for terrænet og de grå klodser; andre `Prop`-slags tegnes stadig af `createProps`. Fakkelfødderne er i modellen, så `createTorches(..., { stands: false })` tegner kun flammer, skær og lys. Modellen modtager skygger, men kaster ingen (stor og statisk). Kollisionen er uændret. De andre stile viser klodserne som før.
- **Ændringer i krypten:** ret `world/crypt.ts`, og kør så `crypt-layout`, `build_crypt.py -- --export` og `realistic-crypt`; ellers passer modellen ikke længere til kollisionen.
- **Vægfakler (fase 1 og 2):** `mountOnWalls` i `world/crypt.ts` flytter hver fakkel med en mur, niche eller benvæg inden for 3,5 m hen på murens forside (mindst 0,7 m fra enderne, aldrig på en side, der er dækket af en anden mur) og sætter `mount: "wall"` og `rotY` ud fra muren. Målene står i `WALL_TORCH` (`world/layout.ts`), som også skrives til layout-JSON'en. 35 fakler hænger nu på væggene; de tre fyrfade (podiet og Kulen) står stadig frit. Hallen har fire ekstra fakler.
  - Blender: jernophæng (plade med spidser, arm, stiver og krave), trætskaft med Poly Haven-teksturen `medieval_wood` (CC0), beghoved med jernbånd og glød på tændte fakler, og sod på muren over faklen (genereret `textures/soot.png`, blandet gennemsigtighed).
  - I spillet tegner `createRealisticFlame` (`src/engine/torchFlame.ts`) flammen af tre additive sprites (rød, orange, gul kerne) med en procedural dråbetekstur, der flakker og svajer hver for sig, og syv gløder, der stiger op. De andre stile får en enkel vægfakkel af `createTorches`.
- **Dør til kongens hal:** portene er teleportringe, så hallen var åben bagfra fra resten af anlægget. En dør (`door`, to fløje af planker med jernbånd og ringhåndtag) lukker den nu, og testen "kongen kan kun nås gennem porten" holder igen.

### 6.35 Lag og hak i krypten (v0.39)

Krypten hakkede, fordi serveren brugte for lang tid pr. tik. En måling med en spiller ved hver lejr gav i krypten 7,3 ms i gennemsnit pr. tik (p99 27,5 ms, højst 38 ms) mod 1,0 ms i Lindevang. Serveren kører med 60 tik i sekundet, så krypten kom over budgettet på 16,7 ms, og klientens forudsigelse blev rettet tilbage.

- **Årsag:** de lange, snoede gange fik A* (`NavGrid.findPath`) til at ramme loftet på 6.000 udvidelser. En mislykket søgning gav `null`, og monstret søgte forfra hvert eneste tik (2.545 søgninger og 13,5 s i målingen). Søgningen var desuden langsom, fordi den brugte `Map` og `Set`.
- **Rettelse:** `MonsterEntity` gemmer en mislykket søgning som en tom vej, så den først prøves igen ved næste opdatering (hvert sekund). A* bruger nu genbrugte typede tabeller med et generationstal i stedet for `Map`/`Set`, og loftet er hævet til 20.000. Bagefter: 0,92 ms i gennemsnit og p99 3,6 ms i krypten (234 søgninger, 151 ms). En test sikrer, at vejen fra benhuset til bunden af Kulen findes på under 200 ms.
- Kameraet blev også målt (kuglekastet i smalle gange) og hopper ikke mere end i Lindevang.

### 6.36 Fakkelflammen og lyset (v0.39)

- **Mørkt rektangel om flammen:** den realistiske stil tegner ambient occlusion (GTAO) ud fra scenens dybde og normaler, og her talte flammens billeder (sprites) med som massive firkanter. Det gav et mørkt, trappeformet rektangel bag hver flamme. Flammelagene og gløderne ligger nu i `OVERLAY_LAYER` ligesom glorien og tegnes efter AO.
- **Lyset på muren:** vægfaklens punktlys sidder nu 0,9 m ude fra muren og har 55 % af en fritstående fakkels styrke (`power` pr. flamme), og glorien er mindre. Stenene lige bag faklen brænder ikke længere ud, og lyset falder i stedet ud i rummet. Flammen er 1,5 gange større end før.

### 6.37 Tooltips på handlingslinjen (v0.39)

Evnerne på handlingslinjen viste en almindelig browsertekst (`title`) med en flad sætning. De bruger nu samme tooltip som genstandene (`.item-tooltip`): navn, en grå linje med slags evne, specialisering og niveau, grønne tal for skade eller helbred, ressourcepris (rød, hvis man ikke har råd), casttid, rækkevidde, område, nedkøling, statuseffekter med varighed og beskrivelsen i kursiv. Nederst står en lille vejledning (klik, højreklik, træk).

- `AbilityTooltip` og `TooltipBox` i `ui/Hud.tsx`. Tooltippen følger musen og sidder *over* den, fordi linjen er nederst, og tegnes med en portal i `document.body`, så `position: fixed` regnes fra skærmen og ikke fra linjens panel.
- Drik, Taske og Figur har fået samme udseende med navn og en kort tekst.
- Tooltippen skjules, mens højreklik-menuen er åben, og når man begynder at trække en evne.

### 6.38 Tohåndsvåben, skydevåben og auto-angreb (v0.40)

- **Våbentyper** (`items/weapons.ts`): hver våbenmodel er `melee` (nærkamp), `ranged` (buer og armbrøster) eller `focus` (stave og tryllestave). Et våben har en hastighed (sekunder mellem slag) og en rækkevidde (nærkamp: 4 m, spyd 5,5 m, lanse 6 m; skydevåben: største skudafstand, armbrøst 18 m, bue 24 m). Tabellen er pr. `visual.model`, så alle eksisterende våben har en type uden at ændre genstandene.
- **Nye tohåndsvåben:** jagtbue, askelangbue og dysterbue (Skygge), spyd og tempelriddernes lanse (Ridder), dobbeltøkse og plyndrerens dobbeltøkse (Barbar). Tohåndsvåben tager det i venstre hånd af (det gjorde de allerede) og kan ikke bæres sammen med skjold eller kniv. De falder fra menneskemonstrene (`CLASS_GEAR`), ikke fra de eksisterende databasetabeller, som kun fyldes ved første opstart.
- **Auto-angreb:** tast R (eller en nærkampsevne på en fjende) slår det til mod målet; `PlayerState.auto` er målets id. Serveren slår med våbnets hastighed (`tickAutoAttack` i `ZoneWorld`), når målet er inden for rækkevidde. Uden våben slås der med næverne (×0,75 skade, 2 s); stave har intet auto-angreb. Skaden er `AUTO_ATTACK_BASE` (4–6) gange våbnets hastighed (langsomme våben slår hårdere pr. slag, så skaden pr. sekund er ens), niveau, kraft og styrke; en barbar får 3 raseri pr. slag.
- **Evne før auto-angreb:** en evne på en fjende tager auto-angrebets plads (næste slag venter et helt våbenslag), og så længe man caster, slår auto-angrebet ikke. Auto-angrebet følger målet: et nyt fjendtligt mål overtager det, intet mål slår det fra, en makker som mål lader det køre. Det stopper, når målet dør, man selv dør, eller man tager et våben på, der ikke kan slå.
- **Skydevåben kun på afstand:** et skydevåben skyder ikke på mål tættere end `MIN_RANGED_DISTANCE` (4 m; man får besked højst hvert tredje sekund), og nærkampsevner afvises med et skydevåben i hånden ("weapon"). Skift til en kniv eller tag det af.
- **Skytter skifter til nærkamp:** et monster med `projectile: "bolt"` (armbrøst eller bue) putter våbnet væk, når en spiller kommer tættere end 4 m, og slår med hænderne (×0,75 skade) eller en kniv i den anden hånd, hvis den har en. Skiftet tager 0,8 s, og de skifter først tilbage, når spilleren er længere væk end 6 m. Kraften fra det skydevåben, der er puttet væk, tæller ikke med. Slagene sendes med `CombatEvent.m`, og klienten viser dem som næve- eller knivslag uden projektil; `MonsterState.mainHand` er tom, så figuren står uden våben. Skeletskytter og menneskeskytter kan få en kniv i venstre hånd.
- **Klient:** ⚔ på målrammen, "R auto-angreb" i hjælpen, tooltip med våbentype, hastighed og rækkevidde, og animation og projektil for auto-angreb. De nye våben har Blender-modeller i den realistiske stil (`2h_bow`, `2h_spear`, `2h_lance`, `2h_double_axe`, bygget af `build_items.py`, ca. 1.000–1.700 trekanter hver, samme greb som de andre tohåndsvåben). De andre stile viser en lignende KayKit-model (`KAYKIT_STAND_IN`). Pakkescriptet `realistic-items.ts` kender de fire navne i `KUN_REALISTISK`, fordi de ikke har en KayKit-fil af samme navn.

### 6.39 Bærechance i stedet for dropchance (v0.41)

Det, et monster har i hænderne, falder nu altid. I stedet for at rulle udstyret ved døden rulles det ved fødslen (`rollMonsterGear`):
- **Tilfældig plads (slot-chance < 1):** bæres med `min(slot-chance, GEAR_CARRY_CHANCE[sjældenhed] × dropBoost)`. Almindeligt 25 %, usædvanligt 8 %, sjældent 2,5 %, episk 0,8 %. Det bårne falder altid (`carriedGearDrops`).
- **Fast plads (chance 1: bossernes kendetegn, skytternes våben, klassernes hovedvåben):** altid fyldt, så monsteret ligner sig selv, og her gælder stadig `GEAR_DROP_CHANCE` × `dropBoost` ved døden. De sjældne varianters ×1,8-chancer (`richer`) kan runde op til 1 og bliver dermed faste.
- Det, man ser i hånden, falder derfor altid, undtagen på fast udstyr af usædvanlig eller bedre kvalitet. Det samlede dropniveau for sjældent udstyr er omtrent som før.

### 6.40 De fire huse og verdenstilstanden (v0.42, trin 1–2)

Et globalt lag oven på fraktionerne: **Drageordenen, Vampyrfyrstens kult, Lysets kamp og Tyvenes lav** (`shared/src/houses.ts`). Krigen mellem dem er evig.

- **Verdenstilstand (`WorldState`):** husenes indbyrdes forhold (−100…+100, alle fjender fra start, se `START_RELATIONS`), husenes styrke (10…90, flyttes lidt af drab) og tællere: quests løst, skade givet, healing modtaget og drab pr. hus. Krigsfasen (`warPhase`) udledes af forholdene. `WorldService` (server) tæller via `worldTally()` (quest, drab, og skade/healing ud fra kampbeskeder fra spillere) og gemmer hvert 30. s og ved nedlukning.
- **Sessioner:** tilstanden hører til en session (`world_sessions` og `world_state`, migration 22). Ved serverstart vælger `WORLD_SESSION` mellem `continue` (standard: den seneste, ellers oprettes den første), `new` og et sessionsnummer. Figurer, udstyr og husomdømme hører ikke til en session og nulstilles aldrig af en ny. Sessionen er forberedt til AI-skabt indhold senere (trin 5).
- **Fraktion → hus:** `HOUSE_OF_FACTION` (krypten → Vampyrkulten, Askefyrstens horde → Drageordenen, Hedevogterne → Lysets kamp, de fredløse → Tyvenes lav).
- **Spilleren:** ét hus ad gangen (`HouseData.house`) og et omdømme hos alle fire (−2000…+2000, samme niveaunavne som fraktionerne, gemt i `characters.house`). Drab på et hus' folk forringer omdømmet hos huset og forbedrer det hos dets nuværende fjender (`houseKillHits`). Husets udsending i Lindevang (`HOUSE_ENVOYS`: Ser Vigdis, Mortimer, Serafine, Snerle) tager imod: første valg er gratis, et skifte koster `houseSwitchCost` guld og 200 omdømme hos det gamle hus, og man kan forlade huset gratis. Hvert hus har en quest, der giver +150 omdømme (`rewards.houses`).
- **Klient:** "Husene" i karaktervinduet (hus, omdømme, krigsfase, styrke og forhold). Oversigten sendes ved login, ved ændringer og hvert 15. s, hvis verdenen har ændret sig.
- **Ikke med endnu:** deterministisk spilmester (trin 3), indhold fra en kilde (4) og AI-spilmesteren (5). Huset har endnu ingen fordele ud over omdømme, quests og visning.

### 6.41 AI-spilmesteren (v0.43)

Spilmesteren (`server/src/game/GameMaster.ts`) kalder Claude Code CLI'en (abonnementet, ingen API-nøgle) og anvender svaret på verdenen.

- **Timer:** hvert `GM_INTERVAL_MINUTES` (standard 30) minut, men kun når der er spillere online. `GM_ENABLED=false` slår timeren fra. Mindst 60 s mellem to kald, og aldrig to samtidigt. Findes kommandoen ikke (ENOENT), slås timeren fra. `GM_COMMAND` og `GM_MODEL` kan ændre kommando og model.
- **/ai:** i chatten udløser et kald med det samme. Kun konti i `GM_ADMINS` (standard `raspal`); alle andre får "Ukendt kommando".
- **Kaldet:** prompten (på stdin) indeholder kun tal, id'er og kataloget over eksisterende monstre, genstande, NPC'er og pladser, aldrig spillernavne eller chat. CLI'en køres uden værktøjer, i en tom midlertidig mappe og med et minimalt miljø (ikke `DATABASE_URL`; kun `ANTHROPIC_*`/`CLAUDE_*` og det, der skal til for at logge ind).
- **Svaret** er et JSON-objekt, som `buildGmBatch` (`shared/src/generated.ts`) renser og begrænser: højst 3 nyheder, 3 forholdsændringer (±10), 3 genstande, 2 monstre og 2 quests pr. kald. AI'en vælger ikke tal frit: et monster bygges af en skabelon (eksisterende monster), et niveau (1–14), en styrkefaktor (0,7–1,4) og en størrelse; en genstand af en base (slot, klasse og udseende) og et niveau og en sjældenhed, og stats skaleres ned til budgettet `itemBudget`. Bytte, udstyr og quest-belønninger har lofter. Alt tjekkes igen mod det eksisterende indhold (`crossCheck`). Ugyldigt fjernes med en advarsel; et ugyldigt svar ændrer intet.
- **Persistens og sessioner:** hvert kald gemmes i `gm_runs` (migration 23) med sessionens id; alle nye id'er begynder med `gm<session>_`. Ved start lægges genstande fra alle sessioner ind (så ingen figur mister noget), mens monstre, bytte, quests og pladser kun kommer fra den valgte session.
- **Live:** nyheder går til chatten hos alle og til verdensdagbogen (vises i "Husene"), nye pladser fyldes straks i zonerne (`ZoneWorld.addSpawns`), og klienterne får nyt indhold (`Msg.Generated`; genstande er en del af `/api/content`).
- **Drift:** CLI'en skal være installeret og logget ind på den maskine, serveren kører på (i Docker: i billedet, med loginmappen som volumen). Kaldene bruger abonnementet, så hold intervallet langt.

_Rettelse til 6.41:_ kvitteringen efter `/ai` gentager ikke nyhederne (`Nyt: …`), fordi de allerede er sendt til alle som 📜-linjer.

### 6.42 Spilmesterskærmen (tasten G)

Kun konti i `GM_ADMINS` (standard `raspal`) kan åbne den; `isGmAdmin` bruges både her og til `/ai`.

- Klienten sender `Msg.GmReportRequest` ved G; serveren svarer kun GM-konti med `Msg.GmReport` (`GmReport` i `shared/src/gmReport.ts`). For andre sker der intet, og skærmen åbnes først, når svaret kommer. Mens skærmen er åben, hentes rapporten igen hvert 10. sekund.
- Skærmen har eget billede over hele spillet (`ui/GmScreen.tsx`, Esc eller G lukker): kort over zonen med lejrene (grå), skabte monstre (røde, nummererede) og spilleren (blå); kaldene (nyheder, forhold, monstre, genstande, quests); hele verdensdagbogen; husenes styrke og forhold; og nedtælling til næste automatiske kald.
- Stednavne (`placeName`) beregnes ud fra zonens nærmeste lejr: "ved Gravhøjen" eller "14 m nordvest for Vestlejren". I verden er +z nord og +x øst.
- Kvitteringen efter `/ai` nævner nu stedet ("Nyt monster: … – Lindevang: …"), og nyhederne gentages ikke dér, fordi alle allerede har fået dem som 📜-linjer.
- `GameMaster.report()` bygger rapporten ud fra den aktive sessions gemte kald (`gm_runs`); ingen ny migration.

### 6.43 Spilmesterens bibel og hukommelse

- **Bibel:** `packages/server/gm/*.md` (på dansk: verden og tone, de fire huse, regler for tempo og historier, eksempler). Serveren læser alle `.md`-filer i alfabetisk rækkefølge ved hvert kald (`game/gmBible.ts`, højst 40.000 tegn) og lægger dem efter de faste grundregler i systemprompten. Mappen kan peges om med `GM_BIBLE_DIR`. I Docker er den monteret som `/app/gm` (skrivebeskyttet), så en rettelse virker efter `git pull`, uden ny build. Mangler mappen, kører spilmesteren med grundreglerne alene. Skemaet (`SCHEMA_TEXT`) bliver i koden, fordi det hører sammen med valideringen.
- **Hukommelse:** `WorldState.notes` er spilmesterens egen huskeliste (højst 6 noter à 240 tegn). Gemmes sammen med verdenstilstanden (jsonb, ingen ny migration; gamle rækker får en tom liste). I svaret erstatter feltet `notes` hele listen; udelades det, beholdes den. Prompten indeholder `memory.notes` og `memory.recentCalls` (de 8 seneste kald i sessionen: nyheder, forholdsskift og hvad der blev skabt, med minutter siden), så spilmesteren kan varsle noget i ét kald og føre det ud i et senere.
- G-skærmen viser huskelisten, og kaldene markerer, når den er opdateret.
- Spilmesteren må skabe nye NPC'er og steder og ændre eksisterende ting uden godkendelse; det kræver nye handlingstyper med loft og validering og er endnu ikke bygget (se 6.44 for begivenheder, som er den første).

### 6.44 Begivenheder med varighed

En begivenhed er noget, spilmesteren sætter i gang i 10-120 minutter (`shared/src/events.ts`, `WorldEvent` / `ActiveEvent`). Svarfeltet er `events` (højst 1 pr. kald, højst 2 kørende ad gangen).

- **Indhold:** navn, beskrivelse, `startNews`/`endNews`, sted (`near` = en eksisterende spawn-række; bølgen står 5 m uden for dens radius), en valgfri **bølge** (1-6 af et almindeligt monster, hverken elite eller sjældent; genopstår efter 60 s) og valgfri bonus på erfaring og guld (hver højst +50 %, i alt højst +75 % i en zone).
- **Forløb:** `WorldService.startEvent` skriver starten i dagbogen og gemmer begivenheden i `WorldState.events` (jsonb, ingen ny migration). `tick()` kører hvert 30. sekund sammen med gemningen og afslutter dem, hvis tid er gået: slutteksten kommer i dagbogen og `gmBus` melder `onGmEventEnded`, så hver zone fjerner bølgen (`ZoneWorld.removeSpawns`; de levende forsvinder, lig bliver liggende) og siger det til spillerne. Efter en genstart sætter hver zone bølgerne ud for de begivenheder, der stadig kører (`startEventWave`); er et monster ikke registreret, springes bølgen over.
- **Effekt:** `worldTally().modifiers(zone)` giver faktorer, som `ZoneWorld` ganger på drabs-erfaring (enkelt og gruppe) og guld. Quest-erfaring påvirkes ikke.
- **Spillerne** ser en panel "Begivenhed" (`ui/Events.tsx`) i højre side med navn, zone, tid tilbage og bonus; `WorldSummary.events` har ikke stedets koordinater. **GM-skærmen** viser begivenhederne, deres sted og bølge og en orange ring på kortet.
- Spilmesteren ser `world.activeEvents` og tidligere `startedEvents` i prompten; bibelen har fået `05-begivenheder.md`.

### 6.45 Kompas

Et kompas er altid synligt øverst i midten (`ui/Compass.tsx`, ren logik i `shared/src/compass.ts`). Det viser et bånd på ±100° med hjørnerne (N, NØ, Ø, SØ, S, SV, V, NV), retningen i grader og zonens navn. Steder i zonen, som spilmesteren har skabt (`WorldSummary.places`, se 6.47), vises som ⚑ med navn og afstand.

- **Retninger følger spillets egne navne:** nord er +z og øst er +x (Nordlejren ligger ved +z, Østlejren ved +x, som i alle quest-tekster). Peilingen regnes fra nord mod øst. Kameraets `yaw` er peilingen (0 = nord).
- **Verden er højrehåndet** (Three.js, y op): vender man mod nord (+z), ligger øst (+x) på venstre hånd. Kompasbåndet viser derfor Ø til venstre for N, når man ser mod nord. Det passer med stedernes navne, men er spejlvendt i forhold til et almindeligt kort. Vil man have et ægte kompas, skal enten nord/syd eller øst/vest byttes i alle navne og quest-tekster (kræver en migration af quest-teksterne); testen i `compass.test.ts` fastlægger den nuværende regel.
- Begivenheder og nyskabte monstre vises ikke på kompasset (de er kun for GM-skærmen), så spillerne skal selv finde dem ud fra teksterne.

### 6.46 Fraktionskrig mellem monstre

Monstre fra fraktioner, der hører til huse i krig (forhold under `HOSTILE_BELOW` = -50, `factionsAtWar` i `houses.ts`), angriber hinanden, når de ser hinanden.

- `MonsterEntity.foe` er en fjende blandt monstre; den bruges kun, mens monstret er `idle` (ingen spiller involveret). Monstret ser sig om hvert 0,6.-1. sekund (`foeFor`: nærmeste fjendtlige, levende monster inden for dets syn, mindst 12 m, med frit udsyn). Et slag (`ZoneWorld.monsterStrike`) bruger monstrets egne angrebstal og sendes som en almindelig kampbesked, så klienten viser slag, projektiler og tal som ellers.
- Det slåede monster (`takeHit`) slår tilbage, og naboer af dets fraktion inden for dets sociale radius tager angriberen som fjende. Går en spiller ind i kampen, har spilleren forrang (`goChase` nulstiller `foe`). Dør et monster, får ingen spiller erfaring eller bytte; liget og genopstandelsen behandles som ellers.
- Husene i fred (forholdet over -50) giver ingen kamp. Fraktioner uden hus (Lindevangs borgere, Hedevogterne) kæmper ikke.
- **Igangsættelse:** spilmesteren ser `world.factionsAtWar` og hver lejrs fraktioner (`catalog.spawns[].factions`). En begivenhed med en bølge fra en fjendtlig fraktion nær en lejr starter en kamp, og kvitteringen melder "Kamp ventes: X mod Y". Bibelen har `06-fraktionskrig.md`.


### 6.47 Steder, personer og justeringer fra spilmesteren

- **Steder** (`shared/src/places.ts`): lejr, ruin, helligsted, lund, tårn eller vadested med navn og beskrivelse. Højst 2 pr. kald og 12 i alt. De ligger lidt uden for deres anker (`near`: en lejr, et eksisterende sted eller et nyt fra samme svar) og mindst 8 m fra andre steder. Klienten (`src/places.ts`) tegner en stenbunke, en flamme og et skilt, og kompasset viser dem. Serveren sender dem i `ClientContent.places` og i `WorldSummary.places`.
- **Personer:** højst 2 pr. kald og 10 i alt. Gyldig klassemodel, navn (højst 24 tegn), hilsen, udstyr efter plads, faktion (`lindevang|hedevogterne|fredlose`) og en lille butik (højst 6 almindelige eller usædvanlige varer). Id er `gm<session>_n_<nøgle>`. En ny quest kan bruge personens nøgle som `giver` i samme svar.
- **Justeringer** (`shared/src/tweaks.ts`): `hp`, `damage`, `xp`, `aggro` på et monster (0,7-1,5, for elite og sjældne 0,85-1,25) eller `title` og `greeting` på en NPC. Højst 3 pr. kald. Faktorerne regnes altid fra de ORIGINALE værdier (`baseMonsters`/`baseNpcs`), så de ikke lægges oven på hinanden; faktor 1 giver originalen tilbage. De erstatter `MONSTERS[id]`/`NPCS[id]`, og klienten får dem via den almindelige indholdsliste. Monstre skalerer stadig ikke med spillerens niveau.
- Alt gemmes i `gm_runs` som en del af `GmBatch` (ingen ny migration) og genindlæses ved start (`loadGeneratedContent`, derefter `applyTweaks`). G-skærmen viser steder (⚑) og personer (grønne prikker) på kortet, en liste over skabelser og 🔧 ved justeringer. Bibelen har `07-steder-npcer-og-justeringer.md`.
- Tests: `shared/src/generated.test.ts` (ankre, grænser, quest-giver, justeringer uden stakning).

### 6.48 Spillerindblik, fortællebuer og sikkerhed for spilmesteren

- **Spillerindblik:** zonerne melder hver spillers zone, niveau og plads (`PlayerSpot`, aldrig navn) til `gmBus`. Prompten har `players`: antal pr. zone med gennemsnitsniveau, niveauer i bånd à fire, hvor mange der står inden for 40 m af spilmesterens steder og begivenheder, og siden sidste kald hvor spillerne er døde (stednavn) og hvilke quests der er klaret. Dødsfald og quests tælles i `WorldService` (`death`, `quest(id)`; kun i hukommelsen) og nulstilles, når spilmesteren har set dem. G-skærmen viser de samme tal, uden dødsfald og quests.
- **Noter med type og udløb** (`shared/src/story.ts`): `WorldNote {text, kind, until?}` med typerne plan, tråd, løfte og hemmelighed; højst 8, `days` 1-14. En ren tekst er en tråd, og gamle gemte noter (tekster) læses uden migration. Udløbne noter fjernes før hvert kald; et overskredet løfte bliver liggende og står som `overdue`.
- **Fortællebuer:** `StoryArc` med 2-6 kapitler, højst 3 kørende og de 3 seneste afsluttede gemt i `WorldState.arcs` (jsonb, ingen migration). En ny bue starter i kapitel 1; en eksisterende rykker højst ét kapitel frem pr. kald og aldrig tilbage; en afsluttet bue ændres ikke. Prompten har `memory.arcs`; hver ændring skrives i verdensdagbogen og kvitteringen. Bibelen: `08-hukommelse-buer-og-spillere.md`.
- **Døgnloft:** højst `GM_DAILY_CAP` = 24 ting (monstre, steder, NPC'er, quests, genstande, begivenheder, justeringer) pr. døgn, talt fra `gm_runs`. Over loftet droppes det skabte i svaret (nyheder, forhold, noter og buer bliver). Prompten har `limits`.
- **Fortryd:** G-skærmen har ↶ ved hvert kald (`Msg.GmCommand` {undo, run-id}, kun GM-konti). `GameMaster.undo` tager kaldets spawnrækker, NPC'er og steder ud (`unregisterGenerated`), stopper dets begivenheder, regner justeringerne om ud fra de øvrige kald, markerer kaldet `undone` i `gm_runs.content` (ingen migration) og får zonerne til at fjerne monstrene og sende indholdet igen. Genstande, quests og monstertyper bliver i hukommelsen (spillere kan have dem) og forsvinder ved næste start, hvor `loadGeneratedContent` springer fortrudte kald over. Fortrudte kald tæller ikke med i loftet.
- **Slet noter og buer:** ✕ på G-skærmen (`GmCommand` note/arc).
- Tests: `story.test.ts` og nye i `gameMaster.test.ts`.

### 6.49 Butiksjusteringer og sande rygter

- `NpcTweak` kan nu også have `priceFactor` (0,8-1,25), `addItems` og `removeItems` (højst 3 af hver) for NPC'er med butik. Prisfaktoren er et felt på `NpcDef` (`priceFactor`; `sanitizeNpc` lader det passere) og ganges på købsprisen både på serveren (`applyShopAction`) og i klientens butik. Varer sættes kun til salg, hvis de er almindelige eller usædvanlige udstyr eller forbrugsvarer til og med niveau 14; kun varer fra den oprindelige butik kan fjernes, og butikken kan ikke tømmes. Som alle justeringer regnes de fra den ORIGINALE butik (`baseNpcs.shop`), så de ikke stakker; en ny justering erstatter varelisterne.
- En eksplicit faktor 1 (monster eller pris) bevares nu i stedet for at blive droppet, så spilmesteren kan sætte noget tilbage til normal.
- Kataloget viser butikkens varer og prisfaktor pr. NPC. Bibelen (`07`) siger, at et rygte om butikker, priser og varer kun må stå, hvis den tilsvarende justering sendes i samme svar, og at noter ikke gentager deres type i teksten (`08`).


**Rettelse til 6.48:** `.gm-screen` manglede `pointer-events: auto` (UI-laget fanger ellers ingen klik), så klik på G-skærmens knapper gik igennem til panelerne under den, bl.a. "Log ud". Det gav loginskærmen, når man slettede en note. Fundet ved at klikke med musen i en browser (`elementFromPoint` gav lærredet); fortryd, slet note og slet bue virker nu med et rigtigt museklik.

### 6.50 Spilmesteren skal handle, ikke kun love

- **Årsag:** bibelens tempo-regler (`03`) bad om "0-2 nyheder, højst ét nyt monster eller én quest", sagde at "ingen ændring er en helt gyldig beslutning" og at verden skulle være mild ved få spillere. Resultatet var mest rygter.
- **Nye regler:** hvert kald med spillere online skal skabe mindst én ting, spillerne kan møde (monster, begivenhed, sted, person, quest eller justering). `pace.callsInARowWithOnlyRumours` i prompten tæller kald i træk uden sådan en ting; ved to eller flere får spilmesteren en opfordring til at skabe noget nu og knytte det til sine åbne rygter. Et rygte skal følges op inden for tre kald (`09-rygter-foerer-til-handling.md`).
- **Forecast:** nyt felt `forecast` (højst 300 tegn) i svaret: hvad rygterne fører til, og hvad spilmesteren vil gøre i de næste kald. G-skærmen viser det nyeste øverst i kolonnen Kald ("🔮 Spilmesterens forventning") og ved hvert kald; kald uden andet end tekst er markeret "💬 kun rygter og tekst". Spilmesteren ser sin tidligere forecast som `promisedNext` og om kaldet var spilbart (`tangible`) i `recentCalls`.
- **Justering uden kode:** tidsrum og loft kan ændres med `GM_INTERVAL_MINUTES` (standard 30) og `GM_DAILY_CAP` i `GameMaster.ts` (24).

### 6.51 Kreative questbelønninger

- **Rammer:** spilmesteren må skabe op til 5 genstande pr. kald (`GM_MAX_ITEMS`, højst én episk; de tæller med i døgnloftet). En quest kan nu give `items` (højst 2, alle får dem), `classItem` (én genstand pr. klasse; spilleren får den, der passer til sin klasse, og genstanden skal kunne bruges af klassen), `factions` (anseelse, ±150, alle fraktioner) og `houses` som før. Felterne findes i forvejen i `QuestRewards`/`rewardItems`, så server og klient behøvede ingen ændring.
- **Beskyttelse:** en belønningsgenstand må højst være `GM_REWARD_LEVEL_SLACK` = 3 niveauer over questens niveau, og en episk genstand må kun være noget, spilmesteren selv har skabt (`gm`-id). Uegnede, for høje og ukendte belønninger fjernes med en advarsel; resten af questen bevares.
- **Bibel:** `10-belonninger-og-udstyr.md` beder om navngivne genstande med en historie, sæt pr. klasse til én quest, anseelse som belønning og episke genstande som slutning på en bue. Skemateksten i prompten viser felterne.
- **G-skærmen:** hver quest viser sin belønning (🎁): erfaring, guld, genstande, klassebelønninger og anseelse.
- Test: "kreative questbelønninger" i `generated.test.ts`.

### 6.52 Valg mellem belønninger og questtråde

- **Valg:** `QuestRewards.choose` (2-4 genstande; én vælges ved aflevering). `rewardChoices(rewards, model)` fjerner det, klassen ikke kan bruge (er der intet tilbage, vises alle; er der kun én, gives den uden valg). `QuestAction` `turnIn` har `choice` (nummeret i `rewardChoices`); serveren afviser afleveringen med "Vælg en belønning først.", hvis der er et valg uden gyldigt tal, og lægger kun den valgte i tasken (pladstjekket med). Klienten viser valget i quest-dialogen (kan ses ved tilbud, vælges ved aflevering; knappen "Aflevér" er slået fra, til der er valgt).
- **Tråde:** spilmesteren giver en quest `after` (en eksisterende quest eller en nøgle fra samme svar). Det bliver til `requires`, som quest-systemet allerede kender, så den nye quest først tilbydes, når den forrige er afleveret. Højst `GM_MAX_CHAIN` = 6 i en kæde; niveauet løftes til mindst den forrigees. Prompten har `catalog.quests` (id, navn, giver, niveau, `after`), og G-skærmen viser "(efter ...)" og 🎁 vælg én: ... ved hver quest. Bibelen: `11-questtraade.md`; `10` er udvidet med `choose`.
- Test: `generated.test.ts` ("valg mellem belønninger og questtråde") og `ZoneWorld.test.ts` (valg ved aflevering).

### 6.53 Flere slags quest-mål og verdensviden til spilmesteren

- Nye mål i `QuestObjective` (`shared/src/npc/quests.ts`): `talk` (bær en besked til en anden NPC, `QuestAction` `op: "talk"`; afleveres i dialogen med målets NPC) og `visit` (stå inden for radius af et sted; serveren kigger efter to gange i sekundet i `ZoneWorld.tickVisits`). `collect` fandtes allerede (afleveres ved giveren). `QuestLog.onTalk`/`onVisit`/`hasOpenVisit`; tal og besøg vises som ✓ i questloggen, og en NPC med en ventende besked får "klar"-markør.
- Spilmesteren sender `objectives` (1-3 mål; genvejen `kill` virker stadig). `collect` kræver en samleting (`junk`), som et monster faktisk taber (eksisterende bytte eller dette svar), ellers fjernes målet. `relics` (højst 2) er nye samletinge (`gmN_r_<nøgle>`), som skabte monstres bytte kan nævne. `talk` kræver en kendt NPC, der ikke er giveren, og en tekst. `visit` bruger `near` som alle andre steder.
- Spilmesteren får `worldInfo` i hver forespørgsel: spilverdenens klokkeslæt og om det er mørkt (`time`), zonernes lejre med koordinater og monstre, landsbyens bygninger, portene og samletingene med hvem der taber dem. Bibel `12-verdenen-du-kan-bruge.md` forklarer, hvordan det bruges (nattebegivenheder, steder som scener, blandede mål); `11-questtraade.md` nævner det.
- G-skærmen viser en quests mål (🎯) i kaldslisten.
- Ingen migration (indholdet ligger som jsonb).

### 6.54 Kompasset rettet, tooltips og begivenhedssøjler

- **Kompas:** verden er højrehåndet, så med nord = +z stod øst (+x) til venstre, når man vendte mod nord. Nu er **øst = -x** (nord er stadig +z): `bearingTo`, `compassOffset`, `compass()` i `gmReport.ts`, kameraets heading (`-yaw`), GM-kortet (`px = MAP/2 - x`) og solens bane (`sunDirection`, solen står op i -x) er rettet, så øst står til højre. Lejrenes id'er er uændrede, men visningsnavnene er byttet: lejren `vest` (x -50) hedder nu *Østlejren* og `øst` (x 60) *Vestlejren*; Gravhøjen (x -62) ligger i øst, og startquesten siger "mod øst". Quests, der allerede ligger i databasen, har den gamle tekst "mod vest", til de rettes der.
- **Tooltips:** `title`-attributter er erstattet af `data-tip` (valgfri `data-tip-title`), som `TipLayer` (`ui/Tip.tsx`, monteret i `main.tsx`) viser i genstandstooltippens stil.
- **Begivenhedssøjler:** GM-konti får rapporten hvert 20. sekund; `EventBeacons` (`client/src/eventBeacons.ts`) tegner en lysende søjle, en ring og et skilt for hver begivenhed i den zone, man står i. Andre konti får intet svar og ser intet.

### 6.55 Spilmesteren reagerer på vigtige drab

- Når et af spilmesterens egne monstre, et elitemonster eller et sjældent monster nedkæmpes (`ZoneWorld.rewardKill` -> `WorldTally.notableKill`), skriver `WorldService` en linje i verdensdagbogen ("X blev nedkæmpet (sted) af N spillere", uden navne) og gemmer den i hukommelsen.
- Prompten får `world.notableKillsSinceLastCalls` (seneste 6 inden for 6 timer med minutter siden).
- `gmBus.onNotableKill`: spilmesteren planlægger et ekstra kald (`reason` "kill", vises som "efter et vigtigt drab" på G-skærmen) `killDelayMs` efter drabet (standard 2 min; 0 = fra). Der kaldes kun, hvis der er spillere online, døgnloftet ikke er nået og tiden mellem kald er overholdt; flere drab i vinduet giver ét kald.
- Bibel `09-rygter-foerer-til-handling.md`: indfri det lovede (`promisedNext`) i samme kald, når monstret er faldet.

### 6.56 Askeheden i den realistiske stil (fase 1: landskab)

Udgangspunkt: fire referencebilleder (udtørret hede, askegrå jord med lyse skorper, hvide kampesten, gamle snoede træer med få blade i gråt dis). Gælder kun i stilen "Realistisk (prøve)"; de andre stile er uændrede.

- `engine/realisticWastes.ts`: **terræn** (`createWastesTerrain`, samme højdegitter som kollisionen; shaderen blander askejord, lys skorpe, tør okker og klippe med bløde, procedurale pletter; Poly Havens teksturer affarves til lysstyrke og tones) og **pynt** (`createWastesProps`).
- **Træer tegnes i koden:** snoet stamme, rødder og grene (rør med parallel-transporterede rammer, 6 former) samt kroner af Quaternius' blade på grenspidserne (golde, få olivengrønne, gyldne). Modellernes meshopt-geometri har heltalsattributter og skal laves om til kommatal, før den kan flyttes (`floatGeometry`).
- **Sten** (layoutets kampesten, hvidgrå), **småsten, tørre totter, visne buske** (ca. 26.000 forsøg; kun pynt). Modellernes egne farver (røde buske, grøn mos) fjernes i en shader (`desaturate`) og tones, så de passer.
- **Lys:** overskyet, køligt dis (`environment.ts`: ASH_SKY_REAL/ASH_TOP_REAL, fog 22–32 til 120–180 m, IBL på Askeheden).
- Mure, søjler og fakler var i fase 1 stadig de gamle klodser; de er erstattet i fase 2 (6.57).
- Skærmbilleder tages med Playwright og software-GL; billedet skal have lang tid (≈45 s) til at indlæse pynten.

### 6.57 Askeheden i den realistiske stil (fase 2: borg, lejre og ruiner)

- **Byggesæt i Blender:** `scripts/blender/build_wastes.py` bygger modulerne `wall_a` (tinder), `wall_b` (nedslidt), `wall_low` (ruinmur), `lintel` (overligger), `pillar`, `pillar_broken`, `tent`, `stake`, `brazier` og `rubble` (huggede sten i forbandt, fod og trommer på søjlerne, et lappet A-telt af læder, jernfod med skål). Teksturer: Poly Haven (CC0) fra `art/crypt/textures`. Kørsel: `blender -b -P packages/client/scripts/blender/build_wastes.py -- --export`, så `pnpm --filter @onlinerpg/client realistic-wastes` (meshopt og WebP til `public/models/realistic/wastes_kit.glb`; skriver `src/engine/wastesKit.ts`). `-- --render F` gemmer skærmbilleder af modulerne. Den upakkede `art/wastes/wastes_kit.glb` er ikke i git.
- **Klienten:** `createWastesStructures` (`realisticWastes.ts`) går layoutets kasser igennem: telt (4 x 3,2), pæl (tynd), søjle (kvadratisk, over 2 m) og ellers mur. En mur deles i stykker à 2 m langs den lange side, hvert skaleret til kassens længde, højde og tykkelse; porthovedet (1,1 m) bliver til `lintel`. Kollisionen er uændret (kasserne i `wastes.ts`). Fakler får jernfod og skål fra sættet; flammen er den levende flamme som i krypten. Stenen, jernet og træet tones med `desaturate`, så de passer til den askegrå jord.
- **Uden sættet** (`WASTES_KIT` false) står de gamle klodser og faklestandere stadig.
- Blender-scriptet kan køre uden for Blender med pakken `bpy` (samme version som Blender 5.3), så det kan testes og renderes i skyen.

### 6.58 Vejr (skyer, regn, tåge og spilmesteren)

- **Seks vejrtyper** (`shared/src/world/weather.ts`): skyfrit, let overskyet, overskyet, let regn, voldsom regn (med lyn) og tåget. Hver har sit udseende (`WEATHER_LOOK`: skydække, mørke, regn, tågeafstand, lys, grå himmel, vind). Naturen skifter vejret (`nextWeather`, en kæde af sandsynligheder, aldrig til det samme) hvert 8.–20. minut.
- **Serveren bestemmer:** `WeatherService` (`server/src/game/WeatherService.ts`) holder vejret for hele verden, sender `Msg.Weather` til alle ved skift og til nye spillere ved indgang. Vejret gemmes ikke (efter en genstart er det klart). Administratorerne (GM_ADMINS) kan skrive `/vejr` (viser det) eller `/vejr storm 20` (sætter det i 20 min; navnene er id'erne eller danske ord som tåge, regn, uvejr).
- **Spilmesteren:** `worldInfo.weather` i prompten (nu, hvem der satte det, valgmuligheder) og feltet `weather: {id, minutes 5–60}` i svaret (`GmBatch.weather`, tjekkes i `buildGmBatch`); koster intet af døgnloftet. Bibel `13-vejret.md` fortæller, hvornår vejret skal bruges.
- **Klienten** (`engine/weather.ts`, `sky.ts`, `rain.ts`, `environment.ts`): `WeatherBlend` glider blødt mod den nye vejrtype (ca. 20 s) og tænder lyn under uvejr. **Skyer** er en shader på himmelkuplen: støj (fbm) på en flade set i perspektiv, to lag der driver med vinden i hver sin fart, tykke skyer med mørk kerne og lyse kanter, rødlige ved solnedgang, blågrå om natten, og med et tyndt højt lag. Sol, måne og stjerner dæmpes af skydækket. **Regn** er 9.000 korte streger i en kasse omkring kameraet (`Rain`), der falder og hælder med vinden; intensiteten tænder flere streger. **Tåge** skalerer tågeafstandene (tåget: 17 %). Himmel, tåge og lys trækkes mod gråt, og solen, halvkuglelyset og HDRI-lyset dæmpes efter vejret; lynet blinker i himlen og lyset.
- Virker i Lindevang og Askeheden (ikke i krypten). `?weather=storm` i adressen fastholder et vejr (til afprøvning), på samme måde som `?time=12`. Skift vises som en linje i chatten ("☁ Vejret skifter: …").
- **Lyd** (`engine/weatherAudio.ts`): syntetiseret med Web Audio, ingen lydfiler. Regn er filtreret hvid støj (susen) plus brun støj (rislen, kraftigere i uvejr); vinden er bølgende brun støj gennem et filter, hvis midte følger vindstødene; torden er et brag og en rullen af brun støj, der kommer efter lynet (nær lyn er højt og skarpt, fjern er dump). Lydkonteksten oprettes ved første tryk eller tastetryk (browserens regel). Intet vejr høres i krypten. Lydstyrken (0–100, standard 60) er en skyder i boksen øverst til venstre og gemmes i browseren (`ui/audioSettings.ts`).
- **Kommando for GM-konti:** `/vejr` viser vejret, `/vejr storm 20` sætter det i 20 min (id'erne eller skyfrit, let, skyet, regn, uvejr, tåge); `/hjælp` viser det for administratorerne. Kun konti i GM_ADMINS.


### 6.59 Gruppedynamik: assist, målskift og handel
- **Mål på serveren:** klienten sender sit valgte mål (`Msg.Target`), og serveren gemmer det i `PlayerState.target` (kun id'er på en kendt spiller eller et kendt monster). Så kan en makker se, hvad man kæmper mod. Monstrenes `target` er som før deres offer.
- **Målskift (tast T, `/assist`):** `Game.assist()` tager den valgte spiller, ellers gruppens leder (eller første andet medlem), og gør hans mål til ens eget, hvis det er et levende monster. Ellers kommer en kort besked ("X har intet mål").
- **Assist for gavnlige evner:** har man et monster som mål og bruger en evne med `target: "ally"` (hel, skjold …), sender klienten monstrets id, og `ZoneWorld.allyTarget` omdirigerer til monstrets offer, hvis offeret lever og er en selv eller i ens gruppe. Ellers rammer evnen en selv, som uden mål. Rækkevidden regnes til offeret på serveren.
- **Handel** (`server/src/game/trade.ts`, klientens `ui/Trade.tsx`): `/handel navn`, `/handel` alene (valgt spiller) eller knappen "Handel" på målrammen. Invitationen gælder i 30 s og kræver højst 15 m afstand; den anden skal acceptere. I vinduet lægger hver side stakke fra tasken og guld ud (klik lægger stakken ud, Shift+klik ét stk.; klik på tilbuddet tager tilbage). Enhver ændring af et tilbud nulstiller begge accepter. Når begge har accepteret, prøves hele bytningen på kopier af begge poser først (genstande findes stadig, guldet er der, der er plads, `MAX_GOLD` overskrides ikke); går det op, gøres det samme på de rigtige, ellers sker intet, og begge får en besked. Handlen afbrydes ved annullering, udløb, død, stor afstand, at en forlader zonen, og rummet gemmer begge spillere bagefter. Ingen ny migration.
- Målrammen har også en knap "Inviter til gruppe" (skjult for medlemmer af ens gruppe); den sender `/invite navn`.
- Gruppevisningen viser også makkernes raseri/energi/mana (`GroupMember.resource`, `maxResource`, `model`), opdateret ca. hvert sekund.
- Gruppelederen ser et lille ✕ på hvert medlems navneskilt; et klik beder om bekræftelse og sender derefter `/kick navn` (serveren tjekker som før, at afsenderen er leder).
- Lederen kan overdrage lederskabet: ★-knappen på et medlems navneskilt (med bekræftelse) eller `/leder navn`. `Groups.promote` tjekker leder og medlemskab; gruppen får besked og nye gruppevisninger.
- Gruppevisningen viser også makkernes buffs og debuffs (`GroupMember.statuses`, samme ikoner som målrammen), opdateret ca. hvert sekund.

### 6.60 Støtte, svækkelser og kontrol
Klasserne har fået flere evner med fokus på støtte frem for skade (alle er data i `shared/src/combat/abilities.ts` og `statuses.ts`):

| Klasse | Rolle | Nye evner |
|---|---|---|
| Ridder | Indgyder mod og skærmer gruppen | **Indgyd mod** (niv. 5): gruppen tager 7 % mindre skade og undviger lidt lettere i 2 min. **Skjoldkreds** (niv. 8, 60 s): fælles skjold til alle i nærheden, 15 s. |
| Barbar | Debuffer | **Knus rustning** (niv. 5): +20 % skade på målet, 15 s. **Hamstring** (niv. 7): skade og sænkning i 8 s. Dertil Krigsråb som før. |
| Magiker | Debuffer og kontrol | **Svækkelse** (niv. 5, casttid): målet gør 25 % mindre skade og går langsommere. **Dybfrost** (niv. 7): fastfrosset i 3 s (ikke eliter). **Arkan sårbarhed** (niv. 8): +15 % skade på målet. Dertil hypnose, rodfæstelse, frostnova. |
| Skygge | Kontrol | **Sand i øjnene** (niv. 5): målet gør halvt skade i 6 s. **Røgbombe** (niv. 9): sænker og blænder alle fjender i 6 m i 5 s. Dertil bedøvelse og kvælertag. |
| Præst | Buffer | **Rens** (niv. 5): fjerner alle skadelige statuser fra en makker. **Styrkens velsignelse** (niv. 7): gruppen gør 10 % mere skade i 2 min. **Beskyttelsens velsignelse** (niv. 8): gruppen tager 8 % mindre skade i 2 min. |

- **Familier:** statuser med samme `family` ganges ikke sammen; kun den stærkeste tæller. `armor_break` (Dødsmærke, Knust rustning, Sårbar) og `weaken` (Krigsråb, Svækket, Blændet). Det forhindrer, at flere debuffere stabler monstrene til at dø af sig selv, men gør hver debuffer nyttig i en gruppe, fordi de dækker for hinanden, når den anden mangler.
- **Rens** er en ny evnevirkning (`cleanse`). Elitefjender kan ikke fastfryses, som med hypnose, skræk og rodfæstelse.
- Handlingslinjen har **to rækker på 12 pladser** (`ACTION_BAR_ROW`, `ACTION_BAR_SLOTS` = 24). Nederste række (pladserne 0–11) bruges med tasterne 1–9, 0, - og =; den nye øverste række (12–23) med **Alt+1 … Alt+=** (`Keyboard` sender Alt-tilstanden med og blokerer browserens menuer). Gemte linjer fra før får bare tomme pladser øverst; nye evner lægges på første ledige plads (nederste række først).
- **Balance** (`pnpm --filter @onlinerpg/server balance`): udvidet med en støttetabel, hvor figuren spiller støtte (buffs og debuffs først, ellers skade, og sparer ressource til støtten) ved siden af en ridder-makker. Den måler fjendens ekstra skade taget, fjendens mindre skade, makkerens ekstra skade og mindre skade taget, skjold og et DPS-ækvivalent for tre makkere. Efter første kørsel blev Knus rustning sat til +15 % (fra 20), Svækkelse og Arkan sårbarhed gjort billigere og længerevarende, og Sand i øjnene længere (8 s, 18 s nedkøling). Niveau 10: ridder 15 egen DPS + 10 støtte, barbar 42 + 8, magiker 12 + 7, skygge 25 + 10, præst 12 + 9. Barbaren er stadig klart stærkest i ren skade (var det også før).

### 6.61 Skills, hooks og migrationslås
- **Migrationslås:** `MIGRATIONS` eksporteres, og `migrationLock.ts` laver et fingeraftryk (sha256, 16 tegn) af hver migrations SQL eller funktionskode, uden hensyn til mellemrum. Facit ligger i `migrations.lock.json`, og `migrationLock.test.ts` fejler, hvis en låst migration er ændret, fjernet eller flyttet; nye migrationer sidst er frie, til de låses. Låsen skrives af selve testen (`pnpm --filter @onlinerpg/server lock-migrations`), fordi funktionsmigrationers kode afhænger af, hvordan filen oversættes (derfor kan en opgradering af vitest/esbuild give nye fingeraftryk uden at noget er ændret; tjek da med `git diff`). Funktionernes henvisninger til konstanter indgår ikke.
- **Hooks:** `guard.mjs pre` afviser Edit/Write af `.env*` (undtagen `.env.example`), af låsen og af filer med noten "ret ikke i hånden" i de første linjer (pakkescripternes output). `guard.mjs post` kører migrationslåsen, hver gang `postgresStore.ts` ændres, så en ændring af en gammel migration opdages med det samme.
- **Rettigheder** i `.claude/settings.json`: tillader typecheck, test, build, balance og skrivebeskyttede git-kommandoer; forbyder læsning af `.env`, force-push og `reset --hard`.
- **Skills:** `afslut-arbejde`, `ny-evne`, `nyt-monster`, `balance` og `udrul` samler de gentagne trin. Udrulning udføres kun af brugeren.

### 6.62 Grene: main er produktion
- Arbejdsgrenen (`claude/eloquent-euler-bobqzm`) er der, hvor alle sessioner pusher, og hvor CI kører. `main` er produktion; VPS'en følger den. `main` blev oprettet fra arbejdsgrenens daværende commit.
- Workflowet `.github/workflows/promote.yml` (kun manuel kørsel) flytter `main` frem til den valgte commit, hvis CI-jobbet `check` er grønt på den, og kun som fast-forward. Det er den eneste vej til produktion; Claude-sessioner har en rettighed (`.claude/settings.json`), der afviser `git push` til `main`.
- Konsekvens: en session kan ikke længere sende noget live ved et uheld, og en fejlende commit på arbejdsgrenen når aldrig VPS'en. Prisen er ét ekstra klik (workflowet) pr. udrulning. Migrationer køres stadig automatisk ved opstart på VPS'en, så kør låsen (`lock-migrations`) efter udrulningen som før.
