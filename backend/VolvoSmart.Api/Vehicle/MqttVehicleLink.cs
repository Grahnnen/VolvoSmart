using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;
using MQTTnet;
using MQTTnet.Protocol;
using VolvoSmart.Api.Domain;

namespace VolvoSmart.Api.Vehicle;

/// <summary>
/// The real car: the gateway in the car and this server both connect out to an MQTT broker
/// (docs/mqtt-contract.md). Commands go out on <c>cmd</c>; acks, telemetry and status come back
/// and are reported to <see cref="VehicleHub"/>, which decides what they mean.
/// </summary>
public class MqttVehicleLink : BackgroundService, IVehicleLink
{
    private static readonly TimeSpan MinBackoff = TimeSpan.FromSeconds(2);
    private static readonly TimeSpan MaxBackoff = TimeSpan.FromMinutes(1);

    private readonly VehicleHub _hub;
    private readonly MqttOptions _mqtt;
    private readonly TimeProvider _time;
    private readonly ILogger<MqttVehicleLink> _log;
    private readonly MqttTopics _topics;
    private readonly IMqttClient _client;

    public MqttVehicleLink(VehicleHub hub, IOptions<VolvoSmartOptions> options, TimeProvider time, ILogger<MqttVehicleLink> log)
    {
        _hub = hub;
        _mqtt = options.Value.Vehicle.Mqtt;
        _time = time;
        _log = log;
        _topics = new MqttTopics(_mqtt.TopicPrefix, options.Value.Vehicle.Id);
        _client = new MqttClientFactory().CreateMqttClient();
        _client.ApplicationMessageReceivedAsync += e =>
        {
            var payload = Encoding.UTF8.GetString(e.ApplicationMessage.Payload);
            Receive(e.ApplicationMessage.Topic, payload, e.ApplicationMessage.Retain);
            return Task.CompletedTask;
        };
    }

    private readonly object _remoteLock = new();
    private string? _usedTicket;
    private TaskCompletionSource<bool>? _waiting;
    private DateTimeOffset _nextPulse;

    protected virtual void Receive(string topic, string payload, bool retained)
    {
        if (retained && (topic == _topics.Telemetry || topic == _topics.Ack)) return;
        if (topic == _topics.Ack && payload.Contains("pulseDone", StringComparison.Ordinal))
        {
            try
            {
                using var msg = JsonDocument.Parse(payload);
                if (msg.RootElement.ValueKind == JsonValueKind.Object &&
                    msg.RootElement.TryGetProperty("pulseDone", out var value) && value.ValueKind == JsonValueKind.String)
                    lock (_remoteLock)
                        if (_usedTicket == value.GetString() && _waiting?.TrySetResult(true) == true)
                            _log.LogInformation("Remote pulse confirmed by gateway. Heater state unknown.");
            }
            catch (JsonException) { }
            return;
        }
        MqttMessageHandler.Handle(_hub, _topics, topic, payload, _log);
    }

    internal static bool CanPulse(VehicleSnapshot s, string? ticket, DateTimeOffset now) =>
        s.Connectivity.Status == ConnectivityStatus.Online && s.Connectivity.LastSeen is { } seen &&
        now >= seen && now - seen < TimeSpan.FromSeconds(125) &&
        s.Bench is { Armed: true, RemoteTicket: { Length: 32 } current } && current == ticket;

    internal static bool FreshPress(long sentAtMs, DateTimeOffset now) =>
        sentAtMs >= now.ToUnixTimeMilliseconds() - 5000 && sentAtMs <= now.ToUnixTimeMilliseconds() + 3000;

    public async Task<bool> PulseRemoteAsync(string? ticket, long sentAtMs, CancellationToken cancel)
    {
        var reply = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        int ageMs;
        lock (_remoteLock)
        {
            var now = _time.GetUtcNow();
            var snapshot = _hub.GetSnapshot();
            if (!_mqtt.UseTls || !_client.IsConnected || _waiting != null || _usedTicket == ticket ||
                now < _nextPulse || !FreshPress(sentAtMs, now) || !CanPulse(snapshot, ticket, now)) return false;
            ageMs = (int)(now - snapshot.Connectivity.LastSeen!.Value).TotalMilliseconds;
            _nextPulse = now.AddSeconds(5);
            _usedTicket = ticket;
            _waiting = reply;
        }
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancel);
            timeout.CancelAfter(TimeSpan.FromSeconds(9));
            var message = new MqttApplicationMessageBuilder().WithTopic(_topics.Command)
                .WithQualityOfServiceLevel(MqttQualityOfServiceLevel.AtMostOnce)
                .WithPayload(JsonSerializer.Serialize(new { type = "remote.pulse", ticket, ageMs })).Build();
            var sent = await _client.PublishAsync(message, timeout.Token);
            return sent.IsSuccess && await reply.Task.WaitAsync(timeout.Token);
        }
        catch (Exception e) when (e is OperationCanceledException or MQTTnet.Exceptions.MqttCommunicationException or InvalidOperationException)
        { return false; }
        finally { lock (_remoteLock) _waiting = null; }
    }

    protected MqttTopics Topics => _topics;
    protected IMqttClient Client => _client;
    public virtual string Label => $"MQTT · {_mqtt.Host}";

    public bool IsConnected => _client.IsConnected;

    public virtual async Task SendAsync(CommandRecord command, CommandParameters parameters, CancellationToken cancel)
    {
        if (!_client.IsConnected) throw new InvalidOperationException("Not connected to the MQTT broker.");

        var payload = JsonSerializer.Serialize(new CommandMessage(command.Id, command.Type, _time.GetUtcNow().ToUnixTimeSeconds()), MqttMessageHandler.Json);
        var message = new MqttApplicationMessageBuilder()
            .WithTopic(_topics.Command)
            .WithPayload(payload)
            .WithQualityOfServiceLevel(MqttQualityOfServiceLevel.AtLeastOnce)
            .Build();

        var result = await _client.PublishAsync(message, cancel);
        if (!result.IsSuccess) throw new InvalidOperationException($"The broker refused the command: {result.ReasonCode}");
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (string.IsNullOrWhiteSpace(_mqtt.Host))
            throw new InvalidOperationException("VolvoSmart:Vehicle:Mqtt:Host is not set.");
        if (!_mqtt.UseTls)
            _log.LogWarning("MQTT without TLS. Only use this for a broker on this machine.");

        var options = BuildClientOptions();
        var backoff = MinBackoff;
        while (!stoppingToken.IsCancellationRequested)
        {
            if (!_client.IsConnected)
            {
                try
                {
                    await _client.ConnectAsync(options, stoppingToken);
                    await SubscribeAsync(stoppingToken);
                    _log.LogInformation("Connected to MQTT broker {Host}:{Port}", _mqtt.Host, _mqtt.Port);
                    backoff = MinBackoff;
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception e)
                {
                    _log.LogWarning("Could not connect to MQTT broker {Host}:{Port}: {Error}. Retrying in {Delay} s",
                        _mqtt.Host, _mqtt.Port, e.Message, backoff.TotalSeconds);
                    await Task.Delay(backoff, _time, stoppingToken).ContinueWith(_ => { }, TaskScheduler.Default);
                    backoff = TimeSpan.FromTicks(Math.Min(backoff.Ticks * 2, MaxBackoff.Ticks));
                    continue;
                }
            }
            await Task.Delay(TimeSpan.FromSeconds(5), _time, stoppingToken).ContinueWith(_ => { }, TaskScheduler.Default);
        }

        if (_client.IsConnected)
            await _client.DisconnectAsync(new MqttClientDisconnectOptionsBuilder().Build(), CancellationToken.None);
    }

    public override void Dispose()
    {
        _client.Dispose();
        base.Dispose();
    }

    private MqttClientOptions BuildClientOptions()
    {
        var builder = new MqttClientOptionsBuilder()
            .WithTcpServer(_mqtt.Host, _mqtt.Port)
            .WithClientId(_mqtt.ClientId)
            .WithCleanSession(true)
            .WithKeepAlivePeriod(TimeSpan.FromSeconds(30))
            .WithTimeout(TimeSpan.FromSeconds(15));
        if (!string.IsNullOrEmpty(_mqtt.Username)) builder.WithCredentials(_mqtt.Username, _mqtt.Password);
        // TLS verifies the broker's certificate against the system's trusted roots.
        if (_mqtt.UseTls) builder.WithTlsOptions(t => t.UseTls());
        return builder.Build();
    }

    private async Task SubscribeAsync(CancellationToken cancel)
    {
        var subscribe = new MqttClientSubscribeOptionsBuilder()
            .WithTopicFilter(_topics.Ack, MqttQualityOfServiceLevel.AtLeastOnce)
            .WithTopicFilter(_topics.Telemetry, MqttQualityOfServiceLevel.AtLeastOnce)
            .WithTopicFilter(_topics.Status, MqttQualityOfServiceLevel.AtLeastOnce)
            .Build();
        var result = await _client.SubscribeAsync(subscribe, cancel);
        foreach (var item in result.Items)
        {
            if ((int)item.ResultCode > 2)
                throw new InvalidOperationException($"The broker refused the subscription to {item.TopicFilter.Topic} ({item.ResultCode}). Check the ACL.");
        }
    }

    private sealed record CommandMessage(string Id, CommandType Type, long IssuedAt);
}

public sealed record MqttTopics(string Prefix, string VehicleId)
{
    public string Command => $"{Prefix}/{VehicleId}/cmd";
    public string Ack => $"{Prefix}/{VehicleId}/cmd/ack";
    public string Telemetry => $"{Prefix}/{VehicleId}/telemetry";
    public string Status => $"{Prefix}/{VehicleId}/status";
}

/// <summary>
/// Turns what the gateway publishes into reports to the hub. Everything from the car is
/// untrusted input: anything malformed is logged and ignored, never guessed.
/// </summary>
public static class MqttMessageHandler
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
    };

    public static void Handle(VehicleHub hub, MqttTopics topics, string topic, string payload, ILogger log)
    {
        try
        {
            if (topic == topics.Telemetry) HandleTelemetry(hub, payload, log);
            else if (topic == topics.Ack) HandleAck(hub, payload, log);
            else if (topic == topics.Status) HandleStatus(hub, payload, log);
        }
        catch (JsonException e)
        {
            log.LogWarning("Ignored malformed message on {Topic}: {Error}", topic, e.Message);
        }
    }

    private static void HandleTelemetry(VehicleHub hub, string payload, ILogger log)
    {
        var t = JsonSerializer.Deserialize<TelemetryMessage>(payload, Json);
        // A missing heater state must never be read as "off".
        if (t?.Heater is not { } heater)
        {
            log.LogWarning("Ignored telemetry without a heater state");
            return;
        }
        BenchStatus? remote = null;
        GeoPosition? position = null;
        if (t is { Network: "LTE", RemoteTicket: { } key, UptimeSeconds: { } up } &&
            heater == HeaterRunState.Unknown && key.Length is 0 or 32 && key.All(Uri.IsHexDigit))
        {
            var now = DateTimeOffset.UtcNow;
            var (gps, fix) = BenchNmea.Decode(t.GpsState, t.Gga, t.GpsAgeMs, now);
            if (gps is { State: "fixed" or "searching" })
                gps = gps with { Sky = BenchNmea.DecodeSky(t.Gsv, t.GsvAgeMs, now) };
            if (gps != null && hub.GetSnapshot().Bench?.Gps?.State != gps.State)
                log.LogInformation("LTE GPS {State}, satellites used {Used}, visible {Visible}",
                    gps.State, gps.Satellites, gps.Sky?.Satellites.Count);
            position = fix;
            remote = new BenchStatus(up, key.Length == 32, gps, key);
        }
        hub.ReportTelemetry(new VehicleTelemetry(
            heater,
            t.HeaterFault,
            t.InteriorTemperatureC,
            t.BatteryVoltage,
            t.Ignition ?? IgnitionState.Unknown,
            t.Network,
            t.SignalDbm, remote, position));
    }

    private static void HandleAck(VehicleHub hub, string payload, ILogger log)
    {
        var ack = JsonSerializer.Deserialize<AckMessage>(payload, Json);
        if (string.IsNullOrEmpty(ack?.Id))
        {
            log.LogWarning("Ignored an ack without a command id");
            return;
        }
        switch (ack.Status)
        {
            case "acknowledged":
                hub.ReportCommandAcknowledged(ack.Id);
                break;
            case "failed":
                log.LogInformation("The car refused command {CommandId}: {Reason}", ack.Id, ack.Message);
                hub.ReportCommandRejected(ack.Id, Explain(ack.Message));
                break;
            default:
                log.LogWarning("Ignored an ack with status {Status}", ack.Status);
                break;
        }
    }

    private static void HandleStatus(VehicleHub hub, string payload, ILogger log)
    {
        GatewayStatus? status = payload.Trim().Trim('"') switch
        {
            "online" => GatewayStatus.Online,
            "sleeping" => GatewayStatus.Sleeping,
            "offline" => GatewayStatus.Offline,
            _ => null,
        };
        if (status is { } s) hub.ReportGatewayStatus(s);
        else log.LogWarning("Ignored an unknown gateway status");
    }

    /// <summary>The gateway's failure codes, in words for the app.</summary>
    public static string Explain(string? code) => code switch
    {
        "expired" => "The command reached the car too late and was ignored.",
        "battery_low" => "The car's battery is too low to start the heater.",
        "busy" => "The car was busy with another command. Try again.",
        "unknown_command" => "The car does not know this command. The gateway firmware may need an update.",
        null or "" => "The car refused the command.",
        _ => $"The car refused the command ({code}).",
    };

    private sealed record TelemetryMessage(
        HeaterRunState? Heater,
        string? HeaterFault,
        double? InteriorTemperatureC,
        double? BatteryVoltage,
        IgnitionState? Ignition,
        string? Network,
        int? SignalDbm,
        string? RemoteTicket,
        uint? UptimeSeconds,
        string? GpsState, string? Gga, uint? GpsAgeMs, string? Gsv, uint? GsvAgeMs);

    private sealed record AckMessage(string? Id, string? Status, string? Message);
}
