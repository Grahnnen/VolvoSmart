namespace VolvoSmart.Api;

/// <summary>Settings bound from the "VolvoSmart" configuration section.</summary>
public sealed class VolvoSmartOptions
{
    public const string Section = "VolvoSmart";

    /// <summary>Where users.json and the cookie-encryption keys are stored. Must be private to the service user.</summary>
    public string DataDirectory { get; set; } = "data";

    public VehicleOptions Vehicle { get; set; } = new();
    public AuthOptions Auth { get; set; } = new();
    public SimulationOptions Simulation { get; set; } = new();
}

public sealed class VehicleOptions
{
    public string Id { get; set; } = "v945-001";
    public string Name { get; set; } = "Volvo 945";
    public string Model { get; set; } = "945 Estate";
    public int ModelYear { get; set; } = 1997;
    public string? Registration { get; set; }

    /// <summary>Simulated, Mqtt (car) or WifiBench (USB-powered desk test).</summary>
    public string Link { get; set; } = "Simulated";
    public WifiBenchOptions WifiBench { get; set; } = new();

    /// <summary>Default heater run time for a start command, minutes.</summary>
    public int DefaultRunTimeMinutes { get; set; } = 30;
    public int MaxRunTimeMinutes { get; set; } = 60;

    /// <summary>A command not confirmed by vehicle feedback within this time ends as "timeout".</summary>
    public int CommandTimeoutSeconds { get; set; } = 30;

    /// <summary>
    /// The vehicle is shown offline when nothing was heard for this long. The gateway reports
    /// every 2 minutes while parked, so this must be comfortably longer than that.
    /// </summary>
    public int OfflineAfterSeconds { get; set; } = 330;

    /// <summary>
    /// A sleeping gateway checks in every 12 hours. Only when it misses a check-in by this much
    /// is it shown offline instead of asleep.
    /// </summary>
    public int SleepingOfflineAfterSeconds { get; set; } = 13 * 3600;

    /// <summary>Used when <see cref="Link"/> is "Mqtt".</summary>
    public MqttOptions Mqtt { get; set; } = new();
}

/// <summary>
/// The broker both the server and the car connect out to (docs/mqtt-contract.md).
/// Set the password through the environment (VolvoSmart__Vehicle__Mqtt__Password), never in a file in git.
/// </summary>
public sealed class MqttOptions
{
    public string? Host { get; set; }
    public int Port { get; set; } = 8883;

    /// <summary>TLS with certificate verification. Only turn off for a broker on this machine.</summary>
    public bool UseTls { get; set; } = true;

    public string? Username { get; set; }
    public string? Password { get; set; }

    /// <summary>Server's own client id. Must differ from the car's (which is the vehicle id).</summary>
    public string ClientId { get; set; } = "volvosmart-server";

    public string TopicPrefix { get; set; } = "volvosmart";
}

public sealed class WifiBenchOptions
{
    public int Port { get; set; } = 443;
    public string Address { get; set; } = "";
    public string CertificateSha256 { get; set; } = "";
    public string Token { get; set; } = "";
}

public sealed class AuthOptions
{
    /// <summary>How long a login lasts without use. Each use extends it (sliding).</summary>
    public int SessionDays { get; set; } = 30;

    /// <summary>Failed logins before the account is locked temporarily.</summary>
    public int MaxFailedLogins { get; set; } = 5;
    public int LockoutMinutes { get; set; } = 15;

    /// <summary>Login attempts allowed per client address per minute, regardless of username.</summary>
    public int LoginAttemptsPerMinute { get; set; } = 10;

    /// <summary>Marks the session cookie Secure (HTTPS only). Only turn off for local development.</summary>
    public bool SecureCookie { get; set; } = true;
}

public sealed class SimulationOptions
{
    public bool VehicleOffline { get; set; }
    public bool HeaterFailsToStart { get; set; }
    public int TelemetryIntervalMs { get; set; } = 5_000;
    public int AckDelayMs { get; set; } = 1_600;
    public int HeaterFeedbackDelayMs { get; set; } = 4_500;
}
