# Blender og modeller (klienten)

_Indlæses, når du arbejder i `packages/client`. Faste regler og kommandoer står i rodens `CLAUDE.md`._

## Blender-arbejdsgang

Blender 5.3 og Blender MCP (tilføjelsesprogram på port 9876, `uvx blender-mcp`) er installeret på udviklerens Windows-maskine. Blender skal være åben, med "Connect" trykket i fanen "MCP for Blender" (tryk N i 3D-vinduet). Blender-stien er `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`.

Arbejd i faser:
1. Grov form.
2. Detaljer og materialer.
3. Binding.
4. Eksport.

Tag et skærmbillede af Blender-vinduet efter hver fase, og få brugerens OK, før du går videre. Det, der virker, skal ende som et script i `packages/client/scripts/blender/`, så det kan gentages.

### Figurer og monstre (animeret, realistisk stil)

Alle realistiske figurer deler Quaternius' Unreal-skelet med 65 knogler (`pelvis`, `spine_01–03`, `Head`, `upperarm_l` …). De 31 animationer i `public/models/realistic/animations.glb` bindes efter knoglenavn og afspilles på det skelet. Detaljer og målinger står i `docs/design/07-grafik-og-blender.md` (afsnit 6.28).

1. **Start fra grundfilen** `art/monsters/monster_base.blend`: skelettet i A-positur med Superhero-kroppen som skabelon. Mangler den, så byg den med `scripts/blender/build_monster_base.py`; vejledningen står øverst i scriptet. Gem en kopi som `art/monsters/<model>.blend`, hvor `<model>` er monstrets `model` i `packages/shared/src/combat/monsterSeed.ts`, fx `skeleton_mage`.
2. **Rør aldrig skelettet:**
   - Ingen Edit Mode på `Armature`.
   - Ingen ny roll.
   - Ingen nye, slettede eller omdøbte knogler.
   - Ingen Apply af skelettets drejning eller skala.

   Ellers passer animationerne ikke længere.
3. **Navngiv delene**, så de bindes rigtigt:
   - `Del@knogle` (fx `Kranie@Head`, `Ribben@spine_03`) bindes stift til den knogle.
   - Andre synlige meshes bindes blødt med automatiske vægte.
   - Skjulte objekter og skabelonkroppen (`SuperHero_Male`, `Eyes`, `Eyebrows`) kommer ikke med.

   Våben modelleres ikke i hånden; de sættes på i spillet.
4. **Budget:** ca. 15.000 trekanter, 3 materialer, teksturer højst 1024 px, højde som kroppen (ca. 1,8 m), front mod -Y i Blender.
5. **Bind, eksportér, test og pak i ét hug:**
   ```
   blender -b packages/client/art/monsters/<model>.blend -P packages/client/scripts/blender/bind_and_export.py
   ```
   Via MCP kan du i stedet køre `exec(open(r"<repo>\packages\client\scripts\blender\bind_and_export.py").read())`; gem `.blend`-filen først. Scriptet gør følgende:
   - Binder delene i grundfilens A-positur.
   - Giver punkter uden vægt den nærmeste knogle.
   - Eksporterer `<model>.glb` ved siden af `.blend`-filen.
   - Kører `check-monster-rig`.
   - Kører `realistic-monsters`, hvis testen består.

   Delene bindes kun én gang; tilføj `-- --rebind` for at binde alt igen.
6. **Testen skal sige "OK: animationerne passer".**
   - "bemærk"-linjerne om fingerspidser er kun information.
   - "vender X° anderledes end i grundfilen" betyder ændret roll, eller at figuren er bundet i en anden positur.
   - "neutral_bone" betyder punkter uden vægt.
7. **Se det i spillet** med `pnpm dev` i den realistiske stil. Skeletkrigerne står i lejrene vest, syd og øst for Lindevang. Klientens kode er `hasRealisticMonster` / `instantiateRealisticMonster` i `src/engine/assets.ts` og Quaternius-riggen (`QUATERNIUS`) i `src/engine/CharacterView.ts`.
8. **Commit:**
   - `art/monsters/<model>.blend` og `.glb`
   - `public/models/realistic/monsters/`
   - `src/engine/realisticMonsters.ts` (skrives af pakkescriptet; ret den ikke i hånden)

**Status:**
- `skeleton_warrior` er lavet i hånden; kaptajnen, kongen, ridderen og benbryderen bruger den i større udgaver.
- `skeleton_mage` er bygget af scriptet `scripts/blender/build_skeleton_mage.py` (former og vægte i Python; brug det som skabelon for næste monster). Nekromanten og de to sjældne magikere bruger den.
- `skeleton_rogue` (skytten, også Dødsskytten og de sjældne skytter) og `skeleton_minion` (lakajen) er bygget af `scripts/blender/build_skeletons.py -- --model <model>`: et helt, åbent skelet med tøj. Alle skeletter er nu realistiske.
- `human_male` og `human_female` (Landstryger og Landstrygerske, level 10, tilfældig klasse ved fødslen) bygges af `scripts/blender/build_humans.py -- --model <model>` ud fra Quaternius' bønder (slidt tøj, rejsekappe og pung). Pak dem med `bind_and_export.py` uden `--rebind`. De er grundmodellerne for fremtidige mennesker. De er pakket; i de andre stile vises de som klassens KayKit-figur.
- `zombie` bygges af `scripts/blender/build_zombie.py` ud fra bonden (revet tøj, afrevet venstre underarm, blottede ribben, 3 materialer via et hudatlas; 6.68). Pak den med `bind_and_export.py` uden `--rebind`. I de andre stile vises den som skeletlakajen.
- `vampire_thrall`, `vampire_bride`, `vampire_guard`, `vampire_alchemist` og `vampire_librarian` bygges af `scripts/blender/build_vampires.py -- --model <model>` ud fra bønderne (bleg hud, glødende øjne, hugtænder, 3 materialer; 6.72). Pak dem med `bind_and_export.py` uden `--rebind`.
- `werewolf` bygges af `scripts/blender/build_werewolf.py` ud fra Superhero-kroppen (`--variant ulv`: krumbøjet, lange arme, helt pelsklædt, blodskudte øjne; `--variant forvandling`: halvt menneske; 3 materialer; 6.76). Pak den med `bind_and_export.py` uden `--rebind`.
- `progenitor` (Stamfaderen) bygges af `scripts/blender/build_progenitor.py` ud fra Superhero-kroppen (skaldet Nosferatu i laset ligklæde, 3 materialer, trævler med klippet alfa; 6.101). Pak den med `bind_and_export.py` uden `--rebind`.
- `jailer` (Fangevogteren) bygges af `scripts/blender/build_jailer.py` ud fra Superhero-kroppen (bred bøddel med hætte, forklæde og kæder, 3 materialer; 6.102). Pak den med `bind_and_export.py` uden `--rebind`. Scriptet og `build_progenitor.py` deler hjælperne i `scripts/blender/monster_kit.py`; brug dem til det næste monster.
- `bone_colossus` (Benhusets vogter) bygges af `scripts/blender/build_bone_colossus.py` på skelettet alene (kranier og knogler stift bundet, skygge i farvekanalen, 2 materialer, 20.000 trekanter efter aftale; 6.103). Pak den med `bind_and_export.py` uden `--rebind`.
- `ghoul` (Ghulen) bygges af `scripts/blender/build_ghoul.py` ud fra Superhero-kroppen (rådden ligæder, 3 materialer, 20.000 trekanter efter aftale; 6.104). Pak den med `bind_and_export.py` uden `--rebind`. Har en figur forlængede fingre, så brug `stiffen_fingers` fra `monster_kit.py`.
- `orc_warrior`, `orc_scout` og `orc_shaman` bygges af `scripts/blender/build_orcs.py -- --model <model>` ud fra Superhero-kroppen (3 materialer; 6.143). Pak dem med `bind_and_export.py` uden `--rebind`. De har egne klip i `public/models/realistic/orc_animations.glb`, skrevet af `pnpm --filter @onlinerpg/client orc-animations` (nøglepositurer og IK i `scripts/orc-animations.ts`); hvilket klip der bruges hvornår, står i `src/engine/orcRig.ts`. Brug samme script som skabelon, når en figur skal holde et våben med to hænder.
- `sewer_rat` (Kloakrotten) og `rat_king` (Rottekongen) bygges og eksporteres af `scripts/blender/build_rat.py -- --model <model> --fase 3 --export` (eget firbenet skelet med egne klip som bjørnen, 2 materialer, Rottekongen 20.000 trekanter efter aftale; 6.105) og pakkes med `realistic-monsters`. Klienten bruger riggene `RAT` og `RAT_KING`. Til det næste firbenede dyr: genbrug `place_leg` og `stride`, så poterne bliver på gulvet.
- `deer_hind`, `deer_stag`, `wolf`, `wolf_winter`, `wolf_dark`, `boar`, `boar_piglet`, `badger`, `viper`, `viper_black` og `viper_copper` bygges af `scripts/blender/build_wildlife.py -- --model <model>` på delene i `wild_kit.py` (eget skelet, pels og seks klip; 6.145) og pakkes med `realistic-monsters`. Brug `wild_kit.py` til det næste dyr. Riggene hedder `DEER`, `STAG`, `WOLF`, `BOAR`, `PIGLET` og `SNAKE`.
- `crab` og `crab_stone` bygges af `scripts/blender/build_crab.py -- --model <model> --export` (eget skelet med otte ben, sidelæns gang; rig `CRAB`, 6.201). `bat_brown` og `bat_pale` er `bat.blend` i andre farver (`recolor_bat.py`). `forest_demon` og `forest_demon_old` bygges af `build_forest_demon.py` på menneskeskelettet og bindes med `bind_and_export.py`.
- `ellepige` bygges af `scripts/blender/build_frostalves.py -- --model ellepige --fase 2` (lys kjole, krans og løst hår; støvleskafterne skæres af, så de ikke stikker ud i dansen; 6.156) og pakkes med `bind_and_export.py`.
- `goblin` og `nisse` bygges af `scripts/blender/build_goblins.py -- --model <model>` på menneskeskelettet, eksporteres med `--export` (6.145) og pakkes med `realistic-monsters`.
- `goblin_knight`, `goblin_barbarian`, `goblin_rogue`, `goblin_mage`, `goblin_priest` og Humbais `goblin_humbai_knight`, `_rogue` og `_priest` bygges af samme script med klassernes tøj fra `goblin_classes.py` (6.164). Hvilken goblin der får hvilken klasse, står i `shared/src/combat/goblinLooks.ts`.
- `frostalf_mage_male`, `frostalf_mage_female`, `frostalf_priest_male` og `frostalf_priest_female` bygges af `scripts/blender/build_frostalves.py -- --model <model> --fase 2` ud fra menneskefigurerne (slank krop, spidse ører, sølvhår, kåbe med runebånd; detaljerne laves procedurale og bages med Cycles til 3 materialer; 6.88). Bagningen tager et par minutter pr. model, også på CPU. Pak dem med `bind_and_export.py` uden `--rebind`. Dyrene vises indtil videre med midlertidige figurer (`REALISTIC_STAND_IN` i `src/engine/assets.ts`).
- `frost_spirit`, `snowstorm_spirit` og `giant_wraith` bygges af `scripts/blender/build_frost_spirits.py -- --model <model> --fase 2` (gennemsigtige ånder, intet vægtet til benene; 6.89) og pakkes med `bind_and_export.py`. `frost_wisp` bygges af samme script ud fra flagermusens skelet og eksporteres med `export_bat.py -- --model frost_wisp`. Materialer, der ender på `_Slor`, får det drivende slør i klienten (`src/engine/ghostMaterial.ts`).
- `frost_bear_white`, `frost_bear_brown` og `frost_bear_grey` bygges og eksporteres af `scripts/blender/build_bear.py -- --fase 3 --export` (eget firbenet skelet med egne klip, 6.91) og pakkes med `realistic-monsters`. Klienten bruger riggen `BEAR` (`src/engine/quadrupedRig.ts`).
- `monk_brother`, `monk_chained`, `monk_whisper`, `monk_scribe` og `monk_last_scribe` bygges af `scripts/blender/build_monks.py -- --model <model>` (fælles kutte som formel, 2 materialer; 6.190), også i skyen med pip-pakken `bpy`. Pak dem med `bind_and_export.py` uden `--rebind`.
- `corpse_nameless`, `corpse_gatherer` og `corpse_called` bygges på samme måde af `scripts/blender/build_corpses.py -- --model <model>` (6.192). Fælles for munke og lig (`open_template`, `tube`, `Front`, `sheet_cycles`) ligger i `monster_kit.py`.
- `warrior_hird` og `warrior_king` bygges på samme måde af `scripts/blender/build_warriors.py -- --model <model>` (brynje, hjelm, maske, pels og kappe som formler, 3 materialer; 6.193).
- `keeper_listener`, `keeper_bones` og `keeper_cellar` bygges på samme måde af `scripts/blender/build_keepers.py -- --model <model>` (sten, knogler, tønder og skrift som formler, 2 materialer; 6.194). Alle kryptens fjender har nu egne modeller.
- `bat` (flagermusen) har eget skelet (39 knogler) og egne klip og bruger **ikke** `bind_and_export.py`: `build_bat_base.py` → `build_bat.py` (kører `animate_bat.py`) → `export_bat.py` → `pnpm --filter @onlinerpg/client realistic-monsters` (6.77).

**Kendte begrænsninger:**
- KayKit-skeletternes opvågning fra jorden findes ikke til det nye skelet; de nye monstre står bare op.
- De fælles klip har ingen skudanimation; monstrenes armbrøst følger kasteanimationen. Orkspejderen har sin egen, og figurer med eget udseende har bue og armbrøst i `COMBAT` (`src/human/clips.ts`, 6.149).
- Et nyt slagklip skal have sin træffetid i `TIMING` (`src/engine/strike.ts`); ellers lander skaden efter 0,25 s.

### Våben og udstyr (realistisk stil)

Alle våben, skjolde, bøger og hovedbeklædninger er bygget af `scripts/blender/build_items.py` (former og materialer i Python; detaljer i `docs/design/07-grafik-og-blender.md` (afsnit 6.30)):

```
blender -b -P packages/client/scripts/blender/build_items.py
pnpm --filter @onlinerpg/client realistic-items
```

- Scriptet skriver `art/items/<navn>.glb` og `items.blend`. Navnet er KayKit-modellens navn (`visual.model` i `packages/shared/src/items/items.ts`).
- Slid, snavs og relief laves i `scripts/blender/item_wear.py` og bages til ét materiale pr. genstand (6.148). Bagningen tager 15-60 sekunder pr. genstand, så brug `--only a,b --render F`, mens du prøver dig frem. Kør `--kun-blend` til sidst, når du har brugt `--only`, så `items.blend` følger med.
- Pakkescriptet komprimerer til `public/models/realistic/items/` og skriver `src/engine/realisticItems.ts` (ret den ikke i hånden).
- **Mål:** meter, grebet i origo. Klinge og skaft langs +Z, æg langs +X, skjoldets forside mod -Y. Hjelme har origo i `Head`-leddet.
- **I klienten:** `realisticGrip` i `QUATERNIUS` (`CharacterView.ts`) sætter genstandene i `hand_r`, `hand_l` og `Head` uden skalering. En hjelm skjuler figurens hætte.
- Udstyr må ikke skære gennem kroppen: `src/engine/gripGuard.ts` retter det efter animationen. Mål nye våben, klip og figurer med `src/human/clipcheck.ts` (6.150).
- Nye genstande: tilføj en funktion i `ITEMS` i scriptet med samme navn som KayKit-modellen, byg, pak og commit `art/items`, `public/models/realistic/items` og `realisticItems.ts`.

### Mennesker (Menneskelaboratoriet)

Mænd og kvinder formes af formler i `src/human/`, ikke i Blender (6.136). Se og ret dem på `/menneskelab.html` under `pnpm dev`. Grundkroppene pakkes med `pnpm --filter @onlinerpg/client realistic-humans <mappen med Universal Base Characters>`. Nyt udstyr er en post i `GEAR` i `src/human/gear.ts`. Spillere, der er oprettet med et valgt udseende, vises med dem i den realistiske stil (6.137); hvilken stil en genstand får, står i `src/human/wear.ts`. NPC'er og monstre bruger dem ikke endnu.

### Krypten (realistisk stil)

Hele krypten er én model bygget af `scripts/blender/build_crypt.py` ud fra layoutet i `packages/shared/src/world/crypt.ts` (detaljer i `docs/design/07-grafik-og-blender.md` (afsnit 6.34)). Efter ændringer i layoutet:

```
pnpm --filter @onlinerpg/client crypt-layout
blender -b -P packages/client/scripts/blender/build_crypt.py -- --export
pnpm --filter @onlinerpg/client realistic-crypt
```

Commit `art/crypt/crypt.blend`, `crypt_layout.json` og `public/models/realistic/crypt.glb` (den upakkede `art/crypt/crypt.glb` er ikke i git). Skærmbilleder: `-- --render <prefix> [--views hallen,kulen]`.

### Vampyrfyrstens slot (realistisk stil)

Hver etage er én model bygget af `scripts/blender/build_castle.py` ud fra layoutet i `packages/shared/src/world/castle.ts` (rum og døre), `castleWalls.ts` (murene) og `castleFurniture.ts` (inventar og trapper med kollision); detaljer i `docs/design/07-grafik-og-blender.md` (afsnit 6.69). Efter ændringer i layoutet:

```
pnpm --filter @onlinerpg/client castle-layout
blender -b -P packages/client/scripts/blender/build_castle.py -- --export
pnpm --filter @onlinerpg/client realistic-castle
```

Fangekælderen bygges med `-- --etage dungeon` og gemmes i `castle_dungeon.blend`; de to pnpm-kommandoer tager `dungeon` som argument (6.96 i `docs/design/05-verden-og-indhold.md` og 6.97). Skærmbilleder lægges i `art/castle/renders/`, som ikke er i git.

Commit `art/castle/castle.blend`, `castle_ground_layout.json` og `public/models/realistic/castle_ground.glb` (den upakkede `art/castle/castle_ground.glb` er ikke i git). Skærmbilleder: `-- --render <prefix> [--views plan,gildesalen]`. Klienten: `createRealisticCastle` i `src/engine/realisticCastle.ts` (lægger også de spejlende planer over spejlglasset). Statuerne og gisanterne bygges af `art/monsters/human_male.glb`, så den skal findes.

### Askeheden (realistisk stil)

Borgen, lejrene og ruinerne er moduler fra `scripts/blender/build_wastes.py` (detaljer i `docs/design/07-grafik-og-blender.md` (afsnit 6.57)):

```
blender -b -P packages/client/scripts/blender/build_wastes.py -- --export
pnpm --filter @onlinerpg/client realistic-wastes
```

Commit `art/wastes/wastes.blend`, `public/models/realistic/wastes_kit.glb` og `src/engine/wastesKit.ts`. Klienten stiller modulerne op efter kasserne i `shared/src/world/wastes.ts` (`createWastesStructures`).

### Frostplateauet (realistisk stil)

Kæmpernes sten, bjælkehytten, granerne og de døde træer er moduler fra `scripts/blender/build_frost.py` (detaljer i `docs/design/07-grafik-og-blender.md` (afsnit 6.81)):

```
blender -b -P packages/client/scripts/blender/build_frost.py -- --export
pnpm --filter @onlinerpg/client realistic-frost
```

Via MCP: `FROST_ARGS = ["--export"]` og `exec(...)`. Scriptet bager selv kvistkortet, rune- og sprækkekortet og AO (`--no-bake` genbruger kortene, `--render F` gemmer Cycles-billeder). Sne bages ikke ind; farvekanalen har vind (R), himmel (G) og AO (B). Commit `art/frost/frost.blend`, `art/frost/textures`, `public/models/realistic/frost_kit.glb` og `src/engine/frostKit.ts`. Klienten stiller modulerne op efter kasserne i `shared/src/world/frost.ts` (`kitStructures` i `realisticFrost.ts`).

### Klosteret i Dalen (realistisk stil)

Ruinen og kirkegården er én model bygget af `scripts/blender/build_monastery.py` ud fra planen i `packages/shared/src/world/monastery.ts` (6.127 og 6.128). Efter ændringer i planen, eller i terrænet omkring klosteret:

```
pnpm --filter @onlinerpg/client monastery-layout
blender -b -P packages/client/scripts/blender/build_monastery.py -- --export
pnpm --filter @onlinerpg/client realistic-monastery
```

Scriptet kører også uden Blender (`pip install bpy`, Python 3.13), fx i skyen; `--render F --views vest,grave` gemmer billeder. Commit `art/monastery/monastery.blend`, `monastery_layout.json`, `textures` og `public/models/realistic/monastery.glb` (den upakkede `.glb` er ikke i git). `valleyMonastery.test.ts` fejler, hvis planen er ændret, uden at modellen er bygget igen.

### Landsbyting

**Huse og landsbyting** samles af moduler i `village_kit.glb` efter opskrifterne i `src/engine/realisticVillage.ts`. Kollision og navigation bruger målene (`footprint`) i `packages/shared/src/world/village.ts`, så nye ting skal have en grundflade der.

Læg altid licensen for nye kilder i en `LICENSE-*.txt` ved siden af filerne.
