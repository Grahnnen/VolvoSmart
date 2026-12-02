# Connecting the real car (planned)

Today the server uses `SimulatedVehicleLink`. When the in-car gateway (LilyGO T-A7670E) exists, an
`MqttVehicleLink` implementing `IVehicleLink` replaces it (`VolvoSmart:Vehicle:Link = "Mqtt"`).
Nothing in the app or API changes: the link only reports into `VehicleHub`.

## Topics

`{id}` is the vehicle id (`v945-001`).

| Topic | Direction | QoS | Payload |
| --- | --- | --- | --- |
| `volvosmart/{id}/cmd` | server → car | 1 | `{"id":"…","type":"heater.start"}` |
| `volvosmart/{id}/cmd/ack` | car → server | 1 | `{"id":"…","status":"acknowledged"}` or `{"id":"…","status":"failed","message":"…"}` |
| `volvosmart/{id}/telemetry` | car → server | 1 | see below, every 30–60 s and immediately on any heater change |
| `volvosmart/{id}/status` | car → server | 1, retained | `"online"`; Last Will `"offline"` |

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

## Open question: how the car reaches the broker securely

The phone reaches the Pi through Tailscale, but an ESP32 on LTE cannot run Tailscale. Options, safest first:

1. **Hosted MQTT broker with TLS** (e.g. HiveMQ Cloud / EMQX Cloud free tier). Car and Pi both connect *out*
   to it with separate username/password and topic ACLs. The Pi still opens no ports.
2. Mosquitto on the Pi with TLS + per-device credentials, exposed via one forwarded port (8883). Works, but
   it is the only thing on the Pi reachable from the internet.

Either way: TLS with certificate verification on the ESP32, unique credentials per device, ACL so the car can
only publish to its own topics and only subscribe to its own `cmd`.

## Later: locks, doors, remote start

See [extending.md](extending.md) for how new command types and a `body` telemetry block are added.
