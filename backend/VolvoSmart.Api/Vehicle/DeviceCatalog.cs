using VolvoSmart.Api.Domain;

namespace VolvoSmart.Api.Vehicle;

/// <summary>
/// The planned hardware modules. Online/offline status is filled in from gateway
/// connectivity by <see cref="VehicleHub"/>. Update this list as modules are fitted.
/// </summary>
public static class DeviceCatalog
{
    public static readonly IReadOnlyList<Device> Default =
    [
        new("gw-1", DeviceKind.Gateway, "Main gateway", DeviceStatus.Offline,
            "Behind glovebox on a fused accessory tap. Plug-in harness, fully removable.",
            "LilyGO T-A7670E (ESP32 + LTE Cat-1)", null, null,
            new Dictionary<string, string> { ["Modem"] = "SIMCom A7670E" }),
        new("temp-int", DeviceKind.TemperatureSensor, "Interior temperature", DeviceStatus.Offline,
            "Clipped under the centre console. No drilling.", "DS18B20 1-Wire", null, null),
        new("batt-1", DeviceKind.BatteryMonitor, "Battery monitor", DeviceStatus.Offline,
            "Measured through the gateway power harness.", "Voltage divider on gateway ADC", null, null),
        new("relay-1", DeviceKind.RelayController, "Heater relay controller", DeviceStatus.Offline,
            "Piggy-back connector on the heater timer harness. Original timer keeps working.",
            "Opto-isolated relay, parallel to original timer", null, null),
        new("ign-1", DeviceKind.IgnitionSense, "Ignition sense", DeviceStatus.Offline,
            "Read-only tap on an ignition-switched circuit.", "Opto-isolated input", null, null),
        new("gps-1", DeviceKind.Gps, "GPS receiver", DeviceStatus.NotInstalled,
            null, "Planned: A7670E GNSS or external module", null, null),
    ];
}
