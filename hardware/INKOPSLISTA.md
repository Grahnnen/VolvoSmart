# VolvoSmart – inköpslista, utgåva 1

Gäller Volvo 945 (1997) med Volvo Flygmotor 091-B. Syfte: starta och stoppa värmaren från appen och se om den går.

Listan täcker allt som behövs för steg 1 (värmaren). Sensorer för temperatur och batterispänning finns som tillval längst ner.

## A. LilyGO (beställs först, några veckors leverans)

| Antal | Vad | Kommentar |
|---|---|---|
| 1 | LilyGO T-A7670E, variant **"With GPS"** ([lilygo.cc](https://lilygo.cc/products/t-sim-a7670e)) | Kittet ska innehålla kort, LTE-antenn, GPS-antenn och stiftlister. Kontrollera det i ordern. |

## B. Electrokit (en beställning)

| Antal | Vad | Kommentar |
|---|---|---|
| 1 | [Relämodul 5 V](https://www.electrokit.com/en/relamodul-5v) (art. 41015704, 42 kr) | Ger jordpulsen till styrkabeln. Aktiv hög med transistordrivning, Electrokit anger att den fungerar med 3,3 V-signal. Ersätter den utgångna "hög känslighet"-modellen. |
| 1 | [Optoisolator 4 kanaler, 3–24 V](https://www.electrokit.com/en/optoisolator-4-kanaler) | Läser värmarens på-kabel. Tre kanaler blir lediga för senare (t.ex. tändning). |
| 1 + 1 | Motstånd 100 kΩ och 22 kΩ, 1/4 W | Spänningsdelare så att kortet kan mäta bilbatteriet och stänga av sig själv om spänningen blir låg. Kostar några kronor. |
| 1 | [Kopplingskablar hona/hona, 30 cm, 40 st](https://www.electrokit.com/en/labbsladd-40-pin-30cm-hona/hona) (art. 4101 2685) | Mellan LilyGO, relä och optoisolator |

## C. Butik i Umeå (Biltema, Kjell, Clas Ohlson, Jula)

| Antal | Vad | Spec att kolla på förpackningen |
|---|---|---|
| 1 | USB-uttag 12 V för inbyggnad | **Minst 2,4 A** ut. Helst **utan** display eller lysdiod. |
| 1 | USB-kabel till USB-C | Den ska klara **data**, inte bara laddning (behövs för att programmera kortet). USB-A eller USB-C i ena änden beroende på uttaget. |
| 1 | Säkringshållare för flatsäkring, inline | Med kablar |
| 1 | Flatsäkring 3 A | Ofta ingår en i hållaren, men köp en extra |
| 1 förp. | Wago 221-413 (3-polig) | Alla skarvar mot bilens kablar |
| 2 m + 2 m | Fordonskabel 0,75 mm², röd och svart | Till på-kabeln, styrkabeln och strömmen |
| 1 | Liten låda eller kopplingsdosa, ca 120 × 80 × 50 mm | Plus kardborre och buntband |
| 1 | SIM-kort med surf | Trippelstansat (passar nano). **Stäng av PIN-koden** i en mobil innan det sätts i kortet. |

## D. Verktyg (hoppa över det du redan har)

| Antal | Vad | Kommentar |
|---|---|---|
| 1 | Avisoleringstång och liten skruvmejsel | |

## Det enda lödmomentet

Stiftlisterna till LilyGO:n följer med lösa och måste lödas fast för att kopplingskablarna ska gå att trycka på. Det är vanlig lödning av stift genom hål, inte kretskortsarbete. Välj ett av alternativen:

- Lös det hos FabLab Umeå (Sliperiet), där det finns lödstationer och folk som hjälper till.
- Löd själv. Då behövs ett lödkit med temperaturreglering.

Det behövs bara de stift som används: 5V, 3V3, GND och två GPIO. Resten kan vänta.

## Kontrollera i bilen innan installation (multimeter)

1. Den gamla +12 V-punkten har spänning även med **tändningen av**. Annars behövs en annan punkt.
2. Värmarens på-kabel har 12 V när värmaren går (även i en termostatpaus) och 0 V när den är av.
3. Styrkabeln är den kabel som gamla reläet jordade.

## Tillval senare (behövs inte för steg 1)

| Antal | Vad | Kommentar |
|---|---|---|
| 1 | [SHT31-D, Qwiic](https://www.electrokit.com/en/adafruit-sensirion-sht31-d-temperatur-luftfuktighetssensor) (art. 4101 8276) | Kupétemperatur |
| 1 | [INA260, Qwiic](https://www.electrokit.com/en/stromsensor-ina260-36v-15a) (EKM025) | Batterispänning |
| 1 | Qwiic-kabel 200 mm | Sensor till sensor |
| 1 | [Qwiic-kabel till 4 × hylsor](https://www.electrokit.com/en/qwiic-anslutningskabel-4x-hylsor) (art. 4102 3467) | Sensorerna till LilyGO |

## Löpande kostnad

Det enda som kostar löpande är SIM-kortet: Telia kontantkort med 5 GB som gäller i ett år, 329 kr (cirka 27 kr i månaden). Telia har inget extra-SIM för data. Appen drar ungefär 10–15 MB i månaden, så 5 GB räcker med god marginal. Lägg en påminnelse om att förnya paketet innan året är slut. Servertjänsterna i upplägget är gratis.

Butikslagret i Umeå är inte kontrollerat. Ta med specen till disken.
