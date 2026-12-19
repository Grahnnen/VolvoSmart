## Test från iPhone via Raspberry Pi och internetdelning

Det här läget heter **MqttBench** på Pi:n och **mqtt_bench** i PlatformIO.
Det kräver varken SIM-kort i LilyGO eller dator på testplatsen efter parkoppling.
Endast USB-ström, ingen anslutning till bilen. Låt COM, NC och NO vara tomma.
Använd endast med relä 41015704 enligt [bänkbilden](../hardware/banktest-rela.svg).

### Hemma

1. Använd en privat MQTT-server med verifierbart TLS-certifikat på port 8883.
   Följ [behörighetstabellen](mqtt-contract.md#how-the-car-reaches-the-broker-securely).
   Använd två egna konton för testet med minsta behörighet och neka andra ämnen.
   Låt aldrig en annan aktiv gateway använda samma ämnen under testet.
2. Installera den nya versionen enligt [Pi-guiden](raspberry-pi.md).
   På Pi:n, kör `sudo volvosmart mqtt-bench VÄRDNAMN SERVERKONTO` och ange
   serverkontots lösenord vid frågan. Detta ersätter tidigare MQTT-konfiguration.
   Gå tillbaka till simuleringen med `sudo volvosmart mqtt off` om det behövs.
3. Med kortet ensamt på USB och korrekt COM-port, kör från firmware-mappen i PowerShell 7
   efter att ha tagit backup och godkänt att kortets program ersätts.

       pio run -e mqtt_bench -t upload --upload-port COM7
       pwsh -NoProfile -STA -File scripts/Pair-MqttBench.ps1 -Port COM7

   Ändra båda portnumren om det behövs. Ange iPhones namn, lösenord för
   internetdelning, MQTT-värdnamn och kortets separata MQTT-inloggning i fönstret.
   Datorn verifierar serverns TLS-kedja och skickar rotcertifikatet med uppgifterna
   över USB. Kortet sparar uppgifterna i NVS utan flashkryptering. Ge inte bort
   kortet med uppgifterna kvar. Skicka raden **forget** i seriell monitor på
   115200 baud för att ta bort konfigurationen och återkalla kontot vid förlust.
   Om certifikatkedjan byter rot, gör om parkopplingen.
4. Slå på Internetdelning och Maximera kompatibilitet på iPhone.
   **WIFI WAIT** betyder att kortet väntar på nätet. **CLOCK WAIT** betyder
   att det söker korrekt tid via NTP. **MQTT WAIT** betyder att det väntar
   på anslutning och prenumeration. **MQTT ONLINE** bekräftar anslutningen.
   Kontrollera att Pi-appen visar **Relay test** och färska mätvärden.
   Provstarta från powerbank utan dator innan avresa.

### På plats

Följ lödguiden, kontrollera VBUS, GND och GPIO18. Anslut reläet med strömmen
urkopplad. Använd 10 kΩ mellan S och GND. Om reläet drar vid start, dra ur USB.
Använd samma internetdelning och öppna Pi-appen via Tailscale. Tryck kort på IO0
efter uppstart, släpp och bekräfta en puls på 0,5 s inom 30 sekunder.
Kontrollera tillslag och frånslag på modulen. Vid utebliven bekräftelse,
kontrollera utgången innan nytt försök. Strömavbrott och tappad anslutning
kräver ny knapptryckning. Inget värmarkommando är aktiverat.

Före bilinstallation behövs identifiering av det gamla reläets kontakter,
styrmetod och tidsförlopp, verifierad återkoppling och skyddad strömförsörjning.
En kontaktpuls bekräftar inte att en bränslevärmare har tänt eller slocknat.
