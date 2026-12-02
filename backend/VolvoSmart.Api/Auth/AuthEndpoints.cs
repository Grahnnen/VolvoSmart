using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using VolvoSmart.Api.Vehicle;

namespace VolvoSmart.Api.Auth;

public sealed record LoginRequest(string? Username, string? Password);

public sealed record SessionInfo(string Username, string VehicleId, string Service);

public static class AuthEndpoints
{
    public const string StampClaim = "volvosmart:stamp";
    public const string LoginRateLimit = "login";

    public static void MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var auth = app.MapGroup("/api/auth");

        auth.MapPost("/login", async (LoginRequest body, HttpContext http, UserStore users, LoginThrottle throttle, ILoggerFactory logs) =>
        {
            var log = logs.CreateLogger("VolvoSmart.Login");
            var username = body.Username?.Trim() ?? "";
            var password = body.Password ?? "";
            if (username.Length is 0 or > 64 || password.Length is 0 or > 256)
                return Results.Problem("Enter your username and password.", statusCode: StatusCodes.Status400BadRequest);

            if (throttle.IsLocked(username, out var retryAfter))
            {
                http.Response.Headers.RetryAfter = ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString();
                return Results.Problem($"Too many failed attempts. Try again in {Math.Ceiling(retryAfter.TotalMinutes)} min.",
                    statusCode: StatusCodes.Status429TooManyRequests);
            }

            var user = users.Find(username);
            // Always run the hash, so a missing user takes as long as a wrong password.
            var valid = PasswordHashing.Verify(password, user?.PasswordHash ?? PasswordHashing.Dummy) && user is not null;
            if (!valid)
            {
                throttle.RecordFailure(username);
                log.LogWarning("Failed login for {Username} from {Ip}", UserStore.Normalize(username), http.Connection.RemoteIpAddress);
                return Results.Problem("Wrong username or password.", statusCode: StatusCodes.Status401Unauthorized);
            }

            throttle.RecordSuccess(username);
            var identity = new ClaimsIdentity(
                [new Claim(ClaimTypes.Name, user!.Username), new Claim(StampClaim, user.SecurityStamp)],
                CookieAuthenticationDefaults.AuthenticationScheme);
            await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity),
                new AuthenticationProperties { IsPersistent = true });
            log.LogInformation("{Username} signed in from {Ip}", user.Username, http.Connection.RemoteIpAddress);
            return Results.NoContent();
        })
        .AllowAnonymous()
        .RequireRateLimiting(LoginRateLimit);

        auth.MapPost("/logout", async (HttpContext http) =>
        {
            await http.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Results.NoContent();
        })
        .AllowAnonymous();

        auth.MapGet("/me", (ClaimsPrincipal user, VehicleHub hub, IVehicleLink link) =>
            Results.Ok(new SessionInfo(user.Identity!.Name!, hub.VehicleId, link.Label)));
    }

    /// <summary>Signs out every session of a user whose password changed or who was removed.</summary>
    public static async Task ValidateSession(CookieValidatePrincipalContext context)
    {
        var users = context.HttpContext.RequestServices.GetRequiredService<UserStore>();
        var name = context.Principal?.Identity?.Name;
        var stamp = context.Principal?.FindFirstValue(StampClaim);
        var account = name is null ? null : users.Find(name);
        if (account is null || account.SecurityStamp != stamp)
        {
            context.RejectPrincipal();
            await context.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        }
    }
}
