# Klasser, evner og specialiseringer

Designdokument for kampsystemet ud over de første tre evner pr. klasse. Besluttet sammen med spilleren:
**hybrid progression** (fast grundsæt til niveau 9, specialisering ved niveau 10, skift hos en træner mod guld),
**casttid** på de store trylleformularer, **egne mekanikker** (raseri for Barbar, kombinationspoint for Skygge) og
**specialisering for alle fem klasser**.

## 1. Roller

| Klasse | Rolle | Ressource | Specialiseringer (niveau 10) |
|---|---|---|---|
| Ridder | Tank og beskytter | Energi | **Paladin** (helligt: heler og beskytter andre) · **Vagtridder** (ren tank) |
| Barbar | Tank/skade | **Raseri** | **Vilddyr** (skade) · **Bastion** (tank) |
| Skygge | Nærkampsskade | Energi + **kombinationspoint** | **Snigmorder** (nær, burst) · **Skytte** (afstand, fælder) |
| Magiker | Skade og støtte | Mana | **Kampmagiker** (skade) · **Bølgemager** (støtte) |
| Præst | Helbreder | Mana | **Hellig** (helbred) · **Straf** (skade) |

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

## 4. Specialiseringer (niveau 10-30)

Man vælger én hos træneren **Torvald** (ved værtshuset). Hver giver en evne hvert andet niveau fra 10 til 30 (11 i alt; niveau 30 er en signaturevne) og en passiv bonus (`shared/src/combat/specs.ts`). Det første valg er gratis; at skifte koster 25 guld pr. niveau. Valget gemmes på figuren (`characters.spec`, migration 9). Baggrund og mekanikker: DESIGN 6.93.

- **Paladin** (hellig beskytter, der heler og værner sine makkere): 10 Lægehånd · 12 Helligt skjold · 14 Retfærdig dom · 16 Indviet jord · 18 Lys over de trofaste · 20 Retfærdighedens hammer · 22 Rensende hånd · 24 Lysets aura · 26 Guddommelig beskyttelse · 28 Forbøn · 30 Lysets dom. Passiv: +15 % magisk kraft og +10 % liv.
- **Vagtridder** (ren tank, der tåler utroligt meget og holder fjenderne på sig): 10 Skjoldblok · 12 Hævnslag · 14 Uigennemtrængelig · 16 Tordenslag · 18 Skjoldkast · 20 Afvæbn · 22 Jernvilje · 24 Skjoldstød · 26 Hold linjen · 28 Vogterens ed · 30 Sidste skanse. Passiv: +15 % liv og +10 rustning.
- **Vilddyr** (rasende skadesgiver, der slagter alt på sin vej): 10 Dræberhug · 12 Blodrus · 14 Vilddyrsråb · 16 Rovdyrsspring · 18 Flå · 20 Rovdyrsinstinkt · 22 Blodigt brøl · 24 Tvillinghug · 26 Vanvid · 28 Blodets kald · 30 Blodstorm. Passiv: Ingen ekstra bonus: skaden ligger i evnerne.
- **Bastion** (en mur af kød og raseri, der holder fjenderne fast): 10 Jernhud · 12 Hånende brøl · 14 Standhaftighed · 16 Kødskjold · 18 Trodsigt hug · 20 Jordrystelse · 22 Ædende hug · 24 Kæmpens greb · 26 Stammens skjold · 28 Vredens svar · 30 Bjergets hjerte. Passiv: +30 % liv, men −20 % våbenskade.
- **Skyggen vælger ikke længere én vej, men træner fire linjer** (prøve, DESIGN 6.177). Snigmorderens og Skyttens evner herunder er nu linjerne Mørke og Skud, og tallene er trin i linjen. Passiverne vokser med trinnet og er fulde på 30. Dertil kommer:
  - **Klinger:** 4 Krydssnit · 7 Svarstik · 10 Senesnit · 14 Flankesnit · 18 Klingedans · 22 Dobbeltstød · 26 Klingestorm · 30 Tusind snit. Passiv: venstre hånd slår med.
  - **Gift:** 4 Sløvende gift · 7 Giftbid · 10 Ætsende gift · 14 Giftglas · 18 Betændelse · 22 Modgift · 26 Nervegift · 30 Kongedød. Passiv: +1 % giftskade pr. trin.
  - **Krydsstile** (trin 15 i begge): Tvillingebid, Dobbeltskygge, Kast og træk, Kvalt skrig, Giftsky, Skud fra mørket.
- **Snigmorder** (nærkampens skygge: stor åbningsskade og undvigelse): 10 Baghold · 12 Dødsmærke · 14 Skyggedans · 16 Skyggeskridt · 18 Adrenalin · 20 Lammende gift · 22 Forsvind · 24 Snigangreb · 26 Dolkevifte · 28 Skyggekappe · 30 Henrettelse. Passiv: +10 % våbenskade.
- **Skytte** (dræber på afstand med præcise skud og fælder): 10 Skarpskydning · 12 Fælde · 14 Pilregn · 16 Tilbagespring · 18 Bolaskast · 20 Giftede knive · 22 Kasteserie · 24 Lammekast · 26 Fokus · 28 Spredt kast · 30 Knivstorm. Passiv: +5 % våbenskade.
- **Kampmagiker** (ren skade: meteorer og eksplosioner): 10 Meteor · 12 Arkansk eksplosion · 14 Spredning af brand · 16 Flammeskjold · 18 Stjernebrand · 20 Kuldegreb · 22 Blink · 24 Flammesøjle · 26 Ildsjæl · 28 Brændende jord · 30 Stjernefald. Passiv: +30 % magisk kraft.
- **Bølgemager** (støtte: styrker makkernes våben, giver skadeskjolde og holder gruppen i gang): 10 Tidevand · 12 Mana-bølge · 14 Arkan klarhed · 16 Strømskjold · 18 Tidevandets kraft · 20 Strømmens hast · 22 Malstrøm · 24 Strømmens gave · 26 Rensende bølge · 28 Flodvej · 30 Havets favn. Passiv: +25 % mana, men −15 % magisk kraft: styrken ligger i støtten.
- **Hellig** (helbreder gruppen med stærke, stille formularer): 10 Lysets kilde · 12 Vagtengel · 14 Genskabelse · 16 Lynhelbredelse · 18 Rensende lys · 20 Livsbånd · 22 Indre ro · 24 Håbets lys · 26 Lysets kæde · 28 Himmelsk værn · 30 Guddommelig hymne. Passiv: +15 % magisk kraft og +15 % helbredelse.
- **Straf** (lysets vrede: brænder fjender og heler sig selv): 10 Hellig vrede · 12 Ild fra himlen · 14 Retfærdig harme · 16 Skærsild · 18 Tavshedens dom · 20 Lysets lanse · 22 Fanatisme · 24 Bodsgang · 26 Lysstråle · 28 Brændende glorie · 30 Himmelsk dom. Passiv: +5 % magisk kraft, men −30 % helbredelse.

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
