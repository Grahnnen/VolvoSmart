using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Extensions.Options;
using VolvoSmart.Api.Domain;

namespace VolvoSmart.Api.Vehicle;

/// <summary>Local bench only. The PC initiates HTTPS to the board paired over USB.</summary>
public sealed class WifiBenchLink : BackgroundService, IBenchLink
{
    private readonly VehicleHub _hub;
    private readonly HttpClient _client;
    private readonly ILogger<WifiBenchLink> _log;

    public WifiBenchLink(VehicleHub hub, IOptions<VolvoSmartOptions> options, ILogger<WifiBenchLink> log)
    {
        _hub = hub;
        _log = log;
        var cfg = options.Value.Vehicle.WifiBench;
        if (!IPAddress.TryParse(cfg.Address, out var address) ||
            address.AddressFamily != System.Net.Sockets.AddressFamily.InterNetwork ||
            cfg.CertificateSha256.Length != 64 || cfg.Token.Length != 64 || !cfg.Token.All(Uri.IsHexDigit))
            throw new InvalidOperationException("Pair the Wi-Fi bench over USB first.");
        var pin = Convert.FromHexString(cfg.CertificateSha256);
        _client = new HttpClient(new HttpClientHandler
        {
            AllowAutoRedirect = false,
            UseProxy = false,
            // The one-session self-signed certificate is provisioned locally over USB.
            ServerCertificateCustomValidationCallback = (_, cert, _, _) => cert != null &&
                CryptographicOperations.FixedTimeEquals(pin, cert.GetCertHash(HashAlgorithmName.SHA256)),
        })
        {
            BaseAddress = new Uri($"https://{address}:{cfg.Port}/"),
            Timeout = TimeSpan.FromSeconds(4),
            MaxResponseContentBufferSize = 5120,
        };
        _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", cfg.Token);
    }

    public string Label => "LilyGO Wi-Fi bench";

    public Task SendAsync(CommandRecord command, CommandParameters parameters, CancellationToken cancel)
        => throw new InvalidOperationException("No heater on the bench.");

    public async Task<bool> PulseAsync(CancellationToken cancel)
    {
        try
        {
            using var response = await _client.PostAsync("relay", null, cancel);
            return response.IsSuccessStatusCode &&
                (await response.Content.ReadFromJsonAsync<PulseReply>(cancel))?.Pulse == true;
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or OperationCanceledException)
        {
            _log.LogWarning("No confirmation from the relay output. Not retrying.");
            return false;
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var response = await _client.GetAsync("status", stoppingToken);
                response.EnsureSuccessStatusCode();
                var status = await response.Content.ReadFromJsonAsync<BoardReply>(stoppingToken);
                if (status is not { Version: 1, Rssi: >= -120 and < 0, UptimeSeconds: { } uptime, Armed: { } armed })
                    throw new JsonException("Invalid bench status");
                var now = DateTimeOffset.UtcNow;
                var (gps, position) = BenchNmea.Decode(status.GpsState, status.Gga, status.GpsAgeMs, now);
                if (gps != null && status.GpsState == "receiving")
                    gps = gps with { Sky = BenchNmea.DecodeSky(status.Gsv, status.GsvAgeMs, now) };
                var previous = _hub.GetSnapshot().Bench?.Gps;
                if (gps != null && (previous?.State != gps.State ||
                    previous?.Sky?.Satellites.Count != gps.Sky?.Satellites.Count))
                    _log.LogInformation("Bench GPS: {State}, satellites used: {Satellites}, in view: {Visible}",
                        gps.State, gps.Satellites, gps.Sky?.Satellites.Count);
                _hub.ReportTelemetry(new VehicleTelemetry(HeaterRunState.Unknown, null, null, null,
                    IgnitionState.Unknown, "Wi-Fi", status.Rssi, new BenchStatus(uptime, armed, gps), position));
            }
            catch (Exception e) when (!stoppingToken.IsCancellationRequested &&
                e is HttpRequestException or JsonException or OperationCanceledException)
            {
                if (_hub.GetSnapshot().Connectivity.Status != ConnectivityStatus.Offline)
                    _log.LogWarning("Cannot read the Wi-Fi bench. {Reason}", e.GetBaseException().Message);
                _hub.ReportGatewayStatus(GatewayStatus.Offline);
            }
            await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
        }
    }

    public override void Dispose()
    {
        base.Dispose();
        _client.Dispose();
    }

    private sealed record BoardReply(int Version, int? Rssi, uint? UptimeSeconds, bool? Armed,
        string? GpsState, string? Gga, uint? GpsAgeMs, string? Gsv, uint? GsvAgeMs);
    private sealed record PulseReply(bool Pulse);
}
