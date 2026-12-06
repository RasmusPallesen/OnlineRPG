# OnlineRPG

Browserbaseret high fantasy online RPG i low-poly stil. Tredjepersonskamera, delt verden.

Se [docs/DESIGN.md](docs/DESIGN.md) for det tekniske design og milepælene.

## Kom i gang

Kræver Node 22.12+ og pnpm 10 (`corepack enable` giver dig den rigtige pnpm).

```bash
pnpm install
pnpm dev
```

- Klient: http://localhost:5173
- Spilserver (Colyseus): ws://localhost:2567

Opret en konto og en figur, og gå ind i verden. Åbn klienten i en privat fane med en anden konto for at se to spillere i samme zone.

Uden `DATABASE_URL` gemmes konti og figurer kun i hukommelsen og forsvinder, når serveren genstarter. Vil du bruge en rigtig Postgres under udvikling:

```bash
DATABASE_URL=postgres://bruger:kode@localhost:5432/rpg pnpm dev
```

Serveren opretter selv tabellerne (migrationer kører ved opstart).

Vil du prøve med netværksforsinkelse, så start med `COLYSEUS_LATENCY=150 pnpm dev` (rundtur i ms).

## Styring

| Input | Handling |
|---|---|
| `W` `A` `S` `D` / piletaster | Bevæg dig (figuren vender samme vej som kameraet) |
| `Mellemrum` | Hop |
| `Shift` (hold) | Gå i stedet for at løbe |
| Træk med venstre eller højre museknap | Drej kameraet |
| Scrollhjul | Zoom |
| `Tab` / klik på en figur | Vælg mål (Tab skifter mellem monstre foran dig) |
| `Esc` | Fravælg mål (eller luk samtalen, figuren, tasken eller questloggen) |
| `1` `2` `3` | Brug evner (angreb, kraftigt angreb, helbred); de koster energi eller mana |
| `4` | Drik en helbredende drik |
| `F` / klik | Tal med den nærmeste person i landsbyen, eller saml bytte op fra et glimtende lig |
| `B` eller `I` | Taske og udstyr (klik: brug/tag på, eller sælg hos en handelsmand; træk: flyt; højreklik: smid væk) |
| `C` | Figuren: attributter og fordeling af frie point (3 pr. niveau) |
| `L` | Questloggen |
| `Enter` | Skriv i zone-chatten (`Enter` sender, `Esc` lukker) |

## Scripts

| Kommando | Hvad den gør |
|---|---|
| `pnpm dev` | Starter klient (Vite) og server (tsx watch) samtidig |
| `pnpm build` | Bygger klient til `packages/client/dist` og server til `packages/server/dist` |
| `pnpm start` | Starter den byggede server |
| `pnpm typecheck` | TypeScript-tjek af alle pakker |
| `pnpm test` | Kører tests (Vitest). Med `TEST_DATABASE_URL` sat køres databasetestene også mod Postgres (databasen tømmes!) |
| `pnpm assets:characters <sti>` | Optimerer KayKit-figurerne til `packages/client/public/models` (se nedenfor) |
| `pnpm assets:monsters <sti>` | Optimerer KayKit-skeletterne (monstre og deres animationer) |
| `pnpm assets:items <eventyrere> <skeletter>` | Laver én model pr. våben, skjold og hat fra begge KayKit-pakker (`models/items`) |
| `pnpm assets:village <sti>` | Optimerer landsbyens bygninger og ting fra KayKit Medieval Hexagon (`models/village`) |

## Struktur

```
packages/
  shared/   Kode og typer der deles af klient og server (state-schema, konstanter, regler)
  server/   Colyseus-spilserver (Node)
  client/   Three.js-klient med React-UI
```

## Grafik og licenser

Figurerne er fra [KayKit Adventurers Character Pack 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) af Kay Lousberg (CC0). De er optimeret med `scripts/optimize-characters.mjs`, som også laver præsten ud fra den hættede skygge med en omfarvet tekstur: animationer ligger én gang i `animations.glb`, og alt er Meshopt-komprimeret (ca. 14 MB → 1,4 MB). For at gendanne filerne:

```bash
git clone --depth 1 https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 /tmp/kaykit
pnpm assets:characters /tmp/kaykit/addons/kaykit_character_pack_adventures/Characters/gltf
```

Monstrene er fra [KayKit Skeletons Character Pack 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0) (CC0). De har samme skelet som eventyrerne og bruger derfor de samme animationer; kun de få skelet-specifikke ligger i `skeleton-animations.glb`:

```bash
git clone --depth 1 https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0 /tmp/skeletons
pnpm assets:monsters /tmp/skeletons/addons/kaykit_character_pack_skeletons
```

Våben, skjolde og hatte fra begge pakker ligger som separate små modeller i `models/items`, så alle figurer og monstre kan bære alt:

```bash
pnpm assets:items /tmp/kaykit/addons/kaykit_character_pack_adventures /tmp/skeletons/addons/kaykit_character_pack_skeletons
```

Landsbyens bygninger og ting er fra [KayKit Medieval Hexagon Pack 1.0](https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0) (CC0):

```bash
git clone --depth 1 https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0 /tmp/hex
pnpm assets:village /tmp/hex/addons/kaykit_medieval_hexagon_pack
```

Terræn, træer, sten og ruiner genereres i kode (`packages/shared/src/world`); landsbyens placeringer står i `village.ts`.

## Drift

Spillet kører i produktion med Docker Compose (spilserver + Postgres, med Caddy foran til HTTPS). Se [docs/DEPLOY.md](docs/DEPLOY.md) for en trin-for-trin-guide til `rpg.hookup.dk`.

I produktion leverer spilserveren også klienten, så alt kører på ét domæne. Under udvikling kører klienten på Vite (port 5173) og serveren på port 2567.

## Konfiguration

| Variabel | Hvor | Standard |
|---|---|---|
| `PORT` | server | `2567` |
| `CLIENT_DIST` | server | `packages/client/dist` (leveres kun, hvis mappen findes) |
| `DATABASE_URL` | server | Ingen: data gemmes kun i hukommelsen. Påkrævet når `NODE_ENV=production` |
| `POSTGRES_PASSWORD` | `.env` (Docker Compose) | Påkrævet; bruges til både Postgres-containeren og `DATABASE_URL` |
| `DOMAIN` | `docker-compose.yml` / `.env` | `rpg.hookup.dk` |
| `VITE_SERVER_URL` | klient (build-tid) | Udvikling: `ws://<host>:2567`. Produktion: samme domæne som siden |
