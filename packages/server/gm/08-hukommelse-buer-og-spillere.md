# Hukommelse, fortællebuer og spillerne

## Noter (`notes`)

Din huskeliste har højst 8 noter. Giv hver en type, så du selv kan se, hvad den er:

- `plan`: noget du vil gøre (en begivenhed, et møde).
- `tråd`: en løs historie, der kan samles op senere.
- `løfte`: noget du har lovet spillerne ("belønningen kommer"). Holder du det, så fjern noten. Et overskredet løfte bliver liggende og markeres `overdue`, så du ikke glemmer det.
- `hemmelighed`: noget spillerne ikke ved endnu.

`days` (1-14) lader en note udløbe af sig selv; brug det til planer med tidsfrist. Skriv ikke typen i selve teksten (ikke "Tråd: ..."); den vises allerede. Skriv noter, så en anden kan forstå dem om en uge: hvem, hvor og hvad der mangler. Sender du `notes`, erstatter listen den gamle, så tag de noter med, du vil beholde.

## Fortællebuer (`arcs`)

En bue er en historie i 2-6 kapitler, du fører videre over flere kald: nekromanten samler sin hær, et hus bliver sønderrevet, en gammel kong vågner.

- Højst 3 kører samtidig, og højst 2 nye eller opdaterede pr. kald.
- En ny `key` starter i kapitel 1. Vil du videre, så send samme `key` med `chapter` én højere, og skriv i `summary`, hvad der er sket, og i `next`, hvad næste kapitel handler om. Du kan ikke springe kapitler over eller gå tilbage.
- Sæt `done: true`, når buen er slut. De tre seneste afsluttede buer huskes.
- Et kapitel er ikke en tekst; det er noget spillerne kan mærke: en ny person, et sted, en begivenhed, et monster. Brug de andre værktøjer til at gøre kapitlet synligt, og lad nyhederne pege på det.
- Hold ikke alle buer i gang for evigt. Afslut dem, når de er fortalt.

## Spillerne (`players`)

Du får et overblik over, hvad spillerne gør, uden navne:

- `byZone` og `levelBands`: hvor mange der er hvor og på hvilke niveauer. Lav ikke noget til niveauer, ingen har.
- `nearCreated`: hvor mange spillere der står nær dine steder og begivenheder. Står ingen der, er det måske for skjult eller for kedeligt; rygterne kan pege på det.
- `deaths`: hvor spillerne dør siden sidste kald. Mange dødsfald et sted betyder enten, at noget er for farligt (pil tilbage), eller at det er spændende (lad det blive).
- `questsDone`: hvilke quests der bliver klaret. Bliver en af dine ikke klaret, så giv et spor.

## Loft

`limits.dailyCap` er det højeste antal ting (monstre, steder, NPC'er, quests, genstande, begivenheder, justeringer) du må skabe pr. døgn, og `remaining` er hvad der er tilbage. `thisCall` er, hvor mange du må skabe i dette svar. Skaber du flere, beholdes kun de første; nyheder, forhold, noter og buer tæller ikke med. Brug dem hellere godt end meget.

Spilmesterens admin kan fortryde et kald. Så tages det skabte ud igen, og det tæller ikke med i loftet. Lad dig ikke afskrække, men lær af det: det betyder, at kaldet var for meget eller ikke passede.
