# Skills, hooks, migrationslås og grene

_Del af det tekniske design; indekset står i [../DESIGN.md](../DESIGN.md). Afsnitsnumrene er uændrede._

### 6.61 Skills, hooks og migrationslås
- **Migrationslås:** `MIGRATIONS` eksporteres, og `migrationLock.ts` laver et fingeraftryk (sha256, 16 tegn) af hver migrations SQL eller funktionskode, uden hensyn til mellemrum. Facit ligger i `migrations.lock.json`, og `migrationLock.test.ts` fejler, hvis en låst migration er ændret, fjernet eller flyttet; nye migrationer sidst er frie, til de låses. Låsen skrives af selve testen (`pnpm --filter @onlinerpg/server lock-migrations`), fordi funktionsmigrationers kode afhænger af, hvordan filen oversættes (derfor kan en opgradering af vitest/esbuild give nye fingeraftryk uden at noget er ændret; tjek da med `git diff`). Funktionernes henvisninger til konstanter indgår ikke.
- **Hooks:** `guard.mjs pre` afviser Edit/Write af `.env*` (undtagen `.env.example`), af låsen og af filer med noten "ret ikke i hånden" i de første linjer (pakkescripternes output). `guard.mjs post` kører migrationslåsen, hver gang `postgresStore.ts` ændres, så en ændring af en gammel migration opdages med det samme.
- **Rettigheder** i `.claude/settings.json`: tillader typecheck, test, build, balance og skrivebeskyttede git-kommandoer; forbyder læsning af `.env`, force-push og `reset --hard`.
- **Skills:** `afslut-arbejde`, `ny-evne`, `nyt-monster`, `balance` og `udrul` samler de gentagne trin. Udrulning udføres kun af brugeren.

### 6.62 Grene: VPS'en følger arbejdsgrenen
- **Siden 30/12-2026** henter VPS'en arbejdsgrenen direkte med `git pull`, efter brugerens ønske. Punkterne om `main` herunder beskriver ordningen før. Workflowet findes stadig, men udrulningen afhænger ikke af det.
- Arbejdsgrenen (`claude/eloquent-euler-bobqzm`) er der, hvor alle sessioner pusher, og hvor CI kører. `main` er produktion; VPS'en følger den. `main` blev oprettet fra arbejdsgrenens daværende commit.
- Workflowet `.github/workflows/promote.yml` (kun manuel kørsel) flytter `main` frem til den valgte commit, hvis CI-jobbet `check` er grønt på den, og kun som fast-forward. Det er den eneste vej til produktion; Claude-sessioner har en rettighed (`.claude/settings.json`), der afviser `git push` til `main`.
- Konsekvens: en session kan ikke længere sende noget live ved et uheld, og en fejlende commit på arbejdsgrenen når aldrig VPS'en. Prisen er ét ekstra klik (workflowet) pr. udrulning. Migrationer køres stadig automatisk ved opstart på VPS'en, så kør låsen (`lock-migrations`) efter udrulningen som før.

### 6.63 Dokumentationen delt i emner
- `docs/DESIGN.md` (tidligere ca. 800 linjer) er nu et indeks med en tabel pr. emne (afsnitsnummer, titel, en linje om indholdet), og selve afsnittene ligger uændrede i `docs/design/01…09-*.md`. Afsnitsnumrene er de samme, så henvisninger i kode og andre dokumenter stadig kan slås op.
- `CLAUDE.md` (150 → ca. 60 linjer) har kun regler, struktur, kommandoer, skills/hooks og pegepinde. Blender-arbejdsgangen (faser, skelet, våben, krypt, Askeheden, landsbyting) ligger i `packages/client/CLAUDE.md`, som Claude Code indlæser, når der arbejdes i `packages/client`.
- Gevinsten er, at en session ikke bruger sin kontekst på at læse alt hver gang. Pligten er, at nye noter skrives i det rigtige emnedokument og får en linje i indekset.
