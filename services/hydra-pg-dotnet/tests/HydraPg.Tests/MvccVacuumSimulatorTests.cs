using HydraPg.Core;
using Xunit;

namespace HydraPg.Tests;

public sealed class MvccVacuumSimulatorTests
{
    [Fact]
    public void Fillfactor80_SubstantiallyIncreasesHotUpdateRatioOverFillfactor100()
    {
        var packed = MvccVacuumSimulator.Simulate(new MvccSimulationRequest(PageFillfactor: 100));
        var tuned = MvccVacuumSimulator.Simulate(new MvccSimulationRequest(PageFillfactor: 80));

        Assert.Equal(4.0, packed.HotUpdateRatioPct);
        Assert.True(tuned.HotUpdateRatioPct > 55.0);
        Assert.True(tuned.IoAmplificationFactor < packed.IoAmplificationFactor);
    }

    [Fact]
    public void TunedAutovacuum_LowersPeakDeadTupleBloatComparedToDefaults()
    {
        var defaultPg = MvccVacuumSimulator.Simulate(new MvccSimulationRequest(
            PageFillfactor: 100,
            AutovacuumScaleFactor: 0.20,
            AutovacuumVacuumCostLimit: 200));

        var tunedPg = MvccVacuumSimulator.Simulate(new MvccSimulationRequest(
            PageFillfactor: 80,
            AutovacuumScaleFactor: 0.02,
            AutovacuumVacuumCostLimit: 2000));

        Assert.True(tunedPg.PeakDeadTupleBloatPct < defaultPg.PeakDeadTupleBloatPct);
        Assert.False(tunedPg.VacuumLagging);
        Assert.True(tunedPg.VacuumCyclesCompleted > 0);
    }

    [Fact]
    public void HeavyWriteBurstWithLowCostLimit_FlagsVacuumLagging()
    {
        var overloaded = MvccVacuumSimulator.Simulate(new MvccSimulationRequest(
            UpdatesPerSec: 12_000,
            DeletesPerSec: 2_000,
            PageFillfactor: 100,
            AutovacuumScaleFactor: 0.05,
            AutovacuumVacuumCostLimit: 200));

        Assert.True(overloaded.VacuumLagging);
        Assert.True(overloaded.PeakDeadTupleBloatPct > 20.0);
    }

    [Fact]
    public void XidWraparoundConstants_MatchPostgres2ToThe31Limit()
    {
        var res = MvccVacuumSimulator.Simulate(new MvccSimulationRequest());

        Assert.Equal(2_147_483_648L, res.XidWraparoundLimit);
        Assert.Equal(2_144_483_648L, res.XidEmergencyShutdownThreshold);
    }

    [Theory]
    [InlineData(50_000_000L, "SAFE")]
    [InlineData(165_000_000L, "ADVISORY")]
    [InlineData(250_000_000L, "ANTI_WRAPAROUND_ACTIVE")]
    [InlineData(1_950_000_000L, "WRAPAROUND_EMERGENCY")]
    public void XidRiskClassification_MatchesThresholds(long currentAge, string expectedRisk)
    {
        var res = MvccVacuumSimulator.Simulate(new MvccSimulationRequest(
            CurrentTableAgeXids: currentAge,
            AutovacuumFreezeMaxAge: 200_000_000L,
            XidsPerSec: 5_000));

        Assert.Equal(expectedRisk, res.XidRiskLevel);
    }

    [Fact]
    public void EmergencyXidScenario_RecommendsVacuumFreeze()
    {
        var res = MvccVacuumSimulator.Simulate(new MvccSimulationRequest(
            CurrentTableAgeXids: 1_900_000_000L,
            XidsPerSec: 20_000));

        Assert.Equal("WRAPAROUND_EMERGENCY", res.XidRiskLevel);
        Assert.Contains("VACUUM (FREEZE", res.RecommendedAlterTableSql);
        Assert.True(res.XidUtilizationPct > 85.0);
    }

    [Fact]
    public void Trajectory_HasExactHalfHourPointsAcrossHorizon()
    {
        var res = MvccVacuumSimulator.Simulate(new MvccSimulationRequest(HorizonHours: 12));

        Assert.Equal(25, res.Trajectory.Count);
        Assert.Equal(0.0, res.Trajectory[0].Hour);
        Assert.Equal(12.0, res.Trajectory[^1].Hour);
    }

    [Fact]
    public void AntiWraparoundFreeze_ResetsTableAgeWhenVacuumKeepsPace()
    {
        var res = MvccVacuumSimulator.Simulate(new MvccSimulationRequest(
            UpdatesPerSec: 500,
            DeletesPerSec: 50,
            PageFillfactor: 80,
            AutovacuumVacuumCostLimit: 2000,
            AutovacuumFreezeMaxAge: 200_000_000L,
            CurrentTableAgeXids: 198_000_000L,
            XidsPerSec: 5_000,
            HorizonHours: 6));

        Assert.False(res.VacuumLagging);
        Assert.Contains(res.Trajectory, p => p.TableAgeXids <= 50_000_000L);
    }

    [Fact]
    public void IoAmplificationAndHeapMetrics_ArePhysicallyConsistent()
    {
        var res = MvccVacuumSimulator.Simulate(new MvccSimulationRequest());

        Assert.True(res.LiveHeapSizeMb > 0);
        Assert.True(res.PeakTotalHeapSizeMb >= res.LiveHeapSizeMb);
        Assert.True(res.BloatWasteMb >= 0);
        Assert.True(res.IoAmplificationFactor >= 1.0);
    }

    [Theory]
    [InlineData(40, 0.2)]
    [InlineData(105, 0.2)]
    [InlineData(80, 0.9)]
    public void InvalidFillfactorOrScaleFactor_ThrowsArgumentOutOfRange(int fillfactor, double scaleFactor)
    {
        Assert.Throws<ArgumentOutOfRangeException>(() =>
            MvccVacuumSimulator.Simulate(new MvccSimulationRequest(
                PageFillfactor: fillfactor,
                AutovacuumScaleFactor: scaleFactor)));
    }
}
