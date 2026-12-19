# VolvoSmart

**LilyGO 4G** · [Firmware and setup](firmware/README.md) · [Wiring diagram](hardware/volvo-945-utan-opto.svg) · [Offline guide (Swedish)](hardware/VolvoSmart-945-4G.pdf)

The LTE build reports GPS and satellite data under Vehicle. Toggle heater sends a one-second relay pulse. Its acknowledgement confirms the GPIO pulse only. Heater feedback and permanent vehicle power protection are still pending.

Connected services for a Volvo 945 (940-series estate): remote parking heater, climate, battery and vehicle status.
This repository holds:

- the **app** – a React + TypeScript PWA built with Vite, designed for iPhone first (repository root);
- the **server** – ASP.NET Core (.NET 10) in `backend/`: API, sign-in, live updates, and the link to the car;
- **Raspberry Pi hosting** in `deploy/`, reached privately through Tailscale. Guide: [docs/raspberry-pi.md](docs/raspberry-pi.md).

> The default vehicle is **simulated**. For a USB-powered LilyGO without a SIM, use the
> [local Wi-Fi bench, GPS and relay guide](firmware/README.md#wi-fi-och-kopplingsdäck-utan-sim).
> See [docs/mqtt-contract.md](docs/mqtt-contract.md) for the in-car MQTT link.

## Principles

- **OEM-first, reversible, fail-safe.** The car stays original, and every module is plug-in and removable. VolvoSmart never takes over an original function.
- **Honest state.** The app never claims the heater is running because a command was *sent*. A command moves through
  `pending → sent → acknowledged → completed | failed | timeout`, and the heater only shows **Running** when vehicle feedback says so.
- **The backend owns the car.** The browser never speaks MQTT. Every command and all telemetry go through the ASP.NET Core server.
- **Private by default.** The server listens on localhost only and is published to your own devices with Tailscale; no router ports are opened.

## Run on a Raspberry Pi

See **[docs/raspberry-pi.md](docs/raspberry-pi.md)**. In short: `deploy\publish.ps1` on Windows builds
`out\volvosmart.tar.gz`, then on the Pi run `sudo bash volvosmart/install.sh`, `sudo volvosmart user add NAME`
and `sudo tailscale serve --bg 5080`.

## Run locally

Requires Node.js 20 or newer (and the .NET 10 SDK for the server).

**App only, simulated in the browser (no sign-in):**

```powershell
npm install
npm run dev
```

Open http://localhost:5173. To try it on your iPhone, use the **Network** URL Vite prints (same Wi-Fi).

**App + server (sign-in, server-side simulator), two terminals:**

```powershell
cd backend/VolvoSmart.Api
dotnet run -- user add dev      # once: create a local account
dotnet run                      # http://127.0.0.1:5080
```

```powershell
npm run dev:server              # Vite proxies /api to the server
```

Other scripts:

| Command                         | What it does                                                      |
| ------------------------------- | ----------------------------------------------------------------- |
| `npm run build`                 | Type-check and build to `dist/` (mock mode, e.g. GitHub Pages)    |
| `npm run build:pi`              | Same, but the app talks to the server and requires sign-in        |
| `npm run preview`               | Serve the production build (service worker enabled)               |
| `npm run typecheck`             | TypeScript only                                                   |
| `npm run icons`                 | Regenerate the placeholder PNG icons in `public/icons/`           |
| `dotnet test backend`           | Server tests (sign-in, lockout, CSRF, command flow, headers)      |

The service worker is only registered in production builds, so use `npm run build && npm run preview` to test offline/PWA behaviour.

### Simulating problems

**Settings → Simulation** (mock mode only) lets you switch on:

- **Vehicle offline**: the gateway stops reporting, commands time out, and the heater shows its last known state.
- **Service unreachable**: API calls fail, so you get the error screen or a "showing last known data" banner.
- **Heater fails to start**: the gateway acknowledges the command, but the heater never confirms it and reports a fault.

## Deploy to GitHub Pages

This publishes a **public demo in mock mode** (in-browser simulator, no server, no real data). Your real car is only ever reached through the Pi.

1. Push this folder to a GitHub repository (e.g. `VolvoSmart`) on the `main` branch.
2. In the repository, go to **Settings → Pages → Build and deployment** and set **Source** to **GitHub Actions**.
3. Push to `main` (or run the workflow manually from the **Actions** tab).
   `.github/workflows/deploy.yml` builds with `BASE_PATH=/<repo-name>/` and publishes `dist/`.
4. The app is served at `https://<your-user>.github.io/<repo-name>/`.

If you use a custom domain or a `<user>.github.io` repository, change `BASE_PATH` in the workflow to `/`.

Routing is hash-based (`#/climate`), so deep links work on GitHub Pages without any 404 redirect trick.

### Install on iPhone

Open the site in **Safari**, tap **Share**, then **Add to Home Screen**. The app then opens full screen, with a dark status bar and its own icon.

## Project structure

```
src/
  app/          App shell and hash router (routes.ts)
  components/   Reusable UI: HeaterControl, Shortcuts, CommandProgress, ConfirmSheet, Layout, TabBar …
    car/          Rotatable 3D Volvo 945 (model945.ts geometry, renderCar.ts SVG renderer, paints.ts)
    heater/       useHeaterFlow – shared start/stop + confirmation logic
  pages/        Home, Climate, Vehicle, Devices, Settings, Login
  services/     API layer
    api.ts            VehicleApi interface – the only contract the UI depends on
    mock/             MockVehicleApi – in-browser simulator (mock mode)
    http/             HttpVehicleApi (REST + Server-Sent Events), AuthApi, request helper (cookie + CSRF header)
  state/        AuthGate (sign-in), VehicleProvider (React context), heater view logic, preferences
  styles/       tokens.css (design tokens), base.css, components.css
  types/        Vehicle, command and device types (mirror the server DTOs)
  utils/        Formatting helpers
public/
  manifest.webmanifest, sw.js, icons/
backend/
  VolvoSmart.Api/
    Program.cs        Hosting, cookie auth, rate limits, security headers, static app
    Auth/             Users (users.json), PBKDF2 hashing, lockout, login endpoints, `user` CLI
    Vehicle/          VehicleHub (state + command lifecycle), SimulatedVehicleLink, MqttVehicleLink, API + SSE endpoints
    Domain/Models.cs  DTOs matching src/types
  VolvoSmart.Api.Tests/  Integration tests
deploy/         publish.ps1 (Windows → release), install.sh, systemd unit, `volvosmart` CLI wrapper
docs/           raspberry-pi.md (hosting guide), mqtt-contract.md (connecting the real car),
                extending.md (adding locks, doors, remote start)
```

## API

All endpoints except sign-in require a session cookie; every non-GET request needs the header `X-VolvoSmart: 1`.

| Endpoint | |
| --- | --- |
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | Session |
| `GET /api/vehicles/{id}` | `VehicleSnapshot` |
| `GET /api/vehicles/{id}/devices` | `Device[]` |
| `POST /api/vehicles/{id}/commands` | `CommandRecord` (202) |
| `GET /api/commands/{commandId}` | `CommandRecord` |
| `GET /api/vehicles/{id}/events` | Server-Sent Events: `snapshot`, `devices`, `command` |

## Adding a new device type

1. Add the kind to `DeviceKind` in `src/types/devices.ts`.
2. Add an icon and label in `src/components/deviceCatalog.ts`.

The Devices page lists whatever the API returns.
