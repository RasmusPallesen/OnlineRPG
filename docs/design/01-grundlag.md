# Grundlag: mål, stak, struktur, drift, milepæle og beslutninger

_Del af det tekniske design; indekset står i [../DESIGN.md](../DESIGN.md). Afsnitsnumrene er uændrede._

## 1. Mål og afgrænsning

**Mål for første spilbare version (MVP):**
- Log ind, opret en figur, gå rundt i én zone sammen med andre spillere.
- Se andre spillere bevæge sig og animere flydende.
- Chat (zone-chat).
- Bekæmpe simple monstre, få XP og loot, gem fremskridt.
- Én landsby, ét område udenfor med monstre, én simpel quest.

**Ikke i MVP:** handel mellem spillere, guilds, crafting, dungeons/instanser, PvP, flere zoner (kom i v0.20), mobilstyring.

**Ikke-funktionelle krav:**
- Spillet starter fra et link uden installation. Første indlæsning er under ~15 MB.
- 60 FPS på en almindelig bærbar med integreret grafik.
- Serveren bestemmer alt (server-autoritativ). Klienten må ikke kunne snyde med position, skade eller loot.
- Mål: 100+ samtidige spillere i én zone.

## 2. Teknologistak

| Lag | Valg | Begrundelse |
|---|---|---|
| Sprog | TypeScript (strict) overalt | Samme sprog og delt kode på klient og server |
| Monorepo | pnpm workspaces | Enkelt; tre pakker (se §3) |
| Klient-build | Vite | Hurtig dev-server, god håndtering af assets |
| Rendering | Three.js (`WebGLRenderer`) | Modent; vi skifter til `WebGPURenderer` senere, når vi har noget at måle på |
| Fysik/kollision | Rapier (`@dimforge/rapier3d-compat`) | Kører i både browser og Node; samme kollisionslogik begge steder |
| Netværk/server | Colyseus (Node) | Rooms, automatisk state-synkronisering, filtrering af state pr. klient |
| UI | React i et HTML-lag over canvas | Inventory, chat og quest-log er almindelig UI og hører ikke hjemme i 3D |
| Database | PostgreSQL 18 i Docker på egen server (`postgres`-driveren) | Konti, figurer, senere inventory og quests. Kun spilserveren taler med den |
| Auth | Egen, i spilserveren | Brugernavn + kodeord (scrypt). Tilfældigt sessionstoken, som serveren tjekker i `onAuth` |
| Test | Vitest | Især til delt spillogik |
| Assets | glTF/GLB, Meshopt-komprimering, KTX2-teksturer | Små filer, hurtig indlæsning |

**Bevidst fravalgt indtil videre:** ECS-bibliotek. Vi starter med simple entity-klasser og indfører et ECS (fx miniplex), hvis antallet af systemer gør det nødvendigt.

## 3. Projektstruktur

```
OnlineRPG/
├─ packages/
│  ├─ shared/        # Kode der kører begge steder
│  │  ├─ protocol/   #   beskedtyper klient <-> server
│  │  ├─ movement/   #   bevægelse/fysik-step (bruges til prediction OG på server)
│  │  ├─ data/       #   statiske definitioner: items, monstre, abilities, quests
│  │  └─ rules/      #   skadeformler, XP-kurve, level-up
│  ├─ client/        # Vite + Three.js + React-UI
│  │  ├─ engine/     #   renderer, loop, asset-loader, input
│  │  ├─ world/      #   terræn, entities, animation
│  │  ├─ net/        #   Colyseus-klient, prediction, interpolation
│  │  └─ ui/         #   React-komponenter (HUD, chat, inventory)
│  └─ server/        # Colyseus + Node
│     ├─ rooms/      #   ZoneRoom, OnlineCharacters
│     ├─ auth/       #   konti, sessioner, REST-API
│     ├─ data/       #   persistens (Store: Postgres / hukommelse)
│     └─ systems/    #   AI, kamp, loot, respawn (kommer)
└─ docs/
```

Tommelfingerregel: **kan logikken påvirke spillets udfald, ligger den i `shared` eller `server`, aldrig kun i `client`.**

## 7. Drift
- Domæne: **rpg.hookup.dk** på egen Linux-server.
- Docker Compose: spilserveren (leverer også klienten, så alt er på ét domæne) og Postgres. Foran står værtens Caddy med HTTPS. Se `docs/DEPLOY.md`.
- Database: Postgres-container med data i et Docker-volume; natlig backup med `deploy/backup.sh`.
- CI: typecheck, test og build på hvert push.

## 8. Milepæle

| # | Milepæl | Færdig når … |
|---|---|---|
| M0 ✅ | Skelet | Monorepo kører; `pnpm dev` starter klient og server; tom Three.js-scene vises |
| M1 ✅ | Gå rundt alene | Terræn, figur med animationer, tredjepersonskamera og kollision |
| M2 ✅ | Gå rundt sammen | Flere browserfaner ser hinanden; prediction og interpolation virker; zone-chat |
| M3 ✅ | Login og gem | Login, opret figur, position gemmes og indlæses igen |
| M4 ✅ | Kamp | Monstre med AI, tab-target-kamp, død og respawn, XP og level |
| M5 ✅ | Loot og inventory | Monstre dropper items; inventory-UI; udstyr påvirker stats |
| M6 ✅ | Quest og landsby | NPC'er med dialog, én kill/collect-quest, landsby med bygninger (navmesh) |
| M7 | Online | Deployet; belastningstest med 100 simulerede klienter |

## 9. Beslutninger
| Emne | Valg |
|---|---|
| Kamera | Tredjeperson |
| Grafikstil | Low-poly (til en start) |
| Multiplayer | Shared world |
| Kampsystem | Tab-target |
| Auth og database | Egen login i spilserveren + Postgres på egen server (Supabase fravalgt: for tungt at selv-hoste på en 4 GB-server, og spillet bruger kun auth og database) |

**Stadig åbent:** spillets verden – navn og tone. Klasserne følger indtil videre figurtyperne (ridder, barbar, magiker, skygge).

## 10. Versionsnoter
- **Indhold i databasen (v0.9):** migration 6 og 7 tilføjer `npcs`, `quests`, `loot_tables` og `monster_gear` med startdata. En migration kan nu være en funktion (til at lægge data ind), og tabellerne skrives som tekst og castes til `jsonb` (`::text::jsonb`), fordi `postgres`-biblioteket ellers dobbeltkoder en streng til et jsonb-felt.
- **Karakteropbygning (v0.8):** migration 5 tilføjer `characters.attributes`. Livspoint beregnes nu ud fra resiliens i stedet for 100 + 20 pr. niveau, så eksisterende figurer kan få lidt andre tal end før.
- State-schema defineres med `schema()` og `t.*` fra `@colyseus/schema` 5 (ingen decorators), så samme klasser bruges på klient og server.
- **Netværk (M2):** serveren simulerer med fast trin på 60 Hz (`setFixedTimestep`) og sender state 20 gange i sekundet. Klienten sender input samlet 20 gange i sekundet. En "kredit" pr. spiller sikrer, at ingen kan få behandlet flere input end realtid tillader (speedhack), men tillader lidt indhentning efter jitter.
- **Bit-for-bit ens simulering:** position, retning og lodret fart synkroniseres som float64, og kameraets vinkel afrundes til hele milliradianer (`quantizeYaw`) både i forudsigelsen og på serveren. Ellers kan små afrundinger få figuren til at ramme en terrænkant forskelligt og give synlige korrektioner. Det er låst fast med en test.
- **Korrektion efter hel opdatering:** klienten korrigerer først i `onStateChange`, når hele opdateringen er læst. `onChange` kan nemlig kaldes, mens felterne stadig afkodes (ny position, gammelt `ack`).
- **Interest management** er endnu ikke slået til; alle i zonen får alles state. Det kommer, når antallet af spillere kræver det.
- Rapier (`@dimforge/rapier3d-compat`) importeres dynamisk, så klienten henter den (~1,7 MB gzip) som en separat fil parallelt med resten.
- `HeightFieldFlags.FIX_INTERNAL_EDGES` er bevidst fravalgt: med den registreres en figur, der står præcis på et gitterpunkt, ikke som stående på jorden.
- Rapiers heightfield forventer højderne transponeret i forhold til vores row-major gitter og deler hver celle langs diagonalen (1,0)–(0,1). Begge dele er verificeret med raycasts, og terrænmeshet bruger samme triangulering, så grafik og kollision ligger præcist oven i hinanden.
- Figurer kolliderer kun med den statiske verden, ikke med hinanden (kollisionsgrupper), ligesom i de fleste MMO'er.
- Styring i MMO-stil: figuren vender samme vej som kameraet, når den bevæger sig; `S` går baglæns, `A`/`D` strafer.
- Udstyr: hver KayKit-model indeholder sine våben og sin hat som ikke-skinnede dele på `handslot.r`/`handslot.l`/`head`. `optimize-items.mjs` trækker dem ud som separate filer (med deres placering i forhold til knoglen), så alle figurer og monstre kan bære alt. De indbyggede dele skjules i spillet.
- Colyseus 0.18: serveren bruger `defineServer`/`defineRoom` fra `@colyseus/core`; klienten bruger `@colyseus/sdk` og `Callbacks.get(room)`.
- **Konti (M3):** REST-API under `/api` (Express i samme proces som Colyseus). Klienten sætter tokenet med `client.auth.token`, så det når `onAuth` som `context.token` og ikke ligger i join-options.
- Colyseus bruger selv lukkekoderne 4000–4010 (fx 4001 ved nedlukning); vores egne starter ved 4100.
- `postgres` v4: parametres typer bestemmes af serveren; arrays sendes med eksplicit cast (`${ids}::int[]`).
- **Animationer i lag (M4):** bevægelse kører i én `AnimationMixer`, angreb og "ramt" i en anden ovenpå. Efter den første mixer gemmes knoglernes pose, den anden lægger angrebet ovenpå, og de to blandes med en ind/ud-toning. Mens figuren bevæger sig, blandes kun overkroppen, så den kan løbe og slå på samme tid.
- GLTFLoader renser knoglenavne (`upperarm.l` → `upperarml`), så filtre på knogler skal bruge de rensede navne.
- Skeletterne har deres våben som separate filer; de ligger nu sammen med alle andre genstande i `models/items`.
- **Landsby (M6):** KayKit Medieval Hexagon-modellerne er centreret på deres grundflade på klienten (bounding box), så den kasse, serveren kolliderer med, og den model, man ser, står samme sted uanset modellens egen nulpunkt. Døren vender mod +z i alle bygningerne.
- **Progression (v0.10):** krav (niveau, quest, nøgle) på porte, NPC'er, varer, bytte og quests; nøglering uafhængig af tasken; porte i samme verden; kaptajn og konge som elitefjender; krypten. Migration 8 og `seedMissingContent` giver eksisterende databaser det nye indhold uden at overskrive noget.
- **Chat og grupper (v0.11):** `/t`, `/r`, `/g` og gruppekommandoer fortolkes på serveren; kamp-loggen er en egen fane i klienten.
- **Gruppedynamik (v0.12):** delt erfaring med gruppebonus og trivialitetsregel, delt guld og rul om udstyr af kvalitet.
- **Grupper, finpudsning (v0.13):** quest-credit til hele gruppen, invitations-pop-up og `/invite` mod mål.
