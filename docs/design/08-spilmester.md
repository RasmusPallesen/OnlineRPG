# AI-spilmesteren, verdenstilstand og begivenheder

_Del af det tekniske design; indekset står i [../DESIGN.md](../DESIGN.md). Afsnitsnumrene er uændrede._

### 6.40 De fire huse og verdenstilstanden (v0.42, trin 1–2)

Et globalt lag oven på fraktionerne: **Drageordenen, Vampyrfyrstens kult, Lysets kamp og Tyvenes lav** (`shared/src/houses.ts`). Krigen mellem dem er evig.

- **Verdenstilstand (`WorldState`):** husenes indbyrdes forhold (−100…+100, alle fjender fra start, se `START_RELATIONS`), husenes styrke (10…90, flyttes lidt af drab) og tællere: quests løst, skade givet, healing modtaget og drab pr. hus. Krigsfasen (`warPhase`) udledes af forholdene. `WorldService` (server) tæller via `worldTally()` (quest, drab, og skade/healing ud fra kampbeskeder fra spillere) og gemmer hvert 30. s og ved nedlukning.
- **Sessioner:** tilstanden hører til en session (`world_sessions` og `world_state`, migration 22). Ved serverstart vælger `WORLD_SESSION` mellem `continue` (standard: den seneste, ellers oprettes den første), `new` og et sessionsnummer. Figurer, udstyr og husomdømme hører ikke til en session og nulstilles aldrig af en ny. Sessionen er forberedt til AI-skabt indhold senere (trin 5).
- **Fraktion → hus:** `HOUSE_OF_FACTION` (krypten → Vampyrkulten, Askefyrstens horde → Drageordenen, Hedevogterne → Lysets kamp, de fredløse → Tyvenes lav).
- **Spilleren:** ét hus ad gangen (`HouseData.house`) og et omdømme hos alle fire (−2000…+2000, samme niveaunavne som fraktionerne, gemt i `characters.house`). Drab på et hus' folk forringer omdømmet hos huset og forbedrer det hos dets nuværende fjender (`houseKillHits`). Husets udsending i Lindevang (`HOUSE_ENVOYS`: Ser Vigdis, Mortimer, Serafine, Snerle) tager imod: første valg er gratis, et skifte koster `houseSwitchCost` guld og 200 omdømme hos det gamle hus, og man kan forlade huset gratis. Hvert hus har en quest, der giver +150 omdømme (`rewards.houses`).
- **Klient:** "Husene" i fraktionsskemaet (O) (hus, omdømme, krigsfase, styrke og forhold). Oversigten sendes ved login, ved ændringer og hvert 15. s, hvis verdenen har ændret sig.
- **Ikke med endnu:** deterministisk spilmester (trin 3), indhold fra en kilde (4) og AI-spilmesteren (5). Huset har endnu ingen fordele ud over omdømme, quests og visning.

### 6.41 AI-spilmesteren (v0.43)

Spilmesteren (`server/src/game/GameMaster.ts`) kalder Claude Code CLI'en (abonnementet, ingen API-nøgle) og anvender svaret på verdenen.

- **Timer:** hvert `GM_INTERVAL_MINUTES` (standard 30) minut, men kun når der er spillere online. `GM_ENABLED=false` slår timeren fra. Mindst 60 s mellem to kald, og aldrig to samtidigt. Findes kommandoen ikke (ENOENT), slås timeren fra. `GM_COMMAND` og `GM_MODEL` kan ændre kommando og model. Et kald afbrydes efter `GM_TIMEOUT_SECONDS` (standard 300 s; var 180 s indtil december 2026, hvor kald med den lange bibel kunne nå grænsen), og loggen viser, hvor længe hvert kald tog.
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

### 6.46 Fraktionskrig mellem monstre

Monstre fra fraktioner, der hører til huse i krig (forhold under `HOSTILE_BELOW` = -50, `factionsAtWar` i `houses.ts`), angriber hinanden, når de ser hinanden.

- `MonsterEntity.foe` er en fjende blandt monstre; den bruges kun, mens monstret er `idle` (ingen spiller involveret). Monstret ser sig om hvert 0,6.-1. sekund (`foeFor`: nærmeste fjendtlige, levende monster inden for dets syn, mindst 12 m, med frit udsyn). Et slag (`ZoneWorld.monsterStrike`) bruger monstrets egne angrebstal og sendes som en almindelig kampbesked, så klienten viser slag, projektiler og tal som ellers.
- Det slåede monster (`takeHit`) slår tilbage, og naboer af dets fraktion inden for dets sociale radius tager angriberen som fjende. Går en spiller ind i kampen, har spilleren forrang (`goChase` nulstiller `foe`). Dør et monster, får ingen spiller erfaring eller bytte; liget og genopstandelsen behandles som ellers.
- Husene i fred (forholdet over -50) giver ingen kamp. Fraktioner uden hus (Lindevangs borgere, Hedevogterne) kæmper ikke.
- **Igangsættelse:** spilmesteren ser `world.factionsAtWar` og hver lejrs fraktioner (`catalog.spawns`, grupperet efter zone og fraktion). En begivenhed med en bølge fra en fjendtlig fraktion nær en lejr starter en kamp, og kvitteringen melder "Kamp ventes: X mod Y". Bibelen har `06-fraktionskrig.md`.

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
- **Døgnloft:** højst `GM_DAILY_CAP` = 24 ting (monstre, steder, NPC'er, quests, genstande, begivenheder, justeringer) pr. døgn, talt fra `gm_runs`. Over loftet droppes det overskydende (nyheder, forhold, noter og buer bliver; se 6.171). Prompten har `limits`.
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
- **Justering uden kode:** tidsrum og loft kan ændres med `GM_INTERVAL_MINUTES` (standard 30, den korteste tid mellem to kald, se 6.171) og `GM_DAILY_CAP` i `GameMaster.ts` (24).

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

### 6.55 Spilmesteren reagerer på vigtige drab

- Når et af spilmesterens egne monstre, et elitemonster eller et sjældent monster nedkæmpes (`ZoneWorld.rewardKill` -> `WorldTally.notableKill`), skriver `WorldService` en linje i verdensdagbogen ("X blev nedkæmpet (sted) af N spillere", uden navne) og gemmer den i hukommelsen.
- Prompten får `world.notableKillsSinceLastCalls` (seneste 6 inden for 6 timer med minutter siden).
- Et vigtigt drab udløser ikke længere et kald i sig selv; det venter på det næste (6.171).
- Bibel `09-rygter-foerer-til-handling.md`: indfri det lovede (`promisedNext`) i samme kald, når monstret er faldet.

### 6.64 Evalueringssamling til spilmesteren

- Formål: kunne ændre bibelen (`packages/server/gm/*.md`) eller prompten uden at gætte. Samlingen kører faste situationer (`src/gmEval/scenarios.ts`: ingen spillere, nybegyndere, gruppe i Askeheden, overskredet løfte, rygter i træk, døgnloft næsten nået, fyldte begivenheder) gennem den rigtige `GameMaster` med en hukommelsesbutik, og tjekker svaret (`checks.ts`): gyldig JSON, intet afvist, døgnloftet, dansk tekst, skaber noget, niveau passer, løfter følges op.
- To lag. **CI** (`gmEval.test.ts`) bruger faste svar (`golden.ts`: gode skal bestå, dårlige skal fanges) og prøver også at prompten har den aftalte form (ingen spillernavne, størrelse). Ingen AI-kald. **Manuelt** (`pnpm --filter @onlinerpg/server gm:eval`) kalder den rigtige Claude CLI (abonnementet); `--runs N`, `--scenario id`, `--verbose`, `--list`, `--compare a.json b.json`, `--dry` (faste svar). Resultater i `packages/server/gm-eval-results/` (ikke i git) med git-version og fingeraftryk af systemprompten.
- Harnessen sætter spilmesterens delte tabeller (genstande, monstre, steder …) tilbage efter hver situation. Justeringer (`tweaks`) har intern tilstand, der ikke nulstilles, så situationer bør ikke bygge på dem.
- Fund: første rigtige kørsel viste, at prompten ikke nævnte nøglelængden (højst 24 tegn); AI’en brugte 26, og begivenheden blev sprunget over. Rettet i `SCHEMA_TEXT`; 3 af 3 kald bestod bagefter.
- Fund 2: `near` fra opdigtede steder (`start_vest`) og quest-mål, der ikke kan samles. Rettet med en linje i `SCHEMA_TEXT` og i bibel 12. Efter rettelsen: `overskredet-loefte` 3/3, men `begivenheder-fyldt` 2/3 (nu et opdigtet monster og sted, `skeleton_captain` og `start_gravhøj`).
- Windows: systemprompten gives til CLI'en som fil (`--system-prompt-file`), ikke som argument; ellers giver kommandolinjen `spawn ENAMETOOLONG`.
- Brug: kør før og efter en ændring af `gm/*.md`, og sammenlign. Ny uventet adfærd = ny situation i `scenarios.ts` og et godt/dårligt svar i `golden.ts`. Claude kører ikke den rigtige evaluering fra skyen.

### 6.74 Usynlighed for administratorer (`/usynlig`)

Administratorerne (GM_ADMINS) kan skrive `/usynlig` for at skifte usynlighed, så de kan gå urørt rundt i zonerne. Spillerens `invisible` (i `PlayerState`) gør to ting: monstrene opdager og jagter ikke figuren (`isHostileTo` er falsk, og monstre, der allerede jagter, glemmer spilleren via `releaseMonsters`), og andre klienter tegner ikke figuren (navneskilt og model skjules; ejeren ser sig selv). Tilstanden huskes pr. brugernavn i processen og følger med mellem zonerne (`/gå`, porte), men gemmes ikke i databasen: efter en genstart eller en ny serverproces er man synlig igen. Slår man selv til i kamp (angriber et monster), får monstret trussel som normalt. Kommandoen er skjult for andre ("Ukendt kommando").

### 6.119 Teleport til et koordinat (`/gå x z`)

Administratorerne (GM_ADMINS) kan teleportere til et punkt i den zone, de står i: `/gå 1811 -123` (også `1811,-123`, `x 1811 z -123` eller `/tp`). `/gå` alene viser, hvor man står, og `/gå zone` skifter zone som før (6.67). Kommandoen er skjult for andre ("Ukendt kommando") og afhænger ikke af `GM_ENABLED`.

- **Landing (`ZoneWorld.teleport`):** figuren sættes på jorden, og over dybt vand i overfladen. Står der et hus, et træ eller en mur, eller er skrænten for stejl, bruges den nærmeste frie plads inden for 25 m, og chatten skriver hvor. Punkter uden for zonen afvises med zonens grænser. Man kan ikke teleportere som død, og et igangværende cast afbrydes.
- **Klienten** har ingen ny kode: spring over 3 m sættes uden glid (`LocalPlayer.reconcile`), og Dalen bygger landskabet hurtigere efter et spring over 150 m (`rush` i `ValleyScene`).
- Test: `game/teleport.test.ts`.

### 6.86 Døgnet for alle (`/tid`)

Administratorerne kan stille døgnet for hele verden, så nat og dag (fx frostplateauets lys) kan afprøves uden `?time=` i adressen. `/tid 22` (eller `6:30`, `solnedgang`, `nat`, `middag` …) stiller klokken, og døgnet kører videre derfra; `/tid 22 fast` fastholder den; `/tid nulstil` giver døgnet tilbage til uret; `/tid` alene viser klokken. Døgnet udledes stadig af uret (`dayPhase`), så serveren sender kun spilmesterens greb (`ClockMessage`: en forskydning af uret eller en fastholdt fase) ved indgang og når det ændres, og alle klienter ser derfor samme tid. Datoen stilles med `/dato` (6.110). `ClockService` holder grebet, og AI-spilmesteren ser den stillede tid i sin prompt. Grebet gemmes ikke: en genstart af serveren giver naturens døgn igen. `?time=` og `?speed=` i adressen gælder lokalt, indtil døgnet bliver stillet med `/tid`; derefter følger solen, skyggerne og lyset serverens døgn (`viewClock.ts`). Kommandoen er skjult for andre ("Ukendt kommando").

### 6.171 Kaldene følger niveautrin, ikke antallet af spillere
Før gik alt efter den højeste spiller online: med 20 spillere på niveau 1-15 passede det til 5 af dem. Hvert elitedrab gav et ekstra kald, op mod 30 i timen, og kaldet fyldte ca. 98.000 tegn uanset hvem der spillede. Reglerne står i `gmFocus.ts`:

- **Hvem:** spillerne deles i trin à fire niveauer for hver zone (`playerGroups`). Kaldet er til de to trin, der trænger mest (`byNeed`: kvadratroden af antal spillere gange tiden, siden de sidst fik noget). Prompten viser dem som `focus` med zone og niveauer (`makeLevels`: 1 under til 2 over trinnet, højst `GM_MAX_LEVEL`). Trinnene gemmes i `GmBatch.focus`, så en genstart ikke glemmer turen, og G-skærmen viser dem ved hvert kald. Spillere over niveau 27 kommer sidst, fordi spilmesteren ikke kan skabe noget til dem.
- **Hvor tit:** ét trin med spillere giver ét kald i timen, to trin ét hvert 40. minut, tre eller flere ét hvert 30. (`callInterval`; `GM_INTERVAL_MINUTES` er den korteste tid). Der kaldes ikke uden spillere, ikke de første 5 minutter efter en tom verden, og ikke når døgnets 24 ting er brugt. `/ai` virker som før.
- **Drab:** vigtige drab står i det næste kald. Kun et af spilmesterens egne monstre må fremskynde det, højst én gang i timen og aldrig tættere end den korteste tid.
- **Hvor meget:** højst fire ting pr. kald, færre når døgnets er ved at slippe op (`callAllowance`). Er der flere i svaret, beholder `trimBatch` de første. En quest falder ud sammen med en giver eller et mål, der ikke er plads til; en belønning, der ikke er plads til, tages ud af questen.
- **Kataloget** dækker kun de zoner og niveauer, kaldet er til; de andre zoner står ved navn. Genstande er korte linjer. Med 20 spillere i Dalen er kaldet på ca. 66.000 tegn, heraf 41.000 faste regler.
- **Dalens faste begivenheder** (`TownEvents`, uden AI) går også på skift mellem trinnene.

Prøvet med faste svar (`gmEval`, ny situation "spredte-niveauer"), ikke med den rigtige AI. Kør `pnpm --filter @onlinerpg/server gm:eval` før udrulning.

### 6.172 Spilmesteren skaber op til niveau 25
Loftet var 14, så plateauet, fangekælderen og Jernborg aldrig fik noget nyt. `GM_MAX_LEVEL` er nu 25 og gælder skabte monstre, genstande og quests samt varer, der lægges i en butik. Spillere på 26-27 får ting på niveau 25; fra 28 kommer de sidst i køen.

Formlerne passede til niveau 1-14 og løb løbsk derover: en episk genstand på 25 fik 142 point mod 76 for den bedste håndlavede, og et skelet lavet ud fra niveau 1 fik 3.574 liv mod ca. 1.000 for en almindelig fjende. Derfor vokser det langsommere over 14 (`LATE_LEVEL`):

- **Genstande:** `itemBudget` stiger 0,5 point pr. niveau i stedet for 2,2 (før sjældenhed). En episk på 25 har højst 97 point.
- **Monstre:** liv, skade pr. sekund og erfaring holdes inden for det, de stærkeste almindelige håndlavede fjender har (`scaleTemplate`), uanset hvor lav skabelonen er. `power` og sjældenhed lægges oveni som før.

Op til niveau 14 er alle tal uændrede. Budgettet skelner ikke mellem pladser, så en ring må stadig have lige så meget som et våben. `gmEval` har fået situationen "hoeje-niveauer".
