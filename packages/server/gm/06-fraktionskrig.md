# Fraktionskrig mellem monstre

Når to fraktioner hører til huse, der er i krig (forholdet er under -50), angriber deres monstre hinanden, så snart de ser hinanden. I dag gælder det Kryptens døde (Vampyrfyrstens kult), Askefyrstens horde (Drageordenen) og De fredløse (Tyvenes lav), når forholdene mellem husene er dårlige. Du ser, hvilke par der er i krig lige nu, i `world.factionsAtWar`.

## Hvad det betyder

- De kæmper kun mod hinanden, hvis de står tæt nok på hinanden til at se hinanden. Normalt gør de ikke det, fordi fraktionerne bor i hver sin zone eller lejr.
- Slaget er ægte: monstrene mister liv og kan dø, og de vender tilbage efter den normale tid. Spillerne får ingen erfaring eller bytte for det, de ikke selv har dræbt.
- Slås der nær en spiller, tager monstrene stadig spilleren, hvis de ser vedkommende.
- Kommer husene i fred (forholdet over -50), holder de op.

## Sådan sætter du det i gang

Brug en begivenhed (`events`): lad bølgen bestå af monstre fra en fraktion, der er i krig med den lejr, du placerer begivenheden ved (`near`). Katalogets `spawns` viser, hvilke fraktioner hver lejr har. Bølgen står lige uden for lejren, og kampen begynder af sig selv.

- Passer fraktionerne ikke til noget sted, får du ingen kamp. Det er okay at vælge en bølge fra den samme fraktion, hvis du blot vil have et trusselsbillede.
- Giv kampen en historie: hvorfor går Ordenen mod gravhøjen nu? Det du skriver i `startNews`, er det, spillerne læser.
- Spillerne kan vælge at slutte sig til den ene side eller udnytte forvirringen. Du behøver ikke gøre noget mere.
