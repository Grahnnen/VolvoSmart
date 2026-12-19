using VolvoSmart.Api.Vehicle;

namespace VolvoSmart.Api.Tests;

public sealed class BenchNmeaTests
{
    private static readonly DateTimeOffset Now = DateTimeOffset.UtcNow;
    public const string Fix = "$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47";

    internal static string Sentence(string fields)
    {
        int checksum = 0;
        foreach (var ch in fields) checksum ^= ch;
        return $"${fields}*{checksum:X2}";
    }

    [Fact]
    public void Sky_combines_pages_and_keeps_the_best_signal_for_each_satellite()
    {
        var report = string.Join('\n',
            Sentence("GPGSV,2,1,05,03,12,120,21,04,27,035,,05,11,101,00,06,45,144,31,1"),
            Sentence("GPGSV,2,2,05,08,23,214,32,1"),
            Sentence("GPGSV,1,1,02,03,,,37,08,,,23,6"),
            Sentence("GAGSV,1,1,01,03,,,30,A"),
            Sentence("GBGSV,1,1,00"));
        var sky = BenchNmea.DecodeSky(report, 350, Now)!;
        Assert.Equal(Now.AddMilliseconds(-350), sky.UpdatedAt);
        Assert.Equal(6, sky.Satellites.Count);
        Assert.Contains(new Domain.SatelliteSignal("GPS", 3, 37), sky.Satellites);
        Assert.Contains(new Domain.SatelliteSignal("GPS", 4, null), sky.Satellites);
        Assert.Contains(new Domain.SatelliteSignal("GPS", 5, 0), sky.Satellites);
        Assert.Contains(new Domain.SatelliteSignal("GPS", 8, 32), sky.Satellites);
        Assert.Contains(new Domain.SatelliteSignal("Galileo", 3, 30), sky.Satellites);
    }

    [Fact]
    public void Empty_sky_is_different_from_missing_stale_or_incomplete_reports()
    {
        var empty = Sentence("GPGSV,1,1,00");
        const string board = "$GPGSV,1,1,00,0*65\n$GAGSV,1,1,00,0*74\n$GLGSV,1,1,00,0*79";
        Assert.Empty(BenchNmea.DecodeSky(board, 400, Now)!.Satellites);
        Assert.Empty(BenchNmea.DecodeSky(empty, 0, Now)!.Satellites);
        Assert.Empty(BenchNmea.DecodeSky(Sentence("GAGSV,1,1,00,0"), 500, Now)!.Satellites);
        Assert.Null(BenchNmea.DecodeSky(null, 0, Now));
        Assert.Null(BenchNmea.DecodeSky(empty, null, Now));
        Assert.Null(BenchNmea.DecodeSky(empty, 10001, Now));
        Assert.Null(BenchNmea.DecodeSky(empty[..^2] + "00", 0, Now));
        Assert.Null(BenchNmea.DecodeSky(Sentence("GPGSV,2,2,05,08,23,214,32"), 0, Now));
        Assert.Null(BenchNmea.DecodeSky(Sentence("GPGSV,1,1,01,08,23,214,100"), 0, Now));
        Assert.Null(BenchNmea.DecodeSky(Sentence("GPGSV,1,1,02,08,23,214,32"), 0, Now));
    }

    [Fact]
    public void Converts_minutes_and_handles_hemispheres_without_inventing_accuracy()
    {
        var (gps, position) = BenchNmea.Decode("receiving",
            Sentence("GNGGA,101500,3351.600,S,15112.600,W,1,11,1.3,1,M,0,M,,"), 250, Now);
        Assert.Equal("fixed", gps!.State);
        Assert.Equal(11, gps.Satellites);
        Assert.Equal(1.3, gps.Hdop);
        Assert.Equal(-33.86, position!.Latitude, 6);
        Assert.Equal(-151.21, position.Longitude, 6);
        Assert.Null(position.AccuracyMeters);
        Assert.Equal(Now.AddMilliseconds(-250), position.UpdatedAt);
    }

    [Fact]
    public void No_fix_reports_zero_satellites_and_no_position()
    {
        var (gps, position) = BenchNmea.Decode("receiving", Sentence("GNGGA,,,,,,0,00,99.99,,,,,,"), 20, Now);
        Assert.Equal("searching", gps!.State);
        Assert.Equal(0, gps.Satellites);
        Assert.Null(position);
    }

    [Theory]
    [InlineData("GPGGA,123519,4860.100,N,01131.000,E,1,08,1.2")]
    [InlineData("GPGGA,123519,9900.000,N,01131.000,E,1,08,1.2")]
    [InlineData("GPGGA,123519,4807.038,N,18100.000,E,1,08,1.2")]
    [InlineData("GPGGA,123519,4807.038,N,01131.000,X,1,08,1.2")]
    [InlineData("GPGGA,123519,4807.038,N,01131.000,E,6,08,1.2")]
    [InlineData("GNGGA,123519,,,,,1,00,1.2")]
    [InlineData("GPGGA,123519")]
    public void Invalid_fix_is_never_published(string line)
    {
        Assert.Null(BenchNmea.Decode("receiving", Sentence(line), 1, Now).Position);
    }

    [Fact]
    public void Stale_absent_and_corrupt_data_never_produce_a_position()
    {
        Assert.Null(BenchNmea.Decode(null, null, null, Now).Gps);
        Assert.Null(BenchNmea.Decode("receiving", Fix, 5001, Now).Position);
        Assert.Null(BenchNmea.Decode("unavailable", Fix, 1, Now).Position);
        Assert.Null(BenchNmea.Decode("receiving", Fix, null, Now).Position);
        Assert.Equal("invalid", BenchNmea.Decode("receiving", Fix[..^2] + "00", 1, Now).Gps!.State);
    }
}
