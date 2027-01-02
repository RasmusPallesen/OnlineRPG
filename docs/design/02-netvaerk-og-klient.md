# Netværksarkitektur og klientens opbygning

_Del af det tekniske design; indekset står i [../DESIGN.md](../DESIGN.md). Afsnitsnumrene er uændrede._

## 4. Netværksarkitektur

### 4.1 Model
- **Server-autoritativ** med fast tick på **20 Hz** (50 ms).
- Klienten sender **input**, ikke positioner: `{ seq, dt, moveX, moveZ, jump, cameraYaw }`.
- Serveren kører det samme bevægelseskode (`shared/movement`) og broadcaster resultatet.

### 4.2 Egen figur: client-side prediction
1. Klienten anvender input lokalt med det samme (så det føles responsivt).
2. Input gemmes i en buffer med sekvensnummer.
3. Når serveren svarer med "bekræftet position efter input #N", sammenlignes den med klientens forudsigelse. Ved afvigelse sættes positionen til serverens, og input efter #N afspilles igen (reconciliation).

### 4.3 Andre spillere og monstre: interpolation
- Klienten viser andre entities ~100 ms "bagud" og interpolerer mellem de to seneste server-snapshots. Det giver flydende bevægelse trods 20 Hz.

### 4.4 Shared world og skalering
- **Én Colyseus-room pr. zone** (`ZoneRoom`). MVP har én zone.
- **Interest management:** zonen opdeles i et grid (fx 32×32 m celler). Hver klient modtager kun state for entities i de omkringliggende celler (Colyseus `StateView`). Det holder trafikken nede, når der er mange spillere.
- Zoneskift: klienten forlader én room og joiner en anden; serveren gemmer figuren imellem (v0.20, se §6.16).
- Skalering ud over én proces: flere Node-processer med Colyseus' Redis-driver. Det er ikke nødvendigt i MVP.

### 4.5 Hvad der synkroniseres
| Data | Hvordan |
|---|---|
| Position, rotation, animationstilstand, HP | Colyseus schema-state (delta-komprimeret) |
| Chat, kamphændelser ("X ramte Y for 12"), loot-popups | Enkeltbeskeder (`room.send` / `broadcast`) |
| Inventory, quest-log, stats | Kun til ejeren (filtreret state eller beskeder) |

## 5. Klient

### 5.1 Game loop
- `requestAnimationFrame` til rendering; **fast simuleringstrin på 60 Hz** til lokal prediction (akkumulator-mønster), så bevægelsen er deterministisk i forhold til serverens kode.

### 5.2 Tredjepersonskamera
- Orbit-kamera bag figuren: højreklik/træk roterer, scroll zoomer (2–12 m).
- **Højre museknap** (`MouseLook.ts`): mens den holdes nede, låses og skjules musepilen (Pointer Lock), så man kan dreje uden at ramme skærmens kant, og kameraet drejer dobbelt så hurtigt som med venstre knap (`RIGHT_BUTTON_BOOST = 2`). Pilen kommer tilbage samme sted, når knappen slippes, ved Esc og når vinduet mister fokus. Afviser browseren låsen, skjules pilen stadig.
- **Kamerakollision:** raycast fra figur til kamera; kameraet trækkes ind, hvis en mur er i vejen.
- WASD bevæger figuren relativt til kameraets retning.

### 5.3 Grafik (low-poly)
- Flat/toon shading (`MeshToonMaterial` eller `MeshLambertMaterial`), få farver pr. model og farvepaletter via teksturer.
- Én retningsbestemt sol med skygger (cascaded eller bare tæt på spilleren), hemisfærelys og tåge til dybde.
- Ydelse: `InstancedMesh` til træer, sten og græs; LOD for afstand; mål under ~300 draw calls.
- Udgangspunkt for assets: frie CC0-pakker i low-poly stil (fx Quaternius og KayKit), senere egne modeller. Alt skal være glTF med navngivne animationer (`Idle`, `Run`, `Attack`, `Death` …).

### 5.4 Terræn
- MVP: heightmap-terræn genereret fra et billede + vertex colors. Samme heightmap bruges af serveren til kollision (Rapier heightfield).
- Senere: verden bygget i Blender eller en simpel egen editor og eksporteret som glTF.

### 5.5 UI
- React-rod oven på canvas. Klik går igennem til spillet, medmindre de rammer et UI-panel.
- Komponenter: HUD (HP/mana, action bar), target frame, chat, inventory, quest-log, karaktervindue.
- Spiltilstand eksponeres til React via en lille store (`ui/store.ts`), som net-laget opdaterer.
- Før spillet: login/opret konto og valg/oprettelse/sletning af figurer (`ui/Menu.tsx`), via REST-API'et under `/api`.

### 6.204 Jævn gang på terrænet

Gangen hakkede, så det lignede lag, men server og klient var enige. Fejlen lå i selve bevægelsen: ved kanten mellem to af terrænets trekanter taber Rapiers figurcontroller af og til næsten hele trinnet, så figuren flytter sig 0-3 cm i stedet for 10. Kameraet følger figuren, og derfor hakkede hele billedet. Det skete mest på næsten fladt terræn: ca. 31 gange i minuttet omkring Floddal og 13 i Lindevang.

- **Resten af trinnet tages med det samme:** mangler mere end halvdelen af et trin på jorden, og har ingen rekvisit (træ, sten, mur) stoppet figuren, kører `CharacterBody.step` kollisionen en gang til med det, der mangler. Det sker i den delte kode, så server og klient stadig er enige. De samme løb gav bagefter 2 stop mod 37 ved Floddal og 0 mod 28 i Lindevang.
- **Fravalgt:** et større `normalNudgeFactor` hjalp kun delvist og lod figuren sitre, når den stod stille. At slå tyngdekraften fra på jorden fjernede hakkene, men figuren mistede oftere jordkontakten.
- **Jorden længere fremme gøres klar på forhånd:** kollisionen i de store zoner bygges i felter på 64 m, og et nyt felt kostede op til 16 ms i ét stræk midt i løbet. Klienten regner nu felterne inden for 44 m ud i bidder på ca. 1 ms pr. billede (`ZonePhysics.prepareAhead`), og det længste trin på to minutters løb gennem Ravneskoven faldt til ca. 3 ms. `prepare` bygger stadig selv det, der mangler, så kollisionen er den samme. Serveren bygger som før.
