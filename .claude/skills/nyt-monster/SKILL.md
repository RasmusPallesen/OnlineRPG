---
name: nyt-monster
description: Tilføjer et nyt monster eller en ny monstermodel i OnlineRPG, fra data (monsterSeed) til realistisk Blender-model. Brug når brugeren vil have et nyt monster, en ny skeletvariant eller en ny fjende i et leje.
---

# Nyt monster

**Fast regel:** hvert monster har sit eget faste niveau; monstre skalerer aldrig med spillerens niveau.

## Data (kan gøres i cloud-sessionen)
1. Monsterets data og `model` står i `packages/shared/src/combat/monsterSeed.ts`; spawn i lejre og zoner i `packages/shared/src/world/` (`spawns.ts`, `wastes.ts`, `crypt.ts`). Loot og indhold: `docs/CONTENT.md`. Ændringer i databasens indhold kommer som en NY migration i `packages/server/src/data/postgresStore.ts`, aldrig som en ændring af en gammel (migrationslåsen og en hook vogter det).
2. Har monsteret allerede en model (`skeleton_warrior`, `skeleton_mage`, `skeleton_rogue`, `skeleton_minion`, `human_male`, `human_female`, `zombie`), er der ikke mere at gøre i grafikken; andre stile bruger KayKit-figurerne.
3. Tests: `packages/server/src/game/spawns.test.ts` og `packages/shared/src/combat/stats.test.ts` tjekker, at lejre og data hænger sammen.

## Ny realistisk model (kræver Blender; det er Windows-maskinens arbejde)
Cloud-sessioner kan ikke åbne Blender-vinduet. Arbejdet følger Blender-afsnittet i `CLAUDE.md` (faser med skærmbillede og brugerens OK, rør aldrig skelettet, budget 15.000 trekanter, `bind_and_export.py`, test "OK: animationerne passer"). Det, der virker, skal ende som et script i `packages/client/scripts/blender/`.
- Filerne, scriptet skriver (`src/engine/realisticMonsters.ts` m.fl.), må ikke rettes i hånden; en hook afviser det. Kun den session, der ændrede kilden, pakker og committer dem, så to maskiner ikke rammer de samme genererede filer.
- Kun CC0-kilder (Quaternius, Poly Haven, KayKit). Ingen betalte generatorer eller modeller uden udtrykkelig godkendelse.

Slut med `afslut-arbejde`.
