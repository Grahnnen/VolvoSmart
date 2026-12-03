# Connecting the real car

The server talks to the in-car gateway (LilyGO T-A7670E, `firmware/`) through an MQTT broker that both
connect out to. `MqttVehicleLink` (`backend/VolvoSmart.Api/Vehicle/MqttVehicleLink.cs`) is used when
`VolvoSmart:Vehicle:Link = "Mqtt"`; otherwise the server runs `SimulatedVehicleLink`. Either way the link
only reports into `VehicleHub`, so the app and API are the same.

On the Pi, switch with one command (it asks for the password and stores it readable only by the service):

```
sudo volvosmart mqtt <broker-host> <server-username>
sudo volvosmart mqtt off        # back to the simulator
```

## Topics

`{id}` is the vehicle id (`v945-001`).

| Topic | Direction | QoS | Payload |
| --- | --- | --- | --- |
| `volvosmart/{id}/cmd` | server → car | 1 | `{"id":"…","type":"heater.start","issuedAt":1796300000}` (`heater.start` or `heater.stop`; `issuedAt` = unix seconds, optional) |
| `volvosmart/{id}/cmd/ack` | car → server | 1 | `{"id":"…","status":"acknowledged"}` or `{"id":"…","status":"failed","message":"…"}` |
| `volvosmart/{id}/telemetry` | car → server | 1 | see below, every 30–60 s and immediately on any heater change |
| `volvosmart/{id}/status` | car → server | 1, retained | `"online"`, `"sleeping"` before deep sleep; Last Will `"offline"` |

Telemetry maps 1:1 to `VehicleTelemetry` in `backend/VolvoSmart.Api/Vehicle/VehicleHub.cs`:

```json
{
  "heater": "off | running | fault",
  "heaterFault": null,
  "interiorTemperatureC": 4.2,
  "batteryVoltage": 12.56,
  "ignition": "off | accessory | on",
  "network": "LTE",
  "signalDbm": -81
}
```

## Rules the gateway must follow

- **`heater` must come from real feedback** (heater status line / relay sense), never from "I switched the relay".
  `VehicleHub` completes a start command only when telemetry says `running`.
- **The heater's own timer decides when it stops.** The app sends no run time; the gateway only reports when the heater switches off.
- **Ignore duplicate command ids** (QoS 1 can redeliver).
- **Reject commands older than ~60 s** (e.g. queued while out of coverage).
- The original heater timer must keep working; the relay is in parallel (see Devices page).

## What the firmware (`firmware/`) does

- **Ack failure messages:** `expired`, `battery_low` (ignition off and below 12.2 V), `busy`, `unknown_command`.
- **Expiry needs both sides:** `issuedAt` is only checked when the command has it and the modem got network time.
  The server should add `issuedAt`.
- **Sleep:** after 3 days without ignition, or 5 minutes below 12.2 V, the car publishes `"sleeping"` (retained),
  disconnects cleanly and powers the modem off. It wakes on ignition, or every 12 h for about 90 s.
  Commands sent while it sleeps are lost (clean session). The server should treat `"sleeping"` as
  "cannot reach the car now" instead of waiting for a timeout.
- **The A7670 cannot retain its Last Will.** `"offline"` is only seen by clients subscribed at that moment, and the
  retained value stays `"online"`. The server should also treat telemetry older than about 5 minutes as offline.
- **Telemetry:** every 30 s while the heater runs or ignition is on, otherwise every 2 min. `ignition` is only
  `on` or `off` (one input). `interiorTemperatureC` is `null` until a sensor is added.

## What the server does

- **Commands** are published on `cmd` with QoS 1 and `issuedAt`, so the car can drop stale ones.
- **Acks:** `acknowledged` moves the command on; `failed` fails it with the reason in words
  (`battery_low` → "The car's battery is too low to start the heater.").
- **Telemetry** without a `heater` value, or that is not JSON, is ignored. A missing state is never read as "off".
- **Status:** `"sleeping"` shows the car as *Asleep* in the app, fails a command still waiting, and makes new
  commands answer 409 "The car is asleep…". `"offline"` shows it offline. A retained `"online"` is ignored;
  only telemetry brings the car back online.
- **Liveness:** offline after 330 s without telemetry (the car reports every 2 min when parked), or after 13 h
  while asleep (it checks in every 12 h).
- **Sandbox:** the service normally may not open any network connection except to localhost.
  `volvosmart mqtt` adds a systemd drop-in that allows outgoing connections; the server still only listens on 127.0.0.1.

## How the car reaches the broker securely

The phone reaches the Pi through Tailscale, but an ESP32 on LTE cannot run Tailscale. Options, safest first:

1. **Hosted MQTT broker with TLS** (e.g. HiveMQ Cloud / EMQX Cloud free tier). Car and Pi both connect *out*
   to it with separate username/password and topic ACLs. The Pi still opens no ports.
2. Mosquitto on the Pi with TLS + per-device credentials, exposed via one forwarded port (8883). Works, but
   it is the only thing on the Pi reachable from the internet.

Either way: TLS with certificate verification on the ESP32, unique credentials per device, ACL so the car can
only publish to its own topics and only subscribe to its own `cmd`.

Two users on the broker:

| User | Publish | Subscribe |
| --- | --- | --- |
| server (`volvosmart-server`) | `volvosmart/v945-001/cmd` | `volvosmart/v945-001/cmd/ack`, `…/telemetry`, `…/status` |
| car (`car-v945-001`, see `firmware/include/secrets.example.h`) | `…/cmd/ack`, `…/telemetry`, `…/status` | `volvosmart/v945-001/cmd` |

The server verifies the broker's certificate against the Pi's trusted roots, which covers the hosted brokers.
For option 2 with a self-signed certificate, add it to the Pi's trust store.

## Later: locks, doors, remote start

See [extending.md](extending.md) for how new command types and a `body` telemetry block are added.
