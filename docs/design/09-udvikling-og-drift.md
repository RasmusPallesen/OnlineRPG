# Skills, hooks, migrationslås og grene

_Del af det tekniske design; indekset står i [../DESIGN.md](../DESIGN.md). Afsnitsnumrene er uændrede._

### 6.61 Skills, hooks og migrationslås
- **Migrationslås:** `MIGRATIONS` eksporteres, og `migrationLock.ts` laver et fingeraftryk (sha256, 16 tegn) af hver migrations SQL eller funktionskode, uden hensyn til mellemrum. Facit ligger i `migrations.lock.json`, og `migrationLock.test.ts` fejler, hvis en låst migration er ændret, fjernet eller flyttet; nye migrationer sidst er frie, til de låses. Låsen skrives af selve testen (`pnpm --filter @onlinerpg/server lock-migrations`), fordi funktionsmigrationers kode afhænger af, hvordan filen oversættes (derfor kan en opgradering af vitest/esbuild give nye fingeraftryk uden at noget er ændret; tjek da med `git diff`). Funktionernes henvisninger til konstanter indgår ikke.
- **Hooks:** `guard.mjs pre` afviser Edit/Write af `.env*` (undtagen `.env.example`), af låsen og af filer med noten "ret ikke i hånden" i de første linjer (pakkescripternes output). `guard.mjs post` kører migrationslåsen, hver gang `postgresStore.ts` ændres, så en ændring af en gammel migration opdages med det samme.
- **Rettigheder** i `.claude/settings.json`: tillader typecheck, test, build, balance og skrivebeskyttede git-kommandoer; forbyder læsning af `.env`, force-push og `reset --hard`.
- **Skills:** `afslut-arbejde`, `ny-evne`, `nyt-monster`, `balance` og `udrul` samler de gentagne trin. Udrulning udføres kun af brugeren.

### 6.62 Grene: main er produktion
- Arbejdsgrenen (`claude/eloquent-euler-bobqzm`) er der, hvor alle sessioner pusher, og hvor CI kører. `main` er produktion; VPS'en følger den. `main` blev oprettet fra arbejdsgrenens daværende commit.
- Workflowet `.github/workflows/promote.yml` (kun manuel kørsel) flytter `main` frem til den valgte commit, hvis CI-jobbet `check` er grønt på den, og kun som fast-forward. Det er den eneste vej til produktion; Claude-sessioner har en rettighed (`.claude/settings.json`), der afviser `git push` til `main`.
- Konsekvens: en session kan ikke længere sende noget live ved et uheld, og en fejlende commit på arbejdsgrenen når aldrig VPS'en. Prisen er ét ekstra klik (workflowet) pr. udrulning. Migrationer køres stadig automatisk ved opstart på VPS'en, så kør låsen (`lock-migrations`) efter udrulningen som før.

### 6.63 Dokumentationen delt i emner
- `docs/DESIGN.md` (tidligere ca. 800 linjer) er nu et indeks med en tabel pr. emne (afsnitsnummer, titel, en linje om indholdet), og selve afsnittene ligger uændrede i `docs/design/01…09-*.md`. Afsnitsnumrene er de samme, så henvisninger i kode og andre dokumenter stadig kan slås op.
- `CLAUDE.md` (150 → ca. 60 linjer) har kun regler, struktur, kommandoer, skills/hooks og pegepinde. Blender-arbejdsgangen (faser, skelet, våben, krypt, Askeheden, landsbyting) ligger i `packages/client/CLAUDE.md`, som Claude Code indlæser, når der arbejdes i `packages/client`.
- Gevinsten er, at en session ikke bruger sin kontekst på at læse alt hver gang. Pligten er, at nye noter skrives i det rigtige emnedokument og får en linje i indekset.

### 6.173 Simulerede spillere i Dalen (`/bots`)
- **Formål:** se Dalen med liv i, finde steder hvor man sidder fast, og måle serveren med mange spillere uden at skulle samle dem. En administrator (`GM_ADMINS`) styrer det hele fra chatten: `/bots start [antal]` (20, højst 40), `/bots` (overblik og serverens regnetid), `/bots liste`, `/bots navn` (eller nummer), `/bots gå navn`, `/bots følg navn`, `/bots følg stop`, `/bots stop` og `/bots slet`. Med `/usynlig` kan man se på uden at forstyrre.
- **Bottene er rigtige klienter.** De kører i deres egen proces (`src/bots/run.ts`) og logger ind over netværket som alle andre, så de rammer de samme regler og grænser som en spiller, og deres egne beregninger tæller ikke med i serverens regnetid. De følger faste regler, ikke AI: går på jagt i lejre på deres niveau, samler bytte, tager bedre udstyr på, drikker eliksirer, undviger tunge slag, tager og afleverer quests, og ni af de 20 går i grupper på tre. De tager også imod invitationer fra rigtige spillere.
- **Kun på en udviklers maskine.** `botsAllowed` siger nej, når `NODE_ENV=production` (Docker-billedet) eller når databasen ligger på en anden maskine. Så findes kommandoen ikke. Processen får ingen adgang til databasen og ingen nøgler.
- **Egne konti.** `simbot_01`-`simbot_40` med et tilfældigt kodeord, der ikke gemmes. Hver start sætter figurerne tilbage til deres planlagte niveau (1-15). `/bots slet` fjerner figurerne; kontiene bliver, men er tomme.
- **Verden mærker dem ikke.** Drab, dødsfald og quests, som kun bots står bag, tæller ikke i verdens tilstand, og spilmesterens timer holder pause, så længe de kører (`/ai` virker stadig). Bots tager dog monstre, bytte og plads fra rigtige spillere i zonen.
- **Sidder en bot fast**, opgiver den målet efter 45 sekunder, og hver tredje gang flyttes den hjem. Stedet skrives i serverloggen (`[bots] … sad fast ved x, z`), fordi en rigtig spiller måske også kan sidde fast der.
- **Lærdom om styringen:** serveren udfører ét skridt pr. trin og sætter resten i kø. Sendte bottene på uret alene, voksede køen til ca. et sekund, og de gik i ring om hvert vejpunkt. Derfor må højst 10 skridt være sendt uden at være udført (`ack`).
