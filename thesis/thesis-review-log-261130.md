# Nhật ký rà soát báo cáo đồ án (30/11/2026)

Mục tiêu: quét văn phong giống AI, kiểm tra đúng đắn với main (a660e471), hoàn thiện báo cáo đến 07:00 30/11/2026.
Báo cáo: `thesis/`. Chỉ sửa các chương nguồn; `bao-cao-do-an-tot-nghiep.md` và
`D22_Nhom10_DoAnTotNghiep.docx` (trước 10/12/2026 tên `BCĐATN.docx`) được sinh lại sau mỗi vòng.

## Kế hoạch theo vòng

| Vòng | Phạm vi                                               | Trạng thái |
| ---- | ----------------------------------------------------- | ---------- |
| 1    | Quét sáo ngữ toàn báo cáo; Mở đầu; Kết luận; trích dẫn | Xong       |
| 2    | Chương 1                                              | Xong       |
| 3    | Chương 2, mục 2.1–2.4                                 | Xong       |
| 4    | Chương 2, mục 2.5–2.9                                 | Xong       |
| 5    | Chương 3, mục 3.1–3.4                                 | Xong       |
| 6    | Chương 3, mục 3.5–3.7                                 | Xong       |
| 7    | Chương 3, mục 3.8–3.11                                | Xong       |
| 8    | Chương 4                                              | Xong       |
| 9    | Phần đầu (lời cảm ơn, viết tắt) và tài liệu tham khảo | Xong       |
| 10   | Rà chéo giữa các chương, quét bản Word                | Xong       |
| 11+  | Rà văn phong lần hai; theo dõi main có commit mới    | Xong       |

## Vòng 1 (00:30)

- Quét sáo ngữ trên toàn báo cáo: rất ít. Sửa "cốt lõi" (mở đầu Chương 3) và câu mở bài chung chung "Rào cản ngôn
  ngữ vẫn là một trong những trở ngại lớn…" ở Mở đầu. Giữ "liền mạch" ở 3.4.2 vì là tên chỉ số đo.
- Gạch ngang dài: 9 chỗ ở Chương 3, 1 chỗ ở Chương 4; xử lý khi rà từng chương.
- Kết luận: các số 13,3 lần, ~0,2 s, 85 lượt, 3,3 s, 2,5 và 4,2 điểm, 6/4 lượt đồng thời khớp Chương 3 và 4.
- Mở đầu: "khoảng 25 bộ đo" khớp 24 thư mục trong `benchmarks/` trên main.
- Trích dẫn: 48 tài liệu, tất cả được trích (28–35 qua khoảng "[28]–[35]" ở mục 1.5), thứ tự xuất hiện đúng.
  Hình 25, bảng 39, đánh số liên tục, không trùng.

## Vòng 2 (00:35) — Chương 1

- Văn phong: bỏ câu khẳng định không có nguồn "Đây là công cụ phổ biến nhất cho hội thoại mặt đối mặt" (1.2.1).
- Đúng đắn: tên mô hình ở 1.3 (Zipformer-30M vi, Parakeet-TDT-0.6B-v2 en, Paraformer zh, Whisper base cho LID,
  Kokoro-82M cho en và zh) khớp `services/local-stt/README.md` và `services/local-tts/README.md` trên main.
- Cập nhật theo main: 1.4.1 và 1.4.3 nhắc thêm tiện ích và ứng dụng di động là client của WebSocket và SFU.
- Giữ nguyên mục 1.2 (khảo sát sản phẩm, tra cứu ngày 19/11) vì không có nguồn mới.

## Vòng 3 (00:40) — Chương 2, mục 2.1–2.4

- Văn phong: phần này viết theo dạng bảng và kịch bản, không có sáo ngữ cần sửa.
- Đúng đắn: danh sách module ở Bảng 2.8 khớp `apps/api/src/modules` (18 module); ngoại lệ 4b ở Bảng 2.6 (đã là thành
  viên thì báo thành công, giữ nguyên lời mời) khớp `team-invite-acceptance.service.ts`; cửa sổ 9 giây và ngưỡng
  15 ký tự ở 2.4.4 khớp `partial-transcript-scheduler.ts` và `turn-session.ts`.
- Cập nhật theo main: Bảng 2.8 ghi thêm đăng nhập tiện ích bằng mã dùng một lần; 2.4.5 ghi client gồm trình duyệt
  và ứng dụng di động (ứng dụng di động cũng mở nhánh dịch, xem `conference-cascade-leg-native.ts`).

## Vòng 4 (00:45) — Chương 2, mục 2.5–2.9

- Văn phong: không có sáo ngữ cần sửa; mô tả hình 2.7–2.9 giữ chữ "trình duyệt" cho khớp nhãn trong hình.
- Đúng đắn: schema Prisma không đổi kể từ 16/11, vẫn 27 model khớp 2.6 và 2.9; `User.locale` mặc định `en` khớp
  Bảng 2.9.
- Cập nhật theo main: sự kiện WebSocket chỉ đổi ở `server.error` (mã lỗi được liệt kê, client tự diễn đạt theo ngôn
  ngữ giao diện); thêm một đoạn sau Bảng 2.15.

## Vòng 5 (00:50) — Chương 3, mục 3.1–3.4

- Văn phong: "Kết quả đáng chú ý nhất" thành "Kết quả quan trọng nhất là thứ hạng của các mô hình bị đảo ngược".
  Các dấu "—" còn lại của chương là ô trống trong bảng, giữ nguyên.
- Đúng đắn: tính lại các phép trừ, tỷ lệ trong 3.2–3.4 (2,3 điểm; ~20 lần; 5,7 lần; 0,72 điểm; 134 lỗi; 3,2 lần) đều
  khớp số trong bảng. Bảng 3.1 khớp README hai sidecar (VieNeu v3 Turbo, Kokoro-82M, Dewpoint, CT-Transformer).
- Cập nhật theo main: 3.1.1 ghi client thu âm gồm trang web, tiện ích và ứng dụng di động.
- Ghi chú để người viết cân nhắc (không sửa vì là số đo): Bảng 3.8 ghi VieNeu streaming bị ngắt 20/164 luồng trong
  bộ đo, còn đoạn sau ghi đo lại trên sidecar thật "không luồng nào bị ngắt"; hai phép đo khác điều kiện, có thể
  thêm nửa câu giải thích nếu hội đồng hỏi.

## Vòng 6 (00:55) — Chương 3, mục 3.5–3.7

- Văn phong: "trải nghiệm liền mạch như Gemini Live" thành "trò chuyện được trôi chảy như với Gemini Live";
  bỏ cấu trúc "là một sự đánh đổi, không phải một chiến thắng tuyệt đối" ở sau Bảng 3.11.
- Đúng đắn: ngân sách độ trễ (150 + 90 + 553 + 340 = 1.133 ms), +350/+267 ms, lệch 133–253 ms, các tỷ lệ 13,3 /
  7,2 / 3,5 / 4,4 lần đều khớp số trong bảng. Ngưỡng khoá nhãn 1,3 s và 0,8 khớp `turn-tuning.ts`
  (`LID_LOCK_MIN_SPEECH_MS`, `LID_LOCK_CONFIDENCE`); cửa sổ tối thiểu 5 s khớp `services/local-stt/lid/model_decider.py`.

## Vòng 7 (01:00) — Chương 3, mục 3.8–3.11

- Văn phong: không có sáo ngữ cần sửa; danh sách năm bài học ở 3.10 có tham chiếu mục cụ thể nên giữ.
- Đúng đắn: 39,1% → 19,6% (3.9.3), giới hạn 6 lượt / 4 lượt cho họp (3.9.2) khớp Kết luận. Tham chiếu mục ở 3.10
  (3.2.1, 3.2.3, 3.3, 3.5.3, 3.5.4) trỏ đúng nội dung.
- Cập nhật theo main: Kết chương (3.11) nhắc thêm bước kiểm tra chặn tên riêng hoặc chữ số bịa ở chiều Anh → Việt,
  khớp đoạn mới ở 3.8.3.

## Vòng 8 (01:05) — Chương 4

- Văn phong: rà lại các đoạn viết mới (4.3.2, 4.4.2, 4.4.7, 4.4.9). Bỏ câu khẳng định quá rộng "API không cần thay đổi gì
  cho điện thoại" (API từng thêm cấu hình Google cho mobile), thay bằng câu nói rõ điện thoại đi qua luồng ở Chương 3.
- Cập nhật theo main: 4.5.3 thêm đoạn về `apps/mobile/src/design/style-gate.test.ts` (cấm mã màu viết tay, danh sách
  kiểu cũ đã rỗng, ngân sách một nút màu nhấn đếm xấp xỉ bằng đọc mã tĩnh).
- Giữ nguyên: Hình 4.11 và 4.14–4.17 vẫn chờ ảnh thật (TODO trong mã nguồn, không hiện trong Word).

## Vòng 9 (01:10) — Phần đầu và tài liệu tham khảo

- Lời cảm ơn: thống nhất "Khoa Công nghệ Thông tin 1" với trang bìa (trước ghi "I").
- Danh mục viết tắt: bỏ MV3 và UI (không xuất hiện trong thân báo cáo); thêm HTTP(S), NAT, ONNX, QR, RAM, TCP, UDP, VPS
  (đều xuất hiện mà chưa giải nghĩa). Giữ thứ tự chữ cái.
- Tài liệu tham khảo: 17 nguồn trực tuyến thiếu ngày truy cập, nay ghi "(truy cập 19/11/2026)" như các nguồn còn lại
  (theo ghi chú biên soạn của chính file).
- Để người viết cân nhắc: bảng 1.3 có Expo nhưng danh sách tài liệu không có tài liệu Expo; thêm vào sẽ phải đánh số lại
  từ [36], nên chưa làm. Lời cảm ơn nhắc "những người đã dùng thử sản phẩm" trong khi Bảng 4.5 ghi chưa tổ chức thử
  nghiệm người dùng; hai ý không mâu thuẫn (dùng thử không chính thức) nhưng hội đồng có thể hỏi.

## Vòng 10 (01:15) — Rà chéo

- Tham chiếu mục: 9 chỗ "mục X.Y(.Z)" đều trỏ tới tiêu đề có thật (103 tiêu đề). Hình và bảng đã kiểm ở vòng 1.
- Số liệu cũ (7.159, 16/11/2026, 271 test) chỉ còn trong câu so sánh có chủ đích ở 4.5.2.
- Kết luận, mục tiêu "dùng chung luồng dịch": thêm ý ứng dụng di động cũng dùng lại các package chung (khớp 4.4.9).
- Quét chữ trong `BCĐATN.docx`: không còn ký hiệu Markdown sót (`**`, `$`, `<br>`), không có ghi chú TODO lọt vào Word,
  không có ký tự lỗi mã hoá.

## Vòng 11 (01:20) — Văn phong lần hai

- Quét toàn bài theo câu (bỏ bảng, mã, chú thích): kiểu "Nhãn: tiết lộ" xuất hiện 23 lần, phần lớn là câu dẫn hợp lệ
  ("Phạm vi:", "Hai tập kiểm tra được dùng:"). Viết lại 5 chỗ mang dáng văn AI ở Chương 3: "Một hạn chế cần nêu:",
  "Kết luận:", "Nguyên nhân:", "Cách sửa:", "Bài học:" thành câu bình thường.
- Tách hai câu nối bằng nhiều dấu chấm phẩy ở Chương 2 (đoạn đăng nhập tiện ích ở 2.8 và đoạn mã lỗi sau Bảng 2.15).
- Từ cần để ý: "hoàn toàn" 5, "rõ rệt" 2, "thực sự" 3, "rất" 1; đều mang nghĩa cụ thể trong ngữ cảnh, giữ nguyên.

## Kết thúc vòng lặp (07:01, 30/11/2026)

Từ 01:30 đến 07:01, main không có commit mới sau a660e471 (8 lần kiểm tra), nên không sửa thêm. Các chương nguồn, bản ghép và BCĐATN.docx giữ ở trạng thái của vòng 11. Chưa commit hay push.

## Vòng 12 (19:53, 30/11/2026), theo yêu cầu người dùng xử lý ba điểm còn treo

- Bảng 3.8 và đoạn đo lại: không mâu thuẫn số liệu, là hai lần đo khác nhau (docs/development-journey.md: benchmark 20/164 luồng bị ngắt; đo sidecar qua HTTP 0/41 mỗi giọng). Viết rõ trong 3.4.2.
- Thêm tài liệu [36] Expo; đánh lại [36]–[48] thành [37]–[49]; Bảng 1.3 trích [28]–[36].
- Lời cảm ơn: bỏ 'dùng thử sản phẩm', giữ 'ghi âm hội thoại và góp ý', khớp với Bảng 4.5.
- Build lại BCĐATN.docx: 96 trang, 25/25 ảnh.

## Vòng 13 (20:11–21:30, 30/11/2026): nâng chương 2 từ 7,4 lên 8,6 điểm

- Sửa sai so với code: F02 không có đăng xuất mọi thiết bị; đăng nhập Google không tự liên kết tài khoản có mật khẩu (409); quản trị nhóm không đổi tên, không đổi vai trò; xem trước lời mời cần đăng nhập; 'session' trên giao thức là một lượt.
- Tác nhân 'Dịch vụ AI đám mây' thay 'Dịch vụ AI'; Hình 2.1–2.4 vẽ lại (Chủ phòng họp kế thừa Người tham gia họp, thêm Khách xem giới thiệu, quyền nhóm đúng).
- Thêm Bảng 2.8 (tiện ích Chrome), 2.9 (mua credit), 2.18 (quyền vai trò nhóm), 2.19 (ma trận truy vết); Hình 2.10 (trạng thái lượt dịch). Đánh lại Bảng 2.8–2.15 thành 2.10–2.17, Hình 2.10–2.11 thành 2.11–2.12.
- Bảng 2.3 có cách đo (MQM, WCAG 4,5:1), thêm tải đồng thời và riêng tư; Bảng 4.5 dòng chất lượng dịch đổi theo.
- Mục 2.6 giải thích ownerId không có khoá ngoại, translations dạng JSON, bảy nhóm bảng, danh sách cho phép thanh toán.
- Bảng 2.17 thêm chiều Server → Client của /ws/conference; mục 2.8 thêm phân quyền, giới hạn tần suất, token WebSocket qua Sec-WebSocket-Protocol, bản ghi âm trong bucket đọc công khai.
- Hình 2.5 thêm Google và SMTP; Hình 2.7 thêm bước cấp phép và server.session.ended. Build: 107 trang, 26/26 ảnh.

## Vòng 14 (20:50, 30/11/2026): chương 2 lên 8,7

- Bảng 2.10 thêm cột phụ thuộc trực tiếp, lấy từ imports của các module NestJS; nêu rõ không có vòng và translate không phụ thuộc thư viện ngữ cảnh.
- Bảng 2.14 đổi tên thành 'Các bảng của họp video' và ghi kiểu dữ liệu.
- Hình 2.11, 2.12 thêm nét đứt cho liên kết logic ownerId/userId (không khoá ngoại).
- Bảng 2.2 thêm cột phạm vi (trọng tâm / hỗ trợ) theo phần Mở đầu.
- Build: 107 trang, 26/26 ảnh. Chưa commit vòng này.

## Vòng 15 (21:00–21:40, 30/11/2026): kiểm thử trên production, sửa bảng kiểm chứng, bổ sung hình

- Đo hội thoại 10 phút trên production (Playwright, micro giả phát giọng tổng hợp tiếng Anh, tài khoản thử): 601 s, 103 lượt lưu, 0 server.error, 2 lần rớt WebSocket tự nối lại (7,0 s và 0,6 s), 3 lượt gửi lại đều có bản dịch; văn bản tạm trung vị 332 ms; chốt lượt tới âm thanh đầu tiên 1.466 ms p50.
- Kiểm tra giao diện: 90 lần tải trang công khai (3 ngôn ngữ, 2 chế độ, 3 độ rộng) và 30 lần tải màn hình ứng dụng, không cuộn ngang; axe-core 0 vi phạm tương phản trên 3.972 nút, 206 nút chưa xác định.
- Chạy lại 11 tệp test bảo mật/giới hạn tải của API: 119/119 đạt.
- Chương 4: thêm mục 4.5.5 Kiểm thử trên production; mục 4.5.6 và Bảng 4.5 đối chiếu đủ yêu cầu phi chức năng (7 đạt, 3 đạt một phần, 2 chưa kiểm chứng); Hình 4.4 thay bằng ảnh đang dịch thật; Hình 4.11 thay bằng ảnh khung dịch 0.6.1 từ bộ test e2e (ghi rõ dữ liệu mẫu).
- Chương 2: Hình 2.6, 2.8 vẽ lại (client web hoặc di động, nhánh lỗi room_not_found/room_ended/sfu_unavailable, mã đóng 4000/4001); Bảng 2.17 thêm server.transcript.delta (sự kiện web thật sự nhận).
- Build: 111 trang, 26/26 ảnh. Còn TODO ảnh di động 4.14–4.17.

## Vòng 16 (21:50, 30/11/2026): rà soát số liệu và bằng chứng toàn báo cáo

- Rút 687 con số từ Mở đầu đến Kết luận và tìm trong docs/, benchmarks/, services/, apps/, packages/: 681 có trong nguồn; 6 còn lại đã kiểm tay (Whisper 680.000 giờ từ bài báo [10]; Zipformer 70k giờ, LID 99,6/70,7 có trong nguồn dưới dạng khác; 17,9 s là số đo hôm nay).
- Kiểm tra cùng-xuất-hiện trên 178 dòng có từ hai số: 160 đạt; 18 dòng còn lại kiểm tay, đều có nguồn (số đo 30/11, số suy ra như 77,8 = 100 − 22,2 và 18/76 = 23,7%, hoặc dòng gộp nhiều nguồn).
- Bảng 4.4 khớp từng dòng với log CI 46274582046 (a660e471, 13/13 job): tổng 8.215 đạt, 28 bỏ qua.
- Sửa mục 1.2.7: các nhóm người dùng là giả định thiết kế, không có khảo sát người dùng; bỏ con số '2 đến 6 người' không có nguồn.
- Chép kịch bản và kết quả thô kiểm thử 30/11 vào bang-chung/kiem-thu-production-261130/ (không chứa thông tin đăng nhập).
- Kết luận: thêm hai hạn chế có bằng chứng (rớt kết nối trong lần đo 10 phút; bucket bản ghi âm đọc công khai).
- Build: 112 trang, 26/26 ảnh.

## Vòng 17 (23:15–23:40, 30/11/2026): thực hiện kế hoạch hoàn thiện (phần B và C)

- B1: danh mục viết tắt thêm 15 mục (BLEU, COMET, CRX, IDOR, IP, ITU-T, JSON, RMS, SHA, SMTP, SRT, TDNN, URL, WAV, WCAG), xếp theo chữ cái, tổng 61.
- B3: Kết luận tách mục tiêu hai chiều thành nhận diện ngôn ngữ (đạt) và gán người nói (đạt một phần, dẫn Bảng 3.14 và mục 4.5.5).
- B4: 49/49 tài liệu được trích (kể cả khoảng [a]–[b]), thứ tự lần đầu 1 → 49.
- B5: tách câu dài ở đoạn Hình 2.8; 'liền mạch' ở chương 3 là thuật ngữ, giữ.
- B2: đối chiếu mục 4.4.1–4.4.8 với production (23 ảnh, lưu ở bang-chung/doi-chieu-giao-dien-261130/, bỏ ảnh có email): sửa thanh bên (thêm Tiện ích trình duyệt), thanh dưới (trạng thái, ô ngữ cảnh AI), mục Cài đặt (thẻ Điểm và gói, giá gói); thay Hình 4.3, 4.7, 4.13. Sảnh chờ, phòng họp, kết thúc họp (4.8–4.10) chưa đối chiếu vì phải tạo phòng.
- B6/C: build 113 trang, 26/26 ảnh, PDF xuất được; trong docx không còn 'TODO', không bảng nào rộng quá vùng chữ, không ảnh phóng to, không tiêu đề treo cuối trang.
- Còn lại cho nhóm: ảnh di động 4.14–4.17, bảng phân công, số liệu bối cảnh (tuỳ chọn), lời cảm ơn và ngày, trang bìa, đổi mật khẩu tài khoản test.

## Vòng 18 (01/12/2026): ảnh di động và số liệu bối cảnh

- Chèn Hình 4.14–4.17 (ảnh iPhone của nhóm: trang chủ, dịch hai chiều, thư viện, phòng họp); cắt thanh trạng thái, làm mờ mã cuộc họp; sửa 'ba lối vào' thành bốn theo ảnh (trang chủ có thêm Thư viện; ba hội thoại gần đây khớp RECENT = 3 trong apps/mobile/app/(app)/home.tsx).
- Mục 1.2.7: thêm số liệu bối cảnh có nguồn chính thức, đọc trực tiếp trên nguồn: 21,2 triệu lượt khách quốc tế năm 2025, tăng trên 20% (Bộ VHTTDL 08/01/2026, dẫn Cục Thống kê) [6]; EF EPI 2026: Việt Nam hạng 62, 489 điểm, nhóm thấp, nghe 440 điểm nhóm rất thấp [7]. Ghi rõ giới hạn mẫu của EF EPI. Tài liệu cũ [6]–[49] đánh lại thành [8]–[51]. Lưu tờ số liệu EF vào bang-chung/so-lieu-boi-canh/.
- Build: 119 trang, 30/30 ảnh; docx không còn TODO, không bảng tràn, không tiêu đề treo.
- Còn lại cho nhóm: bảng phân công (00b), lời cảm ơn và ngày, trang bìa; Hình 4.11 trên Meet thật là tuỳ chọn.

## Vòng 19 (01/12/2026, 00:30): rà soát tổng thể lần cuối

- Số liệu: chạy lại number-audit và cooccur-audit; các số chưa khớp tự động đều là số đã kiểm tay trước đó. Trích dẫn 51/51, thứ tự đúng.
- Nhất quán giữa chương: 8.215 test, 27 bảng, 13 job, 0.6.1, 6 lượt đồng thời đều thống nhất; không còn tên tác nhân cũ.
- Đối chiếu code: 27 tên sự kiện, 46 endpoint và 4 tên tệp được nhắc đều có trong code (3 đường dẫn còn lại là trang web hoặc Swagger).
- Sửa: 39/73 hình và bảng chưa được dẫn trong văn bản; thêm câu dẫn cho cả 39, giờ 73/73.
- Build: 119 trang, 30/30 ảnh; docx không TODO, không bảng tràn, không tiêu đề treo.

## Vòng 20 (01/12/2026, 00:36–01:30): vòng lặp rà soát toàn báo cáo tới 9/10

- Đọc toàn văn Mở đầu, chương 1, chương 3; đối chiếu lại chương 2 với route thật.
- Sửa sai sự thật: Zoom đã có dịch giọng nói (Voice Translator, blog Zoom 22/07/2026, chưa có tiếng Việt) - sửa mục 1.2.4 và Bảng 1.1, thêm tài liệu [6], đánh lại [6]–[51] thành [7]–[52]. Không có chức năng xoá phòng họp (DELETE /conference/:id kết thúc phòng) - sửa Bảng 2.1, mục 2.2.3, Bảng 2.16, vẽ lại Hình 2.3.
- Sửa khẳng định quá mức: 'tăng quyền riêng tư' ở 1.2.6 thành 'giọng nói không gửi tới nhà cung cấp AI bên ngoài'; dòng 'Nhận dạng chạy cục bộ' của Bảng 1.1 thành 'Tự triển khai trên máy chủ riêng'; Bảng 1.1 ghi mốc tháng 11/2026; đóng góp 4 ghi rõ 42/42.
- Nhất quán: Bố cục ở Mở đầu khớp nội dung mới; '3.11 Kết chương' thành 'Kết luận'; 3.5.4 dẫn chéo số đo 332 ms; Bảng 1.3 thêm node:test, pytest; Bảng 2.16 thêm cột quyền truy cập.
- Điểm: vòng 1 8,98; vòng 2 khoảng 9,1. Build 119 trang, 30/30 ảnh, 52/52 trích dẫn, 73/73 hình và bảng được dẫn.

## Vòng 21 (01/12/2026): nén báo cáo theo yêu cầu (chương 1–4 khoảng 70 trang, phần còn lại tối đa 15)

- Cách làm (người dùng chọn): thu nhỏ hình và cắt chữ, giữ mọi con số và kết luận.
- Hình: sơ đồ cao tối đa 13 cm, ảnh chụp rộng tối đa 12 cm. Hình 4.14–4.17 đặt hai ảnh một hàng.
- Chương 2:
  - Kịch bản 2.3: ba use case giữ bảng đầy đủ (Bảng 2.4–2.6). Đăng nhập, mời thành viên, mua credit gộp thành Bảng 2.7, giữ đủ mã lỗi.
  - Ba bảng User/Conversation/ConversationTurn gộp thành Bảng 2.9.
  - Bỏ bảng quyền theo vai trò; quyền xem email và rời nhóm chuyển vào mục 2.2.4.
  - Bảng đánh lại thành 2.1–2.14; cột kịch bản của ma trận truy vết sửa theo.
  - Văn bản 2.1–2.9 viết gọn.
- Chương 4: gộp mục giao diện từ 9 xuống 7 mục con. Lệnh cài đặt chuyển thành một đoạn văn. Mục 4.5.3–4.5.5 viết gọn.
- Chương 1:
  - Gộp thiết bị phiên dịch cầm tay vào 1.2.1. Mục 1.2.6–1.2.7 thành 1.2.5–1.2.6 (không có tham chiếu chéo).
  - Ba yếu tố và các thách thức chuyển từ danh sách thành đoạn văn.
- Chương 3: năm bài học thành một đoạn văn; kết luận chương viết gọn.
- Mở đầu và Kết luận viết lại gọn, giữ mọi số liệu. Thêm vào Mở đầu tiêu chí thử nghiệm người dùng (nguồn: docs/project-overview-pdr.md), vì Bảng 4.5 dẫn tới tiêu chí này mà Mở đầu chưa từng nêu.
- Danh mục viết tắt: bỏ 20 mục chỉ dùng một lần hoặc không dùng (SRT); các từ đó được giải nghĩa ngay tại chỗ dùng (TDNN, NAT, ICE, UDP, RTT, CRX, IDOR, PKCE).
- Phần đầu:
  - Các danh mục chạy liền nhau, không sang trang.
  - Mục lục và danh mục dùng chữ 12 pt, giãn dòng đúng 14 pt.
  - Bảng viết tắt dùng ô sát dòng (kiểu "O bang gon").
  - Tài liệu tham khảo giãn dòng đơn.
- Kiểm tra:
  - Script so số giữa HEAD và bản mới: chỉ mất số bảng và số mục do đánh lại, cùng phân tách 2.936/1.036 nút chữ của axe (đã khôi phục).
  - Trích dẫn 52/52, đúng thứ tự.
  - 68/68 hình và bảng được dẫn. Bảng 2.4–2.6 mất câu dẫn khi rút gọn, đã thêm lại.
- Build: 85 trang (trước 107), 30/30 ảnh.
  - Phần đầu 8, Mở đầu 2, chương 1–4 là 9 + 26 + 18 + 17 = 70, Kết luận 2, Tài liệu tham khảo 3.
  - Docx: không TODO, không bảng tràn, không tiêu đề treo, không ảnh phóng to.

## Vòng 22 (02–03/12/2026): sơ đồ đọc được khi in, cập nhật theo main df603891

- Sơ đồ: chữ in ra trước đây 2,8–6,6 pt (Hình 2.7 khoảng 2,8 pt), nay 7,4–10 pt.
  - Bộ chuyển đổi cho sơ đồ cao tối đa 23 cm. Cắt lề trắng mọi PNG.
  - Mermaid: bỏ hàng tác nhân lặp, bỏ đánh số tự động (đè nhãn), thay Note bằng thông điệp. Chữ ER 21 px.
  - Use case: chữ 19 px.
  - Vẽ tay SVG cho Hình 2.5 và 2.6 (Mermaid không giữ được bố cục hẹp).
  - Rút gọn Hình 2.7 còn 4 cột.
  - Tách lược đồ dữ liệu thành Hình 2.11–2.13.
  - Khoảng đệm 5 pt sau mỗi bảng.
- Bảng: render từng trang chương 2 và kiểm bằng mắt. Chữ 12 pt, tiêu đề lặp khi sang trang, không bảng nào vỡ.
- Cập nhật theo main (238 commit sau a660e471):
  - API tách 5 service trên k3s hai node (OCI A1 và desktop), mỗi service một schema. Hình 2.5 vẽ lại; Bảng 2.8 thành bảng service; mục 2.6; Bảng 2.14.
  - Token truy cập EdDSA. Dùng lại refresh token thì token truy cập cấp trước đó mất hiệu lực. Mã đăng nhập tiện ích cần đăng nhập trong 10 phút. Có API nội bộ.
  - Mục 4.1.2: Bảng 4.2 thành hai node. Mục 4.2 và 4.3 viết lại (deploy-k8s, sao lưu 6 giờ giữ 56, giữ triển khai khi hoàn tác).
  - Kết quả đo khi tách service: ABBA 2.410/4.367 so với 2.522/5.293 ms; mạng +35 ms; các bài diễn tập. Nêu rõ đợt đo 30/11 chạy trên bản nguyên khối.
  - Dịch máy: Command Code `deepseek-v4-flash-fast`, DeepSeek dự phòng; COMET −0,0015, token đầu 0,41 s so với 0,61 s; Gemini đã gỡ.
  - Tiện ích 0.7.1: chọn ngôn ngữ theo người nói, gợi ý sai cặp. Hình 4.11 chụp lại từ e2e bản 0.7.1.
  - Bảng 4.4 theo CI 46696674932: 8.775 đạt, 28 bỏ qua, 14 job.
  - Kết luận: hạn chế phụ thuộc hai nơi chạy.
- Kiểm tra:
  - Trích dẫn 52/52, đúng thứ tự.
  - Đủ 31 hình, 38 bảng; cả 69 hình và bảng đều được dẫn trong văn bản.
  - 31/31 ảnh nhúng; không TODO.
- Trang: 93.
  - Phần đầu 8, Mở đầu 2, Kết luận 2, Tài liệu tham khảo 3 (= 15).
  - Chương 1–4 là 9 + 31 + 19 + 19 = 78, vượt mức khoảng 70 vì sơ đồ to hơn và nội dung mới.

## Vòng 23 (03/12/2026): đối chiếu với sơ đồ kiến trúc của nhóm

- Đối chiếu báo cáo với ảnh "Chatofy: kiến trúc hiện tại" (`docs/architecture/microservices-defence-diagram.html`).
  - Không có chỗ sai: hai node, năm service, bốn schema, REST nội bộ, hai Redis stream, +35 ms, dịch vụ ngoài đều khớp.
- Hình 2.5 vẽ lại, thêm:
  - Traefik chuyển `/translate`, `/ws/translate` sang realtime-translate qua Tailscale.
  - REST nội bộ tới identity và billing.
  - Event stream giữa realtime-translate và Redis.
  - Chú thích taint trên máy tại chỗ, và chú giải ba loại đường.
- Mục 4.1.2 thêm hai câu:
  - Taint `site=onprem:NoSchedule` (nguồn: `deploy/helm/chatofy-service/values.yaml`).
  - Tổng giới hạn bộ nhớ khoảng 4 GiB và phương án hạ xuống 2 OCPU / 12 GB (nguồn: `docs/architecture/microservices-and-k3s.md`).
- Kiểm tra: trích dẫn 52/52, 69/69 hình và bảng được dẫn, 31/31 ảnh nhúng. Tổng 93 trang, số trang từng chương không đổi.

## Vòng 24 (03/12/2026): trình bày theo phụ lục QĐ 4228/QĐ-HV (30/11/2026)

- Nhóm quyết định:
  - Giữ tài liệu tham khảo theo IEEE.
  - Giữ hai trang nhận xét.
  - Lời cam đoan theo Mẫu 5.
  - Trang phân công chỉ kẻ bảng trống.
  - Chân trang ghi hai tên và lớp D22CNPM02.
- Định dạng:
  - Giãn dòng 1,2, cách đoạn 3 pt.
  - Đầu/chân trang cách mép 1,0 cm.
- Đánh số trang:
  - Bìa, phân công, cam đoan không đánh số.
  - Từ Lời cảm ơn đến Danh mục các hình vẽ: số La Mã (i–viii).
  - Từ Mở đầu: số 1, 2, 3...
  - Mỗi phần cấp 1 là một section.
- Đầu trang: trái "Đồ án tốt nghiệp Đại học", phải tên chương. Chân trang: trái tên sinh viên và lớp, phải số trang.
- Phần đầu:
  - Thứ tự: bìa, phân công (Mẫu 3), cam đoan (Mẫu 5), cảm ơn (Mẫu 6), nhận xét, mục lục, ký hiệu, bảng, hình.
  - Đổi tên các trang danh mục và "KẾT LUẬN, KIẾN NGHỊ".
  - Mục lục liệt kê Lời cảm ơn và Mục lục; cấp 1–2 in đậm, cấp 2 in hoa.
- Bìa theo Mẫu 2 (`cong-cu/sua-trang-bia-theo-mau-2.ps1`).
- Thêm số công thức (1.1), (1.2) sát lề phải.
- Thêm 67 dòng "Nguồn:" dưới hình và bảng: sơ đồ và bảng thiết kế do nhóm thực hiện; số đo là kết quả của nhóm; Bảng 1.1 và 1.3 dẫn tài liệu; Bảng 4.4 dẫn lần chạy CI.
- Sửa ngắt section để không sinh trang trắng (nối dấu ngắt vào cuối đoạn trước).
- Kiểm tra:
  - Trích dẫn 52/52, đúng thứ tự.
  - 69/69 hình và bảng được dẫn; 31/31 ảnh nhúng.
  - Không TODO, không trang trắng.
- Trang: 88.
  - Phần đầu 10, Mở đầu 2, Kết luận 2, Tài liệu tham khảo 3.
  - Chương 1–4 là 8 + 30 + 16 + 17 = 71.

## Vòng 25 (03/12/2026): đối chiếu Hình 4.8–4.11 với mã nguồn main df603891

- Hình 4.8, 4.9 (19/11, bản cục bộ):
  - Mã giao diện phòng họp không đổi từ 19/11, nhưng câu chữ tiếng Việt đã sửa ngày 27/11 (0e4b6786): "Rời phòng" thành "Rời họp", "Trò chuyện" thành "Tin nhắn", "Sẵn sàng tham gia?" thành "Sẵn sàng vào họp?", "Giọng dịch" thành "Giọng đọc bản dịch".
  - Mục 4.4 ghi rõ ảnh mang nhãn cũ, bố cục không đổi.
- Hình 4.10 (28/11, production): khớp nhãn hiện tại.
- Mục 4.4.4 sửa câu sai: câu cũ nói "khi chủ phòng kết thúc họp, mọi người được chuyển tới màn hình kết thúc", nhưng web và di động không có nút kết thúc phòng (chỉ API `DELETE /conference/:id`). Nút Rời họp đưa người bấm tới màn hình kết thúc (`handleLeaveCall`). Thêm mô tả thanh trên, thanh dưới và menu âm thanh/phụ đề theo `control-bar.tsx`, `listening-menu.tsx`.
- Hình 4.11 (tiện ích 0.7.1): khớp mã. Đã đối chiếu:
  - Ngưỡng gợi ý đổi ngôn ngữ: 3 lượt, mỗi lượt từ 2 giây, độ tin cậy từ 0,9 (`language-mismatch-watch.ts`, `turn-tuning.ts`).
  - Công tắc dịch lời mình tắt mặc định (`settings.ts`).
  - Viên thu gọn nhấp nháy khi thu; khung kéo được và đổi cỡ được.
- Ghi chú ẩn cuối chương 4 viết lại theo nguồn gốc ảnh hiện tại.
- Build: 88 trang, không TODO; trích dẫn 52/52, 69/69 hình và bảng được dẫn. Xuất PDF lỗi (tệp PDF cũ bị khoá), docx đã lưu.
- Còn để ngỏ: chụp lại 4.8 và 4.9 trên bản hiện tại (cần tài khoản để tạo phòng). Chương 2 coi "kết thúc phòng" là chức năng của chủ phòng; đúng ở mức API.
- Bổ sung (03–04/12/2026):
  - Chụp lại Hình 4.8, 4.9 trên production: camera giả, micro im lặng nên không tốn credit, mã cuộc họp làm mờ. Script lưu ở `bang-chung/doi-chieu-giao-dien-261203/`; mật khẩu chỉ truyền qua biến môi trường.
  - Bỏ câu giải thích nhãn cũ ở mục 4.4.
  - Thêm TODO ẩn ở mục 2.2 chương 2: giao diện cần nút kết thúc phòng cho chủ phòng.
- Build: 88 trang, 52/52 trích dẫn, 69/69 hình và bảng được dẫn. Đã kiểm trang 63–64 bằng ảnh render.
- Bổ sung (04/12/2026): chụp lại Hình 4.1 và 4.12 trên production.
  - Ảnh cũ chụp 19/11, trước đợt sửa câu chữ 27/11. Hình 4.12 có mục "Thanh toán" và dòng "120 credit", lệch với văn bản; Hình 4.1 còn tiêu đề cũ.
  - Hình 4.12 nay chụp mục Chung để không lộ email; chú thích đổi theo, thêm một câu mô tả mục Chung theo ảnh.
  - Ảnh chụp ngày 28–30/11 vẫn khớp: sau 30/11 câu chữ web chỉ bị xoá các khoá không dùng.
  - Build: 88 trang, 52/52 trích dẫn, 69/69 hình và bảng được dẫn; trang 66 kiểm bằng ảnh render.

## Vòng 26 (06/12/2026): xử lý kết quả rà soát độc lập, bổ sung microservice, cập nhật theo main 7fc3dbaa

- Git: merge origin/main (7fc3dbaa, 30 commit, gần như toàn bộ là đợt đồng bộ giao diện ứng dụng di động với web ngày 05/12).
- Microservice:
  - Chương 1 thêm mục 1.5 (nguyên khối và microservice, mỗi service một cơ sở dữ liệu, giao tiếp đồng bộ và bất đồng bộ, container, Kubernetes, k3s, Helm, WireGuard). Mục 1.5–1.6 cũ thành 1.6–1.7.
  - Thêm 8 tài liệu [31]–[38] và Command Code [48]; tài liệu cũ [31]–[39] thành [39]–[47], [40]–[52] thành [49]–[61]. Tổng 61, thứ tự lần đầu đúng.
  - Mục 2.4.3 viết lại thành "Kiến trúc microservice của API": ranh giới theo dữ liệu, tổ chức mã, Bảng 2.9 (giao tiếp giữa service, theo `internal-route-allowlist.ts` và `service-events.ts`), Bảng 2.10 (ảnh hưởng khi sự cố, theo docs/system-architecture.md). Bảng 2.9–2.14 cũ thành 2.11–2.16.
  - Mở đầu (đối tượng nghiên cứu), kết luận Chương 1, 2 và Kết luận chung nhắc kiến trúc microservice. Thêm VPN vào danh mục viết tắt.
- Chống chèn lệnh: chạy bộ đo trên mô hình chính Command Code `deepseek-v4-flash-fast` (71 trường hợp × 3): 201/213 đạt, 5 lỗi nhà cung cấp, 5 bị chấm làm theo (4 lần lược bỏ câu lệnh, 1 lần dịch đủ ý nhưng thiếu từ khoá), 2 đối chứng viết số thành chữ. Viết lại mục 3.8.4, Bảng 3.16 ghi rõ là đo thời Gemini; thêm một hạn chế ở Kết luận. Kết quả thô ở `bang-chung/kiem-thu-chen-lenh-261206/`.
- Mục 4.5.5: giải thích số 2.410/4.367 ms (đo ở client từ lệnh chốt lượt, gộp hai chiều, chỉ để so hai bản); thay "nguyên nhân chưa xác định" của lỗi 503 bằng nguyên nhân đã đo (mất gói DNS ~1,5%, musl gửi lại sau 2,5 s > 1,5 s) và bản sửa thử lại một lần (eddf828a).
- Mục 4.4.7: ứng dụng di động nay có nghe lại bản ghi âm, xuất bản chép lời, mã QR trong phòng; còn thiếu chọn micro và nút kết thúc phòng. Hình 4.15–4.17 chụp trước đợt đồng bộ 05/12, đã ghi chú và thêm TODO chụp lại.
- Lỗi nhỏ: Bảng 4.3 đủ 14 job; 10/4,25 "CPU logic" thay "nhân"; Kết luận 0,4–0,5 s tới token đầu; Bảng 3.1 VieNeu v3 Turbo; giải thích bootstrap 13,7/−0,3 ở 3.2.3; yêu cầu Ổn định ở Bảng 2.3 và dòng tương ứng Bảng 4.5; Bảng 2.1 chỉ chủ nhóm đổi vai trò; Bảng 2.1 ghi kết thúc phòng ở mức API; tiêu đề in đậm ở 4.5.5; dấu phẩy Lời cam đoan; ghi chú Gemini ở đoạn hạn mức 3.5.2.
- Kiểm tra: 61/61 trích dẫn đúng thứ tự; 40 bảng, 31 hình, đánh số liên tục, đều được dẫn; mọi "mục X.Y" trỏ tới tiêu đề có thật. Build: 93 trang, 31/31 ảnh, không TODO, không ký hiệu Markdown sót. Chưa commit.

## Vòng 27 (08/12/2026): xử lý bản rà soát 261207-1518, cập nhật theo main f1ac542f

- Git: merge origin/main (f1ac542f, 16 commit: đệm phát 500 ms trong họp, luồng VieNeu, CPU local-stt/local-tts 8250m/6000m, khuếch đại micro di động, ô ngữ cảnh AI trên thanh dưới).
- Đối chiếu từng mục của bản rà soát với code main. Đúng: mọi lỗi nặng và vừa. Hai chỗ review cần chỉnh: máy tại chỗ giữ lại 1,5 CPU (system-reserved 1 + kube-reserved 0,5), không phải 1; URL tài liệu [4] viết hoa "Meet" là đúng (trả 200, bản viết thường trả 404) nên giữ nguyên.
- Câu hỏi mở 3a (Bảng 2.4): code không có ngưỡng 1,5 s; lượt có độ tin cậy dưới 0,6 lấy ngôn ngữ lượt trước, rồi ngôn ngữ nguồn (`turn-language-decision.ts`, `LID_UNCERTAIN_BELOW`). Đã sửa.
- Quyết định của nhóm: giữ "credit" kèm một câu ghi chú "điểm" ở Bảng 2.3; Hình 2.9 rút gọn theo lineage; Bảng 1.1 thêm ghi chú về Microsoft Translator; Kokoro-82M thêm vào Bảng 1.3 (không đánh số lại).
- Chương 2: sự kiện `display` là trường của `.final`; refresh token theo dòng dõi (văn bản 2.5, 2.8, Hình 2.9); quyền biên bản họp; Hình 2.8 bỏ `GET /conference/:id`, thêm lifeline người tham gia khác; Hình 2.10 thêm "Không có tiếng nói" và "Bị đóng"; trần lượt 3/3/6; cascade/SetNull; Bảng 2.13 theo bảy nhóm; service conference và realtime-translate ở 2.4.5 và Hình 2.6; Hình 2.1 Chủ nhóm / Quản trị nhóm ⊂ Thành viên nhóm; "giọng đọc bản dịch"; "kiểm tra chữ ký"; Bảng 2.15 thêm `server.language.mismatch`; Bảng 2.16 F06/F09/F10/F17.
- Chương 1: ba họ giải mã; ghi chú Bảng 1.1; RMS, STUN, TURN giải nghĩa tại chỗ; Bảng 1.3 (Tổ chức mã nguồn, Redis Streams, Kokoro, mô hình hậu biên tập GPT-5.6 Sol và biên bản Gemini 3.7 Flash theo `register-default-providers.ts`, cột kiểm thử); thống nhất "K3s".
- Chương 3: 284/327 ms; lỗi COVID do điểm cắt 8 s; mô hình hậu biên tập; tập phân bổ lỗi là tập khác; 0/112 trong 5/6 lần chạy; đệm phát 500 ms (+0,44 s, 1/20 lượt hụt); VieNeu 2 luồng; khuếch đại +14 dB; mục tiêu Bảng 3.10 ở 3.11; 3,3 s tính từ đầu đoạn phát lại (3,2 s từ lúc bắt đầu nói).
- Chương 4: CPU 8,25/6 và bộ nhớ 5/4 GiB; Bảng 4.3 10 workspace; ghi chú ô ngữ cảnh AI khác Hình 4.3, 4.4; khuếch đại micro di động; 112/112 trong 5/6 lần chạy.
- Phần đầu, Mở đầu, Kết luận, TLTK: viết tắt CI, DNS, OCI, OCPU, UDP; JSON; thang điểm hợp tác; mục tiêu cuối; Bố cục nhắc Kết luận; Kết luận ghi chiều và ngày đo, độ chính xác 0,921 và 7/8, "khoá đối tượng"; _et al._ và nháy thẳng.
- Không sửa: dòng "Khoá" trên bìa (script Mẫu 2 cố ý bỏ, cần đối chiếu mẫu giấy); câu "tập thể giáo viên hướng dẫn" (Mẫu 5); Tailscale chưa có tài liệu (thêm sẽ phải đánh số lại [39]–[61]).
- Còn để ngỏ: chụp lại Hình 4.3, 4.4 trên production (cần tài khoản); Hình 4.15–4.17 như trước.
- Kiểm tra: 61/61 trích dẫn đúng thứ tự; 69 hình và bảng đều được dẫn (5 qua khoảng số); mọi "mục X.Y" có thật. Build: 95 trang, 31/31 ảnh, không TODO, không ký hiệu Markdown sót. Chưa commit.
- Rà lại lần 2 (08/12/2026), chỉ tìm lỗi nặng và vừa: đối chiếu Bảng 2.14 với mọi route trong controller, các hằng số của mục 2.4.4 (300 ms, 9 s, 15/7 ký tự, 8 s), credit (120 miễn phí, hệ số 1/2), CI và triển khai (`deploy-k8s.yml`, `rollback-service.sh`), nút kết thúc phòng (vẫn chưa có ở client). Không thấy lỗi nặng. Hai lỗi vừa mới, đã sửa:
  - Bộ đo chống chèn lệnh chỉ chạy trên bước dịch nháp; bước hậu biên tập (`gpt-5.6-sol`) chưa được đo dù có thể thay bản nháp. Ghi rõ ở 3.8.4 và Kết luận.
  - Độ trễ họp video 1,38–1,43 s đo trước đệm phát 500 ms và chưa đo lại; thêm vào Bảng 4.5 và Kết luận.
  - Build: 95 trang.

## Vòng 28 (10/12/2026): xử lý bản review chi tiết 261208-1837

- Năm lỗi nặng, đều về cách trình bày số đo:
  - Độ trễ production 1,54/2,16 s ghi rõ là số phía máy chủ, tính từ lệnh chốt lượt; quy đổi theo định nghĩa (cộng 500 ms chờ im lặng và mạng) ra khoảng 2,1/2,8 s, nên mục tiêu 2 giây chưa đạt trên production. Thêm tỷ lệ dùng lại khoảng 30% và lần đo lặp 01/12 (`mono-ab-1`, `mono-ab-2`, số tính lại bằng `analyze-latency.mjs`).
  - 907 ms kèm điều kiện đo (giọng VieNeu tổng hợp, Việt → Anh, Gemini, một phiên) ở tiêu đề Bảng 3.10, Mở đầu, 3.11 và Kết luận.
  - Bảng 3.12 thay bằng bảng so năm phương án trên 8.126 lượt hội thoại, kèm cột bản được chọn; số FLEURS sơ bộ chỉ còn một câu.
  - Mức 23,7% → 1,3% tách hai bước (hậu biên tập 9,2%, ngữ cảnh 1,3%), ghi mô hình `deepseek-v4-pro` và thêm lần đo lặp trên `gpt-5.6-sol` ngày 08/11.
  - Bỏ "cùng độ chính xác" của phép so cục bộ và đám mây; dẫn WER 22,3% của Bảng 3.4.
- Lỗi vừa: tên giám khảo `claude-opus-5-5`; ngưỡng 70% ban đầu do người chấm; Bảng 3.9 đủ sáu câu; ngân sách độ trễ là dự tính; Bảng 3.10 ghi cỡ mẫu từng cột; ba cách đo chỉ độc lập phía client; LID trên production n = 181 và phiên ghép; gán người nói trên production chủ yếu một người nói; ITN có tập giữ lại 59/59; Dewpoint F1 0,62; tiếng Trung nêu số có sẵn và hạn chế; họp video ghi rõ môi trường phát triển và cỡ mẫu hai hội thoại; Kết luận thêm bốn hạn chế, tiện ích chưa đo trên cuộc gọi thật, tái lập "đạt một phần"; câu "không gửi giọng nói ra ngoài" thu hẹp; Bảng 1.1 nguồn [4]–[6], ô tự triển khai "phần tiếng nói"; Microsoft Translator sửa theo [3]; Meet theo [4]; Gemini Live không nhận tiếng Trung ghi thời điểm; khuếch đại +20 dB do âm dư của bản dịch; lượt không có tiếng nói kết thúc bằng `session.ended` (`no_speech`).
- Lỗi nhẹ: RMS, Bảng 1.3 (gói vieneu), ngày khuếch đại 06/12, 35 ngôn ngữ của Zoom, "đi trước vị trí đang phát", 3,2 s p95 của LID, ghi chú Hình 4.5/4.6/4.10 và biên bản họp thử, Hình 3.1 ghi "client", TLTK [1], [2], [5], [10], [11], [18], [42], [46], [48], [53], [54], [58], [60].
- Hình: 2.10 dựng lại với chữ 30 px và nhãn gọn (in ra khoảng 7,9 pt, trước 5,5 pt); 2.1–2.4 nhãn «include»/«extend» cùng cỡ chữ use case; 3.1 dựng lại. Dựng trên Linux bằng mermaid-cli 11 và Chromium; máy không có Times New Roman nên dùng Liberation Serif (cùng kích thước).
- Bố cục: ô bảng giãn dòng đơn, cách đoạn 1 pt; TLTK cách đoạn 1 pt; Hình 4.14–4.17 một hàng; mục 4.6 rút gọn. Phần chữ thêm vào bù hết phần tiết kiệm: ước lượng bằng LibreOffice, chương 1–4 không đổi số trang.
- Chưa làm: mục nghiên cứu liên quan (cần thêm tài liệu và đánh số lại); nguồn ViYT-Diar; người nói trong bản ghi production và sự đồng ý; URL thay cho [58].
- Chưa dựng lại BCĐATN.docx: script Word chỉ chạy trên Windows.

## Vòng 29 (13/12/2026): sắp xếp lại cấu trúc theo góp ý GVHD

- Góp ý: Chương 1 bỏ chữ "tổng quan", tổ chức lại; cơ sở lý thuyết giới thiệu công nghệ và có phần khảo sát sản phẩm;
  microservice và truyền thông thời gian thực đưa vào công nghệ phát triển. Chương 2 cũ rối, nên đi theo các bước phân
  tích thiết kế; kiến trúc xuống Chương 4. Chương 3 cũ lên Chương 2, đổi tên "Khảo sát và đánh giá phương pháp dịch
  thoại thời gian thực", gói trong 5 mục, đề ra giải pháp mô hình cho chương phân tích thiết kế. Chương 4 là "Cài đặt
  và kiểm thử", nêu cách tích hợp giải pháp AI vào kiến trúc. Mỗi chương tối đa 5–6 mục.
- Chương 1 "Cơ sở lý thuyết" (5 mục): 1.4 "Công nghệ phát triển" gộp truyền thông thời gian thực (1.4 cũ),
  microservice và container (1.5 cũ), bảng công nghệ (1.6 cũ). Mục đối tượng người dùng (1.2.6 cũ) chuyển sang 3.1.2.
- Chương 2 (5 mục): 2.1 phương pháp; 2.2 năm khâu xử lý tiếng nói (3.2, 3.3, 3.6, 3.7, 3.4 cũ; tiêu đề cấp ba cũ thành
  câu dẫn in đậm); 2.3 dịch máy (3.8 cũ); 2.4 luồng thời gian thực và họp video (3.5, 3.9 cũ); 2.5 giải pháp đề xuất
  (Bảng 2.16 mới: phương án chọn, phương án đã so, căn cứ), bài học, kết luận.
- Chương 3 (6 mục): phân tích yêu cầu, use case và kịch bản, tuần tự và trạng thái (thêm 3.3.1 luồng một lượt dịch từ
  2.4.4 cũ), cơ sở dữ liệu, giao diện lập trình và bảo mật, kết luận.
- Chương 4 (6 mục): 4.1 kiến trúc (2.4.1–2.4.3 cũ; 4.1.4 mới "Tích hợp giải pháp AI vào kiến trúc" với Bảng 4.4 và
  Hình 4.2; 4.1.5 truy vết yêu cầu từ 2.9 cũ); 4.2 môi trường, cài đặt, triển khai; 4.3–4.6 giữ nguyên.
- Đánh số lại bảng, hình và mọi tham chiếu "mục", "Bảng", "Hình" bằng script (đọc bản cũ từ git, ánh xạ tự động, sửa
  tay ba câu nhắc "Chương N"). Kiểm tra: mọi "mục X.Y" có thật; 72 chú thích đều được dẫn. Mở đầu (bố cục) và Kết
  luận cập nhật theo.
- Build: 97 trang (trước 90), 31/31 ảnh. Tăng do khoảng 2,5 trang mới (Bảng 2.16, mục 4.1.4) và hình bị đẩy sang trang
  sau; trang 46 trống nửa dưới trước Hình 3.7. Mũ chiều cao 16,2 cm của Hình 3.8 (Hình 2.9 cũ) chỉnh cho bố cục cũ.

## Vòng 30 (13/12/2026): Chương 3 theo các bước phân tích thiết kế hướng đối tượng; rút về khoảng 90 trang

- Câu hỏi: Chương 3 đã đúng phân tích thiết kế theo chuẩn (UML/OOAD, bài giảng PTIT) chưa. Thiếu biểu đồ lớp, chưa tách
  pha phân tích và pha thiết kế, biểu đồ tuần tự chưa ở mức lớp.
- Chương 3 mới: 3.1 Xác định yêu cầu; 3.2 Phân tích use case (biểu đồ, kịch bản); 3.3 Phân tích hệ thống (3.3.1 biểu đồ
  lớp thực thể, Hình 3.5 mới, 16 lớp; 3.3.2 ba biểu đồ tuần tự vẽ lại ở mức lớp theo mã nguồn main f1ac542f: lượt dịch,
  tham gia phòng họp, làm mới token; 3.3.3 biểu đồ trạng thái); 3.4 Thiết kế hệ thống (3.4.1 biểu đồ lớp pha thiết kế
  của luồng dịch, Hình 3.10 mới, ba tầng biên/điều phối/mô hình; 3.4.2 cơ sở dữ liệu, Bảng 3.8 mới thay hai bảng danh
  sách trường; 3.4.3 REST và WebSocket; 3.4.4 bảo mật); 3.5 Kết luận.
- Công cụ mới `cong-cu/ve-bieu-do-lop-uml.mjs`: vẽ hai biểu đồ lớp ra SVG/PNG qua Chrome (lưới cột/hàng, cạnh định
  tuyến vuông góc, bội số ở hai đầu). Mermaid classDiagram cho bố cục chồng chéo nên không dùng.
- Biểu đồ tuần tự dựng với `-w 1100` để chữ in ra khoảng 7 pt; ERD hội thoại đổi `direction LR` (cao 9,9 cm, trước 30 cm).
- Rút trang (99 → 91): Chương 4 bỏ ba ảnh (dịch một chiều, lịch sử, sảnh chờ), ghép các ảnh còn lại thành hàng đôi,
  đánh số lại Hình 4.x; Bảng 4.9 gộp còn 8 dòng (tổng giữ nguyên 8.775/28/0); Bảng 4.10 và mục 4.6 viết gọn; Bảng 2.2
  (bộ giải mã) và Bảng 2.15 (cục bộ/đám mây) chuyển thành câu văn giữ đủ số liệu, đánh số lại bảng Chương 2; danh sách
  gạch đầu dòng Chương 3 gộp lại thành văn xuôi; Bảng 1.3 rút ô; Kết luận gộp hạn chế và hướng phát triển.
- Kiểm tra: mọi "mục X.Y.Z" có thật; mọi tham chiếu Hình/Bảng có chú thích; không chú thích trùng.
- Rà soát chính tả và trình bày (script máy móc trên nguồn Markdown, DOCX và PDF, cộng đọc tay mọi dòng viết mới):
  không còn âm tiết sai, từ thiếu dấu, dấu đậm/nghiêng/mã không đóng, khoảng trắng thừa hay ký tự Unicode lạ; kiểu bỏ dấu
  thống nhất (hoá, khoá, xoá, tuỳ). Sửa: "chương 4" viết hoa; bốn câu dẫn in đậm đứng riêng ("Tham gia phòng họp",
  "Làm mới token", "REST API", "Sự kiện WebSocket") thêm câu giới thiệu hình/bảng; mục 5 của luồng một lượt dịch theo
  cùng kiểu "**Tên bước:**". DOCX: A4, lề 2/2/3/2 cm, Times New Roman 13, giãn dòng 1,2, căn đều, tiêu đề và chú thích
  bảng giữ với đoạn sau; mọi hình và bảng có dòng nguồn; PDF không sót ký tự Markdown hay lỗi trường.
- Rà soát độ đọc được của hình (cỡ chữ in = cỡ chữ gốc × tỉ lệ thu nhỏ; xem lại bằng ảnh trang 150 dpi): use case,
  trạng thái, lược đồ CSDL, kiến trúc và Hình 2.1 từ 7,4 pt trở lên; ba biểu đồ tuần tự khoảng 6,2 pt và hai biểu đồ lớp
  6,1–6,7 pt, đọc được nhưng nhỏ (biểu đồ tuần tự bị giới hạn theo chiều cao nên tăng cỡ chữ Mermaid không giúp; khoá
  cỡ chữ có hiệu lực là `fontSize` ở gốc và trong `sequence`, không phải `messageFontSize`). Ảnh desktop ghép đôi
  nguyên khổ in chữ giao diện chỉ khoảng 2 pt: cắt sát vùng có thông tin (tệp `anh/*-cat.png`, ảnh gốc giữ nguyên), ảnh
  chụp đơn rộng tối đa 15,5 cm (trước 12 cm), Hình 4.8 phòng họp đứng riêng vì đoạn văn mô tả cả bốn vùng màn hình, ô
  ảnh ghép căn dưới để chú thích thẳng hàng. Chữ giao diện trong ảnh chụp nay 3,3–5,8 pt (màn hình chính 4–6 pt).
- Theo quyết định của nhóm, nới chiều cao ba biểu đồ tuần tự: Hình 3.6 và 3.7 cao 22,5 cm (trước 20 cm), Hình 3.8 cao
  17,5 cm (trước 15 cm); chữ in ra khoảng 6,8–6,9 pt, cả ba chạm bề rộng 15,5 cm. Có thể tốn thêm khoảng 1 trang.
- Chưa làm: bản dựng cuối (sau khi rút Kết luận) chưa chạy được vì Word trên máy báo hết giấy phép; bản PDF/DOCX hiện có là
  91 trang. Ghi chú nguồn ảnh (comment HTML cuối Chương 4) còn dùng số hình cũ.

## Vòng 31 (14/12/2026): dựng lại Word/PDF, quét văn phong AI và quét lỗi

- Dựng lại `D22_Nhom10_DoAnTotNghiep.docx` và PDF (Word chạy lại được): 93 trang, 30/30 ảnh, 37 bảng; Kết luận trang
  89–90, Tài liệu tham khảo từ trang 91. Bản trước (91 trang) vẫn là cấu trúc chương cũ.
- Trích dẫn: [7] (Bộ VHTTDL) và [8] (EF EPI) chỉ được trích lần đầu ở mục 3.1.2, sau [9]–[61], trái quy tắc IEEE. Đánh
  số lại: hai tài liệu này thành [60], [61], các tài liệu [9]–[61] lùi thành [7]–[59]; danh mục sắp lại. Kiểm tra: 61/61
  tài liệu được trích, đúng thứ tự xuất hiện lần đầu, kể cả khoảng [4]–[6] và [37]–[46].
- Văn phong AI (quét từ sáo ngữ, từ mở câu, nhãn đậm đứng riêng trên toàn bài, rồi đọc lại cả năm chương): rất ít. Sửa
  câu chen ngang "Tiếng Trung là một trong ba ngôn ngữ của Chatofy." (3.1.2) thành mệnh đề nối với số liệu khách Trung
  Quốc; câu châm ngôn "Bài học rút ra là quyết định đúng thường đến từ việc đo đúng chỗ…" (Kết luận) thành câu cụ thể về
  bước hậu biên tập chưa được truyền ngữ cảnh; lý do chung chung "Chất lượng tốt, chi phí thấp…" ở Bảng 1.3 thành căn cứ
  có tham chiếu mục 2.3.
- Đúng đắn: Kết luận ghi "181/181 lượt" mà bỏ điều kiện "lượt từ 1,5 s" của mục 2.2.3; ghi "4/208" trong khi mục 2.3.4
  chỉ có 213 lần chạy (5 lần nhà cung cấp không trả lời) — sửa thành 4/213. Bảng 4.9 "e2e trên Chromium 139" dễ đọc
  thành phiên bản Chromium; ghi rõ 139 test e2e. Các số khác của Mở đầu và Kết luận khớp thân bài.
- Danh mục chữ viết tắt thêm CI/CD (thay CI), IP, ORM, UML, URL, WAN.
- Lỗi máy móc (theo đoạn, bỏ khối mã và comment): không còn ngoặc, dấu nháy, đậm/nghiêng lệch, lặp từ, khoảng trắng
  thừa; không âm tiết hai dấu thanh; mọi tệp chuẩn NFC. Bảng 4.9 cộng đúng 8.775/28/0; Bảng 4.10: 7 đạt, 3 một phần,
  2 chưa kiểm chứng, khớp mục 4.6. DOCX không còn TODO, lỗi trường hay ký hiệu Markdown.
- Ghi chú nguồn ảnh cuối Chương 4 đổi sang số hình hiện tại (kèm tên tệp gốc).

## Vòng 32 (16/12/2026): bỏ số liệu kết quả khỏi Chương 1

- Lý do: Chương 1 là phần giới thiệu nhưng mục 1.4.1 đã nêu độ trễ, số lượt đo và tỷ lệ lỗi, trước khi trình bày cách đo.
- Mục 1.4.1: thêm câu dẫn, viết lại năm đóng góp theo việc đã làm, kèm mục trình bày kết quả. Các số đã bỏ đều có ở
  Chương 3.
- Mục 1.3.3: bỏ ghi chú ứng dụng di động ở bản build phát triển (đã có ở mục 5.3.7 và phần Hạn chế); câu "khoảng 25 bộ
  đo" chuyển sang mục 3.1.2.
- Kết luận: thêm kết quả so sánh nhận diện ngôn ngữ (8.126 lượt) và chuẩn hoá chữ số (0% lên 100%, 59/59); rút gọn một
  dòng về bản ghi âm ở phần Hạn chế để Kết luận vẫn vừa hai trang. Mục lục: "2. Hạn chế" từ trang 72 sang 73.
- Word/PDF: sửa trực tiếp trên `.docx` vì máy không có Word. PDF giữ bản Word cũ, thay 6 trang (vi, 4, 5, 18, 72, 73) dựng
  bằng LibreOffice, phông Liberation Serif; vẫn 92 trang, số trang khớp mục lục.
- Chưa làm: xuất lại PDF từ Word để cả bản dùng Times New Roman.

## Vòng 33 (16/12/2026): sửa theo bản rà soát nội dung toàn báo cáo

- Số đo đối chiếu lại với `benchmarks/` và `docs/development-journey.md`:
  - Độ trễ production: 2,1 s và 2,8 s là ước lượng từ nhật ký máy chủ của một lần đo; mục 3.4.4, Bảng 5.5 và Kết luận nay
    dùng số đo phía client ngày 01/12/2026, tính từ lúc người nói dừng: 2,9–3,0 s (p50), 4,9–5,8 s (p95).
  - WER 22,3% chỉ dùng để so mô hình; mức lỗi của hệ thống là khoảng 6% trên 6 hội thoại (2.222 từ).
  - Hậu biên tập 23,7% xuống 1,3%: 14,5 điểm nhờ lượt sửa bằng mô hình mạnh hơn, 7,9 điểm nhờ ngữ cảnh; chỉ áp dụng cho
    dòng chữ, giọng đọc vẫn dùng bản nháp.
  - 77,8% lượt không lỗi nghiêm trọng kèm khoảng tin cậy 64–89% và số theo chiều (68,4% và 90,0%).
  - Bảng 3.5 ghi cỡ mẫu từng hàng và lần chấm; ngưỡng đặt lại sau khi xem số được nêu rõ.
  - F1 dấu câu của Dewpoint: 0,67 (36 dòng production) và 0,82 (347 câu FLEURS), thay số 0,62 không truy được nguồn.
- Bảng 5.5: 6 yêu cầu đạt, 5 đạt một phần hoặc chưa đạt, 1 chưa kiểm chứng (trước: 7, 3, 2).
- Bổ sung: công trình liên quan (mục 3.1), nguồn và sự đồng ý dùng bản ghi (3.1.2), bộ nhận dạng thứ hai ZipFormer-150M
  (3.2.2), đánh đổi độ dễ hiểu của VieNeu so với ZeroTTS (3.2.5), giới hạn hai người nói (3.2.4), hành vi cắt 8 giây (4.3.2).
- Tài liệu tham khảo: thêm 15, nay 89, đánh số lại theo thứ tự xuất hiện; mọi tài liệu đều được trích.
- Hình vẽ lại theo mã nguồn: 3.1, 4.4, 4.6, 4.9, 4.10, 4.14. `cong-cu/ve-use-case-uml.mjs` chạy được trên Linux.
- Rút gọn câu chữ ở Chương 2, Chương 3 và Kết luận để cả bản còn 95 trang (trước khi rút: 98).
- Word sửa trực tiếp trên `.docx`, số trang ở mục lục và hai danh mục khớp bản PDF. PDF dựng toàn bộ bằng LibreOffice, phông
  Liberation Serif.
- Chưa làm: mở bản Word bằng Microsoft Word để cập nhật mục lục và xuất lại PDF; nhóm đọc các tài liệu mới trích; lược đồ dữ
  liệu cho phần billing.

## Vòng 34 (16/12/2026): viết lại Chương 4 theo bố cục bài mẫu, chuyển kiến trúc sang mục 5.1

- Lý do: Chương 4 cũ lẫn phần triển khai, tích hợp AI, bảo mật và bảng API; góp ý của GVHD ngày 13/12 cũng yêu cầu đưa kiến trúc
  sang chương cài đặt. Nay Chương 4 chỉ còn 4.1 Phân tích hệ thống, 4.2 Thiết kế hệ thống, 4.3 Kết luận.
- Mục 4.1: một bảng tác nhân–chức năng (9 tác nhân, F01–F19), năm biểu đồ use case, 13 bảng kịch bản phủ đủ 19 chức năng (trước chỉ
  ba kịch bản đầy đủ), biểu đồ lớp thực thể.
- Mục 4.2: năm service và cách giao tiếp, cơ sở dữ liệu có bảng thuộc tính, sáu biểu đồ tuần tự (bốn hình mới: đăng nhập, mua
  credit, sinh biên bản, mời thành viên).
- Chuyển sang mục 5.1: kiến trúc triển khai (5.1.3), tích hợp AI (5.1.4), bảo mật (5.1.5). Yêu cầu phi chức năng nằm ở Bảng 5.7.
- Bỏ: biểu đồ lớp thiết kế, biểu đồ trạng thái, biểu đồ làm mới token, hai bảng API, ma trận truy vết, số liệu du lịch và EF EPI
  cùng tài liệu [88], [89] (còn 87 tài liệu). Tệp hình cũ vẫn giữ trong `hinh/`.
- Lỗi đã sửa: số tác nhân (8 thành 9); không có chức năng sửa tên; Khách dùng được F02; Người dùng tạo được nhóm; Hình 4.1 thiếu Người
  được mời; Hình 4.6 thiếu quan hệ User–CreditEntry; lệnh `pnpm dev` đổi thành `pnpm dev:all`.
- Số hình, bảng và mục đổi nên các tham chiếu ở Chương 1, 2, 3, 5 đã cập nhật. Hình và bảng ở Chương 5 tăng hai số từ mục 5.2.
- Cả bản 92 trang, từ Chương 1 tới hết Kết luận 72 trang. Word sửa trực tiếp trên `.docx`; PDF dựng bằng LibreOffice, phông
  Liberation Serif.

## Vòng 35 (16/12/2026): sửa các chỗ hình và lời không khớp ở Chương 4

- Tạo phòng họp (F11) chuyển từ Chủ phòng họp sang Người dùng ở Bảng 4.1, Bảng 4.10, Hình 4.1 và Hình 4.4, giống cách xử lý Tạo nhóm: tạo
  phòng xong mới thành chủ phòng. Hình 4.1 thêm use case Kết thúc họp cho Chủ phòng họp.
- Hình 4.4: chia sẻ đường dẫn, mã QR đổi từ «include» sang «extend», vì không bắt buộc.
- Hình 4.5: ghi rõ Rời nhóm (trừ chủ nhóm), khớp ngoại lệ 6a của Bảng 4.13.
- Hình 4.6: thêm quan hệ ConferenceParticipant–ConferenceMessage (gửi), khớp Hình 4.9 và lược đồ Prisma.
- Bảng 4.19: `id` của ConferenceParticipant là mã người tham gia trong phòng; vào lại phòng dùng lại bản ghi cũ.
- Mục 4.2.3: Hình 4.12 dừng ở hậu biên tập; việc lưu hội thoại do client gửi REST sau khi hội thoại kết thúc.
- Mục 5.3.4: phòng họp là Hình 5.8 (trước ghi 5.6). Kết luận: 3,5 lần là số của tiếng Việt (trước ghi 3,5–4,4; 4,4 là tiếng Anh).
- Word sửa trực tiếp trên `.docx`, cập nhật mục lục và xuất PDF bằng Microsoft Word. Cả bản 94 trang, số trang các mục không đổi.

## Vòng 36 (17/12/2026): lý do chọn kiến trúc tầng thay cho mô hình đầu-cuối

- Lý do: đoạn cũ ở mục 3.1.1 dựa vào việc Gemini Live "từng chạy cho họp video đến tháng 10/2026" và không nhận tiếng Trung.
  Gemini Live chỉ được dùng thử để so sánh, không thuộc phạm vi đồ án; lý do gắn với một dịch vụ ở một thời điểm, và đoạn
  văn tự ghi "không phải một phép đo".
- Mục 3.1.1 viết lại theo bốn lý do kiểm chứng được trong báo cáo và mã nguồn: thuật ngữ đưa vào từ ưu tiên của bộ nhận dạng
  (3.2.1) và lời nhắc dịch (3.3.1); hậu biên tập có ngữ cảnh giảm lỗi nghiêm trọng Việt → Anh 9,2% → 1,3% (Bảng 3.10); mỗi
  khâu chọn bằng phép đo và thay qua giao diện chung; trong họp video mỗi lượt nhận dạng một lần cho mọi ngôn ngữ trong phòng
  (`conference-cascade-leg.ts`, một phiên có ngôn ngữ chính và ngôn ngữ phụ). Thêm câu nêu cái giá: độ trễ cộng dồn và lỗi
  lan truyền (3.4).
- Mục 1.1.2: bỏ "thường chỉ có dưới dạng dịch vụ đám mây" (mâu thuẫn với Seamless [65] là mô hình mở) và "có thể giảm độ
  trễ" (mục 3.4.1 ghi độ trễ của Chatofy không chậm hơn Gemini Live). Giữ câu "đã dùng thử Gemini Live [1]" vì đúng là dùng
  thử, và để không đổi số thứ tự tài liệu [1].
- Word sửa trực tiếp hai đoạn trong `.docx` (chỉ thay `word/document.xml`, trên bản Word của Vòng 35). Dựng thử bằng
  LibreOffice, Chương 3 dài thêm khoảng 3 dòng và tràn sang trang mới, nên có thể Chương 4 trở đi lùi một trang.
- Chưa làm: mở bằng Microsoft Word, cập nhật mục lục và hai danh mục, xuất lại PDF (PDF hiện là bản Word của Vòng 35, chưa có
  hai đoạn mới).
