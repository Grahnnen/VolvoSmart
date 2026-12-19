using System.Globalization;
using VolvoSmart.Api.Domain;

namespace VolvoSmart.Api.Vehicle;

/// <summary>Decode recent GGA and GSV data from the paired board. Never log raw sentences.</summary>
public static class BenchNmea
{
    private static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;

    private static string[]? Fields(string? line)
    {
        if (line is not { Length: >= 12 and <= 127 } || line[0] != '$' || line[^3] != '*' ||
            !byte.TryParse(line.AsSpan(^2), NumberStyles.AllowHexSpecifier, Invariant, out var checksum))
            return null;

        foreach (var c in line.AsSpan(1, line.Length - 4))
        {
            if (c is < ' ' or > '~' or '*' or '$') return null;
            checksum ^= (byte)c;
        }
        return checksum == 0 ? line[..^3].Split(',') : null;
    }

    public static (BenchGps? Gps, GeoPosition? Position) Decode(string? state, string? line,
        uint? ageMs, DateTimeOffset received)
    {
        if (state is null) return (null, null); // Original Wi-Fi bench firmware.
        if (state == "starting") return (new("starting"), null);
        if (state != "receiving" || ageMs is null or > 5000) return (new("unavailable"), null);
        var fields = Fields(line);
        if (fields is not { Length: >= 9 } || fields[0] is not ("$GPGGA" or "$GNGGA") ||
            !int.TryParse(fields[7], NumberStyles.None, Invariant, out var satellites) || satellites > 99)
            return (new("invalid"), null);

        if (fields[6] == "0") return (new("searching", satellites), null);
        // Reject estimated/dead reckoning, manual and simulator fixes.
        if (fields[6] is not ("1" or "2" or "3" or "4" or "5") || satellites == 0 ||
            !Coordinate(fields[2], fields[3], true, out var lat) ||
            !Coordinate(fields[4], fields[5], false, out var lon))
            return (new("invalid"), null);

        // GGA reports dimensionless dilution of precision, not an error radius.
        double? hdop = double.TryParse(fields[8], NumberStyles.AllowDecimalPoint, Invariant, out var h)
            && h is > 0 and < 99.9 ? h : null;
        return (new("fixed", satellites, hdop), new(lat, lon, null, received.AddMilliseconds(-ageMs.Value)));
    }

    private sealed class Series(int pages, int total)
    {
        public readonly int Pages = pages;
        public readonly int Total = total;
        public readonly HashSet<int> SeenPages = [];
        public readonly HashSet<int> Ids = [];
    }

    private static bool Number(string field, out int value) =>
        int.TryParse(field, NumberStyles.None, Invariant, out value);

    public static SatelliteView? DecodeSky(string? gsv, uint? ageMs, DateTimeOffset received)
    {
        if (gsv is not { Length: > 0 and < 4096 } || ageMs is null or > 10000) return null;
        var series = new Dictionary<(string Talker, string Signal), Series>();
        var signals = new Dictionary<(string System, int Id), SatelliteSignal>();
        foreach (var line in gsv.Split('\n'))
        {
            var f = Fields(line);
            if (f is not { Length: >= 4 and <= 21 } || f.Length % 4 > 1 ||
                !Number(f[1], out var pages) || pages is < 1 or > 99 ||
                !Number(f[2], out var page) || page < 1 || page > pages ||
                !Number(f[3], out var total) || total > pages * 4) return null;
            var system = f[0] switch
            {
                "$GPGSV" => "GPS", "$GAGSV" => "Galileo", "$GLGSV" => "GLONASS",
                "$GBGSV" or "$BDGSV" => "BeiDou", "$GQGSV" or "$QZGSV" => "QZSS",
                "$GIGSV" => "NavIC", "$GNGSV" => "GNSS", _ => null
            };
            if (system == null) return null;

            // NMEA 4.1 adds a signal ID after the last group of four fields.
            var signal = f.Length % 4 == 1 ? f[^1] : "";
            if (!signal.All(Uri.IsHexDigit)) return null;
            var key = (f[0], signal);
            if (!series.TryGetValue(key, out var group))
                series[key] = group = new Series(pages, total);
            if (group.Pages != pages || group.Total != total || !group.SeenPages.Add(page))
                return null;

            for (var i = 4; i + 3 < f.Length; i += 4)
            {
                if (f[i] == "" && f[i+1] == "" && f[i+2] == "" && f[i+3] == "") continue;
                if (!Number(f[i], out var id) || id is < 1 or > 999 || !group.Ids.Add(id)) return null;
                int? cno = null;
                if (f[i+3] != "")
                {
                    if (!Number(f[i+3], out var value) || value > 99) return null;
                    cno = value;
                }
                // One row per satellite, even when tracked on several frequencies.
                if (!signals.TryGetValue((system, id), out var old) || old.Cno == null || cno > old.Cno)
                    signals[(system, id)] = new(system, id, cno);
            }
        }
        if (series.Values.Any(g => g.SeenPages.Count != g.Pages || g.Ids.Count != g.Total)) return null;
        return new(received.AddMilliseconds(-ageMs.Value),
            signals.Values.OrderBy(s => s.Constellation, StringComparer.Ordinal).ThenBy(s => s.Id).ToArray());
    }

    private static bool Coordinate(string raw, string hemisphere, bool latitude, out double result)
    {
        result = 0;
        var digits = latitude ? 2 : 3;
        if (raw.Length < digits + 2 || (raw.Length > digits + 2 && raw[digits + 2] != '.') ||
            !int.TryParse(raw.AsSpan(0, digits), NumberStyles.None, Invariant, out var degrees) ||
            !double.TryParse(raw.AsSpan(digits), NumberStyles.AllowDecimalPoint, Invariant, out var minutes) ||
            minutes >= 60 || (latitude ? hemisphere is not ("N" or "S") : hemisphere is not ("E" or "W")))
            return false;
        result = degrees + minutes / 60;
        if (hemisphere is "S" or "W") result = -result;
        return Math.Abs(result) <= (latitude ? 90 : 180);
    }
}
