# Klasser, evner og linjer

Designdokument for kampsystemet ud over de første tre evner pr. klasse. Besluttet sammen med spilleren:
**hybrid progression** (et fast grundsæt til alle i klassen og fire linjer, man selv træner fra niveau 5),
**casttid** på de store trylleformularer, **egne mekanikker** (raseri for Barbar, kombinationspoint for Skygge) og
**linjer, åbninger og krydsstile for alle fem klasser** (DESIGN 6.177 og 6.187).

## 1. Roller

| Klasse | Rolle | Ressource | Linjer (fra niveau 5) |
|---|---|---|---|
| Ridder | Tank og beskytter | Energi | **Skjold** · **Lys** · **Enhånd** · **Tohånd** |
| Barbar | Tank/skade | **Raseri** | **Vildskab** · **Stenhud** · **Storøkse** · **To økser** |
| Skygge | Nærkampsskade | Energi + **kombinationspoint** | **Klinger** · **Gift** · **Mørke** · **Skud** |
| Magiker | Skade og støtte | Mana | **Ild** · **Tidevand** · **Frost** · **Arkan** |
| Præst | Helbreder | Mana | **Liv** · **Straf** · **Værn** · **Stav** |

## 2. Grundlag (fase 1)

Evner er data med effekter, så en ny evne ikke kræver ny kode.

- **Mål:** `enemy`, `ally` (en spiller, eller en selv hvis man intet mål har), `self` og `area` (rammer alle fjender, eller alle gruppemedlemmer for helbredelse, inden for `radius` af en selv eller målet).
- **Effekter:** skade, helbredelse, **statuseffekter**, **provokation**, ressourcegevinst og kombinationspoint.
- **Statuseffekter:** buff/debuff med varighed. En status kan ændre skade givet/taget, rustning, undvigelse, bevægelse (sænkning), bedøve, give skade/helbred over tid, absorbere skade eller stjæle liv. Gælder både spillere og monstre.
- **Casttid:** valgte evner skal castes. Bevægelse afbryder; evnen tjekkes (rækkevidde, udsyn, ressource) både ved start og ved afslutning.
- **Trussel:** monstre vælger mål efter *trussel*, ikke skade. Evner har en trusselsfaktor (tank 1,5–3, helbred 0,5). Provokation tvinger monstre over på provokatøren i nogle sekunder og sætter hans trussel til toppen. Erfaring og bytte følger stadig *skade* (se `threat`/`aggro` i `MonsterEntity`).
- **Evnebog:** evner læres ved bestemte niveauer. Handlingslinjen har op til 8 pladser (tasterne 1–8), drikken ligger på 9.
- **Venlige mål:** man kan klikke på en spiller eller gruppens ramme for at vælge vedkommende som mål.

### Egne ressourcer
- **Raseri** (Barbar, 0–100): starter på 0. Opbygges af at give (+) og tage (+) skade, forsvinder langsomt uden for kamp. Evner koster raseri, grundangrebet koster intet og giver raseri.
- **Kombinationspoint** (Skygge, 0–5): opbygges af visse evner, bruges af *afslutninger*, som bliver stærkere med flere punkter. Falder til 0 efter 10 sekunder uden opbygning eller uden for kamp.

## 3. Grundsæt (niveau 1–9)

Tallene er udgangspunkt; fase 4 balancerer dem med et simulationsskript (tid til drab, skade og helbredelse pr. sekund).

**Ridder (tank):** Sværdhug (1, grundangreb, trussel 1,5) · Skjoldslag (1, bedøver kort) · Udfordring (2, provokation) · Andet pust (3, selvhelbred) · Skjoldmur (4, −40 % skade i 8 s) · Beskyt (6, en makker tager 25 % mindre skade).
**Barbar (raseri):** Øksehug (1, grundangreb, giver raseri) · Hvirvelhug (1, område) · Krigsråb (3, svækker fjender i området og provokerer) · Raseri (4, +25 % skade) · Blodtørst (6, skade der helbreder) · Barbarisk helbredelse (8).
**Skygge (kombinationspoint):** Dolkestik (1, +1 punkt) · Kastekniv (1, +1 punkt, afstand) · Blødning (2, afslutning, skade over tid) · Giftdolk (4, gift, +1 punkt) · Undvig (5, større chance for at undvige) · Nådestød (6, afslutning, stor skade) · Bedøvende slag (8, afslutning, bedøver) · Spor (5, viser fjender længere væk på minimappet og trænes ved brug; også præsten på vejen Straf, se DESIGN 6.159).
**Magiker (støtte og skade):** Ildpil (1) · Frostlanse (1, casttid, sænker) · Helbred (2, selv) · Barriere (3, skjold på en makker) · Forbrænding (4, skade over tid) · Ildstorm (5, område, casttid) · Arkan intellekt (6, buff til gruppen) · Frostnova (8, sænker fjender omkring en).
**Præst (helbreder):** Hellig ild (1) · Helligt lys (1, makker, casttid) · Dom (2) · Fornyelse (3, helbredelse over tid) · Tros skjold (4, absorberer skade) · Bøn (5, gruppen, casttid) · Hast (6, makker løber 40 % hurtigere i 10 s) · Hellig nova (7, område) · Dommedag (9, stor skade, casttid). (Rens udgik: spillere har endnu ingen svækkelser at fjerne.)

## 4. Linjer (trin 1-30)

Hver klasse har fire linjer, som man blander selv hos trænerne **Torvald** (Lindevang) og **Thora** (Floddal). Tallet foran en evne er trinnet i linjen. Reglerne for point, åbninger og krydsstile står i DESIGN 6.177 og 6.187. De gamle specialiseringer fra niveau 10 er blevet til linjer med de samme evner: Vagtridder er Skjold, Paladin er Lys, Vilddyr er Vildskab, Bastion er Stenhud, Snigmorder er Mørke, Skytte er Skud, Kampmagiker er Ild, Bølgemager er Tidevand, Hellig er Liv, og Straf er Straf. Evnerne kan ses med alle tal med `pnpm --filter @onlinerpg/server abilities`.

### Ridder

- **Skjold** (Vagtridder): 10 Skjoldblok · 12 Hævnslag · 14 Uigennemtrængelig · 16 Tordenslag · 18 Skjoldkast · 20 Afvæbn · 22 Jernvilje · 24 Skjoldstød · 26 Hold linjen · 28 Vogterens ed · 30 Sidste skanse. Passiv på trin 30: +15 % liv, +10 rustning, og et skjold griber 12 % af slagene helt.
- **Lys** (Paladin): 10 Lægehånd · 12 Helligt skjold · 14 Retfærdig dom · 16 Indviet jord · 18 Lys over de trofaste · 20 Retfærdighedens hammer · 22 Rensende hånd · 24 Lysets aura · 26 Guddommelig beskyttelse · 28 Forbøn · 30 Lysets dom. Passiv på trin 30: +15 % magisk kraft og +10 % liv.
- **Enhånd** (Sværdmester): 4 Følgehug · 7 Svarhug · 10 Lavt hug · 14 Finte · 18 Duelstilling · 22 Hjertestød · 26 Kredshug · 30 Mesterhug. Passiv på trin 30: +10 % våbenskade, og med et enhåndsvåben parerer du 12 % flere slag.
- **Tohånd** (Banebryder): 4 Tungt hug · 7 Bagsving · 10 Panserbrud · 14 Stormløb · 18 Stort sving · 22 Knusende hug · 26 Jordbølge · 30 Skarpretterens hug. Passiv på trin 30: +15 % våbenskade med et tohåndsvåben.
- **Krydsstile:** Genskær (Skjold + Lys) · Skjold og klinge (Skjold + Enhånd) · Murbrækker (Skjold + Tohånd) · Lysende klinge (Lys + Enhånd) · Solhverv (Lys + Tohånd) · Skiftende greb (Enhånd + Tohånd).
- **Forslag hos træneren:** Bolværk, Korsridder, Banebryder.

### Barbar

- **Vildskab** (Vilddyr): 10 Dræberhug · 12 Blodrus · 14 Vilddyrsråb · 16 Rovdyrsspring · 18 Flå · 20 Rovdyrsinstinkt · 22 Blodigt brøl · 24 Tvillinghug · 26 Vanvid · 28 Blodets kald · 30 Blodstorm. Passiv på trin 30: +45 % skade fra blødninger.
- **Stenhud** (Bastion): 10 Jernhud · 12 Hånende brøl · 14 Standhaftighed · 16 Kødskjold · 18 Trodsigt hug · 20 Jordrystelse · 22 Ædende hug · 24 Kæmpens greb · 26 Stammens skjold · 28 Vredens svar · 30 Bjergets hjerte. Passiv på trin 30: +30 % liv, men −10 % våbenskade.
- **Storøkse** (Øksemester): 4 Kløvehug · 7 Kranieknuser · 10 Knoglebrud · 14 Nedrendning · 18 Øksens bue · 22 Skovhuggerhug · 26 Kæmpefald · 30 Verdenskløver. Passiv på trin 30: +15 % våbenskade med et tohåndsvåben.
- **To økser** (Tvillingøkse): 4 Dobbelthug · 7 Vridhug · 10 Undvigehug · 14 Øksekast · 18 Øksedans · 22 Hugregn · 26 Hvirvelvind · 30 Blodhøst. Passiv på trin 30: Venstre hånd slår med 80 % af gangene (halv skade).
- **Krydsstile:** Stenens vrede (Vildskab + Stenhud) · Fældning (Vildskab + Storøkse) · Blodregn (Vildskab + To økser) · Jordskred (Stenhud + Storøkse) · Mur af økser (Stenhud + To økser) · Hentet økse (Storøkse + To økser).
- **Forslag hos træneren:** Bøddel, Ulveblod, Bjerg.

### Magiker

- **Ild** (Kampmagiker): 10 Meteor · 12 Arkansk eksplosion · 14 Spredning af brand · 16 Flammeskjold · 18 Stjernebrand · 20 Kuldegreb · 22 Blink · 24 Flammesøjle · 26 Ildsjæl · 28 Brændende jord · 30 Stjernefald. Passiv på trin 30: +30 % magisk kraft.
- **Tidevand** (Bølgemager): 10 Tidevand · 12 Mana-bølge · 14 Arkan klarhed · 16 Strømskjold · 18 Tidevandets kraft · 20 Strømmens hast · 22 Malstrøm · 24 Strømmens gave · 26 Rensende bølge · 28 Flodvej · 30 Havets favn. Passiv på trin 30: +25 % mana, men −5 % magisk kraft.
- **Frost** (Frostmagiker): 4 Isskår · 7 Splintring · 10 Ispanser · 14 Hagl · 18 Frostånde · 22 Isspyd · 26 Isfængsel · 30 Det absolutte nul. Passiv på trin 30: +20 % magisk kraft.
- **Arkan** (Arkanist): 4 Arkan pil · 7 Ekko · 10 Manarov · 14 Tavshedsrune · 18 Arkan bølge · 22 Udladning · 26 Overflod · 30 Tomrummets port. Passiv på trin 30: +7 % magisk kraft og +15 % mana.
- **Krydsstile:** Varm strøm (Ild + Tidevand) · Tøbrud (Ild + Frost) · Ildrune (Ild + Arkan) · Isflage (Tidevand + Frost) · Kildespring (Tidevand + Arkan) · Krystal (Frost + Arkan).
- **Forslag hos træneren:** Runebrænder, Tøbrud, Ishav.

### Skygge

- **Klinger** (Klingemester): 4 Krydssnit · 7 Svarstik · 10 Senesnit · 14 Flankesnit · 18 Klingedans · 22 Dobbeltstød · 26 Klingestorm · 30 Tusind snit. Passiv på trin 30: Venstre hånd slår med 80 % af gangene (halv skade).
- **Gift** (Giftblander): 4 Sløvende gift · 7 Giftbid · 10 Ætsende gift · 14 Giftglas · 18 Betændelse · 22 Modgift · 26 Nervegift · 30 Kongedød. Passiv på trin 30: +30 % skade fra gift over tid.
- **Mørke** (Snigmorder): 10 Baghold · 12 Dødsmærke · 14 Skyggedans · 16 Skyggeskridt · 18 Adrenalin · 20 Lammende gift · 22 Forsvind · 24 Snigangreb · 26 Dolkevifte · 28 Skyggekappe · 30 Henrettelse. Passiv på trin 30: +10 % våbenskade.
- **Skud** (Skytte): 10 Skarpskydning · 12 Fælde · 14 Pilregn · 16 Tilbagespring · 18 Bolaskast · 20 Giftede knive · 22 Kasteserie · 24 Lammekast · 26 Fokus · 28 Spredt kast · 30 Knivstorm. Passiv på trin 30: +5 % våbenskade.
- **Krydsstile:** Tvillingebid (Klinger + Gift) · Dobbeltskygge (Klinger + Mørke) · Kast og træk (Klinger + Skud) · Kvalt skrig (Gift + Mørke) · Giftsky (Gift + Skud) · Skud fra mørket (Mørke + Skud).
- **Forslag hos træneren:** Duellant, Snigmorder, Jæger.

### Præst

- **Liv** (Helbreder): 10 Lysets kilde · 12 Vagtengel · 14 Genskabelse · 16 Lynhelbredelse · 18 Rensende lys · 20 Livsbånd · 22 Indre ro · 24 Håbets lys · 26 Lysets kæde · 28 Himmelsk værn · 30 Guddommelig hymne. Passiv på trin 30: +5 % magisk kraft og +25 % helbredelse.
- **Straf** (Dommer): 10 Hellig vrede · 12 Ild fra himlen · 14 Retfærdig harme · 16 Skærsild · 18 Tavshedens dom · 20 Lysets lanse · 22 Fanatisme · 24 Bodsgang · 26 Lysstråle · 28 Brændende glorie · 30 Himmelsk dom. Passiv på trin 30: +5 % magisk kraft, men −30 % helbredelse.
- **Værn** (Værner): 4 Værneord · 7 Værnets glød · 10 Tornebøn · 14 Fristed · 18 Værnekreds · 22 Nødbøn · 26 Lysmur · 30 Den ubrudte kreds. Passiv på trin 30: Dine skjolde holder til 30 % mere, +10 % liv og +7 % magisk kraft.
- **Stav** (Stavmester): 4 Stavslag · 7 Fejeslag · 10 Modslag · 14 Velsignet stav · 18 Drejeslag · 22 Hammerfald · 26 Pilgrimsskridt · 30 Klokketårnet. Passiv på trin 30: Du slår selv med staven, og visdom giver kraft i slaget (+15 %). Du parerer 15 % flere slag.
- **Krydsstile:** Dobbelt nåde (Liv + Straf) · Livets skjold (Liv + Værn) · Vandrerens nåde (Liv + Stav) · Gengældelse (Værn + Straf) · Stavens værn (Værn + Stav) · Klokkeslag (Straf + Stav).
- **Forslag hos træneren:** Skytshelgen, Nådens dommer, Klokkemester.

## 5. Faser

1. **Grundlag** (statuseffekter, mål, casttid, trussel, evnebog, venlige mål, nye ressourcer).
2. **Grundsæt** for alle fem klasser (niveau 1–9).
3. **Specialiseringer** (valg, træner, skift, spec-evner og passiver).
4. **Balancering** med simulationsskript.

## 6. Balancering (v0.16)

`pnpm --filter @onlinerpg/server balance` lader hver klasse og specialisering slås mod en sej dukke i 60 sekunder med en enkel rotation (buffs når de ikke er aktive, ellers evnen med mest værdi pr. sekund, afslutninger ved tre kombinationspoint) og skriver skade pr. sekund (DPS), helbredelse pr. sekund (HPS, med 40 % liv), største slag og hvor ofte figuren stod uden ressource.

Mål for rangordenen på niveau 10 uden specialisering: Skygge ≳ Magiker > Barbar > Ridder ≈ Præst i DPS (præsten til gengæld klart størst HPS, ridderen og barbaren mest tåleevne). Skade-specialiseringer ligger 10–30 % over grundsættet; tank- og støttespecialiseringer ligger omkring grundsættet, og deres værdi ligger i det, rotationen ikke måler (skjolde, provokation, buffs).

Ændringer fra første simulation: raseri-angrebet og Hvirvelhug er svækket, og Barbarens styrkevækst er flyttet over på udholdenhed; Skyggens våbenskade følger nu smidighed (`weaponStat: "agi"`); energi- og manaregenerering i kamp er hævet (energi 12 → 15/s, mana 1,5 → 2,5 % af max pr. sekund), fordi figurerne stod uden ressource halvdelen af tiden; Straf, Hellig og Bølgemager er justeret, så støtte- og helbredelsesveje ikke er stærkere i skade end skadeveje.

Typiske tal fra simulationen (niveau 10, uden specialisering; niveau 30 med specialisering: se DESIGN 6.93): Skygge 44, Magiker 41, Barbar 38, Ridder 31, Præst 31 DPS; Præst 53 HPS. Tallene er et udgangspunkt: de skal justeres efter spil med rigtige spillere.

### 6.1 Ressourcepres (v0.19)

Spiltest viste, at man aldrig løb tør for energi eller mana. `pnpm --filter @onlinerpg/server endurance` lader hver klasse tage 8 monstre af sit eget niveau i træk med 4 s gåtur imellem (ingen hvile, ingen eliksirer, alle frie point i hovedattributten) og måler ressourcen ved slut og laveste punkt, hvor tit den bedste evne var for dyr, og i hvilken kamp ressourcen første gang var under 10 %.

Før ændringen sluttede Ridder og Skygge hver kamp på 100 % energi, og Magiker og Præst kom fra niveau 5 aldrig under 84 % mana. Årsager: energi i kamp (15/s) var mere end grundangrebet kostede pr. fælles nedkøling (12), og manaprisen var fast, mens manapuljen og regenereringen (en andel af max) voksede med niveau og INT/VIS.

Ændringer:
- Energi i kamp 15 → 10/s (uden for kamp uændret 30/s). Sværdhug 12 → 14; Skyggens Blødning 25 → 22 og Nådestød 30 → 25, så Skyggen ikke er bundet hele tiden.
- Mana i kamp 2,5 → 1,5 % af max pr. sekund (uden for kamp uændret 6 %).
- Manapriser stiger 8 % pr. niveau over 1 (`abilityCost`, `MANA_COST_PER_LEVEL`); evnebog, handlingslinje og menu viser den aktuelle pris.

Resultat (niveau 1–5): Ridder løber tør efter 6 kampe i træk, Skygge rationerer energi (den bedste evne er for dyr i 35–45 % af beslutningerne fra niveau 5), Magiker og Præst er tomme efter 4–8 kampe og skal hvile. Barbaren (raseri) er uændret.

Bivirkning: i den lange dukketest (60 s uden pause) falder mana- og energiklassernes vedvarende skade (fx Magiker niv. 10: 40 → 22 DPS, Skygge 44 → 32, Ridder 31 → 24), mens Barbaren er uændret (39). Lange kampe (elitefjender, bosser) belaster altså nu ressourcen, og raseri er relativt stærkere der.

Kendt hul: der findes ikke almindelige monstre over niveau 5, så fra niveau 7 er kampene korte, og ressourcen betyder lidt igen.

## 7. Status

- Fase 1 og 2 (rammen og grundsættene) er implementeret i v0.14, fase 3 (specialiseringer, træner, skift for guld) i v0.15 og fase 4 (balancering) i v0.16.
