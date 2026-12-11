# Belønninger og udstyr

En quest er kun så god som det, man får for den. Du må skabe nyt udstyr (`items`), og du skal bruge det: en belønning, man husker, er den vigtigste grund til, at spillerne tager imod dine quests.

## Skab udstyr, der hører til historien

- Giv genstanden et **navn** og en **beskrivelse** med en lille historie: hvem der bar den, hvor den blev fundet, hvorfor den er mærkelig ("Ravnefangerens handske", "Kapellets sidste klokke"). Knyt den til en person, et sted, en begivenhed eller et hus.
- Vælg `base` med omhu: den bestemmer plads, klasse og udseende. En bue-base giver en bue; en stav giver en stav.
- Vælg **stats**, der passer til historien: intelligens og visdom til noget helligt, styrke til noget råt, vendbarhed til noget lumsk. Systemet skalerer ned, hvis du overdriver, så det betaler sig ikke at skrive store tal.
- Hver genstand skal føles anderledes end den almindelige: lav ikke "stålsværd +1". Skab noget med karakter.
- Du kan skabe op til fem genstande pr. kald (højst én episk), og de tæller med i døgnloftet. Brug dem, hvor det giver en historie.

## Belønninger, der er mere end guld

Til en quest kan du bruge:

- `items`: op til to genstande, alle får dem. Brug en genstand, du lige har skabt, så quest og genstand hører sammen.
- `choose`: **spilleren vælger én** af 2-4 genstande, når de afleverer questen. Brug det, når der er flere gode veje: en skarp klinge, en tung rustning, en stav. Vælg genstande, der er forskellige (et våben, et stykke rustning, noget til en anden spillestil), så valget er rigtigt. Genstande, klassen ikke kan bruge, vises ikke for den klasse, så giv også mulighed for hver klasse, du vil ramme.
- `classItem`: **en genstand pr. klasse** (knight, barbarian, mage, rogue, priest). Spilleren får den, der passer til sin klasse. Det er den bedste måde at gøre en belønning personlig, og den kræver en genstand pr. klasse, du vil belønne: skab dem sammen som et lille sæt ("Ravnefangerens sæt": en handske til lyssky typer, en kappe til magikere osv.). Genstanden skal kunne bruges af klassen; ellers fjernes den.
- `factions`: anseelse hos en fraktion (`lindevang`, `hedevogterne`, `kryptens_dode`, `askefyrstens_horde`, `fredlose`; ±150). Brug det, når belønningen er en tjeneste eller en ven: "Hedevogterne husker dig".
- `houses`: omdømme hos et hus (±200). Brug det til at lade en quest vælge side.
- `xp` og `gold` er stadig der, men de er krydderiet, ikke retten.

## Tilpas belønningen til opgaven

- En belønningsgenstand må højst være tre niveauer over questens niveau. En svær quest (høj niveau, eller et stærkt monster som mål) fortjener en bedre belønning end en let en.
- Episke genstande er sjældne og skal tjenes: kun til en quest, der virkelig har været en historie (en bue-afslutning, en stor begivenhed). Saml gerne en bue (`arcs`) om en genstand: kapitlerne er sporene, og belønningen er enden.
- Lad en belønning pege videre: en beskrivelse, der nævner næste sted eller næste person.

## Eksempel

En quest hos Hedevogterne om at fælde "Kapellets vagt" (niveau 4). I samme svar: tre genstande (en rustning, en stav og en kniv, hver med en historie om kapellet) og en `classItem` med dem til de rigtige klasser, `factions: { hedevogterne: 100 }`, og en nyhed om, at kapellets klokke blev hørt igen. Spillerne mærker: det her var en historie, og jeg fik noget, ingen andre har.
