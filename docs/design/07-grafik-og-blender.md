# Grafik, stile, Blender-modeller, partikler og vejr

_Del af det tekniske design; indekset står i [../DESIGN.md](../DESIGN.md). Afsnitsnumrene er uændrede._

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
- **Materialer:** oprindeligt en fælles palet uden teksturer; siden 6.148 har hver genstand ét bagt materiale med slid.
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
- **Klienten** (`engine/weather.ts`, `sky.ts`, `rain.ts`, `environment.ts`): `WeatherBlend` glider blødt mod den nye vejrtype (ca. 20 s) og tænder lyn under uvejr. **Skyer** er en shader på himmelkuplen: støj (fbm) på en flade set i perspektiv, to lag der driver med vinden i hver sin fart, tykke skyer med mørk kerne og lyse kanter, rødlige ved solnedgang, blågrå om natten, og med et tyndt højt lag. Sol, måne og stjerner dæmpes af skydækket og er helt væk i overskyet vejr, regn og sne (`skyVeil`): skydækket er uden huller, der er ingen glød, og der kastes ingen skygger. En del af lyset kommer så fra hele himlen (halvkuglelyset), og skyggekortet tegnes ikke. Om natten er der et mindste lys (`NIGHT_LEAST`), så en storm uden måne ikke bliver sort. Let overskyet og tåget vejr skjuler dem ikke, og det gør plateauets faste, lette snefald i klart vejr heller ikke. **Regn** er dråber, byger og stænk (`Rain`, se 6.129). **Tåge** skalerer tågeafstandene (tåget: 17 %). Himmel, tåge og lys trækkes mod gråt, og solen, halvkuglelyset og HDRI-lyset dæmpes efter vejret; lynet blinker i himlen og lyset.
- Virker i Lindevang og Askeheden (ikke i krypten). `?weather=storm` i adressen fastholder et vejr (til afprøvning), på samme måde som `?time=12`. Skift vises som en linje i chatten ("☁ Vejret skifter: …").
- **Lyd** (`engine/weatherAudio.ts`): syntetiseret med Web Audio, ingen lydfiler. Regn er filtreret hvid støj (susen) plus brun støj (rislen, kraftigere i uvejr); vinden er bølgende brun støj gennem et filter, hvis midte følger vindstødene; torden er et brag og en rullen af brun støj, der kommer efter lynet (nær lyn er højt og skarpt, fjern er dump). Lydkonteksten oprettes ved første tryk eller tastetryk (browserens regel). Intet vejr høres i krypten. Lydstyrken (0–100, standard 60) er en skyder i boksen øverst til venstre og gemmes i browseren (`ui/audioSettings.ts`).
- **Kommando for GM-konti:** `/vejr` viser vejret, `/vejr storm 20` sætter det i 20 min (id'erne eller skyfrit, let, skyet, regn, uvejr, tåge); `/hjælp` viser det for administratorerne. Kun konti i GM_ADMINS.

### 6.68 Zombiens model (realistisk stil)

Zombien (6.65) har fået sin egen realistiske model, `zombie`, bygget af `scripts/blender/build_zombie.py` ud fra Quaternius' bonde (CC0) med samme fremgangsmåde som Landstrygeren (6.33): delene stilles i grundfilens A-positur og beholder Quaternius' vægte, så `bind_and_export.py` pakker den uden `--rebind`. Skelettet er ikke rørt, og rig-testen siger "OK: animationerne passer". I KayKit-stilene vises den stadig som skeletlakajen (`KAYKIT_MONSTER_STAND_IN`).

- **Silhuet (fase 1):** skæg og øjenbryn er fjernet, og håret er tyndet ud (cirka 45 % af hårkortene og en skaldet plet over højre tinding). Venstre underarm er revet af midt på: armen skæres langs en takket flade, og hullet lukkes af en stump med kød og en splintret knogle, der sidder stift på `lowerarm_l`. Skjorten har et ujævnt hul over venstre bryst med en mørk brysthule og tre ribben bagved (vægte fra skjorten), og 16 stofstrimler hænger fra skjortens kant, ærmerne og buksebenene (vægte fra de nærmeste punkter; skjortens strimler mest fra bækkenet, så de ikke flækker mellem benene). Armen mangler på venstre side, fordi zombier ikke har udstyr i hænderne.
- **Materialer (fase 2), præcis 3:** `Zombie_Hud` er et atlas på 1024 px, hvor hovedets og armenes hudteksturer er lagt sammen og farvet grågrønne og plettede, med blå mærker, mørke årer og ujævne sår (lysstyrken fra originalen bevares, så ansigtets træk står). Atlasset har også de mælkehvide øjne og felter med kød, knogle og brysthule og sit eget normalmap. `Zombie_Klaeder` er bondetøjet falmet og snavset med indtørret blod, der er løbet ned, og mørke flænger. `Zombie_Haar` er gråt med huller; alfa går gennem en Math Round-knude, så glTF-eksporten giver `alphaMode: MASK` (skarpe kanter, ingen sortering).
- **Gentagelig:** alt tilfældigt kommer fra et fast frø (`SEED`), og to kørsler giver bit for bit samme punkter, UV'er, vægte og teksturer. Billeder skrives med `foreach_set` og `pack()`: værdierne gemmes, som de står (sRGB), uden gammakorrektion.
- **Resultat:** 10.243 trekanter, ca. 1,8 m, 665 KB pakket. Set i spillet stå, gå og angribe. Død og angreb er også tjekket i Blender ved at lægge klippene fra `animations.glb` på en kopi, og intet går igennem kroppen.

### 6.69 Slottets stueetage i den realistiske stil

Stueetagen (`castle_ground`) vises nu i den realistiske stil som én Blender-model i stedet for de grå kasser; de andre stile viser stadig kasserne. Kæden er den samme som kryptens og skal genbruges til de tre andre etager:

```
pnpm --filter @onlinerpg/client castle-layout
blender -b -P packages/client/scripts/blender/build_castle.py -- --export
pnpm --filter @onlinerpg/client realistic-castle
```

`castle-layout` skriver `art/castle/castle_ground_layout.json` (rum, døre, trapper, alle kasser og møblernes mål). `build_castle.py` bygger ud fra filen og flytter aldrig noget: murene er huggede sten med sokkel, gesims, bånd, pilastre og segmentbuer i døråbningerne, og fladen ligger 8 cm inden for kollisionen, så man aldrig går ind i noget, der ser massivt ud. Gildesalen (`doubleHeight`) får en murkrans op til 14 m med spidsbuevinduer og lysekroner i kæder fra bjælker. De andre rum har ingen lysekroner: der er intet loft at hænge dem i, og en bjælke i 6-7 m skar kameraets billede. `--fase 1` giver den grove form (klodser farvet efter `part`, gulve efter rummets `kind`), og `--render F` gemmer skærmbilleder af planen og rummene.

**Inventar med kollision.** Møbler, søjler, statuer, sarkofager og trapperne skal kunne støde imod, ellers går man igennem dem. De står derfor som kasser i `packages/shared/src/world/castleFurniture.ts` (sammen med murene fra `generateCastleLayout`), med faste mål pr. `part` (`CASTLE_FURNITURE_SIZES`), og Blender stiller byggesættets moduler præcis i kasserne. Testen `castleFurniture.test.ts` sikrer, at alt står inde i et rum, fri af murene og 2 m fra hver dør, og at intet overlapper. Hovedtrappen er en massiv kasse op til loftet og Kældertrappen en skakt med brystning og en låst låge; når trapperne bliver zoneskift, skal porten ligge ved foden.

**Byggesættet** er 34 moduler med foden i origo og forsiden mod -Y (søjle, statue, bænke, borde, trone, reoler med bøger, hylder, sarkofager, kiste, tønde, våbenstativ, rustning, køje, spillet til faldgitteret, ildsted, læsepult, alter, brønd, plantekar, dødt træ, fakkelholder, faldgitter, lysekrone, portrætter, spejl og faner). Placeringerne er sammenkædede kopier i Blender, og pakkescriptet gør gentagelserne til GPU-instanser (`EXT_mesh_gpu_instancing`), så etagen kun har ca. 28.000 unikke trekanter (ca. 150.000 tegnet) og fylder 3,3 MB pakket (budget ca. 6 MB). Malerier, spejle og faner sættes automatisk på murene, fri af døre, fakler og høje møbler. Teksturerne er Poly Havens fra `art/crypt/textures` (CC0); marmorgulvet og portrætterne tegner scriptet selv.

**Klienten:** `createRealisticCastle(etage)` (`src/engine/realisticCastle.ts`) indlæser `public/models/realistic/castle_<etage>.glb`, når stilen er realistisk og `zone.look === "castle"`; kasserne filtreres fra tegningen, men kollisionen er uændret, og flammerne er de samme levende flammer som i krypten. Afprøvet i spillet med `/gå castle_ground`: gået fra Portbygningen gennem Vestibulen, Trappehallen, Gildesalen, Biblioteket, Køkkenet, Tjenergangen, Nordgangen og haven til Mausoleet og Kapellet; søjler, bænke, borde og trapper stopper figuren præcis ved modellens kant, og billedhastigheden var 79-112 FPS (186-350 tegnekald).

**Anden runde (snavs, fakler, spejle og figurer).** Murene og gulvene havde for lidt variation, og Poly Havens teksturer gentager sig hver 1-3 m. Støjen ligger derfor i to lag. Teksturerne får fin støj (pletter, løbestriber og salpeter), som scriptet lægger på med sømløs FFT-støj; den grove støj gentog sig synligt med teksturen og er holdt lav. Den store variation ligger i vertex-farver, som ikke gentager sig: opstigende fugt forneden på murene, sod over faklerne, pletter over flere meter og mørkere gulv langs murene. Derfor er murenes flader delt i et gitter på 1 m og gulvene på 1,5 m. Faklerne er flere (49 mod 14): `castleFurniture.ts` sætter en fakkel for hver 14 m langs murene, fri af døre, hjørner og høje møbler, og en test holder dem på murene. Lyset er stadig en pulje på 8 punktlys, så flere fakler koster ikke mere lys. Punktlysene kaster ikke skygge og skinner gennem murene, så marmorgulvet blev gjort mere mat (ruhed 0,5); ellers gav lys fra Gildesalen svævende glanspletter i Spejlsalen.

Statuerne og gisanterne (den døde i sten på sarkofagernes låg) er nu Quaternius' bonde (CC0, `art/monsters/human_male.glb`). Scriptet stiller ham med IK (hænderne på sværdet eller over kors på maven), lægger armaturen fast og laver ham om til forvitret sten med kjortel, krone og sværd. Sarkofagerne har fået buegang og rosetter i relief. Figurerne fylder ca. 10.000 trekanter hver, men instanceres, så pakken er nu 5,4 MB og 110.000 unikke trekanter. Glatte flader deler nu hjørner i `Geo`, ellers ser de kantede ud trods glat skygge.

Spejlene kan man spejle sig i. `realisticCastle.ts` finder glasset (materialet `Spejl`) og lægger et `Reflector`-plan over rektanglet under buen. Pakningen kvantiserer punkterne og lægger skalaen i instansens matrix, så rektanglet regnes ud fra geometrien i verdenskoordinater. Hvert spejl tegner scenen en gang til, så kun de to spejle, man ser mest direkte på inden for 18 m, spejler; de andre viser det mørke glas. Spejlbilledets opløsning følger skærmen (75 %). Den realistiske pipeline tegner scenen igen med et normal-materiale til GTAO, og spejlene springer den tegning over, ellers bliver deres billede til normaler. I Spejlsalen var billedhastigheden ca. 90 FPS med to aktive spejle. Rummets beskrivelse i `castle.ts` ("spejle, der intet viser") passer ikke længere; den er ikke ændret.

Commit `art/castle/castle.blend`, `castle_ground_layout.json` og `public/models/realistic/castle_ground.glb`; den upakkede `art/castle/castle_ground.glb` (ca. 30 MB) er ikke i git, som kryptens.

### 6.72 Vampyrhoffets modeller (realistisk stil)

Fem af vampyrhoffets monstre (6.70) har fået egne realistiske modeller, bygget af `scripts/blender/build_vampires.py -- --model <model>` ud fra `human_male` og `human_female` (Quaternius' bønder, CC0) på samme måde som zombien (6.68). Delene står i grundfilens A-positur og beholder Quaternius' vægte, så `bind_and_export.py` pakker dem uden `--rebind`. Skelettet er ikke rørt, og rig-testen siger "OK: animationerne passer" for alle fem.

- **Fælles:** bleg hud med svage blå årer (thrallen gråblå og tør, bruden vokshvid), røde iris med et glødekort (emissiveStrength 4, så blikket kan anes på 15-20 m; thrallens er svagere og tomt), små hvide hugtænder (2,2 cm, stift på `Head`) og øreflipper trukket op til en spids. Hugtænderne ses tydeligt tæt på, men ikke på 15-20 m; det kan en så lille detalje ikke.
- **Dragterne:** `vampire_thrall` har et vinrødt livré for og bag og jernlænker om håndleddene; `vampire_bride` en lang, flosset kjole med blod og langt sort hår (en skal med spidse totter i hårets tekstur); `vampire_guard` sort fløjlsuniform med frakkeskøder, høj krave og blodrød kappe; `vampire_alchemist` lang frakke med kemikaliepletter, bælte med flasker og lupbriller; `vampire_librarian` (Bibliotekaren) gråt hår og skæg, lang mørkeblå kåbe med guldborter, høj vinrød krave og små briller.
- **Skørter og frakker følger benene:** vægtene går fra bækkenet øverst til låret og under knæet underbenet på den side, punktet sidder; midt for og bagpå deler de to ben. Testet med et håndstillet skridt på 32° i Blender og gå, løb og angreb i spillet; kjolen kunne blive til anklerne.
- **3 materialer pr. model:** `Hud` (atlas på 1024 px med hoved, arme, øjne og tænder), `Dragt` (bondetøjet nedskaleret i ét felt og de nye dele i resten, med normal- og ORM-kort; blod, snavs og borter er tegnet med numpy) og `Haar`. Huden er skilt ud af armobjekterne (`VP_Hud_Arme`; kvindens mørke handsker er gjort til bare hænder), og dragtens nye dele hedder `…_Body` eller `…_Legs`, så udstyrets tint (`bloodline_plate`, `bloodline_greaves`) kun farver tøjet.
- **Resultat:** 12.600-13.900 trekanter, 510-550 KB pakket. Set i spillet i slottet: står oprejst, våbnet i hånden, gå og angreb uden at tøjet stikker igennem. Monstrenes `model` i `monsterSeed.ts` skifter i en separat ændring; under afprøvningen blev den kun sat lokalt.

### 6.75 Flyvende væsner: flagermusens rig i klienten

Flagermusen (`model: "bat"`, bruges af Blodflagermusen og Vampyrflagermusen) har ikke menneskeskelettet, så den bruger ikke de fælles animationer. I `CharacterView.ts` er der en tredje rig, `BAT`, valgt efter monstrets modelnavn (`OWN_RIGS`), kun i den realistiske stil og kun når `bat.glb` er pakket (ellers vises stedfortræderen som før). Forskellene fra de andre monstre:

- **Egne klip i glb'en:** `loadRealisticMonsterClips` (`assets.ts`) læser animationerne fra selve `public/models/realistic/monsters/bat.glb`. Kontrakten står i `flyerRig.ts`: `Hover` (stille), `Fly` (al bevægelse), `Attack`, `Hit`, `Death`. Mangler et klip, skriver klienten en advarsel i konsollen (`missingFlyerClips`).
- **Hele kroppen angriber:** `Attack` og `Hit` afspilles på alle knogler, også mens den flyver (de menneskelige monstres overkrops-overlay bruges ikke).
- **Svæv i modellen:** figuren står på jorden, og kroppen svæver ca. 1,2 m oppe i selve modellen (`FLYER_BODY_HEIGHT`). Navneskilt, hovedets position (skadetal og projektiler) og valg-cylinderen (bredere og lavere) følger højden; andre monstre er uændrede (`heights` er kun sat på `BAT`).
- Modellens krav står i `docs/opgaver/flagermus-blender.md`. Klientdelen er ikke prøvet mod en rigtig model; den prøves, når `bat.glb` er pakket (`pnpm --filter @onlinerpg/client realistic-monsters`).

### 6.76 Varulven (realistisk stil)

`werewolf` (Den døde have, niveau 15, flokke på tre) har fået en egen model, bygget af `scripts/blender/build_werewolf.py` ud fra grundfilens Superhero-krop (`monster_base.blend`). Skelettet og kroppens vægte er ikke rørt, så alle animationer passer; rig-testen siger "OK: animationerne passer (31 klip)", og `bind_and_export.py` kørte uden `--rebind`. Alt tilfældigt kommer fra frøet 15 (+1, +2 til skud og kindhår), så scriptet giver det samme hver gang. Billeder: `-- --render F [--head] [--pose skridt|arme|slag]`; `--fase 1` giver den grove form. Scriptet kan køres i Blender MCP med `sys.argv = ["blender", "--", ...]` og `exec(compile(...))`.

Der er to varianter (`--variant`):

- **`ulv` (standard, den der er pakket):** en fuldt forvandlet, pelsklædt ulv uden bar hud og bukser. Figuren er krumbøjet og lav: overkroppen skubbes 24 cm frem og sænkes 17 cm ved hovedet (kun i meshet; skelettet står oprejst), og armenes mesh er strakt 30 % ud langs armen (`arm_stretch`; klørne og kammene på armene følger med via `body_shift`). Hovedet er forstørret 1,3 gange med lang snude og åben underkæbe med tænder, høje spidse ører og tykt kindhår.
- **`forvandling`:** midt i forvandlingen, halvt menneske: pels i pletter på ryg, skuldre, underarme, underben og isse, ellers bleg, rynket hud med blodige revner, små skud af pels langs kanten (`boundary_tufts`) og flossede bukser. Bygges med `--variant forvandling`; ikke pakket.

Fælles for begge:

- **Pels uden partikler:** manke, rygkam, brystkrave og kamme på arme og lår er kegler (stift på knoglen) for en takket silhuet. Pelsen er en selvbygget tekstur af støj, der er vredet af anden støj (rette striber gav synlige lodrette linjer), med snavs, sammenklistrede blodpletter og en lysere kam på brystet. Halen (ca. 0,7 m) er stift på `pelvis` og svinger ikke.
- **Øjne:** en lille bule med en egen 512 px-tekstur: gullig, åreramt øjenhvide, gul iris med orange stråler og en mørk ring, lodret pupil og glød (kun irissen lyser stærkt). De ligger i `Varulv_Oejne`.
- **3 materialer:** `Varulv_Pels` (atlas 1024 px, farve og normal), `Varulv_Hud` (snude og kæbe, elfenben til tænder og klør, i forvandlingen også huden) og `Varulv_Oejne`. Alle teksturer er højst 1024 px; 2048 px blev overvejet og fravalgt, fordi figuren ses på 15-20 m.
- **Resultat (`ulv`):** 19 dele, ca. 12.900 trekanter (budget 15.000), 583 KB pakket.
- Armene er så lange, at overgangen mellem over- og underarm er lidt rørformet; pelsen er mørk og ret ensfarvet. Ikke set i spillet endnu (fase 4 mangler).
- Varulvens hastighed er ikke en modelsag (en senere kodeopgave).

### 6.77 Flagermusen (realistisk stil): grundmodel, klip og eksport

`bat` (Blodflagermus, scale 0,55, og Vampyrflagermus, scale 1,1) bruger ikke Quaternius' skelet, så den har sin egen grundmodel `art/monsters/bat_base.blend` med et lille skelet og sine egne klip, indbygget i `bat.glb` (klientdelen er 6.75). Skelettet kan blive grundlag for fremtidige flyvende væsner. Kæden er fire scripts i `scripts/blender/`:

1. `build_bat_base.py` skriver `bat_base.blend`: skelettet (Edit Mode kun her) og grove klodser, bundet. `-- --render F` giver billeder med spændte og foldede vinger.
2. `animate_bat.py` tilføjer de fem klip som Actions (24 billeder i sekundet, fake user). Hvert billede stilles i verdensrummet (drejninger om punkter) og læses tilbage som lokale drejninger, så knoglernes akser ikke betyder noget.
3. `build_bat.py` bygger den detaljerede flagermus ud fra `bat_base.blend` (erstatter klodserne), gemmer `bat.blend` og kører `animate_bat.py` på den. Støj- og billedfunktionerne hentes fra `build_werewolf.py` og `build_bat_base.py`.
4. `export_bat.py` eksporterer `bat.glb` (glTF Binary, Actions, samplet, uden optimering) og tjekker indholdet: præcis de fem klip, alle 39 knogler som joints, skin på alle dele og 3 materialer. Pakning: `pnpm --filter @onlinerpg/client realistic-monsters` (`public/models/realistic/monsters/bat.glb`, 4,1 MB → 0,9 MB). `bind_and_export.py` og `check-monster-rig` gælder ikke for flagermusen.

- **Skelet (39 knogler):** `root` (på jorden), `body` (kroppen, 1,2 m over jorden), `spine`, `neck`, `head`, `jaw`, `tail`, `ear_l/r`, `leg_l/r`, `foot_l/r`; pr. vinge (`_l` = +X) `shoulder`, `upperarm`, `forearm`, `hand`, `thumb` og fire fingre med to led (`finger1_1_l` til `finger4_2_l`). Vingefang ca. 1,6 m, kroppen ca. 0,35 m, front mod -Y.
- **Klip (præcise navne):** `Hover` (27 billeder, 1,08 s, løkke, to slag), `Fly` (19 billeder, 0,79 s, løkke, tre slag, kroppen hælder 14° fremad, benene ind), `Attack` (19 billeder, 0,79 s: optakt, et styrt på 30 cm mod -Y og tilbage, kæben bider), `Hit` (10 billeder, 0,42 s), `Death` (29 billeder, 1,21 s; kroppen falder fra 1,2 m til 0,14 m og ender i en stabil, liggende positur med foldede vinger). Nedslaget har strakte fingre og er hurtigt, opslaget er langsommere med bøjede fingre, og underarm og hånd følger efter med lille forsinkelse. `Attack` bevæger kroppen 30 cm frem og tilbage; resten af klippene bevæger den kun lodret. `Hover` og `Fly` er lukkede løkker (sidste billede = første).
- **Model:** 54 dele (39 skindede objekter plus stænger til arme og fingre), 4.588 trekanter, 3 materialer (`Flagermus_Pels`, `Flagermus_Hud` til vinger, ører, snude, tænder og klør, `Flagermus_Oejne`). Hinden er to lag med 3 mm tykkelse, så den ses fra begge sider, skalloperede kanter mellem fingrene og vægte, der blandes mellem fingerleddene; årerne er malet. Teksturerne er selvbyggede (støj og striber, frø 14) og højst 1024 px.
- **Ikke gjort:** hinden er ikke halvgennemsigtig (ingen alfa; den er mørkerød og ugennemsigtig). Hovedet er småt set fra 15-20 m; vingeomridset og ørerne giver silhuetten. Ikke set i spillet endnu; hvis højde, hitbox eller klip ser forkerte ud, rettes det i klienten (6.75).

### 6.81 Frostplateauets byggesæt fra Blender

Monolitterne, hytterne og granerne på Frostplateauet (6.82) er nu modeller fra Blender i stedet for pladsholdere og Quaternius' sommergraner. `scripts/blender/build_frost.py` bygger hele sættet i Python (former, materialer og baking), så det kan bygges igen med én kommando, og `pnpm --filter @onlinerpg/client realistic-frost` pakker det til `public/models/realistic/frost_kit.glb` (3,8 MB, meshopt og WebP) og skriver `src/engine/frostKit.ts`.

**Indhold:** monolitter i tre højder (8, 10,5 og 13 m), en knækket og en væltet, kæmpetrin og brudstykker, den forladte bjælkehytte i præcis `CABIN_SIZE` (runde bjælker med hjørneknuder, sadeltag, der synker på midten, dør på klem, snedrive op til vinduet, istapper fra udhænget), fem frosne graner (2.300 til 3.800 trekanter, 2 materialer) og to døde løvtræer. Mål i meter, pivot ved foden, front mod -y i Blender (spillets +z). Klienten (`kitStructures` i `realisticFrost.ts`) vælger den monolit, hvis højde ligger nærmest kassen, og skalerer den til kollisionens mål; træerne står efter layoutets træer, og døde træer står spredt i åbent land.

**Sne bages ikke ind.** Spillet lægger sneen på i shaderen (`addSnowLayer`) efter opadvendte flader, så den ligger rigtigt, uanset hvordan et modul er drejet. I stedet har hvert hjørne en farvekanal (`COLOR_0`), som materialerne ikke bruger som farve: R er vinden (0 ved stammen, 1 i grenspidserne; shaderen svajer grenene med vindstød, der går hen over skoven), G er himlen (stråler opad i Blender: 0 under tag og udhæng, så der ikke ligger sne under hyttens tag), og B er ambient occlusion bagt med Cycles.

**Teksturer og baking.** Fliseteksturer fra Poly Haven (CC0) med 512 px/m: `rock_08` (scriptet laver en kold, gråblå udgave, fordi originalen er sandfarvet), `knotted_pine_bark`, `bark_willow_02`, `rough_wood` og `weathered_planks`. To kort er bagt fra højpolygon-geometri i scriptet: grankvisten (to kviste med ca. 9.000 nåle og lidt rim i spidserne; farve med alfa, normal og AO, set ovenfra med et ortografisk kamera) og et kort med runer og sprækker med is (V-formede riller), som lægges på monolitterne som dekaler, der følger stenens overflade. Runerne er egne tegn, ikke en bestemt skrift. Alfa klippes ved 0,5 med kantudjævning (alpha-to-coverage).

**Hytten kan man gå ind i.** Døråbningen i forreste gavl (spillets +z) er 1,8 m bred og 2,1 m høj, centreret, og passer med kollisionen, der følger bjælkernes midterlinjer (x = ±2,2 og z = ±2,7). Den er bred nok til, at monstrenes stifinding kommer ind, selv om navigationsgitteret holder afstand til væggene. Døren står næsten helt åben indad langs væggen, så den ikke spærrer. Indeni er der et plankegulv i terrænhøjde, en køje, et bord og en bænk under vinduet, en kold jernovn med rør op gennem taget, frostruder (Is) i begge langsider og en lav, blød tunge af sne, der er føget ind ad døren. En mørk tætning i væggenes midterplan og brædder under taget lukker fugerne, så der ikke er lys mellem bjælkerne. Til højre for døren hænger en lanterne med glødende glas (materialet "Lanterne"; lyset er et punktlys i koden). Den kantede snedrive langs siden og fundamentstenene er fjernet; driver lægges nu på i spillet.

**Klippestenene** (`boulder_1` til `boulder_5`) erstatter Quaternius' sten og de kantede brudstykker, som så kluntede ud med flade facetter, hvor snelaget lagde sig som skarpe bånd. De er en rundslebet blok, en kantet og opsprækket blok, en lagdelt hyldesten, en høj og skæv sten og en gruppe af tre. Hver er bygget som en tæt kugle (ca. 80.000 trekanter), formet af brudflader med bløde kanter, Voronoi-sprækker, afskallede flager og lag, og bagt med Cycles til en lavpolygon-udgave på 3.000 trekanter (voxel-remesh og decimering, glatte normaler). Farve (granitten fra monolitterne med fin AO lagt ind) og normalkort ligger i ét fælles atlas på 1024 px (`frost_boulder_*.png`, materialet "Klippe"). Stenene er ca. 1,8 m brede og 1,0 til 1,4 m høje og fortsætter 0,3 m under jorden; i spillet står de efter kollisionens kugle, og mindre udgaver ligger ved de væltede og knækkede monolitter.

**Ikke gjort:** ingen fjern-LOD eller billboards for træerne endnu (hele plateauet på 600 til 800 m vil kræve det), ingen lysmapper (døgn og vejr kræver dynamisk lys), og lyssætningen er lavet separat. Set i spillet i den realistiske stil ved ruinen, den store sø og hytterne.


### 6.83 Frostplateauets lys

Rasmus ønskede bedre lyssætning og varierende lysniveauer på plateauet. `engine/frostLighting.ts` er et efterbehandlingstrin i den realistiske pipeline (mellem GTAO og tonemapping) og kører kun i zonen `frost`. Det genskaber verdenspositionen bag hver pixel fra GTAO's dybdetekstur og slår op i et 128×128-kort over zonen (skovtæthed, søer, lunde og terrænhøjde, regnet fra `shared/world/frost.ts`). Derfor følger lyset landskabet:

- **Skyskygger** driver hen over sneen med vinden; stærkest ved let til halvt skydække, væk i tåge og om natten.
- **Skoven:** tæt granskov er mørk og kold, mens let skov får solpletter på sneen.
- **Dis** ligger lavt over søerne og i lavningerne, tykkest ved daggry, om natten og i snevejr, og lyses op i retning mod solen.
- **Solstråler** (om natten svage måneskær): en radial sløring mod solens plads på skærmen, hvor kun himlen lyser, så træer og bjerge skærer strålerne ud. Stærkest når solen står lavt.
- **Frostalfernes magi:** i lundene pulserer to kolde, grønblå ringe og et skær langs jorden, svagt om dagen og tydeligt om natten.
- **Farvetone** efter døgnet (nu fælles for alle zoner i `colorGrade.ts`, se 6.106): rosa-gyldent daggry, skarp og kold middag med lavere eksponering, så sneen ikke brænder ud, violet skumring og sølvblå nat. Dertil en kølig vignet.
- **Glød** (`UnrealBloomPass`, tærskel 1,5) på det klareste: glimt i sneen, isen og nordlyset.

`game.ts` sætter `frostLight` hver frame ud fra døgnet, vejret, lyset og tågen. Prøv med `?zone=frost&at=x,z&time=h`.

**Rettelser efter Rasmus' afprøvning (14/12):**
- Sneen på modellerne fulgte normalkortet. Det udglattes på afstand (mipmaps), så granerne var hvide langt væk og grønne tæt på. Nu følger snelaget fladens egen normal (`normal_fragment_begin`), og kvistkortene får sne på oversiden fra begge sider, så de ser ens ud på alle afstande. Kvistene er matte (ruhed mindst 0,85).
- Tågen begynder længere ude, så fjerne træer ikke bliver blege og ligner sne.
- Snedriverne ved træernes fødder er lave og brede, og deres normaler peger næsten lige op, så de lyses som sneen omkring dem og glider ud i terrænet.
- Hytterne har en lanterne ved døren (et varmt punktlys med glorie, der blafrer) og et svagt lys indenfor; begge er stærkest om natten (`updateFrostCabinLights`).
- `?view=afstand,højde,vinkel` fastholder kameraet før login, fx `?zone=frost&at=-48,-26&time=21&view=5.5,1.7,90` for at se ind ad hyttedøren.


### 6.85 Sne med detaljer, fodspor og udskårne kviste i AO

Rasmus' ønsker efter afprøvningen 14/12:

- **Sneens relief:** `snowHeight` i terrænets shader lægger store driver, vindriller (sastrugi) langs en fast vindretning og små klumper sammen. Normalen regnes fra højden (tones ned på afstand, så den ikke flimrer), og farven bliver blålig i lavningerne, lysere på kammene og lidt mat i pletter.
- **Glimt:** iskrystallerne er bittesmå og runde (55 pr. meter), lyser kun i den rigtige vinkel og falmer, når de bliver mindre end en pixel. Før var de firkantede celler, der så ud som fnug på afstand.
- **Fodspor** (`engine/frostFootprints.ts`): alle figurer på sneen sætter et aftryk pr. skridt (0,72 m), skiftevis venstre og højre fod. Aftrykket er en mærkat med normalkort (sål, hæl, riller og en lille vold), der følger terrænets hældning. Sporene fyger til på 8 minutter i stille vejr og meget hurtigere i snefald og blæst (`1 + 10·sne + 4·vind`); de falmer og bliver flade samtidig. Ingen spor på isen eller i luften. Kun på klienten. `?tracks=1` lægger en runde spor før login til afprøvning.
- **Udskårne kviste i GTAO** (erstattet af 6.111, `cutouts.ts` findes ikke længere): GTAO tegner normaler og dybde med ét fælles materiale uden alfatest, så kvistkortene stod som hele firkanter i dybden. Det gav flade, kantede plader på sneen ved træerne og i himlen (via AO og frostlyset, der læser dybden). Pipelinen bytter nu kortene til et normalmateriale med samme udskæring under GTAO's normalpas. De nederste kviste (under 0,45 m i modellen) skjules i sneen.
- Klippestenene er nye moduler fra Blender (`boulder_1-5`, se 6.81). Driverne om stenene er fjernet; de skar kantet gennem stenene.

### 6.89 Frostånderne: slør, der driver

`build_frost_spirits.py` bygger plateauets fire frostånder: frostånden (en bleg kvindeskikkelse med svævende hår, en krone af istapper og en kjole af tåge, der opløses i snoede slør), snestormsånden (en hætte uden ansigt, kun to øjne i mørket, flossede ærmer med iskløer og en hvirvel af snebånd), kæmpegenfærdet (Superhero-kroppen skåret over knæene, hornet hjelm, skæg af tåge, skulderplader af runesten; skala 2,2 i spillet) og rimlygten (en lysende kerne i en skal af iskrystaller med slør bagud).

**De svæver.** Intet er vægtet til benene: under hofterne er alt bundet til bækkenet (også bondetøjets og kroppens rester, `legs_to_pelvis`), så skelettets gang ikke ses. Rimlygten bruger flagermusens skelet og klip (Hover, Fly, Attack, Hit, Death) og eksporteres med `export_bat.py -- --model frost_wisp`; klienten giver den riggen `BAT` (`OWN_RIGS`). Den bygges 1,8 gange større om kroppens led, fordi spillet viser den i skala 0,6.

**Tre materialer pr. ånd:** `<Navn>_Slor` (tåge, krop og hår, med alfa i farvekortet), `<Navn>_Fast` (rim, sten, jern, horn, hættens tomrum; med bagt AO) og `<Navn>_Gloed` (øjne, runer, kerne). Detaljerne er procedurale knuder, der bages med Cycles som hos frostalferne (6.88). Grundkroppen har to UV-kort; kun atlassets bliver tilbage.

**Sløret i klienten** (`engine/ghostMaterial.ts`): materialer, hvis navn ender på `_Slor`, bliver gennemsigtige uden dybdeskrivning. Alfa ganges med to lag 3D-støj, der driver opad gennem kroppen; kanterne lyser koldt og er tættere end midten (fresnel), så skikkelsen står som et lysende omrids; slørene under livet bølger, før skelettet flytter dem. Slørene kaster ingen skygge og tegnes efter de faste dele. Alle fire består deres rig-test.

### 6.91 Frostbjørnen: firbenet skelet i tre farver

`build_bear.py` bygger frostbjørnen helt i Blender (kan køres i skyen med bpy). **Fase 1:** et eget firbenet skelet med 24 knogler (front mod -Y) og en krop af metaballs (bred bagpart, skulderpukkel, lavt hoved, tykke ben), der remeshes, glattes og reduceres til ca. 18.500 trekanter; pelsens omrids kommer af retningsbestemt støj langs normalerne. Næse, øjne, kløer og tænder er stive dele på hver sin knogle. Vægtene er Blenders automatiske, men hvert ben holdes på sin egen side, og poterne følger potens knogle, så kløerne bliver siddende.

**Fase 2:** tre materialer, `FrostBjoern_Pels` (1024 px), `_Hud` (næse, kløer, tænder) og `_Oejne`. Pelsens strå er procedurale knuder bagt med Cycles; normal og ORM er fælles, kun farvekortet bages pr. variant: hvid (isbjørn), brun og grå.

**Fase 3:** seks klip lavet i scriptet ud fra en tilstand pr. billede (krop, hoved, hale og fire ben): Idle (snuser og vender hovedet), Walk (lateral firtakt), Run (galop), Attack (rejser sig halvt, slår med højre forpote og bider), Hit og Death (benene foldes, den vælter om på siden). Eksporten skriver `frost_bear_white`, `frost_bear_brown` og `frost_bear_grey` og tjekker klip, knogler og materialer.

**I klienten** har bjørnen riggen `BEAR` (`OWN_RIGS`, kontrakten i `engine/quadrupedRig.ts`): gang, baglæns og sidelæns bruger Walk, hop og fald Run, og alle angreb er hele kroppen. Frostbjørnen får en tilfældig af de tre farver (`models`); Gamle Hvidpels er altid hvid. En gammel databaserække med modellen `frost_bear` vises brun.

### 6.94 Gargoylens model kommer med i git

Gargoylen blev bygget på udviklerens maskine (`build_gargoyle.py`: levende sten på monsterbasen, horn, foldede stenvinger på `spine_03` og en kort hale på `pelvis`), men scriptet, kildefilerne og den pakkede model blev aldrig committet. Listen `REALISTIC_MONSTER_MODELS` skrives af `realistic-monsters` ud fra de modeller, der ligger i `art/monsters`, så da listen senere blev skrevet igen uden gargoylen (frostalferne, ånderne og bjørnen), faldt den tilbage til KayKit-skeletkrigeren i den realistiske stil. Nu ligger script, `.blend`, rå og pakket `.glb` i repoet, og listen er skrevet igen med gargoylen. Lærdom: et nyt monster er først færdigt, når alle fire filer er committet.

### 6.97 Fangekælderen i den realistiske stil

`castle_dungeon` vises nu som Blender-modellen `public/models/realistic/castle_dungeon.glb` (5,81 MB, 139.000 unikke trekanter, 15 teksturer). Etagen står i `REALISTIC_CASTLE_FLOORS` i `realisticCastle.ts`; kasserne giver stadig kollisionen. Hvordan modellen og loftet er bygget, står i 6.96.

- **Efter ændringer i layoutet:** `castle-layout dungeon`, `build_castle.py -- --etage dungeon --export` og `realistic-castle dungeon`. De upakkede `art/castle/*.glb` er ikke i git.
- **Gennemgang (15/12):** en testfigur gik gennem alle 25 rum uden at sidde fast og brugte Kældertrappen op og ned. Kameraet kommer højst op i 4,70 m, også med blikket lodret ned og fuld zoom, så man ser aldrig ind over hvælvene.
- **Målt i 1920 × 1080 (RTX 2060), tid pr. billede med ventetid på grafikkortet:** Fangegangen 9-11 ms og 290-490 tegnekald, Torturkammeret 8-10 ms og 270-400, Ossuariet ca. 9 ms og 250. Det er ca. 95-125 billeder i sekundet for selve tegningen, uden fjender.
- **Vandpytterne** er våd sten og ikke spejlblanke: spillet har intet miljø at spejle i kælderen, så en mørk, blank flade lignede et hul i gulvet.

### 6.101 Stamfaderen (realistisk stil)

`progenitor` (Vrad den Første, elite-bossen på niveau 25 i fangekælderens krypt) har fået sin egen model i stedet for Bibliotekarens figur. Den bygges af `scripts/blender/build_progenitor.py` ud fra grundfilens Superhero-krop (`monster_base.blend`, skal ligge i `art/monsters`) og pakkes med `bind_and_export.py` uden `--rebind`. Skelettet og kroppens vægte er ikke rørt; rig-testen siger "OK: animationerne passer (31 klip)". Billeder: `-- --render F [--pose skridt|slag]`; `--fase 1` giver den grove form.

- **Udseendet:** Nosferatu frem for vampyrhoffets elegance, så spilleren kan se, at han er ældre end dem: skaldet med højt kranie, krum næse, flagermusører, to lange gnavertænder midt i munden (hoffet har hjørnetænder), udtæret krop med synlige ribben, forlængede arme og fingre med klør, og et gulnet ligklæde i laser med reb om livet. Højre ærme er kort, fordi det er sværdarmen.
- **Formen (`warp`):** ét sted afgør, hvor hvert punkt på grundkroppen ender, og øjne, ører og tænder bruger samme funktion, så delene sidder, hvor de skal. Kroppens delte punkter langs teksturens sømme svejses først (`weld`); ellers sprækker kraniet, når det strækkes. Kløernes plads måles på den færdige krop.
- **Huden males i 3D:** hver pixel i atlasset får sin plads på kroppen (`raster`), og årer, ribben, øjenhuler og blod beregnes derfra. Så er der ingen sømme, og intet skal rammes i UV-rummet.
- **Ligklædet:** hver strimmel har sit eget felt i atlasset, og alfa (klippet ved 0,5, `alphaMode` MASK) giver trævler, flænger og huller, som ville koste tusindvis af trekanter i nettet. Stofstumper uden forbindelse til resten fjernes (`attached`), ellers svæver de i luften.
- **Stoffet skal følge låret fra hoften:** vampyrernes skørtevægte, der går langsomt fra bækken til lår, lod låret gå igennem i løb og udfald. Her er stoffet helt på låret 15 cm under hoften, og det skjulte stykke af lårene er fjernet.
- **3 materialer:** `Stamfader_Hud` og `Stamfader_Klaede` (1024 px, farve og normal) og `Stamfader_Oejne` (256 px, glød 4).
- **Resultat:** 11 dele, 13.724 trekanter (budget 15.000), 618 KB pakket. Set med den pakkede fil og spillets klip i Three.js (stå, gå, løb, slag, ramt, død), men uden sværd og ikke i selve krypten.

### 6.102 Fangevogteren (realistisk stil)

`jailer` (Fangevogteren, elite-bossen på niveau 23 i Torturkammeret) har fået sin egen model i stedet for vampyrvagtens figur. Den bygges af `scripts/blender/build_jailer.py` ud fra grundfilens Superhero-krop og pakkes med `bind_and_export.py` uden `--rebind`; rig-testen siger "OK: animationerne passer (31 klip)". `-- --render F --udstyr --vaaben 2h_axe` viser ham med hjelmen og øksen fra spillet.

- **Udseendet:** en tyk, bred bøddel og ikke endnu en elegant vampyr: læderhætte syet midt over ansigtet, ravgule øjne, langt blodigt forklæde, piskear på ryggen, rustne jernskulder og manchet. Udstyret viser det, han gør i kampen: kæden om venstre underarm ender i en kødkrog (kædetrækket), og nøgleringen ved hoften har én sort nøgle (jerndøren i Pinegangen).
- **Hjelmen bestemmer holdningen:** han har altid Fangevogterens hjelm på, og den sidder på knoglen `Head`. Hovedet må derfor kun flyttes ca. 3 cm; den første, mere krumbøjede form stak ud foran hjelmen. Hætten må ikke ende på `_Head_Hood`, for så skjuler klienten den under hjelmen.
- **Skjult hud fjernes (`drop_covered`)** under hætte og jern, så den ikke stikker igennem i bevægelse. Kædens led er 6 x 3 sider; med flere sider brugte kæden alene 6.000 trekanter.
- **Støvlerne** er vandrette ringe uden om fodens omkreds, så tæerne forsvinder; grundkroppens fødder er slettet.
- **3 materialer:** `Vogter_Hud` (hud, bukser og øjne med glød), `Vogter_Laeder` (klippet alfa til øjenhuller og flosset kant) og `Vogter_Jern`, alle 1024 px.
- **`monster_kit.py`:** de fælles hjælpere (former med vægte, svejsning, støj, maling i 3D-rum, billeder) er flyttet ud af `build_progenitor.py`, så de næste monstre kan bruge dem. Stamfaderen bygges til samme antal trekanter og samme billeder som før.
- **Resultat:** 10 dele, 12.480 trekanter, 527 KB pakket. Set med den pakkede fil, hjelm, økse og spillets klip i Three.js (stå, gå, løb, slag, ramt, død), men ikke i selve Torturkammeret.

### 6.103 Benhusets vogter (realistisk stil)

`bone_colossus` (Benhusets vogter, elite-bossen på niveau 24 i Ossuariet) har fået sin egen model i stedet for skeletkrigerens. Den bygges af `scripts/blender/build_bone_colossus.py` ud fra grundfilens skelet alene (kroppen slettes) og pakkes med `bind_and_export.py` uden `--rebind`; rig-testen siger "OK: animationerne passer (31 klip)".

- **Udseendet:** knoglesøjlerne, der rejser sig som én kolos: ryg og skuldre er en bunke kranier, der kigger udad, arme og ben er bundter af lårbensknogler, højre hånd er en kølle af kranier (han bærer intet våben), og benhusets vokslys brænder stadig på skuldrene. Et grønt spøgelsesansigt (sjælelyset) kigger ud mellem ribbenene.
- **Kraniet er en formel** (`skull_sdf`, afstand til overfladen). Nettet lægges uden på med gitterlinjer gennem øjenhuler og næse, så det store hoved og de små kranier er samme form med forskellig tæthed. Teksturen males i kraniets eget gitter ud fra samme formel, så hullernes mørke rammer formen.
- **Skygge pr. punkt** (`shade`, farvekanalen `COLOR_0`, ganget på teksturen): stråler mod de andre knogler giver mørke sprækker, og hver knogle får sin egen tone. Ellers ville kopier af to kranier og fire knogler ligne kopier. Det er det første monster, der bruger farvekanalen; den overlever pakningen, og Three.js bruger den selv.
- **Stiv binding:** hver knogle følger én knogle i riggen. Kranier på albuer og knæ dækker hullerne, når leddene bøjes.
- **2 materialer:** `Benhus_Ben` og `Benhus_Glod` (sjælelys, øjne og flammer, glød 4), begge 1024 px.
- **Budget:** 20.000 trekanter efter aftale, fordi han er elite, vises i dobbelt størrelse og kun findes ét sted. De øvrige monstre holder 15.000.
- **Resultat:** 6 dele, 19.416 trekanter, 596 KB pakket. Set med den pakkede fil og spillets klip i Three.js (stå, gå, løb, slag, ramt, død), men ikke i selve Ossuariet.

### 6.104 Ghulen (realistisk stil)

`ghoul` (Ghulen, niveau 24 i Katakombegangen) har fået sin egen model i stedet for zombiens. Den bygges af `scripts/blender/build_ghoul.py` ud fra Superhero-kroppen og pakkes med `bind_and_export.py` uden `--rebind`; rig-testen siger "OK: animationerne passer (31 klip)".

- **Udseendet:** et menneske, der har ædt lig: udtæret og krumbøjet med opsvulmet mave, kæben spærret op og kinderne flænget, ét øje, ribben og rygtappe ude gennem huden, tarme der hænger ud, venstre underarm gnavet til knoglerne og giftbylder på højre side (han forgifter i kamp). Han har et galgereb, resterne af et ligklæde og et kranie og et ben i bæltet.
- **Hovedet er en formel** (`head_sdf`) som kraniet i 6.103. Munden, øjenhulerne og næsen har hver sin formel, som både graver hullet og styrer maleriet.
- **Huden males efter pladsen på figuren** (`skin`), så hoved og krop får samme pletter og årer hen over halsen. Sårene (`place_wounds`) lægges på den formede krop med en stråle, graves ud og males med samme omrids.
- **Forlængede fingre:** arme og fingre er længere end skelettets. En knyttet hånd i animationerne drejede derfor kløerne om bag håndleddet. `stiffen_fingers` i `monster_kit.py` lader hånden overtage det meste af fingrenes vægt, så kløerne står spredt. Brug den til alle figurer med forlængede fingre. Stamfaderen (6.101) havde samme fejl og er rettet på samme måde.
- **Fælles hjælpere:** formlerne, klørene, kraniets maling og lærredet er flyttet fra Stamfaderens og Benhusets vogters scripts til `monster_kit.py`; begge giver samme billeder som før flytningen af maleriet.
- **3 materialer:** `Ghul_Hud`, `Ghul_Koed` (hoved, knogler, kød, bylder; øje og bylder gløder svagt) og `Ghul_Klude` (stof, reb og hår med klippet alfa), alle 1024 px.
- **Resultat:** 13 dele, 18.226 trekanter (aftalt loft 20.000), 857 KB pakket. Set med den pakkede fil og spillets klip i Three.js (stå, gå, løb, slag, ramt, død), men ikke i selve Katakombegangen.

### 6.105 Kloakrotten og Rottekongen (realistisk stil)

`sewer_rat` (Kloakrotten, niveau 21) og `rat_king` (Rottekongen, sjælden, niveau 22) har fået egne modeller i stedet for varulvens. Begge bygges og eksporteres af `scripts/blender/build_rat.py -- --model <model> --fase 3 --export` og pakkes med `realistic-monsters`.

- **Udseendet:** kloakrotten er mager og krumrygget med fedtet, pjusket pels, skaldede pletter med skorper, flænget øre, gule gnavertænder, skællet hale og en rød glød inderst i sorte øjne. Rottekongen er folketroens: en stor, opsvulmet rotte, der slæber fem mindre på ryggen, alle bundet i samme haleknude, med en krans af flettede haler om halsen. Det er den halekrans (`rat_crown`), han kan tabe.
- **Eget skelet:** knoglerne har bjørnens navne, men rottens mål, for bjørnens mål passer ikke, og dens hale har kun én knogle. Halen har seks led. Kongens små rotter har hver en knogle med led i gumpen, så de vrider sig uden at slippe knuden (29 og 34 knogler).
- **Kroppen er en formel** (`body_sdf`), og nettet lægges uden på i ringe fra gump til snude. Teksturen males efter pladsen på figuren.
- **Pelsen** er små strimler med klippet alfa og kroppens normaler. Materialet vises kun fra forsiden; ellers stod tjavserne på den anden side af ryggen som sorte pigge.
- **Egne klip** (`Idle`, `Walk`, `Run`, `Attack`, `Hit`, `Death`). Med bjørnens metode, hvor benene drejes med faste vinkler, gik poterne op til 10 cm gennem gulvet (før skalering). `place_leg` sætter i stedet poten på et punkt på gulvet og regner de to led ud derfra.
- **Fælles hjælpere:** `shade` og `multiply_shade` (skygge i farvekanalen) er flyttet fra Benhusets vogter til `monster_kit.py`; han giver samme billede som før. `build_bear.py` kan nu importeres, og dens eksport er delt ud i `export_glb`; bjørnens eksport er kørt igen og består sit tjek.
- **2 materialer** pr. rotte (`_Krop` og `_Pels`), begge 1024 px.
- **Resultat:** kloakrotten 11.604 trekanter og 604 KB pakket, Rottekongen 19.868 trekanter (aftalt loft 20.000) og 759 KB. Set med de pakkede filer i Three.js i alle seks klip, men ikke i selve kælderen. Når kloakrotten dør, ligger dens nederste poter lidt under gulvet (ca. 3 cm i spillets størrelse).

### 6.106 Måling, kvalitet og farvetone i alle zoner

Første trin mod bedre landskaber (instancing i felter, PBR-jord, miljølys, våde flader og volumetrisk tåge). De næste trin koster tid på grafikkortet, så prisen skal kunne ses, og svagere maskiner skal kunne skrue ned.

- **Måling (`engine/perf.ts`):** knappen "Mål" i statuspanelet viser grafikkortets tid for hvert trin (scene og skygger, ambient occlusion, plateauets lys, farvetone, glød, tonemapping, skilte), processorens tid og antal trekanter. Tallene kommer fra `EXT_disjoint_timer_query_webgl2`. Svarene hentes nogle billeder senere, så målingen ikke selv bremser. Kan browseren ikke måle, står der "kan ikke måles her". `?perf=1` slår den til fra starten.
- **Kvalitet (`engine/quality.ts`):** Lav, Mellem og Høj i statuspanelet. Valget gemmes i browseren og slår igennem med det samme. Høj er standard og svarer til udseendet før. Mellem har lavere opløsning på skærme med høj punkttæthed og færre prøver i kantudjævning og AO. Lav slår AO og glød fra, halverer skyggekortets side og tegner scenen én gang mindre: dybden gemmes fra selve billedet (`SceneDepthPass`) i stedet for at komme fra AO's ekstra omgang.
- **Farvetone (`engine/colorGrade.ts`):** farvekorrektionen fra Frostplateauet (6.83) er sit eget trin og gælder nu alle zoner. Tonerne er data i `GRADES`, én pr. zonetype, med nat, daggry, middag og skumring udendørs. Lindevang er varm og frodig, Askeheden udvasket, krypten kølig mod varmt fakkellys og slottet vinrødt mod guld. Plateauets toner er uændrede. Gråvejr og regn dæmper farverne i Lindevang og Askeheden. Ved zoneskift glider tonen over på et par sekunder.
- **Mørke steder:** kontrasten er 1 om natten (undtagen på den lyse sne) og indendørs, fordi højere kontrast gør mørke rum sværere at se i. En test holder øje med det.
- **Sammenligning:** `?grade=0` viser billedet uden farvetone.

Efterbehandlingen er afprøvet i alle tre kvaliteter på en lille testscene, hvor dybden og farverne passer. Tonerne og målingen er ikke set i selve spillet på et rigtigt grafikkort endnu.

### 6.107 Fraktaltræer i Lindevang

Lindevangs 213 træer er i den realistiske stil bygget af formler i stedet for Quaternius' modeller: eg, birk og gran. Pladser, størrelse og kollision kommer stadig fra layoutet. Formen blev først prøvet i et værktøj uden for spillet, hvor man kan skrue på frø, vinkler og løv.

- **Formen (`engine/fractalTree.ts`, uden Three.js):** hver gren deler sig efter samme regel som stammen. `fork` (eg) deler stammen igen og igen, og grenenes samlede tværsnit svarer til stammens; `lead` (birk, gran) har en gennemgående stamme med sidegrene i den gyldne vinkel. Et frø giver altid samme træ. Tallene står i `TREE_SHAPES`.
- **Tre detaljetrin af samme skelet** (`TREE_LODS`): færre sider og led, tynde kviste væk, og færre, men større bladkort. En eg har ca. 9.000, 3.000 og 450 trekanter.
- **Barken og løvet (`engine/proceduralTextures.ts`)** regnes ved indlæsning, så der ikke hentes filer. Barken er en højdeformel, som farve, normal og ruhed regnes af (512 px, sømløs). Løvet er en kvist tegnet på et lærred; gennemsigtige pixels har løvets middelfarve, så kanterne ikke bliver mørke på afstand.
- **Feltet (`engine/treeField.ts`):** tre former pr. art. Træerne fordeles på detaljetrinene ved 32 og 65 m, når kameraet har flyttet sig 1,5 m, med 10 % spillerum, så de ikke blinker på grænsen. Graner står i højderne og i enkelte lunde, eg og birk samles i lunde (`treeSpecies`).
- **Shaderne:** mos ved foden, på nordsiden og oven på grenene; løvet svajer med vejrets vind, og skæret af sol gennem bladene følger dagslyset. Skæret og løvets normaler, som aldrig peger nedad, holder kronens underside grøn; ellers får den kun jordens mørke genskin og sin egen skygge og bliver næsten sort. Løvet er med i `cutouts.ts`, så AO respekterer udskæringen.
- **Tal:** træerne tegner 160.000 til 350.000 trekanter ad gangen mod 900.000 før (gange tre med skygger og AO). Til gengæld er der 34 til 48 meshes mod 10. Teksturer og former tager 0,6 til 0,9 s i skyen, delt op pr. art.
- **Afprøvet** med zonens eget terræn, landsby, lys og efterbehandling i skyen (dag og nat), men ikke målt på et rigtigt grafikkort og ikke set, mens man går rundt i spillet.
- **Ikke gjort:** Askeheden og Frostplateauet har stadig deres egne træer. Græsset blev lavet om bagefter, se 6.108.

### 6.108 Græs, enge og jordfarver i Lindevang

Lindevangs græs var ca. 8.000 totter i ét stort felt, som altid blev tegnet helt (1,63 mio. trekanter), og som alligevel så bart ud. Nu er der tæt græs, enge med højt græs, blomster, bregner og småsten. Kun udseendet er ændret: terræn, træer, sten og kollision er de samme. Rasmus valgte det ud fra prøven "Landskabslaboratorium" uden for spillet.

- **Ét kort til det hele (`engine/landCover.ts`, uden Three.js):** hvert punkt har fire tal: eng, skygge under træer, fugt og bar jord. De kommer af støj, hældning, træernes pladser og steder, hvor jorden er trådt ned (lejre, porte, ruinen og langs stierne). Jordens shader og planterne læser samme kort. Derfor passer farven, hvor planterne holder op, så grænsen ikke ses.
- **Planterne (`engine/plantField.ts`):** hver art har en gitterafstand og en regel for, hvor den gror (`PLANTS`). Pladserne kommer af gitterets hash, så et felt altid får samme planter, uanset hvornår det sås. Landet er delt i felter på 20 m. De sås ét pr. billede, de nærmeste først, og tegnes kun inden for 60 m og i kameraets udsnit. Tæt på (14-17 m) er stråene buede; længere ude er de færre, bredere og flade. Planterne svinder ind hver for sig før grænsen.
- **Jorden (`realisticWorld.ts`):** kortet ligger pr. hjørne og ikke som tekstur, dengang fordi materialet brugte 15 af de 16 teksturpladser, WebGL 2 garanterer (nu 2, se 6.112). Støj i shaderen bryder overgangene mellem de 2 m store celler. Klippen projiceres fra siden på skrænter, så den ikke trækkes ud i striber, og den får mos.
- **GTAO:** planterne bliver ikke selv mørkere af ambient occlusion (`skipAo.ts`, se 6.111). De er for tynde og flimrer af det.
- **Tal:** planterne tegner 310.000 til 460.000 trekanter i øjenhøjde mod 1,63 mio. før, i 34 til 79 tegnekald mod 2. Kortet tager 0,1-0,4 s at regne ved indlæsning, målt i skyen.
- **Ikke gjort:** ikke målt på et rigtigt grafikkort. Kvalitetsvalget (6.106) styrer ikke tætheden. Nye bakker og træer samlet i lunde er prøvet i laboratoriet, men ændrer kollision på server og klient og venter. Askeheden og Frostplateauet har deres egen bevoksning.

### 6.109 Miljølys fra himlen og volumetrisk tåge

Udendørs lys og genskin kom fra ét fast HDRI-billede af en dagshimmel, uanset klokken og vejret. Nu kommer det fra den himmel, spilleren ser, og luften har dis, som solen skinner igennem.

**Miljølys (`engine/skyEnvironment.ts`)**

- Himlen tegnes i et terningkort på 128 punkter, som Three filtrerer til `scene.environment`. Kuplen, skylaget og miljølyset deler de samme stykker shader fra `sky.ts`, så farverne altid passer.
- Kortet bestemmer kun farve og retning. Dets styrke holdes nogenlunde fast (`skyGain`), og døgnets og vejrets lysstyrke ligger fortsat i `environmentIntensity`. Ellers ville nætterne blive sorte, og hvert nyt kort kunne ses som et ryk.
- Et nyt kort laves højst hvert 1,5. sekund, og kun hvis himlen har ændret sig. Tegning og filtrering ligger i hver sin frame.
- Solens skive er ikke med, fordi solen allerede er et retningslys. Lynet er heller ikke med; det lyser gennem `environmentIntensity`.
- Jorden kaster lys op igen med zonens farve (`GROUND_BOUNCE`), mest på sneen.
- Gælder Lindevang, Askeheden og Frostplateauet. `sky.hdr` hentes nu kun med `?env=hdri`, som viser det gamle lys.

**Volumetrisk tåge (`engine/volumetricFog.ts`)**

- Et trin efter AO går i skridt ud gennem luften bag hver pixel og slår op i solens skyggekort. Derfor kaster træer og huse rigtige stråler og skygger i disen, også i måneskin. Uden for skyggekortet (ca. 30 m fra spilleren) regnes med jævnt lys.
- Disen følger terrænet, samler sig i lavninger og driver med vinden. Den er tættest om morgenen og næsten væk midt på dagen; blæst river den i stykker, og tåget vejr løfter den. Tallene er data i `ZONE_FOG`.
- Den regnes i halv opløsning med forskudte skridt, udjævnes og lægges på efter dybden, så den ikke løber ud over kanter. Høj har 18 skridt, Mellem 10, Lav har den slået fra.
- En test holder øje med, at den volumetriske tåge aldrig skjuler en fjende på 25 m mere end halvt. Den gamle afstandståge ligger stadig oveni og er den tætteste i tåget vejr.
- Frostplateauet har sin egen dis og sine egne solstråler (6.83) og er ikke med. Indendørs er den slukket. `?fog=0` viser billedet uden.

**Afprøvet** på stillbilleder af Lindevang, Askeheden og Frostplateauet i skyen (morgen, middag, aften, nat, uvejr). Ikke målt på et rigtigt grafikkort endnu; begge trin har deres egen linje i "Mål".

### 6.110 Kalender og månefaser

- **Kalenderen (`shared/world/calendar.ts`):** verdens tid er ét tal, antal døgn siden 1. januar år 1. Datoen er heltallet, klokken er decimalerne. Alle regner det ud af uret, så serveren stadig kun sender spilmesterens greb (`ClockMessage`), og alle ser samme dato. 1. januar år 1 begyndte den 27. december 2026 kl. 21 UTC.
- **12 måneder à 30 dage.** Et døgn varer 20 minutter, en måned 10 timer og et år 5 døgn i virkeligheden. Månen er også 30 dage om sin runde, så det altid er fuldmåne den 1. og nymåne den 16.; det er let at huske og at bruge i quests og begivenheder.
- **Månen på himlen (`sky.ts`):** kun den belyste del tegnes, og himlen ses, hvor månen ligger i skygge, så den skifter form og ikke ligner en hel kugle. Den lyse side vender mod solen langs banen. Fuldmånen står op omkring solnedgang; derefter står månen ca. 48 minutter senere op pr. dag. Dens højde følger årstiden (6.130). Om dagen er den bleg.
- **Månelyset (`environment.ts`):** styrken følger fasen og månens højde, og skyggerne følger dens plads. Uden måne er natten mørkere, og stjernerne ses tydeligere (se 6.129). En fakkel betyder derfor mere ved nymåne.
- **`/dato` (kun administratorer):** `/dato 14 marts 3`, `/dato 14/3/3`, kun `/dato 14`, `/dato marts` eller `/dato år 3` (resten bevares), `/dato +10 dage`, `-2 måneder`, `+1 år`, `/dato fuldmåne`, `/dato nymåne`, `/dato vinter` (`forår`, `sommer`, `efterår`), evt. `kl 22` og `fast`. `/tid` ændrer kun klokken. `/dato nulstil` og `/tid nulstil` giver tiden tilbage til naturen. Som før gemmes grebet ikke: en genstart af serveren nulstiller det.
- **Afprøvning:** `?date=16-1-1` i adressen vælger datoen lokalt, sammen med `?time=`.
- AI-spilmesteren ser datoen og månefasen i sin prompt.

### 6.111 Scenen tegnes kun én gang

På Høj tog ambient occlusion 4,0 af 16,1 ms (RTX 2060, 1080p, skovkanten kl. 12), og det meste gik med at tegne scenen en gang til for at få normaler og dybde. Skyggekortet blev også tegnet igen.

- **Dybden genbruges (`engine/realisticPipeline.ts`):** scenen tegnes i ét mål med dybde (`SceneDepthPass`, før kun på Lav). `DepthGtaoPass` regner normalerne ud fra dybden i ét trin. Tåge, plateauets lys, skilte og glød læser samme dybde.
- **Kantudjævningen ligger kun på scenen.** Før havde hele kæden af efterbehandling 4x MSAA, som ikke gav noget. `?msaa=2` (0-8) i adressen prøver en anden værdi.
- **Græs og løv er ikke med i ambient occlusion (`skipAo.ts`).** De skriver et tal over 1 i billedets alfa, og så springer beregningen dem over, både som flade og som skygge. Med dem i flimrede græsset tre gange så meget som før, fordi skyggerne fulgte de svajende strå.
- **Trækronernes dybde** ligger fast i formen i stedet: løv og grene er mørkere inde ved midten og nederst (`withCrownShade` i `treeField.ts`).
- **Trækronerne er blevet lysere:** normalpasset vendte forkert på noget af løvet, så ambient occlusion gjorde det helt sort (de mørke klynger inde ved stammen). Det samme gjaldt Askehedens stammer. De var i virkeligheden lyse og sorte ved en fejl; barken har nu selv en mørk farve, så de ligner forkullet træ.
- **`cutouts.ts` er fjernet.** Kviste, løv og svajende planter står i dybden, som de ses, så intet materiale skal registreres.
- **Målt på RTX 2060** (Høj, 1080p, skovkanten kl. 12), før græs og løv blev holdt ude: 15,9 ms blev til 13,9, tegnekald fra 693 til 393 og trekanter fra 4,16 til 2,28 mio. Kantudjævning 2x sparer kun 0,6 ms mere og giver prikkede græsstrå, så Høj beholder 4x.

### 6.112 Fælles PBR-jord

Lindevang, Askeheden og Frostplateauet havde hver sit jordmateriale med kopier af den samme kode, og "højden" i overgangene var bare farvens lysstyrke. Nu deler de ét materiale (`engine/groundLayers.ts`) med rigtig højde og skygge i hulningerne.

- **Seks lag fra Poly Haven (CC0):** græs, jord, klippe, brosten, skovbund og tørkerevner. Hvert lag er to billeder: farve + højde og normal + ruhed + AO (pakket af `realistic-assets.ts`, delen `jord`; kilderne står i `LICENSE-PolyHaven.txt`). Jorden er skiftet til en med småsten; skovbund og tørkerevner er nye. Filerne fylder 5,3 MB mod 3,4 før.
- **To teksturpladser i stedet for 12.** Lagene ligger i to teksturtabeller (`sampler2DArray`). Et nyt lag er et navn i `GROUND_LAYERS` og to filer; det koster ingen pladser. Højst ét billede lægges på grafikkortet pr. frame, så indlæsningen ikke hakker.
- **Blanding efter højde (`groundBlend`):** hvor to lag mødes, vinder det, der stikker højest op. Jord lægger sig i fugerne mellem brostenene, og småsten stikker op gennem græsset.
- **Zonerne er opskrifter (`GroundRecipe`):** `meadowGround`, `ASH_GROUND` og `FROST_GROUND` skriver kun, hvor meget der er af hvert lag, og hvilken tone det har. Projektion af klippe fra siden, normaler, ruhed og AO er fælles. Sneens relief regnes stadig i shaderen.
- **AO dæmper kun himlens lys,** ikke solens. Skyggekortet tager sig af solen.
- **Kun lag, der er i brug i punktet, slås op,** og normal og ruhed hentes først efter blandingen.
- **Målt på RTX 2060** (Høj, 1080p, kl. 12): skovkanten 13,7 ms blev til 12,7 og landsbypladsen 10,4 til 9,7. Støjen til brostenene regnes kun, hvor der er brosten (ikke med i målingen).
- **Brosten og skorper:** jord i pletter på pladsen bryder brostenenes gentagelse, og Askehedens skorper flosser ud over flere meter, så randen ikke ses som en streg på afstand.
- Højden bruges også til våde flader (6.113).

### 6.113 Våde overflader

Regnen var før kun streger i luften. Nu bliver landskabet vådt af den, og det tager tid at tørre (`engine/wetness.ts`).

- **To tal:** *våd* (overfladen er gennemblødt) og *vand* (det, der står i fuger og lavninger). Overfladen bliver våd på et halvt minut i regn, og vandet samler sig på et par minutter. Bagefter tørrer overfladen først; pytterne bliver længst. Sol tørrer hurtigere end gråvejr. Let regn giver våd jord, men kun få pytter.
- **Kun på klienten:** tallene regnes ud fra vejret og sendes ikke. Kommer man ind i verden i regnvejr, regnes der med, at det har regnet længe. To spillere kan derfor se lidt forskellige pytter lige efter et vejrskift; de betyder intet for spillet.
- **Jorden (`groundWet`):** vandet står kun på det flade, først hvor lagenes højde er lav (fuger, hulninger), så i de lavninger, en langsom støj lægger ud. Hver zone skriver, hvor godt lagene holder på vandet (`holds` i opskriften): slidt jord og brosten holder bedst på det, og i græs står det kun i lavningerne. Uden `holds` bliver jorden ikke våd; det gælder sneen.
- **Vandet spejler himlens kort og fakler og lanterner,** ikke huse og træer. Derfor dæmpes spejlingen under en ujævn silhuet lavt over horisonten, hvor de ville stå i vejen; ellers ligner pytterne grå tåge om dagen. Regndråber laver ringe tæt på kameraet.
- **Glimt:** hvor normalen skifter fra punkt til punkt (grus), gøres overfladen mindre blank, så den ikke flimrer.
- **Huse, sten, træer og planter (`WetScenery`)** bliver mørkere og blankere ved at ændre tallene på de færdige materialer, når vådheden ændrer sig. Det koster intet i shaderen. Figurer og monstre bliver ikke våde.
- **Målt på RTX 2060** (Høj, 1080p, kl. 12, første udgave): 0,1-0,3 ms; pladsen 9,4 ms tør og 9,6 våd. Med stille kamera flimrer det ikke mere end tørt.
- **Afprøvning:** `?weather=storm` begynder gennemblødt; `?wet=0.75,0.85` fastholder våd og vand, fx med `?weather=fair` lige efter en byge.

**Græs og åbent vand (undersøgt 28/12-2026, ikke bygget):** Grassworks (100 dollars) er lavet til WebGPURenderer og kan ikke bruges i vores WebGLRenderer. Til åbent vand er cozywater (MIT, WebGL 2, three 0.187) det nærmeste færdige; den er en tidlig udgave. Der er intet åbent vand i verden endnu, og en sø ændrer terrænet på både server og klient.

### 6.114 Pænere græs

Græsset var brede, ens strå i én farve, der alle svajede hver sin vej. Teknikkerne er de samme som i færdige græssystemer (Grassworks), men bygget i vores egen `PlantField` til WebGLRenderer.

- **Stråene** er tyndere og tættere (30 cm mellem totterne mod 38). Normalerne runder på tværs af strået og læner sig med det, så lyset skifter fra strå til strå.
- **Klumper og farver:** højde og farve skifter fra tot til tot (`clump`) og i større pletter mellem frisk grøn, oliven og gylden. Enkelte strå er visne.
- **Lys gennem stråene:** solen skinner igennem, stærkest når man ser mod den, og skyggekortet gælder også dér. Det afløser et fast skær, der ikke kendte skyggen.
- **Vind i verdens retning:** vindstød løber som bølger hen over engen og vender de lyse sider op. Før blev vinden drejet med hver plante.
- **Blødt skift til det fjerne felt:** det enkle felt er en delmængde af de samme strå. Fra 8 til 13,5 m svinder de andre ind, og resten bliver bredere, så formerne ligner hinanden, når feltet skifter ved 14 m. Plantens nummer ligger i et led i matricen, der ellers er 0. Blomster og bregner skifter stadig form på én gang.
- **Græsset viger** for de otte nærmeste levende figurer (`setFeet`). Det retter sig op, så snart de går.
- **Store zoner:** kun felterne omkring kameraet ses igennem, og felter mere end 100 m væk smides ud. `PlantLand` har fået `treeLine` (hvor højt der gror planter, 13 m som standard) og `tint` (zonens farvemaske).
- **Målt på RTX 2060** (Høj, 1080p, kl. 12), før engene blev gjort tættere: engen 10,0 ms blev til 10,3 og skovkanten 12,0 til 12,2. Ingen hak på en kort gåtur, og intet synligt spring ved skiftet til det fjerne felt.
- **Afprøvning:** `?tracks=1` stiller en usynlig figur i midten før login.

### 6.116 Dalens grafik og stemning

Dalen (6.115) er for stor til at blive bygget på én gang, så alt tegnes i detaljetrin omkring kameraet. `valleyScene.ts` samler delene. Dalen ser ens ud i alle grafikstile.

- **Terræn (`valleyTerrain.ts`):** et kvadtræ med finere felter nær kameraet og skørter mellem trinnene. Jorden er de fælles PBR-lag (6.112) med en egen opskrift.
- **Farvemasker (`valleyMaps.ts`):** store og små pletter ændrer farve, lys og mætning på jord og græs (`landTint`), så to enge aldrig er ens. Masken over skov, eng og bred styrer også planter, tåge, partikler og lyd.
- **Skov (`valleyForest.ts`, `treeImpostor.ts`):** fraktaltræerne har fået bøg, pil med hængende grene og fyr. Tre trin (20, 46 og 112 m), derefter flade billeder taget af træerne selv ud til 820 m. Længere væk er skoven kun en farve på terrænet. Sten og klippeblokke: se 6.122.
- **Vand (`valleyWater.ts`):** egen shader til flod, bæk og sø: strøm efter fald og fart, dybdefarve, skum ved bredden, himlens spejling og solglimt. **cozywater er valgt fra efter læsning af koden, ikke afprøvet:** den tegner scenen en gang til for spejlingen og kræver én vandret flade, mens floden falder over 200 m.
- **Mølle og by (`valleyVillage.ts`):** hjulet drejer i strømmen; røg fra skorstenene, bannere og lys i ruderne om aftenen.
- **Partikler (`valleyMotes.ts`):** pollen, frøuld, blade, ildfluer og myg. Mængden følger sted, tid, vind og regn (`moteAmounts`).
- **Stemning (`valleyMood.ts`):** fire tal (skov, eng, vand, højland) dér, hvor man står, glider over et par sekunder og styrer farvetone, tåge, partikler og lyd sammen.
- **Lyd (`weatherAudio.ts`):** vand, løv, møllehjul, fugle og fårekyllinger laves i browseren; der er ingen lydfiler.
- **Hentning (`retry.ts`):** modeller og jordlag hentes igen, hvis netværket svigter, i stedet for at jorden bliver sort.
- **Målt på RTX 2060** (Høj, 1080p): Floddal 7,8 ms, floden ved møllen 8,6, skovsøen 8,1, stien mod højlandet 8,7 og tæt skov 10,8 (89-122 billeder i sekundet); Lindevang 10,3 i samme måling. Turen fra porten til Floddal gav ingen billeder over 31 ms. Med tom cache viser zonen sig efter 4-6 s.
- **Afprøvning uden login:** `?zone=valley&time=8&at=x,z&view=afstand,højde,vinkel`. Floddal er `at=1811,-123`, søen `at=-265,-1346`, stien mod højlandet `at=-1753,1985`.

### 6.122 Dalens kampesten og levende flod

Rasmus' første prøve af Dalen (6.116) viste to ting: klippeblokkene lignede kasser, der svævede over skrænten, og floden var et jævnt, hvidt bånd uden forbindelse til bredden.

- **Kampesten (`valleyRocks.ts`):** otte fotoscannede sten fra Poly Haven (`rock_moss_set_01` og `_02`, CC0) i tre detaljetrin. `scripts/realistic-rocks.ts` pakker dem til `boulders.glb` (2,4 MB): samme radius, en tredjedel under jorden og bagt skygge pr. punkt (`_AO`), hvor også jorden rundt om skygger.
- **Overgang til jorden:** stenen læner sig med skrænten og synker dybere, jo stejlere der er. Shaderen (`boulderMaterial`) kender jordens højde og hældning ved stenen og lader jord og græs i terrænets farver krybe op ad foden. Mos følger fugt og skygge, og sten i vand er mørke og blanke ved vandlinjen. Småsten ligger omkring de store; de er pynt uden kollision.
- **Floden falder i trin (`Stream.terrace`):** hvor løbet er stejlt, skifter høller og fald af forskellig længde, og kanten af faldet er skæv. `steepAt` og `valleyRapids` siger, hvor voldsomt vandet er. Kampesten ligger tæt i fossen, og dem kan man støde på.
- **Bredden:** bredden varierer på korte stræk, brinken er nogle steder skarp og andre steder flad, og grusbanker stikker op (`streamBed`). Jorden er våd og mørk ved kanten, der ligger rullesten, og nogle steder når græsset helt ud. Alt er i shared, så figurerne går på det, man ser.
- **Strømmen (`valleyFlow.ts`):** farten følger faldet, kernen svinger fra bred til bred, og skummet fra et fald driver med og dør ud. Vandet er tyndt og klart ved kanten.
- **Skum om sten og siv (`valleyWakes.ts`):** vandet hober sig op foran og løber i striber bagved.
- **Planter:** siv gror kun i næsten stille vand, og pilen står ikke ved fossen.
- **Målt på RTX 2060** (Høj, 1080p): fossen 7,5 ms (ca. 120 billeder i sekundet), stenskreddet 6,7, møllen 8,0 og floden i engen 11 (88), som er dalens tungeste sted.
- **Kendt afvigelse:** kollisionen er stadig en kugle, så ved enkelte aflange sten kan man gå lidt ind i kanten eller standse lidt før.

**Foden af et fald.** Vandfladen har fire gange så tætte rækker, hvor løbet er stejlt, og vandspejlet rundes ved faldets fod. Med 2 m mellem rækkerne knækkede striberne i zigzag, fordi faldets fod går skævt over løbet. Mønstret måles langs vandfladen og ikke vandret, så det ikke strækkes i faldet. `splashAt` (`valleyFlow.ts`) giver kogende skum, hvor vandet bremses. Stenene ligger 8 % af radius dybere, end kollisionen regner med, og jorden når højere op ad foden, så der ikke er en sort streg under kanten. Jorden på stenen lyses som jorden omkring den (normalen peger op), og scanningens hvide laver og sorte revner er dæmpet mod hinanden.

### 6.123 Musik: Dalens nattetema

Spillet får musik, og Dalen er den første zone med et tema. Det er dvælende, med lange toner og septimakkorder i d-mol, og uden plukkede instrumenter, som Rasmus bad om.

- **Stykket er lavet selv** (`scripts/music/valley_night.py`): et syntetiseret strygerensemble uden samples. Sunos gratis plan giver hverken downloads eller ret til kommerciel brug, og den blev ved med at lægge guitar ind. Ret i scriptet og kør det igen; mp3-filen rettes ikke i hånden.
- **Natten styrer det (`engine/zoneMusic.ts`):** musikken begynder ved solnedgang (kl. 18), er helt fremme omkring kl. 19.20, toner ud fra ca. kl. 4.40 og er væk ved solopgang. Den følger verdens ur, også når det stilles med `/tid`.
- **Løkken** spilles af to afspillere, der toner over i hinanden i 6 sekunder. Så er der intet hul, uanset hvordan browseren gentager en mp3. Filen streames, fordi 3 minutter afkodet lyd ellers fylder ca. 70 MB i hukommelsen, og den hentes først, når den skal høres.
- **Egen lydstyrke:** "Musik" ved siden af "Lyd" (`audioSettings`), gemt for sig i browseren.
- **En ny zone får musik** med en linje i `NIGHT_MUSIC`.
- **Afprøvning uden login:** `?zone=valley&time=0&at=1811,-123`, og tryk en gang på siden (browseren kræver et tryk før lyd).

### 6.124 Højere og bredere træer, bagt bark

Rasmus syntes, at træerne i Dalen var for lave og smalle, at barken lignede skæl, og at nåletræerne var for tynde. Ændringen gælder fraktaltræerne (6.107 og 6.116), altså både Dalen og Lindevang.

- **Form (`fractalTree.ts`):** stammens første gren fortsætter opad og giver højden, og tre andre går ud til siden og giver bredden (`limbs`). En gren lavt på hver hovedgren fylder kronen nedad, så træet ikke ligner en paraply. Egens og bøgens grene kan ikke gro ned i hovedhøjde.
- **Mål:** ved skala 1 er egen 10,4 m høj og 14-16 m bred (før 8,2 og 10-11), bøgen 11,9 og 12-14 (før 9,3 og 8), birken 11,5 og 11-12 (før 9,1 og 8). Granen er 11 m høj og 8,5 m bred (før 9 og 6). I Dalen er skalaen 1,2-2,3, og enkelte træer bliver kæmper på op til 2,8 (`GIANT` i `valley.ts`); kollisionen følger skalaen. Stammens tykkelse passer stadig til kollisionen.
- **Nåletræer:** granen har dobbelt så mange grene og et tredje kvistkort på højkant, der fylder mellemrummet til grenen under.
- **Fyrren (`pads`):** den første udgave fik en stor, tæt og rund krone og lignede et løvtræ. Nu er godt halvdelen af stammen bar med et par døde stumper, og kronen er ca. 6-7 m bred ved skala 1 (før 12). Den består af 12 krogede grene af meget forskellig længde, som hver bærer flade puder af nåle yderst, så himlen ses imellem. Nålene er tegnet enkeltvis på smalle skud; står de tæt, flyder et skud sammen til noget, der ligner et blad. Barken er gråbrun forneden og orangerød foroven.
- **Bark (`scripts/bake-bark.ts`):** eg, bøg, pil, gran og fyr bruger fotoscanninger fra Poly Haven; birken har ingen scanning og regnes af en højdeformel. Scriptet jævner fotoets store lyse felter ud (ellers ses gentagelsen som striber), lægger skygge i furerne og pakker farve, højde, ruhed, normal og skygge i to billeder pr. art. Shaderen lader mosset begynde i furerne. Barken regnes ikke længere i browseren ved indlæsning, men hentes (ca. 0,3-1 MB pr. art).
- **Løv:** bladkortet er dobbelt så fint med mindre blade. Kort, der ses fra kanten, falmer ud, så de ikke står som streger, og løv lige foran kameraet viger.
- **Hængepilen:** kvistene på pilens løvkort springer ud fra grenen og buer udad, før de falder, og kortenes højde og hældning varierer. Før begyndte de alle på én vandret linje, så hvert kort havde en lige overkant, og pilene fik en flad top med trappetrin.
- **Solpletter (`leafShadowMaterial`):** kronerne når nu sammen, så skoven ville blive sort. Løvets skygge har huller, der ligger fast på jorden langs solens stråle. Mønsteret er en lille tekstur, og kun hvert andet bladkort kaster skygge: støj i shaderen og alle kort kostede 4 ms i tæt skov på en RTX 2060.
- **Grenenes fod (`collar`):** en tyk gren begynder inde i moderen i dens retning og tykkelse og smalner ind, mens den drejer ud. Før stak den ud som et rør med en skarp kant.
- **Fjerne stammer:** kortene på afstand lyses som runde kroner, så lyse stammer blev næsten hvide. Barken gøres mørkere, når billederne tages (`WOOD_TONE` i `treeImpostor.ts`), og bøgens bark er dæmpet.
- **Lys i uvejr:** uden sol var skoven sort midt på dagen i storm. Himlens lys har nu et mindstemål om dagen i Lindevang og Dalen (`DAY_LEAST` i `environment.ts`), på samme måde som nattelyset i 6.58.
- **Ikke ændret:** Frostplateauets graner (fra Blender) og Askehedens døde træer.

### 6.126 Floddals huse, afgrøder og belægning

Husene er ikke modeller, men tegnes ud fra planen i 6.125, så ingen to er ens.

- **Materialet (`architecture.ts`):** otte fotoscannede lag fra Poly Haven (CC0): puds, kampesten, kvader, tømmer, brædder, tegl, skifer og strå. De ligger i to teksturtabeller, så alle huse og rekvisitter deler ét materiale. Farven deles med lagets middelfarve, så `tint` bliver den farve, fladen får. Shaderen lægger skjolder, striber og mos oven på. Pakkes med `realistic-assets.ts`, delen "huse".
- **Mureren (`Mason`):** samler flader, bjælker og drejede legemer i net på 64 m. Hjørner ved jorden og under tagskægget er mørkere (skyggen er bagt i farven).
- **Husene (`floddalHouses.ts`):** bindingsværk med skiftende mønster, fremspring på knægte, svaj i rygningen, halvvalm, stråtag med rygning, kirke med stræbepiller og spir, byport med hvælving, markedshal på stolper og lader med høluge. Ruder og skilte er samlet i `floddalTown.ts`; hver rude har sit eget lys om aftenen, og essen gløder.
- **Rekvisitter (`floddalThings.ts`):** ca. 35 slags ting og fire slags hegn i samme materiale.
- **Jorden (`valleyTerrain.ts`):** hjørnetallet `town` har afstand til marken og afgrødens nummer. Brosten og grus læses fra et kort med 0,5 m mellem punkterne (`floddalPaving.ts`), fordi terrænets 2 m giver takkede vejkanter. Grus er et nyt fælles lag (`gravel`), der blandes i jordens plads. Furerne følger rækkerne i planen og flades ud på afstand.
- **Afgrøder (`floddalCrops.ts`):** hvede og byg med aks, kål på rad og stubbe i tern på 16 m med op til tre detaljetrin. Vindstød løber som bølger over kornet.
- **Hængelygternes lys (29/12):** lygterne sidder ofte under en meter fra en mur og brændte den ud. De har nu deres eget lys (`LANTERN_POWER`, `LANTERN_DECAY` i `environment.ts`): en femtedel af styrken 1 m fra lygten og over halvdelen 10 m ude. Flammen sad 20 cm ved siden af lygten; pladsen (`LANTERN_FLAME` i `world/layout.ts`) er nu målt i modellen og deles med klosterets dødslygte. Gælder Floddal, Lindevang og klosteret; fakler i krypt, slot og Askehed er uændrede.

### 6.128 Klosteret: Blender-model og ruinens materialer

- **Modellen (`build_monastery.py`):** bygges ud fra planen i 6.127. Hver mur er en trianguleret flade med huller til åbningerne og en overkant, der er brudt i sten, så en bue, der er styrtet halvt ned, får sin rigtige form af sig selv. Tilhuggede sten om åbninger og hjørner, stavværk i vinduerne, løse sten og murbrokker er rigtig geometri. Ca. 183.000 trekanter i alt, 6,5 MB.
- **Farvekanalen** har skygge (36 stråler pr. punkt, regnet i scriptet uden Cycles), højde over jorden og en tone pr. sten.
- **Ruinens materiale (`ruinMaterial.ts`):** to fotoscannede sten (Poly Haven, CC0) trækkes mod samme grå kalksten, og shaderen lægger mos, lav, løbestriber og fugt oven på. Jorden og græsset kryber op ad foden i terrænets egne teksturer, så murene ikke er skåret af ved jorden. Vedbend og græstotter er klippede kort, som scriptet selv tegner. Støjen regnes i murens eget plan (langs muren og op) og ikke ud fra normalen i verdens akser; det gav skrå, sorte streger tæt på. Skyggen i hjørner, der sidder nede i jorden eller inde i en sten, bages et stykke inde på fladen, ellers blev hele støttepiller sorte.
- **Stemning:** `ruin` i `ValleyMood` giver falmede farver, kold skygge, flere blade i luften og lav tåge over gravene. Alliker kredser om tårnet i dagslys og tørt vejr. Kirkegården og gården har højt græs (`monasteryWild`), gulvene bar jord mellem fliserne.
- **Trappeskakten:** jordens shader (`valleyTerrain.ts`) skærer hullet ud, og modellens del `krypt` er skakten, trinene og gangen. Fliser og græs over hullet bygges ikke (`over_stair`).
- **Vind og komprimerede modeller:** modellens punkter er gemt i komprimerede mål, så et udsving i shaderen skal deles med modellens skala. Ellers bliver nogle centimeters vind til flere meter; det trak græstotter og vedbend ud i lange strimler.
- **Ydelse:** modellen hentes først inden for 1.100 m; fliser, inskriptioner og græstotter tegnes kun tæt på.

### 6.129 Måneskin, dis ved horisonten og regn

- **Måneskin (`moonShine` i `calendar.ts`, `environment.ts`):** fuldmånen lyser kraftigere end før, halvmånen giver en tredjedel af dens lys, og et smalt segl næsten intet. Før var det kun selve månelyset, der fulgte fasen; himlen, tågen og skyggerne var lige lyse hver nat, og det omgivende lys var endda lidt stærkere uden måne. Nu følger det hele månens fase og højde: uden måne er der halvdelen tilbage (`MOONLESS`), skyerne er mørke, og stjernerne ses tydeligere. Under et tæt skydække er forskellen mindre, og `NIGHT_LEAST` holder natten til at finde vej i.
- **Dis ved horisonten (`hazeAmounts` i `volumetricFog.ts`):** et lag dis, der er tættest forneden og aftager med højden, regnes ud for landskab og himmel med samme formel (`HAZE_GLSL`), så bakker og himmel glider over i hinanden. Vejrets tal `haze` styrer det: næsten klart i skyfrit vejr, et højt, gråt slør i regn. Den begynder først 40 m ude (`HAZE_START`), så den ikke skjuler fjender. Plateauet bruger samme formel i `frostLighting.ts`.
- **Morgendis (`clearMorning` i `weather.ts`):** efter en skyfri, stille nat ligger der et lavt, tæt tæppe fra solopgang til midt på formiddagen, som trætoppe og bakker stikker op af. Skyer, regn og blæst fjerner det, og så er den nære morgendis også tyndere end før.
- **Regn (`rain.ts`):** hver dråbe er en tynd stribe, så lang som dråben når at falde, mens øjet ser den. Store dråber falder hurtigere og er længere end små; vinden tager mest i de små, og nu driver dråben også med vinden i stedet for kun at hælde. Farven er himlens, så regnen næsten forsvinder mod skyerne og ses mod mørke træer, og fakler og lygter lyser den op. Stænkene springer op, hvor en stråle fra oven rammer (tag, sten, jord eller vand).
- **Regnens dybde (`LAYERS`):** få store, uskarpe dråber lige foran øjet, de skelnelige dråber omkring en, mange fine ude i dybden og bagest brede, bløde slør, der driver forbi. Den første udgave samlede ni striber på hver flade længere ude, og de lignede penselstrøg. Regnen gør også luften tættere, og der står en lav forstøvning over jorden (`fogAmounts`).
- **Vådt landskab (bygger videre på 6.113):** græsset er mørkere og blankt i spidserne, stenene er blanke med render af vand ned ad siderne, og der står også vand mellem græsset på fladt land. Jordens glans aftager med afstanden, ellers lægger den sig som sne på fjerne skråninger.
- **Månens og solens styrke (`MOON_STRENGTH` og `SUN_STRENGTH` i `sky.ts`):** ét tal for hver, som ganges på lyset i landskabet, skæret på himlen og den oplyste dis. Månen er sat til halvdelen; nymånenatten er uændret. Solen er sat til 0,6, og skiven med sit skær (`SUN_SIZE`) er en fjerdedel så bred som oprindeligt, efter to runder med prøver. Glødens eksponent i `DOME_GLSL` følger med: halv bredde er fire gange så høj eksponent.
- **Kvaliteten Lav** har ikke det trin, der tegner dis (heller ikke den volumetriske tåge). Dér lukker kun afstandstågen til efter vejret.
- **Afprøvning:** `?time=1&date=1-2-1` (fuldmåne) mod `date=16-1-1` (nymåne), `?time=7&weather=clear` (morgendis) og `?weather=storm`. Målt på RTX 2060 (Høj, 1080p, engen i Dalen): uvejr ca. 9,7 ms pr. billede, klart vejr 9,4.

### 6.130 Årstider: dagslys og naturens farver

Etape 1 og 2 af fem. Løvfaldet (etape 3) står i 6.131. Vejr og sne (etape 4) står i 6.132 og detaljerne (marker, rim, is, fodspor, lyde) i 6.133.

- **Alt følger af datoen (`shared/world/season.ts`).** Et år er 5 døgn i virkeligheden, så en årstid varer 30 timer. Der er ingen ny tilstand på serveren og ingen beskeder: både server og klient regner årstiden ud af kalenderen (6.110).
- **Solens bane:** solen står rigtigt efter dato og klokkeslæt. Den længste dag er 16 timer (midt på sommeren), den korteste 8. Om vinteren står solen lavt også midt på dagen, så skyggerne er lange og lyset gyldent. Månen gør det modsatte: fuldmånen står højt om vinteren.
- **To tal for tiden:** klokken (`phaseOf`) er det, spillerne læser. Solens fase (`solarPhase`) er strakt, så 0,25 altid er solopgang og 0,75 solnedgang. Alt, der handler om lys (himmel, tåge, fakler, musik, Stamfaderens nat), bruger solens fase; brug aldrig klokken til det. `/tid solopgang` og `/tid solnedgang` rammer dagens rigtige tidspunkt.
- **Farverne (`client/engine/season.ts`)** er kurver over dagen i året, som materialerne læser som uniforms. Et skift koster hverken teksturer, planter eller shadere. Tallene er forhold til sommerens farver, så juli ser ud som før.
- **Løvet** har sit eget år pr. art: birken springer ud og gulner først, egen sidst. Hvert træ har sit eget tidspunkt, og de yderste blade gulner først. Billederne af fjerne træer og farven af den fjerne skov skifter sammen med de rigtige træer.
- **Jorden:** græsset er friskt i maj, gult i pletter sidst på sommeren og lavt og vissent om vinteren. Bregner og siv visner, blomster og åkander kommer og går, og skovbunden har hvide anemoner i april og maj. Pollen, frø, blade i luften, ildfluer og fårekyllinger følger med.
- **Løv uden genskær i kanten:** den lave sol gav løvet et næsten hvidt skær, når man så mod den, fordi materialet regnes som blankt i skrå vinkler. `specularF90` er derfor sat ned for løv.
- **Kendt:** Frostplateauet er altid vinter, men får årets dagslængde.
- **Afprøvning:** `/dato vinter` (administratorer) eller `?date=vinter&time=12` i adressen.
- Test: `world/season.test.ts` og `engine/season.test.ts`.

### 6.131 Årstider: løvfald

Etape 3 af fem. Eg, bøg, birk, hængepil og buskene i Dalen taber løvet i oktober og november og springer ud i marts-maj, hver art i sin egen tid.

- **Kviste bag bladene (`drawLeafCard`):** hvert bladkort tegnes med en ekstra tekstur: kvistene uden blade og et tilfældigt tal pr. blad. Når et blad falder, viser shaderen kvisten bag det i stedet for at skjule hele kortet. Derfor får de nøgne kroner fine kviste uden flere trekanter. Var kortene bare forsvundet, stod der kun tykke grenstumper, især på afstand, hvor de tynde grene er udeladt.
- **Hvornår et blad falder** afgøres af træets, kvistens og bladets tilfældige tal (`leafGone` i `season.ts`) og artens tal for løvfaldet (`bare`, i `uLeafTint.w`). Kronen tynder ud lidt efter lidt, og nabotræer er ikke lige langt.
- **Halvdelen af kortene er nok til kviste (`TWIG_SHARE`).** Kortene står så tæt, at kviste på dem alle blev til en ensfarvet klat. På afstand dækker kvistene en del af hver pixel i stedet for at blive skåret til eller fra.
- **Skyggerne** følger bladene. Når træet er helt nøgent, kaster kun grenene skygge, og kortene uden kviste tegnes slet ikke, så skovbunden bliver lysere.
- **Fjerne træer:** hvert træ fotograferes to gange ved indlæsningen, med og uden løv, og shaderen blander de to billeder. Det afløser planens idé om at tage billederne om undervejs, som kunne give hak. Prisen er ca. 16 MB mere på grafikkortet. Den fjerneste skov, der kun er en farve på jorden, bliver gråbrun.
- **Faldne blade (`LITTER_GLSL`)** tegnes i jordens shader under træerne, i driver, gyldne i november og brune hen over vinteren. De er væk sidst i maj. De fleste visne bregner falder sammen, så bladene kan ses.
- **Pas på:** kurverne i `season.ts` skal have deres punkter i rækkefølge efter dagen i året. Ellers giver de forkerte tal uden at fejle.
- Test: `engine/season.test.ts`.

### 6.132 Årstider: vejr og sne

Etape 4 af fem. Vejret følger årstiden, nedbøren falder som sne eller slud, når det er koldt, og der ligger sne om vinteren.

- **Temperaturen (`shared/world/climate.ts`)** regnes ud af datoen, klokken, skydækket og højden. Nogle vintre er milde og andre hårde, og der er milde og kolde perioder på et par uger. Tallene er faste ud fra kalenderen, så alle spillere ser det samme, og sneen ligger der stadig efter en genstart. Der gemmes ikke noget.
- **Højden (`LAPSE`):** det bliver 0,75 grader koldere pr. 100 m over dalbunden, tæt på virkeligheden. Før var det 2 grader, og så lå der sne på de højtliggende områder det meste af året. Snegrænsen er udledt af samme tal: i 450 meters højde i Dalen ligger der nu sne ca. 140 dage om året mod godt 200 før (i bunden knap 90), og på Kanten i Ravneskoven ca. 140 mod 230. Lindevangs lave fjelde har fået en større faktor (`steep`), så de ser ud som før. Sommerens pletter på de højeste toppe (`summer`) har deres egen grænse og følger ikke tallet.
- **Årstidens vejr (`weatherOdds`):** kæden af vejrtyper er den samme, men hver årstid har sine egne vægte: mest klart vejr om sommeren, mest tåge om efteråret og mest gråvejr om vinteren.
- **Regn, slud eller sne:** under 0 grader er al nedbør sne, over 2,5 grader er alt regn, og derimellem falder begge dele. Snestormen er lysere end uvejret. Det tordner kun, når der er over 8 grader. Sne gør ikke noget vådt og laver ikke pytter eller regnlyd. `/vejr` viser temperaturen og kalder vejret slud, let sne eller snestorm.
- **Sneens tal (`snowIndex`)** er 1 ved dyb sne, 0 ved bar jord og negativt, når der er langt til sne. Det stiger med højden, så sneen kommer først på fjeldene og går sidst. Et snevejr lægger lidt ekstra oven i på et par minutter; se tøbruddet i 6.133. Det ekstra regnes på klienten.
- **Laget (`client/engine/snow.ts`)** er lagt ind i three.js' egen stump `lights_physical_fragment`, så alle standardmaterialer får det uden selv at gøre noget, også modeller der hentes senere. Det lægger sig på det, der vender op, i pletter når det er tyndt. Alle materialer deler ét tal. Det må ikke være en `Vector4`, for den ville three.js kopiere til hvert materiale.
- **Et materiale kan selv bestemme** med `snowHold` (hvor godt sneen ligger) og `snowLift` (sne på det, der strutter til siden, fx grankviste). Brosten, grusveje, våd bred og skovbund har mindre. Figurer og det, de bærer, får ingen sne (`NO_SNOW`). `CharacterView` sætter mærket med `keepSnowOff`, hver gang figuren får udstyr på, fordi en kopi af et materiale (fx farvet rustning) mister det. Shaderen kan ikke selv kende figurer: `USE_SKINNING` findes kun i vertexshaderen, så den gamle undtagelse virkede aldrig, og der lå sne på monstrene.
- **Zonerne (`CLIMATE`):** Dalen og Floddal kan sne helt til. Lindevang får kun et tyndt lag i pletter, så den ikke ligner Frostplateauet. Askeheden får et tyndt, gråt lag. Krypten, slottet og fangekælderen får intet, og Frostplateauet har sin egen sne som før.
- **Græs og visne planter** ligger lavere, når sneen dækker, og er helt væk under dyb sne.
- **Snefaldet (`Snowfall` i `frostSky.ts`)** er strakte fnug i to kasser om kameraet. Et fnug er så langt, som det når, mens øjet ser det: prikker i stille vejr, striber i storm. Vinden fører sneen samme vej som skyerne og regnen, med vindstød og hvirvler. Vejen, sneen har drevet, lægges sammen billede for billede; ganges vinden i stedet med uret, springer sneen, når vinden skifter.
- **Snestorm (`blizzardOf`)** er mere end regnens tåge: man kan se ca. 50 m, himlen og bjergene forsvinder i samme grå farve, og der driver slør af fygesne forbi. Let sne lukker først efter ca. 400 m i Dalen. Det gælder også plateauet. Luften i tæt sne er lys om natten, så fjerne bjerge ikke står sorte bag sneen.
- **Snemønstret er regnet i rummet (`snowNoise3`).** Set oppefra blev det til skrå striber på de flade billeder af fjerne træer.
- **Temperaturen** står efter klokkeslættet under kompasset. Den følger stedet og højden. Plateauet er altid i frost (`plateauTemperature`), og under jorden er der 8 grader. Tallet er kun til at se; kulden gør ikke noget ved spilleren.
- **Kendt:** laget ved ikke, om der er tag over, så der kan ligge sne på opadvendte flader under et halvtag eller i en åben lade. Set på stillbilleder i skyen; ydelsen er ikke målt på et rigtigt grafikkort endnu.
- **Afprøvning:** `/dato vinter` og `/vejr storm 20` (administratorer), eller `?date=15-1-1&time=12&weather=storm` i adressen. `?snow=0.4` fastholder sneens tal.
- Test: `world/climate.test.ts`, `weatherService.test.ts` og `engine/snow.test.ts`.

### 6.133 Årstider: tøbrud og detaljer

Etape 5 af fem, og en rettelse af, hvordan sneen går væk.

- **Frisk sne har sin egen plads (`uSeasonFresh` i `snow.ts`).** Før blev den lagt oven i årstidens tal, som så stod på nul. En sommerdag lige efter et snevejr blev derfor hvid, og mest i højden. Nu smelter den efter temperaturen på stedet: over 5 grader ligger der ingen, og jo varmere det er, jo hurtigere går den. Regn skyller den væk dobbelt så hurtigt.
- **Springer datoen (`/dato`),** hører den friske sne ikke til den nye dag og er væk med det samme.
- **Om sommeren** ligger der kun pletter på Dalens højeste toppe, fra ca. 455 m og op (`summer` i `CLIMATE`).
- **Tøbrud (`melt`):** når der ligger sne og er over nul grader, bliver sneen grå og blank, jorden våd med pytter, og det drypper. Sneen går først i dalbunden og sidst på fjeldene. Planterne bruger sneen i den højde, hvor kameraet er (`coverAt`), så de passer med jorden.
- **Rim (`rime`)** er et tyndt, hvidt lag på klare, stille nætter og morgener under ca. 4 grader. Solen tager det om formiddagen. Inde i kronerne aftager det jævnt med `snowHold`; en fast grænse stod som lige streger tværs over grenene.
- **Is (`iceCover`, `valleyWater.ts`)** vokser ud fra søens bred efter en uges frost, med flager udenfor. På floden er der kun is i kanten. Den er kun udseende: man svømmer som før, og figurer bryder den omkring sig. Sne ligger kun, hvor isen er tyk.
- **Markerne (`cropLook` i `season.ts`):** kornet spirer i april, er grønt til juni, gyldent i juli, høstes i strimler sidst i august og pløjes ned i oktober. Kålen vokser fra maj til oktober, og stubmarken er bar jord om vinteren. Midt i juli ser markerne ud som før.
- **Fodspor:** plateauets spor (`frostFootprints.ts`) bruges også i Dalen og Lindevang, hvor sneen er tyk nok. De fyger til i snevejr og smelter i tøvejr. Kun på klienten, så andre ser kun de spor, de selv har set blive sat.
- **Lydene (`foliageSound`, `weatherAudio.ts`)** følger årstiden: raslende løv i oktober, næsten stille nøgne træer, dryp i tøbrud og et hyl i snestorm. Dyrenes lyde står i 6.134. Musikken følger ikke årstiden.
- **Højden** over havet står efter temperaturen under kompasset.
- **Afprøvning:** `/dato 6 marts` (tøbrud), `/dato 25 maj` (grønt korn), `?date=20-11-1&time=8&weather=clear` (rim), `?date=5-2-1&at=-350,-1330&view=52,13,180` (is) og `?tracks=1` (spor).
- Test: `engine/snow.test.ts`, `engine/season.test.ts` og `world/climate.test.ts`.

### 6.134 Naturens lyde og fodtrin

Man skal kunne høre, hvor man er, og hvornår på året og dagen det er. Vejr, vand og løv styres af `weatherAudio.ts`.

- **Hvem høres hvornår (`engine/nature.ts`)** er ren matematik. Stedet (skov, eng, sø, by, ruin, højland), datoen, solens fase, temperaturen og vejret giver styrken af seks løkker og hyppigheden af 15 slags kald. Dyrenes år står samlet i `animalYear`.
  - **Løkker:** fuglekor (højest ved solopgang i maj), cikader i træerne på varme dage i august og september, fårekyllinger om sommernatten, græshopper og bier over engene i solen, og frøer i sivene om natten i forår og forsommer.
  - **Kald:** gøg, spætte, lærke, sangfugl, krage, and, frø, humlebi, plask, raslen i krattet, ugle, ulv langt væk, kronhjort i brunsten, hane ved byerne og isens sang på frosne søer.
  - Regn, blæst og kulde får dyrene til at tie; kun frøerne holder af regn. Plateauet har krager, ugler, ulve og sang fra isen, Askeheden krager og en sjælden ulv. Krypten og slottet er uden dyr.
- **Afspilningen (`engine/soundscape.ts`):** løkkerne toner over i hinanden. Et kald får en tilfældig plads omkring en, retningen følger kameraet, og det fjerne er svagere og mere dumpt. Frøer og ænder kalder kun fra vand. Højst tre dyr kalder ad gangen.
- **Fodtrin (`engine/footsteps.ts`)** falder, når figurens tåballe rammer jorden i animationen, så lyden passer til både gang og løb. Der er syv underlag: græs, visne blade, jord, sten, træ, sne og vand, med seks udgaver af hver. Gang er omtrent halvt så høj som løb. Andre figurer høres højst 15 m væk og svagere. Dyr uden menneskefødder høres ikke gå, og svømmere har ingen lyd.
- **Styrken:** alle filer er lavet lige høje, og styrken står i `LOOP_GAIN`, `VOICES` og `GAIN`. Målt med A-vægt ligger løb på græs ca. 10 dB under fuglekoret en majmorgen. Fodtrin har deres egen lydstyrke i menuen ("Fodtrin").
- **Filerne** bygges af `scripts/sounds/build_sounds.py` ud fra optagelser fra ElevenLabs (6.154). De hentes først, når de skal høres; løkkerne smides ud igen efter et halvt minuts stilhed, fordi en udpakket løkke fylder 10-18 MB.
- **Kendt:** Lindevang har ikke noget kort over skov og eng til lydene, så dyrene er ens over hele zonen uden for landsbyen.
- **Afprøvning:** `?zone=valley&at=-350,-1300&date=10-5-20&time=23` (frøer ved søen), `&date=10-8-25&time=14` (cikader) og `&date=10-9-25&time=20` (hjorte). Tryk én gang for at tænde lyden. Fodtrin kræver, at man er logget ind.
- Test: `engine/nature.test.ts` og `engine/footsteps.test.ts`.

### 6.135 Landskabets skygge

Bakker og bjerge skygger for solen og månen i alle udendørs zoner (kun den realistiske stil). Før skinnede lyset gennem dem: terrænet var ikke med i skyggekortet, og skyggekortet når kun 30-42 m ud, mens et bjerg i Dalen kan kaste skygge flere kilometer.

- **Landet har sit eget kort (`landShadow.ts`).** For hvert punkt i hele zonen står der, hvor højt op skyggen når. Alt, der er lavere, er i skygge: jord, græs, træer, huse, vand og figurer. En trækrone kan derfor stå i sol, mens stammen er i skygge. Et større skyggekort ville koste en ny tegning af hele dalen; dette koster ét opslag pr. pixel og én af de 16 teksturpladser (det mest krævende materiale bruger nu 8).
- **Kortet laves på grafikkortet ved fordobling:** hvert punkt ser først ét felt mod lyset, så to, så fire. Ti-elleve skridt når over hele dalen. Det laves om, når lyset har flyttet sig 0,03 grader, med to skridt pr. billede. Springer tiden (`/tid`), eller afløser månen solen, laves det færdigt med det samme.
- **Højderne regnes i en baggrundstråd** (`landHeights.worker.ts`, ca. 1 sekund for Dalens million punkter), og skyggerne toner frem bagefter. Formlerne har deres egen indgang, `@onlinerpg/shared/heights`, så tråden ikke henter fysikken med. En ny udendørs zone skal ind i `OPEN_LANDS`.
- **Felterne er 5 m i Dalen og under 1 m i de små zoner.** Et punkt, der kun skygger for sig selv, er altid i lys; ellers ville det grove kort give pletter på solbeskinnede skrænter. Skyggens kant bliver blødere, jo længere der er til bjerget (`PENUMBRA`).
- **Luften er med:** den volumetriske tåge, disen ved horisonten, plateauets solpletter og partiklerne i Dalen slår op i samme kort, så disen ikke gløder i skyggen af et bjerg.
- **Den sande retning (`trueDir`).** Skyggekortets lys er aldrig lavere end 16 grader, for at skyggerne ikke skal blive uendeligt lange. Landets skygge, tågen og solstrålerne bruger solens og månens rigtige højde, så glorien ikke længere står over det bjerg, solen er gået ned bag.
- **Følger:** solen står op senere og går tidligere ned for den, der står tæt på et bjerg, og i de små zoner ligger foden af de sydlige bjerge i skygge en stor del af vinterdagen. Det er kun det direkte lys, der forsvinder; himlens lys er uændret, og i gråvejr ses der ingen skygger.
- **Kendt:** kun landet er med. Træer og huse kaster stadig kun skygge i skyggekortets udsnit. Dale og kløfter smallere end ca. 10 m er grovere i Dalen.
- **Efterprøvet** mod en direkte stråleberegning i 700-1500 tilfældige punkter pr. zone ved 6, 18 og 40 graders lys: ingen punkter i falsk skygge, og højst 3,4 % (Dalen ved 6 grader) manglede skygge. Set på stillbilleder i skyen; ydelsen er ikke målt på et rigtigt grafikkort endnu. Målingen (`?perf=1`) viser trinnet som "Landskabets skygge".
- **Afprøvning:** `?land=0` slår den fra. `?zone=wastes&date=11-6-1&time=17.8&weather=clear&at=60,0&view=60,22,-90` viser skyggekanten.
- Test: `engine/landShadow.test.ts`.

### 6.136 Menneskelaboratoriet: konfigurerbare mænd og kvinder

- **Hvad:** en editor (`packages/client/menneskelab.html`, kode i `src/human/`) efter samme idé som Trælaboratoriet: man stiller på skydere, vælger udstyr og bevægelser og kopierer en opskrift som JSON. Grundfiguren er en mand eller kvinde i lændeklæde (kvinden også med brystbind). Kør `pnpm --filter @onlinerpg/client dev`, og åbn `/menneskelab.html`.
- **Status:** motoren er skrevet, så spillet kan bruge den, men spillets egne spillere og NPC'er bygges stadig på den gamle måde (6.28). Næste skridt er figurskabelsen, lagring af opskriften på figuren og `CharacterView`. Inden da mangler færre trekanter: en fuldt udrustet ridder er omkring 65.000 trekanter, en figur i lændeklæde omkring 20.000.
- **Opskriften (`recipe.ts`):** køn, frø, skydere til krop, hoved, øjne, næse, mund, kæbe og ører (`SHAPES`), hud, hår, skæg, øjenfarve, alder, fregner og udstyr. `parseRecipe` retter ugyldige værdier, og samme frø giver altid samme person.
- **Kroppen (`body.ts`):** Quaternius' grundkroppe (CC0) på spillets skelet med 65 knogler. Skyderne flytter knoglernes hvilested og former overfladen med formler ud fra fundne mærker (øje, næse, mund, hage), så alle animationer stadig passer. `scripts/realistic-humans.ts` pakker kropsfilerne (`public/models/realistic/humans`).
- **Udstyret (`gear.ts`, `mesh.ts`):** hvert stykke er formler, der lægges lag for lag uden på den *formede* krop, så det passer til alle størrelser. Pladserne har spillets navne (`EQUIP_SLOTS`): hoved, skuldre, bryst, arme, hænder, bælte, ben, fødder, ryg og de to hænders våben. Alt kan skiftes og farves for sig. Våben og skjolde er spillets egne (6.30). Under en kåbe sidder altid tynde bukser i kåbens farve i stedet for de valgte.
- **Bevægelserne (`clips.ts`):** gå, løb, hop, knytnæve, de tre våbenslag, dødsfald og positur med våben er fra Quaternius' bibliotek (CC0). Spark, positur uden våben, jubel, væltes bagover (og rejse sig), de tre formularer og kastetiden er formler, hvor arme og ben regnes ud fra, hvor hænder og fødder skal være.
- **Kanter:** snittet findes på selve formlen (`split`), ikke på en ret linje mellem punkterne; ellers bliver halsudskæringer og ærmer takkede på den grove krop.
- **Afprøvning:** `lab.sheet([...])` i konsollen tegner mange stillbilleder side om side (bevægelse, tidspunkt, synsvinkel og ændret opskrift). Test: `src/human/recipe.test.ts`.

**Flere bevægelser, gulvet og stof.** Laboratoriet har nu 25 bevægelser. De nye er blokér, snige, sove, sætte sig (på jorden), rejse sig, bruge hånden, fælde med økse og mine med hakke. `hipOffset` (`src/human/hips.ts`) flytter hele figuren i stedet for hofteknoglen: mixeren skriver kun en knogle, der har flyttet sig, så hoften blev før ganget igen for hvert billede, når et klip stod stille, og figuren sank eller steg. `ground()` i `human.ts` løfter desuden figuren, hvis et klip ville sætte krop eller fødder under gulvet. `twoHands` på et klip lader venstre hånd følge skaftet i højre. Skovøksen og hakken (`felling_axe`, `pickaxe`) bygges i `build_items.py`. Alle udstyrspladser har nu stof: stofsko, skulderslag og hele stofhandsker er nye, og sættet "Stofklæder" viser det samlet.

### 6.137 Konfigurér din figur ved oprettelsen

"Ny figur" i menuen er en editor med en drejelig 3D-figur i lændeklæde. Spilleren vælger navn, klasse, køn, krop, ansigt, hår, skæg og farver, eller et tilfældigt udseende. Udstyr kan ikke vælges; det får figuren i spillet.

- **Data:** udseendet (`Appearance` i `shared/src/appearance.ts`) er opskriften fra 6.136 uden udstyr og lændeklæde. Skydere og paletter står samme sted, så klient og server er enige. Serveren stoler ikke på klienten: `sanitizeAppearance` holder tal inden for skyderne, kræver farver fra paletterne og fjerner ukendte felter.
- **Lagring:** kolonnen `characters.appearance` (migration 33). Den skrives kun ved oprettelsen. Figurer fra før har null og vises som klassens faste figur.
- **I zonen:** `PlayerState.appearance` er udseendet som JSON, så andre spillere kan bygge figuren. De seks pladser skuldre, ryg, arme, hænder, bælte og fødder sendes nu også med for spillere.
- **I spillet:** `CharacterView` bruger `Human` for spillere med et udseende, kun i den realistiske stil. `src/human/wear.ts` oversætter genstande til stilarter i `GEAR` med genstandens farve. Hatte uden egen stil hænges på hovedet som før. Tomme pladser er bare: en figur uden bukser og brynje går i lændeklæde. Nye figurer starter derfor i linnedskjorte (præsten i sin kåbe), simple bukser og slidte sko (`CLOTHES` i `inventory.ts`). Starttøjet har ingen værdier, så balancen er uændret, og ingen farve, så klassernes faste figurer ser ud som før. Kroppen bygges kun om, når tøjet skifter, ikke ved nyt våben.
- **Hoften:** spillet lægger angreb oven på bevægelsen med en ekstra mixer. Derfor må `Human` ikke ændre hofteknoglen; hele figuren flyttes i stedet.
- **Test:** `appearance.test.ts`, `wear.test.ts` (alt synligt udstyr har en stil) og `AccountService.test.ts`.

### 6.138 Kampens lyde

Våben, træffere, magi, monstre, fare, død og niveau op har lyd. Alt styres af beskeder, klienten allerede fik (`Combat`, `Spell`, `Xp` og monstrenes tilstand), så serveren er uændret.

- **Hvad der høres (`engine/combatSounds.ts`):**
  - **Slag** er to lag: våbnet (snit, stump, klo, pil, skjold) og det, målet er lavet af (kød, knogle, sten, ånd, plade). Suset kommer med animationen og træfferen, når tallet vises. Tohåndsvåben er dybere og hårdere. Parering, skjold, undvigelse og optaget skade har hver sin lyd.
  - **Magi** har en lyd pr. art (ild, frost, arkan, hellig, natur, skygge): kraften samles og vokser under casttiden, slippes og rammer. Helbredelse, styrkelser, svækkelser og krigerens råb har hver sin lyd.
  - **Monstre** kalder, når de får øje på nogen, og høres ved angreb, smerte og død. Dyr og døde brummer af og til for sig selv.
  - **Kampens gang:** to trommeslag, når et monster går efter en efter mindst 12 sekunders fred, hjerteslag under 25 % liv, og en dyb klang ved ens egen død.
  - **Niveau op** er en kort fanfare. Andres høres svagere fra det sted, de står.
- **Stemmen vælges ud fra navnet (`engine/monsterVoices.ts`):** id'et og derefter modellen holdes op mod mønstre, så nye monstre i databasen får lyd uden kode. Der er 15 familier. Store monstre er dybere, kvinder lysere. En test fejler, hvis et monster i startdataene ikke rammer noget mønster.
- **Styrken (`engine/combatAudio.ts`):** filerne er lige høje. Ens egne lyde er midt i hovedet, og andres kommer fra deres plads, svagere og mere dumpe indtil 42 m. Højst 18 lyde ad gangen, og en begrænser holder toppen nede i store kampe. Indendørs er der efterklang. Gift, blødning og helbredelse over tid tikker uden lyd. Kampen har sin egen lydstyrke ("Kamp").
- **Filerne** bygges af `scripts/sounds/build_combat.py` ud fra optagelser fra ElevenLabs (6.154). Én fil pr. familie eller magiart. De fælles filer hentes, når lyden tændes, og et monsters fil, når det er inden for 45 m.
- **Kendt:** spillernes figurer har ingen stemme. Lydene er valgt ud fra målinger og spektrogrammer, ikke med øret.
- Test: `engine/combatSounds.test.ts`.

### 6.143 Orkerne: kriger, spejder og shaman

Tre figurer på Quaternius-skelettet til Jernkæbeklanen (6.142), med egne bevægelser. De fælles klip er lavet til en rank fægter med et sværd i én hånd; det passede ikke til krumbøjede orker med tohåndsvåben.

- **Modellerne (`scripts/blender/build_orcs.py -- --model orc_warrior|orc_scout|orc_shaman`)** bygges af Superhero-kroppen. Hovedet er en egen form (underbid, stødtænder, spidse ører), og udstyret er bygget oven på kroppen.
  - *Krigeren:* rød krigsmaling, skulderplade med pigge, kranie i bæltet og pladeskørt. 13.040 trekanter. Høvdingen er den samme model i 1,5 gange størrelse.
  - *Spejderen:* hanekam, sort maling over øjnene, pelskrave, pilekogger og bare fødder. 14.585 trekanter.
  - *Shamanen:* hjortekranie med gevir, hvid knoglemaling, fjer, pelskappe og skørt med tegn. 15.804 trekanter, altså lidt over budgettet på grund af pels og fjer.
  - Alle har 3 materialer. Hjælperne til læder, jern og spænder er flyttet fra `build_jailer.py` til `monster_kit.py`; Fangevogteren har samme antal trekanter som før.
- **Animationerne (`scripts/orc-animations.ts`, kør `pnpm --filter @onlinerpg/client orc-animations`)** er 26 klip, skrevet som nøglepositurer: hvor hænder, fødder, hofte, bryst og hoved er på et tidspunkt. Arme og ben regnes ud med IK for hvert billede, så fødderne bliver på jorden, og venstre hånd på skaftet eller strengen. Gang og løb tager fodarbejdet fra `Walk_Loop` og `Jog_Fwd_Loop`. Scriptet skriver for hvert klip, hvor langt en hånd er fra sit mål, og hvor meget håndleddet knækker; brug tallene, når et klip rettes.
  - *Krigeren:* hug oppefra, sving fra siden (hvert tredje slag), parade med skaftet og krigsbrøl, når den dukker op.
  - *Spejderen:* sniger sig, skyder med buen, slår fra sig med kløerne, når den er trængt, dukker sig i stedet for at parere.
  - *Shamanen:* støtter sig til staven, kaster, og maner ånder, når den dukker op.
  - Alle: hvile, gang, løb, ramt og død (synker på knæ og falder forover). Slagene rammer efter ca. 0,3 s, fordi serveren melder angrebet, når skaden falder.
- **I klienten:** `src/engine/orcRig.ts` siger, hvilket klip hver bevægelse og hvert angreb bruger, og `CharacterView` henter `orc_animations.glb` (0,5 MB) i stedet for de fælles klip. Staven holdes 15° vippet i hånden mod 50° hos andre; klippene er lavet til netop den vinkel.
- **I de andre stile** vises de som KayKits skeletter. Stemmen er bjørnens (6.142).
- **Kendt:** buens streng og pil er en del af bue-modellen, så strengen trækkes ikke, og pilen bliver på buen.
- Test: `src/engine/orcRig.test.ts`.

### 6.147 Granernes form, gamle træer og gammel skov

Rasmus syntes, at granerne ikke havde den rigtige form, og at træerne lignede hinanden for meget i størrelse. Det gælder fraktaltræerne (6.107 og 6.124) i Dalen og Lindevang.

- **Granen (`spruce` i `fractalTree.ts`):** før stak stive grene lige ud, bunden var bred som et skørt, og toppen var en tyk busk. Nu sidder grenene i 27 kranse. De nederste hænger og retter spidsen op, de øverste peger skråt opad, og toppen er et smalt skud. Kronen er godt 0,4 gange så bred, som træet er højt, og hvert frø har sin egen bredde. Kvistkortene ligger som et tag, der falder til begge sider og følger grenens bue, med et gardin af kviste under. Kortet begynder bag stammen, ellers ses den hele vejen op.
- **Gamle træer (`old` på træet i layoutet):** hver art har to former mere (`OLD_TREE_SHAPES`) med tykkere stamme og grovere grene. Bladkort og barkmønster er mindre, fordi formen vises i 2-3 gange størrelse. I Dalen bliver en gammel eg, bøg, gran eller fyr ca. 21-36 m høj, og egens stamme er op til ca. 3 m tyk. Stammen går dybere i jorden, så foden ikke svæver på en skrænt.
- **Gammel skov (`valleyForestAge` i `valley.ts`):** pletter i skoven, hvor der står længere mellem træerne, hvert femte er gammelt, og mange af de andre er unge. Ellers er ca. hvert 70. træ gammelt, også ude på engene. De gamle holder afstand til veje, vand, byggeri og stejle skrænter. I Lindevang står der 19, et stykke fra landsbyen.
- **Størrelse:** almindelige træer i Dalen spænder nu over ca. 0,7-2,45 i skala (før 1,25-2,8), og i Lindevang 0,6-1,55 (før 0,8-1,5).
- **Kollision (`trunkRadius` i `layout.ts`):** den samme radius bruges af fysikken, monstrenes stifinding og jordens dække. En test holder den op mod den stamme, man ser. Et gammelt træ må ikke stå oven i et dyrs plads; frøet i `valleyTile` er valgt efter det, og `wildlife.test.ts` fejler, hvis det sker.
- **Ydelse:** en gammel form koster højst det samme antal trekanter som en almindelig, men den beholder detaljerne 1,4 gange længere væk (`OLD_DETAIL`).
- **Se det:** gammel skov `?zone=valley&at=1208,410&view=22,2,40`, graner `?zone=valley&at=-1181,1562&view=42,5,250` (vælg den realistiske stil, evt. `&date=16-7-1&time=11`).
- **Ikke ændret:** Frostplateauets graner (fra Blender).

### 6.148 Slidte våben: normalmaps, støj og bagning

Våbnene så kunstige ud, fordi hver del kun havde én farve og én ruhed: et øksehoved var en flad plade, der spejlede himlen og blev næsten hvid. Nu har alle 38 genstande fra 6.30 slid, snavs og relief, bagt til teksturer.

- **Overfladerne** er procedurale materialer i `scripts/blender/item_wear.py` (stål, slebet æg, jern, rust, messing, træ, brædder, maling, læder, remme, knogle, pels, stof, papir og glød). Støj i flere størrelser giver pletter, årer, hamrede buler og ridser. Bevel-knuden finder de fremspringende kanter, hvor metallet er blankt og malingen skallet af, og AO-knuden finder krogene, hvor snavs, rust og ir samler sig. Relieffet er i rigtige millimeter. Frøet kommer af genstandens navn, så to våben aldrig har de samme pletter.
- **Bagningen** giver ét materiale pr. genstand: farve, normalmap og ORM (skygge, ruhed, metal), og et lyskort til dem, der gløder. Hver genstand er derfor ét draw call i stedet for op til syv. Store genstande får 1024 px, små 512 px. Lange våben deles på tværs for hver 45 cm før udpakningen; ellers bestemmer lansens længde, hvor få pixels den får på tværs.
- **Formerne** er også rettet: øksehoveder er et buet gitter med horn, skæg, øje om skaftet og en slebet stribe med hak, og klinger har slebne ægge, hulkehl i selve formen og hak. Skjoldenes brædder er fuger i relieffet i stedet for pålagte lister.
- **Størrelse:** ca. 100-400 KB pr. genstand i spillet, og de hentes først, når nogen bærer dem. ORM-kortet pakkes i højst 512 px for at spare grafikhukommelse.
- **Kørsel:** som i 6.30. Bagningen bruger grafikkortet, hvis der er et, og tager 15-60 sekunder pr. genstand; `--only a,b` bager kun nogle, flere kørsler kan køre samtidig, `--cpu` bruger processoren, `--render F` gemmer et billede af hver, og `--kun-blend` gemmer kun `items.blend`.
- **Kendt:** ikonerne i tasken tegnes stadig af KayKit-modellerne (undtagen faklen).

### 6.150 Udstyr i hænderne går uden om kroppen

De fælles animationer kender hverken våbnets længde eller skjoldets bredde. Målt på figurens egne trekanter skar skjoldet altid 3-4 cm ind i underarmen, våbnet gik op til 7 cm gennem hovedet, når man løb, og skjoldet op til 12 cm gennem brystet i et slag.

- **Vagten** (`src/engine/gripGuard.ts`) kører efter animationen i hvert billede. Kroppen beskrives pr. knogle med afstanden fra aksen til huden hele vejen rundt, regnet ud af figurens egne trekanter, så den passer til rustning, skeletter og begge køn. Er genstanden inde i kroppen, drejes håndleddet, eller hånden flyttes med skulder og albue. Rettelsen huskes og slippes blødt igen. Den tages af før næste billede, fordi mixeren ikke skriver knogler, hvis klip står stille; ellers ville rettelsen vokse.
- **Skjolde og bøger** er spændt på armen: håndleddet er lige, og skjoldet sidder lidt ude og hælder væk fra underarmen. De skubbes altid fremad, aldrig skiftevis for bryst og ben. Skjoldarmen følger ikke med i sværdslagene, som ellers fører den tværs over kroppen.
- **Bue og armbrøst:** buen er drejet, så strengen går forbi underarmen, og armbrøstens skæfte ligger oven på den. Grebene står i `settleGrip`, som laboratoriet også bruger.
- **Pris:** ca. 0,07 ms pr. figur med våben, 1-2 ms i enkelte billeder af et slag, hvor der næsten ikke er plads.
- **Måling:** `src/human/clipcheck.ts` måler med viklingstal på de skinnede trekanter, altså uafhængigt af vagtens egen model af kroppen. Kør under `pnpm dev` i konsollen på `/menneskelab.html` (realistisk stil): `const c = await import("/src/human/clipcheck.ts"); await c.checkAll()`. `raw: true` slår vagten fra, og `c.sheet(...)` tegner et ark med billeder.
- **Kendt:** i de hurtigste slag strejfer udstyret stadig kroppen i et billede eller to, mest med sværd og skjold sammen. Løst stof (vide ærmer og kapper) regnes ikke som krop. Orkerne er ikke med, fordi deres klip holder skaftet med begge hænder; krigerens økse og spejderens bue skærer stadig ind i dem. Tårnskjoldet ligger på siden, når armen hænger, fordi det følger underarmen.

### 6.154 Lydeffekter fra ElevenLabs

Alle lydeffekter er lavet om: våben, træffere, magi, 15 monsterstemmer, natur, fodtrin og vejr. De gamle var CC0-klip og formler. Hvornår noget høres (6.134 og 6.138) er uændret. Musikken er ikke med.

- **Nye lyde laves med ElevenLabs** (MCP, `creative_generate_in_flow` med `eleven_text_to_sound_v3`, `prompt_influence` 0,5). Bed om "single", "dry" og "no music", og om 2-4 udgaver. En optagelse koster ca. 1,7 credits pr. sekund; hele omgangen på 448 optagelser kostede ca. 4.500.
- **Scripterne** (`build_sounds.py`, `build_combat.py`) fjerner stilheden før anslaget, dæmper sus, skiller flere råb i samme optagelse ad, gør flader til sømløse løkker og giver alt samme oplevede styrke. Dårlige optagelser er valgt fra ved deres nummer.
- **Vejret (`engine/weatherAudio.ts`)** var støj gennem filtre. Nu er regn, skylregn, vind, snestorm, flod og løv løkker, og torden, møllens dunk og tøbruddets dryp er enkelte lyde. Styrken følger de samme regler som før og er lagt efter de gamle lyde med A-vægt. Løkkerne deler afspiller med naturens (`engine/loops.ts`) og hentes, når de skal høres.
- **Døre og krigstrommer** (6.155 og 6.142) er også filer nu og ikke formler. De ligger blandt kaldene i `build_sounds.py`.
- **Vilkår:** de rå optagelser må ikke lægges i det offentlige repo. Se `packages/client/art/sounds/KILDER.md`.
- **Kendt:** valgt ud fra spektrogrammer og målinger, ikke med øret. Er en lyd forkert, så skift optagelsens nummer i scriptet, eller lav en ny.

### 6.202 Ravneskovens lyde

Fjenderne fra 6.200 og 6.201 lånte stemmer, og havet lød som en å. Nu har de deres egne, lavet på samme måde som i 6.154 (41 optagelser).

- **Tre nye stemmer:** kæmpekrabberne klaprer og skraber, skovdæmonerne knager som et træ, der giver sig, og de smittede (de gale, de månesyge, de halvt forvandlede og de næsten ulve) fniser og hyler. Alle tre høres også, når ingen kæmper, så man kan høre en gal i mørket, før man ser ham. Et slag på en krabbe eller en dæmon knækker som knogle, for der er hverken kød eller metal at ramme.
- **Forvandlingen** har sit eget skrig i fire udgaver (`CombatSounds.turned`). Det høres kun, når et menneske bliver til ulv, ikke på vejen tilbage.
- **Brændingen** er en løkke på 28 sekunder (`PlaceSounds.surf`). Den er fuld ved vandkanten, væk 120 meter inde i landet og kraftigere i blæst. Åens brus dæmpes tilsvarende ved havet.
- **Kendt:** valgt ud fra målinger, ikke med øret, som i 6.154. Styrkerne er ikke hørt i spillet.

Test: `combatSounds.test.ts`.

### 6.162 Menneskelige fjender er forskellige personer

Kragebanden, landstrygerne, lejesvendene og de glemte fanger var alle den samme mand eller den samme kvinde. Nu er hver af dem sin egen person med krop, ansigt, hår, skæg, hudfarve, alder og tøj, bygget af den samme figurbygger som spillernes (6.137).

- **Frøet er monstrets id og art.** Alle klienter regner den samme person ud, så serveren sender ikke mere end før, og der er ingen migration. Et monster, der fødes igen, får et nyt id og er derfor en ny person.
- **Klassen (`CLASS_BUILD` i `shared/src/combat/foePeople.ts`):** barbarer er højest, bredest og 80 % mænd. Riddere er brede og 70 % mænd. Landevejsrøvere er små og lette, halvt af hver. Magikere er spinkle og ældre, 40 % mænd. Præster er lave og lidt runde, 35 % mænd. Højden spredes mindre end hos byens folk, så klassen kan ses. Fanger har ingen klasse og er udmagrede.
- **Navnet går forud:** Landstryger er altid en mand og Landstrygerske altid en kvinde. Krage-Per, Røde Rikke, Enøjede Esge og Falskmøntner Gjord har et fast udseende. Stemmen følger kønnet.
- **Kun udseendet:** liv, skade og rækkevidde er uændret.
- **Tøjet (`client/src/foeLooks.ts`)** følger klasse og bande (Kragerne går i sort, gråt og mørkebrunt) og er kun stof og læder. Brynjer og hjelme ses kun på den, der bærer dem på serveren, for det, man ser, er det, der kan falde.
- **Bevægelser:** de bruger nu også figurernes egne klip til bue, armbrøst og formularer.
- **Ydelse:** en lejr bygges én figur ad gangen med 0,2 sekunders pause. Figurbyggeren er gjort ca. 15 % hurtigere uden at ændre resultatet. En figur er 17.000-51.000 trekanter.
- **Ikke med:** vampyrer, alfer, orker, gobliner og døde har stadig deres egne faste modeller. I de andre grafikstile vises menneskene som deres klasses figur, som før.
- Test: `foePeople.test.ts` og `foeLooks.test.ts`.

### 6.164 Goblinerne efter klasse

Alle gobliner var den samme figur med forskellige våben, så man kunne ikke se på afstand, om det var en skytte eller en heks. Nu har hver klasse sin egen model, bygget oven på den almindelige goblin med samme hoved, næse, ører og skelet. Klassen skal kunne kendes på silhuetten: gryden, hanekammen, hætten, den spidse hat og lysekronen.

- **Ridder:** suppegryde som hjelm, rusten brystplade, ringbrynje og et våbenskjold i stof. Tolderne, Toldmester Skilling og Humbaikrigeren.
- **Barbar:** større arme og bryst, rød hanekam, krigsmaling, skulderpels og stødtænder. Knogleknuseren, Goblinrøveren, Snotgab og Barnas Guldtand.
- **Skygge:** slank, med hætte, prikket halstørklæde for munden og kasteknive på remmen. Lureren, Goblinskytten, Humbaispejderen og Pik.
- **Magiker og præst:** lilla kåbe med stjerner og eliksirer, eller lys kutte med stola, bedekæde og tændte lys i kronen. Barnas' hekse er en af de to ud fra deres id, fordi de både forbander og heler. Humbais seere og Zirka er præster.
- **Uden klasse:** nattens almindelige goblin beholder den gamle model.

**Fraktionen** ses på farven og tegnet: Barnas har rødt stof med en åben hånd, Humbai har askeblå hud og indigo med et lukket øje. Humbai har kun ridder, skygge og præst, fordi de ikke har andre i spillet.

**Kun udseendet:** `shared/src/combat/goblinLooks.ts` vælger modellen ud fra arten og monstrets id, så alle ser det samme, serveren sender ikke mere, og der er ingen migration. En ny goblin, der ikke står på listen (fx spilmesterens), får klasse efter sit våben. I de andre grafikstile bruges KayKit-skeletterne som før.

**Bygning:** `build_goblins.py -- --model goblin_<klasse>` eller `goblin_humbai_<klasse>`, med `--export`. Klassernes form, tøj og farver står i `goblin_classes.py`. Hver er 13.600-14.100 trekanter og fylder 520-625 KB pakket; jernet har sit eget blanke materiale. Værktøjet bruger nu Blenders egen OpenVDB, når skimage mangler, så det kører uden ekstra installation.

Kendt begrænsning: de lange kåber følger benene stramt i løb, fordi skelettet ikke har knogler til stof. Test: `goblinLooks.test.ts`.

### 6.179 Jævnere billeder: lys i begge lag, klare shadere og arbejde i bidder

Spillet hakkede, når man bevægede sig. Målt i Dalen i 2560×1440 (RTX 2060, Ryzen 5 3600) var der fire årsager, som ikke kan ses på det gennemsnitlige antal billeder i sekundet.

- **Lys i begge lag.** Billedet tegnes i to omgange: scenen og det ovenpå (navneskilte, glød). Lysene fandtes kun i den første, så three.js så lyset skifte to gange pr. billede og regnede alle belyste materialers shader ud igen. Alle lys laves derfor med `lightBothLayers` (`paintStyles.ts`); et nyt lys uden den bringer problemet tilbage. Den anden omgang regner heller ikke matrixerne ud igen, og gennemsigtige tosidede flader tegnes i én omgang (`forceSinglePass`). På samme sted i Floddal gik processortiden fra 47 til 35 ms og billedet fra 50 til 39 ms.
- **Shadere gøres klar på forhånd** (`warmup.ts`). Før blev de oversat, første gang noget kom til syne, og billedet stod stille i op til 2,7 sekunder. Nu oversættes alt i zonen under indlæsningsskærmen, mens driveren arbejder ved siden af, og en ny figur sættes først ind, når dens shadere er klar. Ting, der først laves senere, skal have en prøve i `samples()` eller `keepWarm`. Klingens spor deler ét materiale. I udviklingsudgaven spørges der stadig efter fejl i shaderne, så der er stoppene større end i den byggede.
- **Figurer klædes på i bidder** (`slices.ts`): én figur ad gangen og højst omkring ét stykke tøj pr. billede (op til 18 ms for de største), og figuren skifter tøj i ét hug til sidst. Før stod billedet stille i 70-120 ms pr. figur.
- **Græsset sås i bidder** på 1,5 ms pr. billede i stedet for et helt felt (7-14 ms) ad gangen.

Tilbage er, at Floddal stadig er tung for processoren på grund af figurernes mange dele, og at ambient occlusion tager omkring 8 ms af grafikkortet i skoven. Skyggernes dybdeshadere er små og oversættes stadig, første gang de bruges. Test: `slices.test.ts`, `warmup.test.ts`.

### 6.180 Lettere figurer på afstand

Et menneske har op mod 20 dele, der tegnes hver for sig, og en gang til i skyggekortet. Derfor var et torv med 50 figurer det dyreste i Dalen. Reglerne står i `figureLod.ts` og gælder alle figurer, også folk og monstre.

- **Uden for billedet tegnes figuren ikke.** Før blev alle bløde dele tegnet, også bag kameraet, fordi deres rigtige grænse skifter med hver bevægelse. Nu har hver figur en rund grænse med god plads: på torvet nåede ingen del længere ud end 36 % af den. Figuren kan stadig kaste skygge ind i billedet.
- **Skygger** kastes kun af figurer inden for 20 m fra kameraet. De slukkes først ved 22 m, så de ikke blinker. Store figurers grænse vokser med højden.
- **Bevægelser** regnes højst 20 gange i sekundet ud over 30 m og 12 gange ud over 60 m, i samme fart som før. Figurens sted flyttes stadig i hvert billede.

Samme sted på torvet i Floddal (52-56 figurer, 2560×1440, målt i tre retninger) faldt antallet af tegnekald fra 2000-2300 til 700-900, og billedet gik fra 33-39 til 17-22 ms. Næsten hele gevinsten kommer af det første punkt. Test: `figureLod.test.ts`.

### 6.181 Synsafstand

Boksen øverst til højre har et valg af synsafstand under Kvalitet. Tallene står i `viewDistance.ts`, valget gemmes i browseren og skifter med det samme. Kun Dalen følger det; i de andre zoner lukker tågen før 200 m.

| Valg | Landskab | Detaljerede træer | Monstre og spillere | NPC'er | Byens folk |
|---|---|---|---|---|---|
| Lang (som før) | 3600 m | 112 m | 180 m | 80 m | 75 m |
| Mellem | 800 m | 80 m | 120 m | 65 m | 55 m |
| Kort | 250 m | 56 m | 80 m | 50 m | 40 m |

- **Tågen** lukker lidt før landskabet hører op, så kanten fader ud i horisonten. Himlens kuppel skaleres, så den altid er inden for det, der tegnes.
- **Figurer** ses altid mindst halvanden gang så langt, som nogen evne rækker (`viewDistance.test.ts`).
- **Målt** ved 2560×1440 på Høj, Lang mod Kort på grafikkortet: tæt skov 20-25 mod 17-18 ms, torvet i Floddal 22-24 mod 17-18 ms, engen ved floden 18 mod 15 ms. Maskinen lavede også andet imens, så tallene er omtrentlige; Mellem gav ingen sikker gevinst i skoven.
- **Nøgne kviste i korn:** ved Kort står billederne af træerne tættere på, og så blev det tydeligt, at kantudjævningen kun har 2 eller 4 trin: kvistenes jævne dis blev til flade klatter. `TWIG_GRAIN_GLSL` (`season.ts`) fordeler dækningen i et korn på størrelse med en pixel, som følger træet. Det gælder både billederne og de rigtige træer.

### 6.190 Munkene i krypten under klosteret

De første af kryptens (6.189) egne monstre. Fælles for dem er, at ansigtet, munden eller navnet mangler. Alle fem bygges af `scripts/blender/build_monks.py -- --model <model>` på det fælles skelet og bindes med `bind_and_export.py` uden `--rebind`.

| Model | Bruges af | Kendetegn |
|---|---|---|
| `monk_brother` | Lydløs lægbroder | Brun kutte, tonsur, hvide øjne, syet mund og en blyplade om halsen, hvor navnet er kradset ud |
| `monk_chained` | Lænket broder | Laset kutte uden skulderklæde, jernkrave, kæder om livet og løse lænker fra håndleddene |
| `monk_whisper` | Navnløs hvisken | Tom hætte, grå laser og ingen fødder under kutten |
| `monk_scribe` | Skriverånd | Blæk løber ud af den tomme hætte, sorte hænder, beskrevet kutte med løse blade |
| `monk_last_scribe` | Den sidste skriver (1,4 gange større) | Som skriverånden, men svøbt i 120 blade fra navnebogen og med en krave af dem |

- **Kutten er en formel:** `Habit.point(vinkel, højde)` giver fladen, og skulderklæde, reb, kæder, blade og blæk lægges uden på den. Stoffet males i Python (vævning, mug, slid, skrift), og skyggen ligger i farvekanalen.
- **Mål:** 9.000-14.300 trekanter, 2 materialer og 440-560 KB pr. model. Rig-testen består for alle fem.
- **Uden Blender:** scriptet kører med pip-pakken `bpy`. `monster_base.blend` er ikke i git; mangler den, bruges skelettet og skabelonkroppen fra `human_male.blend`, som er de samme.
- **Migration 49** giver munkene de nye modeller i databaser, hvor krypten allerede er lagt ind med de lånte.

Set på billeder i stilstand, løb, hug, kast og fald, men ikke i spillet. De øvrige fjender i krypten låner stadig modeller.

### 6.192 Ligene i krypten under klosteret

Den næste krop efter munkene (6.190). De tre er døde, hvis navne er glemt, og derfor mangler de alle ansigtet, hver på sin måde. Alle bygges af `build_corpses.py` ud fra grundkroppen og holder sig under 15.000 trekanter med to materialer.

| Model | Fjende | Kendetegn | Trekanter |
|---|---|---|---|
| `corpse_nameless` | Navnløs død | Svøbt i ligklæde og bind, også om hovedet; stoffet er suget ind i den åbne mund, og der er et reb om halsen | 11.400 |
| `corpse_gatherer` | Bensamler | Udtæret og foroverbøjet med lange fingre og kløer. Huden er groet hen over øjne og mund. Kurven på ryggen er fuld af knogler og kranier | 12.100 |
| `corpse_called` | De kaldte | Halvt ler, halvt grå hud, med tomme øjenhuler, åben mund og rødder om arme, ben og krop | 9.500 |

- **Hovedet** er en flade for sig, skåret fra i halsen langs et lige plan. Mundens inderside fjernes, øjenhullerne lukkes, og ansigtet glattes; først derefter trykkes huler og mund ind igen. Lig med hud bruger stadig kroppens egen teksturudfoldning, fordi en udfoldning rundt om hovedet lægger hage og hals oven i hinanden.
- **Ligklædet** er en glattet skal uden på overkroppen, og huden under det er fjernet, så den ikke stikker igennem. Bindene måles kun mod den kropsdel, de sidder om, så et bind om det ene lår ikke rammer det andet.
- **Kurven** følger brystryggen, så den vipper med, når Bensamleren løber og slår.
- **De kaldte** kommer op til ti ad gangen og har derfor færrest trekanter.
- Migration 50 skifter modellen i databasen, men kun hvor den lånte stadig står.

Set i bevægelse uden for spillet (stå, løbe, slå, kaste og dø). Kampen, farten og lyset i krypten er ikke prøvet i klienten.

### 6.193 Kongen uden navn og hans hird

To døde krigere, tørret ind over knoglerne, til kryptens sidste to rum. Begge bygges af `build_warriors.py` ud fra grundkroppen med tre materialer (hud, stof, metal).

| Model | Fjende | Kendetegn | Trekanter |
|---|---|---|---|
| `warrior_hird` | Kongens hirdmand | Rusten brynje, hjelm med bronzemaske om øjnene og brynjekrave, flettet skæg, armskinner, benviklinger og laset kappe; koldt, blåt skær i øjnene | 12.000 |
| `warrior_king` | Kongen uden navn | Krone med knækkede takker, dødsmaske af guld, hvor munden er hugget væk, hvidt hår og skæg, pelskrave, skulderplader, rød kappe og en navneplade uden navn | 14.800 |

- **Hjelm, krone, maske og hår** lægges uden på hovedet efter samme formel (`Skull`), så de passer sammen og kan flyttes i samme mål. Øjenhullerne og maskens omrids er klippet i teksturen.
- **Brynjen** er en glattet skal af kroppen selv med kroppens egne vægte. Huden under den er fjernet. Ringene er malet i farve og normalkort.
- **Kappen** følger ryggen og bækkenet, ikke benene, og falder frit fra det yderste punkt på ryggen.
- **Våbnene** er løse genstande fra fjendens udstyr. Hjelme fra udstyret vises ikke på monstre i den realistiske stil, så de støder ikke sammen med modellens egen hjelm og krone.
- `thin`, `warp`, `wrap`, `limb_tree` og `cut_level` er flyttet til `monster_kit.py`; kroppens form sættes i `SHAPE`.
- Migration 51 skifter modellen i databasen, men kun hvor den lånte stadig står.

Set i bevægelse uden for spillet, dog uden våben i hånden. Kampen, farten og lyset i krypten er ikke prøvet i klienten.

### 6.194 Den lyttende, Benskriveren og Kældermesteren

De sidste tre fjender i krypten, der lånte modeller. Ingen af dem har et ansigt, og hver har fået noget andet i stedet. Alle bygges af `build_keepers.py` med to materialer.

| Model | Fjende | Kendetegn | Trekanter |
|---|---|---|---|
| `keeper_listener` | Den lyttende | Groet sammen med væggen: stenhud, murblokke på ryg og skuldre, drypsten fra armene. Hovedet er en glat sten med ører overalt | 9.100 |
| `keeper_bones` | Benskriveren | Kraniet er ridset til med navne og dyppet i blæk. Krave af knogler i vifte, ribben uden på huden, sorte hænder og en kjortel af beskrevet pergament | 11.200 |
| `keeper_cellar` | Kældermesteren | Opsvulmet og farvet af vin, med en tønde over hovedet, hvor hanen sidder i mundens sted. Læderforklæde, nøgler og en lille tønde på ryggen | 9.800 |

- **Ørerne** er kroppens eget øre, kopieret rundt på overfladen. De deler plads i teksturen, så de koster kun trekanter.
- **Kroppens eget hoved** er skåret af under sten, kranie og tønde, og halsen er lukket, så man ikke kan se ned i den ovenfra.
- **Skriften** er tilfældige streger i ord og linjer (`writing`), ikke rigtige tegn.
- **Forklædet** falder fra mavens yderste punkt og følger lårene under bæltet.
- `Skull`, `sockets`, `skirt` og `sleeve` er flyttet fra krigerne til `monster_kit.py`.
- Migration 52 skifter modellen i databasen, men kun hvor den lånte stadig står.

Set i bevægelse uden for spillet, uden våben i hånden. Kampen, farten og lyset i krypten er ikke prøvet i klienten.
