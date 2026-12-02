# Köra VolvoSmart på Raspberry Pi

Den här guiden tar dig från en Raspberry Pi 4/5 till en app på din iPhone, som du når var du än är, utan att något syns på internet.

## Så hänger det ihop

```
iPhone (Tailscale-appen på)
   │  HTTPS, krypterat i ditt privata Tailscale-nät
   ▼
Raspberry Pi
   tailscale serve  ──►  VolvoSmart-servern (127.0.0.1:5080)
                           ├─ appen (statiska filer)
                           ├─ API + inloggning
                           └─ bilen (simulerad tills hårdvaran finns)
```

**Varför det är säkert:**

| Skydd | Vad det stoppar |
| --- | --- |
| **Inga öppna portar i routern.** Servern lyssnar bara på `127.0.0.1`, inte ens på hemnätverket. | Ingen på internet eller på ditt Wi-Fi kan nå den. |
| **Tailscale.** Bara enheter inloggade på *ditt* Tailscale-konto kommer åt Pi:n, och trafiken är krypterad hela vägen. Tailscale ger ett riktigt HTTPS-certifikat. | Avlyssning, falska servrar, främlingar. |
| **Egen inloggning ovanpå.** Lösenord hashas med PBKDF2 (600 000 varv). Kontot spärras i 15 min efter 5 fel, och max 10 försök/min per adress. | Att någon som ändå når appen (t.ex. en lånad dator i ditt tailnet) kan styra bilen. |
| **Säker session.** Cookien är `HttpOnly`, `Secure`, `SameSite=Strict` och krypterad. Byter du lösenord loggas alla sessioner ut. | Stöld av sessionen via skript eller andra webbplatser. |
| **CSRF-skydd och säkerhetsheaders** (CSP, `X-Frame-Options` m.m.). | Att en annan sida lurar din telefon att skicka kommandon. |
| **Inget registreringsformulär.** Konton skapas bara på Pi:n via kommandoraden. | Att någon skapar ett eget konto. |
| **Sandlådad tjänst** (systemd). Egen användare utan inloggning, skrivskyddade programfiler och bara nätverk mot localhost. | Även om en bugg skulle utnyttjas kommer angriparen inte åt resten av Pi:n. |

---

## 0. Från ett tomt minneskort

1. **Ström:** En Pi 5 behöver minst **5 V / 3 A via USB-C** (15 W). Den officiella 27 W-laddaren är bäst, men en iPhone 20 W USB-C-laddare fungerar. Med en vanlig 5 W-laddare lyser den grönt en stund, fläkten snurrar en sekund och sedan blir den röd och stänger av sig.
2. **SSH-nyckel på Windows** (PowerShell): `ssh-keygen -t ed25519`. Tryck Enter på alla frågor. Visa sedan den publika nyckeln med `type $env:USERPROFILE\.ssh\id_ed25519.pub`.
3. **Raspberry Pi Imager:** välj Raspberry Pi 5 → *Raspberry Pi OS Lite (64-bit)* → kortet → **Edit settings**:
   hostname, eget användarnamn (inte `pi`), Wi-Fi (exakt nätverksnamn, land **SE**), tidszon Europe/Stockholm,
   SSH med *public-key authentication only* och nyckeln från steg 2. Svara **Yes** på frågan om att använda inställningarna.
4. Starta Pi:n och vänta 3–5 minuter. Lampan ska lysa stadigt grönt. Logga sedan in med `ssh NAMN@HOSTNAME.local`.
   Om du får `Connection closed` direkt håller den fortfarande på att starta. Vänta och försök igen.
   Om den inte hittas alls har den inte kommit ut på Wi-Fi. Skriv om kortet och dubbelkolla nätverksnamn och lösenord.

## 1. Förbered Pi:n (en gång)

Du behöver **64-bit Raspberry Pi OS** (Bookworm eller senare). Kontrollera:

```bash
uname -m        # ska visa: aarch64
```

Visar den `armv7l` behöver du installera om med 64-bit-versionen (Raspberry Pi Imager → *Raspberry Pi OS (64-bit)*). Passa på att i Imager slå på SSH med **nyckel** i stället för lösenord.

Uppdatera och slå på automatiska säkerhetsuppdateringar:

```bash
sudo apt update && sudo apt full-upgrade -y
sudo apt install -y unattended-upgrades curl
sudo dpkg-reconfigure -plow unattended-upgrades   # svara Yes
```

**Brandvägg** (rekommenderas): blockera allt inkommande utom SSH.

```bash
sudo apt install -y ufw
sudo ufw default deny incoming
sudo ufw allow ssh
sudo ufw enable
```

Tailscale fungerar ändå, eftersom den öppnar anslutningarna inifrån.

## 2. Installera Tailscale (en gång)

1. Skapa ett gratis konto på [tailscale.com](https://tailscale.com) om du inte har ett.
2. På Pi:n:
   ```bash
   curl -fsSL https://tailscale.com/install.sh | sh
   sudo tailscale up
   ```
   Öppna länken som visas och logga in.
3. I [Tailscale admin console](https://login.tailscale.com/admin):
   - **DNS** → slå på **MagicDNS** och **HTTPS Certificates**.
   - **Machines** → klicka på `…` vid din Pi → **Disable key expiry**, så att Pi:n inte loggas ut efter 180 dagar.
4. På iPhone: installera **Tailscale** från App Store och logga in med samma konto.

## 3. Bygg en release (på din Windows-dator)

I projektmappen:

```powershell
powershell -ExecutionPolicy Bypass -File deploy\publish.ps1
```

Skriptet bygger appen, kör alla tester och skapar `out\volvosmart.tar.gz`. Pi:n behöver inte ha .NET eller Node installerat.

Kopiera paketet till Pi:n. Byt `pi` och `raspberrypi` mot ditt användarnamn och din Pi:s namn eller IP-adress:

```powershell
scp out\volvosmart.tar.gz pi@raspberrypi:~
```

## 4. Installera på Pi:n

```bash
tar xzf volvosmart.tar.gz
sudo bash volvosmart/install.sh
```

Skriptet skapar tjänsten och startar den. Sedan kontrollerar det att servern svarar.

Skapa ditt konto. Välj ett långt lösenord (minst 12 tecken, gärna en lösenfras):

```bash
sudo volvosmart user add DITTNAMN
```

## 5. Publicera i ditt tailnet (en gång)

```bash
sudo tailscale serve --bg 5080
```

Kommandot visar en adress som `https://raspberrypi.tail1234.ts.net`. Adressen nås **bara** från enheter i ditt tailnet. (Använd *inte* `tailscale funnel`, som gör den publik på internet.)

## 6. På iPhone

1. Slå på Tailscale-appen.
2. Öppna adressen i **Safari** och logga in.
3. Tryck på **Dela → Lägg till på hemskärmen**.

Tips: I Tailscale-appen på iPhone kan du slå på **VPN On Demand**. Då är Tailscale alltid igång och appen fungerar direkt.

---

## Vardag

| Vad | Kommando på Pi:n |
| --- | --- |
| Status | `systemctl status volvosmart` |
| Logg (inloggningar, kommandon, fel) | `journalctl -u volvosmart -f` |
| Starta om | `sudo systemctl restart volvosmart` |
| Lägg till användare / byt lösenord | `sudo volvosmart user add NAMN` / `sudo volvosmart user passwd NAMN` |
| Ta bort användare (loggas ut direkt) | `sudo volvosmart user remove NAMN` |
| Lista användare | `sudo volvosmart user list` |

**Uppdatera:** Kör `publish.ps1` igen, kopiera paketet och kör `sudo bash volvosmart/install.sh`. Användare, inställningar och inloggningar behålls.

**Inställningar** (bilens namn, registreringsnummer, körtid m.m.) finns i `/etc/volvosmart/volvosmart.env`:

```bash
sudo nano /etc/volvosmart/volvosmart.env
sudo systemctl restart volvosmart
```

**Säkerhetskopia:** Allt som behöver sparas ligger i `/var/lib/volvosmart`, alltså användare och nycklar för sessionerna.

## Felsökning

- **`install.sh` säger att servern inte startade:** Läs loggen med `journalctl -u volvosmart -n 100`.
- **Sidan laddar inte på iPhone:** Kontrollera att Tailscale är på i telefonen. Kör `tailscale serve status` på Pi:n.
- **"Too many failed attempts":** Vänta 15 minuter, eller starta om tjänsten.
- **Glömt lösenordet:** Kör `sudo volvosmart user passwd NAMN`.

## Vad som återstår

Bilen är **simulerad** på servern tills gateway-hårdvaran finns. Appen visar det under *Settings → Service* ("simulated vehicle"). Hur den riktiga bilen ska kopplas in beskrivs i [mqtt-contract.md](mqtt-contract.md).
