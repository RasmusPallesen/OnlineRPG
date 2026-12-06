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

Åbn klienten i to faner for at se to spillere i samme zone.

## Styring

| Input | Handling |
|---|---|
| `W` `A` `S` `D` / piletaster | Bevæg dig (figuren vender samme vej som kameraet) |
| `Mellemrum` | Hop |
| `Shift` (hold) | Gå i stedet for at løbe |
| Træk med venstre eller højre museknap | Drej kameraet |
| Scrollhjul | Zoom |

## Scripts

| Kommando | Hvad den gør |
|---|---|
| `pnpm dev` | Starter klient (Vite) og server (tsx watch) samtidig |
| `pnpm build` | Bygger klient til `packages/client/dist` og server til `packages/server/dist` |
| `pnpm start` | Starter den byggede server |
| `pnpm typecheck` | TypeScript-tjek af alle pakker |
| `pnpm test` | Kører tests (Vitest) |
| `pnpm assets:characters <sti>` | Optimerer KayKit-figurerne til `packages/client/public/models` (se nedenfor) |

## Struktur

```
packages/
  shared/   Kode og typer der deles af klient og server (state-schema, konstanter, regler)
  server/   Colyseus-spilserver (Node)
  client/   Three.js-klient med React-UI
```

## Grafik og licenser

Figurerne er fra [KayKit Adventurers Character Pack 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) af Kay Lousberg (CC0). De er optimeret med `scripts/optimize-characters.mjs`: animationer ligger én gang i `animations.glb`, og alt er Meshopt-komprimeret (ca. 14 MB → 1,4 MB). For at gendanne filerne:

```bash
git clone --depth 1 https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 /tmp/kaykit
pnpm assets:characters /tmp/kaykit/addons/kaykit_character_pack_adventures/Characters/gltf
```

Terræn, træer, sten og ruiner genereres i kode (`packages/shared/src/world`).

## Konfiguration

| Variabel | Hvor | Standard |
|---|---|---|
| `PORT` | server | `2567` |
| `VITE_SERVER_URL` | klient (build-tid) | `ws://<samme host>:2567` |
