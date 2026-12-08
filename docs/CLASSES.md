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
**Skygge (kombinationspoint):** Dolkestik (1, +1 punkt) · Kastekniv (1, +1 punkt, afstand) · Blødning (2, afslutning, skade over tid) · Giftdolk (4, gift, +1 punkt) · Undvig (5, større chance for at undvige) · Nådestød (6, afslutning, stor skade) · Bedøvende slag (8, afslutning, bedøver).
**Magiker (støtte og skade):** Ildpil (1) · Frostlanse (1, casttid, sænker) · Helbred (2, selv) · Barriere (3, skjold på en makker) · Forbrænding (4, skade over tid) · Ildstorm (5, område, casttid) · Arkan intellekt (6, buff til gruppen) · Frostnova (8, sænker fjender omkring en).
**Præst (helbreder):** Hellig ild (1) · Helligt lys (1, makker, casttid) · Dom (2) · Fornyelse (3, helbredelse over tid) · Tros skjold (4, absorberer skade) · Bøn (5, gruppen, casttid) · Hast (6, makker løber 40 % hurtigere i 10 s) · Hellig nova (7, område) · Dommedag (9, stor skade, casttid). (Rens udgik: spillere har endnu ingen svækkelser at fjerne.)

## 4. Specialiseringer (niveau 10)

Man vælger én hos træneren **Torvald** (ved værtshuset). Hver giver 3 nye evner (niveau 10, 12 og 15) og en passiv bonus (`shared/src/combat/specs.ts`). Det første valg er gratis; at skifte koster 25 guld pr. niveau. Valget gemmes på figuren (`characters.spec`, migration 9).

- **Paladin:** Lægehånd (stor helbredelse, casttid), Helligt skjold (skjold + trussel), Retfærdig dom (skade der helbreder en selv). Passiv: +15 % magisk kraft, +10 % liv.
- **Vagtridder:** Skjoldblok (−60 % skade i 5 s), Hævnslag (trussel ×3), Uigennemtrængelig (−30 % skade og undvigelse). Passiv: +15 % liv, +10 rustning.
- **Vilddyr:** Dræberhug (dobbelt skade under 30 % liv), Blodrus (+20 % skade), Vilddyrsråb (+10 % skade til gruppen). Passiv: +12 % våbenskade.
- **Bastion:** Jernhud (−30 % skade i 15 s), Hånende brøl (område-provokation), Standhaftighed (helbredelse over tid). Passiv: +20 % liv.
- **Snigmorder:** Baghold (to kombinationspoint, stor skade), Dødsmærke (+25 % skade på målet), Skyggedans (+50 % undvigelse). Passiv: +10 % våbenskade.
- **Skytte:** Skarpskydning (casttid, stor skade), Fælde (område, sænker), Pilregn (område, casttid). Passiv: +10 % våbenskade.
- **Kampmagiker:** Meteor (område, lang casttid), Arkansk eksplosion (område omkring en), Spredning af brand. Passiv: +12 % magisk kraft.
- **Bølgemager:** Tidevand (skjold til gruppen), Mana-bølge (giver en makker mana), Arkan klarhed (+15 % magisk kraft til gruppen). Passiv: +8 % magisk kraft, +20 % mana.
- **Hellig:** Lysets kilde (helbredelse over tid til gruppen), Vagtengel (stort nødskjold), Genskabelse (næsten fuld helbredelse). Passiv: +12 % magisk kraft.
- **Straf:** Hellig vrede (område), Ild fra himlen (skade + brand), Retfærdig harme (skade der helbreder en selv). Passiv: +12 % magisk kraft.

## 5. Faser

1. **Grundlag** (statuseffekter, mål, casttid, trussel, evnebog, venlige mål, nye ressourcer).
2. **Grundsæt** for alle fem klasser (niveau 1–9).
3. **Specialiseringer** (valg, træner, skift, spec-evner og passiver).
4. **Balancering** med simulationsskript.

## 6. Balancering (v0.16)

`pnpm --filter @onlinerpg/server balance` lader hver klasse og specialisering slås mod en sej dukke i 60 sekunder med en enkel rotation (buffs når de ikke er aktive, ellers evnen med mest værdi pr. sekund, afslutninger ved tre kombinationspoint) og skriver skade pr. sekund (DPS), helbredelse pr. sekund (HPS, med 40 % liv), største slag og hvor ofte figuren stod uden ressource.

Mål for rangordenen på niveau 10 uden specialisering: Skygge ≳ Magiker > Barbar > Ridder ≈ Præst i DPS (præsten til gengæld klart størst HPS, ridderen og barbaren mest tåleevne). Skade-specialiseringer ligger 10–30 % over grundsættet; tank- og støttespecialiseringer ligger omkring grundsættet, og deres værdi ligger i det, rotationen ikke måler (skjolde, provokation, buffs).

Ændringer fra første simulation: raseri-angrebet og Hvirvelhug er svækket, og Barbarens styrkevækst er flyttet over på udholdenhed; Skyggens våbenskade følger nu smidighed (`weaponStat: "agi"`); energi- og manaregenerering i kamp er hævet (energi 12 → 15/s, mana 1,5 → 2,5 % af max pr. sekund), fordi figurerne stod uden ressource halvdelen af tiden; Straf, Hellig og Bølgemager er justeret, så støtte- og helbredelsesveje ikke er stærkere i skade end skadeveje.

Typiske tal fra simulationen (niveau 10, uden specialisering): Skygge 44, Magiker 41, Barbar 38, Ridder 31, Præst 31 DPS; Præst 53 HPS. Tallene er et udgangspunkt: de skal justeres efter spil med rigtige spillere.

## 7. Status

- Fase 1 og 2 (rammen og grundsættene) er implementeret i v0.14, fase 3 (specialiseringer, træner, skift for guld) i v0.15 og fase 4 (balancering) i v0.16.
