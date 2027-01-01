---
name: ny-evne
description: Tilføjer en ny evne (formular, buff, debuff, crowd control) til en klasse i OnlineRPG, med de rigtige steder, test og balance. Brug når brugeren vil have en ny evne, en ny statuseffekt eller ændre klassernes evner.
---

# Ny evne

Evner er data. Det meste sker i `packages/shared/src/combat/`; serveren afgør alt, klienten viser.

1. **Statuseffekt (hvis evnen lægger en på):** tilføj id'et i `StatusId`-unionen og en linje i `LIST` i `statuses.ts` (navn, beskrivelse, varighed, `harmful`, effekter som `dealt`/`taken`/`speed`/`stun`/`absorb`/`tick`). Svækkelser og rustningsbrud får `family` (`armor_break` eller `weaken`), så de ikke ganges sammen; kun den stærkeste i en familie tæller.
2. **Evnen:** tilføj id'et i `AbilityId`, en post i `ABILITY_LIST` i `abilities.ts` (felterne står forklaret i `AbilityDef`) og id'et i `CLASS_ABILITIES` for klassen. Evner i en linje og krydsstile hører i `classLines.ts` (se DESIGN 6.187). Genbrug en `animation` fra en lignende evne.
   - Målet: `enemy`, `ally`, `self` eller `area`. En `area`-evne med skadelige statuser, skade eller `taunt` rammer fjenderne omkring en; ellers gruppen (`apply: [{ status, to: "group" }]`).
   - Støtte rammer makkere gennem `allyTarget` i `ZoneWorld`; har man et monster som mål, rammer den monstrets offer i gruppen (assist).
3. **Nye virkninger** (noget datafelterne ikke kan udtrykke) kommer som et felt på `AbilityDef` og håndteres i `performAbility` i `packages/server/src/game/ZoneWorld.ts` (se `cleanse` som eksempel).
4. **Handlingslinjen** har 24 pladser (12 + 12 med Alt); nye evner lægges automatisk på første ledige plads. En klasse må højst have `ACTION_BAR_SLOTS + 2` evner (testen i `stats.test.ts`).
5. **Tests:** en server-test i `packages/server/src/game/abilities.test.ts` (brug `add`, `ready`, `mobs`, `groupOf`; fyld ressourcen op med `state.resource = state.maxResource`, hvis flere evner bruges i træk) og evt. en statustest i `statuses.test.ts`.
6. **Balance:** kør skillen `balance` og kig på støttetabellen. Monstre skalerer ikke med spillerens niveau (fast regel).
7. Slut med skillen `afslut-arbejde`.
