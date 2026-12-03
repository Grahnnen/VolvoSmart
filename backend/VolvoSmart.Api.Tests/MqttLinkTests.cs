using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using MQTTnet;
using MQTTnet.Protocol;
using MQTTnet.Server;
using VolvoSmart.Api.Auth;

namespace VolvoSmart.Api.Tests;

/// <summary>
/// The server against a real (in-process) MQTT broker and a fake gateway that speaks
/// docs/mqtt-contract.md the way firmware/src/main.cpp does.
/// </summary>
public sealed class MqttLinkTests
{
    private const string Vehicle = "/api/vehicles/v945-001";

    [Fact]
    public async Task Start_is_sent_with_issuedAt_and_completes_on_running_telemetry()
    {
        await using var env = await MqttEnv.StartAsync();
        var c = await env.SignedIn();

        await env.Car.Telemetry("off");
        await WaitFor(c, s => s.GetProperty("connectivity").GetProperty("status").GetString() == "online");

        var id = await PostCommand(c, "heater.start");
        var cmd = await env.Car.NextCommand();
        Assert.Equal(id, cmd.GetProperty("id").GetString());
        Assert.Equal("heater.start", cmd.GetProperty("type").GetString());
        Assert.InRange(cmd.GetProperty("issuedAt").GetInt64(), DateTimeOffset.UtcNow.ToUnixTimeSeconds() - 10, DateTimeOffset.UtcNow.ToUnixTimeSeconds() + 1);

        await env.Car.Ack(id, null);
        await WaitForCommand(c, id, "acknowledged");

        await env.Car.Telemetry("running");
        await WaitForCommand(c, id, "completed");
        var snapshot = await c.GetFromJsonAsync<JsonElement>(Vehicle);
        Assert.Equal("running", snapshot.GetProperty("heater").GetProperty("state").GetString());
        Assert.Equal(12.4, snapshot.GetProperty("batteryVoltage").GetProperty("value").GetDouble());
        Assert.Equal(JsonValueKind.Null, snapshot.GetProperty("interiorTemperature").GetProperty("value").ValueKind);
    }

    [Fact]
    public async Task Failed_ack_fails_the_command_with_a_readable_reason()
    {
        await using var env = await MqttEnv.StartAsync();
        var c = await env.SignedIn();
        await env.Car.Telemetry("off");
        await WaitFor(c, s => s.GetProperty("connectivity").GetProperty("status").GetString() == "online");

        var id = await PostCommand(c, "heater.start");
        await env.Car.NextCommand();
        await env.Car.Ack(id, "battery_low");

        var cmd = await WaitForCommand(c, id, "failed");
        Assert.Contains("battery is too low", cmd.GetProperty("message").GetString());
    }

    [Fact]
    public async Task Sleeping_car_is_shown_asleep_and_refuses_commands()
    {
        await using var env = await MqttEnv.StartAsync();
        var c = await env.SignedIn();
        await env.Car.Telemetry("off");
        await WaitFor(c, s => s.GetProperty("connectivity").GetProperty("status").GetString() == "online");

        await env.Car.Status("sleeping");
        await WaitFor(c, s => s.GetProperty("connectivity").GetProperty("status").GetString() == "sleeping");

        var res = await c.PostAsJsonAsync(Vehicle + "/commands", new { type = "heater.start" });
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Contains("asleep", await res.Content.ReadAsStringAsync());

        // A retained "online" proves nothing; only telemetry wakes it in the app.
        await env.Car.Status("online");
        await Task.Delay(300);
        Assert.Equal("sleeping", (await c.GetFromJsonAsync<JsonElement>(Vehicle)).GetProperty("connectivity").GetProperty("status").GetString());

        await env.Car.Telemetry("off");
        await WaitFor(c, s => s.GetProperty("connectivity").GetProperty("status").GetString() == "online");
    }

    [Fact]
    public async Task Telemetry_without_heater_state_is_ignored_not_read_as_off()
    {
        await using var env = await MqttEnv.StartAsync();
        var c = await env.SignedIn();
        await env.Car.Telemetry("running");
        await WaitFor(c, s => s.GetProperty("heater").GetProperty("state").GetString() == "running");

        await env.Car.Publish("telemetry", """{"batteryVoltage":12.1,"ignition":"off"}""");
        await env.Car.Publish("telemetry", "not json");
        await Task.Delay(300);
        var snapshot = await c.GetFromJsonAsync<JsonElement>(Vehicle);
        Assert.Equal("running", snapshot.GetProperty("heater").GetProperty("state").GetString());
        Assert.Equal(12.4, snapshot.GetProperty("batteryVoltage").GetProperty("value").GetDouble());
    }

    // ---- helpers ----

    private static async Task<string> PostCommand(HttpClient c, string type)
    {
        var res = await c.PostAsJsonAsync(Vehicle + "/commands", new { type });
        Assert.Equal(HttpStatusCode.Accepted, res.StatusCode);
        var cmd = await res.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("sent", cmd.GetProperty("status").GetString());
        return cmd.GetProperty("id").GetString()!;
    }

    private static async Task WaitFor(HttpClient c, Func<JsonElement, bool> condition)
    {
        for (var i = 0; i < 100; i++)
        {
            if (condition(await c.GetFromJsonAsync<JsonElement>(Vehicle))) return;
            await Task.Delay(50);
        }
        Assert.Fail("Snapshot condition not met within 5 s");
    }

    private static async Task<JsonElement> WaitForCommand(HttpClient c, string id, string status)
    {
        JsonElement cmd = default;
        for (var i = 0; i < 100; i++)
        {
            cmd = await c.GetFromJsonAsync<JsonElement>($"/api/commands/{id}");
            if (cmd.GetProperty("status").GetString() == status) return cmd;
            await Task.Delay(50);
        }
        Assert.Fail($"Command never reached '{status}', last: {cmd}");
        return cmd;
    }
}

internal sealed class MqttEnv : IAsyncDisposable
{
    private readonly MqttServer _broker;
    private readonly Factory _app;
    public FakeCar Car { get; }

    private MqttEnv(MqttServer broker, Factory app, FakeCar car)
    {
        _broker = broker;
        _app = app;
        Car = car;
    }

    public static async Task<MqttEnv> StartAsync()
    {
        var port = FreePort();
        var broker = new MqttServerFactory().CreateMqttServer(
            new MqttServerOptionsBuilder().WithDefaultEndpoint().WithDefaultEndpointPort(port).Build());
        await broker.StartAsync();

        var app = new Factory(port);
        app.CreateClient().Dispose(); // starts the host, and with it the MQTT link

        var car = await FakeCar.ConnectAsync(port);
        // Wait until the server has subscribed, so nothing the car sends is lost.
        for (var i = 0; i < 100 && (await broker.GetClientsAsync()).Count < 2; i++) await Task.Delay(50);
        await Task.Delay(200);
        return new MqttEnv(broker, app, car);
    }

    public async Task<HttpClient> SignedIn()
    {
        var c = _app.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true });
        c.DefaultRequestHeaders.Add("X-VolvoSmart", "1");
        var res = await c.PostAsJsonAsync("/api/auth/login", new { username = Factory.User, password = Factory.Password });
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        return c;
    }

    public async ValueTask DisposeAsync()
    {
        await Car.DisposeAsync();
        await _app.DisposeAsync();
        await _broker.StopAsync();
        _broker.Dispose();
    }

    private static int FreePort()
    {
        var l = new TcpListener(IPAddress.Loopback, 0);
        l.Start();
        var port = ((IPEndPoint)l.LocalEndpoint).Port;
        l.Stop();
        return port;
    }

    private sealed class Factory(int port) : WebApplicationFactory<Program>
    {
        public const string User = "tester";
        public const string Password = "correct horse battery";
        private readonly string _data = CreateData();

        private static string CreateData()
        {
            var dir = Path.Combine(Path.GetTempPath(), "volvosmart-mqtt-tests-" + Guid.NewGuid().ToString("N"));
            new UserStore(dir).SetPassword(User, Password);
            return dir;
        }

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
            builder.UseSetting("VolvoSmart:DataDirectory", _data);
            builder.UseSetting("VolvoSmart:Auth:SecureCookie", "false");
            builder.UseSetting("VolvoSmart:Auth:LoginAttemptsPerMinute", "1000");
            builder.UseSetting("VolvoSmart:Vehicle:Link", "Mqtt");
            builder.UseSetting("VolvoSmart:Vehicle:Mqtt:Host", "127.0.0.1");
            builder.UseSetting("VolvoSmart:Vehicle:Mqtt:Port", port.ToString());
            builder.UseSetting("VolvoSmart:Vehicle:Mqtt:UseTls", "false");
        }

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            try { Directory.Delete(_data, recursive: true); } catch (IOException) { }
        }
    }
}

/// <summary>Plays the gateway: receives commands, publishes acks, telemetry and status.</summary>
internal sealed class FakeCar : IAsyncDisposable
{
    private const string Prefix = "volvosmart/v945-001/";
    private readonly IMqttClient _client;
    private readonly BlockingCollection<JsonElement> _commands = new();

    private FakeCar(IMqttClient client) => _client = client;

    public static async Task<FakeCar> ConnectAsync(int port)
    {
        var client = new MqttClientFactory().CreateMqttClient();
        var car = new FakeCar(client);
        client.ApplicationMessageReceivedAsync += e =>
        {
            car._commands.Add(JsonDocument.Parse(Encoding.UTF8.GetString(e.ApplicationMessage.Payload)).RootElement.Clone());
            return Task.CompletedTask;
        };
        await client.ConnectAsync(new MqttClientOptionsBuilder().WithTcpServer("127.0.0.1", port).WithClientId("v945-001").Build());
        await client.SubscribeAsync(new MqttClientSubscribeOptionsBuilder().WithTopicFilter(Prefix + "cmd", MqttQualityOfServiceLevel.AtLeastOnce).Build());
        return car;
    }

    public Task<JsonElement> NextCommand() => Task.Run(() =>
    {
        Assert.True(_commands.TryTake(out var cmd, TimeSpan.FromSeconds(5)), "The car got no command");
        return cmd;
    });

    public Task Telemetry(string heater) => Publish("telemetry",
        $$"""{"heater":"{{heater}}","heaterFault":null,"interiorTemperatureC":null,"batteryVoltage":12.4,"ignition":"off","network":"LTE","signalDbm":-85}""");

    public Task Ack(string id, string? failure) => Publish("cmd/ack", failure is null
        ? $$"""{"id":"{{id}}","status":"acknowledged"}"""
        : $$"""{"id":"{{id}}","status":"failed","message":"{{failure}}"}""");

    public Task Status(string status) => Publish("status", status, retain: true);

    public Task Publish(string topic, string payload, bool retain = false) => _client.PublishAsync(
        new MqttApplicationMessageBuilder()
            .WithTopic(Prefix + topic)
            .WithPayload(payload)
            .WithQualityOfServiceLevel(MqttQualityOfServiceLevel.AtLeastOnce)
            .WithRetainFlag(retain)
            .Build());

    public async ValueTask DisposeAsync()
    {
        await _client.DisconnectAsync();
        _client.Dispose();
    }
}
