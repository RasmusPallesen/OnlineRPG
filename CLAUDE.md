# OnlineRPG – vejledning til Claude

Browserbaseret fantasy online-RPG (Three.js 0.187, Colyseus, React) i et pnpm-monorepo. Kører i produktion på rpg.hookup.dk (VPS med Docker). Teknisk design og beslutninger: `docs/DESIGN.md`. Indhold i databasen: `docs/CONTENT.md`. Udrulning: `docs/DEPLOY.md`.

## Faste regler

- **Svar på dansk.** Kode-kommentarer, commit-beskeder og dokumentation er også på dansk.
- **Ingen betalte ressourcer eller køb uden udtrykkelig godkendelse.** Det gælder også betalte AI-tjenester, fx modelgeneratorerne i Blender MCP-panelet (Hyper3D, Hunyuan, Tripo, Meshy), Sketchfab-modeller med licens og Uthana. Brug CC0: Quaternius, Poly Haven og KayKit.
- **Lydeffekter laves med ElevenLabs** (via MCP, på brugerens plan; køb aldrig ekstra credits eller en større plan uden godkendelse). De rå optagelser må ikke i git, fordi repoet er offentligt: se `packages/client/art/sounds/KILDER.md` og 6.154.
- **Aldrig hemmeligheder i git** (`.env`, nøgler, adgangskoder).
- **Migrationer kun tilføjes, aldrig ændres.** Nye tabeller og ændringer kommer som en ny migration i `packages/server/src/data/postgresStore.ts`.
- **Monstre skalerer ikke med spillerens niveau.** Hvert monster har sit eget faste niveau.
- **Ingen modelnavne** (fx "Claude Opus") i kode, commits eller dokumentation.
- **Git:** arbejd på grenen `claude/eloquent-euler-bobqzm` (arbejdsgrenen). **`main` er produktion:** VPS'en kører `main`, og kun workflowet "Promote til main" (som brugeren kører i GitHub, når CI er grøn) flytter den frem. Push aldrig til `main` (en rettighed afviser det). Kør `git pull` før du begynder, fordi der også arbejdes fra Claude-sessioner i skyen. Lav ikke pull requests, medmindre brugeren beder om det.
- **Afslut et stykke arbejde** med `pnpm typecheck` og `pnpm test`, så en kort note i det rigtige emnedokument i `docs/design/` (og en linje i indekset `docs/DESIGN.md`), og så commit og push (skillen `afslut-arbejde`).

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
| `packages/desktop` | Pc-klienten: et Electron-vindue om rpg.hookup.dk (6.200). `pnpm --filter @onlinerpg/desktop start -- --server=http://localhost:5173` |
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

**Pc-klienten** udgives for sig med workflowet "Udgiv pc-klient", og kun når `packages/desktop` er ændret (6.200).

**Afprøvning af himlen:** `?time=11` fastholder klokken og `?weather=storm` vejret (clear, fair, overcast, drizzle, storm, fog). Som administrator skriver man `/vejr storm 20` i chatten.

## Blender, figurer og modeller

Blender-arbejdsgangen (faser, skelettet, binding, våben, krypten, Askeheden, landsbyting) står i **`packages/client/CLAUDE.md`**, som indlæses, når du arbejder i `packages/client`. Blender kører kun på udviklerens Windows-maskine (cloud-sessioner kan ikke åbne det). Kort: alt nyt fra Blender vises kun i den realistiske stil; det, der virker, ender som et script i `packages/client/scripts/blender/`; filer et script har skrevet, rettes ikke i hånden; kun CC0-kilder.

## Dokumentation

- `docs/DESIGN.md` er et **indeks** over `docs/design/` (ét dokument pr. emne, afsnitsnumre som 6.28). Læs kun det emne, du arbejder med.
- `docs/CONTENT.md` (indhold i databasen), `docs/DEPLOY.md` (udrulning, grene), `docs/CLASSES.md` (klasser og balance).
