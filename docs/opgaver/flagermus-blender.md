# Opgave til den lokale session: flagermusen (realistisk stil, ny grundmodel)

Du kører på udviklerens Windows-maskine med Blender 5.3 og Blender MCP. Læs `packages/client/CLAUDE.md` (Blender-arbejdsgangen) og `docs/design/05-verden-og-indhold.md` afsnit 6.70 (hoffet) først. Kør `git pull` før du begynder, og arbejd på grenen `claude/eloquent-euler-bobqzm`.

## Hvorfor det her er anderledes end de andre monstre

Alle andre monstre sidder på Quaternius' menneskeskelet og låner de 31 animationer i `public/models/realistic/animations.glb`. En flagermus har ingen arme og ben at gå på, men to store vinger, så **den kan ikke bruge det skelet.** Den får i stedet:

- en **ny grundmodel** med sit eget lille skelet (`art/monsters/bat_base.blend`), som også kan blive grundlag for fremtidige flyvende væsner (fx en fugl eller en drage), og
- **sine egne animationer, indbygget i selve `bat.glb`** (ingen deling med `animations.glb`).

`check-monster-rig` og `bind_and_export.py` gælder derfor **ikke** for flagermusen; de er lavet til Quaternius-skelettet. Du eksporterer selv glb-filen fra dit eget script.

## Hvem bruger modellen

- `bat` (Blodflagermus, niveau 14, `scale` 0,55) og `giant_bat` (Vampyrflagermus, niveau 16, `scale` 1,1) bruger begge `model: "bat"`, altså **samme model i to størrelser**. Byg den derfor, så den ser godt ud både lille og stor: grundstørrelsen er **vingefang ca. 1,6 m** (så Blodflagermusen er ca. 0,9 m og Vampyrflagermusen ca. 1,8 m i spillet).
- De angriber i nærkamp (`attackRange` 2,2 og 2,6) med bid og klør, suger blod (`leech`) og kan give blødning. De vogter Vestibulen og Nordgangen i slottet, ofte tre-fire ad gangen.
- I de andre stile bruger klienten i dag skeletlakajen som stedfortræder (`KAYKIT_MONSTER_STAND_IN` i `src/engine/assets.ts`). Du ændrer ikke de andre stile.

## Udseende

Realistisk, uhyggelig vampyrflagermus (ikke tegneserie):

- **Krop:** lille, tæt behåret krop (ca. 0,35 m lang), kort hals, stort hoved med store, spidse ører, fladtrykt, rynket snude (som en spydnæse-flagermus), åben mund med to tydelige hugtænder, små røde øjne (eget emissivt materiale, kun øjnene).
- **Vinger:** to store, tynde flyvehuder spændt mellem en lang overarm, underarm og fire lange fingre og ned til kroppen og benene. Huden er halvgennemsigtigt mørk, med synlige årer og lidt flossede kanter. Vingerne **skal kunne foldes og bredes ud** (se animationer). Giv huden en lille tykkelse eller dobbelt-sidet materiale, så den ses fra begge sider uden at flimre.
- **Ben og klør:** små bagben med klør, og tommelfingeren er en lille krog på hver vinge (må gerne være en knogle).
- **Pels:** mørkegrå til sortbrun, lysere på maven. Blodpletter ved snuden.
- **Silhuet:** den skal kunne kendes fra 15-20 m: de udbredte vinger med tydelige fingerled og de spidse ører giver omridset.

## Grundmodellen: skelet og skala

- Byg et **lille eget skelet** (`Armature`, ca. 30-40 knogler), gem som `art/monsters/bat_base.blend` med en kropsskabelon, og lav `bat.blend` ud fra den. Foreslået opbygning (navne som vist, så klienten og testen kan finde dem):
  - `root` (ved jorden under kroppen), `body` (kroppen, barn af `root`), `spine` (1-2 led), `neck`, `head`, `jaw`, `ear_l`, `ear_r`.
  - Pr. vinge (`_l`, `_r`): `shoulder`, `upperarm`, `forearm`, `hand`, `thumb`, fire fingre `finger1..4` med 2-3 led hver (fingrene bærer flyvehuden), og evt. et par ekstra knogler i huden (`membrane_*`) for at lave bølgerne i huden i animationen.
  - `leg_l`, `leg_r`, `foot_l`, `foot_r`, og en kort `tail`/`uropatagium`-knogle for halehuden.
- **Placering og skala:** modellens oprindelse (`root`) står på jorden. Selve kroppen **svæver ca. 1,2 m over jorden** (i grundstørrelsen; flagermusen flyver, den står ikke), så spillets kamera, valg-cylinder og kamp virker som for de andre. Front mod -Y, ca. 1,6 m vingefang, ca. 4.000-6.000 trekanter (den er lille og kommer i flokke på fire), **3 materialer** (`Flagermus_Pels`, `Flagermus_Hud` til vingehuderne, `Flagermus_Oejne`), teksturer højst 1024 px, CC0-kilder (Poly Haven) eller selvbygget.
- Ingen Edit Mode-tricks efter bindingen: ingen omdøbte, slettede eller nye knogler, ingen Apply af skala/drejning på skelettet. Klip er bundet efter knoglenavn.

## Animationer (flaksen med vingerne)

Alle klip er **indbygget i `bat.glb`** (ét Action pr. klip; eksportér alle Actions, og sørg for at Actions har fake user, så de ikke fjernes). De skal hedde **præcis** sådan (spillet slår dem op efter navn):

| Klip | Hvad | Løkke |
|---|---|---|
| `Hover` | Hviletilstand og stillestående: roligt, men tydeligt vingeslag på stedet (ca. 2 slag i sekundet), kroppen vipper let op og ned, hovedet kigger rundt | ja, ca. 1,0-1,2 s |
| `Fly` | Fremad (bruges til både gang, løb og sidelæns bevægelse): hurtigere, kraftigere vingeslag (ca. 3-4 slag/s), kroppen hælder let fremad, benene trukket ind | ja, ca. 0,6-0,8 s |
| `Attack` | Et styrt og bid: vingerne trækkes op, kroppen dykker fremad mod -Y, kæben åbner og bider, krogene (bagbenene) rækker frem, og så tilbage | nej, ca. 0,8 s |
| `Hit` | Et kast: kroppen vippes bagud, vingerne klapper sammen et øjeblik | nej, ca. 0,4 s |
| `Death` | Vingerne klapper sammen, kroppen falder ned til jorden (kroppens højde går til ca. 0,15 m) og lander med foldede vinger og strakt hoved; slutter i en stabil, liggende positur | nej, ca. 1,2 s |

Tips: giv vingeslaget en realistisk bevægelse: nedslag med strakte fingre (huden spændt), opslag med bøjede fingre og foldet hud (hånden trækkes ind mod kroppen), med lidt forsinkelse ud mod fingerspidserne og en blød bølge i huden. Hold animationerne **uden roterende rod-bevægelse** (klienten flytter figuren; klippene må ikke selv bevæge kroppen fremad). Lidt lodret bevægelse af `body` er fint og ønsket.

## Fremgangsmåde

Arbejd i faser, tag et skærmbillede efter hver fase, og få brugerens OK, før du går videre.

1. **Fase 1, grov form og skelet.** `scripts/blender/build_bat_base.py` (skriver `bat_base.blend`): skelettet og en grov krop og vinger som klodser, bundet. Skærmbilleder af fra siden, forfra og ovenfra, i spændt og foldet vinge.
2. **Fase 2, flaksen.** `scripts/blender/animate_bat.py` (eller i samme script): de fem klip. Skærmbilleder af flere billeder i hvert klip (nedslag, midt, opslag). Spil dem i Blender, og få OK på, at flaksen ser rigtig ud.
3. **Fase 3, detaljer og materialer.** `scripts/blender/build_bat.py`: pels, hoved med ører og hugtænder, vingehud med årer, tekstur og de tre materialer.
4. **Fase 4, eksportér.** Eksportér `art/monsters/bat.glb` **med skelet, vægte og alle fem klip** (i Blender: glTF Binary, "Animation: Actions", "Group by NLA track" fra, "Optimize" fra, samplet). Test, at glb'en indeholder præcis de fem klip og alle knogler (en lille Node-test eller `gltf-transform inspect`).

Alt skal være scripts (aldrig rettelser i hånden i de skrevne filer), som de andre modeller.

## Skyens del (færdig; rør den ikke)

Klienten kender kun skeletter, der bruger Quaternius' klip. Skyen laver en ny rig `BAT` i `src/engine/CharacterView.ts` og læsning af klippene fra selve `bat.glb`, svæveudsving og afstemning af valg-cylinder og navneskilt. **Klientdelen er nu pushet (6.75 i `docs/design/07-grafik-og-blender.md`; `BAT`-riggen i `CharacterView.ts`), så du må gerne pakke `bat.glb` med `pnpm --filter @onlinerpg/client realistic-monsters`** og se den i spillet. Klientdelen er ikke prøvet mod en rigtig model endnu: ser noget forkert ud (højde, hitbox, klip der ikke afspilles), så skriv det i afleveringen, så skyen retter det. Det er ikke farligt at have `art/monsters/bat.glb` liggende; pakkeskriptet tager kun de filer, der ligger der, når det køres.

## Rammer

- **CC0 og gratis:** teksturer fra Poly Haven, former selvbygget. Ingen betalte ressourcer og ingen Sketchfab, Hyper3D, Hunyuan, Tripo, Meshy eller Uthana (heller ikke til animation).
- **Kun den realistiske stil** ændres.
- **Skyen rører ikke** `art/monsters/bat*`, `build_bat*.py`, `animate_bat.py` eller de pakkede filer, så I redigerer ikke de samme filer.

## Aflevering

Commit `bat_base.blend`, `bat.blend`, `bat.glb`, de nye scripts og en note i `docs/design/07-grafik-og-blender.md` (nyt afsnit, næste ledige nummer står i `docs/DESIGN.md`; plus en linje i indekset). Skriv i noten de **præcise klipnavne, antal knogler, vingefang og kroppens højde over jorden**. Kør `pnpm typecheck` og `pnpm test`, og push til arbejdsgrenen. Sig til i afleveringen, at filerne ligger klar, så skyen kan bygge klientdelen og pakke.
