using System.Text.Json;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Options;
using VolvoSmart.Api.Domain;

namespace VolvoSmart.Api.Vehicle;

/// <summary>The endpoints src/services/http/httpVehicleApi.ts talks to. All require a signed-in user.</summary>
public static class VehicleEndpoints
{
    public static void MapVehicleEndpoints(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api");

        api.MapGet("/vehicles/{id}", (string id, VehicleHub hub) =>
            id == hub.VehicleId ? Results.Ok(hub.GetSnapshot()) : Results.NotFound());

        api.MapGet("/vehicles/{id}/devices", (string id, VehicleHub hub) =>
            id == hub.VehicleId ? Results.Ok(hub.GetDevices()) : Results.NotFound());

        api.MapGet("/commands/{commandId}", (string commandId, VehicleHub hub) =>
            hub.GetCommand(commandId) is { } c ? Results.Ok(c) : Results.NotFound());

        api.MapPost("/vehicles/{id}/bench/relay", async (string id, VehicleHub hub, IVehicleLink link, CancellationToken cancel) =>
        {
            if (id != hub.VehicleId || link is not IBenchLink bench) return Results.NotFound();
            if (!hub.IsOnline || hub.GetSnapshot().Bench?.Armed != true)
                return Results.Problem("Press IO0 on the connected board first.", statusCode: 409);
            return await bench.PulseAsync(cancel) ? Results.NoContent()
                : Results.Problem("Pulse not confirmed. Check the board before trying again.", statusCode: 409);
        });

        api.MapPost("/vehicles/{id}/remote-pulse", async (string id, RemotePulse body, VehicleHub hub, IVehicleLink link, CancellationToken cancel) =>
        {
            if (id != hub.VehicleId || link is not MqttVehicleLink mqtt || link is IBenchLink) return Results.NotFound();
            return await mqtt.PulseRemoteAsync(body.Ticket, body.SentAtMs, cancel) ? Results.NoContent()
                : Results.Problem("No confirmation. Check the relay and timer before trying again.", statusCode: 409);
        });

        api.MapPost("/vehicles/{id}/commands", async (string id, CommandRequest body, VehicleHub hub, IVehicleLink link,
            HttpContext http, ILoggerFactory logs) =>
        {
            if (id != hub.VehicleId) return Results.NotFound();
            if (hub.GetSnapshot().Bench?.RemoteTicket != null)
                return Results.Problem("Use the local remote pulse. Heater feedback is unavailable.", statusCode: 409);
            if (link is IBenchLink)
                return Results.Problem("Heater commands are disabled on the bench.", statusCode: 409);
            if (!TryParseParameters(body, out var parameters, out var error))
                return Results.Problem(error, statusCode: StatusCodes.Status400BadRequest);

            var (command, rejection) = hub.CreateCommand(body.Type, parameters);
            switch (rejection)
            {
                case CommandRejection.VehicleOffline:
                    return Results.Problem("The vehicle is offline.", statusCode: StatusCodes.Status409Conflict);
                case CommandRejection.VehicleAsleep:
                    return Results.Problem("The car is asleep to save its battery. It wakes when the ignition is turned on, and checks in every 12 hours.",
                        statusCode: StatusCodes.Status409Conflict);
                case CommandRejection.CommandInProgress:
                    return Results.Problem("Another command is still in progress.", statusCode: StatusCodes.Status409Conflict);
                case CommandRejection.InvalidParameters:
                    return Results.Problem("Invalid run time.", statusCode: StatusCodes.Status400BadRequest);
            }

            logs.CreateLogger("VolvoSmart.Commands").LogInformation("{User} sent {Type} ({CommandId})",
                http.User.Identity?.Name, body.Type, command!.Id);
            try
            {
                await link.SendAsync(command, parameters, http.RequestAborted);
                command = hub.MarkSent(command.Id) ?? command;
            }
            catch (Exception e)
            {
                logs.CreateLogger("VolvoSmart.Commands").LogError(e, "Could not deliver command {CommandId}", command.Id);
                hub.MarkSendFailed(command.Id, "Could not reach the vehicle link.");
                command = hub.GetCommand(command.Id) ?? command;
            }
            return Results.Accepted($"/api/commands/{command.Id}", command);
        });

        api.MapGet("/vehicles/{id}/events", StreamEvents);
    }

    public sealed record RemotePulse(string? Ticket, long SentAtMs);

    /// <summary>Server-Sent Events: the current state first, then every change as it happens.</summary>
    private static async Task StreamEvents(string id, HttpContext http, VehicleHub hub, IOptions<JsonOptions> json)
    {
        if (id != hub.VehicleId)
        {
            http.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }

        var cancel = http.RequestAborted;
        var options = json.Value.SerializerOptions;
        http.Response.ContentType = "text/event-stream";
        http.Response.Headers.CacheControl = "no-cache, no-store";
        http.Response.Headers["X-Accel-Buffering"] = "no";

        var reader = hub.Subscribe(cancel);

        async Task Write(VehicleEvent e)
        {
            await http.Response.WriteAsync($"data: {JsonSerializer.Serialize(e, e.GetType(), options)}\n\n", cancel);
            await http.Response.Body.FlushAsync(cancel);
        }

        try
        {
            await Write(new SnapshotEvent(hub.GetSnapshot()));
            await Write(new DevicesEvent(hub.GetDevices()));
            while (!cancel.IsCancellationRequested)
            {
                // A comment line every 20 s keeps proxies and the phone from closing an idle stream.
                using var heartbeat = CancellationTokenSource.CreateLinkedTokenSource(cancel);
                heartbeat.CancelAfter(TimeSpan.FromSeconds(20));
                try
                {
                    if (!await reader.WaitToReadAsync(heartbeat.Token)) break;
                    while (reader.TryRead(out var e)) await Write(e);
                }
                catch (OperationCanceledException) when (!cancel.IsCancellationRequested)
                {
                    await http.Response.WriteAsync(": keep-alive\n\n", cancel);
                    await http.Response.Body.FlushAsync(cancel);
                }
            }
        }
        catch (OperationCanceledException)
        {
            // Client went away.
        }
    }

    private static bool TryParseParameters(CommandRequest body, out CommandParameters parameters, out string error)
    {
        parameters = new CommandParameters(null);
        error = "";
        if (body.Params is null) return true;

        int? runTime = null;
        foreach (var (key, value) in body.Params)
        {
            if (key == "runTimeMinutes" && body.Type == CommandType.HeaterStart && value.ValueKind == JsonValueKind.Number &&
                value.TryGetInt32(out var minutes))
            {
                runTime = minutes;
                continue;
            }
            error = $"Unsupported parameter '{key}'.";
            return false;
        }
        parameters = new CommandParameters(runTime);
        return true;
    }
}
