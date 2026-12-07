export type Lang = "en" | "vi";

export interface TranslationPack {
  brandTitle: string;
  brandSubtitle: string;
  versionBadge: string;
  engineBadge: string;
  tabs: {
    ring: string;
    mvcc: string;
    planner: string;
    ddl: string;
  };
  studio: {
    twinBadge: string;
    workbenchJump: string;
    daylight: string;
    atelier: string;
    nightAudit: string;
    cutaway: string;
    camHero: string;
    camMacro: string;
    camTop: string;
    camProbe: string;
    orbitHint: string;
    railTitle: string;
    metricShards: string;
    metricSkewGini: string;
    metricWalRpo: string;
    metricTwoPcLock: string;
    actInjectSkew: string;
    actSplitRebalance: string;
    actFailover: string;
    actVacuumFreeze: string;
    actTwoPcWave: string;
    actResetBalanced: string;
    modeBalanced: string;
    modeHotSpike: string;
    modeRebalanced: string;
    modeFailover: string;
    modeTwoPc: string;
    selectedShard: string;
    probeTitle: string;
    jumpBucket: string;
    openWorkbench: string;
    wbTitle: string;
    wbSubtitle: string;
    wbTabRing: string;
    wbTabWal2pc: string;
    wbTabMvcc: string;
    wbTabPlanner: string;
    wbTabDdl: string;
    printRunbook: string;
    livingBarLabel: string;
    livingAutoCycle: string;
    livingZeroStall: string;
    phaseSteadyLabel: string;
    phaseSteadyHint: string;
    phaseSkewLabel: string;
    phaseSkewHint: string;
    phaseSplitLabel: string;
    phaseSplitHint: string;
    phaseBalancedLabel: string;
    phaseBalancedHint: string;
    tourBtn: string;
    tourStop: string;
    tourPrev: string;
    tourNext: string;
    tourBadge: string;
    soundOff: string;
    soundOn: string;
  };
  wal2pc: {
    migrationTitle: string;
    migrationSubtitle: string;
    migModulo: string;
    migRing: string;
    migJump: string;
    migOptimal: string;
    migAdd6to8: string;
    migAdd8to9: string;
    migRem8to7: string;
    walTitle: string;
    walSubtitle: string;
    walRpo: string;
    walRto: string;
    walP99: string;
    walLag: string;
    walQuorumOk: string;
    walQuorumLost: string;
    walRtt: string;
    walFsync: string;
    walStandbys: string;
    walHealthy: string;
    twoPcTitle: string;
    twoPcSubtitle: string;
    twoPcShards: string;
    twoPcTps: string;
    twoPcSkew: string;
    twoPcCrashToggle: string;
    twoPcLatency: string;
    twoPcContention: string;
    twoPcDeadlock: string;
    twoPcInDoubt: string;
  };
  common: {
    reset: string;
    copySql: string;
    copied: string;
    downloadSql: string;
    exportJson: string;
    shards: string;
    vnodes: string;
    algorithm: string;
    healthy: string;
    warning: string;
    critical: string;
    ms: string;
    mb: string;
    kb: string;
    hours: string;
    zeroDowntime: string;
    loadingView: string;
  };
  tab1: {
    sceneTitle: string;
    sceneSubtitle: string;
    btnInjectSpike: string;
    btnSplitRebalance: string;
    btnResetCluster: string;
    camRing: string;
    camHotShard: string;
    camTop: string;
    btnPause: string;
    btnPlay: string;
    btnResetCam: string;
    pausedGpu: string;
    reducedGpu: string;
    modeBalanced: string;
    modeHotSpike: string;
    modeRebalanced: string;
    kpiClusterShards: string;
    kpiHooverSkew: string;
    kpiHotShardLoad: string;
    kpiKeysMoved: string;
    kpiWalLag: string;
    kpiCutoverLock: string;
    controlsTitle: string;
    initialShards: string;
    vnodesPerShard: string;
    hotTenantPct: string;
    splitAddShards: string;
    walBandwidth: string;
    writeQps: string;
    chartTitle: string;
    chartBefore: string;
    chartAfter: string;
    chartIdeal: string;
    phasesTitle: string;
    lookupTitle: string;
    lookupPlaceholder: string;
    lookupTarget: string;
    lookupHash: string;
    lookupAngle: string;
    dragHint: string;
  };
  tab2: {
    title: string;
    subtitle: string;
    btnSimulateEmergency: string;
    btnApplyOptimal: string;
    btnRestoreDefault: string;
    kpiPeakBloat: string;
    kpiHotRatio: string;
    kpiIoAmp: string;
    kpiXidUtil: string;
    kpiFreezeEta: string;
    kpiVacuumStatus: string;
    vacuumHealthy: string;
    vacuumLagging: string;
    controlsTitle: string;
    liveTuples: string;
    updatesPerSec: string;
    deletesPerSec: string;
    fillfactor: string;
    scaleFactor: string;
    costLimit: string;
    currentXidAge: string;
    xidsPerSec: string;
    horizonHours: string;
    chartTitle: string;
    chartTriggerLine: string;
    xidGaugeTitle: string;
    xidFreezeMark: string;
    xidShutdownMark: string;
    xidHardLimit: string;
    tuningTitle: string;
  };
  tab3: {
    title: string;
    subtitle: string;
    presetColocated: string;
    presetScatter: string;
    presetParallel: string;
    presetReference: string;
    kpiSelectedLatency: string;
    kpiCoLocatedBase: string;
    kpiScatterBase: string;
    kpiSpeedup: string;
    kpiShardsTouched: string;
    kpiMeshLinks: string;
    controlsTitle: string;
    leftShardKey: string;
    rightShardKey: string;
    rowsPerShard: string;
    networkRtt: string;
    selectivity: string;
    singleTenantFilter: string;
    referenceTableToggle: string;
    breakdownTitle: string;
    planning: string;
    networkShuffle: string;
    shardExecution: string;
    coordinatorMerge: string;
    explainTitle: string;
    hintTitle: string;
  };
  tab4: {
    title: string;
    subtitle: string;
    schemaName: string;
    distColumn: string;
    citusTab: string;
    partmanTab: string;
    logicalTab: string;
    healthTab: string;
    summaryNote: string;
  };
  shortcuts: {
    btnLabel: string;
    title: string;
    tabs: string;
    playPause: string;
    resetCam: string;
    locale: string;
    legend: string;
    close: string;
  };
}

export const TRANSLATIONS: Record<Lang, TranslationPack> = {
  en: {
    brandTitle: "HYDRA PG",
    brandSubtitle: "Distributed PostgreSQL Consistent-Hash Ring, WAL Raft & MVCC Foundry",
    versionBadge: "WAVE 11",
    engineBadge: ".NET 10 + DETERMINISTIC TWIN",
    tabs: {
      ring: "01 // Ring & Migration",
      mvcc: "02 // MVCC & XID 2^31",
      planner: "03 // SQL Planner",
      ddl: "04 // Citus DDL",
    },
    studio: {
      twinBadge: "DETERMINISTIC TWIN",
      workbenchJump: "SQL & WAL",
      daylight: "Daylight",
      atelier: "Atelier",
      nightAudit: "Night Audit",
      cutaway: "Cutaway",
      camHero: "Ring Hero",
      camMacro: "MVCC Macro",
      camTop: "Top WAL",
      camProbe: "Key Probe",
      orbitHint: "Drag orbit · Ctrl+Scroll zoom",
      railTitle: "Astrolabe Cluster Controls",
      metricShards: "Active Shards",
      metricSkewGini: "Hoover / Gini",
      metricWalRpo: "WAL RPO / P99",
      metricTwoPcLock: "2PC Lock / Cutover",
      actInjectSkew: "Inject 85% Skew",
      actSplitRebalance: "Split & Rebalance",
      actFailover: "Failover Fault",
      actVacuumFreeze: "Autovacuum Wash",
      actTwoPcWave: "2PC Lock Wave",
      actResetBalanced: "Reset Ring",
      modeBalanced: "BALANCED RING",
      modeHotSpike: "HOT-SHARD SKEW",
      modeRebalanced: "LIVE REBALANCED",
      modeFailover: "SHARD FAILOVER",
      modeTwoPc: "2PC CONTENTION",
      selectedShard: "Selected Silo",
      probeTitle: "Key-to-Shard Ring Probe",
      jumpBucket: "Jump Bucket",
      openWorkbench: "Open Analytical Labs",
      wbTitle: "Deep Analytical Workbench",
      wbSubtitle: "Consistent-Hash vs Jump Migration · WAL Raft RPO/RTO · 2PC Contention · MVCC 2^31 · SQL Planner · Citus DDL",
      wbTabRing: "01 Ring & Migration",
      wbTabWal2pc: "02 WAL Raft & 2PC",
      wbTabMvcc: "03 MVCC & XID",
      wbTabPlanner: "04 SQL Planner",
      wbTabDdl: "05 Citus DDL",
      printRunbook: "Print A4 Runbook",
      livingBarLabel: "LIVE SHARDING",
      livingAutoCycle: "Auto",
      livingZeroStall: "0ms stall",
      phaseSteadyLabel: "Steady OLTP",
      phaseSteadyHint: "Azure SQL & WAL courier shuttles arc across the Raft hub while the brass shard-splitter arm calibrates the ring",
      phaseSkewLabel: "Hotspot Skew",
      phaseSkewHint: "Celebrity-key spike overloads shard-03 in amber; brass shard-splitter arm locks an azure targeting beam onto shard-03",
      phaseSplitLabel: "Online Split",
      phaseSplitHint: "Brass caliper arm fires split beams while golden-emerald pgoutput streams migrate hot keys onto shard-07 & shard-08 with zero stalls",
      phaseBalancedLabel: "Balanced Ring",
      phaseBalancedHint: "Magnetic autovacuum sweeper drones purge dead-tuple bloat ripples as the emerald seal confirms <4ms p99 latency",
      tourBtn: "Tour",
      tourStop: "Stop Tour",
      tourPrev: "Prev stop",
      tourNext: "Next stop",
      tourBadge: "GUIDED TOUR",
      soundOff: "Sound: OFF",
      soundOn: "Sound: ON",
    },
    wal2pc: {
      migrationTitle: "Consistent-Hash vs Jump-Hash vs Modulo Key Migration",
      migrationSubtitle: "Exact relocation across 2,048 keys proving ~1/N minimal movement vs modulo storm",
      migModulo: "Modulo Hash",
      migRing: "128-Vnode Ring",
      migJump: "Jump Hash",
      migOptimal: "Optimal 1/N",
      migAdd6to8: "Add 6 -> 8",
      migAdd8to9: "Add 8 -> 9",
      migRem8to7: "Remove 8 -> 7",
      walTitle: "Synchronous vs Asynchronous WAL Raft Replication",
      walSubtitle: "PostgreSQL synchronous_commit modes, RPO data loss, Raft failover RTO & P99 write latency",
      walRpo: "RPO Window",
      walRto: "Failover RTO",
      walP99: "P99 Write",
      walLag: "Sender Lag",
      walQuorumOk: "RAFT QUORUM OK",
      walQuorumLost: "QUORUM DEGRADED",
      walRtt: "Inter-AZ RTT",
      walFsync: "NVMe WAL fsync",
      walStandbys: "Standby Nodes",
      walHealthy: "Healthy Standbys",
      twoPcTitle: "2PC Distributed Transaction Lock Contention",
      twoPcSubtitle: "PREPARE TRANSACTION / COMMIT PREPARED lock amplification across cohorts",
      twoPcShards: "Cohort Shards (K)",
      twoPcTps: "Arrival TPS",
      twoPcSkew: "Hot-Key Skew %",
      twoPcCrashToggle: "Simulate Coordinator Crash (In-Doubt Xacts)",
      twoPcLatency: "2PC Latency",
      twoPcContention: "Lock Contention",
      twoPcDeadlock: "Deadlock Aborts",
      twoPcInDoubt: "In-Doubt Xacts",
    },
    common: {
      reset: "Reset",
      copySql: "Copy SQL",
      copied: "Copied",
      downloadSql: "Download .SQL",
      exportJson: "Export Audit JSON",
      shards: "Shards",
      vnodes: "Vnodes",
      algorithm: "Hash Ring",
      healthy: "HEALTHY",
      warning: "ADVISORY",
      critical: "CRITICAL",
      ms: "ms",
      mb: "MB",
      kb: "KB",
      hours: "hrs",
      zeroDowntime: "0 ms DOWNTIME",
      loadingView: "Loading Deep Workbench Module...",
    },
    tab1: {
      sceneTitle: "3D Consistent-Hash Astrolabe Ring & MVCC Silo Foundry",
      sceneSubtitle: "1,024 Virtual Nodes | SHA-256 / FNV-1a / Jump Hash | pgoutput WAL Conduits",
      btnInjectSpike: "Inject 85% Skew",
      btnSplitRebalance: "Split & Rebalance",
      btnResetCluster: "Reset Ring",
      camRing: "Ring Hero",
      camHotShard: "MVCC Macro",
      camTop: "Top WAL",
      btnPause: "Pause",
      btnPlay: "Play",
      btnResetCam: "Reset",
      pausedGpu: "0 FPS · PAUSED",
      reducedGpu: "REDUCED",
      modeBalanced: "BALANCED RING",
      modeHotSpike: "HOT-SHARD SKEW",
      modeRebalanced: "LIVE REBALANCED",
      kpiClusterShards: "Active Shards",
      kpiHooverSkew: "Hoover Skew",
      kpiHotShardLoad: "Hot Shard Load",
      kpiKeysMoved: "Keys Migrated",
      kpiWalLag: "WAL Rep Lag",
      kpiCutoverLock: "Cutover Lock",
      controlsTitle: "Consistent-Hash & Split-Shard Controls",
      initialShards: "Initial Shards",
      vnodesPerShard: "Vnodes / Shard",
      hotTenantPct: "Hot Tenant Load %",
      splitAddShards: "Split + New Shards",
      walBandwidth: "WAL Bandwidth",
      writeQps: "Live Write QPS",
      chartTitle: "Shard Load Skew Distribution (Hot Spike vs Live Rebalance)",
      chartBefore: "Hot-Spike Load %",
      chartAfter: "Rebalanced Load %",
      chartIdeal: "Uniform Ideal Share",
      phasesTitle: "Zero-Downtime Logical Replication Cutover Pipeline",
      lookupTitle: "Deterministic Key-to-Shard Ring Probe",
      lookupPlaceholder: "Enter tenant_id or key...",
      lookupTarget: "Routed Shard",
      lookupHash: "32-bit Token",
      lookupAngle: "Ring Azimuth",
      dragHint: "Drag orbit · Ctrl+Scroll zoom",
    },
    tab2: {
      title: "PostgreSQL MVCC Tuple-Version Bloat & 2^31 XID Wraparound Lab",
      subtitle: "8 KiB Heap Fillfactor, HOT Update Ratio, Autovacuum Cost Limit & Anti-Wraparound Freeze",
      btnSimulateEmergency: "Simulate XID Emergency",
      btnApplyOptimal: "Apply Optimal HOT Tuning",
      btnRestoreDefault: "Default PG Config",
      kpiPeakBloat: "Peak Dead Bloat",
      kpiHotRatio: "HOT Update Ratio",
      kpiIoAmp: "Heap I/O Amp",
      kpiXidUtil: "XID vs 2^31",
      kpiFreezeEta: "Freeze ETA",
      kpiVacuumStatus: "Autovacuum Pace",
      vacuumHealthy: "KEEPING PACE",
      vacuumLagging: "LAGGING",
      controlsTitle: "MVCC Heap & Autovacuum Storage Knobs",
      liveTuples: "Live Tuples",
      updatesPerSec: "Updates / sec",
      deletesPerSec: "Deletes / sec",
      fillfactor: "Page Fillfactor %",
      scaleFactor: "autovacuum_scale_factor",
      costLimit: "autovacuum_cost_limit",
      currentXidAge: "Current relfrozenxid Age",
      xidsPerSec: "Cluster XIDs / sec",
      horizonHours: "Simulation Horizon",
      chartTitle: "Dead-Tuple Bloat Sawtooth & Autovacuum Sweep Trajectory",
      chartTriggerLine: "Autovacuum Trigger %",
      xidGaugeTitle: "32-Bit Transaction ID (XID) Horizon Toward 2^31 Wraparound",
      xidFreezeMark: "200M Freeze Trigger",
      xidShutdownMark: "2.14B Force Shutdown",
      xidHardLimit: "2^31 Limit (2.147B)",
      tuningTitle: "Generated PostgreSQL Storage & Freeze Remediation SQL",
    },
    tab3: {
      title: "Distributed SQL Query Planner: Co-Located vs Scatter-Gather Broadcast",
      subtitle: "Quantifies cross-shard repartitioning penalties against single-shard tenant co-location",
      presetColocated: "Co-Located (~1.8ms)",
      presetScatter: "Scatter-Gather (~44ms)",
      presetParallel: "Parallel Co-Located",
      presetReference: "Reference Table Join",
      kpiSelectedLatency: "Plan Latency",
      kpiCoLocatedBase: "Co-Located Base",
      kpiScatterBase: "Scatter Base",
      kpiSpeedup: "Speedup Ratio",
      kpiShardsTouched: "Shards Touched",
      kpiMeshLinks: "Mesh Streams",
      controlsTitle: "Distributed Join Topology Parameters",
      leftShardKey: "Left Shard Key (orders)",
      rightShardKey: "Right Shard Key (order_items)",
      rowsPerShard: "Rows / Shard",
      networkRtt: "Inter-Shard RTT",
      selectivity: "Selectivity %",
      singleTenantFilter: "Include WHERE tenant_id = $1 filter",
      referenceTableToggle: "Replicate right table as Reference Table",
      breakdownTitle: "Latency Breakdown & Co-Located vs Scatter-Gather Benchmark",
      planning: "Planning",
      networkShuffle: "Network Shuffle",
      shardExecution: "Shard Exec",
      coordinatorMerge: "Merge",
      explainTitle: "PostgreSQL / Citus EXPLAIN (ANALYZE, BUFFERS, VERBOSE)",
      hintTitle: "Planner Architectural Verdict",
    },
    tab4: {
      title: "Production Citus / Native pg_partman DDL & Cutover Runbook Export",
      subtitle: "Live SQL templates synchronized with active shard ring, fillfactor & autovacuum parameters",
      schemaName: "Target Schema",
      distColumn: "Distribution Column",
      citusTab: "Citus DDL",
      partmanTab: "pg_partman DDL",
      logicalTab: "Logical Split Runbook",
      healthTab: "XID Telemetry",
      summaryNote: "All DDL identifiers are sanitized against SQL injection and validated against active cluster bounds.",
    },
    shortcuts: {
      btnLabel: "KEYS",
      title: "HYDRA PG STUDIO SHORTCUTS",
      tabs: "Switch Deep Workbench sections",
      playPause: "Play / Pause 3D astrolabe",
      resetCam: "Reset 3D camera smoothly",
      locale: "Toggle EN / VI language",
      legend: "Toggle shortcut legend",
      close: "Close",
    },
  },
  vi: {
    brandTitle: "HYDRA PG",
    brandSubtitle: "Phân mảnh PostgreSQL Consistent-Hash, WAL Raft & Phòng MVCC",
    versionBadge: "WAVE 11",
    engineBadge: ".NET 10 + BẢN SAO TẤT ĐỊNH",
    tabs: {
      ring: "01 // Vòng & Di trú",
      mvcc: "02 // MVCC & XID",
      planner: "03 // Kế hoạch SQL",
      ddl: "04 // Xuất DDL",
    },
    studio: {
      twinBadge: "BẢN SAO TẤT ĐỊNH",
      workbenchJump: "Bàn phân tích",
      daylight: "Ban ngày",
      atelier: "Xưởng ấm",
      nightAudit: "Kiểm đêm",
      cutaway: "Mặt cắt",
      camHero: "Toàn vòng",
      camMacro: "Cận MVCC",
      camTop: "Đỉnh WAL",
      camProbe: "Dò khóa",
      orbitHint: "Kéo xoay · Ctrl+Cuộn phóng",
      railTitle: "Điều khiển Cụm Vòng băm",
      metricShards: "Số Shard",
      metricSkewGini: "Hoover / Gini",
      metricWalRpo: "WAL RPO / P99",
      metricTwoPcLock: "Khóa 2PC / Chuyển",
      actInjectSkew: "Bơm lệch 85%",
      actSplitRebalance: "Tách & Cân bằng",
      actFailover: "Lỗi chuyển dự phòng",
      actVacuumFreeze: "Quét Autovacuum",
      actTwoPcWave: "Sóng khóa 2PC",
      actResetBalanced: "Đặt lại vòng",
      modeBalanced: "VÒNG CÂN BẰNG",
      modeHotSpike: "LỆCH SHARD NÓNG",
      modeRebalanced: "ĐÃ TÁCH SHARD",
      modeFailover: "CHUYỂN DỰ PHÒNG",
      modeTwoPc: "TRANH CHẤP 2PC",
      selectedShard: "Tháp đã chọn",
      probeTitle: "Dò khóa trên Vòng băm",
      jumpBucket: "Ngăn Jump",
      openWorkbench: "Mở Phòng phân tích sâu",
      wbTitle: "Phòng phân tích chuyên sâu",
      wbSubtitle: "So sánh Di trú Jump-Hash · Nhân bản WAL Raft · Tranh chấp 2PC · MVCC 2^31 · SQL Planner · Citus DDL",
      wbTabRing: "01 Vòng & Di trú",
      wbTabWal2pc: "02 WAL & 2PC",
      wbTabMvcc: "03 MVCC & XID",
      wbTabPlanner: "04 Kế hoạch SQL",
      wbTabDdl: "05 Xuất DDL",
      printRunbook: "In quy trình A4",
      livingBarLabel: "ĐIỀU PHỐI SHARD",
      livingAutoCycle: "Tự động",
      livingZeroStall: "0ms nghẽn",
      phaseSteadyLabel: "Định Tuyến OLTP Ổn Định",
      phaseSteadyHint: "Luồng truy vấn SQL & tàu WAL lam vút qua lõi Raft trong khi tay tách shard đồng thau hiệu chuẩn vòng băm",
      phaseSkewLabel: "Cảnh Báo Lệch Shard Nóng",
      phaseSkewHint: "Xung khóa nóng đẩy shard-03 phát sáng hổ phách; cánh tay tách shard đồng thau khóa tia lam trực tiếp vào shard-03",
      phaseSplitLabel: "Tách Shard Không Gián Đoạn",
      phaseSplitHint: "Tay compa đồng thau chiếu tia tách shard cùng luồng pgoutput vàng-ngọc di trú khóa nóng sang shard-07 & shard-08 không nghẽn ghi",
      phaseBalancedLabel: "Cân Bằng Toàn Cụm",
      phaseBalancedHint: "Cặp drone từ trường Autovacuum quét sạch gợn dead-tuple MVCC dưới vòng cân bằng ngọc bích xác nhận p99 dưới 4ms",
      tourBtn: "Tour 3D",
      tourStop: "Dừng Tour",
      tourPrev: "Góc trước",
      tourNext: "Góc kế",
      tourBadge: "THAM QUAN 3D",
      soundOff: "Âm Thanh: TẮT",
      soundOn: "Âm Thanh: BẬT",
    },
    wal2pc: {
      migrationTitle: "So sánh Di trú Khóa: Consistent-Hash vs Jump-Hash vs Modulo",
      migrationSubtitle: "Đo chính xác trên 2.048 khóa chứng minh mức di trú tối thiểu ~1/N so với bão modulo",
      migModulo: "Chia Modulo",
      migRing: "Vòng 128 nút ảo",
      migJump: "Jump Hash",
      migOptimal: "Lý thuyết 1/N",
      migAdd6to8: "Thêm 6 -> 8",
      migAdd8to9: "Thêm 8 -> 9",
      migRem8to7: "Gỡ 8 -> 7",
      walTitle: "Nhân bản WAL Raft Đồng bộ vs Bất đồng bộ",
      walSubtitle: "Chế độ synchronous_commit của PostgreSQL, cửa sổ RPO, thời gian chuyển mạch RTO & độ trễ P99",
      walRpo: "Cửa sổ RPO",
      walRto: "RTO chuyển mạch",
      walP99: "Ghi P99",
      walLag: "Trễ WAL",
      walQuorumOk: "QUORUM RAFT ỔN",
      walQuorumLost: "MẤT QUORUM",
      walRtt: "RTT liên AZ",
      walFsync: "NVMe WAL fsync",
      walStandbys: "Số nút dự phòng",
      walHealthy: "Dự phòng khỏe",
      twoPcTitle: "Tranh chấp Khóa Giao dịch Phân tán 2PC",
      twoPcSubtitle: "Khuếch đại thời gian giữ khóa PREPARE TRANSACTION / COMMIT PREPARED liên shard",
      twoPcShards: "Số Shard tham gia",
      twoPcTps: "Lưu lượng TPS",
      twoPcSkew: "Lệch khóa nóng %",
      twoPcCrashToggle: "Mô phỏng sập Coordinator (Xact treo)",
      twoPcLatency: "Độ trễ 2PC",
      twoPcContention: "Xác suất kẹt khóa",
      twoPcDeadlock: "Hủy do Deadlock",
      twoPcInDoubt: "Xact chờ xử lý",
    },
    common: {
      reset: "Đặt lại",
      copySql: "Chép SQL",
      copied: "Đã chép",
      downloadSql: "Tải .SQL",
      exportJson: "Xuất Audit JSON",
      shards: "Shard",
      vnodes: "Nút ảo",
      algorithm: "Hàm băm",
      healthy: "ỔN ĐỊNH",
      warning: "CẢNH BÁO",
      critical: "KHẨN CẤP",
      ms: "ms",
      mb: "MB",
      kb: "KB",
      hours: "giờ",
      zeroDowntime: "0 ms GIÁN ĐOẠN",
      loadingView: "Đang nạp mô-đun phân tích...",
    },
    tab1: {
      sceneTitle: "Vòng Shard Consistent-Hash 3D & Tháp MVCC",
      sceneSubtitle: "1.024 Nút ảo | SHA-256 / FNV-1a / Jump Hash | Kênh WAL pgoutput",
      btnInjectSpike: "Bơm lệch 85%",
      btnSplitRebalance: "Tách & Cân bằng",
      btnResetCluster: "Đặt lại vòng",
      camRing: "Toàn vòng",
      camHotShard: "Cận MVCC",
      camTop: "Đỉnh WAL",
      btnPause: "Dừng",
      btnPlay: "Chạy",
      btnResetCam: "Đặt lại",
      pausedGpu: "0 FPS · PAUSED",
      reducedGpu: "TĨNH",
      modeBalanced: "VÒNG CÂN BẰNG",
      modeHotSpike: "LỆCH SHARD NÓNG",
      modeRebalanced: "ĐÃ TÁCH SHARD",
      kpiClusterShards: "Số Shard",
      kpiHooverSkew: "Độ lệch Hoover",
      kpiHotShardLoad: "Tải Shard nóng",
      kpiKeysMoved: "Khóa dịch chuyển",
      kpiWalLag: "Độ trễ WAL",
      kpiCutoverLock: "Khóa chuyển mạch",
      controlsTitle: "Tham số Vòng Consistent-Hash & Tách Shard",
      initialShards: "Số Shard ban đầu",
      vnodesPerShard: "Nút ảo / Shard",
      hotTenantPct: "Tải Hot-Tenant %",
      splitAddShards: "Tách thêm Shard",
      walBandwidth: "Băng thông WAL",
      writeQps: "Tốc độ ghi QPS",
      chartTitle: "Phân bổ Tải Shard (Xung nóng vs Sau cân bằng)",
      chartBefore: "Tải xung nóng %",
      chartAfter: "Tải sau cân bằng %",
      chartIdeal: "Mức lý tưởng",
      phasesTitle: "Quy trình Chuyển mạch Logical Replication Không gián đoạn",
      lookupTitle: "Dò định tuyến Khóa trên Vòng băm",
      lookupPlaceholder: "Nhập tenant_id hoặc khóa...",
      lookupTarget: "Shard đích",
      lookupHash: "Token 32-bit",
      lookupAngle: "Góc vòng",
      dragHint: "Kéo xoay · Ctrl+Cuộn phóng",
    },
    tab2: {
      title: "Phòng Phình Tuple MVCC & Tràn XID 2^31 PostgreSQL",
      subtitle: "Hệ số trang 8 KiB (fillfactor), Tỷ lệ HOT Update, Autovacuum & Ngưỡng Freeze",
      btnSimulateEmergency: "Mô phỏng tràn XID",
      btnApplyOptimal: "Tối ưu HOT + Vacuum",
      btnRestoreDefault: "Mặc định PG",
      kpiPeakBloat: "Đỉnh phình Dead",
      kpiHotRatio: "Tỷ lệ HOT",
      kpiIoAmp: "Khuếch đại I/O",
      kpiXidUtil: "XID trên 2^31",
      kpiFreezeEta: "Hạn tới Freeze",
      kpiVacuumStatus: "Nhịp Autovacuum",
      vacuumHealthy: "THEO KỊP TẢI",
      vacuumLagging: "CHẬM NHỊP",
      controlsTitle: "Tham số Lưu trữ Heap MVCC & Autovacuum",
      liveTuples: "Bản ghi sống",
      updatesPerSec: "UPDATE / giây",
      deletesPerSec: "DELETE / giây",
      fillfactor: "Fillfactor trang %",
      scaleFactor: "autovacuum_scale_factor",
      costLimit: "autovacuum_cost_limit",
      currentXidAge: "Tuổi relfrozenxid",
      xidsPerSec: "XID tiêu thụ / giây",
      horizonHours: "Khung mô phỏng",
      chartTitle: "Đường răng cưa Phình Dead-Tuple & Chu kỳ Autovacuum",
      chartTriggerLine: "Ngưỡng Autovacuum %",
      xidGaugeTitle: "Thước đo Tuổi XID 32-bit hướng tới Ngưỡng tràn 2^31",
      xidFreezeMark: "Mốc Freeze 200M",
      xidShutdownMark: "Ngắt ghi 2.14B",
      xidHardLimit: "Tràn 2^31 (2.147B)",
      tuningTitle: "Lệnh SQL Tinh chỉnh Storage & Freeze Đề xuất",
    },
    tab3: {
      title: "Trình lập kế hoạch SQL Phân tán: Co-Located vs Scatter-Gather",
      subtitle: "So sánh chi phí phát sóng liên shard với nối bảng đồng vị trên 1 shard",
      presetColocated: "Đồng vị (~1.8ms)",
      presetScatter: "Phát sóng (~44ms)",
      presetParallel: "Quét song song",
      presetReference: "Join bảng tham chiếu",
      kpiSelectedLatency: "Độ trễ kế hoạch",
      kpiCoLocatedBase: "Chuẩn đồng vị",
      kpiScatterBase: "Chuẩn phát sóng",
      kpiSpeedup: "Tốc độ vượt trội",
      kpiShardsTouched: "Shard truy cập",
      kpiMeshLinks: "Luồng liên Shard",
      controlsTitle: "Tham số Nối bảng Phân tán",
      leftShardKey: "Khóa bảng trái (orders)",
      rightShardKey: "Khóa bảng phải (order_items)",
      rowsPerShard: "Số dòng / Shard",
      networkRtt: "RTT liên Shard",
      selectivity: "Độ chọn lọc %",
      singleTenantFilter: "Kèm điều kiện WHERE tenant_id = $1",
      referenceTableToggle: "Nhân bản bảng phải thành Reference Table",
      breakdownTitle: "Phân tách Độ trễ & Đối chiếu Đồng vị vs Phát sóng",
      planning: "Lập kế hoạch",
      networkShuffle: "Truyền liên Shard",
      shardExecution: "Thực thi Shard",
      coordinatorMerge: "Gộp kết quả",
      explainTitle: "Kế hoạch PostgreSQL / Citus EXPLAIN (ANALYZE, BUFFERS)",
      hintTitle: "Khuyến nghị Kiến trúc",
    },
    tab4: {
      title: "Xuất DDL Citus / Native pg_partman & Quy trình Tách Shard",
      subtitle: "Đồng bộ tự động với số Shard, fillfactor và cấu hình Autovacuum đang chọn",
      schemaName: "Schema đích",
      distColumn: "Cột phân mảnh",
      citusTab: "Citus DDL",
      partmanTab: "pg_partman DDL",
      logicalTab: "Quy trình tách WAL",
      healthTab: "Giám sát XID",
      summaryNote: "Mọi định danh SQL đều được lọc an toàn chống SQL Injection và kiểm biên cụm.",
    },
    shortcuts: {
      btnLabel: "PHÍM",
      title: "PHÍM TẮT STUDIO HYDRA PG",
      tabs: "Chuyển mục Phòng phân tích",
      playPause: "Chạy / Dừng vòng shard 3D",
      resetCam: "Đặt lại góc camera 3D",
      locale: "Đổi ngôn ngữ EN / VI",
      legend: "Bật / tắt bảng phím tắt",
      close: "Đóng",
    },
  },
};
