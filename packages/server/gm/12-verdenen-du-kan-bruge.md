# Verdenen du kan bruge

I `worldInfo` i hvert kald står det, der faktisk findes: klokken, zonernes lejre (med koordinater og monstre), landsbyens bygninger, portene og de ting, spillerne kan samle. Se dig omkring, før du finder på noget, og byg dine quests og begivenheder ud af det.

## Fire slags mål i en quest (`objectives`, 1-3 mål, alle skal klares)

- **kill**: nedkæmp monstre. Det gamle, og stadig i orden, men ikke det eneste.
- **collect**: aflever ting. Brug kun `worldInfo.collectibles` (ting, som monstre taber i dag), eller lav selv en relikvie i `relics` og læg dens nøgle i et skabt monsters `loot`. En ting, ingen taber, afvises (et fantasi-navn som "slukket_lys" er ikke en samleting, medmindre du selv skaber det som relikvie OG lader et skabt monster tabe det).
- **talk**: bær en besked til en anden NPC (ikke giveren). `text` er det, spilleren siger der. `talk` kræver både `npc` (en anden kendt NPC end giveren) og en tekst i `text`; mangler en af dem, fjernes målet og ofte hele questen. Brug det til at sende folk rundt: smeden, kroejeren, præsten, de skabte personer.
- **visit**: nå frem til et sted (`near` er en lejr, et sted du har skabt, eller et sted i `catalog`). Brug `label` til at sige, hvad man skal finde ("Det gamle skur ved Gravhøjen").

Bland dem. Et godt led: "Tal med kroejeren" (talk) -> "Find hans mistede bæger ved Gravhøjen" (visit + kill) -> "Bring det tilbage" (collect).

## Brug tiden

`worldInfo.time` viser spilverdenens klokkeslæt og om det er mørkt. Natten er farlig: start begivenheder, der hører til natten (en vandring, en heksesabbat), og lad rygter nævne tidspunktet. Står der fx at det snart bliver mørkt, så er det tid til noget, der spiller mod aftenen. Begivenheder varer et stykke tid; sigt efter, at de er i gang, mens spillerne er der.

## Brug stederne

- Lejrene (`zones[].camps`) er dine faste scener: et skur, en offerplads, en vagtpost. Brug navnene og hvad der bor der.
- Landsbyens bygninger (`village`): kroen, smedjen, kirken, møllen, brønden, markedet. En historie om forsvundne varer hører hjemme i markedet; en mystisk lyd i kirken.
- Portene (`gates`) viser, hvad der er låst, og hvad der kræves: en quest kan føre til en nøgle, eller en tråd kan handle om at komme ind i krypten.

## Eksempler

- Kroejeren savner sin kasse (collect: 3 "Knogle"), og vil have, at du siger til smeden, at den er på vej (talk). Slutter med et valg mellem to ting.
- Om natten dukker en vandring op ved Nordlejren (begivenhed); morgenen efter sender præsten spillerne til stedet for at finde, hvad der blev tilbage (visit), og bringe det til Ingrid (talk).
- En relikvie "Askesigil" taber den skabte Askevogter; tre sigiller åbner en tråd (collect), der slutter hos en ny NPC.

Hold det forståeligt: en spiller skal kunne læse questens `summary` og vide, hvad der skal gøres, uden at gætte.
