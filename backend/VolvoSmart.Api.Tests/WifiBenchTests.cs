using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using VolvoSmart.Api.Auth;
using VolvoSmart.Api.Domain;
using VolvoSmart.Api.Vehicle;

namespace VolvoSmart.Api.Tests;

public sealed class WifiBenchTests
{
    private const string Vehicle = "/api/vehicles/v945-001";
    private const string Pulse = Vehicle + "/bench/relay";

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Only_a_paired_board_can_report_status_and_accept_a_bench_pulse(bool correctPin)
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var request = new CertificateRequest(
            "CN=VolvoSmart bench", key, HashAlgorithmName.SHA256);
        using var ephemeral = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(1));
        // Windows Schannel requires an imported key for the Kestrel test server.
        using var cert = X509CertificateLoader.LoadPkcs12(ephemeral.Export(X509ContentType.Pfx), null);
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.ConfigureKestrel(o => o.Listen(IPAddress.Loopback, 0, l => l.UseHttps(cert)));
        await using var board = builder.Build();
        int armed = 0, pulses = 0, reads = 0;
        board.MapGet("/status", (HttpContext http) =>
        {
            Interlocked.Increment(ref reads);
            if (http.Request.Headers.Authorization != $"Bearer {token}") return Results.Unauthorized();
            return Results.Ok(new
            {
                version = 1, rssi = -61, uptimeSeconds = 12, armed = Volatile.Read(ref armed) == 1,
                gpsState = "receiving", gga = BenchNmeaTests.Fix, gpsAgeMs = 100,
                gsv = BenchNmeaTests.Sentence("GPGSV,1,1,01,03,23,214,31"), gsvAgeMs = 50
            });
        });
        board.MapPost("/relay", (HttpContext http) =>
        {
            if (http.Request.Headers.Authorization != $"Bearer {token}") return Results.Unauthorized();
            if (Interlocked.Exchange(ref armed, 0) != 1) return Results.Conflict();
            Interlocked.Increment(ref pulses);
            return Results.Ok(new { pulse = true });
        });
        await board.StartAsync();
        var pin = correctPin ? cert.GetCertHashString(HashAlgorithmName.SHA256) : new string('0', 64);
        using var factory = new Factory(new Uri(board.Urls.Single()).Port, token, pin);
        using var app = factory.CreateClient();
        app.DefaultRequestHeaders.Add("X-VolvoSmart", "1");
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.PostAsync(Pulse, null)).StatusCode);
        var login = await app.PostAsJsonAsync("/api/auth/login", new { username = "tester", password = VolvoSmartFactory.Password });
        login.EnsureSuccessStatusCode();
        var hub = factory.Services.GetRequiredService<VehicleHub>();
        await WaitFor(() => hub.GetSnapshot().Connectivity.Status != ConnectivityStatus.Unknown);
        Assert.Equal(HttpStatusCode.Conflict, (await app.PostAsync(Pulse, null)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict,
            (await app.PostAsJsonAsync(Vehicle + "/commands", new { type = "heater.start" })).StatusCode);
        Assert.Equal(0, pulses);
        if (!correctPin)
        {
            Assert.False(hub.IsOnline);
            Assert.Equal(0, reads);
            return;
        }

        Assert.True(hub.IsOnline);
        var data = await app.GetFromJsonAsync<JsonElement>(Vehicle);
        Assert.Equal(-61, data.GetProperty("connectivity").GetProperty("signalDbm").GetInt32());
        Assert.Equal("unknown", data.GetProperty("heater").GetProperty("state").GetString());
        Assert.Equal(12, data.GetProperty("bench").GetProperty("uptimeSeconds").GetInt32());
        Assert.Equal(8, data.GetProperty("bench").GetProperty("gps").GetProperty("satellites").GetInt32());
        Assert.Equal(48.1173, data.GetProperty("position").GetProperty("latitude").GetDouble(), 6);
        Assert.Equal(11.516667, data.GetProperty("position").GetProperty("longitude").GetDouble(), 6);
        Assert.DoesNotContain("GPGGA", data.GetRawText());
        var signal = data.GetProperty("bench").GetProperty("gps").GetProperty("sky").GetProperty("satellites")[0];
        Assert.Equal(3, signal.GetProperty("id").GetInt32());
        Assert.Equal(31, signal.GetProperty("cno").GetInt32());
        Assert.DoesNotContain("GPGSV", data.GetRawText());
        Volatile.Write(ref armed, 1);
        await WaitFor(() => hub.GetSnapshot().Bench?.Armed == true);
        Assert.Equal(HttpStatusCode.NoContent, (await app.PostAsync(Pulse, null)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await app.PostAsync(Pulse, null)).StatusCode);
        Assert.Equal(1, pulses);
        await board.StopAsync();
        await WaitFor(() => !hub.IsOnline);
        Assert.Null(hub.GetSnapshot().Position);
        Assert.Null(hub.GetSnapshot().Bench);
        Assert.Equal(HttpStatusCode.Conflict, (await app.PostAsync(Pulse, null)).StatusCode);
    }

    private static async Task WaitFor(Func<bool> ready)
    {
        for (int i = 0; i < 100 && !ready(); i++) await Task.Delay(100);
        Assert.True(ready());
    }

    private sealed class Factory(int port, string token, string pin) : WebApplicationFactory<Program>
    {
        private readonly string _data = Path.Combine(Path.GetTempPath(), "volvosmart-wifi-" + Guid.NewGuid().ToString("N"));

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            new UserStore(_data).SetPassword("tester", VolvoSmartFactory.Password);
            builder.UseEnvironment("Testing");
            builder.UseSetting("VolvoSmart:DataDirectory", _data);
            builder.UseSetting("VolvoSmart:Auth:SecureCookie", "false");
            builder.UseSetting("VolvoSmart:Vehicle:Link", "WifiBench");
            builder.UseSetting("VolvoSmart:Vehicle:WifiBench:Address", "127.0.0.1");
            builder.UseSetting("VolvoSmart:Vehicle:WifiBench:Port", port.ToString());
            builder.UseSetting("VolvoSmart:Vehicle:WifiBench:Token", token);
            builder.UseSetting("VolvoSmart:Vehicle:WifiBench:CertificateSha256", pin);
        }

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            try { Directory.Delete(_data, recursive: true); } catch (IOException) { }
        }
    }
}
