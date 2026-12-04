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
    brandSubtitle: "Distributed PostgreSQL Sharding, Consistent-Hash Rebalancer & MVCC Freeze Lab",
    versionBadge: "v3.0 VIP PRO",
    engineBadge: ".NET 10 + THREE.JS TWIN",
    tabs: {
      ring: "01 // 3D SHARD RING & HOT-TENANT REBALANCER",
      mvcc: "02 // MVCC TUPLE BLOAT & XID WRAPAROUND LAB",
      planner: "03 // CO-LOCATED vs SCATTER-GATHER SQL PLANNER",
      ddl: "04 // CITUS / PG_PARTMAN DDL EXPORT",
    },
    common: {
      reset: "Reset",
      copySql: "Copy SQL",
      copied: "Copied",
      downloadSql: "Download .SQL",
      exportJson: "Export Cluster Audit JSON",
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
      loadingView: "Initializing Cleanroom Lab Module...",
    },
    tab1: {
      sceneTitle: "3D Distributed PostgreSQL Shard Ring & Tuple-Bloat Vault",
      sceneSubtitle: "128 Virtual Nodes / Shard | Deterministic SHA-256 / FNV-1a Ring | Logical Replication Particle Stream",
      btnInjectSpike: "INJECT HOT-TENANT 85% SKEW SPIKE",
      btnSplitRebalance: "SPLIT SHARD & LIVE REBALANCE",
      btnResetCluster: "RESET RING",
      camRing: "RING",
      camHotShard: "HOT SHARD",
      camTop: "TOP",
      btnPause: "PAUSE",
      btnPlay: "PLAY",
      btnResetCam: "RESET",
      pausedGpu: "PAUSED | 0 GPU",
      reducedGpu: "REDUCED | 0 GPU",
      modeBalanced: "BALANCED BASELINE",
      modeHotSpike: "HOT-SHARD SKEW SPIKE",
      modeRebalanced: "LIVE REBALANCED",
      kpiClusterShards: "Active Shards",
      kpiHooverSkew: "Hoover Skew Index",
      kpiHotShardLoad: "Shard #03 Load",
      kpiKeysMoved: "Exact Keys Migrated",
      kpiWalLag: "WAL Logical Rep Lag",
      kpiCutoverLock: "Atomic Cutover Lock",
      controlsTitle: "Consistent-Hash & Split-Shard Controls",
      initialShards: "Initial Shards",
      vnodesPerShard: "Vnodes / Shard",
      hotTenantPct: "Hot Tenant Load %",
      splitAddShards: "Split + New Shards",
      walBandwidth: "WAL Link Bandwidth",
      writeQps: "Live Write QPS",
      chartTitle: "Shard Load Skew Distribution (Before Spike vs After Live Rebalance)",
      chartBefore: "Hot-Spike Load %",
      chartAfter: "Rebalanced Load %",
      chartIdeal: "Uniform Ideal Share",
      phasesTitle: "Zero-Downtime Logical Replication Cutover Pipeline",
      lookupTitle: "Deterministic Key-to-Shard Ring Probe",
      lookupPlaceholder: "Enter tenant_id or partition key...",
      lookupTarget: "Routed Shard",
      lookupHash: "32-bit Ring Token",
      lookupAngle: "Ring Azimuth",
      dragHint: "Drag to orbit | Scroll to zoom | 128 vnodes/shard",
    },
    tab2: {
      title: "PostgreSQL MVCC Tuple-Version Bloat & 2^31 XID Wraparound Lab",
      subtitle: "8 KB Heap Page Fillfactor, HOT Update Ratio, Autovacuum Cost Throttling & Anti-Wraparound Freeze Safety",
      btnSimulateEmergency: "SIMULATE XID WRAPAROUND EMERGENCY",
      btnApplyOptimal: "APPLY OPTIMAL HOT + AUTOVACUUM TUNING",
      btnRestoreDefault: "DEFAULT PG CONFIG",
      kpiPeakBloat: "Peak Dead-Tuple Bloat",
      kpiHotRatio: "HOT Update Ratio",
      kpiIoAmp: "Heap I/O Amplification",
      kpiXidUtil: "XID Age vs 2^31 Limit",
      kpiFreezeEta: "Anti-Wraparound ETA",
      kpiVacuumStatus: "Autovacuum Pace",
      vacuumHealthy: "KEEPING PACE",
      vacuumLagging: "FALLING BEHIND",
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
      xidGaugeTitle: "32-Bit Transaction ID (XID) Horizon Toward 2^31 Emergency Wraparound",
      xidFreezeMark: "200M Freeze Trigger",
      xidShutdownMark: "2.14B Force Shutdown",
      xidHardLimit: "2^31 Wraparound (2.147B)",
      tuningTitle: "Generated PostgreSQL Storage & Freeze Remediation SQL",
    },
    tab3: {
      title: "Distributed SQL Query Planner: Co-Located vs Scatter-Gather Broadcast",
      subtitle: "Quantifies cross-shard repartitioning penalties against single-shard tenant co-location",
      presetColocated: "CO-LOCATED TENANT JOIN (~1.8ms)",
      presetScatter: "SCATTER-GATHER BROADCAST (~44ms)",
      presetParallel: "PARALLEL CO-LOCATED SCAN",
      presetReference: "REFERENCE TABLE LOCAL JOIN",
      kpiSelectedLatency: "Selected Plan Latency",
      kpiCoLocatedBase: "Co-Located Baseline",
      kpiScatterBase: "Scatter-Gather Baseline",
      kpiSpeedup: "Speedup vs Scatter-Gather",
      kpiShardsTouched: "Shards Touched",
      kpiMeshLinks: "Cross-Shard Mesh Streams",
      controlsTitle: "Distributed Join Topology Parameters",
      leftShardKey: "Left Table Shard Key (orders)",
      rightShardKey: "Right Table Shard Key (order_items)",
      rowsPerShard: "Rows / Shard",
      networkRtt: "Inter-Shard RTT",
      selectivity: "Predicate Selectivity %",
      singleTenantFilter: "Include WHERE tenant_id = $1 filter",
      referenceTableToggle: "Replicate right table as Reference Table",
      breakdownTitle: "Latency Breakdown & Co-Located vs Scatter-Gather Benchmark",
      planning: "Planning",
      networkShuffle: "Network Shuffle",
      shardExecution: "Shard Execution",
      coordinatorMerge: "Coordinator Merge",
      explainTitle: "PostgreSQL / Citus EXPLAIN (ANALYZE, BUFFERS, VERBOSE)",
      hintTitle: "Planner Architectural Verdict",
    },
    tab4: {
      title: "Production Citus / Native pg_partman DDL & Cutover Runbook Export",
      subtitle: "Live SQL templates synchronized with your active shard ring, fillfactor, and autovacuum parameters",
      schemaName: "Target Schema",
      distColumn: "Distribution Column",
      citusTab: "CITUS DISTRIBUTED DDL",
      partmanTab: "NATIVE PG_PARTMAN DDL",
      logicalTab: "LOGICAL SPLIT RUNBOOK",
      healthTab: "XID WRAPAROUND TELEMETRY",
      summaryNote: "All DDL identifiers are sanitized against SQL injection and validated against active cluster bounds.",
    },
    shortcuts: {
      btnLabel: "KEYS",
      title: "HYDRA PG STUDIO SHORTCUTS",
      tabs: "Switch PG sharding workbenches",
      playPause: "Play / Pause 3D shard ring",
      resetCam: "Reset 3D camera smoothly",
      locale: "Toggle EN / VI language",
      legend: "Toggle shortcut legend",
      close: "Close legend",
    },
  },
  vi: {
    brandTitle: "HYDRA PG",
    brandSubtitle: "Phân mảnh PostgreSQL phân tán, Cân bằng Consistent-Hash & Phòng thí nghiệm MVCC Freeze",
    versionBadge: "v3.0 VIP PRO",
    engineBadge: ".NET 10 + THREE.JS TWIN",
    tabs: {
      ring: "01 // VÒNG SHARD 3D & TÁCH HOT-TENANT",
      mvcc: "02 // PHÌNH MVCC & XID WRAPAROUND 2^31",
      planner: "03 // KẾ HOẠCH SQL CO-LOCATED vs SCATTER-GATHER",
      ddl: "04 // XUẤT DDL CITUS / PG_PARTMAN",
    },
    common: {
      reset: "Đặt lại",
      copySql: "Sao chép SQL",
      copied: "Đã chép",
      downloadSql: "Tải tệp .SQL",
      exportJson: "Xuất Báo cáo Audit JSON",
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
      loadingView: "Đang khởi tạo mô-đun phòng thí nghiệm...",
    },
    tab1: {
      sceneTitle: "Vòng Shard PostgreSQL 3D & Kho Phình Tuple MVCC",
      sceneSubtitle: "128 Nút ảo / Shard | Định tuyến SHA-256 / FNV-1a | Dòng hạt Logical Replication WAL",
      btnInjectSpike: "BƠM XUNG LỆCH HOT-TENANT 85%",
      btnSplitRebalance: "TÁCH SHARD & CÂN BẰNG TRỰC TIẾP",
      btnResetCluster: "KHÔI PHỤC VÒNG",
      camRing: "TOÀN VÒNG",
      camHotShard: "SHARD NÓNG",
      camTop: "NHÌN ĐỈNH",
      btnPause: "TẠM DỪNG",
      btnPlay: "CHẠY",
      btnResetCam: "ĐẶT LẠI",
      pausedGpu: "TẠM DỪNG | 0 GPU",
      reducedGpu: "GIẢM CHUYỂN ĐỘNG | 0 GPU",
      modeBalanced: "CÂN BẰNG GỐC",
      modeHotSpike: "LỆCH TẢI SHARD NÓNG",
      modeRebalanced: "ĐÃ TÁCH & CÂN BẰNG",
      kpiClusterShards: "Số Shard hoạt động",
      kpiHooverSkew: "Chỉ số lệch Hoover",
      kpiHotShardLoad: "Tải Shard #03",
      kpiKeysMoved: "Số khóa đã dịch chuyển",
      kpiWalLag: "Độ trễ WAL Logical Rep",
      kpiCutoverLock: "Khóa chuyển mạch nguyên tử",
      controlsTitle: "Tham số Vòng Consistent-Hash & Tách Shard",
      initialShards: "Số Shard ban đầu",
      vnodesPerShard: "Nút ảo / Shard",
      hotTenantPct: "Tỷ trọng tải Hot-Tenant %",
      splitAddShards: "Tách thêm Shard mới",
      walBandwidth: "Băng thông đường truyền WAL",
      writeQps: "Lưu lượng ghi trực tiếp (QPS)",
      chartTitle: "Biểu đồ Phân bổ Tải Shard (Trước xung nóng vs Sau cân bằng)",
      chartBefore: "Tải khi xung nóng %",
      chartAfter: "Tải sau cân bằng %",
      chartIdeal: "Mức phân bổ lý tưởng",
      phasesTitle: "Quy trình Chuyển mạch Logical Replication Không gián đoạn",
      lookupTitle: "Tra cứu Định tuyến Khóa Tenant trên Vòng băm",
      lookupPlaceholder: "Nhập tenant_id hoặc khóa phân mảnh...",
      lookupTarget: "Shard đích",
      lookupHash: "Token vòng 32-bit",
      lookupAngle: "Góc phương vị vòng",
      dragHint: "Kéo chuột để xoay | Cuộn để thu phóng | 128 nút ảo/shard",
    },
    tab2: {
      title: "Phòng thí nghiệm Phình Tuple MVCC & Tràn XID 2^31 của PostgreSQL",
      subtitle: "Hệ số điền trang 8 KB (fillfactor), Tỷ lệ HOT Update, Giới hạn Autovacuum & Ngưỡng Freeze khẩn cấp",
      btnSimulateEmergency: "MÔ PHỎNG KHẨN CẤP TRÀN XID 2^31",
      btnApplyOptimal: "ÁP DỤNG CẤU HÌNH TỐI ƯU HOT + VACUUM",
      btnRestoreDefault: "MẶC ĐỊNH POSTGRES",
      kpiPeakBloat: "Đỉnh phình Dead-Tuple",
      kpiHotRatio: "Tỷ lệ cập nhật HOT",
      kpiIoAmp: "Hệ số khuếch đại I/O",
      kpiXidUtil: "Tuổi XID trên ngưỡng 2^31",
      kpiFreezeEta: "Thời gian tới Freeze",
      kpiVacuumStatus: "Nhịp độ Autovacuum",
      vacuumHealthy: "THEO KỊP TẢI",
      vacuumLagging: "BỊ BỎ LẠI PHÍA SAU",
      controlsTitle: "Tham số Lưu trữ Heap MVCC & Autovacuum",
      liveTuples: "Số bản ghi sống (Live Tuples)",
      updatesPerSec: "Lệnh UPDATE / giây",
      deletesPerSec: "Lệnh DELETE / giây",
      fillfactor: "Hệ số Fillfactor trang %",
      scaleFactor: "autovacuum_scale_factor",
      costLimit: "autovacuum_cost_limit",
      currentXidAge: "Tuổi relfrozenxid hiện tại",
      xidsPerSec: "Tốc độ tiêu thụ XID / giây",
      horizonHours: "Khung thời gian mô phỏng",
      chartTitle: "Đường cong Răng cưa Phình Dead-Tuple & Chu kỳ quét Autovacuum",
      chartTriggerLine: "Ngưỡng kích hoạt Autovacuum %",
      xidGaugeTitle: "Thước đo Tuổi Giao dịch 32-bit (XID) hướng tới Ngưỡng tràn 2^31",
      xidFreezeMark: "Mốc Freeze 200M",
      xidShutdownMark: "Ngắt ghi 2.14B",
      xidHardLimit: "Tràn cứng 2^31 (2.147B)",
      tuningTitle: "Lệnh SQL Khắc phục & Tinh chỉnh Storage PostgreSQL Đề xuất",
    },
    tab3: {
      title: "Trình Lập kế hoạch SQL Phân tán: Co-Located vs Scatter-Gather Broadcast",
      subtitle: "Đo lường chi phí phát sóng dữ liệu liên shard so với nối bảng đồng vị trên 1 shard",
      presetColocated: "JOIN ĐỒNG VỊ 1 SHARD (~1.8ms)",
      presetScatter: "PHÁT SÓNG LIÊN SHARD (~44ms)",
      presetParallel: "QUÉT ĐỒNG VỊ SONG SONG",
      presetReference: "JOIN BẢNG THAM CHIẾU CỤC BỘ",
      kpiSelectedLatency: "Độ trễ kế hoạch hiện tại",
      kpiCoLocatedBase: "Chuẩn Co-Located",
      kpiScatterBase: "Chuẩn Scatter-Gather",
      kpiSpeedup: "Tăng tốc so với Scatter-Gather",
      kpiShardsTouched: "Số Shard bị truy cập",
      kpiMeshLinks: "Luồng mạng liên Shard",
      controlsTitle: "Tham số Cấu trúc Nối bảng Phân tán",
      leftShardKey: "Khóa phân mảnh bảng trái (orders)",
      rightShardKey: "Khóa phân mảnh bảng phải (order_items)",
      rowsPerShard: "Số dòng / Shard",
      networkRtt: "Độ trễ mạng RTT liên Shard",
      selectivity: "Độ chọn lọc bộ lọc %",
      singleTenantFilter: "Kèm điều kiện WHERE tenant_id = $1",
      referenceTableToggle: "Nhân bản bảng phải thành Reference Table",
      breakdownTitle: "Phân tách Độ trễ & Đối chiếu Co-Located vs Scatter-Gather",
      planning: "Lập kế hoạch",
      networkShuffle: "Truyền tải liên Shard",
      shardExecution: "Thực thi tại Shard",
      coordinatorMerge: "Gộp tại Coordinator",
      explainTitle: "Kế hoạch Thực thi PostgreSQL / Citus EXPLAIN (ANALYZE, BUFFERS)",
      hintTitle: "Khuyến nghị Kiến trúc Truy vấn",
    },
    tab4: {
      title: "Xuất Mã DDL Citus / Native pg_partman & Quy trình Tách Shard Thực chiến",
      subtitle: "Tự động đồng bộ theo số lượng Shard, fillfactor và cấu hình Autovacuum bạn đang chọn",
      schemaName: "Schema đích",
      distColumn: "Cột phân mảnh",
      citusTab: "DDL CITUS PHÂN TÁN",
      partmanTab: "DDL PG_PARTMAN NGUYÊN BẢN",
      logicalTab: "KỊCH BẢN TÁCH LOGICAL REP",
      healthTab: "TRUY VẤN GIÁM SÁT TRÀN XID",
      summaryNote: "Mọi định danh SQL đều được làm sạch an toàn chống SQL Injection và kiểm tra biên cụm.",
    },
    shortcuts: {
      btnLabel: "PHÍM TẮT",
      title: "PHÍM TẮT STUDIO HYDRA PG",
      tabs: "Chuyển đổi 4 tab phân mảnh PG",
      playPause: "Tạm dừng / chạy vòng shard 3D",
      resetCam: "Đặt lại góc camera 3D mượt",
      locale: "Chuyển đổi ngôn ngữ EN / VI",
      legend: "Bật / tắt bảng phím tắt",
      close: "Đóng bảng phím tắt",
    },
  },
};
