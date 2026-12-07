# 02 // HYDRA PG v3.0 — Hướng Dẫn Sử Dụng & Interactive User Guide

> **Bilingual Operator Manual (VI / EN)** · Covers the 3D Consistent-Hash Astrolabe Stage, Wave 18 Living Sharding Choreography, Cluster Control Rail, and all 5 Deep Analytical Workbench Labs.

---

## 1. Bố Cục Giao Diện / Workspace Orientation

Giao diện `hydra-pg-console` được thiết kế theo triết lý **Cleanroom Postgres Ivory Daylight** (độ tương phản cao, không làm mờ hậu cảnh trên canvas 3D, không cắt chữ elipsis):

1. **Thanh Tiêu Đề Cố Định (Sticky Header):** Chứa nhãn hiệu `HYDRA PG`, huy hiệu `DETERMINISTIC TWIN`, nút nhảy nhanh xuống bàn phân tích (`SQL & WAL`), nút mở **Hồ Sơ Tài Liệu (`Docs & Tech`)**, bảng phím tắt (`? KEYS`) và công tắc song ngữ **EN / VI**.
2. **Sân Khấu 3D Astrolabe (`lg:col-span-9`):** Khu vực hiển thị WebGL2 thời gian thực cho vòng 8 tháp PostgreSQL, 1,024 nút ảo, cụm B-Tree trung tâm, cánh tay tách shard đồng thau (Brass Shard-Splitter Arm), cặp drone từ trường Autovacuum và Router Console.
3. **Thanh Điều Khiển Cụm Phải (`lg:col-span-3`):** Hiển thị 4 thẻ KPI trực tiếp, 6 nút kịch bản tác động tức thì, lưới chọn tháp `S1..S8` và công cụ dò định tuyến khóa trên vòng băm (`Key-to-Shard Ring Probe`).
4. **Phòng Phân Tích Chuyên Sâu (`#deep-workbench`):** Được nạp lười (`React.lazy`) bên dưới sân khấu 3D, gồm 5 mô-đun tính toán chuyên sâu kèm nút **Print A4 Runbook**.

---

## 2. Điều Khiển Sân Khấu 3D / 3D Astrolabe Stage Controls

### Thao Tác Chuột & Cảm Ứng (Pointer & Camera Interaction)
- **Kéo chuột (Drag Orbit):** Xoay góc nhìn quanh vòng Astrolabe mượt mà nhờ giảm chấn hàm mũ độc lập tốc độ khung hình (`dampValue`).
- **Phóng to / Thu nhỏ (Modifier-Gated Zoom):** Giữ `Ctrl`, `Meta` hoặc `Alt` rồi cuộn chuột để phóng/thu trong biên bán kính `7.2 .. 24.5` (hoặc nhấn nút `+` / `-` ở góc dưới phải). Cuộn chuột bình thường luôn cuộn trang mượt mà, không bị bẫy cuộn (Anti-Scroll-Trap Rule 12).
- **Chọn Tháp Shard (Raycast Picking):** Nhấp trực tiếp lên bất kỳ tháp `shard-01..shard-08` nào trong không gian 3D để chọn tháp đó và ghim thẻ thông số 3D-to-2D (`hydra-callout-pin`) hiển thị tải, độ phình MVCC và trạng thái.

### Thanh HUD Phía Trên Sân Khấu (Top Stage HUD)
- **Bộ Đếm Hiệu Năng (`stage-fps-pill`):** Hiển thị `FPS · CPU ms | GPU/SW` cập nhật trực tiếp vào DOM ref (`0` lệnh `setState` trong vòng lặp `rAF`).
- **3 Bầu Khí Quyển Ánh Sáng PMREM (Studio Atmospheres):**
  - `Daylight` (`Ban ngày`): Phòng sạch đá vôi sáng rực (`ClinicalDaylightPMREM`).
  - `Atelier` (`Xưởng ấm`): Ánh sáng studio ấm áp nhấn mạnh đồng thau (`AtelierSoftboxPMREM`).
  - `Night Audit` (`Kiểm đêm`): Chế độ kiểm định tối sâu làm nổi bật luồng WAL, bloat strata và màn hình router (`ObsidianLabPMREM`).
- **Mặt Cắt Kiến Trúc (`Cutaway` / `Mặt cắt`):** Kích hoạt shader `SectionCutawayGLSL` cắt ngang vỏ giáp các tháp và cụm trung tâm, đồng thời tự động chuyển camera sang `MVCC Macro` để quan sát 10 phiến NVMe và cây B-Tree 15 nút bên trong.

### 4 Góc Máy Cài Sẵn (Camera Presets)
| Nút Camera | Mã Nội Bộ | Mục Đích Quan Sát / Inspection Focus |
| --- | --- | --- |
| **Ring Hero** (`Toàn vòng`) | `HERO` | Góc nhìn toàn cảnh 3/4 bao quát 8 tháp shard, vòng 1,024 vnode, Cánh tay tách shard đồng thau, cặp drone Autovacuum và Router Console (tự xoay nhẹ khi đang phát). |
| **MVCC Macro** (`Cận MVCC`) | `MVCC_MACRO` | Cận cảnh tháp đang chọn (hoặc `shard-03` nóng) ở bán kính `7.6`, soi rõ tầng trang Heap `8 KiB` và ranh giới dead-tuple. |
| **Top WAL** (`Đỉnh WAL`) | `TOP_WAL` | Góc nhìn từ trên cao (`pitch = 1.28 rad`) lý tưởng để kiểm tra phân bổ vòng băm `360 deg`, luồng WAL đồng tâm và sóng 2PC. |
| **Key Probe** (`Dò khóa`) | `KEY_PROBE` | Khóa góc máy theo tia laser dò khóa (`probeArmGroup`) chỉ chính xác vị trí góc phương vị của khóa đang tra cứu. |

---

## 3. Điều Phối 4 Pha Living World / Living Sharding Choreography

Thanh **LIVE SHARDING** (`data-testid="living-sharding-bar"`) ở đáy sân khấu cho phép bạn chuyển thủ công giữa 4 pha vận hành thực tế hoặc bật nút **Auto** (`Auto-Cycle`) để hệ thống tự diễn hoạt liên hoàn theo chu kỳ `26.5 giây`:

| Bước | Mã Pha (`ShardActivityPhaseId`) | Thời Lượng | Số Shard | QPS & P99 | WAL Lag & Skew | Diễn Biến Hình Ảnh 3D & Hoạt Động Cơ Khí Astrolabe |
| --- | --- | --- | --- | --- | --- | --- |
| **01** | `steady_oltp` (`Steady OLTP`) | `6.5 s` | `6` | `18,400 QPS` / `3.8 ms` | `1.2 ms` / `4.1%` | 36 con thoi SQL & 16 tàu WAL màu lam vút qua lõi Raft; cánh tay tách shard đồng thau hiệu chuẩn vòng băm; cặp drone Autovacuum tuần tra quanh 6 tháp MVCC. |
| **02** | `hotspot_skew` (`Hotspot Skew`) | `6.5 s` | `6` | `52,600 QPS` / `46.4 ms` | `38.5 ms` / `74.8%` | `85%` con thoi hổ phách-đỏ dồn vào `shard-03`; cánh tay đồng thau khóa chặt chùm tia lam vào `shard-03`; cặp drone từ trường hội tụ kiểm soát áp lực phình MVCC. |
| **03** | `online_split` (`Online Split`) | `7.0 s` | `8` | `48,900 QPS` / `4.9 ms` | `4.6 ms` / `16.4%` (`0 ms stall`) | Cánh tay compa chiếu tia tách shard lam sáng giữa `shard-03` và `shard-07`/`08` đồng bộ với vòm nhân bản vàng-ngọc & 28 viên nang di trú sống không nghẽn ghi. |
| **04** | `balanced_ring` (`Balanced Ring`) | `6.5 s` | `8` | `24,200 QPS` / `3.1 ms` | `0.6 ms` / `3.4%` | Cặp drone từ trường Autovacuum quét sạch gợn dead-tuple trên cả 8 tháp dưới vòng cân bằng ngọc bích, xác nhận cụm 8 shard ổn định dưới `4 ms`. |

> **Lưu ý / Tip:** Khi bạn nhấp chọn trực tiếp một pha bất kỳ, chế độ `Auto` sẽ tự tắt để giữ nguyên trạng thái cho bạn phân tích; nhấn lại nút **Auto** để tiếp tục vòng lặp tự động.

---

## 4. Thanh Điều Khiển Cụm Phải / Cluster Action Rail & Key Probe

1. **6 Kịch Bản Tác Động Nhanh (One-Click Scenarios):**
   - **Inject 85% Skew:** Bơm `85%` lưu lượng vào `shard-03`, bật pha `hotspot_skew` và đưa camera về `MVCC Macro`.
   - **Split & Rebalance:** Chạy tách shard không gián đoạn từ `6 -> 8` shard (`shard-07`, `shard-08`) và kích hoạt pha `online_split`.
   - **Failover Fault:** Giả lập sự cố ngắt `shard-03` (nhấp nháy đỏ), hạ số nút dự phòng khỏe còn `1` ở chế độ `synchronous_commit = on`.
   - **Autovacuum Wash:** Bật/tắt sóng rửa ngọc bích (`uVacuumWave`) trên toàn bộ tháp và áp dụng bộ thông số tối ưu (`fillfactor = 80`, `scale_factor = 0.02`, `cost_limit = 2000`).
   - **2PC Lock Wave:** Chuyển ống WAL sang màu vàng 2PC, tăng số shard tham gia lên `6` với `45%` hot-key skew và nâng camera lên `Top WAL`.
   - **Reset Ring:** Đưa toàn cụm về trạng thái `BALANCED` sạch sẽ, tắt mặt cắt và reset về `Ring Hero`.
2. **Công Cụ Dò Khóa (`Key-to-Shard Ring Probe`):** Nhập bất kỳ `tenant_id` hoặc khóa muối nào (ví dụ `tenant-enterprise-hot#b000`, `tenant-retail-700-pos`, `orders:2026:shard-probe-88`) để xem ngay:
   - `Ring`: Shard đích tính bằng tìm kiếm nhị phân trên vòng Consistent-Hash hiện tại.
   - `Jump Bucket`: Ngăn đích tính bằng Lamping & Veach Jump Consistent Hash 64-bit.
   - `Azimuth`: Góc phương vị (`0 .. 360 deg`) đồng thời xoay tia laser xanh trên vòng 3D tới đúng vị trí token.

---

## 5. Hướng Dẫn 5 Mô-Đun Phòng Phân Tích Sâu / Deep Analytical Workbench

Cuộn xuống hoặc bấm nút **SQL & WAL** / phím tắt `1` - `5` để chuyển đổi giữa 5 phòng thí nghiệm:

### Tab 01 — Ring & Migration (`01 Vòng & Di trú`)
- Chọn kịch bản mở rộng/thu hẹp (`Add 6 -> 8`, `Add 8 -> 9`, `Remove 8 -> 7`) để đối chiếu số khóa phải di chuyển trên `2,048` khóa mẫu giữa **Modulo**, **128-Vnode Ring**, **Jump Hash** và **Optimal 1/N**.
- Kéo 4 thanh trượt: `Initial Shards` (`4..14`), `Vnodes / Shard` (`32..256`), `Hot Tenant Load %` (`20..88%`), `WAL Bandwidth` (`40..500 MB/s`) và chuyển giữa `SHA-256 (32b/64b)` và `FNV-1a (32b)`.
- Quan sát biểu đồ cột so sánh tải trước/sau và quy trình **5 pha SQL chuyển mạch không gián đoạn** kèm thời lượng từng bước.

### Tab 02 — WAL Raft & 2PC (`02 WAL & 2PC`)
- **Trái (WAL Raft):** Chọn 1 trong 5 chế độ `synchronous_commit` (`off`, `local`, `remote_write`, `on`, `remote_apply`), tinh chỉnh `Inter-AZ RTT` (`0.4..24.0 ms`), `NVMe WAL fsync` (`0.2..6.0 ms`), số nút standby (`1..5`) và số standby khỏe (`0..standbyCount`). Hạ số standby khỏe xuống thấp hơn quorum để quan sát cảnh báo **QUORUM DEGRADED** và mức phạt `P99 +250 ms`. Sao chép lệnh `ALTER SYSTEM` sinh tự động bên dưới.
- **Phải (2PC Contention):** Điều chỉnh `Cohort Shards (K)` (`1..12`), `Arrival TPS` (`200..12,000`), `Hot-Key Skew %` (`0..90%`) và tích chọn **Simulate Coordinator Crash** để thấy số giao dịch treo (`in-doubt pg_prepared_xacts`) và khuyến nghị kiến trúc (chuyển về single-shard co-location hoặc Outbox / Saga).

### Tab 03 — MVCC & XID (`03 MVCC & XID`)
- Thử nhanh 3 kịch bản: **Simulate XID Emergency** (`age = 1.92B`, `9,500 updates/s`), **Apply Optimal HOT Tuning** (`fillfactor = 80`, `scale_factor = 0.02`, `cost_limit = 2000`), hoặc **Default PG Config**.
- Điều chỉnh 9 tham số lưu trữ (Live Tuples, Updates/s, Deletes/s, Fillfactor, Scale Factor, Cost Limit, Current XID Age, XIDs/s, Horizon Hours) để theo dõi đường răng cưa bloat, thước đo XID `2^31` và khối lệnh `ALTER TABLE` + `VACUUM (FREEZE)` đề xuất.

### Tab 04 — SQL Planner (`04 Kế hoạch SQL`)
- Chuyển đổi 4 cấu hình mẫu (`Co-Located ~1.8ms`, `Scatter-Gather ~44ms`, `Parallel Co-Located`, `Reference Table Join`), hoặc tự chọn khóa phân mảnh bảng trái (`orders`) và bảng phải (`order_items`), bật/tắt `WHERE tenant_id = $1` và `Reference Table`.
- Đọc biểu đồ phân tách 4 thành phần độ trễ (`Planning`, `Network Shuffle`, `Shard Exec`, `Merge`) và cây kế hoạch `EXPLAIN (ANALYZE, BUFFERS, VERBOSE)`.

### Tab 05 — Citus DDL (`05 Xuất DDL`)
- Nhập `Target Schema` và `Distribution Column` (tự động lọc ký tự an toàn chống SQL injection), chuyển qua 4 thẻ mã nguồn (`Citus DDL`, `pg_partman DDL`, `Logical Split Runbook`, `XID Telemetry`).
- Sử dụng nút **Copy SQL**, **Download .SQL**, **Export Audit JSON**, hoặc **Print A4 Runbook** để xuất hồ sơ vận hành.

---

## 6. Phím Tắt & Chuyển Ngôn Ngữ / Keyboard Shortcuts

| Phím / Key | Chức Năng (VI) | Function (EN) |
| --- | --- | --- |
| `1` - `5` | Chuyển nhanh 5 mục trong Phòng phân tích sâu | Switch between the 5 Deep Workbench tabs |
| `Space` | Tạm dừng / Tiếp tục diễn hoạt vòng 3D | Play / Pause 3D Astrolabe animation |
| `R` | Đặt lại góc camera 3D về `Ring Hero` | Smoothly reset 3D camera to Ring Hero |
| `L` | Chuyển nhanh song ngữ `EN / VI` | Toggle English / Vietnamese locale |
| `?` | Mở / Đóng bảng chú giải phím tắt | Toggle keyboard shortcut legend |
| `Esc` | Đóng bảng phím tắt hoặc Hộp tài liệu Docs | Close Shortcut Popover or Docs Drawer |
