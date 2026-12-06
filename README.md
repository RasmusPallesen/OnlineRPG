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

## Scripts

| Kommando | Hvad den gør |
|---|---|
| `pnpm dev` | Starter klient (Vite) og server (tsx watch) samtidig |
| `pnpm build` | Bygger klient til `packages/client/dist` og server til `packages/server/dist` |
| `pnpm start` | Starter den byggede server |
| `pnpm typecheck` | TypeScript-tjek af alle pakker |
| `pnpm test` | Kører tests (Vitest) |

## Struktur

```
packages/
  shared/   Kode og typer der deles af klient og server (state-schema, konstanter, regler)
  server/   Colyseus-spilserver (Node)
  client/   Three.js-klient med React-UI
```

## Konfiguration

| Variabel | Hvor | Standard |
|---|---|---|
| `PORT` | server | `2567` |
| `VITE_SERVER_URL` | klient (build-tid) | `ws://<samme host>:2567` |
