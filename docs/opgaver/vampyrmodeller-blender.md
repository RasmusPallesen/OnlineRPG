# Opgave til den lokale session: vampyrmodeller (realistisk stil)

Du kører på udviklerens Windows-maskine med Blender 5.3 og Blender MCP. Læs `packages/client/CLAUDE.md` (Blender-arbejdsgangen og "Figurer og monstre") og afsnit 6.70 i `docs/design/05-verden-og-indhold.md` (hoffet: hvem vampyrerne er) først. Kør `git pull` før du begynder, og arbejd på grenen `claude/eloquent-euler-bobqzm`.

## Udgangspunkt

- Vampyrerne i slottet er menneskemonstre med en klasse. I dag bruger de `human_male` og `human_female` (som Landstrygerne), så de ser ud som almindelige mennesker i den realistiske stil. Våben og udstyr sættes på i spillet (knogler og `tint`), så de modelleres ikke.
- Grundfigurerne er bygget af `scripts/blender/build_humans.py` oven på `art/monsters/monster_base.blend` (Quaternius' Unreal-skelet, A-positur). Zombien (`build_zombie.py`) viser, hvordan en afart bygges ud fra bonden. **Brug samme fremgangsmåde: nyt script pr. model, aldrig rettelser i hånden i de skrevne filer.**
- Alle regler for skelettet gælder uændret: ingen Edit Mode på `Armature`, ingen ny roll, ingen nye, slettede eller omdøbte knogler, ingen Apply af drejning eller skala. Budget: ca. 15.000 trekanter, 3 materialer, teksturer højst 1024 px, ca. 1,8 m, front mod -Y.

## Mål: fire vampyrmodeller

Navnene bliver monstrets `model`. Skriv dem, som de står her.

| Model | Bruges af | Udseende |
|---|---|---|
| `vampire_thrall` | Blodthrall (niveau 14, barbar) | Mand, gråblå og tør hud, tomt blik, revet livré og lænker ved håndleddene. Skal ligne en slave, ikke en herre; han er den svageste. |
| `vampire_bride` | Vampyrbrud (16, ridder) | Kvinde, vokshvid hud, mørke øjenringe, lang bleg kjole i laser med blodpletter, løst sort hår, synlige hugtænder. Den eneste kvindelige; hold hende elegant og farlig. |
| `vampire_guard` | Blodgarder (16, ridder) | Mand, bleg og kantet, sort og blodrød gardeuniform med kappe og høj krave. Større end de andre (monstret har `scale` 1,1). Rustningen kommer fra udstyr i spillet, så hold overkroppen uniformsagtig, ikke pladeharnisk. |
| `vampire_alchemist` | Blodalkymist (16, magiker) og Bibliotekaren (elite, `scale` 1,1) | Mand, tynd og bleg, lang frakke eller kåbe med lommer og glasflasker i bæltet, briller eller lupbriller. Bibliotekaren er samme model i større udgave; hvis du vil, så lav en ekstra `vampire_librarian` med grå hår og lærd dragt (sig til, så skifter skyen monstrets `model`). |

Fælles for alle fire: bleg hud (ikke dødning: det er zombien og skeletterne), røde øjne eller lysende iris, lidt spidse øreflipper, hugtænder (synlige, men små; de skal kunne ses på afstand i spillet), mørk, dyr stof (fløjl, sort, vinrød). De må godt dele hoved og kropsdele med `human_male`/`human_female`; ændr form, hud, øjne, tøj og hår. Prøv først i fase 1, om en kjole kan skinne igennem skelettets ben uden at strække; i så fald kort den ned til anklerne.

## Fremgangsmåde

Arbejd i faser, tag et skærmbillede efter hver fase, og få brugerens OK, før du går videre (CLAUDE.md for klienten).

1. **Fase 1, grov form.** Ét script, `scripts/blender/build_vampires.py`, med `--model vampire_thrall|vampire_bride|vampire_guard|vampire_alchemist` (som `build_humans.py`). Ud fra `human_male.blend`/`human_female.blend`: ny hudfarve, øjne, hugtænder og den grove dragt som klodser. Billeder af alle fire side om side (front og bagfra) i A-positur.
2. **Fase 2, detaljer og materialer.** Dragt, kappe og kjole med tekstur (Poly Haven CC0 i `art/crypt/textures`, ellers selvbygget; ingen betalte kilder), blodpletter, hår, tilbehør. Hold dig til 3 materialer pr. model og højst 1024 px.
3. **Fase 3, bind, eksportér, test og pak.** Som de andre monstre:
   ```
   blender -b packages/client/art/monsters/<model>.blend -P packages/client/scripts/blender/bind_and_export.py
   ```
   Testen skal sige "OK: animationerne passer". Det pakker også `public/models/realistic/monsters/<model>.glb` og skriver `src/engine/realisticMonsters.ts` (ret den ikke i hånden).
4. **Fase 4, se dem i spillet.** `pnpm dev`, administratorkonto, `/gå slot`, realistisk stil. Indtil skyen har skiftet monstrenes `model`, ses de ikke i slottet; test derfor midlertidigt lokalt ved at sætte `model` på rækken i din lokale database (`update monsters set model = 'vampire_bride' where id = 'vampire_bride'` osv.) eller via `/api/content`-indholdet, og skriv i din aflevering, at det er midlertidigt. Tjek: figuren står ret, våbnet sidder i hånden, animationerne (gå, løb, angreb, dø) ser rigtige ud, og dragten klipper ikke igennem benene. Se også dem fra spillets kamera på 15-20 meters afstand: hugtænder og røde øjne skal kunne anes, ellers er de for små.

## Rammer

- **CC0 og gratis:** teksturer fra Poly Haven, figurdele fra Quaternius/KayKit eller selvbygget. Ingen betalte ressourcer og ingen Sketchfab, Hyper3D, Hunyuan, Tripo, Meshy eller Uthana.
- **Kun den realistiske stil** ændres. I de andre stile vises klassens KayKit-figur, uanset `model` (klienten bruger klassen, når et menneskemonster har en klasse).
- **Skyen rører ikke** `art/monsters/vampire_*`, `build_vampires.py` eller de pakkede glb-filer, så I redigerer ikke de samme filer.
- **Udstyrets farver:** brystplader og skinner i spillet farver kroppen med `tint` (`bloodline_plate`, `bloodline_greaves`). Hold derfor hud og kjole i separate materialer, så det kun er dragten, der farves, ikke ansigt og hænder (se hvordan `build_humans.py` og vagabonderne løser det).

## Aflevering

Commit `build_vampires.py`, `art/monsters/vampire_*.blend` og `.glb`, `public/models/realistic/monsters/vampire_*.glb` og `realisticMonsters.ts`. Skriv en kort note i `docs/design/07-grafik-og-blender.md` (nyt afsnit, næste ledige nummer står i `docs/DESIGN.md`) og en linje i indekset. Kør `pnpm typecheck` og `pnpm test`, og push til arbejdsgrenen.

Skyens del bagefter (du behøver ikke gøre den): monstrenes `model` skiftes i `monsterSeed.ts` og, fordi eksisterende rækker i databasen ikke overskrives af seedet, i en ny migration (`update monsters set model = … where id = … and model like 'human_%'`). Sig til i afleveringen, hvilke fire (eller fem) modelnavne der er pakket, så skiftet passer.
