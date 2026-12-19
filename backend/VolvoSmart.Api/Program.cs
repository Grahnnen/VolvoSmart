using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.Extensions.Options;
using VolvoSmart.Api;
using VolvoSmart.Api.Auth;
using VolvoSmart.Api.Vehicle;
using VolvoSmart.Api.Web;

// "VolvoSmart.Api user ..." manages accounts and exits without starting the server.
if (args.Length > 0 && args[0] == "user")
{
    var config = new ConfigurationBuilder()
        .SetBasePath(AppContext.BaseDirectory)
        .AddJsonFile("appsettings.json", optional: true)
        .AddJsonFile($"appsettings.{Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT") ?? "Production"}.json", optional: true)
        .AddEnvironmentVariables()
        .Build();
    var options = config.GetSection(VolvoSmartOptions.Section).Get<VolvoSmartOptions>() ?? new VolvoSmartOptions();
    return UserCli.Run(args[1..], options.DataDirectory);
}

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(o => o.AddServerHeader = false);
var settings = builder.Configuration.GetSection(VolvoSmartOptions.Section).Get<VolvoSmartOptions>() ?? new VolvoSmartOptions();
builder.Services.Configure<VolvoSmartOptions>(builder.Configuration.GetSection(VolvoSmartOptions.Section));
Directory.CreateDirectory(settings.DataDirectory);

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));

// ---- Vehicle -----------------------------------------------------------------------
builder.Services.AddSingleton<VehicleHub>();
builder.Services.AddHostedService<LivenessMonitor>();
switch (settings.Vehicle.Link.ToLowerInvariant())
{
    case "simulated":
        builder.Services.AddSingleton<SimulatedVehicleLink>();
        builder.Services.AddSingleton<IVehicleLink>(sp => sp.GetRequiredService<SimulatedVehicleLink>());
        builder.Services.AddHostedService(sp => sp.GetRequiredService<SimulatedVehicleLink>());
        break;
    case "mqtt":
        builder.Services.AddSingleton<MqttVehicleLink>();
        builder.Services.AddSingleton<IVehicleLink>(sp => sp.GetRequiredService<MqttVehicleLink>());
        builder.Services.AddHostedService(sp => sp.GetRequiredService<MqttVehicleLink>());
        break;
    case "mqttbench":
        builder.Services.AddSingleton<MqttBenchLink>();
        builder.Services.AddSingleton<IVehicleLink>(sp => sp.GetRequiredService<MqttBenchLink>());
        builder.Services.AddHostedService(sp => sp.GetRequiredService<MqttBenchLink>());
        break;
    case "wifibench":
        builder.Services.AddSingleton<WifiBenchLink>();
        builder.Services.AddSingleton<IVehicleLink>(sp => sp.GetRequiredService<WifiBenchLink>());
        builder.Services.AddHostedService(sp => sp.GetRequiredService<WifiBenchLink>());
        break;
    default:
        throw new InvalidOperationException($"Unknown vehicle link '{settings.Vehicle.Link}'. Use Simulated, Mqtt or WifiBench.");
}

// ---- Accounts & sessions -----------------------------------------------------------------
builder.Services.AddSingleton<UserStore>();
builder.Services.AddSingleton<LoginThrottle>();

// Keys that encrypt the session cookie; kept on disk so logins survive restarts.
builder.Services.AddDataProtection()
    .SetApplicationName("VolvoSmart")
    .PersistKeysToFileSystem(new DirectoryInfo(Path.Combine(settings.DataDirectory, "keys")));

builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(o =>
    {
        var secure = settings.Auth.SecureCookie;
        // "__Host-" makes the browser refuse the cookie unless it is Secure, host-only and Path=/.
        o.Cookie.Name = secure ? "__Host-VolvoSmart" : "VolvoSmart";
        o.Cookie.HttpOnly = true;
        o.Cookie.SameSite = SameSiteMode.Strict;
        o.Cookie.SecurePolicy = secure ? CookieSecurePolicy.Always : CookieSecurePolicy.SameAsRequest;
        o.Cookie.IsEssential = true;
        o.ExpireTimeSpan = TimeSpan.FromDays(settings.Auth.SessionDays);
        o.SlidingExpiration = true;
        o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = StatusCodes.Status401Unauthorized; return Task.CompletedTask; };
        o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = StatusCodes.Status403Forbidden; return Task.CompletedTask; };
        o.Events.OnValidatePrincipal = AuthEndpoints.ValidateSession;
    });

// Everything requires a signed-in user unless an endpoint opts out.
builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new Microsoft.AspNetCore.Authorization.AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());

builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddPolicy(AuthEndpoints.LoginRateLimit, http => RateLimitPartition.GetFixedWindowLimiter(
        http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = settings.Auth.LoginAttemptsPerMinute, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(http => RateLimitPartition.GetFixedWindowLimiter(
        http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 600, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
});

// Tailscale Serve runs on the same machine and forwards the client address.
builder.Services.Configure<ForwardedHeadersOptions>(o => o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto);

builder.Services.AddProblemDetails();

var app = builder.Build();

app.UseForwardedHeaders();
app.UseExceptionHandler();
app.UseSecurityHeaders();

// The app itself (built frontend in wwwroot) is public: it contains no data.
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx => ctx.Context.Response.Headers.CacheControl =
        ctx.Context.Request.Path.StartsWithSegments("/assets") ? "public, max-age=31536000, immutable" : "no-cache",
});

app.UseRateLimiter();
app.UseCsrfHeaderCheck();
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/healthz", () => Results.Text("ok")).AllowAnonymous().DisableRateLimiting();
app.MapAuthEndpoints();
app.MapVehicleEndpoints();
app.MapFallback("/api/{**rest}", () => Results.NotFound()).AllowAnonymous();
app.MapFallbackToFile("index.html").AllowAnonymous();

var users = app.Services.GetRequiredService<UserStore>();
if (users.All().Count == 0)
    app.Logger.LogWarning("No users exist yet. Create one with: VolvoSmart.Api user add NAME (data: {Path})", users.FilePath);
app.Logger.LogInformation("Vehicle link: {Link}", app.Services.GetRequiredService<IOptions<VolvoSmartOptions>>().Value.Vehicle.Link);

app.Run();
return 0;

public partial class Program;
