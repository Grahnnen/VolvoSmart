using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;

namespace VolvoSmart.Api.Auth;

public sealed record UserAccount(string Username, string PasswordHash, string SecurityStamp, DateTimeOffset CreatedAt);

/// <summary>
/// Users live in {DataDirectory}/users.json, managed with the command line
/// ("VolvoSmart.Api user add NAME"). There is deliberately no sign-up endpoint.
/// The file is re-read when it changes, so users can be managed while the service runs.
/// </summary>
public sealed partial class UserStore
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    private readonly string _path;
    private readonly object _gate = new();
    private List<UserAccount> _users = [];
    private DateTime _loadedWriteTime = DateTime.MinValue;

    public UserStore(IOptions<VolvoSmartOptions> options) : this(options.Value.DataDirectory) { }

    public UserStore(string dataDirectory)
    {
        Directory.CreateDirectory(dataDirectory);
        _path = Path.Combine(dataDirectory, "users.json");
    }

    public string FilePath => _path;

    [GeneratedRegex("^[a-z0-9][a-z0-9._-]{0,31}$")]
    private static partial Regex UsernamePattern();

    public static string Normalize(string username) => username.Trim().ToLowerInvariant();

    public static bool IsValidUsername(string username) => UsernamePattern().IsMatch(Normalize(username));

    public IReadOnlyList<UserAccount> All()
    {
        lock (_gate)
        {
            Reload();
            return _users.ToList();
        }
    }

    public UserAccount? Find(string username)
    {
        var name = Normalize(username);
        lock (_gate)
        {
            Reload();
            return _users.FirstOrDefault(u => u.Username == name);
        }
    }

    /// <summary>Adds a user, or replaces the password of an existing one. Changing the password signs out all sessions.</summary>
    public UserAccount SetPassword(string username, string password)
    {
        var name = Normalize(username);
        if (!IsValidUsername(name)) throw new ArgumentException("Username must be 1–32 characters: a–z, 0–9, '.', '_' or '-'.");
        if (password.Length < PasswordHashing.MinimumLength)
            throw new ArgumentException($"Password must be at least {PasswordHashing.MinimumLength} characters.");

        lock (_gate)
        {
            Reload();
            var existing = _users.FirstOrDefault(u => u.Username == name);
            var account = new UserAccount(name, PasswordHashing.Hash(password), NewStamp(), existing?.CreatedAt ?? DateTimeOffset.UtcNow);
            _users = _users.Where(u => u.Username != name).Append(account).OrderBy(u => u.Username).ToList();
            Save();
            return account;
        }
    }

    public bool Remove(string username)
    {
        var name = Normalize(username);
        lock (_gate)
        {
            Reload();
            var removed = _users.RemoveAll(u => u.Username == name) > 0;
            if (removed) Save();
            return removed;
        }
    }

    private static string NewStamp() => Convert.ToHexString(RandomNumberGenerator.GetBytes(16));

    private void Reload()
    {
        if (!File.Exists(_path))
        {
            _users = [];
            _loadedWriteTime = DateTime.MinValue;
            return;
        }
        var writeTime = File.GetLastWriteTimeUtc(_path);
        if (writeTime == _loadedWriteTime) return;
        _users = JsonSerializer.Deserialize<List<UserAccount>>(File.ReadAllText(_path), Json) ?? [];
        _loadedWriteTime = writeTime;
    }

    private void Save()
    {
        var temp = _path + ".tmp";
        File.WriteAllText(temp, JsonSerializer.Serialize(_users, Json));
        if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(temp, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        File.Move(temp, _path, overwrite: true);
        _loadedWriteTime = File.GetLastWriteTimeUtc(_path);
    }
}
