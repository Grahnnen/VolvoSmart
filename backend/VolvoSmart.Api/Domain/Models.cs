using System.Text.Json;
using System.Text.Json.Serialization;

namespace VolvoSmart.Api.Domain;

// DTOs returned by the API. They mirror src/types/*.ts in the frontend exactly,
// so property and enum names must stay in sync with the TypeScript types.

public enum ConnectivityStatus
{
    [JsonStringEnumMemberName("online")] Online,
    [JsonStringEnumMemberName("offline")] Offline,
    /// <summary>The gateway said it is going to deep sleep. It wakes on ignition or for a check-in.</summary>
    [JsonStringEnumMemberName("sleeping")] Sleeping,
    [JsonStringEnumMemberName("unknown")] Unknown,
}

public enum HeaterRunState
{
    [JsonStringEnumMemberName("off")] Off,
    [JsonStringEnumMemberName("running")] Running,
    [JsonStringEnumMemberName("fault")] Fault,
    [JsonStringEnumMemberName("unknown")] Unknown,
}

public enum IgnitionState
{
    [JsonStringEnumMemberName("off")] Off,
    [JsonStringEnumMemberName("accessory")] Accessory,
    [JsonStringEnumMemberName("on")] On,
    [JsonStringEnumMemberName("unknown")] Unknown,
}

public enum CommandType
{
    [JsonStringEnumMemberName("heater.start")] HeaterStart,
    [JsonStringEnumMemberName("heater.stop")] HeaterStop,
}

public enum CommandStatus
{
    [JsonStringEnumMemberName("pending")] Pending,
    [JsonStringEnumMemberName("sent")] Sent,
    [JsonStringEnumMemberName("acknowledged")] Acknowledged,
    [JsonStringEnumMemberName("completed")] Completed,
    [JsonStringEnumMemberName("failed")] Failed,
    [JsonStringEnumMemberName("timeout")] Timeout,
}

public enum DeviceKind
{
    [JsonStringEnumMemberName("gateway")] Gateway,
    [JsonStringEnumMemberName("temperature-sensor")] TemperatureSensor,
    [JsonStringEnumMemberName("battery-monitor")] BatteryMonitor,
    [JsonStringEnumMemberName("relay-controller")] RelayController,
    [JsonStringEnumMemberName("gps")] Gps,
    [JsonStringEnumMemberName("ignition-sense")] IgnitionSense,
}

public enum DeviceStatus
{
    [JsonStringEnumMemberName("online")] Online,
    [JsonStringEnumMemberName("offline")] Offline,
    /// <summary>The gateway said it is going to deep sleep. It wakes on ignition or for a check-in.</summary>
    [JsonStringEnumMemberName("sleeping")] Sleeping,
    [JsonStringEnumMemberName("fault")] Fault,
    [JsonStringEnumMemberName("not-installed")] NotInstalled,
}

public sealed record Connectivity(ConnectivityStatus Status, DateTimeOffset? LastSeen, string? Network, int? SignalDbm);

public sealed record Reading(double? Value, string Unit, DateTimeOffset? UpdatedAt);

public sealed record HeaterState(HeaterRunState State, DateTimeOffset? RunningSince, int RunTimeMinutes, string? FaultMessage = null);

public sealed record GeoPosition(double Latitude, double Longitude, double? AccuracyMeters, DateTimeOffset UpdatedAt);

public sealed record VehicleInfo(string Id, string Name, string Model, int ModelYear, string? Registration);

public sealed record SatelliteSignal(string Constellation, int Id, int? Cno);
public sealed record SatelliteView(DateTimeOffset UpdatedAt, IReadOnlyList<SatelliteSignal> Satellites);
public sealed record BenchGps(string State, int? Satellites = null, double? Hdop = null, SatelliteView? Sky = null);

public sealed record BenchStatus(uint UptimeSeconds, bool Armed, BenchGps? Gps = null, string? RemoteTicket = null);

public sealed record VehicleSnapshot(
    VehicleInfo Vehicle,
    Connectivity Connectivity,
    HeaterState Heater,
    IgnitionState Ignition,
    Reading InteriorTemperature,
    Reading? ExteriorTemperature,
    Reading BatteryVoltage,
    GeoPosition? Position)
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public BenchStatus? Bench { get; init; }
}

public sealed record Device(
    string Id,
    DeviceKind Kind,
    string Name,
    DeviceStatus Status,
    string? Installation,
    string? Hardware,
    string? Firmware,
    DateTimeOffset? LastSeen,
    IReadOnlyDictionary<string, string>? Details = null);

public sealed record CommandRequest(CommandType Type, Dictionary<string, JsonElement>? Params);

public sealed record CommandRecord(
    string Id,
    CommandType Type,
    CommandStatus Status,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    DateTimeOffset? AcknowledgedAt,
    string? Message)
{
    [JsonIgnore] public bool IsFinished => Status is CommandStatus.Completed or CommandStatus.Failed or CommandStatus.Timeout;
}

/// <summary>Validated command parameters, after parsing the untrusted request.</summary>
public sealed record CommandParameters(int? RunTimeMinutes);

/// <summary>Event pushed to the app over Server-Sent Events. Shape matches VehicleEvent in src/services/api.ts.</summary>
public abstract record VehicleEvent(string Type);
public sealed record SnapshotEvent(VehicleSnapshot Snapshot) : VehicleEvent("snapshot");
public sealed record CommandEvent(CommandRecord Command) : VehicleEvent("command");
public sealed record DevicesEvent(IReadOnlyList<Device> Devices) : VehicleEvent("devices");
