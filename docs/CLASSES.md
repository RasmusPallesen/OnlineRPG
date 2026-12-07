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
**Præst (helbreder):** Hellig ild (1) · Helligt lys (1, makker, casttid) · Dom (2) · Fornyelse (3, helbredelse over tid) · Tros skjold (4, absorberer skade) · Bøn (5, gruppen, casttid) · Hellig nova (7, område) · Dommedag (9, stor skade, casttid). (Rens udgik: spillere har endnu ingen svækkelser at fjerne.)

## 4. Specialiseringer (niveau 10)

Man vælger én. Hver giver 3 nye evner (niveau 10, 12, 15), en passiv bonus og ændrer en eller to af grundevnerne. Skift koster guld hos en træner (stigende med niveau). Valget gemmes på figuren.

- **Paladin:** Lægehånd (stor helbredelse på en makker), Helligt skjold (skjold + trussel), Retfærdig dom (skade der helbreder en selv). Passiv: +helbredskraft.
- **Vagtridder:** Skjoldblok (−60 % skade, kort), Hævn (skade efter hvert slag man tager), Uigennemtrængelig (stor rustning). Passiv: +rustning og liv.
- **Vilddyr:** Dræberhug (stor skade ved lavt liv), Blodrus (skade + helbred), Vilddyrsråb (+skade til gruppen). Passiv: +skade.
- **Bastion:** Jernhud (−30 % skade i lang tid), Hånende brøl (område-provokation), Standhaftighed (liv over tid). Passiv: +liv.
- **Snigmorder:** Baghold (stor åbningsskade), Dødsmærke (mål tager mere skade), Skyggedans (kort usynlig og undvigende). Passiv: +skade fra afslutninger.
- **Skytte:** Skarpskydning (casttid, stor skade på afstand), Fælde (sænker i området), Bagholdsråb (bevægelse). Passiv: +rækkevidde.
- **Kampmagiker:** Meteor (område, stor casttid), Arkansk eksplosion, Spredning af brand. Passiv: +trylleskade.
- **Bølgemager:** Tidevand (skjold til gruppen), Mana-bølge (giver en makker mana), Arkan klarhed (hurtigere casttid for gruppen). Passiv: +skjold og manaregen.
- **Hellig:** Lysets kilde (stor helbredelse over tid på gruppen), Vagtengel (nødskjold), Genskabelse (fjerner og helbreder). Passiv: +helbredskraft.
- **Straf:** Hellig vrede (område), Ild fra himlen (skade over tid), Retfærdig harme (skade, der helbreder gruppen lidt). Passiv: +trylleskade.

## 5. Faser

1. **Grundlag** (statuseffekter, mål, casttid, trussel, evnebog, venlige mål, nye ressourcer).
2. **Grundsæt** for alle fem klasser (niveau 1–9).
3. **Specialiseringer** (valg, træner, skift, spec-evner og passiver).
4. **Balancering** med simulationsskript.

## 6. Status

- Fase 1 og 2 (rammen og grundsættene) er implementeret i v0.14. Tallene er første bud.
- Fase 3 (specialiseringer) og 4 (balancering) følger.
