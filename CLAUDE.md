# OnlineRPG – vejledning til Claude

Browserbaseret fantasy online-RPG (Three.js 0.187, Colyseus, React) i et pnpm-monorepo. Kører i produktion på rpg.hookup.dk (VPS med Docker). Teknisk design og beslutninger: `docs/DESIGN.md`. Indhold i databasen: `docs/CONTENT.md`. Udrulning: `docs/DEPLOY.md`.

## Faste regler

- **Svar på dansk.** Kode-kommentarer, commit-beskeder og dokumentation er også på dansk.
- **Ingen betalte ressourcer eller køb uden udtrykkelig godkendelse.** Det gælder også betalte AI-tjenester, fx modelgeneratorerne i Blender MCP-panelet (Hyper3D, Hunyuan, Tripo, Meshy), Sketchfab-modeller med licens og Uthana. Brug CC0: Quaternius, Poly Haven og KayKit.
- **Aldrig hemmeligheder i git** (`.env`, nøgler, adgangskoder).
- **Migrationer kun tilføjes, aldrig ændres.** Nye tabeller og ændringer kommer som en ny migration i `packages/server/src/data/postgresStore.ts`.
- **Monstre skalerer ikke med spillerens niveau.** Hvert monster har sit eget faste niveau.
- **Ingen modelnavne** (fx "Claude Opus") i kode, commits eller dokumentation.
- **Git:** arbejd på grenen `claude/eloquent-euler-bobqzm` (arbejdsgrenen). **`main` er produktion:** VPS'en kører `main`, og kun workflowet "Promote til main" (som brugeren kører i GitHub, når CI er grøn) flytter den frem. Push aldrig til `main` (en rettighed afviser det). Kør `git pull` før du begynder, fordi der også arbejdes fra Claude-sessioner i skyen. Lav ikke pull requests, medmindre brugeren beder om det.
- **Afslut et stykke arbejde** med `pnpm typecheck` og `pnpm test`, så en kort note i `docs/DESIGN.md` (afsnit 6.x), og så commit og push.

## Skills, hooks og migrationslås

- Skills i `.claude/skills/`: `afslut-arbejde`, `ny-evne`, `nyt-monster`, `balance`, `udrul`. Brug dem i stedet for at gentage trinene fra hukommelsen.
- Hooks (`.claude/settings.json`, `.claude/hooks/guard.mjs`) afviser rettelser i hånden af filer, et script har skrevet ("ret ikke i hånden" i de første linjer), af `.env` og af migrationslåsen. De kører migrationslåsen, når `postgresStore.ts` ændres.
- **Migrationslås:** `packages/server/src/data/migrations.lock.json` har et fingeraftryk af hver udgivet migration; testen `migrationLock.test.ts` fejler, hvis en af dem ændres, fjernes eller flyttes. Tilføj nye migrationer sidst. Efter en udrulning med nye migrationer: `pnpm --filter @onlinerpg/server lock-migrations`, og commit låsen.

## Opbygning

| Mappe | Indhold |
|---|---|
| `packages/shared` | Fælles regler: kamp, monstre (`combat/monsterSeed.ts`), genstande (`items/`), verden og zoner (`world/`), bevægelse og fysik |
| `packages/server` | Colyseus-rum pr. zone, konti, Postgres eller hukommelse (`src/data/`) |
| `packages/client` | Three.js-motoren (`src/engine/`), React-UI (`src/ui/`), spillet (`src/game.ts`) |
| `packages/client/public/models` | Færdige, komprimerede modeller (KayKit i `characters`, `monsters`, `items`, `village`; Quaternius og Blender i `realistic`) |
| `packages/client/art` | Kildefiler fra Blender (`.blend` og ukomprimeret `.glb`); kommer ikke med i Docker-billedet |

## Kommandoer

På Windows skal du skrive `pnpm.cmd` og `claude.cmd`, hvis PowerShell blokerer `.ps1`-filer.

| Kommando | Hvad den gør |
|---|---|
| `pnpm dev` | Spilserver (ws://localhost:2567) og klient (http://localhost:5173). Uden `DATABASE_URL` gemmes alt kun i hukommelsen |
| `pnpm typecheck` / `pnpm test` | TypeScript-tjek og Vitest |
| `pnpm --filter @onlinerpg/client check-monster-rig <glb>` | Tjekker at en figur passer til animationerne |
| `pnpm --filter @onlinerpg/client realistic-monsters` | Pakker `art/monsters/*.glb` til spillet |

Stiene i `--filter @onlinerpg/client`-kommandoer regnes fra `packages/client`, fx `art/monsters/skeleton_warrior.glb`.

**Grafikstile:** Standard, Olie, Akvarel og "Realistisk (prøve)" vælges i boksen "Stil" i spillet. Alt nyt fra Blender vises kun i den realistiske stil. Koden spørger `isRealistic()` (`src/ui/graphicsSettings.ts`).

**Udrulning:** push til arbejdsgrenen, vent på grøn CI, kør "Promote til main" i GitHub (Actions), og kør derefter på VPS'en `git pull && docker compose up -d --build` (VPS'en følger `main`). En ren genstart bygger ikke klienten igen. Browseren gemmer startsiden i op til en time, så tryk Ctrl+F5.

**Afprøvning af himlen:** `?time=11` fastholder klokken og `?weather=storm` vejret (clear, fair, overcast, drizzle, storm, fog). Som administrator skriver man `/vejr storm 20` i chatten.

## Blender-arbejdsgang

Blender 5.3 og Blender MCP (tilføjelsesprogram på port 9876, `uvx blender-mcp`) er installeret på udviklerens Windows-maskine. Blender skal være åben, med "Connect" trykket i fanen "MCP for Blender" (tryk N i 3D-vinduet). Blender-stien er `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`.

Arbejd i faser:
1. Grov form.
2. Detaljer og materialer.
3. Binding.
4. Eksport.

Tag et skærmbillede af Blender-vinduet efter hver fase, og få brugerens OK, før du går videre. Det, der virker, skal ende som et script i `packages/client/scripts/blender/`, så det kan gentages.

### Figurer og monstre (animeret, realistisk stil)

Alle realistiske figurer deler Quaternius' Unreal-skelet med 65 knogler (`pelvis`, `spine_01–03`, `Head`, `upperarm_l` …). De 31 animationer i `public/models/realistic/animations.glb` bindes efter knoglenavn og afspilles på det skelet. Detaljer og målinger står i `docs/DESIGN.md` afsnit 6.28.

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

**Kendte begrænsninger:**
- KayKit-skeletternes opvågning fra jorden findes ikke til det nye skelet; de nye monstre står bare op.
- Der er ingen skudanimation; armbrøsten følger kasteanimationen.

### Våben og udstyr (realistisk stil)

Alle våben, skjolde, bøger og hovedbeklædninger er bygget af `scripts/blender/build_items.py` (former og materialer i Python; detaljer i `docs/DESIGN.md` afsnit 6.30):

```
blender -b -P packages/client/scripts/blender/build_items.py
pnpm --filter @onlinerpg/client realistic-items
```

- Scriptet skriver `art/items/<navn>.glb` og `items.blend`. Navnet er KayKit-modellens navn (`visual.model` i `packages/shared/src/items/items.ts`).
- Pakkescriptet komprimerer til `public/models/realistic/items/` og skriver `src/engine/realisticItems.ts` (ret den ikke i hånden).
- **Mål:** meter, grebet i origo. Klinge og skaft langs +Z, æg langs +X, skjoldets forside mod -Y. Hjelme har origo i `Head`-leddet.
- **I klienten:** `realisticGrip` i `QUATERNIUS` (`CharacterView.ts`) sætter genstandene i `hand_r`, `hand_l` og `Head` uden skalering. En hjelm skjuler figurens hætte.
- Nye genstande: tilføj en funktion i `ITEMS` i scriptet med samme navn som KayKit-modellen, byg, pak og commit `art/items`, `public/models/realistic/items` og `realisticItems.ts`.

### Krypten (realistisk stil)

Hele krypten er én model bygget af `scripts/blender/build_crypt.py` ud fra layoutet i `packages/shared/src/world/crypt.ts` (detaljer i `docs/DESIGN.md` afsnit 6.34). Efter ændringer i layoutet:

```
pnpm --filter @onlinerpg/client crypt-layout
blender -b -P packages/client/scripts/blender/build_crypt.py -- --export
pnpm --filter @onlinerpg/client realistic-crypt
```

Commit `art/crypt/crypt.blend`, `crypt_layout.json` og `public/models/realistic/crypt.glb` (den upakkede `art/crypt/crypt.glb` er ikke i git). Skærmbilleder: `-- --render <prefix> [--views hallen,kulen]`.

### Askeheden (realistisk stil)

Borgen, lejrene og ruinerne er moduler fra `scripts/blender/build_wastes.py` (detaljer i `docs/DESIGN.md` afsnit 6.57):

```
blender -b -P packages/client/scripts/blender/build_wastes.py -- --export
pnpm --filter @onlinerpg/client realistic-wastes
```

Commit `art/wastes/wastes.blend`, `public/models/realistic/wastes_kit.glb` og `src/engine/wastesKit.ts`. Klienten stiller modulerne op efter kasserne i `shared/src/world/wastes.ts` (`createWastesStructures`).

### Landsbyting

**Huse og landsbyting** samles af moduler i `village_kit.glb` efter opskrifterne i `src/engine/realisticVillage.ts`. Kollision og navigation bruger målene (`footprint`) i `packages/shared/src/world/village.ts`, så nye ting skal have en grundflade der.

Læg altid licensen for nye kilder i en `LICENSE-*.txt` ved siden af filerne.
