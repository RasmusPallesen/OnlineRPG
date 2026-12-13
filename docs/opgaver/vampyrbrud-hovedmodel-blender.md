# Opgave til den lokale session: Vampyrbruden som hovedmodel (høj kvalitet)

Du kører på udviklerens Windows-maskine med Blender 5.3 og Blender MCP. Læs `packages/client/CLAUDE.md`, afsnit 6.72 i `docs/design/07-grafik-og-blender.md` og `docs/opgaver/vampyr-designskitser.md` (designet for Vampyrbruden står dér). Kør `git pull` før du begynder, og arbejd på grenen `claude/eloquent-euler-bobqzm`.

## Hvorfor

Brugeren er ikke tilfreds med vampyrmodellerne: de er for flade og ens og ses ikke fra afstand (flad, kegleformet kjole, hår som en kasket, ingen relief, ingen silhuet). Vampyrbruden bliver **hovedmodellen**: den bygges til den kvalitet, de andre fire bagefter måles mod. Gør den derfor ordentligt, ikke hurtigt.

## Rammer

- Samme skelet som de andre: Quaternius' skelet fra `human_female` / `monster_base.blend`; ingen Edit Mode på `Armature`, ingen ny roll, ingen nye, slettede eller omdøbte knogler, ingen Apply af skelettets drejning eller skala. `bind_and_export.py` uden `--rebind`; testen skal sige "OK: animationerne passer".
- **Kun scripts:** udvid `scripts/blender/build_vampires.py` (eller lav `build_vampire_bride_hero.py`, hvis det bliver for stort); aldrig rettelser i hånden i skrevne filer.
- **Budget (hævet for hovedmodellen):** op til **ca. 25.000 trekanter**, **3 materialer** (Hud, Dragt, Haar; emissive felter ligger i teksturerne, ikke i et fjerde materiale), teksturer højst 1024 px, ca. 1,7 m, front mod -Y. Flere monstre kommer i samme rum (to Vampyrbrude i Spejlsalen), så hold dig til tallene.
- CC0 og gratis kilder (Poly Haven, Quaternius, KayKit) eller selvbygget. Ingen betalte ressourcer og ingen Sketchfab, Hyper3D, Hunyuan, Tripo, Meshy eller Uthana.
- Skyen rører ikke `art/monsters/vampire_*` og `build_vampires.py`.

## Det, der skal være anderledes end i dag

1. **Normal- og AO-kort bagt fra en højdetaljeret model.** Byg en high-poly version (subdivision og skulpt: folder i kjolen, kniplingsmønster, sømme, årer i huden, ar, kniplingskanten) og bag normal og AO ned til lowpoly-modellen. Normalkortene findes allerede i pakken (`Dragt` har normal og ORM), så de overlever pakning; tjek efter pakning, at de vises i spillet (ikke kun i Blender).
2. **Kjolen er flerlags, ikke en kegle.** Mindst tre lag (underkjole, overkjole, slæbende flig), hver bundet blødt til bækken og lår med vægte, der lader benene bevæge sig uden at stikke igennem. Slæbet ligger bagved og må gerne ligge lidt på jorden (hold det over gulvet, så det ikke klipper). Kanten er ujævn og flosset, og stoffet har folder bagt ind i normalkortet. Test med et håndstillet skridt og i gang- og løbeanimationen.
3. **Slør og hår som hårkort/kort med alfa.** Sløret falder fra baghovedet over ryggen. Håret er langt, sort og bølget med to lange totter foran skuldrene; bygg det af hårkort med alpha-klip (`alphaMode: MASK`; tjek, at klientens materiale viser det rigtigt) og bind det til `Head`, `neck_01` og `spine_03`. Mere volumen end i dag.
4. **Silhuet:** en spids, åben kniplingskrave, spidse skuldre, smal talje, kæde og lanterne eller relikvieskrin ved bæltet. Sort silhuettest på 15 m skal være tydelig.
5. **Ansigt og hud:** vokshvid til askegrå hud med blå årer og sunkne øjenhuler, mørke læber, **større hugtænder (ca. 3 cm)**, blodtåre-spor under øjnene, røde lysende øjne (emissivt kort), blod ved munden og på fingerspidserne. Lange, spidse, mørke negle.
6. **Signaturdetaljer (se designskitsen):** en blodrød rose eller lysende klunke ved brystet og kæden med lanternen. De skal lyse svagt (emissivt kort), så de ses på afstand.
7. **Tøj og metal:** sorte kniplingshandsker (bare fingerspidser), brokade eller fløjl i kjolen med et mønster i teksturen, sølvknapper og -kæder med ruhed og kanter, der fanger lyset (`ORM`-kort).
8. **Udstyrets tint:** brystplade og skinner farver kun dragten (`Dragt`), ikke hud og hænder. Behold den adskillelse, som scriptet allerede laver (`…_Body`, `…_Legs`).

## Fremgangsmåde

Arbejd i faser og få brugerens OK på et skærmbillede mellem dem:
1. **Silhuet og former** (kjolens lag, slør, hår, krave, kæde) som grove former. Sort silhuet fra 15 m i spillets kamera, front/side/bag.
2. **High-poly og bagning** (normal/AO) og teksturer (hud, dragt, hår, emissive felter).
3. **Bind, test og pak** (`bind_and_export.py` uden `--rebind`).
4. **I spillet** (`pnpm dev`, administratorkonto, `/usynlig`, `/gå slot`, Spejlsalen ved (-20, -29)): tre afstande (3, 8, 15 m), i gang, løb, angreb og død, og tint fra rustning. Skærmbilleder med Vampyrbruden ved siden af en uændret Blodgarder, så forskellen kan ses.

## Aflevering

Commit scriptet/scripts, `art/monsters/vampire_bride.blend` og `.glb`, `public/models/realistic/monsters/vampire_bride.glb` (og `realisticMonsters.ts`, hvis pakkeskriptet ændrer den). Skriv en note i `docs/design/07-grafik-og-blender.md` (nyt afsnit; næste ledige nummer står i `docs/DESIGN.md`; plus en linje i indekset) med antal trekanter, filstørrelse, hvad der er bagt, og hvad du lærte, som de næste fire figurer skal gøre ens. Kør `pnpm typecheck` og `pnpm test`, og push. Sig til, hvis noget i klienten (normal map, alfa-hår, emissive felter, farvning) ikke vises som i Blender; det retter skyen.
