# 04 // HYDRA PG v3.0 — Kỹ Năng Kỹ Thuật Đã Dùng & Engineering Skills Matrix

> **Bilingual Competency & Evidence Dossier (VI / EN)** · Maps concrete Solution Architect & Principal/Senior Engineering skills directly to verified source modules and test suites inside `hydra-pg-sharding`.

---

## 1. Tổng Quan Năng Lực Thể Hiện / Competency Overview

### Tiếng Việt
Dự án **HYDRA PG v3.0** minh chứng năng lực thiết kế hệ thống ở tầm **Solution Architect / Principal Full-Stack Engineer**: không chỉ dựng giao diện minh họa, mà xây dựng đồng bộ thuật toán cơ sở dữ liệu phân tán song sinh (`.NET 10` và `TypeScript`), mô phỏng chuẩn xác các cơ chế lõi của PostgreSQL, tối ưu đường ống WebGL2 3D chạy mượt trên cả phần cứng yếu lẫn SwiftShader không GPU, và khóa chặt chất lượng bằng kiểm thử hợp đồng đa tầng cùng CI/CD tự động.

### English
**HYDRA PG v3.0** demonstrates **Solution Architect and Principal Full-Stack Engineering** depth across six disciplines: distributed PostgreSQL internals, bit-exact cross-runtime parity (`.NET 10` + `TypeScript`), real-time WebGL2/GLSL graphics engineering, strict 60 FPS frame-budget discipline, OWASP-hardened React UI architecture, and automated contract testing with container/CI pipelines.

---

## 2. Ma Trận Kỹ Năng Chuyên Sâu / Concrete Engineering Skills Matrix

### Nhóm 1 — Kiến Trúc Cơ Sở Dữ Liệu Phân Tán & PostgreSQL Internals
| Kỹ Năng Cốt Lõi (Skill) | Ứng Dụng Thực Tế Trong Dự Án | Bằng Chứng Mã Nguồn (Code Evidence) |
| --- | --- | --- |
| **Consistent Hashing & Virtual Nodes** | Thiết kế vòng `2^32` hỗ trợ `4..16` shard x `16..512` vnode, tìm kiếm nhị phân `O(log(S * V))`, đo bất bình đẳng tải Hoover & Gini. | `ConsistentHashRing.cs`, `src/engine/consistentHashRing.ts`, `docs/ADR-001-*.md` |
| **Jump Consistent Hashing (Lamping-Veach)** | Cài đặt thuật toán 64-bit `O(ln N)` không tốn bộ nhớ bảng định tuyến để đối chiếu trực tiếp tỷ lệ di trú khóa với Modulo và Vnode Ring. | `computeJumpConsistentHash` trong `consistentHashRing.ts` & `ConsistentHashRing.cs` |
| **Zero-Downtime Hot-Tenant Shard Splitting** | Thiết kế kỹ thuật băm muối `1,024` sub-bucket cho khách hàng nóng (`85%` lưu lượng) và quy trình 5 pha nhân bản logic `pgoutput` cắt chuyển không gián đoạn (`0 ms` downtime, `< 15 ms` khóa metadata). | `HotTenantRebalancer.cs`, `src/engine/hotTenantRebalancer.ts` |
| **WAL Replication & Raft Quorum Trade-offs** | Mô hình hóa 5 chế độ `synchronous_commit` của PostgreSQL, cửa sổ mất dữ liệu RPO, độ trễ bầu chọn Raft, thời gian phục hồi RTO và sinh lệnh `ALTER SYSTEM`. | `WalReplicationEngine.cs`, `src/engine/walReplicationEngine.ts` |
| **Distributed 2PC Lock Contention & Recovery** | Định lượng khuếch đại khóa `PREPARE TRANSACTION / COMMIT PREPARED`, xác suất kẹt khóa, tỷ lệ hủy deadlock và kịch bản sập Coordinator để lại `pg_prepared_xacts` treo. | `TwoPhaseCommitEngine.cs`, `src/engine/twoPhaseCommitEngine.ts` |
| **MVCC 8 KiB Heap, HOT Updates & `2^31` XID Freeze** | Mô phỏng kiến trúc trang Heap `8,192 B`, tác động của `fillfactor` lên tỷ lệ HOT update, `autovacuum_vacuum_cost_limit`, I/O amplification và 4 bậc cảnh báo tràn XID `2,147,483,648`. | `MvccVacuumSimulator.cs`, `src/engine/mvccVacuumSimulator.ts`, `docs/ADR-002-*.md` |
| **Distributed SQL Query Planning & Production DDL** | So sánh Co-Located Join (`1.80 ms`) vs Scatter-Gather Broadcast (`43.98 ms`), dựng cây `EXPLAIN (ANALYZE, BUFFERS, VERBOSE)` và xuất mã SQL chuẩn Citus + `pg_partman`. | `DistributedSqlPlanner.cs`, `DdlExportEngine.cs`, `src/engine/distributedSqlPlanner.ts`, `ddlExportEngine.ts` |

---

### Nhóm 2 — Kiến Trúc Song Sinh Đa Ngôn Ngữ & Backend `.NET 10`
| Kỹ Năng Cốt Lõi (Skill) | Ứng Dụng Thực Tế Trong Dự Án | Bằng Chứng Mã Nguồn (Code Evidence) |
| --- | --- | --- |
| **Cross-Runtime Bit-Exact Parity** | Thiết kế thuật toán SHA-256 (32b/64b), FNV-1a (32b) và quy tắc làm tròn `roundTo` nhất quán giữa C# `.NET 10` và TypeScript, đối chiếu trên bộ fixture chuẩn chung. | `tests/golden_vectors.json`, `GoldenVectorsParityTests.cs`, `src/tests/goldenVectorsParity.test.ts`, `crossRuntimeParity.test.ts` |
| **.NET 10 Minimal API & Strict Compilation** | Tách sạch tầng miền `HydraPg.Core` khỏi tầng HTTP `HydraPg.Api`, bật `TreatWarningsAsErrors=true`, `Nullable=enable`, xử lý lỗi chuẩn RFC 7807 `Results.Problem` và đặc tả OpenAPI 3.1. | `services/hydra-pg-dotnet/src/HydraPg.Api/Program.cs`, `*.csproj`, `openapi/openapi.yaml` |
| **Architecture Decision Records (ADR)** | Ghi chép rõ ràng bối cảnh, phương án chọn và đánh đổi kỹ thuật (trade-offs) cho hai quyết định nền tảng về Sharding và MVCC. | `docs/ADR-001-ConsistentHash-Tenant-Shard-Splitting.md`, `docs/ADR-002-MVCC-Autovacuum-XID-Freeze.md` |

---

### Nhóm 3 — Đồ Họa 3D Thời Gian Thực, GLSL Shaders & Toán Học Không Gian
| Kỹ Năng Cốt Lõi (Skill) | Ứng Dụng Thực Tế Trong Dự Án | Bằng Chứng Mã Nguồn (Code Evidence) |
| --- | --- | --- |
| **Custom GLSL Shader Authoring** | Viết 5 shader vertex/fragment tùy biến: Fresnel thủy tinh + tầng trang Heap MVCC, xung quang học WAL 4 chế độ, mặt cắt kiến trúc `SectionCutawayGLSL`, vòm bầu trời và trường thể tích Raft. | `src/graphics/hydraShaders.ts`, `src/graphics/glslShaderLibrary.ts` |
| **Procedural PBR & Pre-Baked PMREM IBL** | Sinh 6 bộ texture PBR (Albedo, Normal, Roughness, Metalness) bằng thuật toán không cần tải ảnh nặng và nướng sẵn 3 bản đồ ánh sáng môi trường PMREM chuyển đổi tức thì `0 ms`. | `src/graphics/proceduralPbrFoundry.ts`, `src/graphics/proceduralPmrem.ts` |
| **Horological 3D Automata & Bezier Choreography** | Dựng thủ tục cánh tay tách shard đồng thau có khớp quay (`turretYawPivot`, `shoulderPitchPivot`, `elbowPitchPivot`, hàm compa & tia lam), cặp drone từ trường Autovacuum quét tháp MVCC, màn hình Router `CanvasTexture` 4 chế độ và quỹ đạo Bezier bậc hai cho 36 con thoi SQL + 16 tàu WAL + 28 viên nang tách shard. | `src/graphics/livingShardActors.ts`, `src/engine/shardActivityDirector.ts` |
| **3D Raycasting & Zero-Alloc Viewport Projection** | Bắt tương tác chuột lên tháp 3D (`Raycaster`), chiếu tọa độ 3D sang 2D (`projectWorldToViewport`) bằng biến scratch cấp phát sẵn và kiểm tra đường ngắm 5 tia (`evaluateFiveRayHeroLineOfSight`). | `src/graphics/hydraAstrolabeScene.ts`, `src/graphics/spatialToolsOverlay.ts`, `studioStageRuntime.ts` |

---

### Nhóm 4 — Kỹ Thuật Hiệu Năng & Quản Trị Ngân Sách Khung Hình (Performance Engineering)
| Kỹ Năng Cốt Lõi (Skill) | Ứng Dụng Thực Tế Trong Dự Án | Bằng Chứng Mã Nguồn (Code Evidence) |
| --- | --- | --- |
| **GPU Draw-Call Batching (`InstancedMesh`)** | Gom `1,024` nút ảo thành `1` draw call duy nhất; gom toàn bộ mặt bích, vương miện, thanh giằng, `80` phiến NVMe, `36` con thoi và `28` viên nang vào `InstancedMesh` có kiểm tra thay đổi `vnodeSig`. | `src/graphics/hydraAstrolabeScene.ts`, `livingShardActors.ts` |
| **Frame-Rate-Independent Physics & Damping** | Chuẩn hóa delta-time (`<= 0.05 s`) và dùng giảm chấn hàm mũ `1 - exp(-k * dt)` bảo đảm chuyển động camera và tháp đồng nhất tuyệt đối giữa màn hình `60 Hz` và `120 Hz`. | `src/utils/studioMotion.ts`, `src/graphics/studioStageRuntime.ts`, `wave9Smoothness.test.ts` |
| **SwiftShader Fence Pacing & Adaptive GPU Scaling** | Chống nghẽn hàng đợi bằng WebGL2 `fenceSync`, tự phân tầng DPR / shadow map, tự hạ chất lượng khi phát hiện khung chậm trên iGPU, và ngừng render 100% khi ẩn tab / ra ngoài khung nhìn / mở hộp tài liệu (`tvt:pause-bg-webgl`). | `src/graphics/studioStageRuntime.ts` |
| **Bundle Splitting & Direct DOM Telemetry** | Phân tách `manualChunks` trong Vite (`graphics-aaa`, `vendor-react`, `engine-core`, `workbench-deep`), nạp lười mô-đun phân tích và tài liệu qua `React.lazy`, cập nhật FPS/callout trực tiếp qua DOM ref không gây React re-render. | `vite.config.ts`, `src/App.tsx`, `src/components/HydraAstrolabeStage.tsx` |

---

### Nhóm 5 — Bảo Mật Ứng Dụng, UX Chống Lỗi & Bản Địa Hóa (Security & UI Architecture)
| Kỹ Năng Cốt Lõi (Skill) | Ứng Dụng Thực Tế Trong Dự Án | Bằng Chứng Mã Nguồn (Code Evidence) |
| --- | --- | --- |
| **OWASP Strict CSP & XSS-Proof Rendering** | Khóa CSP chặt (`script-src 'self'`, `object-src 'none'`, 0 CDN ngoài, 0 `unsafe-eval`), dựng bộ hiển thị Markdown thuần React JSX trong `ProjectDocsDrawer.tsx` với 0 `dangerouslySetInnerHTML`. | `index.html`, `src/components/ProjectDocsDrawer.tsx`, `wave11Contracts.test.ts` |
| **SQL Identifier Sanitization & Audit Exports** | Lọc an toàn mọi tham số tên bảng/schema/cột, cung cấp tải xuống `.sql`, xuất báo cáo Audit JSON và định dạng in quy trình A4 (`@media print`). | `src/engine/ddlExportEngine.ts`, `src/components/TabDdlExport.tsx`, `src/index.css` |
| **Anti-Scroll-Trap & Zero-Ellipsis Responsive UI** | Cấm `backdrop-filter` trên canvas 3D, chỉ dùng `overflow-x: clip`, khóa zoom canvas sau phím bổ trợ `Ctrl/Meta/Alt`, hỗ trợ đầy đủ `prefers-reduced-motion`, đối xứng 100% khóa dịch **EN / VI** không dùng emoji UI. | `src/index.css`, `src/i18n/translations.ts`, `src/App.tsx` |

---

### Nhóm 6 — Kiểm Thử Tự Động, Hợp Đồng Chất Lượng & CI/CD
| Kỹ Năng Cốt Lõi (Skill) | Ứng Dụng Thực Tế Trong Dự Án | Bằng Chứng Mã Nguồn (Code Evidence) |
| --- | --- | --- |
| **Multi-Layer Automated Testing** | Bao phủ kiểm thử hai chiều: bộ `xUnit` backend (đơn vị + `ApiIntegrationTests` + `GoldenVectorsParityTests`) và bộ `Vitest` frontend (12 tệp kiểm thử: động cơ, parity, Wave 9 smoothness, Wave 11 contracts, Living World director, tài liệu Docs). | `services/hydra-pg-dotnet/tests/HydraPg.Tests/*`, `web/hydra-pg-console/src/tests/*`, `src/components/__tests__/projectDocs.test.ts` |
| **Containerization & Dual-Job CI/CD** | Dockerfile đa tầng chạy người dùng không đặc quyền (`USER app`, healthcheck `/health`), `docker-compose.yml` điều phối API + Console, GitHub Actions buộc cả hai job `.NET 10` và `Web` xanh 100% mới cho phép triển khai GitHub Pages. | `services/hydra-pg-dotnet/Dockerfile`, `docker-compose.yml`, `.github/workflows/ci-and-deploy.yml` |
| **Headless Playwright Visual & Overflow QA** | Nghiệm thu tự động ở độ phân giải Desktop (`1440x900`) và Mobile (`390x844`), kiểm chứng `0` lỗi console/pageerror, `0 px` tràn ngang, và kiểm tra trực quan giao diện bằng ảnh chụp thực tế. | Wave 18 Playwright Docs & Living World QA Harness (`qa_docs.py`) |
