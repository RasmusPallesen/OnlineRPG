---
name: balance
description: Kører balance-simulatoren i OnlineRPG og læser resultatet: skade/helbredelse pr. klasse og linjer samt støttetabellen. Brug efter ændringer i evner, statuser, våben eller klassedata, eller når brugeren vil vide, om klasserne er i balance.
---

# Balance

```
pnpm --filter @onlinerpg/server balance
```
Tager under et minut. Scriptet er `packages/server/scripts/balance.ts`.

## Læs den sådan
- **Første tabel:** DPS, HPS, største slag og "tomme %" (hvor ofte ressourcen er løbet tør) pr. klasse, færdig opsætning og niveau. Linjerne i en klasse sammenlignes med `pnpm --filter @onlinerpg/server lines <klasse>`, som også bruger kæder og åbninger.
- **Støttetabellen** (en ridder-makker ved siden af; gennemsnit over 60 s): fjendens ekstra skade taget, fjendens mindre skade, makkerens ekstra skade, makkerens mindre skade taget, skjold og et DPS-ækvivalent for tre makkere (skade ×1, mindre skade taget ×0,5). Egen DPS + støtte-DPS skal ligge nogenlunde ens på tværs af klasserne; rene støtteklasser må gerne have lavere egen DPS.
- Rotationen er enkel og sparer ressource til støtte; "tomme %" over ca. 60 er en klasse, der ikke kan følge sin egen rotation.

## Før og efter
Kør før ændringen, gem tallene, kør igen efter, og sammenlign (niveau 10 og 15 er de vigtigste). Skriv forskellen i noten i `docs/design/04-kamp-og-klasser.md`. Tal er et første bud; en rigtig gruppekamp kan afvige (simulatoren kender hverken trussel, undvigelse eller bevægelse). Justér data (kraft, varighed, pris, nedkøling), ikke simulatoren, for at få balancen til at passe.
