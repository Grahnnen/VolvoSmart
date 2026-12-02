using VolvoSmart.Api.Domain;

namespace VolvoSmart.Api.Vehicle;

/// <summary>
/// Transport to the car. The simulator implements it today; an MQTT implementation
/// (see docs/mqtt-contract.md) replaces it when the gateway hardware exists.
/// Implementations deliver commands and report everything they hear back to <see cref="VehicleHub"/>.
/// </summary>
public interface IVehicleLink
{
    /// <summary>Human-readable name shown in the app's Settings.</summary>
    string Label { get; }

    /// <summary>Delivers a command to the vehicle. Throws if it could not be handed over.</summary>
    Task SendAsync(CommandRecord command, CommandParameters parameters, CancellationToken cancel);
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
