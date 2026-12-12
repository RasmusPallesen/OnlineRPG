# Opgave til den lokale session: gargoylen (realistisk stil)

Du kører på udviklerens Windows-maskine med Blender 5.3 og Blender MCP. Læs `packages/client/CLAUDE.md` (Blender-arbejdsgangen og "Figurer og monstre"), afsnit 6.70 i `docs/design/05-verden-og-indhold.md` (hoffet) og afsnit 6.72 i `docs/design/07-grafik-og-blender.md` (vampyrerne: samme fremgangsmåde) først. Kør `git pull` før du begynder, og arbejd på grenen `claude/eloquent-euler-bobqzm`.

## Udgangspunkt

- Gargoylen (`kind: "gargoyle"`, niveau 15, `model: "gargoyle"`, `scale: 1,2`, `speed: 0,7`) vogter Trappehallen (to stk.) og Mausoleet. Den har ingen våben og slår med klørne (`attackAnimation: "1H_Melee_Attack_Chop"`), og 12 % af slagene bedøver. Den er langsom, tung og sej; den skal se ud, som om den vejer et ton.
- I de andre stile bruger klienten i dag skeletkrigeren som stedfortræder (`KAYKIT_MONSTER_STAND_IN` i `src/engine/assets.ts`). Du ændrer ikke de andre stile.
- Gargoylen er en tobenet figur på det samme Unreal-skelet som de andre (65 knogler), så alle animationer passer, og du bruger samme fremgangsmåde som `build_zombie.py` og `build_vampires.py`: **nyt script, `scripts/blender/build_gargoyle.py`, aldrig rettelser i hånden i de skrevne filer.** Start fra `art/monsters/monster_base.blend`.
- Reglerne for skelettet gælder uændret: ingen Edit Mode på `Armature`, ingen ny roll, ingen nye, slettede eller omdøbte knogler, ingen Apply af drejning eller skala. Budget: ca. 15.000 trekanter, 3 materialer, teksturer højst 1024 px, højde ca. 1,8 m (monstret har `scale` 1,2, så den bliver ca. 2,2 m i spillet), front mod -Y.

## Udseende

Levende sten, en klassisk kirkegargoyle: bred, bøjet, med knyttede muskler hugget i grå sten.

- **Krop:** brug grundfilens Superhero-krop som form (skabelon) og gør den bredere i skuldre og brystkasse, med lidt foroverbøjet holdning kun i selve formen (skelettets positur må ikke ændres). Ingen tøj. Huden er sten: lysegrå til skifergrå, med revner, afskallede kanter, mos- og lavpletter i folderne, og en svag rødlig glød i revnerne omkring brystet (vampyrfyrstens besjælende magi).
- **Hoved:** bred pande, to krumme horn bagud, kraftig kæbe med nedadvendte hugtænder, flad næse, ingen hår. Øjnene er to hule skåle med rødlig glød (eget materiale, så de kan lyse; se nedenfor).
- **Hænder og fødder:** grove klør, tykke tæer, tydelige knoer. Håndfladerne skal kunne lukke sig i animationerne uden at klippe igennem: hold fingrene korte og kantede.
- **Vinger:** to store, foldede lædervinger af sten, hængende fra skulderbladene og lukkede om ryggen (spændvidde lukket ca. 0,5 m ud til hver side). De skal **ikke** kunne flaksende; de er foldet og stive. Brug en tyk, ribbet vingeprofil, ikke tynde flader (tynde flader klipper og flimrer). Bind dem stift: `Vinge_l@spine_03` og `Vinge_r@spine_03`.
- **Hale:** kort, tyk stenhale (ca. 0,6 m), bundet stift til `pelvis` (`Hale@pelvis`). Skelettet har ingen halebones, så den svinger ikke med; hold den kort og tæt på kroppen, så det ikke ses.
- **Sokkel (valgfri, kun hvis den ikke klipper):** et par stumper af en brækket sokkel om anklerne, som om den lige har revet sig løs. Ellers udelad.
- **Silhuet:** den skal kunne kendes fra 15-20 m i spillets kamera: vingerne og hornene giver den et bredt, takket omrids; sørg for, at horn og vinger er store nok til at ses på afstand.

## Materialer (præcis 3)

| Materiale | Indhold |
|---|---|
| `Gargoyle_Sten` | Krop, hoved, klør, horn, vinger og hale i ét atlas på højst 1024 px: grå sten med revner, afskalning, mos og en smule rød glød i revnerne. Ruhed højt, ikke metallisk. Brug Poly Haven CC0-sten (fx en grå klippe eller gammel mur, `art/crypt/textures` har nogle) som grundlag, ellers selvbygget støj. |
| `Gargoyle_Oejne` | Kun øjenskålene: rød emissiv. Eget materiale, så resten ikke lyser. |
| `Gargoyle_Sokkel` | Sokkelstumper og lavpletter, hvis du bruger dem; ellers en lysere sten til tænder og klør, så de skiller sig ud. |

Alt tilfældigt kommer fra et fast frø, så scriptet giver det samme hver gang.

## Fremgangsmåde

Arbejd i faser, tag et skærmbillede efter hver fase (front, bagfra og siden, i A-positur), og få brugerens OK, før du går videre.

1. **Fase 1, grov form.** `build_gargoyle.py --fase 1`: krop, hoved, horn, vinger og hale som klodser/simple former med gråt materiale. Tjek silhuetten og at delene sidder rigtigt på skelettet.
2. **Fase 2, detaljer og materialer.** Hugget sten på kroppen, klør, ansigt, revner, tekstur og de tre materialer. Hold dig under budgettet.
3. **Fase 3, bind, eksportér, test og pak:**
   ```
   blender -b packages/client/art/monsters/gargoyle.blend -P packages/client/scripts/blender/bind_and_export.py
   ```
   Uden `--rebind`. Testen skal sige "OK: animationerne passer". Det pakker `public/models/realistic/monsters/gargoyle.glb` og skriver `src/engine/realisticMonsters.ts` (ret den ikke i hånden).
4. **Fase 4, se den i spillet.** `pnpm dev`, administratorkonto, `/gå slot`, realistisk stil, og gå til Trappehallen (0, -29) og Mausoleet. Tjek: figuren står ret, den ikke klipper igennem vingerne i gå-, løbe-, angrebs- og dødsanimationerne (vingerne må gerne sidde tæt på ryggen), hornene og øjnenes glød kan ses fra kameraet på 15-20 m, og den ser tung ud ved hastighed 0,7.

## Rammer

- **CC0 og gratis:** teksturer fra Poly Haven, figurdele fra Quaternius/KayKit eller selvbygget. Ingen betalte ressourcer og ingen Sketchfab, Hyper3D, Hunyuan, Tripo, Meshy eller Uthana.
- **Kun den realistiske stil** ændres.
- **Skyen rører ikke** `art/monsters/gargoyle*`, `build_gargoyle.py` eller de pakkede glb-filer, så I redigerer ikke de samme filer.
- Kasselayoutet i `art/castle/` og `build_castle.py` er stadig din; gargoyler til brystværn eller statuer i selve slottet er en senere opgave.

## Aflevering

Commit `build_gargoyle.py`, `art/monsters/gargoyle.blend` og `.glb`, `public/models/realistic/monsters/gargoyle.glb` og `realisticMonsters.ts`. Skriv en kort note i `docs/design/07-grafik-og-blender.md` (nyt afsnit, næste ledige nummer står i `docs/DESIGN.md`) og en linje i indekset. Kør `pnpm typecheck` og `pnpm test`, og push til arbejdsgrenen.

Skyens del bagefter: ingen. Monstrets `model` er allerede `"gargoyle"`, så den nye model vises af sig selv i den realistiske stil, når filen er pakket (stedfortræderen i `KAYKIT_MONSTER_STAND_IN` gælder kun de andre stile, og den lader skyen stå).
