using Microsoft.Extensions.Options;
using VolvoSmart.Api.Domain;

namespace VolvoSmart.Api.Vehicle;

/// <summary>
/// Stand-in for the car until the gateway hardware exists. Behaves like the real chain:
/// the command is acknowledged after a delay, the heater reports its new state later,
/// and the heater switches itself off when its run time ends (as the real timer would).
/// </summary>
public sealed class SimulatedVehicleLink : BackgroundService, IVehicleLink
{
    private readonly VehicleHub _hub;
    private readonly SimulationOptions _sim;
    private readonly ILogger<SimulatedVehicleLink> _log;
    private readonly object _gate = new();

    private HeaterRunState _heater = HeaterRunState.Off;
    private string? _fault;
    private DateTimeOffset? _stopAt;
    private double _temperature = 3.4;
    private double _voltage = 12.58;

    public SimulatedVehicleLink(VehicleHub hub, IOptions<VolvoSmartOptions> options, ILogger<SimulatedVehicleLink> log)
    {
        _hub = hub;
        _sim = options.Value.Simulation;
        _log = log;
    }

    public string Label => "VolvoSmart server · simulated vehicle";

    public Task SendAsync(CommandRecord command, CommandParameters parameters, CancellationToken cancel)
    {
        _ = DeliverAsync(command, parameters);
        return Task.CompletedTask;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _log.LogInformation("Using the simulated vehicle. No real car is connected.");
        Report();
        using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(_sim.TelemetryIntervalMs));
        while (await timer.WaitForNextTickAsync(stoppingToken)) Report();
    }

    private async Task DeliverAsync(CommandRecord command, CommandParameters parameters)
    {
        try
        {
            await Task.Delay(_sim.AckDelayMs);
            if (_sim.VehicleOffline) return; // never acknowledged: the hub times it out
            _hub.ReportCommandAcknowledged(command.Id);

            await Task.Delay(_sim.HeaterFeedbackDelayMs);
            lock (_gate)
            {
                if (command.Type == CommandType.HeaterStart)
                {
                    if (_sim.HeaterFailsToStart)
                    {
                        _heater = HeaterRunState.Fault;
                        _fault = "Heater did not report running within the start window.";
                    }
                    else
                    {
                        _heater = HeaterRunState.Running;
                        _fault = null;
                        _stopAt = DateTimeOffset.UtcNow.AddMinutes(parameters.RunTimeMinutes ?? 30);
                    }
                }
                else
                {
                    _heater = HeaterRunState.Off;
                    _fault = null;
                    _stopAt = null;
                }
            }
            Report();
        }
        catch (Exception e)
        {
            _log.LogError(e, "Simulated delivery of command {CommandId} failed", command.Id);
        }
    }

    private void Report()
    {
        if (_sim.VehicleOffline) return;
        VehicleTelemetry telemetry;
        lock (_gate)
        {
            if (_stopAt is { } stop && DateTimeOffset.UtcNow >= stop)
            {
                _heater = HeaterRunState.Off;
                _stopAt = null;
            }
            var heating = _heater == HeaterRunState.Running;
            _temperature = Math.Round(_temperature + ((heating ? 21 : 2.5) - _temperature) * 0.06 + Jitter(0.05), 1);
            var baseVoltage = heating ? 12.22 : 12.58;
            _voltage = Math.Round(_voltage + (baseVoltage - _voltage) * 0.3 + Jitter(0.01), 2);
            telemetry = new VehicleTelemetry(_heater, _fault, _temperature, _voltage, IgnitionState.Off, "LTE", (int)Math.Round(-79 + Jitter(4)));
        }
        _hub.ReportTelemetry(telemetry);
    }

    private static double Jitter(double amplitude) => (Random.Shared.NextDouble() - 0.5) * 2 * amplitude;
}
