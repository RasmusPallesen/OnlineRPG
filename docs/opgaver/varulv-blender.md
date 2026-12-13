# Opgave til den lokale session: varulven (realistisk stil)

Du kører på udviklerens Windows-maskine med Blender 5.3 og Blender MCP. Læs `packages/client/CLAUDE.md` (Blender-arbejdsgangen og "Figurer og monstre"), afsnit 6.70 i `docs/design/05-verden-og-indhold.md` (hoffet) og afsnit 6.72 i `docs/design/07-grafik-og-blender.md` (vampyrerne: samme fremgangsmåde). Opgaven ligner `docs/opgaver/gargoyle-blender.md`; læs den også, hvis den ikke er lavet endnu. Kør `git pull` før du begynder, og arbejd på grenen `claude/eloquent-euler-bobqzm`.

## Udgangspunkt

- Varulven (`kind: "werewolf"`, niveau 15, `model: "werewolf"`, `scale: 1,15`) holder til i Den døde have (flokke på tre, lejren `den_doede_have` ved (0, 40)). Den har ingen våben og slår med klørne (`attackAnimation: "1H_Melee_Attack_Slice_Diagonal"`); 30 % af slagene giver blødning. Den er hurtig i angrebet (interval 1,9 s) og går i flok (social aggro 16 m).
- I de andre stile bruger klienten i dag skeletkrigeren som stedfortræder (`KAYKIT_MONSTER_STAND_IN` i `src/engine/assets.ts`). Du ændrer ikke de andre stile.
- Varulven er en **tobenet, oprejst/halvt foroverbøjet** figur, så den bygges på det samme Unreal-skelet (65 knogler) som de andre, og alle animationer passer. En firbenet ulv kan ikke bruge skelettet og er ikke målet. Brug samme fremgangsmåde som `build_zombie.py` og `build_vampires.py`: **nyt script, `scripts/blender/build_werewolf.py`, aldrig rettelser i hånden i de skrevne filer.** Start fra `art/monsters/monster_base.blend`.
- Reglerne for skelettet gælder uændret: ingen Edit Mode på `Armature`, ingen ny roll, ingen nye, slettede eller omdøbte knogler, ingen Apply af drejning eller skala. Budget: ca. 15.000 trekanter, 3 materialer, teksturer højst 1024 px, højde ca. 1,8 m (monstret har `scale` 1,15, så den bliver ca. 2,1 m i spillet), front mod -Y.

## Udseende

En varulv midt i forvandlingen: et skræmmende, muskuløst væsen, der stadig kan genkendes som en oprejst krop med en ulvs hoved og pels.

- **Krop:** brug grundfilens Superhero-krop som form og gør den bredere og mere sehnet: store skuldre, smal talje, kraftige lår. Hold den "oprejst" (skelettets positur må ikke ændres), men form ryg, nakke og skuldre, så den ser foroverbøjet ud, fx med et løftet skulderparti og hovedet fremme. Pels dækker det meste af kroppen; bar, rynket hud kun på maven og brystet. Rester af tøj er en mulighed: revne bukser (korte, flossede) i mørk stof, så den er forvandlet ud af sit tøj, men intet tøj på overkroppen.
- **Hoved:** ulvehoved med aflang snude, åben kæbe med synlige tænder, spidse ører, gule lysende øjne. Hold hovedet stort nok til at kunne ses på afstand. Ingen hår/skæg; pelsen fortsætter ned over nakken som en manke.
- **Hænder og fødder:** hænder med lange klør (de skal kunne lukke sig i animationerne uden at klippe igennem; hold fingrene korte nok), fødder som ulvefødder med tykke tæer og klør (bind som almindelige fødder).
- **Pels:** brug modelleret pels i skudder/kamme og en tekstur af pels, ikke partikler (partikler kommer ikke med i glb). Kamme på ryggen, underarmene og lårene, så silhuetten bliver ujævn. Farve: mørkegrå til sortbrun med lysere grå kam på brystet, snavset og sammenklistret, blodpletter ved snuden.
- **Hale:** busket hale (ca. 0,7 m), bundet stift til `pelvis` (`Hale@pelvis`). Skelettet har ingen halebones, så den svinger ikke; hold den kort og tæt på kroppen.
- **Silhuet:** den skal kunne kendes fra 15-20 m i spillets kamera: spidse ører, snude, kam på ryggen og de lange arme giver omridset.

## Materialer (præcis 3)

| Materiale | Indhold |
|---|---|
| `Varulv_Pels` | Pelsen på krop, arme, ben, hale og nakke: mørkegrå/sortbrun, med lyse og mørke skud og snavs. Ruhed højt, ikke metallisk. Tekstur på højst 1024 px; brug en Poly Haven CC0-pelstekstur eller en selvbygget tekstur (støj og striber). |
| `Varulv_Hud` | Snuden, tandkødet, tænderne, klørne og de bare områder (bryst og mave): lys, rynket hud, tænder og klør i elfenben, blod. Her må der gerne være blodpletter. |
| `Varulv_Oejne` | Kun øjnene: gul emissiv, så de lyser (og kun dem). |

Revne bukser lægges i `Varulv_Pels` (mørkt stof malet ind i atlasset) for at holde antallet af materialer nede. Alt tilfældigt kommer fra et fast frø, så scriptet giver det samme hver gang.

## Fremgangsmåde

Arbejd i faser, tag et skærmbillede efter hver fase (front, bagfra og siden, i A-positur), og få brugerens OK, før du går videre.

1. **Fase 1, grov form.** `build_werewolf.py --fase 1`: krop, hoved med snude og ører, klør, hale og en grov manke som klodser med gråt materiale. Tjek silhuetten og at delene sidder rigtigt på skelettet.
2. **Fase 2, detaljer og materialer.** Pels (kamme og skud), ansigt, tænder, bukser, tekstur og de tre materialer. Hold dig under budgettet.
3. **Fase 3, bind, eksportér, test og pak:**
   ```
   blender -b packages/client/art/monsters/werewolf.blend -P packages/client/scripts/blender/bind_and_export.py
   ```
   Uden `--rebind`. Testen skal sige "OK: animationerne passer". Det pakker `public/models/realistic/monsters/werewolf.glb` og skriver `src/engine/realisticMonsters.ts` (ret den ikke i hånden).
4. **Fase 4, se den i spillet.** `pnpm dev`, administratorkonto, `/gå slot`, realistisk stil, og gå til Den døde have (0, 40) (brug `/usynlig`, hvis du vil kigge i fred). Tjek: figuren står ret, pelsen og snuden klipper ikke igennem skuldre og hals i gå-, løbe- og angrebsanimationerne, klørne rammer ikke kroppen, øjnenes glød og de spidse ører kan ses på 15-20 m, og tre varulve i flok er til at kende fra hinanden i silhuet.

## Rammer

- **CC0 og gratis:** teksturer fra Poly Haven, figurdele fra Quaternius/KayKit eller selvbygget. Ingen betalte ressourcer og ingen Sketchfab, Hyper3D, Hunyuan, Tripo, Meshy eller Uthana.
- **Kun den realistiske stil** ændres.
- **Skyen rører ikke** `art/monsters/werewolf*`, `build_werewolf.py` eller de pakkede glb-filer, så I redigerer ikke de samme filer.
- Varulvens hastighed er ikke en modelsag; den er i dag som en spiller. En hurtigere varulv er en senere kodeopgave i skyen.

## Aflevering

Commit `build_werewolf.py`, `art/monsters/werewolf.blend` og `.glb`, `public/models/realistic/monsters/werewolf.glb` og `realisticMonsters.ts`. Skriv en kort note i `docs/design/07-grafik-og-blender.md` (nyt afsnit, næste ledige nummer står i `docs/DESIGN.md`) og en linje i indekset. Kør `pnpm typecheck` og `pnpm test`, og push til arbejdsgrenen.

Skyens del bagefter: ingen. Monstrets `model` er allerede `"werewolf"`, så modellen vises af sig selv i den realistiske stil, når filen er pakket.
