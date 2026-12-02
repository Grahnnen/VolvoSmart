using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using VolvoSmart.Api.Auth;

namespace VolvoSmart.Api.Tests;

public sealed class VolvoSmartFactory : WebApplicationFactory<Program>
{
    public const string User = "tester";
    public const string Password = "correct horse battery";

    public string DataDirectory { get; } = Path.Combine(Path.GetTempPath(), "volvosmart-tests-" + Guid.NewGuid().ToString("N"));

    public VolvoSmartFactory()
    {
        new UserStore(DataDirectory).SetPassword(User, Password);
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("VolvoSmart:DataDirectory", DataDirectory);
        builder.UseSetting("VolvoSmart:Auth:SecureCookie", "false");
        builder.UseSetting("VolvoSmart:Auth:MaxFailedLogins", "3");
        builder.UseSetting("VolvoSmart:Auth:LoginAttemptsPerMinute", "1000");
        builder.UseSetting("VolvoSmart:Simulation:TelemetryIntervalMs", "200");
        builder.UseSetting("VolvoSmart:Simulation:AckDelayMs", "50");
        builder.UseSetting("VolvoSmart:Simulation:HeaterFeedbackDelayMs", "100");
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        try { Directory.Delete(DataDirectory, recursive: true); } catch (IOException) { }
    }
}

public sealed class ApiTests(VolvoSmartFactory factory) : IClassFixture<VolvoSmartFactory>
{
    private const string Vehicle = "/api/vehicles/v945-001";

    private HttpClient Client()
    {
        var client = factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true });
        client.DefaultRequestHeaders.Add("X-VolvoSmart", "1");
        return client;
    }

    private static Task<HttpResponseMessage> Login(HttpClient c, string user, string password) =>
        c.PostAsJsonAsync("/api/auth/login", new { username = user, password });

    private async Task<HttpClient> SignedIn()
    {
        var c = Client();
        var res = await Login(c, VolvoSmartFactory.User, VolvoSmartFactory.Password);
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        return c;
    }

    [Theory]
    [InlineData("/api/vehicles/v945-001")]
    [InlineData("/api/vehicles/v945-001/devices")]
    [InlineData("/api/vehicles/v945-001/events")]
    [InlineData("/api/auth/me")]
    public async Task Data_requires_sign_in(string url)
    {
        var res = await Client().GetAsync(url);
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Wrong_password_is_rejected()
    {
        var res = await Login(Client(), VolvoSmartFactory.User, "not the password");
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Account_locks_after_repeated_failures_even_for_unknown_users()
    {
        var c = Client();
        for (var i = 0; i < 3; i++) await Login(c, "nobody", "wrong password here");
        var res = await Login(c, "nobody", "wrong password here");
        Assert.Equal(HttpStatusCode.TooManyRequests, res.StatusCode);
    }

    [Fact]
    public async Task Post_without_csrf_header_is_forbidden()
    {
        var c = factory.CreateClient();
        var res = await c.PostAsJsonAsync("/api/auth/login", new { username = VolvoSmartFactory.User, password = VolvoSmartFactory.Password });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Signed_in_user_gets_snapshot_and_devices()
    {
        var c = await SignedIn();
        var me = await c.GetFromJsonAsync<JsonElement>("/api/auth/me");
        Assert.Equal("tester", me.GetProperty("username").GetString());
        Assert.Equal("v945-001", me.GetProperty("vehicleId").GetString());

        var snapshot = await c.GetFromJsonAsync<JsonElement>(Vehicle);
        Assert.Equal("v945-001", snapshot.GetProperty("vehicle").GetProperty("id").GetString());
        Assert.Equal(JsonValueKind.Null, snapshot.GetProperty("position").ValueKind);

        var devices = await c.GetFromJsonAsync<JsonElement>(Vehicle + "/devices");
        Assert.Contains(devices.EnumerateArray(), d => d.GetProperty("kind").GetString() == "temperature-sensor");
        Assert.Contains(devices.EnumerateArray(), d => d.GetProperty("status").GetString() == "not-installed");
    }

    [Fact]
    public async Task Start_command_completes_only_after_heater_feedback()
    {
        var c = await SignedIn();
        await WaitUntil(async () => (await c.GetFromJsonAsync<JsonElement>(Vehicle))
            .GetProperty("connectivity").GetProperty("status").GetString() == "online");

        var res = await c.PostAsJsonAsync(Vehicle + "/commands", new { type = "heater.start", @params = new { runTimeMinutes = 20 } });
        Assert.Equal(HttpStatusCode.Accepted, res.StatusCode);
        var cmd = await res.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("sent", cmd.GetProperty("status").GetString());
        var id = cmd.GetProperty("id").GetString();

        await WaitUntil(async () => (await c.GetFromJsonAsync<JsonElement>($"/api/commands/{id}")).GetProperty("status").GetString() == "completed");
        var heater = (await c.GetFromJsonAsync<JsonElement>(Vehicle)).GetProperty("heater");
        Assert.Equal("running", heater.GetProperty("state").GetString());
        Assert.Equal(20, heater.GetProperty("runTimeMinutes").GetInt32());

        var stop = await c.PostAsJsonAsync(Vehicle + "/commands", new { type = "heater.stop" });
        Assert.Equal(HttpStatusCode.Accepted, stop.StatusCode);
        var stopId = (await stop.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString();
        await WaitUntil(async () => (await c.GetFromJsonAsync<JsonElement>($"/api/commands/{stopId}")).GetProperty("status").GetString() == "completed");
    }

    [Theory]
    [InlineData("""{"type":"heater.explode"}""")]
    [InlineData("""{"type":"heater.start","params":{"runTimeMinutes":500}}""")]
    [InlineData("""{"type":"heater.start","params":{"shell":"rm -rf /"}}""")]
    public async Task Invalid_commands_are_rejected(string body)
    {
        var c = await SignedIn();
        var res = await c.PostAsync(Vehicle + "/commands", new StringContent(body, System.Text.Encoding.UTF8, "application/json"));
        Assert.True(res.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.Conflict, $"Got {res.StatusCode}");
    }

    [Fact]
    public async Task Changing_password_signs_out_existing_sessions()
    {
        var store = new UserStore(factory.DataDirectory);
        store.SetPassword("second", "another long password");
        var c = Client();
        Assert.Equal(HttpStatusCode.NoContent, (await Login(c, "second", "another long password")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await c.GetAsync("/api/auth/me")).StatusCode);

        await Task.Delay(1100); // file timestamps can be coarse
        store.SetPassword("second", "a brand new password");
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Responses_carry_security_headers()
    {
        var res = await Client().GetAsync("/healthz");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Contains("frame-ancestors 'none'", res.Headers.GetValues("Content-Security-Policy").Single());
        Assert.Equal("nosniff", res.Headers.GetValues("X-Content-Type-Options").Single());
    }

    [Fact]
    public async Task Unknown_api_route_is_404_not_the_app_shell()
    {
        var c = await SignedIn();
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync("/api/nope")).StatusCode);
    }

    private static async Task WaitUntil(Func<Task<bool>> condition)
    {
        for (var i = 0; i < 100; i++)
        {
            if (await condition()) return;
            await Task.Delay(100);
        }
        Assert.Fail("Condition not met within 10 s");
    }
}
