# Adding features (locks, doors, remote start)

The app is built so that a new capability, like keyless locking on the 940/945, plugs into the
existing pieces instead of needing new screens. This is the path from wire to button, using
**central locking** as the example.

```
car wiring ─ gateway (ESP32) ─ MQTT ─ IVehicleLink ─ VehicleHub ─ SSE ─ VehicleProvider ─ features/ ─ Home
                                         (backend)                         (app)
```

## The rules that do not change

- **State only comes from the car.** "Locked" means the lock feedback says locked, never "we sent lock".
  Commands go `pending → sent → acknowledged → completed`, and `completed` needs real feedback,
  exactly like the heater.
- **One command per domain at a time.** The domain is the part before the dot: `heater.start` and
  `locks.unlock` can run side by side, two `locks.*` cannot.
- **The original car keeps working.** Every module is in parallel with the factory wiring and removable.
- **Dangerous actions are confirmed** in the app (a sheet, like starting the heater).

## 1. Hardware

| Feature | Read (state) | Write (command) |
| --- | --- | --- |
| Locks | Position switch in the driver's door lock motor | Relay pulses on the lock and unlock wires at the central locking unit |
| Doors, tailgate | Each door's pin switch (they share the interior light circuit, so tap each one separately) | – |
| Remote start | Ignition sense, rpm signal, neutral switch, handbrake switch, bonnet switch | Ignition and crank relays |

**Remote start on a manual car is the dangerous one.** The car must refuse to crank unless it is
in neutral, the handbrake is on and the bonnet is closed, and it must stop the engine when the brake
pedal is pressed or after a fixed time. These checks belong in the gateway firmware, not the app,
so a bug in the app or a lost connection can never crank a car in gear. Bypassing the immobiliser
also weakens theft protection and may affect insurance. Decide that before building it.

## 2. MQTT contract ([mqtt-contract.md](mqtt-contract.md))

Add the command types and a `body` block to telemetry:

```json
{ "body": { "locks": "locked", "openings": { "frontLeft": false, "tailgate": true } } }
```

## 3. Backend (`backend/VolvoSmart.Api`)

1. `Domain/Models.cs`: add `LocksLock` / `LocksUnlock` to `CommandType` (JSON `locks.lock`,
   `locks.unlock`) and a `BodyState` record. Add `BodyState? Body` to `VehicleSnapshot`. The
   TypeScript side already has `BodyState` in `src/types/vehicle.ts`.
2. `Vehicle/VehicleHub.cs`: complete a `locks.*` command when telemetry reports the requested lock state.
3. `Vehicle/VehicleEndpoints.cs`: accept the new types (and any parameters).
4. `Vehicle/SimulatedVehicleLink.cs`: simulate it, so the app can be tried without hardware.
5. `DeviceCatalog`: list the new module (as "not installed" until it exists).

## 4. App (`src/`)

1. `types/commands.ts`: add `'locks.lock' | 'locks.unlock'` to `CommandType`. `CommandDomain` and
   `VehicleProvider.sendCommand` pick it up automatically.
2. `features/features.ts`: `bodyFeature` already shows the lock state, open doors in the status line,
   and opens and highlights doors on the 3D car. It appears as soon as the snapshot has `body`.
   To make the lock button act, add a `useLockFlow` like `components/heater/useHeaterFlow.tsx`
   (confirm sheet, command progress) and let the quick button call it.
3. A brand-new feature (say `engineFeature`) is a `VehicleFeature` in `features/` plus one line in
   `features/index.ts`. Home renders quick buttons, the status line and the car pose from that list.
4. Openings the 3D car can show: all four doors and the tailgate (`components/car/model945.ts`,
   `addLeaves`). The bonnet has an id but no geometry yet.

## Trying it without hardware

In development (`npm run dev`, mock mode), **Settings → Simulation → Locking module installed**
makes the simulator report locks and doors. Toggle "Driver's door open" or "Tailgate open" and
watch Home: the lock quick button appears, the status line changes and the door opens on the car.
