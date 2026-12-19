using System.Threading.Channels;
using Microsoft.Extensions.Options;
using VolvoSmart.Api.Domain;

namespace VolvoSmart.Api.Vehicle;

/// <summary>What the in-car gateway reports in one telemetry message.</summary>
public sealed record VehicleTelemetry(
    HeaterRunState Heater,
    string? HeaterFault,
    double? InteriorTemperatureC,
    double? BatteryVoltage,
    IgnitionState Ignition,
    string? Network,
    int? SignalDbm,
    BenchStatus? Bench = null,
    GeoPosition? Position = null);

public enum CommandRejection { None, VehicleOffline, VehicleAsleep, CommandInProgress, InvalidParameters }

/// <summary>What the gateway says on its status topic.</summary>
public enum GatewayStatus { Online, Sleeping, Offline }

/// <summary>
/// Server-side source of truth for the vehicle: latest telemetry, devices and commands.
///
/// The link to the car (simulated now, MQTT later) reports into this class. The hub
/// never marks the heater as running because a command was sent: a command is only
/// "completed" when telemetry from the vehicle shows the requested heater state.
/// </summary>
public sealed class VehicleHub
{
    private const int MaxStoredCommands = 50;

    private readonly object _gate = new();
    private readonly VehicleOptions _options;
    private readonly TimeProvider _time;
    private readonly ILogger<VehicleHub> _log;
    private readonly Dictionary<string, CommandRecord> _commands = new();
    private readonly Queue<string> _commandOrder = new();
    private readonly HashSet<Channel<VehicleEvent>> _subscribers = new();
    private readonly IReadOnlyList<Device> _deviceCatalog;
    private readonly DateTimeOffset _started;

    private VehicleSnapshot _snapshot;
    private DateTimeOffset? _lastSeen;
    private string? _activeCommandId;
    private int _pendingRunTimeMinutes;

    public VehicleHub(IOptions<VolvoSmartOptions> options, TimeProvider time, ILogger<VehicleHub> log)
    {
        _options = options.Value.Vehicle;
        _time = time;
        _log = log;
        _deviceCatalog = _options.Link.ToLowerInvariant() is "wifibench" or "mqttbench"
            ? [new Device("bench", DeviceKind.Gateway, "LilyGO Wi-Fi bench", DeviceStatus.Offline,
                "USB only", "T-A7670E", "wifi_bench", null)]
            : DeviceCatalog.Default;
        _pendingRunTimeMinutes = _options.DefaultRunTimeMinutes;
        _started = time.GetUtcNow();

        _snapshot = new VehicleSnapshot(
            new VehicleInfo(_options.Id, _options.Name, _options.Model, _options.ModelYear, _options.Registration),
            new Connectivity(ConnectivityStatus.Unknown, null, null, null),
            new HeaterState(HeaterRunState.Unknown, null, _options.DefaultRunTimeMinutes),
            IgnitionState.Unknown,
            new Reading(null, "°C", null),
            null,
            new Reading(null, "V", null),
            null);
    }

    public string VehicleId => _options.Id;

    public VehicleSnapshot GetSnapshot()
    {
        lock (_gate) return _snapshot;
    }

    public IReadOnlyList<Device> GetDevices()
    {
        lock (_gate) return BuildDevices();
    }

    public CommandRecord? GetCommand(string id)
    {
        lock (_gate) return _commands.GetValueOrDefault(id);
    }

    public bool IsOnline
    {
        get { lock (_gate) return _snapshot.Connectivity.Status == ConnectivityStatus.Online; }
    }

    // ---- Commands from the app ---------------------------------------------------

    /// <summary>Validates and registers a command. The caller then hands it to the vehicle link.</summary>
    public (CommandRecord? Command, CommandRejection Rejection) CreateCommand(CommandType type, CommandParameters parameters)
    {
        if (parameters.RunTimeMinutes is { } m && (m < 1 || m > _options.MaxRunTimeMinutes))
            return (null, CommandRejection.InvalidParameters);

        CommandRecord cmd;
        lock (_gate)
        {
            if (_snapshot.Connectivity.Status == ConnectivityStatus.Sleeping) return (null, CommandRejection.VehicleAsleep);
            if (_snapshot.Connectivity.Status != ConnectivityStatus.Online) return (null, CommandRejection.VehicleOffline);
            if (_activeCommandId is not null && _commands.TryGetValue(_activeCommandId, out var active) && !active.IsFinished)
                return (null, CommandRejection.CommandInProgress);

            var now = _time.GetUtcNow();
            cmd = new CommandRecord(Guid.NewGuid().ToString("N"), type, CommandStatus.Pending, now, now, null, null);
            Store(cmd);
            _activeCommandId = cmd.Id;
            if (type == CommandType.HeaterStart) _pendingRunTimeMinutes = parameters.RunTimeMinutes ?? _options.DefaultRunTimeMinutes;
        }

        _ = TimeoutAfterAsync(cmd.Id, TimeSpan.FromSeconds(_options.CommandTimeoutSeconds));
        return (cmd, CommandRejection.None);
    }

    public CommandRecord? MarkSent(string id) => Update(id, c => c.Status == CommandStatus.Pending
        ? c with { Status = CommandStatus.Sent, Message = "Sent to vehicle" }
        : c);

    public void MarkSendFailed(string id, string message) => Update(id, c => c with { Status = CommandStatus.Failed, Message = message });

    // ---- Reports from the vehicle link ----------------------------------------------

    /// <summary>The gateway confirmed it received the command. This does NOT mean the heater is running.</summary>
    public void ReportCommandAcknowledged(string id) => Update(id, c => c.Status is CommandStatus.Pending or CommandStatus.Sent
        ? c with { Status = CommandStatus.Acknowledged, AcknowledgedAt = _time.GetUtcNow(), Message = "Received by vehicle gateway" }
        : c);

    /// <summary>The gateway refused or could not carry out the command.</summary>
    public void ReportCommandRejected(string id, string message) =>
        Update(id, c => c with { Status = CommandStatus.Failed, Message = message });

    public void ReportTelemetry(VehicleTelemetry t)
    {
        var now = _time.GetUtcNow();
        CommandRecord? finished = null;
        VehicleSnapshot snapshot;
        IReadOnlyList<Device> devices;

        lock (_gate)
        {
            _lastSeen = now;
            var previous = _snapshot.Heater;
            var heater = t.Heater switch
            {
                HeaterRunState.Running => new HeaterState(
                    HeaterRunState.Running,
                    previous.State == HeaterRunState.Running ? previous.RunningSince : now,
                    previous.State == HeaterRunState.Running ? previous.RunTimeMinutes : _pendingRunTimeMinutes),
                HeaterRunState.Fault => new HeaterState(HeaterRunState.Fault, null, previous.RunTimeMinutes, t.HeaterFault ?? "The heater reported a fault"),
                _ => new HeaterState(t.Heater, null, previous.RunTimeMinutes),
            };

            _snapshot = _snapshot with
            {
                Connectivity = new Connectivity(ConnectivityStatus.Online, now, t.Network, t.SignalDbm),
                Heater = heater,
                Ignition = t.Ignition,
                InteriorTemperature = new Reading(t.InteriorTemperatureC, "°C", t.InteriorTemperatureC is null ? null : now),
                BatteryVoltage = new Reading(t.BatteryVoltage, "V", t.BatteryVoltage is null ? null : now),
                Bench = t.Bench,
                Position = t.Position,
            };

            finished = CompleteActiveCommandFromFeedback(heater);
            snapshot = _snapshot;
            devices = BuildDevices();
        }

        if (finished is not null) Publish(new CommandEvent(finished));
        Publish(new SnapshotEvent(snapshot));
        Publish(new DevicesEvent(devices));
    }

    /// <summary>
    /// The gateway's status topic. "online" is ignored: the gateway cannot retain its Last Will,
    /// so a retained "online" may be stale. Only telemetry proves the car is reachable.
    /// </summary>
    public void ReportGatewayStatus(GatewayStatus status)
    {
        if (status == GatewayStatus.Online) return;
        var next = status == GatewayStatus.Sleeping ? ConnectivityStatus.Sleeping : ConnectivityStatus.Offline;

        CommandRecord? failed = null;
        VehicleSnapshot snapshot;
        IReadOnlyList<Device> devices;
        lock (_gate)
        {
            if (_snapshot.Connectivity.Status == next) return;
            _snapshot = _snapshot with
            {
                Connectivity = _snapshot.Connectivity with { Status = next }, Position = null, Bench = null,
            };

            // A command still waiting for the car will not be answered now.
            if (_activeCommandId is not null && _commands.TryGetValue(_activeCommandId, out var cmd) && !cmd.IsFinished)
            {
                failed = cmd with
                {
                    Status = CommandStatus.Failed,
                    UpdatedAt = _time.GetUtcNow(),
                    Message = next == ConnectivityStatus.Sleeping ? "The car went to sleep before confirming." : "The car lost its connection.",
                };
                Store(failed);
            }
            snapshot = _snapshot;
            devices = BuildDevices();
        }

        _log.LogInformation("Vehicle {VehicleId} is {Status}", _options.Id, next);
        if (failed is not null) Publish(new CommandEvent(failed));
        Publish(new SnapshotEvent(snapshot));
        Publish(new DevicesEvent(devices));
    }

    /// <summary>Called periodically: marks the vehicle offline when the gateway has gone quiet.</summary>
    public void CheckLiveness()
    {
        VehicleSnapshot snapshot;
        IReadOnlyList<Device> devices;
        lock (_gate)
        {
            // A sleeping car is quiet on purpose; it is only lost when it misses its check-in.
            var allowed = _snapshot.Connectivity.Status == ConnectivityStatus.Sleeping
                ? _options.SleepingOfflineAfterSeconds
                : _options.OfflineAfterSeconds;
            // Before the first message, count from server start so a restart does not show "offline" at once.
            var quiet = _time.GetUtcNow() - (_lastSeen ?? _started) > TimeSpan.FromSeconds(allowed);
            if (!quiet || _snapshot.Connectivity.Status == ConnectivityStatus.Offline) return;

            _snapshot = _snapshot with
            {
                Connectivity = _snapshot.Connectivity with { Status = ConnectivityStatus.Offline }, Position = null, Bench = null,
            };
            snapshot = _snapshot;
            devices = BuildDevices();
        }
        _log.LogWarning("Vehicle {VehicleId} is offline (last seen {LastSeen})", _options.Id, _lastSeen);
        Publish(new SnapshotEvent(snapshot));
        Publish(new DevicesEvent(devices));
    }

    // ---- Live events (Server-Sent Events) ---------------------------------------------

    public ChannelReader<VehicleEvent> Subscribe(CancellationToken cancel)
    {
        var channel = Channel.CreateBounded<VehicleEvent>(new BoundedChannelOptions(64) { FullMode = BoundedChannelFullMode.DropOldest });
        lock (_subscribers) _subscribers.Add(channel);
        cancel.Register(() =>
        {
            lock (_subscribers) _subscribers.Remove(channel);
            channel.Writer.TryComplete();
        });
        return channel.Reader;
    }

    private void Publish(VehicleEvent e)
    {
        lock (_subscribers)
            foreach (var s in _subscribers) s.Writer.TryWrite(e);
    }

    // ---- Internals -------------------------------------------------------------------

    private CommandRecord? CompleteActiveCommandFromFeedback(HeaterState heater)
    {
        if (_activeCommandId is null || !_commands.TryGetValue(_activeCommandId, out var cmd) || cmd.IsFinished) return null;
        // Only feedback after the vehicle received the command counts.
        if (cmd.Status != CommandStatus.Acknowledged) return null;

        CommandRecord? next = (cmd.Type, heater.State) switch
        {
            (CommandType.HeaterStart, HeaterRunState.Running) => cmd with { Status = CommandStatus.Completed, Message = "Confirmed by heater feedback" },
            (CommandType.HeaterStart, HeaterRunState.Fault) => cmd with { Status = CommandStatus.Failed, Message = "Heater did not confirm start" },
            (CommandType.HeaterStop, HeaterRunState.Off) => cmd with { Status = CommandStatus.Completed, Message = "Confirmed by heater feedback" },
            _ => null,
        };
        if (next is null) return null;
        next = next with { UpdatedAt = _time.GetUtcNow() };
        Store(next);
        return next;
    }

    private CommandRecord? Update(string id, Func<CommandRecord, CommandRecord> change)
    {
        CommandRecord next;
        lock (_gate)
        {
            if (!_commands.TryGetValue(id, out var current) || current.IsFinished) return current;
            next = change(current);
            if (next == current) return current;
            next = next with { UpdatedAt = _time.GetUtcNow() };
            Store(next);
        }
        Publish(new CommandEvent(next));
        return next;
    }

    private async Task TimeoutAfterAsync(string id, TimeSpan after)
    {
        await Task.Delay(after, _time);
        Update(id, c => c with
        {
            Status = CommandStatus.Timeout,
            Message = c.AcknowledgedAt is null
                ? "The vehicle did not respond. It may be out of coverage."
                : "No confirmation from the heater.",
        });
    }

    private void Store(CommandRecord cmd)
    {
        if (!_commands.ContainsKey(cmd.Id))
        {
            _commandOrder.Enqueue(cmd.Id);
            while (_commandOrder.Count > MaxStoredCommands) _commands.Remove(_commandOrder.Dequeue());
        }
        _commands[cmd.Id] = cmd;
    }

    private IReadOnlyList<Device> BuildDevices()
    {
        var online = _snapshot.Connectivity.Status == ConnectivityStatus.Online;
        return _deviceCatalog
            .Select(d => d.Kind == DeviceKind.Gps && _snapshot.Bench?.Gps is {} gps
                ? d with { Hardware = "LilyGO A7670E GNSS", Status = DeviceStatus.Offline }
                : d)
            .Select(d => d.Status == DeviceStatus.NotInstalled
                ? d
                : d with { Status = online ? DeviceStatus.Online : DeviceStatus.Offline, LastSeen = _lastSeen })
            .ToList();
    }
}
