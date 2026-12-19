using VolvoSmart.Api.Domain;

namespace VolvoSmart.Api.Vehicle;

/// <summary>
/// The vehicle link can be simulated, MQTT or an isolated <see cref="WifiBenchLink"/>.
/// Implementations deliver commands and report everything they hear back to <see cref="VehicleHub"/>.
/// </summary>
public interface IVehicleLink
{
    /// <summary>Human-readable name shown in the app's Settings.</summary>
    string Label { get; }

    /// <summary>Delivers a command to the vehicle. Throws if it could not be handed over.</summary>
    Task SendAsync(CommandRecord command, CommandParameters parameters, CancellationToken cancel);
}

public interface IBenchLink : IVehicleLink
{
    Task<bool> PulseAsync(CancellationToken cancel);
}

/// <summary>Periodically marks the vehicle offline when the gateway goes quiet.</summary>
public sealed class LivenessMonitor(VehicleHub hub) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(10));
        while (await timer.WaitForNextTickAsync(stoppingToken)) hub.CheckLiveness();
    }
}
