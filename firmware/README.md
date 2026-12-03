# Firmware för LilyGO T-A7670E

Bilsidan av [docs/mqtt-contract.md](../docs/mqtt-contract.md). Koppling: [hardware/kopplingsschema.svg](../hardware/kopplingsschema.svg).

| Fil | Gör |
|---|---|
| `include/config.h` | Våra pinnar, tider och spänningsgränser |
| `include/board.h` | Kortets egna pinnar (från LilyGO, rör inte) |
| `include/secrets.example.h` | Mall för APN, broker och certifikat |
| `src/main.cpp` | Bilprogrammet: kommandon, telemetri, sömn |
| `src/bench.cpp` | Testprogram för skrivbordet |
| `src/io.cpp` | Relä, optoingångar, batterispänning |
| `src/link.cpp` | Modem och MQTT (det enda stället som använder TinyGSM) |

## Komma igång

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
| `s` | Visar ingångarna varje sekund. Lägg 12 V på opto IN1 och sedan IN2. Raden ska bli `ACTIVE`. Om det blir tvärtom, ändra `SENSE_ACTIVE_LOW` i `config.h`. |
| `r` | Reläet ska klicka en gång, en halv sekund. Mät med multimetern att NO och COM sluter. |
| `c 12.64` | Mät 12 V-ingången med multimetern och skriv värdet. Programmet skriver ut `BATTERY_CAL`, som du sedan klistrar in i `config.h`. |
| `m` | Startar modemet och visar SIM, nät och signal. SIM-kortets PIN måste vara avstängd. |

Gå inte vidare till bilen förrän alla fyra fungerar.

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

- Koden är **inte kompilerad ännu**, eftersom PlatformIO inte fanns på datorn där den skrevs. Räkna med några småfel vid första bygget.
- Modemets MQTT-klient kan missa ett kommando som kommer exakt samtidigt som en publicering. Servern har en timeout, så tryck igen.
- Ett kommando som skickas medan bilen sover når inte fram. Servern behöver vänta på nästa uppvakning eller säga det i appen (se kontraktet).
- Relä- och optomodulerna är inte testade med kortet. Gör bänktestet.
