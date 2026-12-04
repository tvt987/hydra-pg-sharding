namespace HydraPg.Core;

public static class MvccVacuumSimulator
{
    public const int BlockSizeBytes = 8192;
    public const int PageHeaderBytes = 24;
    public const int LinePointerBytes = 4;
    public const int TupleHeaderBytes = 24;
    public const long XidWraparoundLimit = 2_147_483_648L; // 2^31
    public const long XidEmergencyShutdownMargin = 3_000_000L;
    public const long XidEmergencyShutdownThreshold = XidWraparoundLimit - XidEmergencyShutdownMargin;

    public static MvccSimulationResult Simulate(MvccSimulationRequest request)
    {
        ValidateRequest(request);

        int rawTupleBytes = TupleHeaderBytes + request.AvgTupleBytes + LinePointerBytes;
        int alignedTupleBytes = ((rawTupleBytes + 7) / 8) * 8;
        int usablePageBytes = BlockSizeBytes - PageHeaderBytes;
        double fillRatio = request.PageFillfactor / 100.0;
        double reservedHotBytes = usablePageBytes * (1.0 - fillRatio);

        // HOT (Heap-Only Tuple) update eligibility increases when fillfactor leaves per-page slack
        double hotRatio = request.PageFillfactor >= 100
            ? 0.04
            : Math.Min(0.92, 0.04 + (reservedHotBytes / (alignedTupleBytes * 2.4)) * 0.62);
        double hotUpdateRatioPct = Math.Round(hotRatio * 100.0, 2);

        // Heap size calculation for live tuples at configured fillfactor
        double tuplesPerPage = Math.Max(1.0, Math.Floor((usablePageBytes * fillRatio) / alignedTupleBytes));
        double livePages = Math.Ceiling(request.LiveTuples / tuplesPerPage);
        double liveHeapSizeMb = Math.Round((livePages * BlockSizeBytes) / 1_048_576.0, 2);

        long triggerTuples = (long)Math.Round(
            request.AutovacuumVacuumThreshold + (request.LiveTuples * request.AutovacuumScaleFactor));

        // Dead tuple generation rate (HOT updates get pruned opportunistically in-page)
        double deadTuplesPerSec = (request.UpdatesPerSec * (1.0 - (hotRatio * 0.72))) + request.DeletesPerSec;

        // Autovacuum cleaning throughput driven by autovacuum_vacuum_cost_limit
        // Cost limit 200 ~= 2,400 dead tuples/sec effective reclamation under mixed dirty-page I/O
        double vacuumReclaimPerSec = (request.AutovacuumVacuumCostLimit / 200.0) * 2_400.0;

        int steps = request.HorizonHours * 2; // 30-minute intervals
        const double stepSeconds = 1800.0;
        var trajectory = new List<MvccTimePoint>(steps + 1);

        long deadTuples = (long)Math.Round(request.LiveTuples * 0.03); // initial 3% baseline churn
        long currentAgeXids = request.CurrentTableAgeXids;
        double peakBloatPct = ComputeBloatPct(request.LiveTuples, deadTuples);
        double peakHeapMb = ComputeTotalHeapMb(request.LiveTuples, deadTuples, tuplesPerPage);
        int vacuumCycles = 0;
        bool vacuumLagging = false;

        trajectory.Add(new MvccTimePoint(
            0.0,
            deadTuples,
            peakBloatPct,
            peakHeapMb,
            currentAgeXids,
            false));

        for (int step = 1; step <= steps; step++)
        {
            double hour = step * 0.5;
            long generated = (long)Math.Round(deadTuplesPerSec * stepSeconds);
            deadTuples += generated;
            currentAgeXids = Math.Min(XidWraparoundLimit, currentAgeXids + (long)Math.Round(request.XidsPerSec * stepSeconds));

            bool antiWraparoundForce = currentAgeXids >= request.AutovacuumFreezeMaxAge;
            bool triggered = deadTuples >= triggerTuples || antiWraparoundForce;

            if (triggered)
            {
                vacuumCycles++;
                long maxReclaim = (long)Math.Round(vacuumReclaimPerSec * stepSeconds);
                if (maxReclaim < generated)
                {
                    vacuumLagging = true;
                }

                long reclaimed = Math.Min(deadTuples, maxReclaim);
                deadTuples = Math.Max(0L, deadTuples - reclaimed);

                // Anti-wraparound vacuum freeze resets table age back down to vacuum_freeze_min_age (50M)
                if (antiWraparoundForce && !vacuumLagging)
                {
                    currentAgeXids = Math.Min(currentAgeXids, 50_000_000L);
                }
            }

            double bloatPct = ComputeBloatPct(request.LiveTuples, deadTuples);
            double heapMb = ComputeTotalHeapMb(request.LiveTuples, deadTuples, tuplesPerPage);
            if (bloatPct > peakBloatPct) peakBloatPct = bloatPct;
            if (heapMb > peakHeapMb) peakHeapMb = heapMb;

            trajectory.Add(new MvccTimePoint(hour, deadTuples, bloatPct, heapMb, currentAgeXids, triggered));
        }

        double finalBloatPct = trajectory[^1].DeadTupleBloatPct;
        double bloatWasteMb = Math.Round(Math.Max(0.0, peakHeapMb - liveHeapSizeMb), 2);
        double ioAmplification = Math.Round(1.0 + (peakBloatPct / 100.0) * 2.6 + (1.0 - hotRatio) * 0.75, 2);

        long projectedUnfrozenAge = Math.Min(
            XidWraparoundLimit,
            request.CurrentTableAgeXids + (long)Math.Round(request.XidsPerSec * request.HorizonHours * 3600.0));
        double xidUtilizationPct = Math.Round((request.CurrentTableAgeXids / (double)XidWraparoundLimit) * 100.0, 2);

        double xidsPerHour = Math.Max(1.0, request.XidsPerSec * 3600.0);
        double hoursUntilFreeze = request.CurrentTableAgeXids >= request.AutovacuumFreezeMaxAge
            ? 0.0
            : Math.Round((request.AutovacuumFreezeMaxAge - request.CurrentTableAgeXids) / xidsPerHour, 2);
        double hoursUntilShutdown = request.CurrentTableAgeXids >= XidEmergencyShutdownThreshold
            ? 0.0
            : Math.Round((XidEmergencyShutdownThreshold - request.CurrentTableAgeXids) / xidsPerHour, 2);

        string xidRiskLevel = ClassifyXidRisk(request.CurrentTableAgeXids, request.AutovacuumFreezeMaxAge, hoursUntilShutdown);

        int recFillfactor = request.UpdatesPerSec >= 1000 ? 80 : 90;
        double recScaleFactor = request.LiveTuples >= 1_000_000 ? 0.02 : 0.05;
        int recCostLimit = request.UpdatesPerSec >= 2000 ? 2000 : 800;

        string recommendedSql =
            $"ALTER TABLE {request.TableName} SET (\n" +
            $"  fillfactor = {recFillfactor},\n" +
            $"  autovacuum_vacuum_scale_factor = {recScaleFactor:F2},\n" +
            $"  autovacuum_vacuum_threshold = 500,\n" +
            $"  autovacuum_vacuum_cost_limit = {recCostLimit},\n" +
            $"  autovacuum_freeze_max_age = {request.AutovacuumFreezeMaxAge}\n" +
            $");\n" +
            (xidRiskLevel is "ANTI_WRAPAROUND_ACTIVE" or "WRAPAROUND_EMERGENCY"
                ? $"VACUUM (FREEZE, VERBOSE, ANALYZE) {request.TableName};"
                : $"VACUUM (ANALYZE) {request.TableName};");

        return new MvccSimulationResult(
            TableName: request.TableName,
            PageFillfactor: request.PageFillfactor,
            HotUpdateRatioPct: hotUpdateRatioPct,
            AutovacuumTriggerTuples: triggerTuples,
            PeakDeadTupleBloatPct: peakBloatPct,
            FinalDeadTupleBloatPct: finalBloatPct,
            LiveHeapSizeMb: liveHeapSizeMb,
            PeakTotalHeapSizeMb: peakHeapMb,
            BloatWasteMb: bloatWasteMb,
            IoAmplificationFactor: ioAmplification,
            VacuumCyclesCompleted: vacuumCycles,
            VacuumLagging: vacuumLagging,
            XidWraparoundLimit: XidWraparoundLimit,
            XidEmergencyShutdownThreshold: XidEmergencyShutdownThreshold,
            AutovacuumFreezeMaxAge: request.AutovacuumFreezeMaxAge,
            CurrentTableAgeXids: request.CurrentTableAgeXids,
            ProjectedAgeAfterHorizon: projectedUnfrozenAge,
            XidUtilizationPct: xidUtilizationPct,
            HoursUntilAntiWraparoundFreeze: hoursUntilFreeze,
            HoursUntilEmergencyShutdown: hoursUntilShutdown,
            XidRiskLevel: xidRiskLevel,
            RecommendedAlterTableSql: recommendedSql,
            Trajectory: trajectory);
    }

    private static double ComputeBloatPct(long liveTuples, long deadTuples)
    {
        double total = liveTuples + deadTuples;
        return total <= 0 ? 0.0 : Math.Round((deadTuples / total) * 100.0, 2);
    }

    private static double ComputeTotalHeapMb(long liveTuples, long deadTuples, double tuplesPerPage)
    {
        double pages = Math.Ceiling((liveTuples + deadTuples) / tuplesPerPage);
        return Math.Round((pages * BlockSizeBytes) / 1_048_576.0, 2);
    }

    private static string ClassifyXidRisk(long currentAge, long freezeMaxAge, double hoursUntilShutdown)
    {
        if (currentAge >= 1_800_000_000L || hoursUntilShutdown <= 6.0)
        {
            return "WRAPAROUND_EMERGENCY";
        }
        if (currentAge >= freezeMaxAge)
        {
            return "ANTI_WRAPAROUND_ACTIVE";
        }
        if (currentAge >= (long)(freezeMaxAge * 0.75))
        {
            return "ADVISORY";
        }
        return "SAFE";
    }

    private static void ValidateRequest(MvccSimulationRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.TableName))
        {
            throw new ArgumentException("TableName is required.", nameof(request.TableName));
        }
        if (request.LiveTuples is < 10_000 or > 500_000_000)
        {
            throw new ArgumentOutOfRangeException(nameof(request.LiveTuples), "LiveTuples must be between 10,000 and 500,000,000.");
        }
        if (request.AvgTupleBytes is < 32 or > 4096)
        {
            throw new ArgumentOutOfRangeException(nameof(request.AvgTupleBytes), "AvgTupleBytes must be between 32 and 4096.");
        }
        if (request.UpdatesPerSec < 0 || request.DeletesPerSec < 0)
        {
            throw new ArgumentOutOfRangeException(nameof(request.UpdatesPerSec), "Write rates cannot be negative.");
        }
        if (request.PageFillfactor is < 50 or > 100)
        {
            throw new ArgumentOutOfRangeException(nameof(request.PageFillfactor), "PageFillfactor must be between 50 and 100.");
        }
        if (request.AutovacuumScaleFactor is < 0.005 or > 0.5)
        {
            throw new ArgumentOutOfRangeException(nameof(request.AutovacuumScaleFactor), "AutovacuumScaleFactor must be between 0.005 and 0.5.");
        }
        if (request.AutovacuumVacuumCostLimit is < 100 or > 10_000)
        {
            throw new ArgumentOutOfRangeException(nameof(request.AutovacuumVacuumCostLimit), "AutovacuumVacuumCostLimit must be between 100 and 10,000.");
        }
        if (request.AutovacuumFreezeMaxAge is < 10_000_000 or > 2_000_000_000)
        {
            throw new ArgumentOutOfRangeException(nameof(request.AutovacuumFreezeMaxAge), "AutovacuumFreezeMaxAge must be between 10M and 2B.");
        }
        if (request.CurrentTableAgeXids is < 0 or >= XidWraparoundLimit)
        {
            throw new ArgumentOutOfRangeException(nameof(request.CurrentTableAgeXids), "CurrentTableAgeXids must be between 0 and 2^31 - 1.");
        }
        if (request.XidsPerSec is < 1 or > 1_000_000)
        {
            throw new ArgumentOutOfRangeException(nameof(request.XidsPerSec), "XidsPerSec must be between 1 and 1,000,000.");
        }
        if (request.HorizonHours is < 1 or > 72)
        {
            throw new ArgumentOutOfRangeException(nameof(request.HorizonHours), "HorizonHours must be between 1 and 72.");
        }
    }
}
