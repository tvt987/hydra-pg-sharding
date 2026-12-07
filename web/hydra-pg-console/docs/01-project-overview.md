# 01 // HYDRA PG v3.0 — Tổng Quan Dự Án & Project Overview

> **Bilingual Engineering Dossier (VI / EN)** · Scope: `hydra-pg-sharding` (`.NET 10 Minimal API` + `React 18 / TypeScript / Three.js Deterministic Twin`)

---

## 1. Giới Thiệu Dự Án / Executive Summary

### Tiếng Việt
**HYDRA PG v3.0** là một nền tảng kỹ thuật hệ thống cơ sở dữ liệu phân tán (Distributed PostgreSQL Systems Engineering Workbench) kết hợp đồng bộ giữa backend **.NET 10 Minimal API** (`HydraPg.Core` + `HydraPg.Api`) và bản sao tất định trên trình duyệt **TypeScript + Three.js** (`web/hydra-pg-console`). Hai runtime chia sẻ chung bộ kiểm chuẩn vàng `tests/golden_vectors.json` (`schemaVersion: "wave11-hydra-pg-v1"`), bảo đảm kết quả khớp từng bit cho định tuyến băm nhất quán (Consistent Hashing), tái cân bằng tách shard không gián đoạn, nhân bản WAL Raft, tranh chấp khóa 2PC, mô phỏng phình MVCC / tràn XID `2^31` và trình lập kế hoạch SQL phân tán.

### English
**HYDRA PG v3.0** is a full-stack distributed PostgreSQL engineering workbench pairing a production **.NET 10 Minimal API** (`HydraPg.Core` + `HydraPg.Api`) with a bit-for-bit deterministic **TypeScript + Three.js** browser twin (`web/hydra-pg-console`). Both runtimes are verified against shared canonical fixtures in `tests/golden_vectors.json` (`schemaVersion: "wave11-hydra-pg-v1"`), allowing architects and SREs to stress-test horizontal sharding, zero-downtime hot-tenant shard splitting, WAL Raft durability trade-offs, distributed 2PC lock contention, MVCC `2^31` XID wraparound thresholds, and distributed SQL query plans interactively.

---

## 2. Bài Toán Thực Tế / Real-World Enterprise Domain Problems

Các cụm PostgreSQL đa khách hàng (multi-tenant SaaS, thương mại điện tử, chuỗi bán lẻ 700+ điểm bán POS) thường gặp bốn điểm nghẽn nghiêm trọng khi mở rộng quy mô:

1. **Bão Di Trú Khi Chia Modulo (Catastrophic Modulo Resharding Storm):**
   Định tuyến kiểu `hash(tenant_id) % N` buộc di chuyển gần như toàn bộ dữ liệu khi thêm máy chủ. Dữ liệu chuẩn từ `golden_vectors.json` trên `2,048` khóa cho thấy mở rộng từ `6 -> 8` shard làm dịch chuyển **`77.00%`** (`1,577 / 2,048` khóa), và từ `8 -> 9` shard làm dịch chuyển tới **`90.19%`** (`1,847 / 2,048` khóa), gây bão WAL I/O và thời gian dừng hệ thống kéo dài.
2. **Lệch Tải Khách Hàng Nóng (Noisy-Neighbor / Hot-Tenant Skew):**
   Ngay cả khi dùng Consistent Hashing tiêu chuẩn, một khách hàng doanh nghiệp lớn phát sinh `82% - 85%` lưu lượng ghi vẫn bị ghim 100% vào một shard duy nhất (`shard-03`), đẩy độ lệch Hoover lên **`68.66%`** (hệ số Gini **`0.6894`**), tải `shard-03` đạt **`85.33%`**, kéo P99 vọt lên `46.4 ms` và gây nghẽn Autovacuum cục bộ.
3. **Phình Dead-Tuple MVCC & Thảm Họa Tràn XID `2^31` (MVCC Bloat & Wraparound Outage):**
   PostgreSQL ghi phiên bản bản ghi mới trên trang Heap `8 KiB` (`BLCKSZ = 8192`) thay vì ghi đè tại chỗ. Ở cấu hình mặc định (`fillfactor = 100`, `autovacuum_vacuum_scale_factor = 0.20`, `autovacuum_vacuum_cost_limit = 200`), tỷ lệ cập nhật tại chỗ HOT chỉ đạt **`4.00%`**, độ phình bản ghi chết lên tới **`89.32%`** (`27,440.77 MB` tổng Heap so với `2,929.69 MB` dữ liệu sống, hệ số khuếch đại I/O **`4.04x`**). Khi tuổi `relfrozenxid` chạm ngưỡng ngắt khẩn cấp `2,144,483,648` (`2^31 - 3,000,000`), PostgreSQL buộc từ chối toàn bộ lệnh ghi để tránh mất dữ liệu thầm lặng.
4. **Phát Sóng Join Liên Shard & Khuếch Đại Khóa 2PC (Scatter-Gather & 2PC Contention):**
   Join giữa hai bảng khác khóa phân mảnh (`tenant_id` và `warehouse_id`) tạo `N * (N - 1) = 56` luồng trao đổi mạng (trên cụm 8 shard), đẩy độ trễ từ **`1.80 ms`** lên **`43.98 ms`** (chậm hơn **`24.43x`**) và xáo trộn `4,500 KB` qua mạng. Đồng thời, giao dịch phân tán `PREPARE TRANSACTION` (2PC) qua nhiều shard kéo dài cửa sổ giữ khóa và để lại các `pg_prepared_xacts` treo khóa hàng nếu Coordinator gặp sự cố.

---

## 3. Năng Lực Cốt Lõi / Flagship Capabilities

| Trụ Cột / Capability Pillar | Mô Tả Kỹ Thuật Thực Tế (Grounded in Codebase) | Giá Trị Kiến Trúc / Architectural Outcome |
| --- | --- | --- |
| **01. Consistent-Hash Ring & Jump Hash** | Vòng `2^32` gồm `4..16` shard x `16..512` nút ảo (mặc định `128` vnode/shard = `1,024` vnode cho 8 shard), hỗ trợ **SHA-256 (32b/64b)**, **FNV-1a (32b)** và **Lamping & Veach Jump Consistent Hash** (`O(ln N)` không tốn RAM). | Giảm tỷ lệ di trú khóa `6 -> 8` từ `77.00%` (Modulo) xuống `26.22%` (Ring) và `25.83%` (Jump), sát mức tối ưu lý thuyết `25.00%`. |
| **02. Hot-Tenant Split-Shard Rebalancer** | Băm muối (salted sub-buckets `tenant-enterprise-hot#b000..b1023`) kết hợp đường ống 5 pha nhân bản logic `pgoutput` (`CREATE_SLOT` -> `SNAPSHOT_COPY` -> `WAL_CATCHUP` -> `ATOMIC_CUTOVER` -> `RECLAIM_SLICE`). | Giảm Hoover Skew từ `68.66%` xuống `5.82%`, Gini từ `0.6894` xuống `0.0752`, khóa cắt chuyển `10.1 ms`, **`0 ms` downtime**. |
| **03. WAL Raft & 2PC Contention Lab** | Mô phỏng 5 chế độ `synchronous_commit` (`off`, `local`, `remote_write`, `on`, `remote_apply`) với RPO/RTO, Raft election và `ALTER SYSTEM` SQL; mô phỏng 2PC qua `1..16` shard, xác suất tranh chấp khóa, hủy deadlock và sự cố treo `pg_prepared_xacts`. | Định lượng trực quan đánh đổi giữa RPO `0.0s` (`on` / `remote_apply`) và độ trễ ghi P99 (`8.21 ms` vs `0.73 ms`), nhận diện ngưỡng `CRITICAL_CONTENTION`. |
| **04. MVCC Heap & `2^31` XID Freeze Lab** | Mô hình hóa trang Heap `8,192 B` (header `24 B`, tuple header `24 B`, line pointer `4 B`, căn lề 8-byte), tính tỷ lệ HOT Update, mô phỏng đường răng cưa 48 bước (24 giờ) và 4 mức cảnh báo XID (`SAFE`, `ADVISORY`, `ANTI_WRAPAROUND_ACTIVE`, `WRAPAROUND_EMERGENCY`). | Tinh chỉnh `fillfactor = 80`, `scale_factor = 0.02`, `cost_limit = 2000` nâng HOT lên `92.00%`, cắt đỉnh bloat từ `89.32%` xuống `2.91%`, I/O amp từ `4.04x` xuống `1.14x`. |
| **05. Distributed SQL Planner & DDL Export** | So sánh 4 chiến lược thực thi (`CO_LOCATED_SINGLE_SHARD`, `CO_LOCATED_PARALLEL_SHARD`, `REFERENCE_TABLE_LOCAL_JOIN`, `SCATTER_GATHER_BROADCAST`) với `EXPLAIN (ANALYZE, BUFFERS, VERBOSE)` và xuất 4 bộ SQL sạch (Citus, `pg_partman`, Logical Split Runbook, XID Telemetry) + Audit JSON. | Chống anti-pattern phát sóng `56` luồng mạng và cung cấp mã SQL chuẩn sản xuất đã lọc chống SQL injection. |

---

## 4. Sân Khấu 3D Living World / Horological Brass & Sapphire Astrolabe Automata

Sân khấu WebGL2 Three.js (`src/graphics/hydraAstrolabeScene.ts` + `src/graphics/livingShardActors.ts`) biến các chỉ số phân tán thành một **Xưởng Vòng Băm Astrolabe 3D** cơ khí đồng thau & ngọc lam sống động, điều phối bởi `shardActivityDirector.ts`:

- **Cánh Tay Tách Shard & Compa Vòng Băm Đồng Thau (Articulated Brass Shard-Splitter & Consistent-Hash Pointer Arm):** Cơ cấu cơ khí đồng thau-coban chuẩn đồng hồ Thụy Sĩ (gồm bánh răng thoát ngang, bánh lắc tourbillon, khớp khuỷu hai thanh giằng và hàm compa gắn thấu kính ngọc lam) đặt cạnh bảng điều phối trên bục đá vôi (`daisGroup`). Tay quay tự động quét vòng băm, khóa chùm tia lam chuẩn đoán vào `shard-03` trong pha `hotspot_skew` và chiếu tia tách shard trực tiếp sang `shard-07`/`shard-08` trong pha `online_split`.
- **Cặp Drone Từ Trường Quét Autovacuum MVCC (Autonomous Magnetic MVCC Autovacuum Sweeper Drones):** Hai vòng lơ lửng đồng thau-lục lam chuyển động ngược chiều trên quỹ đạo trong và ngoài vòng tháp thủy tinh MVCC, hội tụ quanh `shard-03` khi lệch tải và quét sạch gợn dead-tuple bằng vòng xung ngọc bích trong pha `balanced_ring`.
- **Bảng Điều Phối Router & WAL (Illuminated PG Shard Topology & WAL Console):** Trạm điều khiển có màn hình telemetry động `CanvasTexture` (`512x256`) đổi nội dung theo 4 pha (`STEADY OLTP`, `SHARD-03 HOTSPOT SKEW`, `LIVE SPLIT PGOUTPUT`, `8-SHARD BALANCED`), bàn phím cảm ứng (`256x128`), vòng mini hologram xoay lơ lửng và vương miện ngọc bích khi cụm đạt cân bằng.
- **36 Con Thoi Truy Vấn SQL & 16 Tàu Nhân Bản WAL (SQL Shuttles & Azure WAL-Replication Couriers):** Nén trong `InstancedMesh` riêng biệt, bay theo quỹ đạo đường cong Bezier bậc hai từ đầu phát Router Console tới các tháp shard và vút ngang qua lõi Raft Quorum trung tâm theo lưu lượng thời gian thực.
- **Dòng Nhân Bản Logic Vàng-Ngọc (Logical Replication Split Stream):** Hai vòm ống phát sáng cùng `28` viên nang sao chép (1 `InstancedMesh`) chảy trực tiếp từ `shard-03` sang hai tháp mới `shard-07` và `shard-08`, kèm vòng đèn hiệu tiếp nhận màu ngọc bích.
- **8 Tháp Silo MVCC & Cụm B-Tree Trung Tâm:** Mỗi tháp có thân thủy tinh borosilicate chạy shader `MvccBloatStrataGLSL` hiển thị ranh giới bản ghi sống / dead-tuple / sóng rửa Autovacuum, áo giáp mặt cắt `SectionCutawayGLSL` để lộ 10 phiến lưu trữ NVMe bên trong, kết nối bằng ống quang học WAL `PacketStreamBusGLSL` tới cụm 15 nút B-Tree trung tâm và vòng `1,024` nút ảo (`1 InstancedMesh`).

---

## 5. Bảng Hiệu Quả Kỹ Thuật & ROI / Engineering & Business Impact

Tất cả số liệu dưới đây được trích xuất trực tiếp từ bộ kiểm chuẩn tất định `tests/golden_vectors.json`:

| Chỉ Số Vận Hành / Operational Metric | Trước Tối Ưu (Baseline / Anti-Pattern) | Sau Tối Ưu Với HYDRA PG | Cải Thiện Thực Tế (Verified Delta) |
| --- | --- | --- | --- |
| **Di trú khóa khi mở rộng `6 -> 8` shard** | `77.00%` (`1,577 / 2,048` khóa - Modulo) | `26.22%` (Ring) / `25.83%` (Jump Hash) | Giảm **`~3.0x`** khối lượng WAL cần sao chép |
| **Di trú khóa khi mở rộng `8 -> 9` shard** | `90.19%` (`1,847 / 2,048` khóa - Modulo) | `10.94%` (Ring) / `10.55%` (Jump Hash) | Giảm **`~8.5x`** chi phí tái phân mảnh |
| **Độ lệch tải Hot-Tenant (Hoover / Gini)** | `68.66%` Hoover / `0.6894` Gini (`shard-03`: `85.33%`) | `5.82%` Hoover / `0.0752` Gini (`shard-03`: `14.85%`) | Giảm **`62.84%`** độ lệch tải, **`0 ms`** downtime |
| **Đỉnh phình Dead-Tuple MVCC (24h)** | `89.32%` bloat (`4.04x` I/O amp, `4.00%` HOT) | `2.91%` bloat (`1.14x` I/O amp, `92.00%` HOT) | Cắt giảm **`96.7%`** bloat dư thừa, vacuum theo kịp tải |
| **Độ trễ Join phân tán (8 shard, `250k` dòng/shard)** | `43.98 ms` (`56` luồng mesh, `4,500 KB` shuffle) | `1.80 ms` (`1` shard đồng vị, `0 KB` shuffle) | Tăng tốc **`24.43x`**, triệt tiêu bão mạng liên shard |
| **Chế độ bền vững WAL Raft (`synchronous_commit`)** | `off`: mất `1,424` giao dịch (`RPO 219 ms`) | `on`: mất `0` giao dịch (`RPO 0.000s`, `P99 8.21 ms`) | Đạt **Zero-RPO** với cấu hình `ANY 1` quorum |
