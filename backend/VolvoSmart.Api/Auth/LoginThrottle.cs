using System.Collections.Concurrent;
using Microsoft.Extensions.Options;

namespace VolvoSmart.Api.Auth;

/// <summary>
/// Locks a username for a while after repeated failed logins (in addition to the
/// per-IP rate limit on the login endpoint). Unknown usernames are tracked the same
/// way, so the response never reveals whether an account exists.
/// </summary>
public sealed class LoginThrottle(IOptions<VolvoSmartOptions> options, TimeProvider time)
{
    private readonly AuthOptions _options = options.Value.Auth;
    private readonly ConcurrentDictionary<string, Entry> _entries = new();

    private sealed record Entry(int Failures, DateTimeOffset? LockedUntil);

    public bool IsLocked(string username, out TimeSpan retryAfter)
    {
        retryAfter = TimeSpan.Zero;
        if (!_entries.TryGetValue(UserStore.Normalize(username), out var e) || e.LockedUntil is not { } until) return false;
        retryAfter = until - time.GetUtcNow();
        return retryAfter > TimeSpan.Zero;
    }

    public void RecordFailure(string username)
    {
        var now = time.GetUtcNow();
        _entries.AddOrUpdate(
            UserStore.Normalize(username),
            _ => new Entry(1, null),
            (_, e) =>
            {
                // A lock that has expired starts a fresh count.
                var failures = e.LockedUntil is { } until && until <= now ? 1 : e.Failures + 1;
                return failures >= _options.MaxFailedLogins
                    ? new Entry(0, now.AddMinutes(_options.LockoutMinutes))
                    : new Entry(failures, e.LockedUntil is { } u && u > now ? u : null);
            });
    }

    public void RecordSuccess(string username) => _entries.TryRemove(UserStore.Normalize(username), out _);
}
