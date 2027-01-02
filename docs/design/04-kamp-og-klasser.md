# Kamp, evner, klasser og grupper

_Del af det tekniske design; indekset står i [../DESIGN.md](../DESIGN.md). Afsnitsnumrene er uændrede._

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

### 6.19 Grupper, social aggro, crowd control, fraktioner og Askeheden 2.0 (v0.23)

- **Gruppe-balance:** `pnpm --filter @onlinerpg/server groups` (`scripts/groups.ts`) lader alle klasser trække en hel lejr (kald fra kamp, potions, 120 s grænse; `LEVELS`, `GEAR`, `SEEDS`, `CAMPS`, `CLASSES`). Første kørsel viste, at startzonens lejre var trivielle (0 dødsfald, 80–95 % liv tilbage). Alle monstre har derfor fået ca. 30 % mere liv og 45 % mere skade (`DIFFICULTY` i `combat/monsters.ts`; eliter kun 10 %). Der skaleres stadig *ikke* efter spillerens niveau. Nu er lejrene en reel udfordring (40–80 % liv tilbage, enkelte dødsfald), Askehedens lejre kan koste liv, og borggården er gruppeindhold.
- **Social aggro:** når et monster går fra hvile til jagt, kalder det naboer af samme fraktion inden for 14 m (`SOCIAL_RADIUS`) til hjælp. Andre fraktioner og fjerne monstre bliver stående.
- **Crowd control for supportklasser:** statuserne *hypnotiseret* (bryder ved skade), *rædselsslagen* (monstret flygter), *rodfæstet* (kan ikke bevæge sig, men angribe) og *tavs* (skytter/kastere kan ikke angribe). Nye evner: slyngeren *Kvælertag*, magikerens *Hypnose* og *Rodfæstelse*, præstens *Fordriv de døde*. Eliter og bosser modstår (`"resist"` i kampbeskeden, "Modstår" i klienten).
- **Fraktioner (EverQuest-inspireret):** `shared/src/factions.ts`: Lindevangs borgere, Hedevogterne, Kryptens døde og Askefyrstens horde. Anseelsen går fra −2000 til 2000 pr. figur (`characters.factions`, migration 14) og vises med navn (Allieret … Fjendtligt) i fraktionsskemaet (O). Et drab forringer anseelsen hos monstrets fraktion (−10, ×3 elite, ×2 sjælden) og forbedrer den hos dens fjender. Under −100 angriber monstre på syne, ellers lader de en være (men forsvarer sig). NPC'er har en fraktion: anseelsen ændrer prisen (`priceFactor`, 0,85–1,5) og under −750 vil de ikke tale. Nyt krav `{type:"faction", faction, min}` kan sættes på quests, porte, NPC'er og varer, og quests kan give eller tage anseelse (`rewards.factions`).
- **Askeheden 2.0:** zonen er 240×240 (før 160). Man ankommer i det sydvestlige hjørne ved **Hedevogternes lejr** (telte, bål, stakit) med tre NPC'er (zone `wastes`; NPC'er har nu `zone` og `faction`, migration 15): Hedda (anfører), Rolf (jæger, handel; bedre rustning låses op ved anseelse 500/1100) og Sigrun (lærd). Fire quests: *Hedevagt*, *Snigskytterne*, *Nekromantens krystaller* (kræver anseelse 100) og *Askefyrstens fald* (kræver *Hedevagt* og anseelse 300). Fjendelejrene er spredt ud over heden (nye: Stenvejen, Gravfeltet), og Askefyrstens borg ligger i nordøst. Portene er flyttet (migration 15 retter eksisterende databaser).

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
- **Tilfældig plads (slot-chance < 1):** bæres med `min(slot-chance, GEAR_CARRY_CHANCE[sjældenhed] × dropBoost)`. Fra 6.165: almindeligt 12 %, usædvanligt 1,5 %, sjældent 0,15 %, episk aldrig. Det bårne falder altid (`carriedGearDrops`).
- **Fast plads (chance 1: bossernes kendetegn, skytternes våben, klassernes hovedvåben):** altid fyldt, så monsteret ligner sig selv, og her gælder stadig `GEAR_DROP_CHANCE` × `dropBoost` ved døden. De sjældne varianters ×1,8-chancer (`richer`) kan runde op til 1 og bliver dermed faste.
- Det, man ser i hånden, falder derfor altid, undtagen på fast udstyr af usædvanlig eller bedre kvalitet. Det samlede dropniveau for sjældent udstyr er omtrent som før.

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

### 6.79 Niveauloftet hævet til 30

- `MAX_LEVEL` er 30 (før 20), fordi Frostplateauet får monstre i niveau 15-25. Erfaringskurven er den samme (100 · niveau^1,5): 20→21 kræver 8.944 XP og 29→30 15.617 XP, i alt 113.000 XP fra 20 til 30 mod 76.000 fra 1 til 20.
- Alt andet følger konstanten: attributpoint (3 pr. niveau), klassernes vækst, `levelPowerMultiplier` (dengang +12 % pr. niveau; 1,2 % fra 6.199), questniveauer og niveaukrav i databasen. Figurer, der stod på 20, har 0 XP og stiger videre ved næste drab; den XP, der gik tabt på loftet, kommer ikke tilbage.
- Slottets boss (niveau 25) er ikke længere over spillernes maksimum; testen kræver nu kun, at han er over slottets fjender og inden for loftet.
- Balance (`balance`-skillen, nu med niveau 25 og 30): skaden vokser lineært, og rækkefølgen mellem klasserne er den samme som ved 20. Eksempler ved 30: Vilddyr 150 DPS, Skytte 94, Snigmorder 87, Bølgemager 67, Paladin 55; Hellig 105 HPS.
- **Mangler (indhold, ikke loftet):** evner stopper ved niveau 15, udstyr ved 14 og monstre ved 16 (plus slottet). Niveau 20-30 kræver nye evner, udstyr og monstre, som Frostplateauet skal levere. `GM_MAX_LEVEL` og `SHOP_MAX_LEVEL` (14) er uændrede.

### 6.93 Specialiseringer til niveau 30

Hver specialisering har nu en evne hvert andet niveau: 10, 12, 14 (den gamle 15-evne er flyttet) og nye på 16, 18, …, 30, i alt 11 pr. specialisering og 80 nye evner. Niveau 30 er en stor signaturevne. Listen blev godkendt af Rasmus (15/12); evnerne står i `SPEC_ABILITY_LIST` (`shared/src/combat/abilities.ts`), oversigten i `docs/CLASSES.md` §4.

**Roller efter ændringen:** Paladin er tanken, der redder andre (områdeprovokation, gruppehelbredelse, rensning). Vagtridder er ren tank med områdetrussel og gruppeforsvar. Vilddyr får flugt og kontrol i stedet for mere skade. Bastion er raseri-tank med skjold, torne og selvhelbredelse. Snigmorder får mobilitet, energi og områdeskade. Skytte får afstand (tilbagespring, rodfæstelse). Kampmagiker får egne brande og stor områdeskade. **Bølgemageren** er lavet om efter Rasmus' ønske: mindre helbredelse, mere støtte til makkerens våben (skadeskjold, +15 % våbenskade, 20 % hurtigere slag) og nytte (rodfæstelse, mana til gruppen, rensning, fart). Hellig og Straf er skilt ad: Straf heler 30 % mindre, Hellig 15 % mere (`SpecPassive.heal`).

**Nye mekanikker (server):**
- `move` på en evne: `leap` (ind foran målet), `behind` (om bag målet), `back` (baglæns, 10 m) og `blink` (fremad, 12 m). Serveren flytter figuren (`moveByAbility`); en stråle fra brysthøjde stopper den foran vægge, og klienten følger med ved næste korrektion.
- `vanish`: monstrene mister vreden og provokationen (`MonsterEntity.loseAggro`); skaden tæller stadig til erfaring og bytte.
- Statusfelter `thorns` (skadeskjold: den, der slår, tager statussens værdi i skade, kreditteret den, der lagde det), `weapon` (våbenskade på evner og auto-angreb) og `haste` (tiden mellem auto-angrebets slag).
- En `ally`-evne med `radius` heler også gruppen omkring makkeren (Lysets kæde); `selfHeal` heler også en selv (Livsbånd); en `ally`-evne med `taunt` vender makkerens angribere mod en selv (Vogterens ed). Evner på en selv eller en makker er altid venlige.
- En skadende evne kan lægge statuser på gruppen (`to: "group"`, Lysets dom).
- Familien `frenzy` (Raseri, Blodrus, Vanvid): kun den stærkeste tæller, så Vilddyrets skadebuffs ikke ganges sammen.
- Egne brande og sår (`starburn`, `scorched`, `halo_fire`, `lacerated`), så nye evner ikke bare fornyer Forbrænding eller Blødning.

**Balance (simulatoren, niveau 30, før → efter):** Vilddyr 154 → ca. 132 DPS, Bastion 119 → ca. 92, Kampmagiker 52 → ca. 94, Bølgemager 72 → ca. 66, Skytte 94 → ca. 100, Snigmorder 84 → ca. 85, Straf 56 → ca. 77 DPS; HPS Hellig ca. 119 mod Straf ca. 97 (før lige). Passiver: Vilddyr ingen bonus (før +12 % våben), Bastion +30 % liv og −20 % våbenskade, Kampmagiker +30 % magisk kraft, Bølgemager +25 % mana og −15 % magisk kraft. Simulatoren springer nu evner over, der får dukken til at flygte eller flytter figuren, og bruger ikke rene forsvarsskjolde mod dukken.

**Kendt:** Barbarens grundangreb koster intet og dominerer stadig dens skade, så Vilddyr og Bastion ligger højt; energiklasserne (Ridder, Skygge) er stadig bundet af energi i lange kampe, som v0.19 bevidst gjorde dem (Adrenalin hjælper Snigmorderen). Magikeren har nu 25 evner til 24 pladser på handlingslinjen; man vælger selv fra evnebogen.

### 6.149 Tunge slag og varslede angreb

Første del af planen om mere episke kampe: alle slag får vægt, og Grashk Jernkæbe er prøvekampen for angreb, man kan se komme.

**Slagene (kun klienten).**
- **Træffetid** (`engine/strike.ts`): hvert klip har en målt tid, hvor våbnets spids er hurtigst. Tal, lyd, gnister og stød venter på den (`CharacterView.contactDelay`) i stedet for altid 0,25 s. Klip, der er mere end 0,4 s om at ramme, sættes op i fart. Projektiler og formularer slippes også først der. Et dræbt monster vælter, når slaget lander (`Entity.falling`).
- **Vægt** (`weightOf`): let, tungt (fra 12 % af målets liv, eller et varslet angreb) eller dødeligt. Ved nærkamp står begge figurer stille i 0,05, 0,09 eller 0,12 s (halvt så længe i andres kampe). Det er kun bevægelsen, ikke figurens plads.
- **Stød** (`engine/bodyRock.ts`): en fjeder skubber og vipper modellen, så det virker på alle figurer, også dyrene. Klippet, hvor figuren krymper sig, afbryder ikke længere dens eget slag.
- **Effekter** (`engine/combatFx.ts`): spor efter klingen, gnister ved rustning og parering, splinter fra knogler og stænk af blod. Kameraet får et stød ved egne kampe.
- **Indstillinger** i statuspanelet: "Rystelser" (0-100, begynder på 50, og på 0, hvis systemet er sat til færre bevægelser) styrer kamerastød og den røde kant under 30 % liv. "Blod" kan slås fra.
- **Egne bevægelser** (`COMBAT` i `human/clips.ts`): bue, armbrøst, hvirvelhug, skjoldslag og springhug, og magikerens formularklip er taget i brug (`ownClip`). En formular med casttid samles synligt, til den slippes. I kamp står figuren i kampstilling i 6 s efter sidste slag. Kun figurer med eget udseende har de egne klip.

**Tunge angreb (serveren).** `traits.heavy` på en monstertype er en liste af angreb med felt, varsel, nedkøling og skade.
- Det første kommer 4 s inde i kampen, og der er 7 s fra et slag falder, til det næste varsles. Målet skal stå inden for 3/4 af rækkevidden. Monstret står fast og drejer ikke med.
- Slaget rammer alle fjender, der står i feltet, når varslet er slut. Det kan ikke undviges ved held eller pareres, men skjolde og rustning tæller. Serverens felt er 0,35 m mindre end det, man ser, og feltet på skærmen er fyldt 0,15 s før, så forsinkelsen er til spillerens fordel.
- **Afbrydelse:** bedøvelse, tavshed, skræk og fortryllelser, der brydes af skade, stopper angrebet, også når en elitefjende ellers modstår dem, og det samme gør en evne med `interrupt` (Krigsråb). Hver klasse har mindst én: Skjoldslag, Krigsråb, Bedøvende slag, Kvælertag, Hypnose, Dybfrost og Fordriv de døde.
- Rammer slaget ingen, eller bliver det afbrudt, er monstret **blottet** i 3 s: det står stille og tager 30 % mere skade.
- Beskeden `Msg.Heavy` har `start`, `hit` og `stop`. Klienten tegner feltet på jorden, en bjælke med navnet på målrammen og et langsomt løft, der falder netop til tiden (`windupTime`).

**Grashk** (migration 37): *Kløver* (vifte på 110°, 5,5 m, 1,6 s varsel, 2 gange skaden) og under 60 % liv *Jordknuser* (hele vejen rundt, 6,5 m, 2,2 s, 1,8 gange skaden og langsom i 4 s).

**Balance:** målt med en figur på niveau 15 uden rustning. Bliver man stående, tager man cirka 35-55 % mere skade end før; undgår eller afbryder man alt, tager man 15-45 % mindre, og han er blottet 25-33 % af tiden. Det hårdeste slag tager op til knap to tredjedele af livet på en figur uden rustning: én fejl kan overleves, to i træk kan ikke.

**Ikke med endnu:** undvigerul og samspil mellem klasserne. Boss med faser: 6.152, kampmusik: 6.153.

### 6.151 Monstrenes forstand og samarbejde

Tre vildsvin og tre orker skal ikke være den samme kamp. Hvert monster har en **forstand** (`MINDS` i `combat/tactics.ts`), som følger af fraktionen og kan sættes for sig (`traits.mind`):

| Forstand | Hvem | Sådan kæmper de |
|---|---|---|
| Tankeløs | zombier, benrade, ånder | forfra i en klump, uden tanke for hinanden |
| Dyr | vildsvin, bjørne, edderkopper | hver for sig i en vifte forfra; vildsvin tager tilløb og stormer |
| Flokdyr | ulve, ghouls | to ud af tre bider, resten kredser i 5,5 m og springer ind, når de bytter hvert 4. sekund |
| Snu | gobliner, røvere | omringer, går efter den svage, og den sårede stikker af og henter hjælp |
| Trænet | orker, soldater, alfer, vampyrhoffet | lederen holder fronten, de andre tager flankerne og ryggen, skytter bagest, den sårede søger hen til helbrederen |

- **Planen** lægges for hver gruppe (samme fraktion, samme mål) fire gange i sekundet i serverens `game/tactics.ts`. Monstret går selv hen til sin plads. Den, der slår én i ryggen, kan ikke undviges eller pareres, så det betyder noget at holde dem foran sig.
- **Målet:** de to øverste slags går hellere efter den hårdt sårede, præsten og den, der er oppe i ansigtet på deres egen helbreder. Det ganges på truslen, så en tank stadig kan holde dem.
- **Formularer** (`traits.support`): helbredelse, styrke til gruppen, værn om den, der bliver slået på, og kontrol af en spiller. De har altid casttid og en bjælke på skærmen. En afbrydelse stopper dem og giver 5 s uden formularer. To magikere kaster ikke det samme på den samme. Elitefjender får kun 35 % af en helbredelse. Menneskelige præster og magikere har én hver uden videre.
- **Råb:** de snu og de trænede siger, hvad de gør ("Flankerne! Nu!"), som en boble over hovedet. Det er en hjælp til spilleren.
- **Falder lederen**, mister de andre modet et øjeblik.
- **Kontrol virker nu på spillere.** Før satte monstrenes bedøvelse, fastholdelse og tavshed kun et ikon. Nu gælder de, men højst 2,5 s for bedøvelse og 4 s for resten, og derefter er der 12 s, hvor ingen kan tage kontrollen igen.

**Balance:** målt med en figur, der bliver stående og slår igen, som skade i procent af hans liv, før og nu: ulve 352/387, gobliner 271/273, røvere 266/262, tre orker 477/490, to orker og en shaman 440/527 (og 47 s mod 40), de døde 180/180. Tre vildsvin gav 287/447, så stormløbet er sat ned bagefter (skade 1,3 til 1,1 og nedkøling 13 til 16 s); det er ikke målt igen.

### 6.152 Grashk som bosskamp

_Siden 6.155 er Grashk level 20 med 4600 liv, bor i Jernborgen og tilkalder jerngardister og en blodsejder._

Skabelonen for andre bosser: alt ligger i `traits` (migration 38), så en ny boss er data og ikke kode.

- **Faser** ved 70 % (to krigere), 45 % (en shaman, som skal afbrydes) og 20 % (finalen: vanvid resten af kampen). Mærkerne på bossbjælken viser, hvor de ligger. Han har 2600 liv.
- **Angreb:** *Kløver*, *Stormløb* (en bane på 16 x 3 m, kun mod den, der står mindst 6 m væk), *Jordknuser* under 60 % og *Bjergets fald* under 20 % (11 m hele vejen rundt med 3,6 s varsel: løb eller afbryd).
- **Knæk-bjælken** (`traits.poise`): når der er gjort skade for 30 % af hans liv, knækker han og er blottet i 6 s. Afbrudte og undgåede angreb tæller også med, så godt spil giver flere vinduer.
- Bliver han helet over en grænse igen, går fasen ikke tilbage.
- **Klienten:** `BossBar` øverst på skærmen til alle, der er i kampen, også uden at have ham som mål.
- **Balance:** en figur, der bliver stående, tager 453 % af sit liv mod 321 % før, og kampen varer 50 s mod 35.

### 6.153 Kampmusik

- To stykker i d-mol, kamp (104 slag i minuttet) og boss (126), hver i to lag, der går i takt: et lavt med dybe trommer og strygere og et højt med messing, kor og drivende rytme. Når bossen falder, slutter det i dur. Alt er regnet ud i `scripts/music/battle.py`, så der er ingen licens at tænke på.
- `engine/battleMusic.ts` regner faren ud fra dem, der er ude efter en selv: hvor mange, deres niveau mod ens eget, elite, og hvor lidt liv man har. Småkravl giver ingen musik. Det høje lag kommer, når det bliver farligt, og fuldt, når bossen er under 45 %.
- Musikken holder ved i 4 s, når faren er ovre, så den ikke hakker mellem to fjender. Dalens nattetema viger imens. Styrken følger skyderen Musik.
- Filerne har et kvart sekund af løkken på hver side, fordi mp3 lægger stilhed i enderne; løkkens rigtige længde står i `LOOPS` og skal passe med scriptet.

### 6.157 Stagger: slag, der får den ramte til at vakle

Et tungt slag kan slå målet ud af balance i 1 sekund (`combat/stagger.ts`). Det kan intet imens, og det, det var i gang med, bliver afbrudt. En shaman, der vakler, mister altså sin helbredelse.

- **Spillernes slag:** Dræberhug, Blodtørst, Tvillinghug, Hævnslag og Baghold gør det altid (`stagger` på evnen). Alle andre slag i nærkamp har en chance: 8 % med et enhåndsvåben og 20 % med et tohåndsvåben, og det dobbelte i ryggen. Bare næver, magi og skud gør det ikke.
- **Monstrenes slag:** et tungt angreb, man ikke kom væk fra, gør det altid, medmindre det har sin egen virkning (*Jordknuser* sænker). Elitefjender og dem med tohåndsvåben har 10 % på et almindeligt slag, det dobbelte i ryggen.
- **Ingen kæder:** bagefter står målet fast i 8 sekunder, uanset hvem der slår. Pausen løber også efter en bedøvelse. For en spiller kan monstrene heller ikke bedøve, rodfæste eller forstumme ham de første 4 sekunder, og han kan ikke vakle, mens han selv har fri efter en kontrol.
- **De tunge:** elitefjender vakler i 0,6 sekund og aldrig midt i et varslet angreb eller en formular. En boss med knæk-bjælke vakler ikke, men mister 10 % af bjælken.
- **Forsvar:** Skjoldmur, Skjoldblok og Uigennemtrængelig holder ridderen på benene (`steady`).
- **Bevægelsen:** mennesker har klippet `Human_Stagger`, som andre monstre på samme skelet låner, og de tre orker har hver sit i `orc-animations.ts`: hovedet slås bagud, den ene fod redder balancen, og våbenarmen hænger. Dyr bruger deres ryk, strakt ud, og svajer. Klippet begynder, når slaget lander (`g` i kampbeskeden).
- **Rettet undervejs:** dyr viste deres angreb i stedet for deres ryk, når de blev ramt hårdt.

**Balance:** målt over 12 kampe pr. gruppe med en barbar på niveau 14 er kampene lige så lange og hårde som før (to orker og en shaman: 32,8 s mod 32,2 og 344 % skade mod 365). Et monster vakler cirka én gang pr. kamp.

### 6.177 Skyggens linjer: våben og magi trænet i trin (prøve)

Inspireret af Dark Age of Camelot. I stedet for at vælge én af to veje på niveau 10 blander Skyggen selv fire linjer. De andre klasser fulgte efter i 6.187. Reglerne står i `combat/lines.ts`, stilarterne i `combat/abilities.ts` og det, serveren gør, i `game/training.ts`.

- **Linjerne:** Klinger (venstre hånd og kæder), Gift, Mørke (Snigmorderens evner) og Skud (Skyttens evner). `level` på en evne i en linje er trinnet, ikke niveauet. Klassens egne evner er, som de var, og kræver ingen linje.
- **Point:** halvanden gange niveauet for hvert nyt niveau, fra niveau 5 (696 på niveau 30). Trin n koster n point, og det første er gratis. Det rækker til 30/21, 24/24/13 eller 21/21/21, og en linje kan aldrig komme over ens niveau. Nye trin er gratis; at sætte en linje ned koster som før 25 sølv gange niveauet, men er gratis til og med niveau 15.
- **Øvelse:** en evne fra en linje rammer mellem `trainingFloor` (50-100 %) og fuld styrke, så en linje, der halter efter niveauet, slår ujævnt.
- **Åbninger** (`opening`): det vigtigste fra DAoC. En stilart kræver, at noget er sket: en kæde (lige efter et bestemt hug), gift på målet, en undvigelse eller parering, en plads ved siden af eller bag målet, eller et mål, der kæmper mod en anden. `openingMet` er fælles for server og klient. Klienten tænder knappen, og serveren bestemmer (med et halvt sekunds slør).
- **Levende knapper:** en kæde (`on`) har ikke sin egen plads, men afløser Dolkestik på knappen, mens den står åben. Kommer man for sent, bliver det et almindeligt stik.
- **Krydsstile:** seks i alt, én for hvert par af linjer. De kræver trin 15 i begge, og at man selv har fundet dem: evnebogen viser kun en gåde, og løsningen er noget, man gør i kamp (`Training.struck`). En fundet stil huskes, også når man træner om.
- **Venstre hånd** slår kun med hos den, der har Klinger: 20 % af gangene plus 2 % pr. trin (højst 80 %), med halv skade. Før gav våbnet i venstre hånd kun sine tal, og det står der nu i beskrivelsen.
- **Prøveplads:** ved hver træner står tre øvelsesfægtere. De kan ikke falde, gør højst 1 skade, giver intet og drejer langsomt, så man kan nå om på siden. Man kan prøve en fordeling gratis, men kun mod dem, og et lille vindue viser skaden i sekundet. Går man 30 m væk, eller bliver man angrebet, er man tilbage ved sine egne linjer. De står ikke i databasen (`SPARRING_KIND`).
- **Gamle figurer:** linjerne gemmes i `characters.skills` uden ny migration. En Snigmorder får Mørke og en Skytte Skud på sit eget niveau og resten af pointene fri. Kolonnen `spec` røres ikke, så man kan gå tilbage.

**Balance** (`pnpm --filter @onlinerpg/server lines`, 60 s mod en dukke, både alene og bag en ridder): de 22 færdige opsætninger på niveau 30 ligger fra 8 % under til 13 % over gennemsnittet, som er 241 skade i sekundet. Med samme rotation gav Mørke alene 219 og Skud alene 183, så Skyggen er blevet cirka 10 % stærkere end en gammel Snigmorder og en del stærkere end en gammel Skytte. Øverst ligger Gift sammen med Mørke, nederst Skud sammen med Klinger. Rotationen regner ikke kontrol, afstand og bevægelse med.

### 6.178 Evneknapperne: åbninger, farver og mindste afstand for kast og skud

- **Åbninger, der står klar,** løfter knappen, giver den en lysende ramme, der banker, og et glimt, når den åbner. Er den på tid (kæder, kast, undvigelse), løber en streg ud, til den lukker (`openingLeft`). Den lyser kun, når evnen faktisk kan bruges: ikke uden energi, under egen nedkøling eller for tæt på. Afslutninger lyser på samme måde med alle fem kombinationspoint og er dæmpede helt uden.
- **Farver efter type:** ni typer fra nærkamp (rød) til helbredelse (grøn). `abilityType` regner typen ud af evnens data, så nye evner får farve af sig selv. Farven er den samme i evnebogen, og typens navn står i beskrivelsen, så man ikke er afhængig af farven.
- **Mindste afstand:** kast og skud med våben (`isRangedAbility`) kan ikke bruges tættere på end `MIN_RANGED_DISTANCE` (4 m), samme grænse som auto-angreb med skydevåben. Knappen bliver grå. Det gælder også ridderens Skjoldkast, men ikke formularer, for magikeren og præsten har intet andet at slå med tæt på, og ikke spring hen til målet. Serveren giver 1 m slør og tjekker kun, når man trykker: når fjenden frem, mens man sigter, bliver skuddet affyret. Bottene holder sig til det samme.

**Balance** (`lines` måler nu også på skudafstand): Skyggens 22 opsætninger ligger fra 10 % under til 14 % over gennemsnittet, før 8 under til 13 over. Dem med meget Skud er nederst, fordi de må slå med dolken, når fjenden er nået frem.

### 6.187 Linjer til alle klasser og en evnebog, der kan overskues

Skyggens linjer (6.177) var en prøve. Nu træner alle fem klasser på samme måde, og specialiseringerne fra niveau 10 er væk som valg. De lever videre som linjer med de samme evner. 88 evner er nye: 64 i otte nye linjer og 24 krydsstile. De står i `combat/classLines.ts`, og hele listen er i CLASSES.md.

- **Linjerne:** Ridder har Skjold, Lys, Enhånd og Tohånd. Barbar har Vildskab, Stenhud, Storøkse og To økser. Magiker har Ild, Tidevand, Frost og Arkan. Præst har Liv, Straf, Værn og Stav. Klassens egne evner kræver stadig ingen linje.
- **Hver linje har sin egen måde at kæmpe på.** Enhånd er kæder og svar på et pareret slag, Tohånd bringer fjenden ud af balance, Frost køler ned og splintrer, Arkan sætter en rune og tømmer den, Værn lægger et ord om en makker og følger op på det, og med Stav slår præsten selv.
- **Nye åbninger:** et *mærke* på målet (brænder, nedkølet, bløder, ude af balance, rune, lys), lige efter en bestemt evne, lige efter man har helet, en makker under en vis andel liv og en selv under en vis andel liv. Mærker tæller, hvem der end har sat dem, så en gruppe kan åbne for hinanden. En evne til en selv eller gruppen kan også have brug for et mærke; derfor sender klienten altid den valgte fjende med.
- **Passiver** vokser med trinnet, også ulemperne (Stenhud slår svagere, Straf heler mindre). Et våben skal passe til: Tohånd og Storøkse giver kun kraft med et tohåndsvåben, og Enhånd parerer kun med et enhåndsvåben.
- **Nyt i kampen:** et skjold kan *blokere* et slag helt (højst 12 %, kun med Skjold), barbaren slår med venstre hånd, når han har To økser, og en præst med Stav har auto-angreb, hvor visdom giver kraften.
- **Krydsstilenes gåder** er data (`CROSS_DEEDS`): en evne fra den ene linje brugt, mens det rigtige er sket. En test løser dem alle med det, man har på trin 15.
- **Gamle figurer** får linjen med deres gamle evner på deres eget niveau og resten af pointene fri, uden migration. Kolonnen `spec` læses kun til det.
- **Bottene** får en tilfældig af klassens tre færdige opsætninger.

**Evnebogen** viser hele klassen på én side: klassens egne evner, de fire linjer og krydsstilene, hver med sin farve, sit trin og sin passive bonus. En kæde står samlet i rækkefølge. Farverne er både forklaring og filter. Evner, man ikke har lært, er stiplede med det trin, de kræver, og kan slås fra. En gul prik betyder, at evnen ikke er på handlingslinjen. Til højre står alt om den valgte evne, også hvad den åbner for. Før var det én lang liste, hvor det ikke kunne ses, hvad der hørte sammen.

**Balance** (`pnpm --filter @onlinerpg/server lines <klasse>`, niveau 30, 60 s, ens kraft fra udstyret). Målet er samme skade til samme rolle, og linjer, der holder, heler eller værner, må give op til 35 % mindre. Afstanden til målet for de 22 opsætninger:

| Klasse | Lavest | Højest | Mål uden støttelinjer |
|---|---|---|---|
| Ridder | −19 % | +23 % | 187 |
| Barbar | −19 % | +21 % | 221 |
| Magiker | −20 % | +20 % | 246 |
| Præst | −17 % | +28 % | 187 |
| Skygge | −8 % | +14 % | 249 |

De fleste ligger inden for 12 %, men ikke alle. Skyggen lå først på 307 og langt over de andre; den er siden dæmpet (Flænge, Tvillingbid, Forkrøblende gift, Betændt sår og Kongedød), så den nu ligger lige over magikeren ved perfekt spil. Målingen regner ikke bevægelse, kontrol og overlevelse med, og rotationen er grådig, så en opsætning med dyre formularer måles for lavt. Tallene bør rettes til efter rigtigt spil.

**Våben til linjerne:** alle våbenlinjer har nu våben på niveau 16, 22, 26 og 30, se 6.188.

### 6.198 Fem rustningstyper: hvem der kan bære hvad

Før kunne alle klasser gå i plade indtil niveau 16, så en magiker på niveau 15 var lige så godt beskyttet som en ridder. Nu har al rustning en af fem typer (`armorType`, `shared/src/items/armorTypes.ts`), og typen afgør, hvem der kan tage den på. Det støtter klassernes særpræg: barbaren slår hårdt, men har ofret sit udstyr for det, og ridderen er den eneste, der bærer alt.

| Type | Ridder | Skygge | Præst | Barbar | Magiker |
|---|---|---|---|---|---|
| Stof | ja | ja | ja | ja | ja |
| Læder | ja | ja | ja | ja | |
| Knogle | ja | ja | ja | | |
| Ringbrynje | ja | ja | | | |
| Plade | ja | | | | |

- **Typen gælder** hoved, skuldre, bryst, arme, hænder, bælte, ben og fødder. Kapper, masker, smykker og skjolde er uden type, så barbaren kan stadig bære skjold.
- **Tungere beskytter bedre, lettere giver mere kraft.** På niveau 22 tager et helt sæt 53, 61, 65, 69 og 72 % af skaden, fra stof til plade. Læder på niveau 16 og op beskytter mindre end før, så der er plads til knogle og ringbrynje over det. Loftet for rustning er hævet fra 75 til 80 %, ellers ville ringbrynje og plade være det samme på niveau 30.
- **Familier:** rustning, der før faldt til alle, findes nu i alle typer med samme niveau, plads og sjældenhed (fx Blodlinjens plade og Blodlinjens ringbrynje). Sættene til niveau 16-30 (6.188) har fået knogle og ringbrynje. En byttelinje, en handlende eller en quest nævner stadig kun én af dem, og `versionsFor` finder klassens egen. Derfor er der ingen migration, og chancen for at finde noget er uændret.
- **Det, klassen får:** ridderen plade og ringbrynje, skyggen læder, ringbrynje og knogle, præsten stof og knogle, barbaren læder og magikeren stof. Quests giver den første af dem.
- **Gamle figurer** (`refitArmor`): har man noget på, klassen ikke længere må bære, byttes det ved næste login til den tungeste type, klassen kan bære, på samme niveau og med samme sjældenhed. Findes den ikke i andre typer (fx håndlavet rustning), lægges den i tasken. Er tasken fuld, bliver den siddende til næste gang. Chatten skriver, hvad der er sket.
- **Spilmesteren** får kun de oprindelige genstande på sin liste. Det, den skaber, arver typen fra sit forlæg.
- **Knogle** har på figuren pladens form i knoglens farve. Der er ingen opskrift på knoglerustning endnu.

**Balance:** lejrene på niveau 1-14 (`groups`) vindes lige så ofte som før. Med det bedste udstyr på niveau 15 tåler ridderen det samme, barbaren en tredjedel mindre, skyggen og præsten en fjerdedel mindre og magikeren det halve, til gengæld for 13 til 30 % mere skade. På niveau 30 tåler ridderen 20 % mere, skyggen og præsten også mere og barbaren 13 % mindre.

### 6.199 Sværere kampe på eget niveau

En skygge på niveau 10 kunne alene slå en boss på niveau 12 i krypten. Målingen viste, at det gjaldt alle klasser og næsten alle bosser: de faldt typisk på 10-30 sekunder, også to niveauer over spilleren, og en almindelig fjende på eget niveau døde på 2-14 sekunder uden at koste noget videre. Linjer, åbninger og udstyr var lagt oven i spillerens niveau, uden at monstrene var fulgt med.

**Reglerne** (`shared/src/combat/challenge.ts`, brugt i `MonsterEntity` og `ZoneWorld`):

- **Monstrene har det liv, der står i deres data.** Første udgave gav dem flere gange så meget; det føltes kunstigt, når et vildsvin havde langt mere liv end spilleren.
- **Spillerens skade, helbredelse og skjolde** vokser 1,2 % pr. niveau i sig selv (`levelPowerMultiplier`) i stedet for 12 %. Resten af fremgangen kommer fra attributter, udstyr og linjer. På niveau 10 svarer det til godt halvdelen af før, på niveau 20 til 37 %. Tallene falder aldrig, når man stiger.
- **Monstrenes skade** ganges med en faktor efter deres eget niveau: niveau 1-2 som før, 1,7 på niveau 10 og 2,2 på niveau 20.
- **Bosser** (elitefjender) slår fra niveau 10 op til 2,3 gange så hårdt og lidt mere med niveauet, men højst 11 gange niveauet før rustning. De er også **hårdføre** og tager mindre af hvert slag (`hardiness`), omkring det halve; fra niveau 10 er det afstemt efter niveauet, fordi deres eget liv er meget ujævnt. De har ikke fået mere liv.
- **Niveauforskel:** for hvert niveau, fjenden er over spilleren, rammer spilleren 8 % svagere og fjenden 8 % hårdere (bosser 15 %), op til fem niveauer. Fjender på ens niveau eller derunder påvirkes ikke. Monstrene skalerer stadig ikke med spilleren; det er kun forskellen, der tæller.
- **Gift og blødning** fra monstre følger med. Øvelsesfægteren og fraktionernes indbyrdes kampe er uændrede, og det samme er erfaring og bytte pr. drab.

Det er faktorer i koden og ikke nye tal i databasen, så der er **ingen migration**, og spilmesterens egne monstre og justeringer er også dækket.

**Måling** (`pnpm --filter @onlinerpg/server duels`): en dygtig spiller, der undgår alle varslede slag, med klassens bedste færdige opsætning, drikke og udstyr på alle pladser (usædvanligt, hvor andet ikke står).

| Kamp | Før | Nu |
|---|---|---|
| Niveau 10 alene mod Benskriveren (12) | alle fem klasser vandt, skyggen på 12 s | ingen vinder; med sjældent udstyr heller ikke, med episk kun ridderen en gang imellem |
| Niveau 12 alene mod Benskriveren | alle vandt på 10-21 s | ridder og skygge |
| Niveau 15 alene mod Benskriveren | ikke målt | alle vinder, præsten to gange af tre |
| Ridder og præst på niveau 12 mod Benskriveren | ikke målt | vinder på 72 s |
| Kongen uden navn på eget niveau | alle vandt alene | ridder og skygge alene hver anden gang, de andre aldrig; to vinder |
| Én på eget niveau, almindeligt udstyr | ikke målt | vindes; koster op til en fjerdedel af livet og nu og da en drik |
| To på eget niveau, almindeligt udstyr | ikke målt | risikabelt, mest for nærkæmperne |
| Tre på eget niveau, almindeligt udstyr | ikke målt | tabes som regel |

Med usædvanligt udstyr på alle pladser klarer de fleste også tre. Bosser på niveau 4-9 kan stadig slås alene på eget niveau, fordi de tidlige quests går gennem dem. Magikeren slipper stadig lettest, fordi skjoldene tager det meste, og Drugga Essemester (18) er den letteste af de sene bosser. Simuleringen er bedre til at undgå slag end et menneske, så tallene er den lette ende. Kampene varer længere, så det går langsommere at stige ved drab.
