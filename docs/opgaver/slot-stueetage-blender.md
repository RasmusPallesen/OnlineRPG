# Opgave til den lokale session: Vampyrfyrstens slot, stueetagen i Blender

Du kører på udviklerens Windows-maskine med Blender 5.3 og Blender MCP. Læs `packages/client/CLAUDE.md` (Blender-arbejdsgangen) og afsnit 6.66 i `docs/design/05-verden-og-indhold.md` (slottets design) først. Kør `git pull` før du begynder, og arbejd på grenen `claude/eloquent-euler-bobqzm`.

## Udgangspunkt (færdigt i skyen)

- Stueetagen er en spilbar zone, `castle_ground`, med grå kassevægge. Layoutet (20 rum, døre, trapper) står i `packages/shared/src/world/castle.ts`, og murene genereres i `castleWalls.ts`. **Layoutet i koden er sandheden; ret det ikke fra Blender.** Skal et rum flyttes, så skriv det til brugeren.
- `pnpm --filter @onlinerpg/client castle-layout` skriver `art/castle/castle_ground_layout.json`: rum, døre, trapper, etagens loftshøjde og alle kasserne (`props`, med `part`: `wall`, `lintel`, `portcullis`; fakler som `torch` med `mount: "wall"`).
- Du kommer ind i spillet som administrator med `/gå slot` (chatten), uden niveau 12 og uden at gå gennem Askeheden. `/gå` alene viser zonerne.
- Koordinater som i krypten: spillets (x, y, z) med y op og z mod nord bliver Blenders (x, -z, y). x mod vest. Planen (`docs/design/img/castle-plan.svg`) er tegnet med nord opad og øst til højre.

## Mål

En realistisk model af stueetagen (kun den realistiske stil), der passer præcis til kollisionen, og som klienten viser i stedet for de grå kasser. Det er *prøven*: når stueetagen virker, bygges de tre andre etager med samme kæde, så hold kæden ren og gentagelig.

## Fremgangsmåde (følg krypten: `build_crypt.py`, `realistic-crypt.ts`, `createRealisticCrypt`)

Arbejd i faser, tag et skærmbillede efter hver, og få brugerens OK, før du går videre.

1. **Fase 1, grov form.** Nyt script `packages/client/scripts/blender/build_castle.py`, der læser `art/castle/castle_ground_layout.json` og bygger gulv (pr. rum, med rummets `kind` som farve) og kasserne som klodser farvet efter `part`. Loft sættes ikke på (kameraet ser ovenfra og bagfra); Den døde have (`kind: "courtyard"`) har intet loft og et grønt gulv. Gildesalen (`doubleHeight`) er dobbelt så høj. Gem `art/castle/castle.blend`, og tag et planbillede og et par indvendige billeder (Vestibulen, Trappehallen, Gildesalen).
2. **Fase 2, detaljer og materialer.** Først byggesættet (moduler i origo med foden på gulvet, som `build_wastes.py`): mur (huggen sten), overligger, bue, søjle, dørramme, faldgitter, fakkelholder, lysekrone, bænk, bord, reol, sarkofag, kiste, statue. Klienten stiller dem op efter layoutet. Derefter de unikke rum, i denne rækkefølge: Portbygningen, Vestibulen, Trappehallen, Gildesalen, Biblioteket, Køkkenet, så resten, og til sidst Den døde have. Stilhenvisninger står i inspirationstabellen i 6.66 (spejlsal uden spejlbilleder, blodalter i kapellet osv.).
3. **Fase 3, eksport og klient.** `--export` skriver `art/castle/castle_ground.glb` (gulv og vægge, ikke lysene), og et pakkescript `scripts/realistic-castle.ts` (som `realistic-crypt.ts`) skriver `public/models/realistic/castle_ground.glb`. Klienten får `createRealisticCastle` (som `createRealisticCrypt`), og i `game.ts` bruges den, når stilen er realistisk og `zone.look === "castle"`; kasserne af typen `block` filtreres fra, men kollisionen er uændret (kasserne er stadig i `physics.layout`). Fakler: samme `realisticFlames` som krypten.
4. **Fase 4, gennemgang i spillet.** `pnpm dev`, administratorkonto, `/gå slot`, realistisk stil. Gå fra Portbygningen igennem alle rum. Tjek: ingen genstande sidder i vejen for dørene, man går ikke igennem noget, der ser massivt ud, intet flyder, og billedhastigheden er rimelig (se budgettet).

## Rammer

- **Budget:** pak glb-filen ind til højst ca. 6 MB (krypten er 5 MB, Askeheden 2 MB); teksturer højst 1024 px; instancér byggesættet i stedet for at gentage geometri.
- **CC0:** teksturer fra Poly Haven (ligger allerede i `art/crypt/textures`), modeller fra Quaternius eller KayKit, ellers selvbygget. Ingen betalte ressourcer, ingen Sketchfab, Hyper3D, Hunyuan, Tripo, Meshy eller Uthana.
- **Ret ikke i hånden** filer, et script har skrevet (`realisticCastle…`-filer, glb, layout-JSON). Ret scriptet.
- Kun den realistiske stil ændres; de andre stile viser stadig kasserne.
- Ændres `castle.ts` (af skyen), så kør `castle-layout`, `build_castle.py -- --export` og pakkescriptet igen, ellers passer modellen ikke.

## Aflevering

Commit `build_castle.py`, `castle-layout.ts`-outputtet i `art/castle/`, `.blend`, `.glb`, pakkescriptet, klientkoden og en kort note i `docs/design/07-grafik-og-blender.md` (nyt afsnit, næste ledige nummer står i `docs/DESIGN.md`) samt en linje i indekset. Kør `pnpm typecheck` og `pnpm test`, og push til arbejdsgrenen. Skyen rører ikke `art/castle/`, `build_castle.py` eller de pakkede glb-filer, så I redigerer ikke de samme filer.
