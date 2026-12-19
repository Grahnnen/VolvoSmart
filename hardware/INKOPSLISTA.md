# VolvoSmart – inköpslista, utgåva 2

Gäller Volvo 945 (1997) med Volvo Flygmotor 091-B. Målet är att starta och stoppa värmaren från appen och se om den går.

**Volvo 945 med 4G och Kjell 87049** · [Kopplingsschema](volvo-945-utan-opto.svg) och [offlineguide med hålbild och mätsteg](VolvoSmart-945-4G.pdf). För övervakat prov med motorn av. VBUS till A2, GND till A6 och GPIO18 till A10. Vid bilprovet ansluts 87049 till lödsidan på VBUS och GND med USB urkopplad. Lossa båda OUT-ledningarna före USB. USB-uttaget i avsnitt C behövs inte med 87049. Koppla aldrig in båda matningarna samtidigt.

**Tidigare bygge är ett [USB-test utan optoisolator](kopplingsschema-utan-opto.svg).** Inga nya delar behövs för Wi-Fi-testet. Delarna för bilinstallation och batterimätning längre ner är planerade. Återkopplingen är ännu inte löst.

## A. LilyGO (beställs först, 1–4 veckors leverans)

| Antal | Vad | Kommentar |
|---|---|---|
| 1 | LilyGO **T-A7670E R2 With GPS [Q334]** ([lilygo.cc](https://lilygo.cc/products/t-sim-a7670e), $32,89 utan frakt) | Välj exakt den varianten i listan. **Inte** "A7670G" eller "A7670SA", de är för andra delar av världen. I lådan: kortet, LTE-antenn, GPS-antenn, strömkabel PH2.0 och två stiftlister. Batteri och SIM ingår inte. |

Kontrollerat mot LilyGO:s sida och dokumentation (december 2026):

- **Nät:** LTE band 1, 3, 5, 7, 8 och 20 samt 2G 900/1800. Telia kör 4G på bland annat band 3, 7 och 20 (band 20 = 800 MHz, som ger bäst täckning på landet). Det fungerar.
- **SIM:** bara nano-SIM.
- **Ström:** går på USB-C utan batteri, men strömkällan måste klara **2 A i topp** och hålla 5 V, annars stänger kortet av sig. Därför uttag på minst 2,4 A och en kort, bra kabel.
- **Sätt inget 18650-batteri i hållaren.** Litiumbatterier ska inte laddas under 0 °C och tål inte en het bil på sommaren. Kortet går på bilens ström.
- **Moms och tull:** lilygo.cc tar **inte** ut svensk moms. Räkna med 25 % moms på vara + frakt och en hanteringsavgift från PostNord eller DHL när paketet kommer. Det blir ungefär 100–200 kr extra. Kolla om LilyGO:s officiella butik på AliExpress har samma variant, där ingår momsen i priset och ingen avgift tillkommer.

## B. Electrokit (en beställning)

| Antal | Vad | Kommentar |
|---|---|---|
| 1 | [Relämodul 5 V](https://www.electrokit.com/en/relamodul-5v) (art. 41015704, 42 kr) | Ger jordpulsen till styrkabeln. Aktiv hög med transistordrivning, Electrokit anger att den fungerar med 3,3 V-signal. Ersätter den utgångna "hög känslighet"-modellen. |
| – | [Optoisolator 4 kanaler, art. 41018540](https://www.electrokit.com/optoisolator-4-kanaler) | **Lämna bortkopplad.** Modulen är avsedd för 3–5 V in och 9–24 V på utgångssidan. Anslut aldrig bilens 12 V direkt till IN1 eller IN2. |
| 10 + 10 | Motstånd kolfilm 0,25 W, 100 kΩ (art. 40810510) och 22 kΩ (art. 40810422) | Spänningsdelare så att kortet kan mäta bilbatteriet och stänga av sig själv om spänningen blir låg. Kostar några kronor. |
| 10 | Motstånd kolfilm 0,25 W, 10 kΩ (art. 40810410) | Håller reläets styrsignal låg medan kortet startar och sover, så att reläet aldrig klickar av misstag (då skulle värmaren slå om). |
| 1 | Kopplingskablar **hona/hane**, 20–30 cm, 40 st | Hona-änden på stiften på LilyGO, relä och optoisolator, hane-änden i hylslisten på kopplingskortet. Sök på "labbsladd hona/hane" hos Electrokit, eller köp hos Kjell. |
| 1 | Kopplingsdäck (breadboard) mini, 170 punkter | **Först:** för att testa allt på skrivbordet innan något löds. Används sedan till nästa projekt. |
| 1 | [Experimentkort med breadboard-layout, 400 hål](https://www.electrokit.com/experimentkort-breadboard-400-hal) (art. 41016456, 36 kr) | **Sedan:** samma banor som ett breadboard, så kopplingen flyttas över hål för hål och lödas. Inga banor behöver brytas. Det är det kortet som monteras i bilen. |
| 1 | [Hylslist 2,54 mm 1 × 40](https://www.electrokit.com/hylslist-2.54mm-1x40p) (art. 41003010, 19 kr) | Lödas på kopplingskortet så att kablarna trycks i. |
| 1 | Varmlim eller buntband | Säkrar kablarna mot vibrationer. |

## C. Butik i Umeå (Biltema, Kjell, Clas Ohlson, Jula)

| Antal | Vad | Spec att kolla på förpackningen |
|---|---|---|
| 1 | USB-uttag 12 V för inbyggnad | **Minst 2,4 A** ut. Helst **utan** display eller lysdiod. |
| 1 | USB-kabel till USB-C | Den ska klara **data**, inte bara laddning (behövs för att programmera kortet). USB-A eller USB-C i ena änden beroende på uttaget. |
| 1 | Säkringshållare för flatsäkring, inline | Med kablar |
| 1 | Flatsäkring 3 A | Ofta ingår en i hållaren, men köp en extra |
| 1 förp. | Wago 221-413 (3-polig) | Alla skarvar mot bilens kablar |
| 2 m + 2 m | Fordonskabel 0,75 mm², röd och svart | Till på-kabeln, styrkabeln och strömmen |
| 1 | Låda eller kopplingsdosa, ca **160 × 90 × 60 mm** | Kortet är 33 × 111 mm, och USB-kontakten och antennkablarna sticker ut. Plus kardborre och buntband. |
| 1 | Telia kontantkort, 5 GB för ett år (329 kr) | Kortet tar bara **nano-SIM**. **Stäng av PIN-koden** i en mobil innan det sätts i kortet. |

## D. Verktyg (hoppa över det du redan har)

| Antal | Vad | Kommentar |
|---|---|---|
| 1 | Avisoleringstång och liten skruvmejsel | |
| 1 | Lödstation eller lödpenna **med temperaturreglering** | Ställ på ca 330–350 °C. En penna utan reglering blir för varm och bränner kortet. |
| 1 | Lödtenn med flussmedel, 0,8 mm | Tunt tenn är lättare till stift och motstånd. |
| 1 | Lödfläta (avlödningsfläta) | För att suga bort tenn när det blir en brygga mellan två stift. |

## Lödning (ett tillfälle)

Två saker ska lödas: stiftlisterna på LilyGO:n (de följer med lösa) och kopplingskortet med motstånden och hylslisten. Det är vanlig lödning genom hål, inte kretskortsarbete. **Öva först** på stripboardet med några av de extra motstånden (du har 10 av varje). Löd LilyGO:n sist, när handen sitter. Välj ett av alternativen:

- Lös det hos FabLab Umeå (Sliperiet), där det finns lödstationer och folk som hjälper till.
- Löd själv. Då behövs ett lödkit med temperaturreglering.

För det obelastade relätestet behövs bara VBUS, GND och GPIO18. Dra ur USB innan du löder eller kopplar.

| Stift | Till |
|---|---|
| VBUS (5 V) | Relämodulens + |
| 3V3 | Lämnas fri |
| GND | Gemensam jord |
| GPIO18 | Relä (styrsignal), med 10 kΩ ner till GND |
| GPIO19 | Lämnas fri tills värmarens återkoppling är verifierad |
| GPIO32 | Lämnas fri tills tändningssignalen kan avläsas säkert |
| GPIO34 | Lämnas fri i USB-testet |

GPIO21 och 22 sparas till Qwiic-sensorerna. Pinnar som används av modemet eller SD-kortet (4, 5, 12, 25, 26, 27, 33, 2, 13, 14, 15) lämnas ifred.

## Kontrollera i bilen innan installation (multimeter)

1. Den gamla +12 V-punkten har spänning även med **tändningen av**. Annars behövs en annan punkt.
2. Värmarens på-kabel har 12 V när värmaren går (även i en termostatpaus) och 0 V när den är av.
3. Styrkabeln är den kabel som gamla reläet jordade.

## Tillval senare (behövs inte för steg 1)

| Antal | Vad | Kommentar |
|---|---|---|
| 1 | [SHT31-D, Qwiic](https://www.electrokit.com/en/adafruit-sensirion-sht31-d-temperatur-luftfuktighetssensor) (art. 4101 8276) | Kupétemperatur |
| 1 | [Qwiic-kabel till 4 × hylsor](https://www.electrokit.com/en/qwiic-anslutningskabel-4x-hylsor) (art. 4102 3467) | Sensorn till LilyGO |

## Löpande kostnad

Det enda som kostar löpande är SIM-kortet: Telia kontantkort med 5 GB som gäller i ett år, 329 kr (cirka 27 kr i månaden). Telia har inget extra-SIM för data. Appen drar ungefär 10–15 MB i månaden, så 5 GB räcker med god marginal. Lägg en påminnelse om att förnya paketet innan året är slut. Servertjänsterna i upplägget är gratis.

Butikslagret i Umeå är inte kontrollerat. Ta med specen till disken.
