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

    /// <summary>"Simulated" until the in-car gateway exists. See docs/mqtt-contract.md.</summary>
    public string Link { get; set; } = "Simulated";

    /// <summary>Default heater run time for a start command, minutes.</summary>
    public int DefaultRunTimeMinutes { get; set; } = 30;
    public int MaxRunTimeMinutes { get; set; } = 60;

    /// <summary>A command not confirmed by vehicle feedback within this time ends as "timeout".</summary>
    public int CommandTimeoutSeconds { get; set; } = 30;

    /// <summary>The vehicle is shown offline when nothing was heard for this long.</summary>
    public int OfflineAfterSeconds { get; set; } = 120;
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
