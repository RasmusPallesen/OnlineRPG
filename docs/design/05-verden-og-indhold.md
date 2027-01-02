# Verden, zoner, udstyr og indhold i databasen

_Del af det tekniske design; indekset står i [../DESIGN.md](../DESIGN.md). Afsnitsnumrene er uændrede._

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

### 6.24 Monstre i databasen (v0.29)

- **Kode kender ingen monstre:** `MonsterKind` er nu bare en `string` (id på en række i `monsters`, migration 19), ikke en union. `MONSTERS` er et register, som `applyContent` (server) og `applyClientContent` (klient, via `/api/content`) udskifter på stedet, som NPCS og QUESTS. Stats, niveau, xp, angreb, model, størrelse, elite/sjælden, respawn og sjælden variant står i rækken; bytte og udstyr stod allerede i `loot_tables` og `monster_gear`.
- **Rene tal:** sværhedsfaktorerne (`DIFFICULTY`) og de sjældne varianters faktorer er regnet ind i rækkerne (`combat/monsterSeed.ts`), så databasen viser og styrer de rigtige værdier. Den sjældne variant er data: `rare_variant` (id) og `rare_chance` på den almindelige fjende; `baseKind`/`rareVariantOf` udledes af registret.
- **Rensning:** `sanitizeContent` renser monstre først og lader derefter quests, bytte, udstyr og spawns pege på de monstre, der findes i netop dette indhold; et slettet eller ødelagt monster tager kun sine egne rækker med sig (med advarsel). En sjælden variant, der ikke findes, kobles fra.
- **Klient:** monstre hentes sammen med NPC'er og quests, før man går ind; modeller forudindlæses derefter. Et monster klienten ikke kender (oprettet efter, den hentede indholdet) vises ikke, og siden skal opdateres. Ingen hårdkodet reservetype mere.
- **Startdata:** `DEFAULT_MONSTERS` (`monsterSeed.ts`) lægges i tabellen af `seedMissingContent` (én gang pr. række) og bruges af tests og udvikling uden database. Se `docs/CONTENT.md` for kolonner og et eksempel på et helt nyt monster med bytte og spawn.

### 6.65 Zombien (monsterdata, fart og smitte)

- Ny art `zombie` (Zombie, level 4, almindeligt monster, fraktion Kryptens døde): mere liv end et skelet (210), langsomt angreb (2,6 s), kort aggro (8 m), `socialRadius` 8, vandrer 6 m.
- To nye monsterfelter (`MonsterDef`, rensning i `content.ts`, kolonnerne `speed` og `on_hit` i migration 24): `speed` er en fast fart i forhold til normal (0,2-1; zombien 0,6; `MonsterEntity` ganger den på sænkende statuser) og `onHit` er en status, et ramt angreb kan lægge på spilleren (`status`, `chance`, valgfri `duration`; zombien: `plague` 35 %). Gælder alle monstre, så spilmesteren og nye rækker kan bruge dem.
- Ny status `plague` (Pest, 15 s): 15 % mindre skade og 25 % langsommere, i familien `weaken` (tæller ikke oveni Svækket eller Blændet). Kan renses af præstens `cleanse`.
- Spawn: tre rækker `start_zombier_vest/oest/sydvest` (`ZOMBIE_SPAWNS`), to zombier hver, i udkanten af Lindevang. Bytte: lidt guld, knogler og drikke (`LOOT_TABLES.zombie`). Alt lægges i databasen af `seedMissingContent`.
- Model: `model: "zombie"`. Indtil Blender-modellen er bygget (kommer fra den lokale session), viser den realistiske stil og de andre stile KayKit-skeletlakajen (`KAYKIT_MONSTER_STAND_IN` i `assets.ts`). Når `zombie` står i `realisticMonsters.ts`, bruges den.
- Test: `zombie.test.ts` (fart, pest-chance 0 og 1) og en spawn-test i `zones.test.ts`. Migrationslåsen har fået migration 24.

### 6.66 Vampyrfyrstens slot (design og første layout)

Status: **stueetagen er spilbar** (zonen `castle_ground`): grå kassevægge i de almindelige stile og en Blender-model med inventar i den realistiske stil (6.69, `build_castle.py`; møbler og trapper har kollision i `castleFurniture.ts`); de tre andre etager er kun layout. Layoutet står i `packages/shared/src/world/castle.ts`. Planen er tegnet i `docs/design/img/castle-plan.svg` (`pnpm --filter @onlinerpg/client castle-plan`).

**Fire zoner, én pr. niveau.** En zone har kun ét gulv pr. punkt (højdefelt, se `cryptHeight`), så etager oven på hinanden kan ikke være i samme zone. I stedet er hvert niveau sin egen zone (`CASTLE_SIZE` 160 m, centreret), forbundet med trapper, der er zoneskift som portene mellem Lindevang, krypten og Askeheden. Det holder også hver model lille (krypten er 5 MB pakket, Askeheden 2 MB), giver hver zone sit eget navigationsgitter og lader klienten indlæse én etage ad gangen. Trapperne har samme grundflade på begge niveauer (`CASTLE_STAIRS`, `castleArrival`), så man står det rigtige sted efter skiftet.

| Niveau | Zone (forslag) | Rum | Fjender (forslag) |
|---|---|---|---|
| -1 Fangekælderen | `castle_dungeon` | Vagtstuen, Fangevogterens kammer, Fangegangen med 12 celler, Torturkammeret, Blodkælderen, Vinkælderen, Kloakken (rist ind til celle S2), Pinegangen med Dissektionsstuen og Renfields hospital, Ossuariet, Katakombegangen, Slægtens krypt | 12–14; Fangevogteren (elite) |
| 0 Stueetagen | `castle_ground` | Portbygningen (porten; ankomst), Vagtkasernen, Våbenkammeret, Vestibulen, Trappehallen, Portrætgalleriet, Spejlsalen, Gildesalen, Biblioteket, Det forbudte bibliotek (låst), Køkkenet, Spisekammeret, Tjenergangen, Tjenerkvarteret, Nordgangen, Sakristiet, Slotskapellet, Den døde have (gård), Orangeriet, Mausoleet | 14–16; Bibliotekaren (elite) |
| 1 Førstesalen | `castle_first` | Afsatsen, Galleriet, Musiksalen, Brudernes kamre, Badekammeret, Boudoiret, Opholdsstuen, Laboratoriet, Blodbanken, Menageriet, Observatoriet, Urtårnet, Sovegangen med seks sovekamre, Barnekammeret, Jægerens værelse | 16–18; Blodalkymisten (elite) |
| 2 Andensalen | `castle_second` | Trappekammeret, Østre brystværn (gård), Den hellige hal, Urværkets sal, Reliktkammeret, Garderens sal, Sarkofaghallen, Tronsalen (forkammer), Fyrstens studie, Sorgens hjerte, Skatkammeret, De hemmelige gemakker | 18–20; Vampyrfyrsten (boss, niveau 25) |

**Udvidelse og inspiration.** Zonerne er gjort større (160 m) og har nu over 60 rum. Rummene er hentet fra vampyrlitteraturen, filmene og spillene; hvert af dem kan blive en lille opgave eller mekanik senere:

| Rum | Kilde | Idé |
|---|---|---|
| Portbygning, Vagtkaserne | Stokers *Dracula* (Jonathan Harkers ankomst) | Ankomst med port og fald; lavniveau-vagter |
| Renfields hospital, Dissektionsstue | *Dracula*, *Frankenstein* | Gal fange med ledetråd; eksperimenter |
| Brudernes kamre, Badekammer | *Dracula* (de tre brude), Báthory-sagnet | Elitefjender; blodbad som feltmodifikation |
| Spejlsalen | Vampyrer uden spejlbillede | Trick: spejle, der ikke viser spilleren |
| Sorgens hjerte, Slotskapel | *Curse of Strahd* (Heart of Sorrow, kapel) | Valgfri sidemål, der svækker bossen |
| Urtårn, Urværkets sal, Menageri, Alkymi | *Castlevania* (urtårn, laboratorium, bestiarium) | Puslespil med mekanik, specialmonstre |
| Det forbudte bibliotek, Observatorium | *Castlevania*, *Dracula* (studier) | Låst bibliotek, nøglering, lore |
| Ossuarium, Slægtens krypt, Mausoleum, Sarkofaghal | *Nosferatu*, Hammer-film | Gravkamre, sarkofager med skjulte fjender |
| Kloak, Pinegang, Fangeceller | Dungeon-spil (*Darkest Dungeon*) | Skjulte genveje (rist); fanger at befri |
| Barnekammer, Jægerens værelse | *Van Helsing*, *Dracula* | Lore om en tidligere jæger; hint til den skjulte dør |
| Død have, Orangeri | *Castlevania*, *Bram Stoker's Dracula* | Åben gård med vækster; andet terræn end sten |

- **Trapper:** Kældertrappen (Køkken -> Vagtstue), Hovedtrappen (Trappehal -> Afsats), Den sorte trappe (Laboratorium -> Trappekammer). Rækkefølgen giver en naturlig stigning: porten og stueetagen først, fangekælderen som sidegren, så førstesalen og til sidst fyrsten.
- **Forslag til fremdrift** (bruger eksisterende nøglering og porte, se 6.14): Den sorte trappe låses, og nøglen holdes af Bibliotekaren; den skjulte dør bag tronen åbner først, når Vampyrfyrsten er besejret (eller via en ledetråd). Det er ikke lavet endnu.
- **Niveauer (besluttet):** slottets fjender er niveau 12–20 (`CASTLE_LEVELS`), og Vampyrfyrsten er niveau 25, over slottets egne fjender. Da det blev besluttet, var spillernes loft 20; med loftet på 30 (6.79) er han en gruppeboss for niveau 22-25 og ikke længere over maksimum. Etagerne tager hver sit stykke: 12–14, 14–16, 16–18, 18–20. Monsterniveauet er en række i databasen (tilladt 1–100) og styrer erfaring og farve; liv og skade står på rækken, så bossens styrke er et tal, vi vælger (se `balance`-skillen).
- **Din liste sluttede med "og"** under fangekælderen, så jeg har lagt en *Blodkælderen* (fyrstens blodlager) ind som forslag; ret eller byt den.
- **Tests** (`castle.test.ts`): rummene ligger i zonen og overlapper ikke; hver dør ligger på den fælles væg mellem de to rum; alle rum kan nås uden skjulte døre (undtagen gemakkerne, som kun kan nås gennem den skjulte dør); trapperne har samme grundflade i rum på begge niveauer, og alle fire niveauer hænger sammen.

**Stueetagen som zone (trin 1, kassevægge).** `castle_ground` står i `ZONE_IDS` med `look: "castle"` (mørkt indendørs udseende som krypten, ingen himmel). `world/castleWalls.ts` genererer murene ud fra rum og døre: hvert rums sider samles pr. linje til sammenhængende mure, dørene skæres ud med en overligger, og porten mod Askeheden lukkes af et faldgitter (`portcullis`), så man ikke kan gå ud af zonen. Der sættes en fakkel midt på hvert rums lange mur. Kollision og vejfinding kommer af de samme kasser, så Blender-modellen senere kun skal ligge oven på. Gulvet er fladt (`castleHeight`).
- **Porte:** `castle_entrance` i Askeheden (x 100, z -20, kræver niveau 12) og `castle_exit` inde i Portbygningen. Begge rækker kommer i databasen af `seedMissingContent` (ingen migration; zonen er tekst).
- **Tomt slot:** `CASTLE_CAMPS` er tom, så der er ingen fjender endnu (vampyrhoffet kommer senere). Trapperne (Hovedtrappen, Kældertrappen) er ikke tilsluttet; de andre etager findes ikke som zoner endnu.
- **Test** (`zones.test.ts`): portene står og lander frit, alle 20 rum kan nås fra porten ad dørene, faldgitteret findes, og alle vægge ligger i zonen.

**Hvorfor ikke én zone (vurdering):** lad de fire etager ligge side om side i én stor zone, og du sparer zoneskiftene, men får: en zone på ca. 240 × 240 m (så stor som Askeheden, `WASTES_SIZE` 240, og 3 gange krypten på 140 m; størrelsen i sig selv er altså ikke problemet), alle fire etagers monstre og klientens geometri i gang på én gang, og trapper, der alligevel kun kan være teleporter (de ligger ikke oven på hinanden). Lad dem i stedet ligge *oven på hinanden* i én zone, og så kræver det en omskrivning af kernen: kollisionen er et højdefelt (`ZonePhysics`, `heightAt`) og monstrenes vejfinding et énlags gitter (`NavGrid`), så de skal have flere lag, spawns og placeringer skal vide hvilken etage, og klienten skal skjule etagerne, man ikke står på. Det rammer bevægelsen, som klient og server deler til forudsigelse, og er den dyreste og mest risikable vej. Fire zoner bruger det, der findes, og kan laves etage for etage.

**Sådan samles slottet af flere Blender-filer (plan, ikke lavet):**
1. *Layout i kode* er sandheden (rum, døre, trapper). Fase 2 genererer vægge som kasser (`Prop`), så kollision og navigation kommer af layoutet, som i krypten; en JSON skrives til Blender (som `crypt-layout`).
2. *Byggesæt* (`castle_kit.blend`/`.glb`): mur, bue, søjle, dør, trappe, sarkofag, kiste, fakkel, lysekrone. Klienten instancerer dem efter layoutet, som Askeheden (`createWastesStructures`).
3. *Fløje* (`wing` på hvert rum: `dungeon_cells`, `ground_west` …) kan være egne `.blend`-filer til de unikke rum (tronen, biblioteket, laboratoriet) med fast origo i rummets hjørne og samme mål som layoutet. Et script (`build_castle.py`) henter kit og fløje ind pr. etage og eksporterer én `.glb` pr. zone; en validator tjekker, at hver fløj holder sit rum, sit trekantbudget (ca. 15.000 pr. figur gælder ikke; sæt et loft pr. etage) og sine materialer. Binære `.blend`-filer kan ikke flettes, så hver fløj har én ejer ad gangen (cloud-session eller lokal), og scriptet er limen.
4. Blender-scripts kan køre uden for Blender (6.57, pakken `bpy`), så samling, validering og kontrolrender kan køre i skyen; kun det kunstneriske (moduler og unikke rum) kræver den lokale session.

**Næste skridt:** (1) ~~godkend layoutet~~ (ok); (2) ~~vægge og kollision for stueetagen~~ (lavet) og de tre andre zoner (`ZoneDef` med `look: "castle"`, spawn, porte; migration er ikke nødvendig, da figurers zone er tekst); (3) byggesæt og fløje i Blender, fase for fase; (4) monstre, bytte, quests, fraktion for Vampyrfyrstens hof og bossen.

### 6.67 Administratorkommandoen /gå og opgaven til Blender-sessionen

- **`/gå zone`** (kun administratorerne, `GM_ADMINS`): flytter figuren til zonens startpunkt uden port og krav (`transferPlayer`, samme vej som portene). `/gå` alene viser zonerne; kaldenavne: `slot` (`castle_ground`), `krypten`, `askeheden`, `lindevang`. Gemmer som en almindelig zoneovergang. Er til afprøvning af slottet uden niveau 12.
- **`pnpm --filter @onlinerpg/client castle-layout [etage]`** skriver `art/castle/castle_<etage>_layout.json` (rum, døre, trapper, loft og kasserne) til Blender, som `crypt-layout`.
- **Opgaven** til den lokale session (fase 1-4 for stueetagens realistiske model, rammer og aflevering) står i `docs/opgaver/slot-stueetage-blender.md`. Skyen rører ikke `art/castle/`, `build_castle.py` eller de pakkede glb-filer.

### 6.70 Vampyrfyrstens hof: monstre og bytte (analyse og første sæt)

**Hvad er lavet.** Fem familier i en ny fraktion, `vampyrhoffet` (Lindevangs borgere og Hedevogterne er fjender af den; drab tæller i huset Vampyrkulten som Kryptens døde), 11 monstre på niveau 14-16, 18 lejre i stueetagens rum (`CASTLE_CAMPS` i `world/castleWalls.ts`, lagt i databasen af `seedMissingContent`), bytte, nyt udstyr og to nye mekanikker. Du bad om "fire typer af vampyrer" plus fem andre væsner; jeg har læst det som vampyrer i fire slags og så gargoyle, varulv, flagermus og edderkop.

**To nye mekanikker (de eneste, der krævede kode):**
- **Blodsug** (`MonsterDef.leech`, migration 25): monstret helbredes for en andel af den skade, det gør. Det er vampyrernes kendetegn og gør, at man må tage dem hurtigt eller afbryde dem.
- **Tikkende statuser på spillere** (`onHit.value`): blødning og gift fra monstre gjorde ingenting før, fordi skade over tid kun var bygget til monstre. Nu tager en spiller `value` i skade hvert 2. sekund, uden at rustning dæmper den (og kan dø af den). Tidligere `onHit` uden `value` er uændret.

**Vurdering af de fem familier** (model = hvad der skal til for at få dem i spillet; mekanik = hvad vi kan med de regler, vi har):

| Familie | Rolle og mekanik | Model | Vurdering |
|---|---|---|---|
| **Vampyrer** (4 slags + 1 elite) | Blodthrall (14, brutal, lidt blodsug), Vampyrbrud (16, hurtig, meget blodsug, svækker), Blodgarder (16, panser, knuser rustning), Blodalkymist (16, magiker, gift), Bibliotekaren (16, elite, tavs, nøgle). | Menneskemodellen `human_male`/`human_female` med en klasse: angreb og udstyr følger klassen, og de ses allerede i alle stile. En rigtig vampyrmodel (bleg hud, kåber, hugtænder) er et lille Blender-skridt oven på `build_humans.py`. | **Billigst og stærkest.** Kerne af hoffet; hver slags har en tydelig rolle i en gruppe (tank, DPS, caster). Anbefales at bygge først. |
| **Gargoyle** | Statue, der vågner (Trappehallen, Mausoleet): fart 0,7, ca. dobbelt så mange liv som en vampyr, langsomme hårde slag, 12 % bedøvelse. | Stor menneskeskikkelse med vinger og stenhud på det Quaternius-skelet, vi bruger (som zombien). Vinger uden for skelettet bevæger sig ikke; hold dem stive. | **Let.** Spillets regler passer (langsom tank). Det, der mangler, er "statuen, der vågner" (en skjult fjende, der først bliver synlig ved nærhed); den kan laves som en lille ekstra regel senere. |
| **Varulv** | Flokdyr (Den døde have): normal fart, hurtige angreb, blødning 30 %, kalder flokken (16 m). | Overkroppen kan bygges på det menneskelige skelet; lange ben og krum ryg (digitigrad) kan ikke animeres rigtigt uden at røre skelettet, så brug en bred, foroverbøjet krop med pels. | **Middel.** Skal være hurtigere end spilleren for at føles som en varulv, men `speed` stopper ved 1 (en fødsel kan ikke tage to skridt pr. tik); vi kompenserer med korte angrebsintervaller. En rigtig hurtig fjende kræver en lille ændring i `MonsterEntity.moveTowards`. |
| **Flagermus** | Sværm (Vestibulen, Nordgangen): mange, skrøbelige, 14 m social radius, stort blodsug, lille blødning; Vampyrflagermusen er en stor enkelt. | Ikke menneskeformet: kræver eget skelet og egne animationer (flyve, hænge, angribe) og kan ikke bruge `animations.glb`. Quaternius' monsterpakker (CC0) har dyr med egne animationer; det skal tjekkes, at der er en flagermus. Betalte generatorer og Uthana er udelukket. | **Svær at modellere, nem at spille.** Spillet har ingen flyvning: de går på gulvet. Hold dem små og mange. Indtil modellen er bygget vises en lille skeletlakaj. |
| **Edderkop** | Slotsedderkop (14, gift 40 % med skade over tid) og Væverspinder (15, skyder spind på afstand: 30 % rodfæstelse i 3 s). | Også ikke menneskeformet (otte ben): eget skelet og animationer; en CC0-edderkop med animationer skal findes (samme tjek som flagermusen). | **Samme som flagermusen.** Spillet kan alt, hvad de gør (gift, rodfæstelse, afstandsangreb). Rodfæstelse af spillere er ny og er stærk: brug den sparsomt. |

**Rækkefølge for modellerne:** vampyrer (menneskeskelettet, én fil pr. slags eller ens krop med forskellig dragt), derefter gargoyle og varulv (monsterbasen), og sidst flagermus og edderkop, når en CC0-kilde med animationer er fundet. Alle står som `model: "gargoyle"`, `"werewolf"`, `"bat"`, `"spider"`, og klienten viser KayKit-skelettet i deres sted (`KAYKIT_MONSTER_STAND_IN`), indtil modellerne er pakket.

**Niveauer og tal.** Stueetagen er 14-16 (`CASTLE_FLOORS.ground.levelRange`); Askeheden slutter på 12. Tallene følger Askehedens kurve (liv og skade stiger ca. 45 liv og 2,6 skade pr. niveau, rollerne ganger deres egne faktorer), og naturlige monstre uden våben (varulv, gargoyle, flagermus, edderkop) har skade skrevet op med 1/0,75, fordi nærkampsmonstre uden våben ellers rammes af `UNARMED_DAMAGE_FACTOR`. Målt med `pnpm --filter @onlinerpg/server spawns` (uncommon-udstyr, riddere, magikere og skygger, 8 minutter, niveau 14 og 16):
- Enkle lejre (Vagtkasernen, Vestibulen, Spejlsalen, Orangeriet, Trappehallen): alle klasser overlever, 1,4-3 drab i minuttet; skygger drikker flest drikke.
- Hårde lejre (Gildesalen, Biblioteket, Den døde have): solo-riddere og -skygger dør (som ved Askehedens Rastepladsen og Borggård); kun magikeren klarer dem alene. De er lavet til grupper.
- Varulveflokken ved niveau 14 er den hårdeste solo-udfordring; skal den lettes, så fjern en varulv fra `den_doede_have`.

**Bytte.**
- *Skrammel* efter familie: `vampire_fang`, `bat_wing`, `spider_silk`, `wolf_pelt`, `gargoyle_shard` og den sjældne `blood_ruby` (sælges dyrt). Guldet (3-60 for almindelige, 220-340 for eliten) følger niveauet.
- *Drikke:* `blood_flask` (helbreder 220) som afløser for den helbredende drik på niveau 14-16.
- *Udstyr:* "Blodlinjen" (rare, niveau 14-15): klinge, kløver, armbrøst, scepter, hjelm, plade og skinner (`bloodline_*`). Vampyrerne bærer dem sjældent (som alt sjældent udstyr, `GEAR_CARRY_CHANCE`), og de har altid et våben i hånden (fra Askeheden eller Blodlinjen). Vampyrernes udstyr kommer nu fra `MONSTER_GEAR` før klassens (`rollsOf`); landstrygerne er uændrede.
- *Nøgle:* `library_key` fra Bibliotekaren. Døren til Det forbudte bibliotek er låst, se 6.73.

**Mangler (næste skridt).** Vampyrfyrsten (niveau 25) og de øvrige eliter (Fangevogteren, Blodalkymisten, Moderspinderen, Flokføreren) hører til de andre etager og tages sammen med deres zoner. Faktionens NPC'er og quests ("Rens slottets have", "Bibliotekarens nøgle") er heller ikke skrevet. Balancen er kun målt solo og skal prøves af rigtige grupper.

- **Vampyrmodellerne** (fire realistiske modeller oven på menneskeskelettet) er beskrevet som opgave til den lokale session i `docs/opgaver/vampyrmodeller-blender.md`. Modellerne er pakket (6.72), og monstrenes `model` er skiftet til `vampire_*` i `monsterSeed.ts` og i migration 26 (seedet overskriver ikke eksisterende rækker, så migrationen retter dem, der stadig har `human_*`). I de andre stile vises stadig klassens KayKit-figur.

### 6.71 Slottets stueetage: NPC'er og quests

Stueetagen er nu en zone med NPC'er (`npcs: true` på `castle_ground`). I Portbygningen står to Hedevogter-kontakter, som giver en kæde af syv quests (niveau 12-16) med belønninger i fraktionen Hedevogterne:

- **Aksel** (Hedevogternes spejder, slyngel) sælger bandager og drikke; Blodflasken er låst bag Hedevogternes omdømme (≥300). Hans kæde: *Spejderens rute* (besøg Vestibulen og Gildesalen) → *Slottets blodtræl* (6 blodtrælle) → *Sværmen* (8 flagermusvinger og en kæmpeflagermus) → *Stenens vogtere* (2 gargoyler, 3 stenskår; vælg Blodlinjens hjelm, brynje eller benskinner).
- **Frater Anselm** (præst) giver *Spind og gift* (6 spindelvævsstykker, 2 væverspindere) → *Den døde have* (3 varulve) → *Bibliotekarens nøgle* (Bibliotekaren; vælg Blodlinjens klinge, økse, armbrøst eller scepter).

Hver quest kan klares ud fra lejrene (`castleQuests.test.ts` tjekker mål, droppede genstande og antal monstre). Databasetestenes forventninger er rettet til 15 NPC'er og 21 quests; seedet tilføjer rækkerne i eksisterende databaser uden at røre de gamle.

### 6.73 Låsen på Det forbudte bibliotek

Døren i Bibliotekets østmur (x 56, z -22 til -18) er nu et lukket faldgitter (`kind: "gate"` i `castle.ts`), og man kommer kun ind gennem porten `library_door` indenfor den, som kræver nøglen `library_key` (samme mekanik som Kryptens indre port: en port i samme zone med en udgangsport, `library_door_exit`, på den anden side). Nøglen er Bibliotekarens sikre bytte og quest-målet i *Bibliotekarens nøgle*. Nøglen bruges ikke op. Zonetesten tjekker, at gitteret står, at portene lander frit, at man ikke kan gå uden om, og at edderkoppelejren indenfor kan nås fra porten. Nye porte seedes ind i eksisterende databaser uden migration.

**Klassen er hemmelig (rettelse til 6.70).** Menneskemonstrenes klasse (fx "Blodgarder (Ridder)") står ikke længere i navneskiltet: den var for lang til skiltet og røbede, hvad man skulle forvente. Klassen kan kun aflæses af våben og udstyr; navnet er monstrets eget (`MONSTERS[kind].name`).

### 6.82 Frostplateauet (prøvezone) og glat is

Frostplateauet er frostkæmpernes gamle land i det nordlige Gairim, hvor frosten har fortrængt kæmperne, og frostånder, frostalfer og dyr (elg, snekanin, bjørn) har overtaget. Zonen `frost` er en prøve på 240 m, der skal vise, om stemningen rammer, før det store plateau (600 til 800 m, felter og LOD) bygges. Analysen med baggrund, rækkefølge og modelleringsprincipper ligger som et dokument i projektet.

**Landskabet** (`shared/src/world/frost.ts`) er et plateau med bløde bakker og høje fjelde langs kanten. Tre frosne søer ligger i fordybninger med helt flad is og brede, gangbare bredder. Skoven styres af `forestDensity` (støj ganget med `forestClearance`), så der er åbent land, let skov og tæt granskov i pletter; søerne, de to lunde, kæmpernes ruin (en halv stencirkel af monolitter, kæmpetrin og væltede sten) og de tre forladte hytter holdes fri. Der er endnu ingen monstre; de kommer i niveau 15 til 25.

**Adgang:** til afprøvning går porten `frost_pass` fra et skar i Lindevangs bjerge mod nord (x -25, z 86) uden krav; `frost_exit` fører tilbage. Skaret er skåret i `terrainHeight`, så resten af Lindevang er uændret.

**Glat is:** `ZoneDef.ice(x, z)` siger, hvor glat jorden er. På isen nærmer farten sig kun langsomt det ønskede (`CHARACTER.iceGrip`), så man glider, når man starter, stopper og drejer. Den vandrette fart (`vx`, `vz`) er nu en del af figurens tilstand og sendes i `PlayerState`, så klientens genberegning glider præcis som serveren. Terrænets indre kanter i Rapier kan bremse en figur et enkelt trin; derfor nulstiller kun stød mod rekvisitter farten, ikke terrænet.

**Udseende (kun realistisk stil):** `engine/realisticFrost.ts` har et snedækket terræn (sne, fjeld med triplanar tekstur på stejle steder, nålestrø under tæt skov), glitter i sneen, isshader med dybde, revner, bobler og fygesne, og et fælles snelag (`addSnowLayer`), der lægger sne på alle opadvendte flader af graner, sten og ruiner. Snedriver dækker overgangen mellem modeller og sne. `engine/frostSky.ts` har snefald (altid lidt, mere i regnvejr; regnens lyd slås fra) og nordlys om natten. Himlen, solen og tågen er koldere og tættere end i Lindevang. Monolitterne, hytterne og granerne kommer fra Blender-sættet `frost_kit.glb` (6.81).

**Afprøvning uden login:** `?zone=frost&at=22,10&time=11` viser zonen før login med kameraturen omkring punktet (x, z).

**Hytterne (rettet 14/12):** hver hytte står på en flad plade i gulvhøjde (`cabinFloor`), som glider blødt ud i terrænet, så den ikke hænger ud over en skråning. Kollisionen er fem vægge på bjælkernes midterlinjer (`CABIN_LOGS`, x = ±2,2 og z = ±2,7) med en døråbning på 1,8 m i gavlen mod lokal +z (`CABIN_DOOR`). Åbningen er så bred, fordi navigationsgitteret holder 0,55 m fra væggene; med 1,5 m kunne stifindingen ikke komme ind. Lundhytten er drejet til rotY = π/2, fordi en skrå døråbning kun hænger sammen diagonalt i gitteret. Klienten stiller modellen op efter `FROST_CABINS`; en test tjekker, at gulvet er fladt, og at man kan gå ind.

### 6.87 Flere udstyrspladser

Spilleren har nu 17 udstyrspladser i stedet for fem: hoved, ansigt, hals, to ører, skuldre, ryg (kappe), bryst, arme, hænder, bælte, ben, fødder, to fingre samt højre og venstre hånd (`EQUIP_SLOTS` i `items/items.ts`, i den rækkefølge skemaerne viser dem).

**Genstandens plads og udstyrets plads er to ting.** En genstand har en `ItemSlot`, og ringe og øreringe har slagsen `finger` og `ear`, som passer i to pladser hver (`slotsFor`, `fitsSlot`). Tages en ring på med et klik, kommer den i den første ledige finger; er begge optaget, skiftes den første ud. Trækkes den hen på en bestemt finger, sender klienten pladsen med (`{ op: "equip", i, slot }`), og serveren tjekker, at den passer.

**Kun fem pladser kan ses.** Spillets tilstand (`state.ts`), monstres udstyr (`monster_gear`) og NPC'ers udstyr bruger stadig kun de fem synlige pladser (`GEAR_SLOTS`), så de nye pladser giver kun bonusser. De skal have en model eller farve på figuren, før de kan vises.

**Ingen migration.** Udstyret gemmes som JSON i `characters.inventory`; gamle figurer har bare de nye pladser tomme, og `sanitizeInventory` fjerner alt, der ikke passer i sin plads. Spilmesteren kan lave genstande med de nye slags pladser, men der findes endnu ingen i kataloget.

**Skemaerne:** tasken (B) viser udstyret som et gitter med tre pladser i hver række og pladsens navn i de tomme felter; karakterskemaet (C) viser alle 17 pladser i to spalter (krop til venstre, ringe og våben til højre), eller tre spalter på en skærm under 820 px i højden. Skemaets bredde følger indholdet (højst skærmens), så det aldrig skal rulles til siden; navne og bonusser, der er for lange, afkortes, og hele genstanden står i værktøjstippet, når musen holdes over rækken. Våbenlinjen står kun i værktøjstippet.

### 6.88 Frostplateauets beboere: frostalfer, frostånder og dyr

Plateauet har nu 16 lejre med 16 slags væsner i niveau 15 til 25 (`FROST_CAMPS` i `world/frost.ts`, data i `monsterSeed.ts`), bytte, udstyr, tre NPC'er og 14 quests.

**Tre fraktioner.** `frostalferne` starter på 0 (neutrale): alferne angriber ikke, og man kan tale og handle med dem. Et drab koster 40 (`FactionDef.killHit`; 3 gange for elite, 2 for sjældne), så tre drab gør dem fjendtlige (under -100 angriber de), og efter 19 drab (-760) vil de ikke længere handle eller give quests (`npcWilling`). Quests giver standen tilbage. `frostaanderne` (-1000) er alfernes fjender: hvert drab på en ånd giver +5 hos alferne. `plateauets_dyr` (-1000) har `kinOnly`: et dyr kalder kun på sin egen art (`ZoneWorld.kin`), så elgen ikke slutter sig til bjørnens angreb. Snekanin og elg angriber ikke selv.

**Frostalferne** er magikere eller præster med specialiseringerne fra klasserne: Frostalf-adept (17), Frostalf-præst (17), Rimmager (21, Kampmagiker, fryser), Isstrømsmager (21, Bølgemager, sænker farten), Lysvogter (21, Hellig, helbreder sig selv), Frostdommer (22, Straf, tavshed) og Alfevogteren (25, elite). Projektilerne `frost` og `holy` er nye.

**Køn i lejrene.** Kolonnen `models` (migration 27) giver et monster en liste af modelfiler; klienten vælger fast én ud fra monstrets id (`monsterModelFor`), så lejrene blander kvinder og mænd. Indtil Blender-modellerne er bundet, viser den realistiske stil menneskefigurerne som stand-ins (frostånder som brude, kæmpegenfærdet som skeletkriger, dyrene som varulv).

**NPC'er og quests i alfelunden:** Ylvara (præst, ånder og kæmpegenfærdet), Thalion (magiker, kæmpernes sten, rimkrystaller, de forladte hytter og hvorfor kæmperne gik) og Eirlin (jæger og handlende: skind, takker, bjørne). Eirlins bedste varer kræver stand hos alferne (500 og 750).

**Bytte:** skind, takker, frostessens, rimkrystaller og sjældne kæmperuneskår; udstyr af rimvæv (stof), bjørneskind (læder) og kæmpestål (plade), nordlysstave og -sceptre, en rimarmbrøst og granted (`pine_tea`).

**Blender:** `build_frostalves.py` laver de fire frostalfer (magiker og præst, kvinde og mand) ud fra menneskefigurerne: slankere krop, smallere kæbe, spidse ører, kold hud med frostbidte ørespidser, isblå glødende øjne, sølvhår, kåbe med rimfrost forneden og et bånd af glødende runer (stav og skrå grene som på kæmpernes sten), rævepels på magikerne og en nordlysstola med sølvbroderi på præsterne. Detaljerne laves som procedurale knuder og bages med Cycles til tre atlas på 1024 px (hud, dragt, hår: farve, normal, ORM og glød); ansigtets UV-øer får tre gange så meget plads. Pelsen vægtes kun til ryg, hals og kraveben, så den ikke følger armen. Alle fire består rig-testen (31 klip), ca. 13.000-15.600 trekanter og 1,3 MB pakket.

### 6.89 Fakler i venstre hånd og den fremmanede fakkel

**Faklen** (`torch`, slot `offHand`, stak på 5) er modelleret i `scripts/blender/build_items.py` (`torch()`: skæv gren, snor om grebet, kludebundt dyppet i beg, forkullet top med gløder; ca. 1.800 trekanter). Den findes kun i den realistisk stil; de andre stile viser tryllestaven (`KAYKIT_STAND_IN`). Bertil sælger fakler og begklude (migration 28).

**Brændetid:** en frisk fakkel brænder 10 minutter (`burn` på genstanden), men kun mens den sidder i venstre hånd. Resttiden står i `InventoryData.torch`; tages faklen af, får stakken i tasken `burn` med resttiden, og en brugt fakkel stables ikke med friske. Serveren brænder faklen ned hvert tick (`burnTorch`); når den er brændt ud, er den væk. **Begklud** (`pitch_rag`, `torchFuel` 300) giver faklen i hånden 5 minutter mere, højst `MAX_TORCH_BURN` (30 min). At "forlænge tiden" med et forbrugsmateriale er et gæt på, hvad der var ønsket.

**Med stav:** en fakkel kan holdes sammen med en tohåndsstav (staven holdes kun i højre hånd, `fitsBesideTwoHanded`); andre tohåndsvåben går i tasken som før.

**Fremman fakkel** (magiker, niveau 3, 1,5 s cast, 30 s nedkøling, `conjure: "conjured_torch"`): lægger en fremmanet fakkel i venstre hånd i 10 minutter. Det, der sad der (fx bogen), lægges i tasken; er der ikke plads, afvises evnen ("full"). Fremmanede ting kommer aldrig i tasken: de forsvinder, når de tages af, og `withoutConjured` fjerner dem fra det gemte, undtagen når man går gennem en port. Begklude virker ikke på den. Flammen er kold og blålig.

**Lys:** flammen er den levende flamme fra `torchFlame.ts` (med en farvepalet), sat i faklens top og drejet, så den altid står lodret. Lyset er en fast pulje på fire punktlys (`engine/heldTorch.ts`), der flyttes til de fakler, der er nærmest kameraet, så antallet af lys aldrig ændrer sig (ellers skulle alle materialer oversættes igen). Om dagen lyser de svagt, om natten fuldt, som de faste fakler. Ingen skygger fra faklerne endnu.

**Greb:** skaftet går lige gennem knytnæven; i stedet for at dreje faklen bøjes venstre albue oven på animationen (`TORCH_ELBOW`, målt på Quaternius-skelettet), så underarmen peger frem, og faklen står ca. 30° ud fra kroppen og lidt frem med flammen væk fra hovedet. Ikke på døde figurer. HUD'en viser tiden tilbage under livsbjælken.

### 6.90 Udstyr til de nye pladser

Der er 30 nye genstande til de ti nye slags pladser (ansigt, hals, ører, fingre, skuldre, ryg, arme, hænder, bælte og fødder), i tre trin for alle klasser:

- **Trin 1 (niveau 2, almindelig):** Ansigtsklæde, Snor med ulvetand, Kobberørering, Kobberring, Polstrede skulderstykker, Uldkappe, Læderarmskinner, Arbejdshandsker, Læderbælte og Vandrestøvler. Gunnar sælger de seks stykker tøj og rustning, Bertil smykkerne og ansigtsklædet.
- **Trin 2 (niveau 6, usædvanlig):** Benmaske, Sølvamulet, Sølvørering, Sølvring og Hedevandrerens skuldre, kappe, armskinner, handsker, bælte og støvler.
- **Trin 3 (niveau 12, sjælden):** Askemaske, Gløderamulet, Glødende ørering, Askering og Askeskuldre, -kappe, -armskinner, -handsker, -bælte og -støvler.

**Bytte efter monstrets niveau.** Alle monstre undtagen plateauets dyr (elg, snekanin, bjørn …) har én ekstra linje i byttet med en tilfældig genstand fra trinnet for deres eget, faste niveau: 3 % fra niveau 1-4 (trin 1), 4 % fra niveau 5-9 (trin 2) og 3 % fra niveau 10 (trin 3). Eliter og sjældne monstre har dobbelt chance. Linjen ligger i `loot_tables` som alt andet bytte (`accessoryLoot` i `items/loot.ts` laver den til startdata), så den kan ændres i databasen. Trin 2 og 3 rulles der om i en gruppe, ligesom andet usædvanligt udstyr.

**Migration 29** lægger linjen i eksisterende bytterækker (efter niveauet i `monsters`) og trin 1 i Gunnars og Bertils butikker. Rækker, der allerede har linjen, springes over, så den kan køres på en ny database uden at noget kommer dobbelt.

**Styrken** er holdt lavere end brystets og benenes: tøj og rustning giver mest rustning og liv, smykker mest attributter og lidt kraft (kun ringe og trin 3-handsker). Hele trin 3 giver omtrent +34 rustning, +60 liv og +7 % kraft samlet. Balancesimuleringen er ikke kørt med dem.

**Udseende:** genstandene har ingen model endnu og ses ikke på figuren. I tasken får de en enkel tegning efter pladsen (ring, ørering, amulet, maske, skuldre, kappe, armskinner, handsker, bælte, støvler), farvet med genstandens `tint`.

### 6.96 Fangekælderen som zone (kassevægge, inventar og Kældertrappen)

Fangekælderen (`castle_dungeon`, niveau -1 i slottet) er nu en zone, man kan gå rundt i, før Blender-modellen findes. Murene kommer af layoutet i `castle.ts` som på stueetagen, og i den realistiske stil vises Blender-modellen (`REALISTIC_CASTLE_FLOORS` i `realisticCastle.ts` siger, hvilke etager der har en model).

- **Kældertrappen er et zoneskift.** Porten `cellar_down` står foran skaktens låge i Køkkenet, og `cellar_up` står ved trappens fod i Vagtstuen. `castleArrival(etage, trappe)` siger, hvor man lander: foran trappen og med ryggen til den. Kælderen har sin trappe som en massiv trappe op mod nord (`stair_up`) med foden mod syd, lige under skakten på stueetagen. Portene seedes ind i eksisterende databaser uden migration. `/gå kælderen` virker for administratorerne.
- **Inventar med kollision** (`dungeonRooms` i `castleFurniture.ts`): køje og spand i cellerne, vagternes bord og våbenstativer, Fangevogterens alt for store stol, tønder og blodkar i Blodkælderen, pinebænke, kulbækken, jernjomfruer, hjul og hængende bure i Torturkammeret, fade på stativer i Vinkælderen, dissektionsborde og hylder med glas, køjer i Renfields hospital, søjler og bunker af knogler i Ossuariet, sarkofager i Katakombegangen og Slægtens krypt (én er tom). Der er 14 nye `part`-mål i `CASTLE_FURNITURE_SIZES`. De samme tests som på stueetagen gælder: alt står i et rum, fri af mure og døre, og intet overlapper.
- **Kloakrenden** (`dungeonHeight`, `DUNGEON_CHANNEL`): midt i Kloakken er en rende sænket 30 cm, så man kan gå nede i den. Knækkene ligger på terrænets 2 m-gitter, så fysikkens højdefelt og funktionen er ens, og Blender-modellen skal følge de samme punkter.
- **Fakler i Fangegangen** (`corridorTorches`): gangen er 76 m med døre for hver 8 m, så de almindelige fakler blev kun tre. Nu sidder der en ved hver anden cellevæg, skiftevis i syd- og nordsiden. Cellerne har ingen og får lyset gennem tremmerne (Rasmus, 15/12).
- **Loft** (Rasmus, 15/12): kælderen har lukket loft (`roof` på etagen). `generateCastleLayout` lægger en plade (`part: "ceiling"`, 0,5 m) oven på murene over hvert rum. Den ligger over figurernes højde, så vejfinding og bevægelse er uændret, men kameraets kugle støder imod den, så kameraet bliver under loftet og ser rummet indefra. Modellens loft skal derfor ligge i 5 m eller højere; et loft, der går lavere, ville kameraet kunne komme op over. Stueetagen har stadig intet loft.
- **Ingen fjender endnu** (`DUNGEON_CAMPS` er tom). Fjenderne på niveau 12-14 og Fangevogteren (elite) kommer efter modellen.
- **Blender:** `pnpm --filter @onlinerpg/client castle-layout dungeon` skriver `art/castle/castle_dungeon_layout.json`. Modellen bygges med `build_castle.py -- --etage dungeon` i den lokale session og gemmes i `art/castle/castle_dungeon.blend`.
- **Modellen, fase 1 og 2:** scriptet har et eget afsnit til kælderen (`DUNGEON_KIT`, `DUNGEON_FITTINGS`, `dungeon_decor`, `dungeon_details`): 14 nye møbler, egne udgaver af alter, trone og hylde, åbne gitterdøre med fast gitter under buen, gravnicher, knoglevægge, håndjern, afløb, halm og rotter. Stueetagens model er uændret. Rendens mål står også i scriptet (`CHANNEL`) og skal rettes begge steder. Prøvepakket (med loft) fylder kælderen 5,8 MB (grænsen i pakkescriptet er 6,5) med 139.000 unikke og ca. 600.000 tegnede trekanter; stenfigurerne har under halvt så mange trekanter som på stueetagen. Målinger og gennemgang i spillet: 6.97 i `07-grafik-og-blender.md`.
- **Modellens loft** (`dungeon_ceiling`): murede hvælv med gratbuer, gjordbuer og konsoller, ét pr. fag mellem søjlerne i Ossuariet og Slægtens krypt. Cellerne, Pinegangen og hospitalet har rå, ujævne lofter, og Vagtstuen og Fangevogterens kammer har bjælkeloft. Over trappen er en åben skakt. Hvælvene begynder på murkronen i 5 m og går op over layoutets plader; kameraet standser under pladerne, så man ser altid op i hvælvene nedefra. Burene og de to lysekroner hænger i kæder fra loftet.
- **Fakler i Pinegangen og hospitalet** (`painFloorTorches` i `castleFurniture.ts`): to og tre, fordi de almindelige regler ikke giver dem nogen.

### 6.98 Fangekælderens fjender, quests og bytte (niveau 20-25)

Kælderen er slottets dybeste etage og spillets niveau 20-25: Kældertrappen (`cellar_down`) kræver niveau 20 (migration 30 lukker den åbne port i databaser, der allerede har den). Stemningen er gyserens klassikere: det glemte fængsel, rotterne under risten, blodtapning, galeanstalten (Bedlam), Frankensteins dissektionsstue, jernjomfruen, benhuset (Sedlec) og til sidst en tom sarkofag (Dracula, Renfield, Poes Amontillado).

- **Ny fraktion, Den gamle slægt** (`den_gamle_slaegt`): det, Stamfaderen har vakt. Feltet `feuds` gør den fjendtlig med Vampyrhoffet uanset husene, så de to kan slås, når de mødes.
- **20 fjender** i 27 lejre (`DUNGEON_CAMPS` i `castleWalls.ts`), som bliver sværere indad: fangevogtere og kædehunde ved trappen (20), glemte fanger i cellerne og kloakrotter (sjælden rottekonge), blodtappere og blodigler i Blodkælderen (22), Torturkammeret med Jomfruen (sjælden) og eliten Fangevogteren (23), syede rædsler (sjælden kirurg) og gale i Hospitalet, benhuset med knoglekor og eliten Benhusets vogter (24), ghuler og Renfield forvandlet i Katakombegangen og slægtens riddere ved Stamfaderen (25, elite, 14.000 liv, blodsug).
- **Den sorte jerndør** (`black_door`, `black_door_exit`) mellem Pinegangen og Ossuariet kræver Fangevogterens nøglering, som han altid taber. Ingen lejre med aggro når trappens fod.
- **NPC'er:** Ebbe (Hedevogterne, en fange i celle N4) fører kæden, og Renfield (i et hjørne af Hospitalet) vil have fluer. **13 quests:** Aksel sender én ned til Ebbe; Ebbes kæde ender med den tomme sarkofag; de fire huses udsendinge har hver en (Ser Vigdis: ridderen i jernjomfruen, Snerle: blodrubinen, Serafine: velsign benhuset). Stamfaderens hjerte er et valg: Mortimer (Vampyrkulten +500, Lysets Kamp -250) eller Serafine (omvendt); tager man den ene, lukkes den anden.
- **Bytte:** fangevogterens sæt (hjelm, harnisk, benskinner, handsker), tortur- og tapperdragter, pestmaske, skalpel, rottekronen, flueørering, fire episke boss-ting (Vrads klinge, slægtens ligklæde og signet, blodbægeret) og husenes belønninger. Monstrene uden model har stedfortrædere (`REALISTIC_STAND_IN`), indtil Blender-modellerne kommer.
- **Kommer senere (trin 2):** sovende fjender (Jomfruen, knoglesøjlerne, ridderne i sarkofagerne), bossfaser, Fangevogterens kædetræk, den indmurede niche og en valgfri natteboss.

Test: `npc/dungeonQuests.test.ts` (lejre frie og nåelige, ingen aggro ved trappen, alle quests kan klares, hjertets valg).

### 6.99 Fangekælderens særlige evner: sovende fjender, kædetræk og Stamfaderens faser

Monstre kan nu have særlige evner i `MonsterDef.traits` (kolonnen `traits` i databasen, migration 31, som også giver 6.98's rækker dem). Serveren styrer det hele i `MonsterEntity` og `ZoneWorld`; klienten skal kun kende `MonsterState.hidden`.

- **Sover skjult** (`dormant`): monstret er usynligt, kan ikke vælges eller rammes (det tæller som `evading`) og står stille, til en fjendtlig spiller kommer inden for radius. Det råber evt. en linje og træder frem med fødselsanimationen. Jomfruen springer ud af jernjomfruen (3,5 m), Benhusets vogter rejser sig af knoglesøjlerne (6 m), og Slægtens riddere ligger i sarkofagerne (3 m) og lægger sig igen, når de har givet op.
- **Kædetræk** (`pull`): Fangevogteren river et mål, der står 5-18 m væk, hen foran sig og holder det fast i 1,5 s (hvert 12. sekund).
- **Bossfaser** (`phases`): Stamfaderen vækker ridderne ved kampens start (16 m), opløses ved 60 % til seks flagermus (taber intet) og samler sig et andet sted i krypten, når de er døde (højst 20 s), og ved 30 % får han *Det gamle blod* (+30 % skade, hurtigere slag) og en blodtåge, der giver 40 skade i sekundet inden for 7 m. Giver han op, forsvinder sværmen, og faserne begynder forfra.
- **Kun om natten** (`nightOnly`): Stamfaderen ligger kun i sarkofagen om natten i spillets døgn (`dayName` = nat). Om dagen forsvinder han, hvis ingen kæmper med ham; zonen råber, når han er tilbage.
- **Venter:** den indmurede niche i Vinkælderen (murhammeren) kræver et nyt lille rum i Blender-modellen og kommer med trin 3.

Test: `server/src/game/dungeonTraits.test.ts`.

### 6.100 Fangekælderen: Ebbe, de glemte fanger og monstre i murene

- **Ebbe og Renfield manglede:** zonen `castle_dungeon` havde `npcs: false`, så kælderens NPC'er blev aldrig vist. Nu `true` (testen tjekker det).
- **De glemte fanger** er mennesker (`human_male`/`human_female` i laser) i deres egen fraktion, **De glemte** (`de_glemte`), som hverken hoffet eller Den gamle slægt er i krig med. Før blev de slået ihjel af slægtens fjender hele tiden. Migration 32 retter rækken i databaser fra 6.98.
- **Monstre i murene** (gælder alle zoner, `MonsterEntity`): et vandremål vælges nu kun, hvis det er frit i nav-gitteret og kan ses i lige linje fra pladsen (før lå hvert femte mål i kælderen inde i en mur eller et møbel, og monstret blev ved med at skubbe), og monstret opgiver et mål efter 10 s. Uden vej til et mål står et monster stille i stedet for at gå lige ind i muren; i kamp giver det op efter 4 s (fx bag Den sorte jerndør), og kan det ikke finde hjem, sættes det tilbage på sin plads.

Test: `server/src/game/dungeonTraits.test.ts` (45 sekunder i kælderen uden spillere: ingen står inde i en mur, og fangerne er urørte).

### 6.115 Dalen og landsbyen Floddal

Zonen `valley` ("Dalen") er 5 x 5 km og den første store zone. NPC'er, monstre, quests og begivenheder står i 6.139. Hvordan den tegnes, står i 6.116.

- **Landet er formler (`world/valley.ts`):** `valleyHeight`, `valleyWater`, `valleyForest` og `roadDistance` svarer på et vilkårligt punkt, ens på server og klient. Floden er højst 20 m bred og løber fra bjergene ned gennem dalen, en bæk kommer til fra siden, og skovsøen mod syd er 14 m dyb. Skoven skifter mellem tung skov, lysninger og enge; eg og bøg dominerer, pil står ved vandet, gran og fyr spredt og mest i højden.
- **Kollision i felter (`movement/physics.ts`):** træer og sten (`ZoneDef.tiles`) og terræn bygges først, når en figur nærmer sig, og de ældste felter smides ud (højst 400). Resten af zonen findes kun som formler.
- **Vejfinding i vinduer (`navgrid.ts`):** et net over 5 km ville tage for lang tid, så `NavTiles` laver vinduer på 160 m efter behov. Små zoner har ét net som før. `createNavigation` vælger.
- **Vand:** man vader til 1,05 m og svømmer derover med halv fart (`CHARACTER.wadeDepth`, `swimSpeed`). Der er ingen svømmeanimation endnu.
- **Floddal:** byen, markerne og laderne er en plan for sig (`world/floddal.ts`), se 6.125.
- **Porte:** `valley_pass` i Lindevangs østlige bjergpas og `valley_exit` tilbage. `/gå floddal` virker for administratorer.
- **Startzone:** zonens startpunkt er torvet i Floddal. Nye figurer begynder her (6.139); det skiftes med `NEW_CHARACTER_ZONE` i `zones.ts`.
- **Højlandet:** stien mod nordøst ender ved et stenskred i `HIGHLAND_PASS`. Når højlandet bygges, fjernes skreddet i `generateValleyLayout`, og porten sættes dér.

Test: `world/valley.test.ts` (flodens bredde og fald, veje og byen kan gås, svømning, felter, skovens fordeling).

### 6.125 Floddal: byplan, marker og lader

Byen er lagt om efter en enkel plan med ca. 30 bygninger (`packages/shared/src/world/floddal.ts`). Planen er kun data i byens egne koordinater (a langs floden, b væk fra den, torvet i 0,0); `valley.ts` flytter den ud i verden og giver den kollision, og klienten tegner ud fra de samme tal.

- **Gader (`STREETS`):** Storgade langs floden, Brogade fra broen og Kirkegade op til kirken er brosten og mødes på torvet, så man fra broen ser lige op på kirken. Nørregade, Strandgade, smøgerne og markvejene er grus. `plazaDistance` og `gravelDistance` giver afstanden til belægningen, og alle gader indgår i `VALLEY_ROADS` (vejfinding, træer, minimap).
- **Bygninger (`BUILDINGS`):** hvert hus er etager (`[højde, væg]`), tag og tilvalg: fremspring over gaden, sidefløj, trappetårn, kviste, karnap, svalegang, udhæng, udvendig trappe og skilt. Et nyt hus er én linje. `buildingBoxes` giver kollisionen; gavlen har to ekstra kasser, så kameraet ikke går ind i taget.
- **Marker og lader (`FIELDS`, `BARNS`):** hvede, byg, kål, en høstet mark med neg og en pløjet, 50-200 m fra husene, og tre lader på hver sit jævnede stykke jord (`FARM_PAD`). `nearField` og `farmDistance` holder skoven væk.
- **Rekvisitter (`PLACED`, `THINGS`, `FENCES`):** slags, plads og drejning. Målene i `THINGS` er kollisionen.
- **Startstedet** er `FLODDAL_SPAWN` på torvets sydside, fordi brønden står i midten.
- **Test:** `valley.test.ts` prøver, at hver dør kan nås fra torvet, at gaderne er frie, at intet står oven i hinanden, og at markerne ligger fri af skov, vand og veje. Flyt derfor frit rundt i planen og kør den test.

### 6.127 Det forladte kloster og kirkegården

En klosterruin på højen syd for skovsøen, 37 m over vandet. En smal sti går fra badebroen rundt om søen og op til vestportalen; en sidesti fører ind ad kirkegårdens port. `/gå -355 -1700` stiller en administrator foran portalen. Beboerne og deres quests står i 6.139.

- **Planen er data (`world/monastery.ts`):** mure med ruinens overkant og åbninger, støttepiller, murbrokker, inventar og 60-70 grave i klosterets eget koordinatsystem (øst, nord). Kollisionen, planternes spærringer og Blender-modellen læser de samme tal. Filen kender ikke dalen; `valley.ts` spørger den om jorden, skoven, stierne og de faste ting, så byen og klosteret kan ændres hver for sig.
- **Bygningerne:** kirke med vestfront, rosevindue, arkader, korsbue, kor og et 25 m højt, flækket tårn, hvor klokken er faldet ned; korsgang om en gård, som en eg har fyldt; kapitelsal med to stenkister; spisesal med rester af tagværket. Nordre sideskib er styrtet sammen, så man kan gå ind ad flere veje.
- **Kirkegården:** otte slags gravsten, der hælder, er knækket eller sunket, et mausoleum, en sørgende figur, et visnet træ og en jernport, der er faldet af. I dødslygten midt på brænder ruinens eneste lys. Ingen ved, hvem der holder det tændt; det er tænkt som krog til en quest.
- **Døråbninger** skal stå som åbninger i muren og ikke som et hul i overkanten: kollisionen er stykker på 1,6 m, og et smalt hul ville blive lukket.
- **Trappen til katakomberne (`CATACOMB_STAIR`):** ligger i søndre korsarm under det tredelte vindue og går 3,6 m ned mod syd til en hvælvet gang under gavlen, som en låst port lukker. Zonen findes ikke endnu; når den bygges, sættes portalen ved `CATACOMB_GATE`.
- **Huller i jorden:** terrænets kollision er et gitter på 2 m og kan ikke have et skarpt hul. Zonen har derfor to højder: `height` er dér, hvor man står (også på trinene), og `bed` er gitteret, som er sænket omkring hullet. Faste kasser (`kloster_gulv`) lægger gulvet tilbage og er samtidig skaktens vægge. Hvert trin er tre små i kollisionen; hele trin satte figuren fast på vej op.

Test: `world/monastery.test.ts` (gulvet er fladt, man kan gå til alle rum og graven, skoven bliver uden for murene, åbningerne passer, man går gennem portalen og ikke gennem muren).

### 6.139 Floddal som startzone: folk, quests, monstre og begivenheder

Nye figurer begynder på torvet i Floddal (`NEW_CHARACTER_ZONE`). Figurer, der findes i forvejen, bliver, hvor de er. Alt er data, der lægges i databasen som andet startindhold, også i en eksisterende database.

- **Folk (`npc/floddalNpcs.ts`):** 17 i og ved byen og Lambert ved klosteret. De står ved det hus, de hører til, og pladserne regnes ud fra byplanen, så de flytter med. Ansigterne (`NPC_LOOKS`) er opskrifter fra 6.137 og ligger kun i koden, så de kræver ingen migration.
- **Quests (`npc/floddalQuests.ts`):** 25 quests i tråde fra niveau 1 til 9: byen, markerne, møllen og laderne, Kragebanden, kirkegården, skoven, søen og klosteret. *Bud til Ingrid* fører videre til Lindevang. Quest-xp er sat, så en spiller, der laver dem alle, når niveau 10-11 næsten uden ekstra jagt.
- **Monstre:** 15 nye med faste niveauer 1-10 i 20 lejre (`world/floddalCamps.ts`). Lejrene holder afstand til by, porte og veje, så man selv vælger kampen. Undtagelsen er de døde og klosteret, hvor målet netop er farligt. Dyrene er deres egen fraktion og taber ikke smykker.
- **Esbens kærre:** fra broens sydside til skovsøen og tilbage, fra niveau 7. Der er halvanden kilometer til klosteret.
- **Begivenheder (`world/floddalEvents.ts`, `TownEvents` på serveren):** seks faste (12 minutter, +20 % xp og guld) med 10-20 minutters pause. Valget følger spillernes niveau og dag eller nat. De kræver ikke spilmesterens AI, men tæller med i dens grænse. De skrives ikke i dagbogen, og nyheden vises kun i Dalen, for ellers ville de fylde for meget.
- **Ydelse i en stor zone:** fredelige monstre hviler, når ingen spiller er inden for 120 m, og de andre ved 220 m (6.169), og klienten bygger først figurer, når man er tæt på. Et vejfindingsvindue tager op mod 0,3 s at bygge; derfor genbruges et færdigt vindue, hvis punktet ligger højst 35 m fra dets midte, og serveren bygger vinduerne ved lejrene på forhånd lige efter start (`warmNavigation`).

Test: `npc/floddalQuests.test.ts` (pladser, trygge veje, vej til alle mål, xp-forløbet) og `server/src/game/townEvents.test.ts`. Flyttes et hus eller en lejr, så kør den første.

### 6.140 Levende by i Floddal: folk med dagsrytme

41 af byens folk går rundt og passer deres (`shared/npc/townsfolk.ts`). De er pynt: De giver ingen quests, kan ikke angribes og findes ikke på serveren. Hvor de er, og hvad de laver, regnes ud fra verdens ur, så alle spillere ser stort set det samme uden trafik på nettet.

- **Dagen:** Torvet har boder om formiddagen, konerne henter vand og handler, håndværkerne arbejder ved deres hus, børnene leger, og om aftenen er der musik og øl ved kroen. Hver regel har klokkeslæt, årstid, ugedag og om den gælder i regn. Passer ingen regel, er man hjemme.
- **Året:** Markfolkene sår om foråret, slår hø om sommeren, høster om efteråret og hugger brænde om vinteren. Om vinteren har folk kappe, skulderslag, handsker og varme støvler på. Majfest, sankthans, høstfest og juleaften samler byen om brønden (kl. 18-23.30).
- **Natten:** To vagter om dagen, otte andre om natten, med fakler, på runder og ved broen. En skikkelse lurer i krattet og løber, når man er inden for 12 m. Ved en begivenhed stiller alle ti vagter op mellem fjenden og byen. Klienten kender begivenheden på monstrene ved dens plads, for listen over begivenheder går kun til spilmestre.
- **Rejsende:** Kræmmeren, pilgrimmen og karavanefolkene Bork og Ulla, som går hele vejen til Karavanepladsen (6.141) og tilbage. Runder følger ægte tid, så de også gås, når uret er stillet i stå.
- **Veje (`townWalks.ts`):** Et net af gaderne med en ring om brønden. Smalle pladser har mellempunkter (`via`). Testene går alle ruter igennem og fanger huse, hegn og vand i vejen, så kør `townsfolk.test.ts` efter ændringer i byplanen.
- **Klienten (`townsfolk.ts`, `folkLooks.ts`):** Højst 16 figurer inden for 75 m, bygget én ad gangen; resten er kun et punkt. Man taler til dem med F eller et klik, og de siger selv noget i en taleboble, når man går forbi. Porte, hjemsten og bytte går forud for snak på F.
- **Bevægelser og redskaber:** Ni nye klip (`WORK` i `human/clips.ts`) og tolv redskaber tegnet af koden (`human/tools.ts`). De kan ses i menneskelaboratoriet. Klippene regnes først ud, når de skal bruges.

### 6.141 Karavanepladsen og hjemsten

**Lejren** ligger ca. 2,4 km oppe ad flodvejen mod nordøst, omtrent halvvejs til det lukkede pas. Så langt fra byen har man brug for et sted at sælge, købe og genopstå. Den er en handelsplads for karavanerne, ikke en by: en stribet pavillon, telte, vogne og boder i en ring om et bål, og en kort sti ned til vejen.

- **Planen er data (`world/tradeCamp.ts`)** som byens (6.125): `campPoint(a, b)` regner fra bålet, a langs vejen og b væk fra den. Skoven holder afstand, og kollisionen kommer fra tingenes mål. Tingene mures af koden som i Floddal, ikke af modeller.
- **Seks folk (`npc/tradeCampNpcs.ts`):** Yrsa leder karavanen, og Halvdan, Signe, Ragna og Torkil sælger våben, rustning, smykker og proviant til og med niveau 8. Ulrik holder vagt.
- **Hjemsten:** en rejst sten med runer på torvet i Floddal og en i lejren. Står man ved den og trykker F, bliver den ens hjem. Runeringen er gylden ved den valgte sten og blålig ved de andre, og kortet viser dem med ⌂. Dødsskærmen siger, hvor man vågner.
- **Valget gælder kun i den zone, stenen står i.** Dør man i en anden zone, vågner man ved dens egen start som før. Ellers kunne en hjemsten bruges som gratis rejse mellem zonerne. Serveren kræver, at man lever og står ved stenen, og valget gemmes på figuren (`respawn_point`, migration 34). Uden et valg er alt som før.

Test: `world/tradeCamp.test.ts` (plads, afstand til vejen, vej til alle folk) og `server/src/game/homestone.test.ts`.

### 6.142 Orkernes spor: niveau 10-15 omkring Karavanepladsen og de meget sjældne

**Historien:** det var ikke bjerget, der lukkede passet. Jernkæbeklanen graver sig gennem stenskredet fra højlandet, og deres fortrop er allerede i Dalen. Den tæller vogne, køber kort over Floddal af Kragebanden og vækker de døde i højen med trommer. Invasionen er ikke bygget; alt peger på, at den kommer, og den sidste quest slutter med, at Floddal er advaret.

- **Sporene (`world/orcs.ts`, tegnet i `orcThings.ts`)** bliver tydeligere, jo tættere man er på passet: en kold bålplads over byen, en totem hos Krage-Per og en ved skovsøen, en brændt vogn, faner ved vejen og frisk jord, hakker og trommer foran skredet. Alt er data med plads og mål, så kollision og tegning følges ad, og skoven holder sig væk.
- **Trommerne (`warDrums.ts`)** høres kun om natten, op til knap 2 km væk og dumpere på afstand. Fortroppen slår, og somme tider svarer nogen bag skredet. Lyden regnes ud i browseren, så der er ingen fil.
- **Monstre:** kragesmuglere (10), gråbjørne og jernkæbespejdere (11), højkrigere (12), jernkæbekrigere (13), sejdmænd (14) og løjtnanten Vorgul Halvkæbe (15; Grashk selv er flyttet til Jernborgen, 6.155) i 12 lejre (`world/orcCamps.ts`). Lejrene ligger 130 m eller mere fra Karavanepladsen og kan ikke se vejen.
- **Quests (`npc/orcQuests.ts`):** 12 fra Karavanepladsens folk. Hovedsporet er *Spor i græsset* til *Før skredet giver efter*. En spiller, der laver dem alle fra niveau 10, ender på 15-16.
- **Begivenheder (`world/orcEvents.ts`):** fire for niveau 9-15 efter samme regler som Floddals (6.139).
- **Meget sjældne monstre:** hvert almindeligt monster i Dalen har en navngiven slægtning, et niveau højere og med godt dobbelt så meget liv. Hver fødsel har 0,7 % chance (`RARE_SPAWN_CHANCE`); Gamle Labbe beholder sine 2 %. De taber altid noget godt, og de fleste har en genstand, der kun findes hos dem.
- **Spilmesteren** får nu lejrene grupperet efter zone og fraktion i stedet for en række pr. lejr. Prompten var vokset over sin grænse på 60.000 tegn, og grupperingen siger det samme på mindre plads.

Orkernes figurer (`orc_scout`, `orc_warrior`, `orc_shaman`) er beskrevet i 6.143. Test: `npc/orcQuests.test.ts`.

### 6.145 Vild natur i Dalen: dyr, årstider og nattens væsner

Mellem byen, lejrene og Karavanepladsen var der langt mellem livstegn. Nu bor der dyr i 80 flokke, og om natten kommer andre frem. Arterne står i `combat/wildlifeSeed.ts` og pladserne i `world/wildlife.ts`.

- **Niveauer** følger rejsen fra byen: 2-6 omkring Floddal (rådyr, hugorme, vildsvin), 6-9 i midten og ved skovsøen (hinder, ulve, sorte hugorme) og 10-12 mod vest (orner, fjeldulve, kobberorme). Hver plads har et fast niveau som alt andet. Flokkene holder afstand til veje, marker og questlejre, og `world/wildlife.test.ts` vogter det.
- **Årstiderne:** Slangerne ligger ved vand og kun om dagen, og de er i dvale om vinteren. Vildsoen har grislinge forår og sommer og forsvarer dem. Om efteråret samles brunstige kronhjorte, og de angriber selv. Om vinteren kommer vinterulvene ned mod Floddal, og rådyrene søger til markerne. De nye bjørne går i hi, men bjørnene, som questene spørger efter, bliver ude, så ingen quest går i stå.
- **Natten:** Kolde lys svæver over vandet og sænker farten på den, de rammer; dødningelysene ved højen er deres stærkere slægtninge. Goblinerne kommer op i flokke, og høvdingen Snotgab (elite, niveau 8) sidder ved sin hule. Nisserne er neutrale: de passer gårdene og skoven, siger noget efter årstiden, når man går forbi, og slår kun igen. Der er flest ved gårdene om vinteren.
- **Sky dyr (`skittish`)** løber, når man kommer for tæt på, og flokken følger med. En spurt varer ca. 4,5 sekunder, og bagefter må dyret hvile i 6, så også en nærkæmper kan nå det. Flugten bøjer hjemad, før snoren er brugt op. Kronhjorten vender sig og stanger, når den bliver ramt. **Ulve jager (`hunts`)** hjortevildt, når de har fred for spillere.
- **Tiden (`spawns.active`, migration 35):** En række kan gælde om dagen eller natten og i bestemte årstider. Dyr kommer og går kun, når ingen er tæt på, og aldrig midt i en kamp. Uden værdi gælder rækken altid, så gamle rækker er uændrede.
- **Figurerne:** Tolv modeller lavet i kode med `build_wildlife.py` og `build_goblins.py`; de firbenede deler skelet, pels og klip i `wild_kit.py`. Lyset er isåndens lygtemand (6.89). Kun nisserne har taleboble (`monsterChatter.ts`), så den ikke mister sin virkning.
- **Spilmesterens prompt** røg igen over sin grænse. Monstrene står nu grupperet efter fraktion på korte linjer, som lejrene gør, og rækker med en tid er udeladt, fordi de kan være tomme.

Test: `world/wildlife.test.ts` og `server/src/game/wildlife.test.ts`.

### 6.146 Vagter: NPC'er, der kæmper, og neutrale og fraktionsløse monstre

NPC'erne var kulisser: en røver kunne stå og slå på en spiller foran Palle, uden at han løftede sværdet. Nu kan en NPC have betegnelsen **vagt**. Den går til angreb på rivaler og på det, der er fjendtligt af natur, og de går til angreb på den. Det er grundlaget for begivenheder, hvor byen selv er med.

- **Hvem der slås med hvem (`combat/hostility.ts`)** er ét sted: Er en af de to vagt, slås de, hvis den ene fraktion er erklæret fjende af den anden, eller hvis den anden selv ville angribe en fremmed. Hjorte, sky dyr og neutrale er ikke fjender. To almindelige monstre slås som før kun, når deres huse eller fraktioner er i krig, ellers ville Dalen være én stor slagmark.
- **En vagt er en figur i zonen som et monster** (`server/src/game/guards.ts`) med samme kamp, snor og hjælp fra kammeraterne. `NpcDef.guard` peger på en monstertype med mærket `guard`; navn, udseende og udstyr er NPC'ens. Palle, Ulrik og Hedda er vagter, og frostalfernes Lysvogter og Alfevogteren har mærket som monstre.
- **Floddals ti vagter** gik før kun på klienten. Nu styrer serveren dem ud fra samme plan som før (6.140): post, runde, fakkel om natten og hjem ad gaderne. Når ingen spiller er inden for 220 m, går de ikke, men sættes hen, hvor de skal være. Under en begivenhed i byen løber alle ti derhen og ser fjender på 32 m afstand.
- **At falde:** En vagt, der dør, er væk i et minut, og zonen får det at vide. Imens kan man ikke tale med NPC'en. Man taler med den dér, hvor den står, ikke hvor den plejer at stå. Den taber ikke sit udstyr.
- **Spillere og vagter:** En vagt angriber en spiller, dens fraktion er fjende af. Omvendt kan man kun slå på en NPC-vagt i det tilfælde, eller når den allerede har fat i en. Ellers kunne en ny spiller lukke for byens quests ved et uheld med et hvirvelhug.
- **Belønning:** Har andre end spillere gjort skade, skal spillerne have gjort mindst en fjerdedel for at få erfaring, bytte og quest. Så må vagten gerne give det sidste slag, men man kan ikke stå og se på. Vagterne er seje og slår moderat, så de holder stand, og spillerne gør forskellen.
- **Midt i en kamp** husker et monster, hvem der ellers slår på det, og vender sig mod vagten, når han gør mere skade end den mest truende spiller. En provokation holder stadig.
- **Neutral (`traits.neutral`)** kan sættes på ethvert monster: det angriber ingen, men slår igen. **Fraktionsløs (`fraktionslos`)** er det samme for dem, der ikke hører til nogen: ingen anseelse at vinde eller miste, og den står ikke i fraktionsvinduet. Eksemplet er den omvandrende lejesvend (niveau 9) to steder ved landevejen. Angreb på et område går uden om neutrale, der intet har gjort, og Tab springer dem over; man skal klikke på dem.
- **Spilmesteren** kan give et monster `neutral` og gøre en ny NPC til vagt (`guard`), så den kan lave et slag om en post.

Test: `server/src/game/guards.test.ts`.

### 6.155 Jernborgen, og døre der kan åbnes

Grashk Jernkæbe er level 20 og har sit eget fort i en fjeldskål i Dalens nordøstlige hjørne (x -1325, z 2075). Den gamle lejr på bakken holdes af løjtnanten Vorgul Halvkæbe (level 15).

**Fortet** (`shared/world/fort.ts`) er 76 x 100 m med mure af stammer, seks tårne og tre gårde. Målene bruges både til kollision (`fortBoxes`) og af klienten (`engine/orcFort.ts`), så de kan ikke komme ud af trit. Tingene i gårdene er `ORC_SITES` "fortet". En sti (`jernstien`) går fra vejen lige før skredet op til porten. Jorden jævnes af `fortGround`.

| Dør | Nøgle | Hvem bærer den |
|---|---|---|
| Hovedporten, mod syd | Hovedportens nøgle | Vorgul i den gamle lejr |
| Smedeporten til mellemgården | Druggas nøgle | Drugga Essemester (18) i smedjen |
| Kæbeporten til tingpladsen | Kæbenøglen | Gammelmor Skygga (19) i sejdhuset |

Vejen går altså i zigzag gennem fortet, og hver nøgle ligger foran den dør, den åbner. Barakken, smedjen, sejdhuset og porten i den gamle lejr har døre uden lås.

**Døre** (`shared/world/doors.ts`, `server/game/Doors.ts`, `client/src/doors.ts`):
- F åbner og lukker. En låst dør kræver kun nøglen udefra; indefra kan den altid åbnes, så ingen bliver lukket inde. Nøglen bruges ikke op.
- En åben dør er åben for alle i zonen (`ZoneState.openDoors`) og falder i efter 60 sekunder, men ikke mens nogen står i den.
- En lukket dør spærrer for figurer, kamera, blik og vejfinding. Orkerne åbner ikke døre og hører ikke et kald om hjælp gennem en lukket port. Vejfindingens gitter deles af alle rum, så dørene lægges ovenpå for hvert rum (`DoorNavigation`).
- En ny dør er en post i `DOORS` og et hul i muren på mindst 2,4 m. Portene mellem zoner (`gates`) er noget andet og er ikke ændret. Lydene (slå, hængsler og brag, forskellige for porte og brædder) er fra ElevenLabs (6.154) og afspilles af `engine/doorAudio.ts`.

**Orkerne:** murskytter (16), jerngardister (17), blodsejdere (18) og Grashks livvagter (19), hver med en meget sjælden slægtning. Holdene kommer igen efter 4 minutter. Grashk har 4600 liv, tilkalder jerngardister og en blodsejder og taber episk udstyr (level 20). Kampens opbygning er som i 6.152.

**Quests:** "Løjtnanten på bakken" (før: Grashk Jernkæbe) gælder nu Vorgul og giver hovedportens nøgle. Derefter følger fem nye fra level 15 til 19: "Røgen i nordøst", "Gennem porten", "Hånden bag stålet", "Navnene i benet" og "Grashk Jernkæbe". Sporet bærer en spiller fra level 10 til ca. 20.

**Databasen:** migration 39 retter Grashk, hans bytte og plads og den ændrede quest. Resten er nye rækker fra startdataene. Spilmesteren får ikke stederne bag murene som forslag, for en begivenhed dér kan ingen nå uden nøgle.

Test: `server/src/game/doors.test.ts` og `shared/src/npc/orcQuests.test.ts`.

### 6.156 Dyrenes revirer og elledansen

Dalen har ca. 900 dyr og nattevæsner (før ca. 260), og de går rundt i stedet for at stå ved en plads. En række i `spawns` kan have et revir i kolonnen `territory` (migration 40):

| Felt | Betydning |
|---|---|
| `route` | rundturens punkter `[x, z]`; den er lukket |
| `together` | flokken følges ad (ulve, hjorte, soen med de små, gobliner). Ellers går hvert dyr for sig, spredt ud over turen (bjørne, vildsvin, slanger, lys) |
| `restless` | hviler aldrig (lygtemænd og kolde lys) |
| `dance` | danser i en ring med denne radius i stedet for at gå |

**Sådan går de** (`server/game/territories.ts`): hver flok har et sted på turen, som flytter sig, hviler og somme tider vender om, og dyrene holder sig ved det. Er ingen spiller inden for 230 m, regnes kun stedet frem, og dyrene sættes derhen, når nogen nærmer sig. Derfor er de sjældent, hvor man så dem sidst, og det koster næsten intet. Er en hel flok død, kommer den igen et sted på turen, som ingen ser. En skræmt flok løber videre ad turen.

**De bevogter reviret:** arter med `traits.territorial` (`radius`, `say`) stopper op, vender sig og truer i 5 sekunder, når en fremmed kommer for nær. Går man, sker der ikke mere; bliver man, angriber de. Klienten får hændelsen `threat` (TacticEvent) med boble og lyd.

**Pladserne** lægges af `pnpm --filter @onlinerpg/server territories` (ca. 3 minutter), som skriver `shared/world/wildlifeTerritories.ts`: tæt langs vejene og spredt langt ude, tørt og frit, uden for vejens, markernes, folks og lejrenes rækkevidde og mindst 230 m fra Jernborgens midte. Niveauet følger afstanden fra Floddal som i 6.145. **Efter en udrulning** ligger rækkerne i databasen efter id: køres scriptet igen, skal en ny migration først slette de gamle rækker, ellers er begge sæt der.

**Elledansen:** ni ringe med syv ellepiger (level 9, fredelige) i lysninger ved skovbrynet om natten. Trinene og lyset står i 6.183. Kredsen af svampe (`engine/fairyRings.ts`) ses også om dagen. Slår man en af dem, forsvarer hele ringen sig.

**Belastning:** med otte spillere spredt i Dalen tager et tik ca. 8 ms i skyen, og uden spillere 0,1 ms. Zonens tilstand fylder ca. 85 KB om natten og 135 KB med fuldt hus, så `Encoder.BUFFER_SIZE` er 256 KB. Klienten henter først figur og navneskilt, når et dyr er inden for synsvidde (`ViewOptions.lazy`).

Test: `server/src/game/territories.test.ts` og `shared/src/world/wildlife.test.ts`.

### 6.158 Lejrbål og lysende kugle

Ud over faklen (6.89) er der to nye måder at få lys på: et bål, der bliver stående, og en kugle, der følger med.

**Brænde** (`firewood`) sælges af alle, der sælger fakler (migration 41 lægger det i de butikker, der allerede står i databasen). Bruges det fra tasken ved et bål, lægges ét stykke på; ellers bliver tre stykker til et nyt bål foran figuren. Tallene står i `shared/src/campfire.ts`:

| | |
|---|---|
| Nyt bål | 10 minutter |
| Et stykke brænde | 5 minutter mere, højst 30; lægger også et halvt udtrampet bål til rette |
| Regn | brændet går 1,5 gange så hurtigt |
| Gløder | 2 minutter uden lys og uden genopstandelse; mere brænde puster liv i dem igen |

Hver spiller har ét bål pr. zone. Det kan kun tændes i det fri, ikke i vand, på is, under tag, midt i en kamp eller tæt på folk, porte, hjemsten og andre bål.

**Genopstandelse:** den, der tænder bålet, genopstår ved det, og andre vælger det med F. Et bål, der brænder, går forud for hjemstenen (6.141) og zonens startplads, men kun i sin egen zone. Går det ud, gælder hjemstenen igen, og vælger man en hjemsten, er bålet valgt fra. Bålet husker sine gæster på navn, så valget holder, når man logger ud og ind. Det ligger kun i hukommelsen: lukker rummet, fordi alle er gået, brænder det videre på uret, men en genstart af serveren slukker alle bål.

**Monstrene** (`fireMood`): dyr, også de fredelige, og frostens ånder holder sig 9 m fra ilden, og de opdager ikke den, der sidder ved den. Slår man på dem, slår de igen. Alle andre fjendtlige bliver lokket til: hvert 12. sekund er der en chance (størst om natten) for, at den nærmeste, som hører til inden for 20 m (28 m om natten), går hen og tramper bålet ud, højst to ad gangen. Bålet holder til seks slag. Ser monstret en spiller på vejen, angriber det ham først, og bagefter går det hjem. Bosser, eliter, vagter og neutrale er ligeglade. Et bål langt fra lejre er altså sikkert, og et bål lige uden for en lejr er det ikke.

**Den lysende kugle** (`light_orb`, niveau 3, magiker og præst) er en status uden virkning i kampen. Den varer 15 minutter, og kastes evnen igen, slukkes den. Magikerens er blå, præstens gylden. Den svæver 3,25 m oppe, over navneskiltet, så lyset falder bredt ned omkring figuren.

**Lyset i klienten:** fakler, bål og kugler deler puljen på fire punktlys i `engine/heldTorch.ts` (`addGlow`), så antallet af lys i scenen aldrig ændrer sig. Er der flere, får de nærmeste lyset. Lydene (`engine/fireAudio.ts`) er en løkke med knitren og enkelte lyde, når der kommer brænde på, og når nogen tramper.

Test: `server/src/game/campfires.test.ts` og `shared/src/campfire.test.ts`.

### 6.160 Handelsvejen, Barnas og Humbai, og goblinpagten

**Historien:** Barnas-goblinerne har sat sig på den nye handelsvej fra Floddal til Dalens nordvestlige ende. Udbryderne Humbai har slået lejr længst mod nord. Så længe de to er i krig, har Floddal fred. Går de sammen, kan kun orker og mennesker i fællesskab holde byen.

**Stederne** (`shared/world/goblins.ts`, tegnet i `client/engine/goblinThings.ts`): `handelsvejen` i `VALLEY_ROADS` fortsætter markvejen og går 2,1 km op til Barnasborg. Barnas har bommen, røverlejren, vejposten, krigslejren og borgen; Humbai har forposten, hovedlejren og udkigsposten. Ved Tingstenen, grænselandet, står de to over for hinanden og slås (først rigtigt fra 6.166). Dyrenes revirer er lagt om uden om det hele (migration 43 fjerner de gamle rækker). Husk ved kortarbejde: +x er vest, og +z er nord.

**Fraktionerne:** `goblinerne` hedder nu Barnas-goblinerne og omfatter også nattens gobliner og Snotgab. `humbai` begynder på 0 og angriber kun dem, der er på kant med dem; et drab koster 40. Monstrene står i `combat/goblinSeed.ts` (niveau 8-13, Barnas Guldtand er elite 13). Humbai er Barnas-goblinen med ny tekstur (`pnpm --filter @onlinerpg/client goblin-humbai` og derefter `realistic-monsters`).

**Den fælles trussel** (reglerne i `shared/goblinPact.ts`, tilstanden i `WorldState.goblins`, kørt af `WorldService`): en måler fra 0 til 100, som alle på serveren flytter.

| Det sker | Truslen | Under pagten |
|---|---|---|
| Tid | +0,5 pr. minut, når en spiller på mindst niveau 7 er i Dalen | -0,5 pr. minut, altid |
| Barnas-goblin falder | -0,2 til -0,5, elite -6 | -1, elite -10, Barnas selv -20 |
| Humbai falder | +1 | -1 |
| Jernkæbeork (højst niveau 15, ikke elite) falder | 0 | +2 |
| Goblinquests (`QUEST_SHIFT`) | -3 til -10 | -3 til -10 |

Nyheder kommer ved 40 og 70. Ved 100 er pagten sluttet, og den varer, til styrken er 0; så begynder truslen igen ved 10. Under pagten slås Barnas og Humbai ikke med hinanden, Humbai angriber alle, der ikke er mindst "Venligt" hos dem, orkerne er i krig med begge, og orkerne lader spillere og vagter være, til de selv bliver angrebet. Jernborgens folk og elitefjender holder ikke våbenhvilen. `TownEvents` vælger angrebene i `world/goblinEvents.ts` (niveau 7 og op, nord for byen) med 5-8 minutters pause; begyndere får stadig byens almindelige begivenheder.

**Folk og quests** (`npc/goblinNpcs.ts`, `npc/goblinQuests.ts`): Toke Vejmester, Zirka og Pik hos Humbai, orkernes udsending Morga og Asmund. Ni quests i niveau 7-12; ingen kræver, at pagten er sluttet eller brudt. Goblinerne og orken er vagter (6.146), og `guardView` tegner nu vagter med deres egen monstermodel.

**Visning:** måleren står i fraktionsvinduet (O), og pagtens styrke i ruden med begivenheder. Administratoren prøver det med `/pagt`, `/pagt 95`, `/pagt start` og `/pagt slut`.

Test: `shared/src/goblinPact.test.ts`, `shared/src/npc/goblinQuests.test.ts` og `server/src/game/goblinPact.test.ts`.

### 6.161 Fag: minedrift og smedning i Dalen

De to første af otte planlagte fag. Reglerne ligger i `shared/src/crafting/`, serveren afgør alt i `server/game/crafting.ts`, og vinduerne er i `client/ui/Crafts.tsx`.

- **Man lærer af det nye.** Første gang giver tredobbelt erfaring, hver gentagelse 10 % mindre, ned til 25 %. Det, der er ti trin for let, lærer intet. En test holder øje med, at den nysgerrige når niveau 10 mindst dobbelt så hurtigt som den, der gentager. Meningen er, at fagene ikke skal belønne den samme bevægelse tusind gange.
- **Tre slags fremgang.** Fagniveau 1-30 åbner opskrifter. Fire håndelag pr. fag (trin 1-5) vokser af de greb, man bruger, og gør dem sikrere. Værkbogen husker, hvad man selv har opdaget: metallernes varme, emnernes sind og årernes steder.
- **Smedning** er fem greb ved Brands ambolt. Hvert emne har et skjult sind, som første linje antyder, så intet fast forløb er bedst til alt. Under 60 i form er skrot. Kvaliteten er grov, god, fin eller mester (90, 100, 108 og 115 % af tallene), og kun et mesterværk kan få et navn. Efter tre gange kan man lave en ting på rutinen, op til ti ad gangen, et trin under ens bedste og næsten uden læring.
- **Minedrift** er at vælge, hvornår man stopper. Årerne ligger i Dalens egne klipper, afgjort af klippens plads, så der er intet nyt i databasen. Man banker, og klangen fortæller, om der er en åre, eller hvor den nærmeste er. Hvert lag giver mere og slider på loftet. Falder det ned, mister man en del af udbyttet. En åre er tømt i 40 minutter, men kun for den, der tømte den.
- **Udstyr med egne data.** En genstand kan nu bære `made` (kvalitet, mester, metal og navn) i tasken, på kroppen og i handel. Alt andet udstyr er stadig kun et id, og gamle tasker læses som før. To ting stables kun, hvis `made` er ens.
- **Gemmes** i taskens `pouch` og i `characters.skills.crafts` (6.159), så der er ingen ny migration. Fagniveau er 1-30 og ikke sporingens 1-100, fordi niveauerne åbner opskrifter.
- **Økonomi:** Brand sælger kul, skæfter og hærdeolie, men aldrig metal. Smedede ting har lav værdi hos købmændene, så der ikke kan smedes guld. Spilmesteren må ikke dele dem ud (`crafted`).
- **Lyde:** genbrug af lyde fra 6.154. Egne lyde til ambolt og hakke mangler.
- **Til afprøvning** (administratorer): `/fag smedning 12 [håndelag 1-5]` og `/materialer [antal]`. Ambolten: `/gå 1874 -139`. En kobberåre: `/gå 1512 39`.

### 6.163 De seks andre fag, bytte til fagene, og quests

Skrædderi, træarbejde, juvelkunst, alkymi, madlavning og runekunst bygger oven på 6.161: samme niveauer, håndelag, værkbog, kvalitet og rutine.

**Hvert fag er sin egen gåde.** Reglerne deler rammen `BenchRules` (`shared/crafting/bench.ts`); serveren sender det, der kan ses og gøres, og klienten tegner det (`client/ui/Workshop.tsx`), så et skjult tal aldrig når ud til spilleren.

| Fag | Sted i Floddal | Gåden |
|---|---|---|
| Skrædderi | Hedvigs klippebord | Læg mønsterdele på et skind med huller, tynde og fine steder. Vælg sting efter, hvor hårdt sømmen trækker |
| Træarbejde | Hallas høvlebænk | Følg årerne stykke for stykke. Det, man ser, passer ikke altid; lyset afslører det |
| Juvelkunst | Sunnivas slibebord | Hver facet giver ild og spænding. Stop, før stenen springer |
| Alkymi | Marens kedel | Et kort i tåge. Hver urt flytter bryggen sin egen vej, og virkningerne skal findes |
| Madlavning | Kroens ildsted eller et brændende lejrbål | Hold varmen, rør i tide, og find rettens bedste krydderi |
| Runekunst | Eskils skrivepult | Dyb skrift vækker runen. Den kalder undervejs, og svarer man forkert, bliver den vild |

`bench.test.ts` spiller fagene igennem: den kloge skal nå klart bedre kvalitet end den, der trykker tilfældigt, og intet fast forløb må slå den, der ser efter.

**Hemmeligheder.** Repoet er offentligt, så alkymiens steder og retternes bedste krydderi må ikke stå i koden. De regnes ud fra `WorldState.secret`, som serveren trækker én gang pr. verden.

**Bytte til fagene** (`harvest.ts`) regnes ud af fjendens familie, når den falder, og ligger ikke i byttetabellerne: så giver også nye monstre og spilmesterens egne noget. Alle med del i drabet får deres eget. Tilkaldte monstre og vagter giver intet. Dyr giver kød, skind, sener og horn, edderkopper silke, slanger gift, udøde ben og æterstøv, orker jern, gobliner kobber og sten. Skrammel som ulveskind og hugtænder kan skilles ad (`SALVAGE`).

**Sjældne grundstoffer** (én pr. slags fjende: vildhjerte, gravglød, krigsstål, alvetåre, blodsten, evig rim og skæv lykke): 30 % hos eliter, 22 % hos sjældne monstre og under 1 % hos resten; intet fra fjender ti niveauer under en. Lagt i et arbejde giver de tingen et træk, og de går aldrig tabt, hvis det mislykkes.

**Sankning** (`gather.ts`): træer giver grene (20 minutters hvile), og urterne gror efter stedet (25 minutter), natlys kun om natten. Hvilen gælder kun den, der tog.

**Runer** (`runes.ts` i shared og på serveren): en sætning på et stykke udstyr, fx "når du rammer, slår ilden ud". Højst tre virker ad gangen, med 2,5 sekunders fælles hvile; "når du er hårdt såret" én gang i minuttet. Vildskab gør en rune stærkere, men giver også uventede udfald. **Omskrevne evner** (`skills.formulas`) er lettere, tungere, hurtigere eller med ekko, altid med en ulempe; 1 plads og én mere for hver 10 niveauer. Klient og server regner prisen med `castCost`.

**Mad og bryg** giver stats i 20-60 minutter, én af hver slags (`skills.tonics`, gemmes med udløbstid). Den, der laver mad, deler med dem, der sidder inden for 9 m.

**Quests** (`npc/craftQuests.ts`, id'er med `fag_`): 28 i niveau 2-12, fire pr. mester: skaf råvaren, lav det første stykke, en jagt og et svendestykke. Seks af de syv jagter giver et sikkert sjældent grundstof. Nye måltyper: `material` og `craft`; belønningen kan være materialer. De er ikke med i spilmesterens katalog, fordi prompten har et loft.

**Database:** migration 44 giver varulvene deres eget skind (`werewolf_pelt`), som før delte id med ulvens.

**Til afprøvning** (administratorer): `/materialer 30`, `/fag alkymi 12 3` osv. Hedvig `/gå 1850 -134`, Halla `/gå 1857 -142`, Sunniva `/gå 1756 -106`, Maren `/gå 1749 -102`, kroen `/gå 1803 -105`, Eskil `/gå 1840 -131`.

**Hvem svarer på F?** Arbejdet går forud for byens folk, for smedesvenden Rolf står 1,2 m fra ambolten hele dagen og tog tasten i den realistiske stil. Mellem værkstedet og mesteren vinder den nærmeste (`benchFirst`), og teksten på skærmen spørger samme sted, så den altid siger det, F gør.

Test: `shared/src/crafting/bench.test.ts`, `shared/src/npc/craftQuests.test.ts` og `server/src/game/crafts.test.ts`.

### 6.165 Langsommere tempo, sjældnere udstyr og fire mønter

**Hvorfor:** En figur nåede niveau 30 på omkring 400 drab, og questene gav 93 % af erfaringen. Undervejs faldt der omkring 42 usædvanlige og 15 sjældne ting, så et godt sværd var bare det næste sværd. Målet er, at et niveau skal kunne mærkes, at en sjælden ting skal huskes, og at det farlige skal betale sig bedre end det sikre. Fjenderne er ikke gjort stærkere; det skal først overvejes efter en ny måling, for dårligere udstyr gør kampene hårdere af sig selv.

**Tempo** (`combat/stats.ts`): De tre første niveauer er som før. Derfra stiger kravet jævnt til 3,6 gange det gamle ved niveau 23, i alt ca. 594.000 erfaring mod 189.000. Drab giver 0,6 og quests 1,6 gange tallet i indholdet. Faktorerne ligger i koden, så tallene i databasen er urørte. Fjender over ens niveau giver 20 % mere pr. niveau, op til 60 %. Eksisterende figurer beholder deres niveau og erfaring. Orkquestene fra niveau 10 til 19 kræver nu omkring 250 drab ved siden af, hvis man intet andet laver; derfor skal man nu bruge egnens andre quests.

**Fund** (`items/loot.ts`): `GEAR_CARRY_CHANCE`, `GEAR_DROP_CHANCE` og `GEAR_LINE_FACTOR` bestemmer, hvor ofte udstyr falder. Målt med koden giver niveau 1-25 omkring 6 usædvanlige og 2 sjældne ting på 520 almindelige drab, foruden bosser og quests. Navngivne sjældne fjender er mere gavmilde. Fjender fem niveauer under spilleren giver kun almindeligt udstyr, penge og materialer.

**Bosser** (`items/bossLoot.ts`): En boss er en elitefjende. Den giver udstyr én gang i døgnet pr. figur. Chancen for noget episk er 4 % og stiger 1 procentpoint for hvert forgæves forsøg, i snit omkring ti sejre. Den første sejr giver et valg mellem tre sjældne ting, som figurens klasse kan bruge; valget venter på figuren, til det er taget. Erfaring, penge, nøgler og materialer kan hentes hver gang. Standen ligger i `characters.skills.bosses`, så der er ingen ny kolonne. Den episke ting er personlig og rulles der ikke om i en gruppe.

**Butikker:** Udstyr til salg er højst usædvanligt. Reglen ligger i `shopEntries`, så den også gælder rækker, nogen lægger i databasen. Det, Eira, Rolf og Eirlin solgte, kommer nu fra tre quests med samme krav som før (`npc/meritQuests.ts`). Migration 45 rydder butikkerne og retter de replikker, der lovede varerne. Nordlysvesten er ny, så skygger og barbarer også har noget at komme efter hos Eirlin.

**Mønter** (`coins.ts`): Kobber, sølv, guld og platin, 100 af hver til den næste. Ét gammelt guld er ét sølv, så ingen er blevet fattigere: 1.520 guld vises som 15 guld og 20 sølv. Pungen, priserne og byttet regnes i kobber, mens indholdet i databasen står i sølv. En gammel taske med `gold` omregnes, når den læses, og gemmes med `copper`, så det kan kun ske én gang.

**For let at få penge?** Ja. Med det nye tempo og de gamle beløb ville en figur tjene omkring 47.000 på drab alene mod 16.000 før. Monstre har derfor 35 % af beløbet på sig, quests giver 60 %, og handlende giver det halve af værdien. Målt fra niveau 1 til 30 giver det ca. 34.000 sølv, omtrent som før, men fordelt på næsten tre gange så mange kampe. Priserne er de samme. Fra niveau 26 kommer der stadig meget ind (ca. 30 sølv pr. drab), og der mangler noget dyrt at bruge penge på; det er det næste, der bør ses på.

### 6.166 Barnas og Humbai støder sammen

**Hvorfor:** de to lejre i grænselandet stod 48 m fra hinanden, men goblinerne så kun 12-13 m. Derfor slog de to klaner sig næsten aldrig, selv om 6.160 lovede det.

**Grænselandet:** lejrene ved Tingstenen er rykket ind på 20 m (ved 27 m gik der tit et halvt minut uden kamp), er vokset til seks mand hver og kommer igen efter 30 sekunder. Migration 46 fjerner de to gamle rækker, så startdata lægger de nye.

**Patruljerne** (`shared/world/goblinPatrols.ts`): 15 rundture med dyrenes vandring (6.156). Syv er omstridte: en bande fra hver klan går den samme tur uden pauser, og de går hver sin vej rundt (`Territory.way`), så de altid mødes. Gik de samme vej, fandt de aldrig hinanden. De otte andre hører til én klan: Barnas langs handelsvejen, Humbai om deres egne lejre. Ruterne lægges af `pnpm --filter @onlinerpg/server goblin-patrols` (under 10 sekunder) i `goblinPatrolRoutes.ts` og går uden om vand, marker, folk, andre lejre og byen. Er rækkerne udgivet, skal en migration fjerne `valley_gobpat_%`, før et nyt sæt udgives. Et id må højst være 40 tegn; ellers springes rækken over.

**Syn og råb:** klanerne ser hinanden på 20 m (`CLAN_SIGHT`), og de råber af og til, når de går løs. Reglen om, at en spiller skal gøre 25 % af skaden for at få noget for et drab, er den samme.

**Klanslag** (`CLAN_EVENTS`): tre begivenheder i niveau 8-15 ved handelsvejen, Tingstenen og forposten, hvor begge klaner er med i samme flok. De vælges ikke under pagten, og da holder alle patruljer også fred.

Test: `server/src/game/clans.test.ts` måler, at de faktisk slås i den rigtige dal, og `shared/src/world/goblinPatrols.test.ts` ser på ruterne.

### 6.167 Banken i Floddal

**Hvad:** kontoens figurer deler én bankboks med 60 pladser. Man sætter mønter, genstande og hele rygsække ind hos bankmester Severin og henter dem igen med en hvilken som helst figur på kontoen. Det er gratis. Nøgler og materialepungen hører til figuren og kan ikke sættes ind.

**Fyldte tasker** (`shared/items/bank.ts`): en rygsæk, man har på, sættes ind med alt, hvad der er i den, og fylder én plads. Den kan tages på ryggen igen, som den er, eller tømmes ting for ting uden at tage den ud. Er den tom, er den en almindelig taske igen. En fyldt taske kan ikke ligge løst i en anden taske; bærer man allerede fire, siger banken det.

**Intet må fordobles eller forsvinde** (`server/game/BankService.ts`): to af kontoens figurer kan være i spillet samtidig, også i hver sin zone, så der er kun ét eksemplar af boksen i hukommelsen, og begge ser den ændre sig. Figuren og boksen gemmes i samme transaktion, og alle figurer gemmes gennem den samme kø, så en gammel taske aldrig skrives efter en ny. Er databasen nede, bliver det i køen, og figuren kan ikke hentes, før det er gemt. Boksene ligger i `account_banks` (migration 47). En NPC bliver bankør med `npcs.bank`, så den næste bank kan få sin egen.

**Huset** (`shared/world/bankHouse.ts`, `client/engine/floddalBank.ts`): kvadersten, fire søjler og en gavltrekant med navn og mønt mod Brogade. Målene bruges af både kollision, dør og tegning. Dobbeltdøren åbnes med F som dørene i Jernborgen (6.155). Indenfor er der ternet gulv, løber, lysekrone, en skranke med messinggitter fra væg til væg og bagved den runde hvælvingsdør mellem bokse og regnskabsbøger. Huset tegnes i koden som resten af byen; der er ingen ny model.

**Under tag** (`client/engine/shelter.ts`): regn og sne tegnes i en kasse om kameraet og faldt derfor også i hallen. Dråber og fnug under bankens tag springes nu over, inventaret bliver hverken vådt eller hvidt, og der gror ikke græs på gulvet. Lysene indenfor brænder dag og nat og rækker kun 9 m, så de ikke skinner ud gennem væggene.

### 6.176 Fagquests er deres egen slags

Fagenes quests (6.163) brugte de samme ti pladser som resten, så de stod i vejen for historien. Nu er der to slags (`questKind` i `shared/npc/questLog.ts`), hver med sine egne ti pladser og sin egen tæller for klarede. En fagquest kendes på, at dens id begynder med `fag_`, så der skal hverken en ny kolonne i databasen eller en migration til, og gamle figurers quests deles rigtigt med det samme.

Almindelige quests har gule mærker, fagets har grønne (`QUEST_COLORS` i `client/engine/CharacterView.ts`): over hovedet, på minimappet, i samtalen og i questloggen, som har et afsnit til hver. En mester kan have begge dele, og så står de to mærker ved siden af hinanden. En quest i gang er dæmpet, og fagets er da grågrøn.

Test: `shared/src/npc/craftQuests.test.ts` og `client/src/npcs.test.ts`.

### 6.183 Elledansens trin og magiske lys

Elledansen (6.156) var en rolig rundgang uden lys. Den skulle være mere levende og tydeligt magisk, uden at Dalen bliver tungere.

**Trinene** (`client/src/human/ringDance.ts`): én frase på 14,4 sekunder. Først rundt hånd i hånd, så løber alle ind mod midten med løftede arme, og til sidst snurrer de to halvdele på skift, mens de andre holder kredsen åben. Halvdelene er klippene `Human_RingDance` og `Human_RingDance2`, og figurens id afgør, hvilken den hører til. Klippene følger serverens ur (`setPose(klip, ur)`), så alle spillere ser det samme på samme tid. Ringen går 0,8 m/s (`DANCE_SPEED` i `territories.ts` og `RING_SPEED` i klienten; en test holder dem ens, ellers glider fødderne).

**Lyset** (`engine/fairyLight.ts`): mønster i duggen, lysslør langs svampene, gnister, et varmt skær i midten, når de samles, og spor efter hænderne. Styrken følger, hvor mange der danser, og hvor mørkt det er: slår man dem i flugt, går lyset ud. Der er kun ét sæt, som flyttes til den nærmeste ring (inden for 180 m). Det oplyser figurerne gennem faklernes faste lyspulje, så der ikke kommer et nyt lys i scenen. Sporene efter hænderne ses kun inden for 28 m, fordi figurer længere væk ikke bevæges i hvert billede (6.180).

**Kjoler og hår** (`engine/dressFlow.ts`) svinger i shaderen oven på skelettet. Skørtet hænger fra hoften i stedet for at følge benene, ellers viklede det sig om dem i et snurr. Bukserne under kjolen fjernes, og støvlerne er skåret til lave sko.

**Pris:** højst 7 tegnekald mere med svampene, og omkring 0,1 ms regnearbejde pr. billede (målt i skyen uden grafikkort; ikke målt på et rigtigt grafikkort).

### 6.185 Urterne er modelleret hver for sig

Urterne (6.163) var samme skabelon i seks farver. Nu har hver art sin egen opbygning (`client/engine/herbs.ts`) efter den rigtige plante, så man kender dem på formen og ikke kun på teksten:

- **Røllike:** fjerdelte blade og flade skærme af små kurve med gul midte; hver tredje er svagt rosa.
- **Brændenælde:** savtakkede blade i kryds, hængende rakler og brændhår.
- **Mynte:** rødlige kantede stængler, krusede blade og kranse af lilla blomster.
- **Skovsvamp:** rørhatte i alle aldre med net på stokken, i mos og visne blade.
- **Bulmeurt:** fligede blade, blege tragte med violette årer og mørk bund, og frøkrukker under dem.
- **Natlys:** slyngtråde, hjerteblade og store kroner med stjernefold. Lyset kommer nede fra bunden og følger mørket.

Alt er regnet ud: ingen filer og ingen teksturer. Bladenes årer, svampens skjolder og mosset tegnes i shaderen ud fra, hvad fladen er (`mark`). Der er tre udgaver af hver art, og størrelse, drejning og farve følger stedet, så en plante ser ens ud hver gang.

**Pris:** en klynge tæt på har 7.000-34.000 trekanter, men der står sjældent mere end et par stykker inden for de 17 m, hvor den udgave bruges. Derefter tager en grov udgave over (under 4.500), som begynder på de samme tilfældige tal for hver stængel (`restart`), så planten ikke springer. Nettene bygges først, når arten er i nærheden. Hvad der gror hvor, er ikke ændret.

Test: `client/src/engine/herbs.test.ts`.

### 6.188 Udstyr til niveau 30: fire sæt

Over niveau 14 var der huller: nogle våbentyper fandtes slet ikke, og fra niveau 25 var der næsten intet. Nu er der 183 nye genstande i fire sæt, så alle klasser kan fylde hver plads på hvert trin. Hele listen dannes i `shared/src/items/arsenal.ts` ud fra fire beskrivelser (`ARSENAL_TIERS`), så et nyt trin er én ny beskrivelse og ikke 50 nye linjer.

| Sæt | Niveau og kvalitet | Findes hos | Udseende |
|---|---|---|---|
| Jernborgen (`orc`) | 16, usædvanlig | orkerne | råt, groft stål, rust, knogle og rødt stof |
| Frostalferne (`rime`) | 22, sjælden | Frostplateauet | lyst stål, sølv, hvidt træ og is |
| Jætterne (`giant`) | 26, sjælden | grave og krypt | blåsort stål, bronze, sten og runer |
| Stamfaderens slægt (`blood`) | 30, episk | Stamfaderens kælder | sort stål, forgyldning og rubiner |

- **Tallene** følger `itemBudget` som alt andet udstyr; våben har samme forhold mellem skade og fart som deres type.
- **Tempoet fra 6.165 gælder.** Sættene er nye linjer i de samme tabeller og dæmpes af de samme faktorer. De episke falder fra bosserne (én gang i døgnet, 4 % og 1 mere pr. forgæves forsøg) og meget sjældent fra Slægtens riddere.
- **Migration 48** tilføjer linjerne i `loot_tables`. En linje, der allerede står der, lægges ikke ind igen, så rettelser i databasen bevares.
- **Spilmesteren** får ikke sættene på sin liste: de skal findes og ikke gives som belønning, og listen ville fylde for meget.
- **22 ældre genstande** på niveau 14-24 havde lånt en grå standardmodel. De bruger nu sættenes modeller.

**Modellerne** er 72 våben, skjolde og hjelme: 18 typer i fire sæt, bygget af `scripts/blender/item_arsenal.py` oven på `build_items.py`. Overfladen laves i `item_wear.py` og bages til farve, normalmap og et samlet kort for skygge, ruhed og metal. Slid på æg og kanter, ridser, buler, rust, snavs i fordybninger og runer ligger altså i teksturerne og koster intet ekstra i spillet. Ruhed, metal og skygge bages i halv størrelse; forskellen kan ikke ses, og det halverer bagetiden. `--skitse` tegner formerne uden at bage, og `--only "orc_*"` tager et udvalg.

**Rustningen** på figurerne kan ikke bages, fordi den formes efter hver krop. Den får i stedet slid i shaderen (`human/materials.ts`): plader har buler, ridser, snavs og rust ved kanterne, læder har revner og blanke steder, stof har pletter, og alt er mudret forneden. Lyst og sortlakeret stål ruster næsten ikke. Det gælder alle figurer med rustning, ikke kun de nye sæt. Et sæt kan vælge snit og kantfarve pr. plads (`visual.style` og `visual.trim`).

### 6.189 Krypten under klosteret (første udkast)

Trappen i klosterets søndre korsarm fører nu ned i en egen zone, `catacombs`, til niveau 10-15. Den gamle krypt under Lindevang (`crypt`) er uændret og bliver, til Lindevang lukkes, fordi de lave quests bruger den. Porten kræver niveau 10 og questen »Den sorte abbed«.

Man går fra rum til rum, og hvert rum giver nøglen til det næste. Nøglerne falder altid, er ens egne og bliver på nøgleringen. Stenkredsen er knudepunktet, så vejen tilbage efter et dødsfald er kort: man genopstår i forkammeret og går direkte gennem de navnedøre, man har åbnet før.

| Rum | Niveau | Fjender | Giver |
|---|---|---|---|
| 1 Forkammeret | 10 | Lydløse lægbrødre | Navnebogens løse side |
| 2 Stenkredsen | 10 | De lyttende (sover skjult) | Lytterens sten |
| 3 Nischegangene | 11 | Navnløse døde og hviskere | Aftryk, der åbner både 4 og 5 |
| 4 Benhuset | 12 | Bensamlere, **Benskriveren** | AL |
| 5 Bodskælderen | 13 | Lænkede brødre, **Kældermesteren** | DE |
| 6 Kulen | 13 | De kaldte (sværm) i bunden | - |
| 7 Skriverens kapel | 14 | Skriverånder, **Den sidste skriver** | MAR |
| 8 Sarkofaghallen | 14 | Kongens hird (sover skjult) | Hirdens segl |
| 9 Kongens gravhøj | 15 | **Kongen uden navn** og fire af hirden | trappen op til klosteret |

- **AL og DE sidder på to døre efter hinanden** i gangen nord for Stenkredsen, så Benhuset og Bodskælderen kan tages i den rækkefølge, man vil.
- **Gulvet falder undervejs:** forkammeret 0, de øvre rum -4 og alt fra Kulens bund -9. Ned i Kulen går man ad rampen i nordvest.
- **Startdata:** porte, fjender, bytte og spawnpunkter lægges ind i en eksisterende database af sig selv. Der er ingen migration.
- **Fælles klodser:** murene fra den gamle krypt er flyttet til `world/cryptBlocks.ts`, og `build_crypt.py --zone catacombs` bygger modellen med de samme materialer plus pulte, bænke, reoler og navnetavler. Kør `crypt-layout catacombs`, `crypt_surfaces.py` (kun første gang; stenfladerne er ikke i git), `build_crypt.py` med `--export` og `realistic-crypt catacombs` efter ændringer i layoutet. `.blend`-filen er ikke i git; den kan altid bygges igen.
- **Loft:** `CEILINGS` i layoutet er de 18 felter med hvælv. De er også kollision (`part: "ceiling"`), så kameraet bliver under dem. Modellens hvælv stiger med afstanden til nærmeste mur eller søjle (`crypt_decay.py`): tønder i gangene, og i rummene løber de ned på søjlerne med ribber af kilesten. De 11 steder i `RUBBLE` er hvælvet styrtet ned med rødder i hullet og en dynge, man må gå udenom.
- **Forfald:** murene buler og er skallet af ind til kernen, bånd, piller og buer er lagt sten for sten og mangler stykker, og søjler og gulv er ujævne. Alt det er kun i modellen; kollisionen er stadig kasserne.
- **Overflader:** `crypt_surfaces.py` former fem stenflader som højdekort og bager farve, normalmap og ruhed. Skygge i kroge og hjørner bages i Cycles til hjørnefarven `COLOR_0` sammen med fugt, mos og sod, så den koster ingen ekstra teksturer. Modellen fylder ca. 16 MB og har ca. 720.000 trekanter i 38 tegnekald (første udkast: 6 MB og 232.000).
- **Billeder:** `--scene F` gemmer den færdige scene, så flere udsnit (`--views`) kan tegnes uden at bygge igen.
- `/gå krypten` fører nu hertil; den gamle hedder `/gå lindevangskrypten`.

**Mangler endnu:** kongens kamp om spillerens navn (nu har han kædetræk, vækker hirden ved 70 % og bliver stærkere ved 35 %) og eget billede på indlæsningsskærmen. Styrken er regnet ud fra fjenderne omkring og ikke afprøvet i kamp.

Test: `shared/src/world/catacombs.test.ts` går krypten igennem med kun de nøgler, man har fundet, og tjekker, at rummene åbner i den rigtige rækkefølge.

### 6.195 Lamberts quests i krypten

`shared/src/npc/cryptQuests.ts`. Linjen begynder, når "Den sorte abbed" er afleveret, og følger rummene (6.189):

| Niveau | Quest | Mål |
|---|---|---|
| 10 | Trappen, han låste | 3 lydløse lægbrødre, siden på læsepulten |
| 10 | Dem, der stadig lytter | 8 lyttende |
| 11 | Navne i støv | de seks navnetavler |
| 12 | Regnskabet i Benhuset | 4 bensamlere, Benskriveren |
| 13 | Kældermesterens kæder | 6 lænkede brødre, Kældermesteren |
| 13 | Det, der ånder | 8 kaldte, Ansgars brev i Kulen |
| 14 | Den sidste skriver | Den sidste skriver, Navnebogen |
| 14 | Navnet, der mangler | siden med Lamberts navn på alteret, 6 hirdmænd |
| 15 | Kongen uden navn | kongen, revnen bag tronen |
| 15 | Læs det højt | bogen til **Alban** (Brødrenes bedekrans) **eller Eskil** (Ring af levende blæk) |

- **Steder, man læser:** et besøgsmål kan have teksten `found`. Den skrives i chatten, når man når stedet, så tavler, pult, brev og revne fortæller noget, uden at man skal trykke på dem.
- **Valget:** kravet `{ type: "quest_not", quest }` gør, at den ene quest lukker den anden. Har man taget imod begge, falder den anden ud af loggen, når den første afleveres (`QuestLog.complete`). Bogen er her kun fortælling og ikke en genstand, så den ikke kan sælges eller smides væk, og man aldrig sidder fast.
- **Navnebogen** som genstand falder kun fra Den sidste skriver, mens man er på vej til at aflevere den (migration 53 lægger linjen i en database, der allerede har byttet). Questene, genstandene og resten kommer fra startdata.
- **Nøglerne** til dørene falder stadig fra fjenderne, så man kan gå i krypten uden quests.
- Styrke og tempo er ikke prøvet i spil. Lambert ændrer ikke sin hilsen bagefter.

Test: `cryptQuests.test.ts` (kæden, målene, vejen til hvert sted, bogen og valget).

### 6.196 Ravneskoven, etape 1: landskabet uden fjender

Ny zone `ravenwood` på 3 x 3 km til niveau 12-22. Den afløser med tiden Lindevang og Askeheden og løfter sig mod Frostplateauet med Vampyrslottet på kanten. Etape 1 er kun landskabet: der er ingen fjender, folk eller quests endnu.

Skovvejen er 4,3 km og stiger 360 m fra Dalens pas (60 m) til slottet (420 m). Vejen er den røde tråd: hvert område tager noget fra spilleren (lyset, lydene, sigten, farverne), til der på Kanten er åbent, hvidt og helt stille.

| Område | Niveau | Skoven | Luften |
|---|---|---|---|
| Skovbrynet | 12-13 | bøg og eg, gyldent | klar; fugle og insekter |
| Den Tavse Skov | 13-15 | store ege, tæt | halv sigt, grønligt; dyrene tier |
| Sortemosen | 14-16 | døde træer og fyr, fem sorte huller | lav, tæt tåge og kortest sigt |
| Den navnløse by | 15-17 | tilgroet lysning | falmet og diset |
| Ravnebakken | 16-18 | nøgne, døde træer | næsten uden farve; ravne |
| Granlien | 17-20 | tætte graner op ad lien | koldt og mørkt |
| Kanten | 19-22 | næsten bar | længst sigt, ingen lyde |

- **Samme teknik som Dalen.** Det, der skiller de to landskaber, står i et `Land` (`engine/land.ts`): højde, skov, vand, farver og luft. `valleyLand.ts` er Dalen og `ravenLand.ts` Ravneskoven; resten af `valley*.ts` tegner begge. Et nyt stort landskab kræver altså et `Land` og en formel i shared, ikke en ny motor.
- **Luften (`Air`)** glider mellem områderne og styrer dis, sigt, farver, lysstyrke og hvor meget dyrelivet høres.
- **Terrænet** er en formel i `shared/world/ravenwood.ts`, så server og klient er enige. Områderne er vægte, der altid giver 1 tilsammen, så intet skifter brat.
- **Ny træart `snag`:** et dødt træ uden løv hele året. Det låner egens bark.
- **Skovvejen er en rigtig færdselsåre** og skal kunne kendes fra stierne: 5 m bred, fasttrådt jord med to hjulspor, der er trykket ned og holder på vandet, optrådte kanter, en milesten for hver 300 m og et vejskilt, hvor en sti går fra (`ravenRoadMarks`). `ravenLane` siger, hvor på tværs af vejen et punkt ligger; det skifter jævnt over midten, så sporene bliver skarpe i et terræn med 2 m mellem punkterne.
- **Havet** ligger mod vest og fortsætter ud over zonens kant. Bølgekammene følger kysten, bliver stejle på lavt vand, brækker ca. 40 m ude og løber op ad sandet. Samme formel (`surf` i `valleyWater.ts`) løfter fladen og giver lys og skum, og vinden gør søen højere. Bølgerne er kun til at se på: serveren regner stadig med stille vand i højde 0.
- **Stranden** er sand, hvor kysten er lav, med vindriller, tangrand og en våd kant. Den falder 6 cm pr. meter, så bølgerne har noget at løbe op ad. Høj kyst er stadig klippe lige ned i vandet.
- **Slottet** er en silhuet (`ravenCastle.ts`) ud fra samme plan, `RAVEN_CASTLE`, som kollisionen bruger. Der er lys i hvert femte vindue. Spirene ender i jernspidser, og de store har en flagermus som vindfløj; der må ikke være kors på en vampyrs slot. Porten er lukket, til slottets indgang flyttes hertil (etape 6), og passet til Frostplateauet er spærret af et skred.
- **Adgang:** en port i Dalens vestlige pas ved siden af porten til Lindevang, fra niveau 12. Startdata lægges selv ind; der er ingen migration. `/gå ravneskoven` virker for administratorer.
- **Afprøvning uden login:** `?zone=ravenwood&time=17.5&at=60,660&view=60,12,230` viser slottet. Den Tavse Skov er `at=-620,-250`, mosen `at=150,-985&view=75,25,180`. Om vinteren dækker sneen farverne; brug fx `&date=10-9-20`.

**Mangler endnu:** eget billede på indlæsningsskærmen (det er lånt fra slottet), stederne ved vejen (byens ruiner, kroen; lejren og tømmerpladsen kom med 6.197), egne lyde og måling af farten på et grafikkort.

Test: `ravenwood.test.ts` lader en figur løbe alle veje og begge broer; `ravenLand.test.ts` tjekker luften, slottet mod kollisionen, broernes dæk og havet langs hele stranden. Kysten tjekkes også for trin i terrænet, hvor bækken og åen løber ud.

### 6.197 Ravneskoven, etape 2: Skovbrynet

Det første område (niveau 12-13) har fået folk, dyr og quests. Det er stadig et sted, man kan være, men kun om dagen: spilleren skal nå at holde af lejren, før skoven bliver tavs.

- **Skovvagtens lejr** (`world/ravenCamp.ts`): gærde med én åbning mod Skovvejen, bjælkehus, to hytter, udkigstårn med klokke, bål, boder, hjemsten (`skovvagten`) og de fire huses udsendinge under hver sit banner. Spilleren kommer ind i zonen her. **Hugstens tømmerplads** ligger længere nede; i alle de fældede ege går en sort ring gennem veddet.
- **Dag og nat** (`world/ravenSpawns.ts`): om dagen skovulve, oldensvin og hjorte i god afstand fra vejen og lejren. Om natten mørke ulve i større flokke, også helt op til gærdet, og en hugstnisse på tømmerpladsen. Hjemstenen er altid uden for rækkevidde.
- **Folkene** er nye (`npc/ravenNpcs.ts`): Torunn leder Skovvagten, Rikke og Tjalfe handler. Skovvagten hører under Hedevogterne, så anseelse derfra gælder her. Lindevangs og Askehedens folk og quests er urørte, til de gamle zoner lukker (etape 8).
- **15 quests** (`npc/ravenQuests.ts`) fra vejen ind til det brev, en ravn har lagt på den sidste milepæl. To valg lukker hver en anden quest: brænd brevet eller gem det, og lad saltsyderne få de tre gamle ege eller red dem.
- **Tegningen** (`engine/ravenThings.ts`): hver ting i `RAVEN_THINGS` har en tegning, resten lånes fra Floddal og Karavanepladsen. Røg fra skorstene og bål er nu sin egen klasse, `ChimneySmoke`.
- Ingen migration: nye rækker lægges selv ind fra startdata.

**Mangler endnu:** ravnen er en enkel figur uden bevægelse, der er ingen nye lyde, valget om brevet bruges først i en senere etape, og kampens sværhed er ikke prøvet i spil.

Test: `ravenCamp.test.ts` (åbninger, gærde, hjemsten), `ravenQuests.test.ts` (folk, rundture, rækkevidde, kæden og valgene) og `ravenLand.test.ts` (tegningen mod kollisionen).

### 6.200 Ravneskovens beboere, dag og nat

Hele Ravneskoven har fået fjender, der passer til de syv egnes niveauer (12-22). Om dagen er skoven farlig på en måde, man forstår; om natten er den noget andet.

- **Dagen** (`combat/ravenDwellers.ts`): krybskytter, fældesættere, pelsjægere og ulvejægere; klanløse gobliner, som hverken Barnas eller Humbai vil have; skov-, gran- og fjeldbjørne; og grævlinger, der passer sig selv, til man kommer for tæt på. Menneskene og goblinerne hører til De fredløse, så der er ingen ny fraktion.
- **Natten:** de døde fra egnens egne steder (galgedøde ved Galgeegen, moselig ved Offerpælene, de navnløse i byen, ravneædte ved Ravnetræet, frosne gæster ved kroen, de indbudte på Kanten), lygtemænd i fire styrker, og de bidte.
- **De bidte** er mennesker på vej til at blive varulve (`MonsterTraits.turns`): ved halvt liv siger de en sidste ting, står stille i godt et sekund og bliver til en varulv på samme niveau med den samme andel af livet. Giver de op og når hjem, er de mennesker igen. Erfaring og skind hører til ulven. I klienten skiftes figuren ud uden at slippe den som mål. De hører til Fyrstens hof.
- **Hvor de er** (`world/ravenWild.ts`, skrevet af `pnpm --filter @onlinerpg/server raven-wild`, ca. 2 min.): 104 flokke med rundture, der er frie og tørre. Om dagen når ingen af dem vejen; om natten går de næsten helt op til den. Skovvagtens lejr er tryg hele døgnet.
- **Størrelsen på flokkene** følger 6.199: højst to følges ad, resten går hver for sig. Skovbrynets ulveflokke (6.197) er derfor sat ned fra tre til to.
- **Styrke:** liv og skade følger én kurve (`par`). Målt med `duels` og almindeligt udstyr vinder ridder, skygge og magiker over én på eget niveau på 7-23 sekunder, på linje med de gamle fjender. Fjeldbjørnen (22) kan vælte en ridder, og to indbudte på én gang er for meget for alle tre.
- **Grævlingen** er en ny model fra `build_wildlife.py --model badger`. Den bygger på de firbenedes fælles skelet, men vægtenes overgang er smallere, fordi benene er så korte.
- 13 sjældne slægtninge og tre nye slags skrammel (grævlingehår, rendesnare, krøllet indbydelse).
- Ingen migration: nye rækker lægges selv ind fra startdata.

**Mangler endnu:** de er ikke set i spillet med fuld grafik, og der er ingen nye lyde. Flokkene ligger ikke i lejre med bål og telte; det hører til de kommende etaper.

Test: `ravenWild.test.ts` (niveauer, dag og nat, bytte, rundture) og `turning.test.ts` (forvandlingen og vejen tilbage).

### 6.201 Smitten, flagermus, skovdæmoner og kæmpekrabber

Nye regler for lykantropien i Ravneskoven, og tre slags væsner mere. Afsnittet afløser det, 6.200 siger om de bidte.

- **Yderst er de kun gale.** I Skovbrynet og Den Tavse Skov (niveau 12-14) går gale vandrere, brændehuggere og hylende: smittede, som har mistet forstanden, men ikke kan forvandle sig. De er udtærede, har laset tøj og en forbinding om biddet, og de siger noget, før de går til angreb (`territorial`).
- **Længere inde kan de forvandle sig** (månesyge 15, halvt forvandlede 18, næsten ulve 21, fra Sortemosen og indad), men kun når månen er fuld eller næsten fuld (`MonsterTraits.turns.moon`, `nearFullMoon` i `world/calendar.ts`). Det er knap to døgn til hver side af den 1. i måneden, altså tre-fire nætter ud af tredive. Resten af måneden kæmper de videre som mennesker og giver derfor nu fuld erfaring; ulven giver 40 % mere og er den eneste med skind.
- **Flagermus** fra skumringen og natten igennem (`SpawnWhen.time: "dusk"`, solens fase fra 0,7): dværgflagermus (12), skovflagermus (14), blege ligflagermus (16, gift) og de farligste, vampyrflagermusene (18 og 21), som bløder én og helbreder sig på det. Farverne laves af `recolor_bat.py` ud fra slottets flagermus.
- **Skovdæmoner** (18 og 20) dybt i skoven hele døgnet: mest i Granlien, og én hver på Ravnebakken og Kanten. De er langsomme og alene, men rankerne griber én på op til 16 meters afstand og holder fast (`pull` og `rooted`). Inspirationen er skovdæmonen i Sværd og Trolddom-bogen Troldkarlens Krypt: en krop af ved dækket af mos og planter, hule øjne og mund og lange ranker som arme. Modellen er vores egen (`build_forest_demon.py`, menneskeskelettet).
- **Kæmpekrabber** vandrer på stranden hele døgnet: kæmpekrabber (15) langs Sortemosens kyst og stenkrabber (18) i vigen ved Ravnebakken. De klaprer, før de angriber, og saksen slår hul i rustningen. `build_crab.py` bygger dem med eget skelet på 28 knogler og egne klip; gang og løb er sidelæns i selve klippet, og i kamp vender de kløerne frem.
- Rutefilen har nu 140 flokke (`raven-wild`, ca. 3 min.), med egne ture langs vandet til krabberne. Fem sjældne slægtninge mere, krabbekød, krabbeskal og dæmonens kerneved, og to nye slags udbytte til fagene (krabber og skovdæmoner).
- **Styrke:** målt med `duels` og almindeligt udstyr på eget niveau vinder ridder, skygge og magiker over alle på 7-28 sekunder, bortset fra at Fyrstens vampyrflagermus (21) vælter ridderen. Den ældgamle skovdæmon efterlader ridderen med en femtedel af livet.
- Ingen migration: nye rækker lægges selv ind fra startdata.

**Mangler endnu:** de er ikke set i spillet med fuld grafik. Krabber og dæmoner låner edderkoppens og stenens stemme.

Test: `ravenWild.test.ts` (hvem der bor hvor og hvornår), `turning.test.ts` (fuldmåne og nymåne) og `wildlife.test.ts` (skumringen).
