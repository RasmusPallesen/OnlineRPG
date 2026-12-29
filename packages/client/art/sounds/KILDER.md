# Kilder til lydene

Alle optagelser er CC0 1.0 (fri brug, ingen kreditering krævet). `scripts/sounds/build_sounds.py` laver dem om til spillets filer.

| Filer | Ophav | Hentet fra |
|---|---|---|
| `footstep_*` og `footstep0*` | Kenney (kenney.nl), "Impact Sounds" og "RPG Audio" | npm-pakken `game-sound-effects` |
| `bee-*`, `duck-*`, `owl-*`, `rooster-*`, `wolf_howl-*` | Freesound, de CC0-mærkede klip i datasættet FSD50K | samme pakke |
| `bird-*`, `crickets-*`, `crow-1`, `forest-1`, `frog-*`, `leaves-*`, `splash-*`, `twig_snap-1`, `wing_flap-2` | OpenGameArt, CC0 | samme pakke |
| `birds_kvgarlic.ogg` | Kevin Garlic, freesound.org/people/kvgarlic/sounds/156826 | Ubuntu-pakken `blanket` 0.8.0 (licensen står i pakkens copyright-fil) |

Pakken `game-sound-effects` oplyser selv, at alle dens lyde er CC0; de enkelte Freesound- og OpenGameArt-sider er ikke slået op.
Cikader, græshopper, gøg, spætte, lærke, kronhjort og isens sang er syntetiseret i scriptet.

## Kampens lyde (`kamp/`)

Alle er CC0 1.0 fra den samme pakke. `scripts/sounds/build_combat.py` lægger dem i lag og laver dem om til `public/sounds/kamp`.

| Filer | Ophav |
|---|---|
| `impact*`, `knifeSlice*`, `drawKnife*`, `cloth*` | Kenney (kenney.nl), "Impact Sounds" og "RPG Audio" |
| `gasp-*`, `pig-*`, `matchstick-*` | Freesound, de CC0-mærkede klip i datasættet FSD50K |
| resten | OpenGameArt, CC0 |

Våbnenes sus, magiens klange, niveaufanfaren, ånder, rotter, harer og en del af de andre stemmer er syntetiseret i scriptet.
