# Firmware för LilyGO T-A7670E

## 4G med Telia och Raspberry Pi

För lösenordsbyte på ett redan parkopplat, frånkopplat LTE-kort som saknar MQTT-anslutning använder du PowerShell 7 på Windows. Anslut enbart via USB med antennerna kvar. Kör `./scripts/Pair-LTE.ps1 -Broker <din-värd.emqxsl.com> -Port <COM-port> -UsbSerial <USB-serienummer>` från firmware-mappen. Använd samma värd som i kortet. Ange lösenordet för `car-v945-001` i fönstret. Verktyget verifierar inloggningen över TLS och byter endast lösenordet. Det kräver PlatformIO:s Python med pyserial.

Standardmiljön `lte` använder A7670E och Telias APN `online.telia.se`. Den läser enbart MQTT-värd, enhetskonto, lösenord och CA-certifikat ur den befintliga USB-parkopplingen i NVS (`vs-bench/cfg`). Wi-Fi och internetdelning används inte. Radera inte flashminnet vid uppdatering.

1. Registrera Telias kontantkort och ladda surf. Kontrollera mobildata i en telefon och stäng av SIM-PIN innan kortet flyttas.
2. Koppla bort USB och eventuellt batteri. Sätt i nano-SIM enligt hållarens markering. Anslut LTE-antennen till SIM-uttaget och återanslut USB.
3. Öppna VolvoSmart via Tailscale. Första telemetrin ska ge online-status och LTE. Efterföljande rapporter skickas varannan minut. Värmare och tändning rapporteras som okända. Batterispänning saknas tills mätkretsen verifierats.

Seriell monitor på 115200 baud tar emot `status` följt av radslut. `WAIT SIM` betyder att SIM inte är redo. `SIM PIN OR PUK` kräver åtgärd i telefonen. Programmet gissar aldrig PIN. `SEARCHING LTE` betyder att kortet söker nät. Vid `DATA FAILED`, kontrollera aktivering och surf. `MQTT CONFIGURED` betyder endast att de lokala uppgifterna finns. Verifiera faktiskt mottagen telemetri i appen.

**GPS via 4G.** Vehicle visar GPS-status, antal satelliter, signalstyrkor och senaste giltiga position. GPS-data skickas i samma privata MQTT-rapport som övrig telemetri, normalt varannan minut. Pi:n validerar GGA och GSV och visar ingen position utan färsk fix. Länken till Apple Kartor delar koordinaterna med Apple först när du öppnar den. Mottagaren startar med kortet. Efter två avbrott där modemet tystnat med GPS igång prioriterar kortet 4G och avstår från att starta GPS igen tills ESP32 startas om. Appen visar då No GPS data. Kontrollera matningen vid sådana avbrott. Ingen djupsömn eller batterivakt.

Vid start kan SIM-kortet behöva några sekunder. Vänta på nästa försök. Meddelandet `ONLINE | MQTT CONFIGURED | ARMED | GPIO18=0` betyder att kortet har anslutit, prenumererat på kommandon och fått MQTT-kvittens för status och telemetri. Reläutgången är låg. Kontrollera mottagningen separat i appen. Vid inloggningsfel (CONNECT result 30) kontrollera enhetskontot i EMQX. Dela inga lösenord eller fullständiga modemloggar.

**Fjärrknapp med 5 V USB-matning.** GPIO18 startar låg. När kortet är online väljer du **Toggle heater · 1 s** i Home eller Climate. Ett tryck skickar en puls utan IO0 eller extra bekräftelse. Varje puls växlar läge. Kortet kvitterar när GPIO18 gått låg igen efter en sekund. Fem sekunders spärr mot dubbeltryck och ingen automatisk upprepning. Även utan kvittens kan pulsen ha gått fram. Kontrollera värmarens läge före nästa försök.

Testa först med tom skruvplint. Verifiera att reläet förblir av vid start, klickar två gånger med en sekund emellan och går tillbaka till vila. Gå endast vidare om befintlig fjärrstart har en verifierad, normalt öppen potentialfri kontakt som kortvarigt sluter styringången till jord. Kontrollera märkning och funktion innan någon bilkabel ansluts. Använd aldrig breadboard för bilens ledningar. Prova endast utomhus med fritt avgasutlopp och fungerande originalreglage för stopp. Inga 12 V till LilyGO eller breadboard. Använd separat USB-ström till elektroniken.

En puls motsvarar ett knapptryck och kan växla läge. Utan återkoppling avvisas vanliga start/stopp-kommandon med `heater_feedback_unavailable`. Ingen batterivakt eller djupsömn i detta läge. Lämna inte utrustningen permanent ansluten.

Bygg och ladda upp från firmware-mappen med `pio run -e lte -t upload --upload-port COM7`. Byt port vid behov. Det äldre Wi-Fi-programmet beskrivs i [MQTT-bänkguiden](../docs/mqtt-bench.md).

Bilsidan av [MQTT-kontraktet](../docs/mqtt-contract.md). Använd [bänkschemat utan optoisolator](../hardware/kopplingsschema-utan-opto.svg) för det aktuella testet.

**Bilinstallationen är pausad.** [Principritningen för Volvo 945](../hardware/volvo-945-utan-opto.svg) visar vilka anslutningar som lämnas fria. Optodelen i [utgåva 2](../hardware/kopplingsschema.svg) stämmer inte med [Electrokit 41018540](https://www.electrokit.com/optoisolator-4-kanaler). Lägg aldrig 12 V direkt på modulens ingångar eller LilyGO:s GPIO. En öppen statusingång kan tolkas som avstängd värmare, så bilprogrammet kan kvittera stopp utan att skicka en puls.

| Fil | Gör |
|---|---|
| `include/config.h` | Våra pinnar, tider och spänningsgränser |
| `include/board.h` | Kortets egna pinnar (från LilyGO, rör inte) |
| `include/secrets.example.h` | Mall för APN, broker och certifikat |
| `src/lte.cpp` | Telia 4G, MQTT och lokalt godkänd fjärrpuls via GPIO18 |
| `src/main.cpp` | Bilprogrammet: kommandon, telemetri, sömn |
| `src/bench.cpp` | Testprogram för skrivbordet |
| `src/wifi_bench.cpp` | Lokalt Wi-Fi-test med GPS och separat reläknapp i appen |
| `src/wifi_gps.h` | Läser GPS-meddelanden från A7670E utan att blockera Wi-Fi |
| `src/modem_boot.h` | Gemensam start av modemet för alla tre programmen |
| `src/io.cpp` | Relä, optoingångar, batterispänning |
| `src/link.cpp` | Mobilnät och MQTT för bilprogrammet och USB-testet |

## Wi-Fi och kopplingsdäck utan SIM

### GPS över Wi-Fi

För GPS räcker T-A7670E med inbyggd GNSS (A7670E-FASE), anslutna antenner och USB-ström. Lämna kopplingsdäcket och lösa stift bortkopplade. Följ [startguiden](#starta-eller-återanslut-på-windows) steg 1–3. SIM och mobil data behövs inte.

Öppna **Wi-Fi bench → GPS**. **Starting** betyder att modemet startar. **Searching** betyder att mottagaren skickar data men ännu saknar position. **Satellites used** räknar satelliter som används för positionen. Det kan stå noll inomhus. För bättre mottagning, lägg den fyrkantiga antennen med keramiksidan uppåt och fri sikt mot himlen.

**Satellites in view** räknar unika satelliter i mottagarens GSV-rapporter, även medan den söker efter en position. Noll betyder att mottagaren rapporterar en tom lista. Ett streck betyder att en komplett rapport saknas, har fel kontrollsumma eller är äldre än tio sekunder.

**Satellite signals** visar satellitsystem, nummer och signalstyrka (C/N₀ i dB-Hz). Högre värde betyder starkare signal. Om flera frekvenser rapporteras för samma satellit visas det högsta värdet. Ett streck vid en satellit betyder att signalvärdet saknas. Stapeln går till 60 dB-Hz och siffran visar hela värdet. USB-kommandot `gsv` vid 115200 baud visar senaste gruppen av GSV-meddelanden utan koordinater.

**Position acquired** visar latitud och longitud i decimalgrader samt tid för senaste mätning. HDOP är ett dimensionslöst mått på satelliternas geometri. Mottagaren läses lokalt via kortets autentiserade HTTPS-anslutning. Servern kontrollerar GGA-meddelandets kontrollsumma och tar bort koordinaterna vid förlorad position eller kontakt. Inga koordinater skickas till karttjänster eller skrivs i loggen.

**No GPS data** betyder att inga färska GGA-meddelanden kommer fram. Kortet försöker återstarta mottagaren automatiskt. Vid **Update firmware** behöver du ladda upp den nya versionen av `wifi_bench` en gång. USB-kommandot `gps` vid 115200 baud visar mottagarens status utan koordinater.

### Valfritt relätest

Se [hålritningen för 170 hål](../hardware/banktest-rela.svg). Anslut aldrig bilens kablar, 12 V eller någon last till bänkbygget.

1. Dra ur USB och ta ur eventuellt batteri innan du kopplar eller löder. Lägg kort och relä bredvid däcket. Om stiften på LilyGO:n är lösa behöver de lödas fast före inkoppling. Följ märkningen på korten.
2. Håll mittspåret lodrätt. Räkna raderna uppifrån och A–E från vänster på vänster halva. På varje rad sitter A–E ihop internt. Kontrollera gärna med multimeterns summer på det tomma däcket.
3. Mät upp **10 kΩ** innan du monterar motståndet. Böj benen och sätt dem i **C6 och C10**. Det håller reläets styrsignal låg vid uppstart.
4. Använd sex hona–hane-kablar, med hanänden i däcket. Koppla enligt tabellen nedan. Lämna NO, COM och NC tomma.

| LilyGO | Hål | Hål | Reläets styrsida |
|---|---|---|---|
| VBUS (5 V från USB) | A2 | E2 | + |
| GND | A6 | E6 | − |
| GPIO18 | A10 | E10 | S |

Detta gäller [Electrokits relämodul 41015704](https://www.electrokit.com/relamodul-5v) med 5 V matning och 3,3 V styrsignal. Använd [kortets stiftkarta](https://cdn.shopify.com/s/files/1/0617/7190/7253/files/LILYGO-T-SIMA7670E_10_600x600.jpg?v=1669962025) om märkningen är svår att läsa. Följ symbolerna, även om stiften sitter i en annan ordning. Kontrollera att VBUS är skilt från GND och GPIO18. Anslut USB först när allt sitter fast. Dra ur USB om reläet drar vid start.

### Starta eller återanslut på Windows

Första uppladdningen ersätter ESP32-programmet. Spara hela flashminnet innan dess. Om aktuell version av `wifi_bench` redan ligger på kortet kan du hoppa över uppladdningen. Kör först `scripts/get-tinygsm.ps1` om LilyGO:s TinyGSM saknas.

```powershell
pio run -e wifi_bench -t upload --upload-port COM7
```

1. Stäng seriemonitorn. Dubbelklicka [Starta-WiFi.cmd](Starta-WiFi.cmd) med USB ansluten. Den använder PowerShell 7.3 eller senare, .NET och projektets installerade npm-paket. Om en tidigare bänkserver körs kan du godkänna omstarten i dialogrutan. Om COM-numret ändrats kan du i stället köra `pwsh -NoProfile -STA -File scripts/Start-WifiBench.ps1 -Port COM7` med rätt port från firmware-mappen.
2. Ange ett 2,4 GHz-nät som datorn når. Datorn kan använda Ethernet på samma hemnät. Gästnät med klientisolering kan hindra anslutning. Första gången väljer du ett separat applösenord för användaren `bench`.
3. Låt serverfönstret vara öppet. Logga in på [den lokala appen](http://127.0.0.1:5087). Kontrollera att **Online** visas och att **Uptime** ökar. Om kortet redan har en aktiv session, tryck RST och försök igen.
4. **Endast vid relätest efter lödning och inkoppling enligt bänkschemat.** Tryck kort på **IO0** efter uppstart och släpp. Välj **Test relay** inom 30 sekunder och bekräfta en puls på 0,5 s. Kontrollera lysdiod och klick. Appen bekräftar bara att kortet startade pulsen. Kontrollera själva kontakten med multimeter över NO och COM utan ansluten last.

Wi-Fi-uppgifter, engångscertifikat och nycklar går via USB till kortets RAM. Efter reset eller strömavbrott kör du startfilen igen. Ingen ny uppladdning behövs. Appkontot ligger separat i `out/wifi-bench/data`, utanför Git. Servern lyssnar på datorns loopback och läser kortets status via HTTPS varannan sekund. Testet kräver varken MQTT eller SIM. Endast bänktestet accepterar relätest, och värmarkommandon är spärrade i detta läge.

## Komma igång med modem och bilprogram

1. Installera VS Code och tillägget **PlatformIO IDE**.
2. Hämta LilyGO:s TinyGSM en gång. Den vanliga TinyGSM fungerar inte med A7670 och MQTT.

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\get-tinygsm.ps1
   ```

3. Kopiera `include/secrets.example.h` till `include/secrets.h` och fyll i den. Git ignorerar `secrets.h`.
   Testprogrammet fungerar utan den.

## Testa på bänken först

Kortet ska ha USB-C från datorn eller en laddare på minst 2 A. Kör testprogrammet:

```powershell
pio run -e bench -t upload
```

```powershell
pio device monitor
```

Skriv en bokstav och tryck Enter:

| Kommando | Kontroll |
|---|---|
| `s` | Visar ingångarna varje sekund. Utan verifierad återkoppling är värmarens och tändningens lägen okända. Lämna GPIO19 och GPIO32 fria. |
| `r` | Reläet ska klicka en gång, en halv sekund. Mät med multimetern att NO och COM sluter. |
| `c 12.64` | Kalibrerar batterimätningen. Hoppa över detta i USB-testet där GPIO34 är frånkopplad. |
| `m` | Startar modemet och visar SIM, nät och signal. SIM-kortets PIN måste vara avstängd. |

Gå inte vidare till bilen förrän ingångskretsen, återkopplingen och batterimätningen är verifierade och alla fyra tester fungerar.

## Ladda upp bilprogrammet

```powershell
pio run -e car -t upload
```

## Hur det fungerar

- **Reläet** är av vid start. Det ger bara en puls på 0,5 s när ett kommando kommer, ungefär som att trycka på knappen på timern. Värmarens egen timer bestämmer när den stängs av.
- **Värmarens status** kommer bara från värmarens egen tråd (opto 1). Om den inte visar att värmaren går inom 90 s efter en startpuls blir statusen `fault`.
- **Start nekas** om tändningen är av och batteriet visar under 12,2 V.
- **Sömn.** Allt somnar, modemet också, efter 3 dygn utan tändning eller efter 5 minuter med batteriet under 12,2 V. Kortet vaknar när tändningen slås på och var 12:e timme. Vid en sådan kontroll skickar det status, lyssnar i 90 s och somnar igen.

## Känt och otestat

- Alla tre varianterna har kompilerats. Bilprogrammet behöver riktiga MQTT-uppgifter och ett separat funktionstest före användning.
- Modemets MQTT-klient kan missa ett kommando som kommer exakt samtidigt som en publicering. Servern har en timeout, så tryck igen.
- Ett kommando som skickas medan bilen sover når inte fram. Servern behöver vänta på nästa uppvakning eller säga det i appen (se kontraktet).
- Relä- och optomodulerna är inte testade med kortet. Gör bänktestet.
