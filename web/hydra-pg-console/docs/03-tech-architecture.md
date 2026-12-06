# 03 // HYDRA PG v3.0 — Công Nghệ Bên Trong & System Architecture

> **Bilingual Technical Architecture Blueprint (VI / EN)** · Exact stack versions, dual-runtime parity architecture, mathematical engines, 60 FPS WebGL2/SwiftShader anti-lag strategy, and OWASP CSP hardening.

---

## 1. Bảng Công Nghệ Chính Xác / Verified Technology Stack

Mọi phiên bản dưới đây được đối chiếu trực tiếp từ `web/hydra-pg-console/package.json`, `services/hydra-pg-dotnet/src/*/*.csproj` và `.github/workflows/ci-and-deploy.yml`:

| Lớp / Layer | Công Nghệ & Phiên Bản (Exact Version) | Vai Trò Trong Hệ Thống |
| --- | --- | --- |
| **UI Framework** | `React ^18.3.1` + `React DOM ^18.3.1` | Giao diện điều khiển phản ứng, `React.lazy` + `Suspense`, `createPortal` cho modal tài liệu. |
| **Language & Strict Typing** | `TypeScript ^5.8.3` (`strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`) | Bản sao động cơ phân tán tất định phía trình duyệt & điều phối WebGL2 an toàn kiểu. |
| **3D Graphics Engine** | `Three.js ^0.176.0` (`WebGL2`, custom GLSL, `InstancedMesh`, PMREM) | Xưởng vòng băm 3D Astrolabe, 5 shader GLSL, 6 bộ vật liệu PBR thủ tục, nhân vật Living World. |
| **Styling & Icons** | `Tailwind CSS ^4.1.4` (`@tailwindcss/vite`) + `lucide-react ^0.511.0` | Hệ thống màu Cleanroom Postgres Ivory, không CDN phông ngoài, 0 emoji UI. |
| **Build & Bundler** | `Vite ^6.3.5` (`base: "./"`, Rollup `manualChunks`) | Đóng gói tách chunk tối ưu cho GitHub Pages & container, hỗ trợ nhập tài liệu `?raw`. |
| **Frontend Testing** | `Vitest ^3.1.3` (runtime `3.2.7`) + `jsdom ^26.1.0` | Kiểm thử đơn vị, đối soát `golden_vectors.json`, hợp đồng Wave 9 & Wave 11. |
| **Backend API & Core** | `.NET 10` (`net10.0`) ASP.NET Core Minimal API (`HydraPg.Api` + `HydraPg.Core`) | 8 REST endpoints hiệu năng cao, `TreatWarningsAsErrors=true`, `Nullable=enable`, RFC 7807 ProblemDetails. |
| **Backend Testing & Spec** | `xUnit` (`HydraPg.Tests`) + `OpenAPI 3.1` (`openapi/openapi.yaml`) | Kiểm thử đơn vị, tích hợp API (`ApiIntegrationTests`) và đối soát chéo golden vectors. |
| **Container & CI/CD** | Multi-stage Docker (`dotnet/sdk:10.0` -> `aspnet:10.0` non-root `USER app`) + `node:22-alpine` + GitHub Actions | Chạy song song `.NET 10 xUnit` và `Vitest + Vite Build`, triển khai tự động lên GitHub Pages. |

---

## 2. Kiến Trúc Song Sinh Tất Định / Dual-Runtime Deterministic Twin Architecture

```text
+-----------------------------------------------------------------------------+
|  tests/golden_vectors.json (Canonical Parity Contract: wave11-hydra-pg-v1)  |
|  - SHA-256 32b/64b, FNV-1a 32b, Jump Hash (6/8/9), Ring 6/8, Hoover/Gini    |
|  - Migration Ratios, Rebalance, WAL Raft (6 modes), 2PC (4), MVCC, Planner  |
+---------------------------+---------------------------------+---------------+
                            |                                 |
          xUnit Verification|                                 |Vitest Verification
                            v                                 v
+---------------------------------------+   +-----------------------------------------+
|  .NET 10 Backend (services/hydra-pg)  |   |  Browser Twin (web/hydra-pg-console)    |
|  HydraPg.Api (Minimal API :8080)      |   |  src/engine/ (Pure Deterministic TS)    |
|  - GET  /health                       |   |  - consistentHashRing.ts (SHA256/Jump)  |
|  - POST /api/v1/shards/rebalance      |   |  - hotTenantRebalancer.ts (5-phase)     |
|  - POST /api/v1/shards/compare-mig..  |   |  - walReplicationEngine.ts (5 modes)    |
|  - POST /api/v1/wal/simulate-repl..   |   |  - twoPhaseCommitEngine.ts (2PC lock)   |
|  - POST /api/v1/transactions/sim-2pc  |   |  - mvccVacuumSimulator.ts (8 KiB / XID) |
|  - POST /api/v1/mvcc/simulate-vacuum  |   |  - distributedSqlPlanner.ts (EXPLAIN)   |
|  - POST /api/v1/planner/explain       |   |  - ddlExportEngine.ts (Sanitized SQL)   |
|  - POST /api/v1/cluster/export-ddl    |   |  - shardActivityDirector.ts (4 phases)  |
|  HydraPg.Core (Zero-dep domain lib)   |   +--------------------+--------------------+
+---------------------------------------+                        |
                                                                 v
                                            +-----------------------------------------+
                                            |  React 18 Shell + Persistent WebGL2     |
                                            |  - App.tsx + lazy WorkbenchDeep + Docs  |
                                            |  - HydraAstrolabeController (Three.js)  |
                                            |  - StudioStageRuntime (Adaptive 60 FPS) |
                                            |  - LivingShardActorsRig (DBA + Shuttles)|
                                            +-----------------------------------------+
```

### Hợp Đồng REST API (`.NET 10` Minimal API — `Program.cs`)
Tất cả 8 endpoint đều trả về JSON `camelCase`, bảo vệ bằng middleware gắn header an toàn (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`), và ánh xạ `ArgumentException` sang chuẩn **RFC 7807 `Results.Problem` (HTTP 400)**:

| Method | Endpoint | Bộ Xử Lý (`HydraPg.Core`) | Mô Tả Dữ Liệu Trả Về |
| --- | --- | --- | --- |
| `GET` | `/health` | `ConsistentHashRing` self-check | Trạng thái dịch vụ, phiên bản `3.0.0`, mã băm kiểm chứng `hydra-health-probe`. |
| `POST` | `/api/v1/shards/rebalance` | `HotTenantRebalancer.SimulateRebalance` | Tải trước/sau, Hoover & Gini skew, số khóa dịch chuyển, độ trễ WAL, 5 pha cắt chuyển. |
| `POST` | `/api/v1/shards/compare-migration` | `ConsistentHashRing.CompareMigrationRatios` | So sánh chính xác tỷ lệ di trú khóa giữa Modulo, 128-Vnode Ring, Jump Hash và `1/N`. |
| `POST` | `/api/v1/wal/simulate-replication` | `WalReplicationEngine.Simulate` | RPO (giây & giao dịch mất), Raft election, RTO, P50/P99 ghi, trạng thái Quorum & SQL. |
| `POST` | `/api/v1/transactions/simulate-2pc` | `TwoPhaseCommitEngine.Simulate` | Thời gian Prepare/Commit, cửa sổ giữ khóa, xác suất tranh chấp, deadlock & xact treo. |
| `POST` | `/api/v1/mvcc/simulate-vacuum` | `MvccVacuumSimulator.Simulate` | Quỹ đạo bloat 48 bước, tỷ lệ HOT, I/O amp, mức rủi ro XID `2^31` & lệnh `ALTER TABLE`. |
| `POST` | `/api/v1/planner/explain` | `DistributedSqlPlanner.Explain` | Chiến lược thực thi, số luồng mesh, phân tách độ trễ 4 pha và cây `EXPLAIN ANALYZE`. |
| `POST` | `/api/v1/cluster/export-ddl` | `DdlExportEngine.Export` | 4 bộ SQL sản xuất (Citus, `pg_partman`, Logical Split Runbook, XID Telemetry). |

---

## 3. Các Động Cơ Toán Học & Mô Phỏng / Core Simulation Engines

1. **Consistent Hash Ring & Jump Hash (`consistentHashRing.ts` / `ConsistentHashRing.cs`):**
   - Cài đặt SHA-256 đồng bộ thuần túy (`computeSha256Words` trả 2 từ 32-bit đầu tiên để dựng `uint32` và `uint64 BigInt`) và FNV-1a 32-bit (offset `0x811c9dc5`, prime `0x01000193`) cho độ tương thích tuyệt đối giữa .NET và JS mà không cần WebCrypto bất đồng bộ.
   - Tìm kiếm nhị phân theo chiều kim đồng hồ `O(log(S * V))` trên mảng nút ảo sắp xếp sẵn, xử lý bọc vòng `2^32` (`RING_SPACE = 4,294,967,296`).
   - Lamping & Veach (2014) Jump Consistent Hash sử dụng hằng số LCG `2862933555777941757n` cho độ phức tạp `O(ln N)` và `0 byte` bảng định tuyến.
   - Đo bất bình đẳng tải bằng **Hoover Skew** (`0.5 * sum(|share_i - 100/N|)`) và **Gini Coefficient**.
2. **WAL Raft & 2PC Contention (`walReplicationEngine.ts`, `twoPhaseCommitEngine.ts`):**
   - WAL tính tốc độ sinh log (`writeQps * avgWalRecordBytes * 1.15 / 1,048,576`), độ trễ hàng đợi theo độ bão hòa liên kết, và phân biệt rõ 5 bậc độ bền (`ASYNC_UNSAFE_LOCAL_BUFFER` tới `SYNC_STRICT_LINEARIZABLE_APPLY`).
   - 2PC tính cửa sổ giữ khóa `lockHoldWindowMs = preparePhaseMs + 0.85 * commitPhaseMs`, độ tập trung khóa hiệu dụng theo `hotKeySkewPct`, xác suất tranh chấp `1 - exp(-rho * 0.55)` và số `pg_prepared_xacts` treo khi Coordinator sập.
3. **MVCC & `2^31` XID Freeze (`mvccVacuumSimulator.ts`):**
   - Mô phỏng chuẩn cấu trúc trang Heap PostgreSQL: `BLOCK_SIZE_BYTES = 8192`, `PAGE_HEADER_BYTES = 24`, `TUPLE_HEADER_BYTES = 24`, `LINE_POINTER_BYTES = 4`, căn lề 8-byte.
   - Giải bước rời rạc mỗi `30 phút` (`stepSeconds = 1800`) trên khung `1..72` giờ, so sánh tốc độ thu hồi `vacuumReclaimPerSec = (costLimit / 200) * 2400` với tốc độ sinh dead-tuple có trừ phần HOT Update để phát hiện `vacuumLagging`.

---

## 4. Kiến Trúc Đồ Họa 3D & Chiến Lược Chống Lag 60 FPS / 3D Rendering & Anti-Lag Engineering

Hệ thống đồ họa được xây dựng nghiêm ngặt theo bộ hợp đồng kiểm thử **Wave 9** và **Wave 11 Field-Hardening Rules 1-14**:

### Kiến Trúc Ánh Sáng & Shader (Zero PointLights)
- **Tuyệt đối `0` PointLights:** Toàn bộ cảnh chỉ dùng `1 DirectionalLight` đổ bóng (`keyLight`), `1 DirectionalLight` viền (`rimLight`), `1 HemisphereLight` (`hemiLight`) và **3 bản đồ môi trường PMREM nướng sẵn** (`ClinicalDaylightPMREM`, `AtelierSoftboxPMREM`, `ObsidianLabPMREM`) chỉ đổi khi có cờ dirty-check (`activeLightingApplied !== next.lighting`).
- **5 Shader GLSL Tùy Biến:**
  1. `MvccBloatStrataGLSL`: Thủy tinh borosilicate Fresnel Schlick, vạch trang Heap `8 KiB`, băng dead-tuple hổ phách-đỏ, sóng rửa Autovacuum ngọc bích (`uVacuumWave`) và nhịp báo lỗi failover (`uFailed`).
  2. `PacketStreamBusGLSL`: Luồng xung quang học hai pha trong ống WAL đổi màu theo 4 chế độ (lam WAL, đỏ hot-spike, ngọc rebalance, vàng 2PC).
  3. `AstrolabeHorizonDomeGLSL`: Vòm chân trời kiến trúc có dải sương chiều sâu không gian và ánh sáng cửa mái.
  4. `SectionCutawayGLSL`: Mặt cắt theo tọa độ thế giới `Y` kèm viền cắt hổ phách và mặt pochée tối.
  5. `VolumetricFieldGLSL`: Dải trường khí động Raft Quorum và chùm tia hỗ trợ tách shard.
- **6 Bộ Vật Liệu PBR Thủ Tục (`proceduralPbrFoundry.ts`):** Đá Travertine Ý, bê tông kiến trúc, titan xước, đồng vàng champagne, đồng cổ khía rãnh và bo mạch đồng PCB (sinh bằng canvas `256px` trên SwiftShader / `512px` trên GPU phần cứng, `normalScale <= 0.24`).

### Nén Draw Calls & Zero-Allocation Render Loop
- **1,024 Nút Ảo = 1 Draw Call:** `vnodeInstMesh` đóng gói toàn bộ `128 x 8 = 1,024` lăng trụ nút ảo (mỗi nút `<= 8` tam giác) vào duy nhất 1 `InstancedMesh` và chỉ cập nhật lại khi chữ ký vòng `vnodeSig` đổi.
- **Gom Cụm Toàn Bộ Chi Tiết Lặp:** `baseFlangeInst` (8), `capCrownInst` (8), `statusHaloInst` (8), `verticalStrutsInst` (32), `nvmeBladesInst` (80), `btreeInst` (15), `pilasterInst` (12), `shuttleInst` (36 con thoi SQL) và `splitCapsulesInst` (28 viên nang WAL) đều dùng `InstancedMesh`.
- **Cấp Phát Bằng Không Trong `rAF`:** Mọi phép tính vector/ma trận/màu tái sử dụng `StageScratchPool` (`vec3A..D`, `mat4A..B`, `raycaster`) và `dummyObj`, `tmpColor` cấp phát sẵn.

### Chiến Lược Chống Lag Trên SwiftShader & GPU Thật (`StudioStageRuntime`)
| Cơ Chế Bảo Vệ Hiệu Năng | Chi Tiết Triển Khai Thực Tế (`studioStageRuntime.ts`) |
| --- | --- |
| **Phân Tầng Phần Cứng Tự Động (`detectRenderTier`)** | Nhận diện `SwiftShader / llvmpipe / Mesa` qua `WEBGL_debug_renderer_info`. Trên SwiftShader: khóa `maxDpr = 1.0`, `shadowMapSize = 512`, `shadowMap.autoUpdate = false` (chỉ cập nhật khi `invalidateShadows()`), giãn nhịp khung tối thiểu `145 ms`. |
| **Đồng Bộ Hàng Rào WebGL2 (`fenceSync`)** | Chèn `gl.fenceSync(SYNC_GPU_COMMANDS_COMPLETE)` và thăm dò không chặn bằng `clientWaitSync(..., 0, 0)` để không bao giờ xếp hàng khung hình quá tải trên renderer phần mềm. |
| **Tự Giảm Tải Trên GPU Tích Hợp (`high-gpu`)** | Giới hạn DPR `1.25` cho iGPU (`Intel UHD/Iris`, `Vega`, `Mali`) và `1.5` cho dGPU; nếu phát hiện `6` khung chậm liên tiếp (`> 24 ms`), tự tắt `shadowMap.autoUpdate` và hạ `hwDprScale` theo nấc `1.0 -> 0.85 -> 0.72`. |
| **Tạm Dừng Tiết Kiệm 100% GPU** | Tự dừng vòng lặp khi thẻ ẩn (`visibilitychange`), sân khấu ra khỏi màn hình (`IntersectionObserver`, `threshold: 0.05`), đang cuộn trang (`scrollingUntilMs = now + 220`), hoặc khi mở hộp tài liệu qua sự kiện `tvt:pause-bg-webgl`. |
| **Loại Bỏ Nghẽn Tổng Hợp Trình Duyệt** | `preserveDrawingBuffer: false`, **0 `backdrop-filter` / `backdrop-blur`** trên toàn bộ CSS và component, `overflow-x: clip`, `0` lệnh `setState` trong `rAF`, và giám sát đường ngắm 5 tia (`evaluateFiveRayHeroLineOfSight`). |
| **Tách Gói Mã Nguồn (`vite.config.ts`)** | `manualChunks` tách riêng `graphics-aaa`, `vendor-react`, `engine-core`, `workbench-deep`; `WorkbenchDeep` và `ProjectDocsDrawer` nạp qua `React.lazy` + `Suspense`. |

---

## 5. Bảo Mật OWASP & Strict CSP / Security Posture

- **Content Security Policy Nghiêm Ngặt (`index.html`):**
  ```text
  default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' data: blob:;
  worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self';
  ```
- **Không Phụ Thuộc CDN Ngoài:** Kiểm chứng tự động bởi `wave11Contracts.test.ts` (0 URL `http(s)://` trong `index.html`, 0 `unsafe-eval`).
- **Chống XSS & SQL Injection:**
  - Trình đọc tài liệu `ProjectDocsDrawer.tsx` phân tích cú pháp Markdown sang **100% React JSX thuần**, tuyệt đối không dùng `dangerouslySetInnerHTML`, không chèn HTML thô hay `eval`, và chỉ cho phép liên kết an toàn (`https://`, `http://`, `#`, `/`).
  - `ddlExportEngine.ts` và `DdlExportEngine.cs` lọc toàn bộ tên schema và cột phân mảnh bằng biểu thức chính quy chỉ giữ `[a-z0-9_]` và chặn chữ số đứng đầu trước khi nội suy vào lệnh SQL.
