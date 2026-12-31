# Indhold i databasen: monstre, bytte og spawns

Alt om konkrete monstre står i databasen og ikke i koden: stats, niveau, xp, angreb, udseende, sjældne varianter, bytte, udstyr og hvor og hvor ofte de dukker op. Koden kender kun *reglerne* (kamp, aggro, bytte-rulning), ikke et eneste monster. Serveren læser indholdet ved start (renset af `sanitizeContent`; en fejlbehæftet række springes over og giver en `[indhold]`-advarsel i loggen), og klienterne henter monstrene fra serveren, før man går ind. **Ændringer kræver, at serveren genstartes** (`docker compose restart game`).

| Tabel | Hvad |
|---|---|
| `monsters` | ét monster pr. række: stats, niveau, xp, angreb, model, størrelse, sjælden variant |
| `loot_tables` | penge (i sølv; monstret har 35 % på sig) og bytte-linjer pr. monster (`monster_kind` = monstrets `id`). Udstyr falder sjældnere end linjens chance, se 6.165 |
| `monster_gear` | hvad monstret bærer (og taber): chance og vægtet liste pr. plads |
| `spawns` | hvor, hvor mange og hvor hurtigt monstre dukker op (se docs/design/05-verden-og-indhold.md, afsnit 6.21) |

## Kolonner i `monsters`

| Kolonne | Betydning |
|---|---|
| `id` | unikt id (`a–z`, tal og `_`, fx `grave_hound`); bruges af `spawns.members[].kind`, `loot_tables.monster_kind`, `monster_gear.monster_kind` og quests (`{"type":"kill","monster":"grave_hound"}`) |
| `name`, `level`, `max_hp`, `xp` | navn, niveau, livspoint og erfaring ved drab (før justering for niveauforskel) |
| `damage_min`, `damage_max`, `attack_range`, `attack_interval` | skade pr. angreb, rækkevidde (m) og sekunder mellem angreb |
| `aggro_radius`, `social_radius` | afstand hvor det selv angriber, og hvor langt væk fraktionsfæller kommer til hjælp (tom = standard 14, 0 = kalder ikke) |
| `speed`, `on_hit` | fast fart (0,2-1, tom = normal) og en status, et ramt angreb kan lægge på spilleren: `{"status":"plague","chance":0.35,"duration":15}`. Tikkende statuser (blødning, gift) kræver `value`, skaden pr. tik (hver 2. sekund): `{"status":"bleeding","chance":0.3,"duration":10,"value":9}`; uden den gør de ingen skade |
| `leech` | blodsug, 0-1: andelen af den skade monstret gør, det selv bliver helbredt for (migration 25) |
| `faction` | en af spillets fraktioner (`kryptens_dode`, `askefyrstens_horde`, …). `fraktionslos` hører ikke til nogen: den slår kun igen, og et drab flytter ingen anseelse (6.146) |
| `traits` | særlige evner som JSON (migration 32), bl.a. `{"neutral":true}` (angriber aldrig af sig selv, men slår igen, uanset fraktion) og `{"guard":true}` (vagt: angriber rivaliserende fraktioner og det, der er fjendtligt af natur, og bliver angrebet af dem). En vagt kan ikke også være neutral. `{"heavy":[…]}` er tunge angreb med varsel (migration 37, afsnit 6.149): `name`, `radius` (m), `angle` (grader; 360 er hele vejen rundt), `windup` (sekunder varsel, mindst 1), `cooldown`, `damage` (gange den almindelige skade), `animation`, og valgfrit `below` (kun under denne andel af livet) og `status` (`{"id":"slowed","duration":4}`). En bane i stedet for en vifte har `width` (m), et stormløb også `"charge":true`, og `from` er den mindste afstand til målet. Migration 38 (6.151 og 6.152): `mind` (`mindless`, `beast`, `pack`, `cunning` eller `trained`; uden den gælder fraktionens), `support` (formularer med `name`, `kind` heal/buff/ward/control, `cast`, `cooldown`, `range` og enten `heal`, som er andelen af livet, eller `status`; buff også `radius`), `poise` (`{"share":0.3,"seconds":6}`, knæk-bjælken) og `selfSeconds` på en fase. En ny boss: tag Grashks `traits` (`GRASHK` i `combat/tacticsSeed.ts`) som skabelon |
| `attack_animation`, `projectile` | animationsnavn; `bolt`, `shadow`, `frost`, `holy` eller tom (nærkamp) (`frost` og `holy` fra migration 27) |
| `model`, `scale` | modelfilen i `models/monsters/` (uden `.glb`; tom = samme som `id`) og størrelse (1 = et almindeligt skelet) |
| `models` | valgfri liste af modelfiler (migration 27), fx `["frostalf_mage_male","frostalf_mage_female"]`; hvert monster får fast én af dem ud fra sit id, så et leje får både kvinder og mænd |
| `elite`, `rare`, `drop_boost` | elite (guldnavn), sjælden (lilla navn), og gange chancen for at dets udstyr falder |
| `respawn` | sekunder til pladsen fyldes igen (en spawn-rækkes egen `respawn` vinder) |
| `rare_variant`, `rare_chance` | id på den sjældne udgave, en plads med dette monster kan fødes som, og chancen pr. fødsel (0–1; tom = 0,7 %). Drab på varianten tæller som drab på monstret i quests |

Tallene i tabellen er de endelige: der ligger ingen skjult sværhedsfaktor i koden. Vil man gøre alle monstre sejere, ændrer man `max_hp`/`damage_*`, fx `update monsters set max_hp = round(max_hp * 1.1)`.

## Vagter: NPC'er, der kæmper

Kolonnen `npcs.bank` (migration 47) gør en NPC til bankør: hos den kan man åbne kontoens bankboks (6.167).

Kolonnen `npcs.guard` (migration 36) gør en NPC til vagt. Den peger på en monstertype med `{"guard":true}` i `traits`, som giver niveau, liv, skade og syn; navn, udseende og udstyr er NPC'ens egne. Typerne `lindevang_guard` (niveau 5), `floddal_guard` (8), `heath_guard` (12) og `caravan_guard` (13) findes i forvejen:

```sql
update npcs set guard = 'lindevang_guard' where id = 'ingrid';
```

Giv NPC'en et våben i `mainHand`, ellers slår den svagt. Falder den, er den tilbage efter monstertypens `respawn` (60 sekunder), og imens kan man ikke tale eller handle med den. En NPC med `requires` kan ikke være vagt, fordi den ikke er den samme for alle.

## Eksempel: et nyt monster

```sql
insert into monsters (id, name, faction, level, max_hp, damage_min, damage_max, attack_range, attack_interval,
                      aggro_radius, xp, attack_animation, model, scale)
values ('grave_hound', 'Gravhund', 'kryptens_dode', 3, 90, 5, 8, 2.2, 1.5, 9, 60,
        '1H_Melee_Attack_Chop', 'skeleton_minion', 0.8);

insert into loot_tables (monster_kind, gold_min, gold_max, entries)
values ('grave_hound', 1, 3, '[{"items":["bone"],"chance":0.8,"count":[1,2]}]');

insert into spawns (id, zone, x, z, radius, mode, members, max, respawn, jitter)
values ('hundehul', 'start', 5, 5, 4, 'fixed', '[{"kind":"grave_hound","count":2}]', 2, 45, 0.2);
```

Kolonnen `active` (migration 35) begrænser rækken til en tid: `{"time":"night"}`, `{"seasons":["vinter"]}` eller begge dele, som begge skal passe. `time` er `day` eller `night`, og årstiderne hedder `forår`, `sommer`, `efterår` og `vinter`. Tom = altid (6.145).

Kolonnen `territory` (migration 40) giver rækken et revir at gå rundt i, fx `{"route":[[0,0],[60,10],[40,70]],"together":true}`. Felterne står i afsnit 6.156. Tom = de bliver ved deres plads. Et monster truer fremmede, når det har `"territorial":{"radius":12,"say":"*knurrer*"}` i `traits`.

Genstart serveren, og hundene dukker op. Pegepinde i en række (en genstand, der ikke findes, et monster der er slettet, en ukendt fraktion) fjerner kun den række og giver en advarsel.

## Startdata

Første gang (og for hver ny række, der kommer til i en senere version) lægger serveren spillets standardindhold i tabellerne (`seedMissingContent`; kilden er `shared/src/combat/monsterSeed.ts` og `items/loot.ts`). Det er kun en engangskopi: hver række lægges én gang, så det man selv ændrer eller sletter, bliver ved at gælde. Spillet læser aldrig monstre fra de filer i drift.
