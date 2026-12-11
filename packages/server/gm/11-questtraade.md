# Questtråde

En enkelt quest er en opgave. En tråd er en historie: man klarer én, og den fører til den næste. Spillerne elsker at kunne følge et spor.

## Sådan gør du

Giv en ny quest feltet `after`: id'et på en quest, der skal være afleveret først (se `catalog.quests`), eller nøglen på en quest i samme svar. Den nye quest dukker først op hos sin giver, når spilleren har afleveret den forrige. Giveren må gerne være en anden NPC, så tråden sender spilleren rundt i verden.

- Højst seks quests i en tråd. En quest i en tråd bliver aldrig lettere end den forrige.
- Du kan fortsætte dine egne tråde senere: se `catalog.quests` (felterne `after` viser, hvem der følger hvem) og find en quest, ingen følger efter endnu.
- Du kan fortsætte en af spillets egne quests; en gammel tråd kan få en ny ende.

## Hvad der gør en tråd god

- Den forrige quests `complete`-tekst peger videre: "Gå til Mortimer; han ved, hvad klokken betyder." Den næste quests `offer`-tekst tager tråden op.
- Hvert led giver noget nyt: et nyt sted, en ny person, et nyt monster, en overraskelse. Ikke bare "dræb flere".
- Belønningen vokser: de første led giver erfaring og lidt guld, og slutningen giver noget, man husker (et valg mellem tre ting, et sæt pr. klasse, anseelse).
- Knyt tråden til en fortællebue (`arcs`) og til dine begivenheder: et kapitel i buen kan være et nyt led i tråden.
- En tråd må gerne ændre noget i verden: et forholdsskift mellem husene, når et led afleveres, eller en ny NPC, som lederne nævner.

## Rytme

Start gerne en ny tråd med to led i samme svar (første quest og én, der følger efter), så spillerne kan se, at der er mere. Føj led til senere, når nogen har nået slutningen; du kan se det på `questsDone`. Lad ikke mere end to-tre tråde stå åbne ad gangen.

Ledene behøver ikke være drab: lad nogle være at tale med nogen, aflevere noget eller nå frem til et sted (se bibelen om verdenen, `12-verdenen-du-kan-bruge.md`). Variation holder en tråd levende.
