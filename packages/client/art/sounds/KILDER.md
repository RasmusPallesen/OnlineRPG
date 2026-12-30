# Kilder til lydene

Spillets lydeffekter er skabt med **ElevenLabs** (modellen `eleven_text_to_sound_v3`, betalt plan) den 30/12-2026, og nye laves på samme måde.

- **De rå optagelser ligger ikke i git.** Repoet er offentligt, og [vilkårene](https://elevenlabs.io/sound-effects-terms) tillader brug i et spil, men ikke, at lydene deles enkeltvis eller som en samling. Læg dem i `art/sounds/kilder` (står i `.gitignore`), eller peg på mappen med `ELEVENLABS_KILDER`.
- `scripts/sounds/takes.txt` har id'et på hver optagelse i ElevenLabs. En linje er en gruppe; optagelse nr. 2 i gruppen `impacts.blade` hedder `impacts.blade-2.wav`.
- `scripts/sounds/build_sounds.py` (natur, fodtrin, vejr) og `build_combat.py` (kamp) vælger, klipper og pakker dem.

## Tidligere kilder (bruges ikke længere)

Filerne i denne mappe og i `kamp/` er fra den første udgave af lydene (CC0). De står her, så en gammel lyd kan hentes frem igen.

Alle optagelser er CC0 1.0 (fri brug, ingen kreditering krævet).

| Filer | Ophav | Hentet fra |
|---|---|---|
| `footstep_*` og `footstep0*` | Kenney (kenney.nl), "Impact Sounds" og "RPG Audio" | npm-pakken `game-sound-effects` |
| `bee-*`, `duck-*`, `owl-*`, `rooster-*`, `wolf_howl-*` | Freesound, de CC0-mærkede klip i datasættet FSD50K | samme pakke |
| `bird-*`, `crickets-*`, `crow-1`, `forest-1`, `frog-*`, `leaves-*`, `splash-*`, `twig_snap-1`, `wing_flap-2` | OpenGameArt, CC0 | samme pakke |
| `birds_kvgarlic.ogg` | Kevin Garlic, freesound.org/people/kvgarlic/sounds/156826 | Ubuntu-pakken `blanket` 0.8.0 (licensen står i pakkens copyright-fil) |

Pakken `game-sound-effects` oplyser selv, at alle dens lyde er CC0; de enkelte Freesound- og OpenGameArt-sider er ikke slået op.
Cikader, græshopper, gøg, spætte, lærke, kronhjort og isens sang er syntetiseret i scriptet.

### Kampens lyde (`kamp/`)

Alle er CC0 1.0 fra den samme pakke.

| Filer | Ophav |
|---|---|
| `impact*`, `knifeSlice*`, `drawKnife*`, `cloth*` | Kenney (kenney.nl), "Impact Sounds" og "RPG Audio" |
| `gasp-*`, `pig-*`, `matchstick-*` | Freesound, de CC0-mærkede klip i datasættet FSD50K |
| resten | OpenGameArt, CC0 |

Våbnenes sus, magiens klange, niveaufanfaren, ånder, rotter, harer og en del af de andre stemmer er syntetiseret i scriptet.
