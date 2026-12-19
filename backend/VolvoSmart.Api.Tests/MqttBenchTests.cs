using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using VolvoSmart.Api.Domain;
using VolvoSmart.Api.Vehicle;

namespace VolvoSmart.Api.Tests;

public sealed class MqttBenchTests
{
    [Fact]
    public void Lte_position_and_satellites_require_fresh_valid_sentences()
    {
        var hub = new VehicleHub(Options.Create(new VolvoSmartOptions()), TimeProvider.System, NullLogger<VehicleHub>.Instance);
        var topics = new MqttTopics("volvosmart", "v945-001");
        void Report(int age) => MqttMessageHandler.Handle(hub, topics, topics.Telemetry,
            JsonSerializer.Serialize(new { heater="unknown", network="LTE", uptimeSeconds=42,
                remoteTicket=new string('b',32), gpsState="receiving", gga=BenchNmeaTests.Fix, gpsAgeMs=age,
                gsv=BenchNmeaTests.Sentence("GPGSV,1,1,01,03,12,120,21"), gsvAgeMs=age }), NullLogger.Instance);
        Report(100);
        var s=hub.GetSnapshot();
        Assert.Equal(48.1173, s.Position!.Latitude, 5);
        Assert.Equal(8, s.Bench!.Gps!.Satellites);
        Assert.Single(s.Bench.Gps.Sky!.Satellites);
        Assert.True(s.Bench.Armed);
        Report(12000);
        Assert.Null(hub.GetSnapshot().Position);
        Assert.Null(hub.GetSnapshot().Bench!.Gps!.Sky);
    }

    [Fact]
    public void Lte_remote_requires_a_current_ticket_and_a_fresh_app_press()
    {
        var opts = Options.Create(new VolvoSmartOptions());
        var hub = new VehicleHub(opts, TimeProvider.System, NullLogger<VehicleHub>.Instance);
        var topics = new MqttTopics("volvosmart", "v945-001");
        var token = new string('b', 32);
        void Report(string key) => MqttMessageHandler.Handle(hub, topics, topics.Telemetry,
            JsonSerializer.Serialize(new { heater="unknown", ignition="unknown", network="LTE",
                uptimeSeconds=42, remoteTicket=key }), NullLogger.Instance);
        Report("");
        Assert.False(MqttVehicleLink.CanPulse(hub.GetSnapshot(), "", DateTimeOffset.UtcNow));
        Report("broken");
        Assert.Null(hub.GetSnapshot().Bench);
        Report(token);
        var s = hub.GetSnapshot();
        var t = s.Connectivity.LastSeen!.Value;
        Assert.Equal(HeaterRunState.Unknown, s.Heater.State);
        Assert.True(MqttVehicleLink.CanPulse(s, token, t.AddSeconds(3)));
        Assert.False(MqttVehicleLink.CanPulse(s, new string('a',32), t));
        Assert.True(MqttVehicleLink.CanPulse(s, token, t.AddSeconds(119)));
        Assert.False(MqttVehicleLink.CanPulse(s, token, t.AddSeconds(125)));
        Assert.True(MqttVehicleLink.FreshPress(t.ToUnixTimeMilliseconds(), t.AddSeconds(2)));
        Assert.False(MqttVehicleLink.FreshPress(t.ToUnixTimeMilliseconds(), t.AddSeconds(6)));
        Assert.False(MqttVehicleLink.FreshPress(t.ToUnixTimeMilliseconds(), t.AddSeconds(-4)));
        Assert.False(MqttVehicleLink.FreshPress(0, t));
        Report("");
        Assert.False(MqttVehicleLink.CanPulse(hub.GetSnapshot(), token, DateTimeOffset.UtcNow));
        Report(token);
        hub.ReportGatewayStatus(GatewayStatus.Offline);
        Assert.False(MqttVehicleLink.CanPulse(hub.GetSnapshot(), token, DateTimeOffset.UtcNow));
    }

    [Fact]
    public async Task Only_fresh_nonretained_board_messages_arm_the_bench()
    {
        var settings = Options.Create(new VolvoSmartOptions());
        var v = settings.Value.Vehicle;
        v.Link = "MqttBench";
        v.Mqtt.Username = "test";
        v.Mqtt.Password = "test";
        var hub = new VehicleHub(settings, TimeProvider.System, NullLogger<VehicleHub>.Instance);
        using var link = new MqttBenchLink(hub, settings, TimeProvider.System, NullLogger<MqttVehicleLink>.Instance);
        var topics = new MqttTopics(v.Mqtt.TopicPrefix, v.Id);
        string Message(int offset, string ticket) => JsonSerializer.Serialize(new {
            Time = DateTimeOffset.UtcNow.ToUnixTimeSeconds()+offset, Rssi = -65, Uptime = 12, Ticket = ticket });
        var code = new string('b', 32);
        link.Accept(topics.Telemetry, Message(-30, code), false);
        link.Accept(topics.Telemetry, Message(90, code), false);
        link.Accept(topics.Telemetry, Message(0, code), true);
        link.Accept(topics.Telemetry, Message(0, "bad"), false);
        link.Accept(topics.Telemetry, "{}", false);
        link.Accept(topics.Command, Message(0, code), false);
        Assert.Null(hub.GetSnapshot().Bench);
        link.Accept(topics.Telemetry, Message(0, code), false);
        Assert.True(hub.GetSnapshot().Bench?.Armed);
        Assert.Equal(HeaterRunState.Unknown, hub.GetSnapshot().Heater.State);
        Assert.False(await link.PulseAsync(default)); // no broker
        link.Accept(topics.Telemetry, Message(0, ""), false);
        Assert.False(hub.GetSnapshot().Bench?.Armed);
        link.Accept(topics.Status, "offline", false);
        Assert.Null(hub.GetSnapshot().Bench);
        Assert.False(hub.IsOnline);
    }
}
