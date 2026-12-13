# Designskitser: vampyrhoffets figurer (retning for alle fem)

Formålet er, at de fem vampyrer ser ud som fem forskellige væsener fra samme hof og kan kendes fra hinanden på 15-20 m i spillets kamera. I dag er de varianter af de samme bønder med nyt tøj, og detaljen er for fin og for flad til at ses. Brug dette dokument som facit, når I bygger eller forbedrer en model. Selve opgaven til Vampyrbruden (første hovedmodel) står i `vampyrbrud-hovedmodel-blender.md`.

## Fælles stil

- **Hoffet:** gammel, dyr og forfalden pragt. Fløjl, silke, brokade og læder i mørke farver, slidt og plettet med blod og støv. Intet er nyt; alt har været fint engang.
- **Huden:** vokshvid til askegrå med blå årer, aldrig rent hvid. Læberne er mørke, øjenhulerne sunkne, og øjnene røde og lysende.
- **Hugtænder og negle:** hugtænderne er tydelige (lidt større end i dag: ca. 3 cm i modellen), og fingrene har lange, spidse, mørke negle.
- **Farver:** hold blodrød (`#7a0f1e`), sort fløjl (`#14101a`) og bleg hud (`#c9c3c7`) som hoffets tre grundfarver; hver figur får så en egen kontrastfarve og en egen metalfarve (se nedenfor). Hold andelen af kontrastfarve under en femtedel af figurens overflade, så den virker som et accent.
- **Silhuet først:** hver figur skal have mindst to store former, der bryder det menneskelige omrids (kappe, krave, slæb, skulderstykker, hat). Testen er et sort skyggebillede på 15 m: kan man se, hvem det er?
- **Lys og glød:** øjnene og én signaturdetalje pr. figur lyser (emissivt kort inde i de eksisterende materialer, ikke et fjerde materiale).
- **Slid og blod:** blod hører hjemme ved munden, hænderne og kanten på tøjet, ikke som tilfældige pletter over det hele.

## De fem figurer

### Vampyrbrud (`vampire_bride`, niveau 16, ridder): "Den sørgende brud"
- **Idé:** en brud, der aldrig kom op ad alteret. Elegant og dødbringende.
- **Farver:** elfenben og blodrød. Kontrastfarve: sølv (slør, smykker).
- **Silhuet:** lang, flerlags kjole med en slæbende flig og et stykke flosset slør, der falder fra baghovedet over ryggen. Smal talje, spidse skuldre med en høj, åben kniplingskrave.
- **Signatur:** en blodrød rose (eller en rød lysende klunke) ved brystet og en tyk sølvkæde med en lille lysende lanterne eller et relikvieskrin ved bæltet.
- **Hår:** langt, sort, med et bølget fald, og to lange totter foran skuldrene.
- **Detaljer:** sorte kniplingshandsker med blodige fingerspidser, tåre-lignende blodspor under øjnene, revnet slør.

### Blodgarder (`vampire_guard`, 16, ridder): "Den sorte vagt"
- **Idé:** hoffets militær. Kantet, stram, disciplineret.
- **Farver:** sort og guld, med blodrød kappe. Kontrastfarve: gammelt guld (knapper, skulderstykker, krave).
- **Silhuet:** bredskuldret med store, spidse skulderstykker, en høj stående krave, en lang kappe ned over ryggen og et bælte med en stor spænde. Gerne et gardehjelmsstykke (en flad, spids kasket).
- **Signatur:** et gyldent hoffemblem (et løftet blodfad) på brystet og på kappens spænde.
- **Detaljer:** læderstøvler med metalbeslag, epauletter med frynser, slidte, men velholdte kanter.

### Blodalkymist (`vampire_alchemist`, 16, magiker): "Kemikeren"
- **Idé:** en lærd, der har glemt, hvad blod er til for, og bruger det som råstof.
- **Farver:** dyb grøn og messing, med mørk læderforklæde. Kontrastfarve: grøn glød fra flaskerne.
- **Silhuet:** en lang, smal frakke, en bred bælte-/forklædestribe med mange flasker (de stikker ud og bryder omridset), en kasket eller hat med lupbriller, og tykke handsker.
- **Signatur:** to-tre flasker, der lyser grønt eller rødt og er store nok til at ses på 15 m.
- **Detaljer:** pletter af syre og blod, messingbeslag, et bundt af skriveredskaber og reagensglas i brystlommen.

### Blodthrall (`vampire_thrall`, 14, barbar): "Slaven"
- **Idé:** en bundet tjener, svagest og mest menneskelig. Ikke herre, men ejendom.
- **Farver:** gråblå hud, snavset vinrød livré. Kontrastfarve: rust (lænker).
- **Silhuet:** foroverbøjet, med tunge lænker og afskårne kæder, der dingler fra håndleddene, og et revet livré. Ingen kappe, ingen krave, så han kan kendes på, at han er den ydmygste.
- **Signatur:** lænkerne (store, gerne med et stykke kæde, der hænger ned) og et tomt, glasagtigt blik (svagere øjenglød end de andre).
- **Detaljer:** vabler og sår, nøgne fødder eller lasede støvler, snavs og støv.

### Bibliotekaren (`vampire_librarian`, 16, elite, magiker): "Den lærde"
- **Idé:** en gammel vampyr, der har læst alt. Elite og skal ligne en.
- **Farver:** mørkeblå og guld, med gråt hår. Kontrastfarve: pergament (bøger og ruller).
- **Silhuet:** den største figur (`scale` 1,1) i en lang, tung kåbe med skulderkappe, en høj kappe-krave og et langt skæg. Et stort bogbind eller en rulle på hoften og en hat eller hætte.
- **Signatur:** en svævende eller bundet bog ved bæltet og gyldne borter langs kåbens kanter. Halvmånebriller.
- **Detaljer:** støv og edderkoppespind på skuldrene, blækpletter på fingrene.

## Kvalitetskrav (gælder alle)

1. **Tre afstande:** billederne vurderes ved 3, 8 og 15 m i spillets kamera (samme synsfelt, jf. `Engine.ts`), ikke kun i Blender.
2. **Ingen flade flader:** al stof har normalkort (folder, søm, væv), og huden har kort med porer og årer. Metal har ruhed og kanter, der fanger lyset.
3. **Ingen klip:** tøj må ikke stikke igennem benene i gå, løb og angreb (testes i spillet).
4. **Ensartet kvalitet:** hver ny figur sammenlignes med Vampyrbruden; er den dårligere, er den ikke færdig.
