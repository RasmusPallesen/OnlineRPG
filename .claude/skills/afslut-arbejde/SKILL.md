---
name: afslut-arbejde
description: Afslutter et stykke arbejde i OnlineRPG efter projektets faste rækkefølge: typecheck, test, note i DESIGN.md, commit og push. Brug når en ændring er færdig, eller brugeren siger "afslut", "commit og push" eller "gør færdig".
---

# Afslut et stykke arbejde

Følg rækkefølgen, og stop ved første fejl (ret den, kør forfra).

1. `git status`: kun det, der hører til arbejdet. Ingen løse filer i repoet (skærmbilleder, testscripts hører til i scratchpad). Aldrig `.env` eller nøgler.
2. `pnpm typecheck`, derefter `pnpm test`. Fejler en test, så sig det med outputtet; skjul, spring over eller slet den aldrig for at få grønt. Kendt tilfældig test: `crowdControl.test.ts` ("skræk … eliter modstår") kan svigte sjældent; kør igen, og nævn det.
3. En kort note i det emnedokument i `docs/design/`, ændringen hører til: nyt afsnit `6.x` (næste ledige nummer, står i `docs/DESIGN.md`) eller et punkt under et eksisterende. Tilføj en linje i indekstabellen i `docs/DESIGN.md` og opdatér "næste ledige nummer". Skriv hvad og hvorfor, i flere sætninger, ikke en liste over filer.
4. Er der kommet en migration i produktion? Det afgør udrulningen (se skillen `udrul`), ikke denne.
5. Commit på grenen `claude/eloquent-euler-bobqzm`. Besked på dansk, en kort overskrift og evt. forklaring. Afslut med de to linjer fra systemets attribution (Co-Authored-By og Claude-Session). Ingen modelnavne i selve beskeden.
6. `git push -u origin claude/eloquent-euler-bobqzm` (ved netværksfejl op til 4 forsøg). Lav ikke en pull request, medmindre brugeren beder om det.
7. Skriv til brugeren på dansk: hvad er lavet, hvad er kontrolleret (og hvad ikke, fx "ikke set i browseren"), og at det først kommer i produktion, når "Promote til main" er kørt i GitHub (efter grøn CI); derefter `git pull && docker compose up -d --build` på VPS'en + Ctrl+F5. Push aldrig selv til `main`.
