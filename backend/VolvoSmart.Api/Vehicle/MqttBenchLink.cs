using System.Text.Json;
using Microsoft.Extensions.Options;
using MQTTnet;
using VolvoSmart.Api.Domain;

namespace VolvoSmart.Api.Vehicle;

// One board-generated ticket per physical press. No queued commands or automatic retries.
public sealed class MqttBenchLink : MqttVehicleLink, IBenchLink
{
    private readonly VehicleHub _hub;
    private readonly TimeProvider _clock;
    private readonly object _gate = new();
    private string? _ticket;
    private DateTimeOffset _last;
    private Pending? _pending;
    private sealed record Pending(string Id, TaskCompletionSource<bool> Reply);
    private sealed record Status(uint? Uptime, int? Rssi, string? Ticket, long? Time);

    public MqttBenchLink(VehicleHub hub, IOptions<VolvoSmartOptions> options, TimeProvider clock,
        ILogger<MqttVehicleLink> log) : base(hub, options, clock, log)
    {
        var mqtt = options.Value.Vehicle.Mqtt;
        if (!mqtt.UseTls || string.IsNullOrWhiteSpace(mqtt.Username) || string.IsNullOrWhiteSpace(mqtt.Password))
            throw new InvalidOperationException("MQTT bench requires TLS and a separate broker account.");
        _hub = hub;
        _clock = clock;
    }

    public override string Label => "LilyGO MQTT bench";
    public override Task SendAsync(CommandRecord command, CommandParameters parameters, CancellationToken cancel)
        => throw new InvalidOperationException("Heater disabled on bench.");

    protected override void Receive(string topic, string payload, bool retained)
        => Accept(topic, payload, retained);

    internal void Accept(string topic, string payload, bool retained)
    {
        if (retained || payload.Length > 256) return;
        lock (_gate)
        {
            if (topic == Topics.Ack && _pending != null && payload == _pending.Id)
                _pending.Reply.TrySetResult(true);
            if (topic == Topics.Status && payload == "offline")
            {
                _ticket = null;
                _pending?.Reply.TrySetResult(false);
                _hub.ReportGatewayStatus(GatewayStatus.Offline);
            }
            if (topic != Topics.Telemetry) return;
            Status? s;
            try { s = JsonSerializer.Deserialize<Status>(payload); }
            catch (JsonException) { return; }
            var now = _clock.GetUtcNow();
            if (s is not { Uptime: { } up, Rssi: >= -120 and < 0, Time: { } at, Ticket: { } ticket }
                || at < now.ToUnixTimeSeconds() - 8 || at > now.ToUnixTimeSeconds() + 5
                || ticket.Length is not (0 or 32) || !ticket.All(Uri.IsHexDigit)) return;
            _last = now;
            _ticket = ticket.Length == 32 ? ticket : null;
            _hub.ReportTelemetry(new VehicleTelemetry(HeaterRunState.Unknown, null, null, null,
                IgnitionState.Unknown, "Wi-Fi", s.Rssi, new BenchStatus(up, _ticket != null, null)));
        }
    }

    public async Task<bool> PulseAsync(CancellationToken cancel)
    {
        Pending p;
        string ticket;
        lock (_gate)
        {
            if (!IsConnected || _ticket == null || _pending != null || _clock.GetUtcNow() - _last > TimeSpan.FromSeconds(8))
                return false;
            p = new(Guid.NewGuid().ToString("N"), new(TaskCreationOptions.RunContinuationsAsynchronously));
            _pending = p;
            ticket = _ticket;
            _ticket = null;
        }
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancel);
            timeout.CancelAfter(TimeSpan.FromSeconds(5));
            var msg = new MqttApplicationMessageBuilder().WithTopic(Topics.Command)
                .WithPayload(JsonSerializer.Serialize(new { pulse = p.Id, ticket, issued = _clock.GetUtcNow().ToUnixTimeSeconds() }))
                .Build();
            var sent = await Client.PublishAsync(msg, timeout.Token);
            return sent.IsSuccess && await p.Reply.Task.WaitAsync(timeout.Token);
        }
        catch (Exception ex) when (ex is OperationCanceledException or MQTTnet.Exceptions.MqttCommunicationException or InvalidOperationException)
        { return false; }
        finally { lock (_gate) _pending = null; }
    }
}
