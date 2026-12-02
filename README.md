# VolvoSmart

Connected services for a Volvo 945 (940-series estate): remote parking heater, climate, battery and vehicle status.
This repository holds the **frontend** – a React + TypeScript PWA built with Vite and designed for iPhone first.

> First version: all data comes from an in-browser **mock service** that simulates the backend and the car.
> No backend, firmware or hardware is needed to run it.

## Principles

- **OEM-first, reversible, fail-safe.** The car stays original, and every module is plug-in and removable. VolvoSmart never takes over an original function.
- **Honest state.** The app never claims the heater is running because a command was *sent*. A command moves through
  `pending → sent → acknowledged → completed | failed | timeout`, and the heater only shows **Running** when vehicle feedback says so.
- **The backend owns the car.** The browser never speaks MQTT. Every command and all telemetry go through the (future) ASP.NET Core Web API.

## Run locally

Requires Node.js 20 or newer.

```powershell
npm install
npm run dev
```

Open http://localhost:5173. To try it on your iPhone, use the **Network** URL Vite prints (same Wi-Fi).

Other scripts:

| Command             | What it does                                            |
| ------------------- | ------------------------------------------------------- |
| `npm run build`     | Type-check and build to `dist/`                          |
| `npm run preview`   | Serve the production build (service worker enabled)      |
| `npm run typecheck` | TypeScript only                                         |
| `npm run icons`     | Regenerate the placeholder PNG icons in `public/icons/`  |

The service worker is only registered in production builds, so use `npm run build && npm run preview` to test offline/PWA behaviour.

### Simulating problems

**Settings → Simulation** (mock mode only) lets you switch on:

- **Vehicle offline**: the gateway stops reporting, commands time out, and the heater shows its last known state.
- **Service unreachable**: API calls fail, so you get the error screen or a "showing last known data" banner.
- **Heater fails to start**: the gateway acknowledges the command, but the heater never confirms it and reports a fault.

## Deploy to GitHub Pages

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
  pages/        Home, Climate, Vehicle, Devices, Settings
  services/     API layer
    api.ts            VehicleApi interface – the only contract the UI depends on
    mock/             MockVehicleApi – simulator (default)
    http/             HttpVehicleApi – client skeleton for the ASP.NET Core API
  state/        VehicleProvider (React context), heater view logic, preferences
  styles/       tokens.css (design tokens), base.css, components.css
  types/        Vehicle, command and device types (mirror the future API DTOs)
  utils/        Formatting helpers
public/
  manifest.webmanifest, sw.js, icons/
```

## Connecting the real backend later

1. Implement the endpoints listed in `src/services/http/httpVehicleApi.ts` in ASP.NET Core
   (`GET /api/vehicles/{id}`, `POST /api/vehicles/{id}/commands`, …), returning the shapes in `src/types/`.
2. Create `.env.local` (see `.env.example`):
   ```
   VITE_API_MODE=http
   VITE_API_BASE_URL=https://your-api.example.com
   ```
3. Add authentication by passing a token provider to `HttpVehicleApi` (it already sends `Authorization: Bearer …`).
4. Replace polling in `HttpVehicleApi.subscribe` with SignalR or Server-Sent Events when the backend supports push.

No component changes are needed: everything goes through `VehicleApi`.

## Adding a new device type

1. Add the kind to `DeviceKind` in `src/types/devices.ts`.
2. Add an icon and label in `src/components/deviceCatalog.ts`.

The Devices page lists whatever the API returns.
