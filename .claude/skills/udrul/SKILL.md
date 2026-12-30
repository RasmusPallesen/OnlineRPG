---
name: udrul
description: Tjekliste til at rulle OnlineRPG ud på VPS'en (rpg.hookup.dk) og låse migrationer bagefter. Brug når brugeren vil udrulle, spørger hvad der skal til, eller efter en udrulning med nye migrationer. Claude udfører ikke selve udrulningen.
---

# Udrulning

Claude kører aldrig noget på produktionsserveren og rører ikke produktionsdatabasen. Skillen er en tjekliste, brugeren selv følger.

## Før
1. Arbejdet er committet og pushet til arbejdsgrenen, og CI (`.github/workflows/ci.yml`: typecheck, test mod rigtig Postgres, build) er grøn på commit'en. Kør så **"Promote til main"** i GitHub (Actions → Run workflow, arbejdsgrenen valgt); den flytter `main` frem, når CI er grøn, og kun fremad. VPS'en følger `main`.
2. Er der nye migrationer i `postgresStore.ts` siden sidste udrulning? Sig det højt: de køres automatisk ved opstart og kan ikke fortrydes. Tag backup først: `deploy/backup.sh` på serveren (se `docs/DEPLOY.md`).
3. Nye miljøvariabler? De står i `.env.example` og `docs/DEPLOY.md`, og `.env` på serveren rettes af brugeren (aldrig i git).

## Udrul (på VPS'en)
```
git pull && docker compose up -d --build
```
VPS'en skal stå på `main` (`git branch --show-current`); står den stadig på den gamle arbejdsgren, så skift én gang med `git fetch && git checkout main`.
En ren genstart bygger ikke klienten igen. Browseren gemmer startsiden i op til en time, så tryk Ctrl+F5.

## Efter
1. Tjek loggen og at spillet kan logges ind i.
2. Spilmesteren (CLI med abonnementet, `CLAUDE_CODE_OAUTH_TOKEN` i serverens `.env`) er afhængig af `packages/server/gm/*.md`; er de ændret, så se at næste spilmesterkørsel ser rimelig ud.
3. **Lås migrationerne**, når nye er kommet i produktion, og commit låsen:
   ```
   pnpm --filter @onlinerpg/server lock-migrations
   ```
   Låsen får en test til at fejle, hvis en udgivet migration senere ændres. Brug den aldrig til at få en fejlende test til at forsvinde.

Før en ændring af spilmesterens bibel (`packages/server/gm/*.md`): kør `pnpm --filter @onlinerpg/server gm:eval --runs 3` før og efter og sammenlign (se DESIGN 6.64). Det er brugerens kørsel, ikke Claudes.
