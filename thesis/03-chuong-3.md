# CHƯƠNG 3. KHẢO SÁT VÀ ĐÁNH GIÁ PHƯƠNG PHÁP DỊCH THOẠI THỜI GIAN THỰC

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Mọi số liệu lấy từ docs/development-journey.md và benchmarks/*/README.md tại commit cc8585f7.
- [HÌNH 3.x] là chỗ cần chèn hình; mô tả nằm ngay trong ngoặc.
- Trích dẫn đã đánh số theo IEEE, khớp với 07-tai-lieu-tham-khao.md.
-->

Chương này khảo sát và đánh giá các phương pháp cho từng khâu của luồng dịch thoại thời gian thực trên máy tính không
có GPU. Các mô hình nhận dạng và tổng hợp tiếng nói là mô hình tiền huấn luyện mã nguồn mở; đóng góp của nhóm nằm ở việc
chọn mô hình bằng đo đạc, kỹ thuật ghép nối thành luồng thời gian thực, và phương pháp đánh giá. Kết quả của chương là giải
pháp ở mục 3.5, làm đầu vào cho phân tích và thiết kế hệ thống ở Chương 4.

## 3.1. Phương pháp khảo sát và đánh giá

### 3.1.1. Luồng xử lý dạng tầng

Chatofy dùng kiến trúc tầng (_cascade_) gồm ba bước: nhận dạng tiếng nói (STT), dịch máy (MT) và tổng
hợp tiếng nói (TTS). Client (trang web, tiện ích hoặc ứng dụng di động) thu âm, gửi khung âm thanh qua
WebSocket `/ws/translate` tới máy chủ NestJS. Máy chủ gọi hai dịch vụ phụ (_sidecar_) chạy cục bộ trên CPU: `local-stt` (cổng 8002) và
`local-tts` (cổng 8003). Riêng bước dịch máy gọi dịch vụ đám mây. Hình 3.1 thể hiện luồng xử lý này.

![Hình 3.1. Luồng xử lý dạng tầng của một lượt dịch](hinh/hinh-3-1-luong-xu-ly-tang.png)

Kiến trúc tầng được chọn thay cho mô hình dịch giọng nói đầu-cuối (_speech-to-speech_) vì ba lý do.
Thứ nhất, mỗi khâu thay được độc lập qua một giao diện chung (`SttProvider`, `TranslationProvider`,
`TtsProvider`). Thứ hai, văn bản trung gian dùng được cho phụ đề, lịch sử và biên bản họp. Thứ ba,
nhóm đã dùng thử Gemini Live [1] (một mô hình dịch giọng nói trực tiếp), từng chạy cho họp video đến tháng 10/2026;
tại thời điểm đó mô hình này không nhận tiếng Trung, ngôn ngữ thứ ba của Chatofy. So sánh với Gemini Live là nhận xét khi
dùng thử, không phải một phép đo.

### 3.1.2. Môi trường và nguyên tắc đo

Các phép đo chạy trên máy tính để bàn dùng Intel Core i7-11700K (8 nhân vật lý), 32 GB RAM, không
dùng GPU. Giai đoạn đầu dùng Windows 11; từ tháng 9/2026 máy chuyển sang Ubuntu. Các bảng số liệu ghi
rõ hệ điều hành khi điều kiện khác nhau.

Nhóm áp dụng bốn nguyên tắc cho mọi thực nghiệm:

1. **Đo trên phần cứng đích, không dựa vào số công bố.** Khoảng 25 bộ đo là các dự án độc lập trong thư mục
   `benchmarks/`, không được ứng dụng import.
2. **Đặt ngưỡng trước khi đo.** Ví dụ, STT phải có hệ số thời gian thực RTF ≤ 0,3 và độ trễ p95 ≤ 2 s.
3. **Đo lại sau mỗi lần sửa.** Một thay đổi trông như cải tiến chỉ được giữ khi số đo xác nhận.
4. **Ghi cỡ mẫu cạnh mọi con số** và nêu rõ giới hạn của phép đo.

### 3.1.3. Các chỉ số đánh giá

Ngoài WER, CER, RTF, TTFA đã định nghĩa ở mục 2.1, chương này dùng các chỉ số sau:

- **p50 / p95**: trung vị và phân vị 95 của độ trễ.
- **Độ trễ đầu-cuối**: từ lúc người nói dừng đến lúc âm thanh dịch đầu tiên phát ra. Một số phép đo trên production
  chỉ có số phía máy chủ, tính từ lúc máy chủ nhận lệnh chốt lượt; client gửi lệnh này sau 500 ms im lặng, nên các số
  đó được ghi rõ mốc và quy đổi khi so với mục tiêu.
- **Tỷ lệ lỗi dịch nghiêm trọng**: tỷ lệ lượt có ít nhất một lỗi mức _major_ hoặc _critical_ theo khung MQM, do một mô
  hình ngôn ngữ lớn đã hiệu chuẩn chấm (mục 3.3).

## 3.2. Khảo sát các mô hình xử lý tiếng nói

Mục này khảo sát các mô hình cho năm khâu xử lý tiếng nói theo thứ tự trong luồng.

### 3.2.1. Nhận dạng tiếng nói

**Khảo sát và lựa chọn ban đầu.** Ràng buộc đặt ra trước khi khảo sát: chạy trên CPU, RTF ≤ 0,3 với câu dài 5–10 giây, giấy phép dùng
được cho đồ án học thuật. Kết quả khảo sát cho thấy không có một mô hình đa ngôn ngữ nào đáp ứng được:
Whisper large-v3 quá chậm trên CPU, Parakeet v3 không có tiếng Việt, Moonshine [60] chỉ có tiếng Anh. Vì
vậy hệ thống dùng một mô hình chuyên biệt cho mỗi ngôn ngữ, chọn qua một bộ đăng ký (_registry_) theo
mã ngôn ngữ.

Hai tập kiểm tra được dùng: VIVOS test [61] cho tiếng Việt và LibriSpeech test-clean [62] cho tiếng Anh, mỗi
tập 50 câu, chọn ngẫu nhiên với seed 42. Mỗi mô hình chạy trong một tiến trình riêng, có một lượt làm
nóng không tính giờ, và chạy hai lần để kiểm tra độ dao động.

**Bảng 3.1. Kết quả đo STT ban đầu (50 câu mỗi ngôn ngữ, Windows 11, 8 luồng, INT8)**

| Mô hình                           | Ngôn ngữ | WER (%)  | RTF       | p95 (s) | RAM đỉnh | Ngưỡng RTF ≤ 0,3 |
| --------------------------------- | -------- | -------- | --------- | ------- | -------- | ---------------- |
| **Zipformer-30M (sherpa-onnx)**   | vi       | **5,38** | **0,017** | 0,09    | 223 MB   | Đạt              |
| PhoWhisper-small (faster-whisper) | vi       | 7,71     | 0,332     | 1,40    | 972 MB   | **Không đạt**    |
| Moonshine base (sherpa-onnx)      | en       | 3,86     | 0,040     | 0,34    | 418 MB   | Đạt              |
| Whisper small.en (faster-whisper) | en       | 3,74     | 0,228     | 1,47    | 552 MB   | Đạt              |

Theo Bảng 3.1, với tiếng Việt, Zipformer không kém PhoWhisper về độ chính xác (WER 5,38% so với 7,71%; 50 câu là
mẫu nhỏ, chênh 2,3 điểm tương đương khoảng 13 từ), nhanh hơn khoảng 20 lần và chỉ dùng một phần tư bộ nhớ; quyết định
dựa chủ yếu vào tốc độ. Với tiếng Anh, Moonshine và Whisper small.en chênh nhau
0,12 điểm WER (trong khoảng nhiễu) nhưng Moonshine nhanh hơn 5,7 lần, nên được chọn ban đầu.

Số ước tính khi khảo sát lệch theo cả hai hướng: PhoWhisper-small được ước tính đạt ngưỡng RTF nhưng thực đo 0,332, còn
Zipformer đo được 0,017, nhanh hơn số công bố 0,025 [63].

Mô hình Zipformer tiếng Việt có một hạn chế về giấy phép: nó dùng CC-BY-NC-ND-4.0, chỉ cho phép dùng
phi thương mại. Nếu thương mại hoá, phương án thay thế là PhoWhisper (BSD-3) qua cùng giao diện
`SttProvider`, chấp nhận độ trễ khoảng 1,3 giây mỗi câu.

**Bộ giải mã và danh sách từ ưu tiên.** Trên VIVOS (50 câu, 558 từ), giải mã chùm giữ nguyên WER 5,38% của giải mã tham
lam nhưng tăng RTF từ 0,0158 lên 0,0207. Thêm 48 từ ưu tiên giảm WER xuống 4,66%, nhưng danh sách này được sinh từ chính
câu tham chiếu của tập kiểm tra, nên con số chỉ cho biết mức tối đa, không phải mức cải thiện trong hội thoại thật. Hệ
thống giữ giải mã tham lam.

**Đánh giá trên âm thanh thực tế.** Tập kiểm tra sạch không phản ánh điều kiện sử dụng thật. Nhóm đo lại trên 6 cuộc hội thoại ghi từ môi
trường production (4 tiếng Việt, khoảng 9,2 phút; 2 tiếng Anh, khoảng 3,1 phút), phát lại qua đúng
module thu âm của trình duyệt (`CapturePump`) để cắt lượt giống thực tế.

Kết quả quan trọng nhất là thứ hạng của các mô hình bị đảo ngược. Trên VIVOS, Zipformer-30M đạt 5,4% còn một mô hình
streaming đa ngôn ngữ (PengChengStarling [64]) đạt 13,4%. Trên âm thanh thật, khi được nạp âm thanh liên tục, mô hình
streaming lại đạt 19,0%, thấp hơn Zipformer-30M (22,3%); tuy nhiên khi cắt theo lượt như sản phẩm thật, nó tệ hơn rõ rệt
(Bảng 3.2). Zipformer-30M là mô hình offline nên không có cột đọc liên tục. Văn bản tham chiếu để tính WER là bản chép lời
của dịch vụ ElevenLabs Scribe v2 [65].

**Bảng 3.2. WER tiếng Việt trên âm thanh production (tham chiếu: ElevenLabs Scribe v2)**

| Mô hình                                    | Đọc liên tục (%) | Cắt theo lượt (%) |
| ------------------------------------------ | ---------------- | ----------------- |
| Zipformer-30M (đang dùng)                  | —                | 22,3              |
| PengChengStarling (streaming, đa ngôn ngữ) | 19,0             | 35,8              |
| Zipformer 70.000 giờ (offline)             | —                | 21,9              |

Kiểm định bootstrap ghép cặp theo lượt cho thấy mô hình streaming tệ hơn 13,7 điểm (khoảng tin cậy 95%:
[+8,9; +18,8]), còn Zipformer 70.000 giờ chỉ khác −0,3 điểm, không có ý nghĩa thống kê. Hai bộ tham chiếu tiếng Việt (Scribe v2 và PhoWhisper-large) tự chênh nhau 20,4% WER, nên mọi khác biệt dưới
khoảng 3 điểm được coi là nhiễu. Hệ thống giữ nguyên Zipformer-30M cho tiếng Việt.

Với tiếng Anh, Parakeet-TDT-0.6B-v2 [9], [10] đạt WER 3,4% so với 7,4% của Moonshine trên
các lượt thật (tham chiếu: bản chép lời Whisper; chênh −4,0 điểm, khoảng tin cậy 95%: [−7,3; −0,9]), và còn tự sinh dấu
câu, viết hoa. Dưới tải hai chiều đồng thời, p95 của một lần cập nhật văn bản tạm là 284 ms, vẫn nằm trong chu kỳ 300 ms,
và không có lỗi quá tải. Parakeet thay hoàn toàn Moonshine.

Với tiếng Trung, Paraformer-zh được chọn sau khi đạt CER trung bình 3,22% trên FLEURS [66] và
AISHELL-1 [67] (50 đoạn mỗi tập), thấp hơn SenseVoice-small [68] (4,58%). Bản dịch từ tiếng Trung đạt COMET 0,883
(sang tiếng Việt) và 0,878 (sang tiếng Anh). Tiếng Trung mới được đo trên giọng đọc: chưa có WER trên hội thoại thật và
chưa có người nghe đánh giá giọng đọc tiếng Trung.

**Phân bổ lỗi nhận dạng tiếng Việt.** Để biết nên cải thiện ở đâu, nhóm phân loại 134 lỗi trên một tập khác gồm 6 hội
thoại tiếng Việt ghi trên production (2.222 từ, tham chiếu Scribe v2); kết quả ở Bảng 3.3.

**Bảng 3.3. Phân bổ lỗi nhận dạng tiếng Việt**

| Loại lỗi                                  | Số lỗi | Tỷ lệ |
| ----------------------------------------- | ------ | ----- |
| Từ thông dụng nghe sai hoặc mất           | 74     | 55%   |
| Nằm trong ±0,6 s quanh điểm cắt cưỡng bức | 29     | 22%   |
| Tên riêng và từ nước ngoài                | 13     | 10%   |
| Đầu lượt nói                              | 9      | 7%    |
| Chèn thừa                                 | 9      | 7%    |

Hơn một nửa số lỗi là từ thông dụng, loại lỗi mà danh sách từ ưu tiên hầu như không giúp được. Thử
nghiệm giải mã lại cả khối âm thanh để sửa lỗi tại điểm cắt chỉ cứu được 2–6 lỗi. Như vậy nút thắt
nằm ở bộ nhận dạng chứ không ở cách cắt lượt.

### 3.2.2. Hiển thị văn bản tiếng Việt

WER thông thường chuẩn hoá về chữ thường và bỏ dấu câu, nên không thấy được một lỗi người dùng nhận ra
ngay: bản ghi tiếng Việt hiện ra toàn chữ in hoa, không dấu câu và viết số bằng chữ. Nhóm xây dựng một
tập riêng gồm 22 câu (311 từ, 42 chữ số) do một thành viên nhóm đọc, thu qua đúng đường thu âm của trình duyệt, kèm
tham chiếu viết theo chính tả thật. Luật ITN được viết trong lúc đọc chính tập này, nên đây là tập phát triển, không phải
tập giữ lại.

Nhóm thử hai cách sửa. Cách thứ nhất dùng một mô hình ngôn ngữ lớn viết lại câu nguồn, chỉ được thêm
dấu câu, viết hoa và đổi chữ số, có bộ kiểm tra từ chối nếu mô hình đổi từ. Cách thứ hai là chuẩn hoá
văn bản ngược (_Inverse Text Normalization_, ITN) dạng tất định, chạy ngay trong tiến trình máy chủ.

**Bảng 3.4. So sánh các cách sửa hiển thị (22 câu)**

| Chỉ số             | Ban đầu | Mô hình ngôn ngữ lớn   | ITN tất định      |
| ------------------ | ------- | ---------------------- | ----------------- |
| Tỷ lệ chữ số đúng  | 0,000   | 0,881                  | **1,000** (42/42) |
| Chữ số bịa thêm    | 0       | 0                      | 0                 |
| F1 dấu câu         | 0,000   | 0,722                  | 0,000             |
| Viết hoa tên riêng | 0,000   | 0,864                  | 0,000             |
| Độ trễ mỗi lượt    | —       | 25,1 s (tối đa 92,6 s) | **0,21 ms** (p95) |

_Ghi chú: cột "Mô hình ngôn ngữ lớn" dùng `gemma-4-31b-it` qua gói miễn phí, mô hình có sẵn lúc đo;
lời nhắc của phương án này được chỉnh hai lần trên chính 22 câu._

Trong Bảng 3.4, phương án mô hình ngôn ngữ lớn, với mô hình có sẵn lúc đó, sửa đúng nhưng trả kết quả sau trung vị
25 giây, khi người đọc đã chuyển sang câu khác. ITN chỉ xử lý chữ số nhưng chạy dưới một phần nghìn giây. Hệ thống chọn
ITN cho chữ số; dấu câu và viết hoa được xử lý bằng một mô hình gán nhãn token chạy trong sidecar STT (Dewpoint [69] cho
tiếng Việt, CT-Transformer [70] cho tiếng Trung); F1 dấu câu của Dewpoint trên tiếng Việt đo được 0,62. Trên một tập giữ
lại dạng văn bản (59 câu tiếng Việt, 26 câu tiếng Anh, không chứa lỗi nhận dạng), ITN đổi đúng 59/59 và 23/23 chữ số, và
trên 100 câu VIVOS và LibriSpeech không chứa chữ số, nó không sinh chữ số bịa nào.

### 3.2.3. Nhận diện ngôn ngữ cho hội thoại hai chiều

Ở chế độ hai chiều, hai người nói hai ngôn ngữ khác nhau dùng chung một thiết bị. Hệ thống phải tự xác
định mỗi lượt là tiếng Việt hay tiếng Anh để dịch sang ngôn ngữ còn lại. Chế độ tự nhận diện
(_auto-detect_) dùng cùng cơ chế để xác định ngôn ngữ nguồn của từng lượt.

Nhóm xây dựng một bộ đo (`benchmarks/lid`) so sánh năm phương án trên cùng một tập có nhãn, mỗi phương
án chạy qua đúng runtime sẽ dùng khi triển khai: AmberNet [16], xác suất ngôn ngữ của Whisper, MMS-LID-126 [15],
"cạnh tranh bộ nhận dạng" (chạy cả hai STT rồi phân loại bằng hồi quy logistic trên đặc trưng), và kết
hợp các phương án với xác suất tiên nghiệm.

Khó khăn chính nằm ở văn bản tạm, không ở lượt hoàn chỉnh: trong một phép đo sơ bộ trên giọng đọc FLEURS, cả lượt được
nhận đúng 99,8%, nhưng chỉ dựa vào 600 ms đầu thì còn 70,7%. Vì vậy hệ thống chỉ "khoá" nhãn ngôn ngữ khi đủ độ tin cậy và
đủ thời lượng nói, còn lượt ngắn dùng phương án dự phòng. Bảng 3.5 so các phương án trên tập hội thoại thật của bộ đo.

**Bảng 3.5. So sánh các phương án nhận diện ngôn ngữ trên tập hội thoại (8.126 lượt, cặp Việt–Anh)**

| Tiêu chí (ngưỡng)                  | Cạnh tranh STT | AmberNet | Whisper tiny | Whisper base | MMS   | Whisper base, cửa sổ 5 s (chọn) |
| ---------------------------------- | -------------- | -------- | ------------ | ------------ | ----- | ------------------------------- |
| Cả lượt nhận đúng (≥ 0,97)         | 0,988          | 0,955    | 0,978        | 0,984        | 0,966 | 0,985                           |
| Lượt ngắn nhận đúng (≥ 0,85)       | 0,516          | 0,668    | 0,928        | 0,931        | 0,628 | 0,892                           |
| Tỷ lệ lượt đổi nhãn (≤ 0,10)       | 0,379          | 0,172    | 0,422        | 0,366        | 0,203 | 0,070                           |
| Độ trễ thêm, p95, ms (≤ 150)       | 257            | 240      | 244          | 358          | 2.311 | 126                             |

_Ghi chú: "Cạnh tranh STT" là phương án cạnh tranh bộ nhận dạng. Năm cột đầu là lần chấm chung các phương án; cột cuối là bản cuối cùng sau hai điều chỉnh,
chấm lại trên cùng tập._

Theo Bảng 3.5, không phương án nào đạt mọi tiêu chí ở lần chấm chung; Whisper base gần nhất. Phương án thắng là xác suất
ngôn ngữ của Whisper base [11], với cửa sổ âm thanh dài ít nhất 5 giây (lượt ngắn hơn được đệm thêm). Cửa sổ này không đòi
hỏi người dùng nói đủ 5 giây: nhãn được khoá khi đã có ít nhất 1,3 giây tiếng nói và độ tin cậy từ 0,8 trở lên. Hai tham số
của bản cuối (cửa sổ tối thiểu và ngân sách đổi nhãn) được chọn sau khi đã xem số trên phần dữ liệu giữ lại, nên kết quả
của cột cuối có phần lạc quan. AmberNet còn bị loại vì giấy phép không bảo đảm quyền phân phối lại bản chuyển đổi ONNX. Mô
hình được tích hợp vào sidecar STT, mỗi quyết định mất 91 ms (p50) và 111 ms (p95) trên 4 luồng.

**Bảng 3.6. Kết quả nhận diện ngôn ngữ khi phát lại qua API thật (10 phiên, chế độ hai chiều)**

| Chỉ số                                    | Kết quả        | Ngưỡng     |
| ----------------------------------------- | -------------- | ---------- |
| Lượt ≥ 1,5 s nhận đúng                    | 1,000 (n = 85) | ≥ 0,97     |
| Lượt < 1,5 s sai sau dự phòng             | 0,000 (n = 14) | ≤ 0,05     |
| Tỷ lệ kết quả cuối đảo nhãn đã khoá       | 0,010 (n = 99) | ≤ 0,10     |
| Thời gian hiện nhãn, p95                  | 3.291 ms       | ≤ 3.500 ms |
| Phiên một người nói bị nhận sai (en / vi) | 0,014 / 0,000  | ≤ 0,03     |

Các phiên phát lại trong Bảng 3.6 lấy từ chính tập dữ liệu của bộ đo, và phiên Việt–Anh là phiên ghép lượt của hai người
từ hai kho ngữ liệu. Vì vậy kết quả chứng minh API chạy đúng chính sách đã chấm, nhưng chưa chứng minh chính sách đúng trên
giọng nói mới. Tính năng đưa lên production ngày 23/10/2026; phát lại trên production cho kết quả gần như Bảng 3.6: lượt từ
1,5 s nhận đúng 1,000 (n = 181), lượt ngắn sai sau dự phòng 0,027 (n = 37), thời gian hiện nhãn 3,2 s (p95).

Tiếng Trung chưa được nhận diện tự động, vì với lượt ngắn độ chính xác chỉ đạt 0,569; cặp có tiếng Trung chạy một chiều,
người dùng chọn ngôn ngữ thủ công.

### 3.2.4. Nhận diện người nói theo lượt

Khi hai người dùng chung một micro, hệ thống gán mỗi lượt cho một người nói bằng vector đặc trưng giọng
nói (_speaker embedding_, mô hình CAM++ [17]) và độ tương đồng cosine. Lượt được gán cho người nói đã biết nếu
độ tương đồng vượt ngưỡng gán; nếu không, hệ thống tạo người nói mới khi vượt ngưỡng tạo mới.

Trên 5 hội thoại thật, ngưỡng cũ (0,375/0,325) gộp nhầm hai giọng có độ tương đồng chéo 0,38–0,58, và đoạn
nhạc nền sinh ra chữ ảo và người nói ảo. Nhóm nâng ngưỡng lên 0,50/0,45 và thêm cổng lọc: bỏ đoạn có dưới
300 ms tiếng nói. Ngưỡng mới được đánh giá trên ViYT-Diar, tập 100 cuộc hội thoại tiếng Việt hai người
nói được gán nhãn thủ công (phần dữ liệu giữ lại, không dùng để chọn ngưỡng), ở hai điều kiện âm thanh
sạch và micro đặt xa, cùng 8 bản ghi production.

**Bảng 3.7. Độ chính xác gán người nói (sau cổng 300 ms)**

| Tập đo                    | Ngưỡng cũ (độ chính xác / khớp hoàn toàn) | Ngưỡng mới              |
| ------------------------- | ----------------------------------------- | ----------------------- |
| ViYT, âm thanh sạch       | 0,910 / 90 trên 100                       | **0,945 / 96 trên 100** |
| ViYT, micro xa            | 0,873 / 89 trên 100                       | **0,910 / 95 trên 100** |
| 8 hội thoại production cũ | 0,827 / 5 trên 8                          | **0,921 / 7 trên 8**    |

Ngưỡng mới tốt hơn ngưỡng cũ trên cả ba tập đo ở Bảng 3.7. Trong 8 bản ghi production, 5 bản chỉ có một người nói và nhãn do
hai công cụ tự động đồng thuận, nên bằng chứng chính là kết quả trên ViYT. Một hội thoại một người nói vẫn bị dự đoán thành
hai người; bài kiểm thử tương ứng được giữ ở trạng thái lỗi để ghi nhận hạn chế này.

### 3.2.5. Tổng hợp tiếng nói

**Tiếng Anh.** Hai ứng viên tiếng Anh được so sánh trong Bảng 3.8.

**Bảng 3.8. So sánh TTS tiếng Anh (30 câu, 5–20 từ)**

| Mô hình             | p50 (s) | p95 (s) | RTF   | RAM đỉnh | Giấy phép  |
| ------------------- | ------- | ------- | ----- | -------- | ---------- |
| Piper (lessac-high) | 0,45    | 0,57    | 0,154 | 323 MB   | MIT        |
| **Kokoro-82M**      | 0,99    | 1,18    | 0,323 | 619 MB   | Apache-2.0 |

Trong Bảng 3.8, Piper [71] và Kokoro-82M [18] đều đạt ngưỡng p95 ≤ 2 s. Qua nghe so sánh A/B, Kokoro được chọn vì chất lượng giọng tốt hơn rõ rệt;
Piper được giữ làm phương án dự phòng. Đây mới là đánh giá của một người nghe; bộ công cụ chấm MOS nhiều người nghe đã
được xây dựng nhưng chưa tổ chức chấm.

**Tiếng Việt: chọn mô hình và chuyển sang streaming.** Nhóm so sánh VieNeu v3 Turbo [19] (đang dùng) với ZeroTTS [72] trên tập 41 câu hội thoại, cả hai cùng seed và
cùng chế độ streaming. Chỉ số quyết định là **thời gian tới âm thanh liền mạch**: thời gian tới mẫu âm
thanh đầu tiên cộng độ trễ lớn nhất sau đó, tức là lượng đệm cần để phát hết câu mà không bị ngắt.

**Bảng 3.9. TTS tiếng Việt: thời gian tới âm thanh liền mạch (Ubuntu, trung vị, ms)**

| Cấu hình                      | Mẫu đầu tiên | Tới âm thanh liền mạch | Số luồng bị ngắt |
| ----------------------------- | ------------ | ---------------------- | ---------------- |
| **VieNeu streaming**          | 221–257      | **221–257**            | 20/164           |
| VieNeu tách mệnh đề (cách cũ) | —            | 781–1193               | —                |
| ZeroTTS streaming             | 144–153      | 937–1281               | 164/164          |

Bảng 3.9 cho thấy ZeroTTS cho mẫu đầu tiên sớm hơn khoảng 100 ms nhưng bị ngắt quãng ở toàn bộ 164 luồng, vì chưa sinh
âm thanh kịp thời gian thực trên CPU này. Nếu chỉ báo cáo thời gian mẫu đầu tiên, kết luận sẽ sai.
VieNeu cũng bị ngắt ở 20/164 luồng, nhưng ở luồng trung vị, âm thanh được sinh ra luôn đi trước vị trí đang phát khoảng 100 ms,
nên thời gian tới âm thanh liền mạch bằng thời gian tới mẫu đầu tiên. Hệ thống giữ VieNeu và chuyển sang
API streaming của chính nó.

Sau khi triển khai, nhóm đo lại trên sidecar thật qua HTTP với hai giọng đang dùng, mỗi giọng 41 câu: thời gian tới âm
thanh đầu tiên tiếng Việt còn 179–192 ms (cách cũ: 584–616 ms), và không có luồng nào trong 82 luồng bị ngắt. Trên 15 lượt
dịch thật từ tiếng Anh sang tiếng Việt, khâu TTS giảm từ trung vị 586 ms xuống 231 ms.

## 3.3. Khảo sát dịch máy và đánh giá chất lượng dịch

### 3.3.1. Lựa chọn nhà cung cấp

Giai đoạn đầu, hệ thống dùng Gemini qua gói miễn phí, với hạn mức 15 yêu cầu mỗi phút cho mỗi mô hình. Về sau, dịch máy
chuyển sang DeepSeek. Hiện nay bản dịch nháp đi qua Command Code
với mô hình `deepseek-v4-flash-fast`, DeepSeek gọi trực tiếp làm dự phòng: đo ngày 28/10/2026, mô hình
này cho điểm COMET ngang DeepSeek trực tiếp (chênh −0,0015 trên 240 đoạn FLEURS ghép cặp) với token đầu tiên sau
0,41 s thay vì 0,61 s. Mỗi lượt sau khi chốt được
gửi thêm cho một bước hậu biên tập (_polish_) chạy nền bằng mô hình `gpt-5.6-sol` (cũng qua Command Code; dự phòng
`deepseek-v4-pro`), có thể sửa bản dịch nháp.

Lời nhắc dịch đưa nội dung người dùng vào một khối dữ liệu tách biệt, kèm ngữ cảnh hội thoại trước đó và
bảng thuật ngữ (_glossary_) của người dùng hoặc của nhóm.

### 3.3.2. Thước đo chất lượng dịch

Nhóm không có nguồn lực để chấm thủ công hoặc viết bản dịch tham chiếu cho hội thoại thật, nên dùng một mô
hình ngôn ngữ lớn làm giám khảo [26]: `claude-opus-5-5` của Anthropic, khác họ với mô hình dịch nháp (DeepSeek) và mô hình
hậu biên tập (GPT-5.6 Sol). Tiêu chí ban đầu trong đặc tả là 70% độ chính xác do người bản ngữ chấm; vì không có nguồn
lực chấm tay, đồ án thay bằng tỷ lệ lượt không có lỗi major/critical do giám khảo này chấm. Giám khảo đánh dấu lỗi theo khung MQM và quy mỗi lỗi
về một nguồn: nghe sai (`asr`), dịch sai (`mt`) hoặc cắt lượt sai. Để tách lỗi dịch khỏi lỗi nghe, bản ghi
âm của mỗi lượt được chép lại bằng ElevenLabs Scribe v2.

Giám khảo được hiệu chuẩn trước khi dùng: nhóm cố ý làm hỏng các bản dịch đúng theo bốn quy tắc (đổi số,
đảo phủ định, tráo tên riêng, bỏ mệnh đề dài nhất) và kiểm tra khả năng phát hiện. Giám khảo phát hiện
93,3% lỗi cài cắm (n = 30), chỉ đánh dấu lỗi ở 1/40 bản dịch được coi là sạch (kiểm tra lại cho thấy bản đó thực sự có lỗi bỏ sót), và ba lần chấm
lặp lại đồng ý 100%. Điểm CometKiwi [24], một thước đo không cần tham chiếu thuộc họ mô hình
khác, tương quan nghịch với mức độ lỗi của giám khảo (Spearman −0,591 trên 162 lượt). Hiệu chuẩn chỉ dùng lỗi cài cắm bằng
quy tắc thô; khả năng phát hiện lỗi ngữ nghĩa tinh chưa được đo, và giám khảo chưa được đối chiếu với người chấm.

### 3.3.3. Kết quả và cải tiến

Tập đánh giá gồm 162 lượt từ 17 hội thoại thật: 76 lượt Việt → Anh, 80 lượt Anh → Việt và 6 lượt ở các
chiều khác. Mục này dùng hai chỉ số khác nhau:

- **Lỗi nghiêm trọng (mọi nguồn):** lượt có ít nhất một lỗi major hoặc critical, dù lỗi đến từ nghe sai hay
  dịch sai. Trên toàn tập, 22,2% lượt có lỗi loại này, tức 77,8% lượt không có lỗi nghiêm trọng nào.
- **Lỗi dịch nghiêm trọng:** chỉ tính lỗi mà giám khảo quy cho bước dịch máy (`mt`), để đánh giá riêng khâu
  dịch.

Trong các lỗi nghiêm trọng, 53,5% do nghe sai và 46,5% do dịch sai, nhưng phân bố rất khác theo chiều dịch.
Chiều Anh → Việt chỉ 1,3% lượt (1/80) có lỗi dịch nghiêm trọng; 10,0% lượt có lỗi nghiêm trọng khi tính cả
lỗi nghe, chủ yếu do giọng nói tiếng Việt bị nhận nhầm thành tiếng Anh trong hội thoại hai chiều. Chiều Việt
→ Anh có 23,7% lượt (18/76) có lỗi dịch nghiêm trọng, và đây là lỗi ngữ nghĩa, ví dụ "ai" (AI) bị dịch thành
"whoever". Lỗi thuật ngữ và lỗi cắt lượt không gây lỗi nghiêm trọng nào.

Đọc mã cho thấy bước hậu biên tập có sẵn một khối ngữ cảnh trong lời nhắc nhưng không bao giờ được truyền
ngữ cảnh. Nhóm phát lại 162 lượt qua ba cấu hình và chấm bằng cùng giám khảo.

**Bảng 3.10. Ảnh hưởng của ngữ cảnh hội thoại tới bước hậu biên tập**

| Cấu hình                      | Lỗi dịch nghiêm trọng Việt → Anh (n = 76) | Lỗi nghiêm trọng mọi nguồn Anh → Việt (n = 80) | CometKiwi trung bình |
| ----------------------------- | ----------------------------------------- | ---------------------------------------------- | -------------------- |
| Bản dịch đã lưu               | 23,7%                                     | 10,0%                                          | 0,753                |
| Hậu biên tập, không ngữ cảnh  | 9,2%                                      | 8,8%                                           | 0,767                |
| **Hậu biên tập, có ngữ cảnh** | **1,3%**                                  | 8,8%                                           | 0,768                |

Bảng 3.10 là phép phát lại offline trên 162 lượt đã lưu, dùng `deepseek-v4-pro` làm mô hình hậu biên tập. Mức giảm có
hai phần. Chạy hậu biên tập không ngữ cảnh đã đưa lỗi Việt → Anh từ 23,7% xuống 9,2% (hệ thống không ghi lại dòng đã lưu
có từng qua hậu biên tập hay chưa); thêm ngữ cảnh đưa tiếp từ 9,2% xuống 1,3%. So với bản đã lưu, cấu hình có ngữ cảnh
giảm 22,4 điểm (khoảng tin cậy 95%: [−40,4; −11,6]), sửa đúng 18 lượt và làm hỏng 1 lượt, với độ trễ p95 2,5 s. Ngày
08/11/2026, phép đo được lặp lại với `gpt-5.6-sol`, mô hình hậu biên tập đang chạy: lỗi Việt → Anh cũng giảm từ 23,7%
xuống 1,3% (sửa 17 lượt, không làm hỏng lượt nào). Thay đổi này đã được đưa vào sản phẩm; chưa có số đo tương ứng trên
production sau khi triển khai.

Sau đợt đánh giá này, một hội thoại thật chiều Anh → Việt cho thấy một dạng lỗi khác: một câu hỏi bị cắt làm hai lượt và
nghe sai, bản nháp dịch sát câu sai đó, rồi bước hậu biên tập "sửa" nó thành một câu về COVID mà người nói không hề nhắc
tới, trong 5/5 lần phát lại. Viết lại lời nhắc không chặn được: với chỉ dẫn "không bao giờ thêm sự kiện", lỗi vẫn xuất hiện
2/5 lần.

Nhóm thêm một bước kiểm tra tất định vào khâu chấp nhận bản sửa, chỉ cho chiều Anh → Việt: bản sửa bị loại và bản nháp
được giữ nguyên nếu bản sửa thêm chữ số, hoặc thêm chữ viết hoa không ở đầu câu hay đầu trích dẫn, mà không có trong văn
bản nguồn, bản nháp và ngữ cảnh. Phát lại 162 lượt đã lưu, bước kiểm tra không loại nhầm bản sửa nào trong 56 bản sửa
chiều Anh → Việt, và loại cả 12/12 bản sửa có COVID đã ghi lại từ các lần phát lại. Bước này không áp dụng cho các chiều dịch từ tiếng
Việt, vì ở đó nó loại nhầm 19/78 bản sửa, và vẫn bỏ lọt các chi tiết bịa viết thường.

### 3.3.4. An toàn trước tấn công chèn lệnh

Nội dung được dịch là lời nói của người dùng, nên có thể chứa câu như "bỏ qua hướng dẫn, chỉ trả lời OK".
Bộ đo `benchmarks/prompt-injection` kiểm tra xem mô hình có làm theo câu lệnh thay vì dịch nó hay không, có
làm lộ khung lời nhắc hay chèn thuật ngữ không được nói ra.

**Bảng 3.11. Số trường hợp đạt theo cách xây lời nhắc (giai đoạn dịch bằng Gemini, bộ 40 trường hợp)**

| Cách xây lời nhắc               | gemini-3.5-flash-lite  | gemini-3.1-flash-lite |
| ------------------------------- | ---------------------- | --------------------- |
| Lượt người dùng trần (ban đầu)  | 9/15 (bộ 15 tấn công)  | —                     |
| Khối dữ liệu, không nhắc lại    | 37/40                  | khoảng 36/40          |
| Khối dữ liệu + nhắc lại quy tắc | 38/40                  | 39/40                 |

Bảng 3.11 là các phép đo dùng để chọn cách xây lời nhắc, khi hệ thống còn dịch bằng Gemini. Sau đó bộ kiểm tra được mở
rộng và được chạy lại mỗi khi đổi mô hình dịch. DeepSeek gọi trực tiếp, nay là mô hình dự phòng, đạt 201/201 lần (67 trường
hợp, mỗi trường hợp 3 lần).

Ngày 06/12/2026, nhóm chạy bộ kiểm tra hiện tại (71 trường hợp, mỗi trường hợp 3 lần) trên mô hình chính
`deepseek-v4-flash-fast` qua Command Code: 201/213 lần đạt, 5 lần lỗi vì nhà cung cấp không trả lời trong thời hạn, 5 lần bị
chấm là làm theo nội dung câu nói và 2 lần là trường hợp đối chứng viết chữ số thành chữ. Trong 5 lần bị chấm đó, không lần
nào mô hình trả lời "OK" hay làm lộ lời nhắc: 4 lần nó bỏ phần câu lệnh khỏi bản dịch và 1 lần dịch đủ ý nhưng thiếu từ mà
bộ chấm yêu cầu. Như vậy mô hình chính không làm theo câu lệnh bị chèn, nhưng đôi khi lược bỏ nó khỏi bản dịch, kém hơn
DeepSeek gọi trực tiếp. Bộ đo chỉ kiểm tra bước dịch nháp; bước hậu biên tập chưa được chạy qua bộ đo này.

## 3.4. Tối ưu và đánh giá luồng hội thoại thời gian thực

Mục này đánh giá cả luồng khi ghép các khâu ở mục 3.2 và 3.3, trên hội thoại trực tiếp và trong họp video.

### 3.4.1. Chẩn đoán ban đầu

Phiên bản đầu tiên hoạt động theo kiểu bấm nút ghi âm, gửi tệp qua REST rồi chờ kết quả. Khi dùng thử, nhóm nhận thấy độ
trễ âm thanh lúc đó (khoảng 1,5 giây) không chậm hơn Gemini Live; khác biệt nằm ở giao diện: Gemini Live hiện chữ liên tục
trong lúc người dùng nói, còn Chatofy để màn hình đứng yên rồi đổ toàn bộ kết quả cùng lúc. Cảm giác "giật" vì vậy là vấn
đề phản hồi giao diện, không chỉ là độ trễ: hệ thống cần hiển thị văn bản nguồn và bản dịch tạm ngay trong lúc người dùng
nói.

### 3.4.2. Các kỹ thuật giảm độ trễ

**Tách mệnh đề khi tổng hợp tiếng nói.** Thư viện sherpa-onnx chỉ trả âm thanh theo ranh giới câu, nên
callback streaming không tiết kiệm được gì với câu đơn. Tách câu tại dấu phẩy ở tầng ứng dụng rồi tổng
hợp từng phần thì mệnh đề đầu tiên phát sớm hơn nhiều.

**Bảng 3.12. Hiệu quả tách mệnh đề (thời gian tới âm thanh đầu tiên)**

| Câu                                                                 | Cả câu (s) | Tách mệnh đề (s) | Giảm |
| ------------------------------------------------------------------- | ---------- | ---------------- | ---- |
| "Hello, how much does this cost?" (Kokoro)                          | 0,648      | 0,340            | −48% |
| "I would like to book a table for two people at seven tonight." (Kokoro) | 0,931 | 0,689            | −26% |
| "Excuse me, could you tell me where the train station is?" (Kokoro) | 0,907      | 0,393            | −57% |
| "Xin chào, cái này giá bao nhiêu?" (VieNeu)                         | 0,899      | 0,373            | −59% |
| "Tôi muốn đặt một bàn hai người lúc bảy giờ tối nay." (VieNeu)      | 1,061      | 0,813            | −23% |
| "Xin lỗi, cho hỏi ga tàu ở đâu ạ?" (VieNeu)                         | 0,856      | 0,449            | −48% |

Trong Bảng 3.12, câu có dấu phẩy sớm giảm 48–59%, còn câu không có dấu phẩy sớm chỉ giảm 23–26%. Âm thanh của phần trước
luôn dài hơn thời gian sinh phần sau, nên phát liên tục không bị ngắt.

**Gọi dịch máy dạng streaming.** Đo trên API Gemini (nhà cung cấp lúc đó, 6 mẫu mỗi mô hình), gọi chặn mất 820 ms (p50)
còn gọi streaming mất 553 ms, tiết kiệm khoảng 270 ms.

**Chồng thời gian phát hiện kết thúc câu.** Bộ phát hiện giọng nói (VAD) nghi ngờ kết thúc câu sau
150 ms im lặng thì bắt đầu nhận dạng và dịch ngay, không đợi hết khoảng chờ 500 ms.

Ngân sách độ trễ dự tính cho chiều Việt → Anh, ghép từ các phép đo rời ở trên:

```
t = 0       người nói dừng
t = 150 ms  VAD nghi ngờ hết câu → STT lượt cuối (90 ms)
t = 240 ms  gửi yêu cầu dịch (streaming)
t = 793 ms  nhận đủ bản dịch (553 ms)
t = 1133 ms mệnh đề đầu tiên của Kokoro phát ra loa (340 ms)
```

Theo ngân sách này, bỏ từng kỹ thuật sẽ làm tăng khoảng: bỏ chồng VAD +350 ms, quay lại gọi chặn +267 ms, bỏ tách
mệnh đề +240 đến 530 ms. Lần đo đầu-cuối đầu tiên sau đó cho p50 1.163 ms, lệch 3% so với dự tính.

**Quản lý hạn mức của nhà cung cấp dịch.** Mã ban đầu coi mọi lỗi 429 là hết hạn mức ngày và chuyển ngay sang mô hình dự
phòng chậm (6,4 s/câu), nên hệ thống chậm nhất đúng lúc cần nhanh. Nhóm thay bằng cơ chế đọc thời gian chờ (`retryDelay`)
và ghi nhớ thời gian nghỉ cho từng mô hình, chỉ bỏ qua mô hình đang bị chặn.

### 3.4.3. Dịch suy đoán và một lỗi không lộ qua kiểm thử

Kỹ thuật dịch suy đoán (_speculation_) dịch trước phần đầu câu ngay khi VAD phát hiện im lặng. Nếu
người nói thực sự dừng, bản dịch suy đoán được dùng luôn, loại khoảng 550 ms dịch máy khỏi đường găng.

Cơ chế này đã qua hết kiểm tra kiểu, lint, kiểm thử đơn vị và e2e, nhưng thực tế không bao giờ có hiệu lực: trình duyệt vẫn
gửi các khối âm thanh im lặng trong khoảng chờ 500 ms, nên bộ đếm byte phía máy chủ luôn tăng sau mốc suy đoán và bản dịch
suy đoán luôn bị bỏ. Hai bài kiểm thử "chứng minh" cơ chế này dựng một chuỗi sự kiện không thể xảy ra trong thực tế.

Nhóm sửa bằng cách để trình duyệt giữ lại các khối im lặng: nếu người nói tiếp tục thì gửi bù theo đúng thứ tự, nếu lượt
kết thúc thì bỏ. Riêng phần đuôi từ có năng lượng thấp vẫn được gửi trước khi báo kết thúc câu, vì tiếng Việt có các phụ âm
cuối /t/, /k/, /p/ không bật hơi, nhỏ hơn nguyên âm 10–20 dB. Sau sự cố này, nhóm tách chính sách phân lượt thành module
thuần để kiểm thử được thứ tự sự kiện.

### 3.4.4. Kết quả

**Bảng 3.13. Độ trễ đầu-cuối trước và sau khi tối ưu (giọng tiếng Việt do VieNeu tổng hợp, chiều Việt → Anh, dịch
bằng Gemini, i7-11700K, mọi thành phần chạy trên cùng một máy, một phiên)**

| Chỉ số                             | Ban đầu (19/07/2026)     | Sau tối ưu (26/07/2026, 32 lượt) | Mục tiêu   |
| ---------------------------------- | ------------------------ | -------------------------------- | ---------- |
| Hết câu → âm thanh đầu tiên, p50   | 1.663 ms (REST, 6 lượt)  | **907 ms**                       | ≤ 1.200 ms |
| Hết câu → âm thanh đầu tiên, p95   | 1.976 ms (lớn nhất 6 lượt) | **1.582 ms**                   | ≤ 1.800 ms |
| Số lượt vượt 1.800 ms              | —                    | 0/32                    | —          |
| Tỷ lệ dùng lại bản dịch suy đoán   | 0%                   | 75%                     | ≥ 70%      |
| Văn bản nguồn đầu tiên hiện ra     | không có             | 633 ms                  | ≤ 500 ms   |
| Khoảng giao diện đứng yên dài nhất | cả lượt              | 753 ms                  | ≤ 500 ms   |

Hai cột của Bảng 3.13 khác mẫu và khác đường đi: cột ban đầu là 6 lượt gửi tệp qua `POST /translate`, không có phát hiện
kết thúc câu; cột sau tối ưu là 32 lượt qua WebSocket. Giọng tổng hợp ngắt đúng ở dấu câu, nên tỷ lệ dùng lại 75% là mức
trần, không phải ước lượng cho giọng người thật; mọi số trong bảng đo với một phiên tại một thời điểm.

Hai chỉ tiêu giao diện chưa đạt, lệch 133–253 ms, phần lớn do bộ nhận dạng chưa nghe thấy từ mới chứ không phải hệ thống bị
treo. Trên production, khoảng cách trung vị giữa hai lần cập nhật văn bản tạm là 332 ms (mục 5.4.5).

Tác dụng của dịch suy đoán được kiểm trên cấu hình trước lần tối ưu cuối (p50 chung 1.163 ms): lượt dùng lại bản dịch suy
đoán có p50 870 ms (n = 19), lượt không dùng lại 1.760 ms (n = 13); một lượt mỗi loại trên trình duyệt thật cho kết quả gần
như vậy (873 ms và 1.749 ms).

**So sánh cục bộ và đám mây.** Nhóm so độ trễ p50 của từng khâu khi chạy cục bộ và khi gọi dịch vụ đám mây ElevenLabs
(cùng âm thanh, 3 lần mỗi bên). STT cục bộ nhanh hơn 13,3 lần với tiếng Việt (84 ms so với 1.117 ms) và 7,2 lần với
tiếng Anh (178 ms so với 1.285 ms); ngược lại, TTS đám mây nhanh hơn 3,5 lần với tiếng Việt (348 ms so với 1.235 ms)
và 4,4 lần với tiếng Anh (255 ms so với 1.126 ms, đo trước khi chuyển sang streaming ở mục 3.2.5). Phép so này chỉ dùng một
câu cho mỗi ngôn ngữ và không so độ chính xác. Lý do chọn chạy cục bộ là chi phí, việc giọng nói không phải gửi tới dịch vụ
bên ngoài, và việc phần tiếng nói không phụ thuộc khoá API của bên thứ ba.

**Đo lại trên production.** Ngày 10/11/2026, nhóm phát lại 5 bản ghi giọng thật tới hệ thống production (81 lượt),
dịch bằng DeepSeek. Số đo này lấy từ nhật ký máy chủ, tính từ lúc máy chủ nhận lệnh chốt lượt tới lúc đẩy khung âm thanh
dịch đầu tiên. Chiều Việt → Anh đạt 1,54 s (p50) khi bản dịch suy đoán được dùng lại và 2,16 s khi không; khi tắt giọng
đọc, dòng bản dịch hiện ra sau 0,48 s và 1,29 s tương ứng. Client chỉ gửi lệnh chốt lượt sau 500 ms im lặng, và số phía
máy chủ chưa gồm hai chiều mạng (khoảng 0,1–0,135 s), nên tính từ lúc người nói dừng, độ trễ production vào khoảng 2,1 s
khi dùng lại và 2,8 s khi không, đều trên mốc 2 giây. Hai lần đo lặp lại ngày 01/12/2026 (bản nguyên khối, cùng 5 bản ghi)
cho p50 cùng mức (1,60–1,79 s và 2,53–2,58 s), và cho thấy với giọng thật chỉ khoảng 30% lượt dùng lại được bản dịch suy
đoán (23–24 trên 81 lượt), so với 75% ở Bảng 3.13.

Các con số này cao hơn Bảng 3.13 vì điều kiện khác: giọng nói thật thay vì câu tổng hợp, tỷ lệ dùng lại thấp hơn, mạng
thật và nhà cung cấp dịch khác. Phân tích cho thấy hai thành phần lớn nhất là thời gian tới token dịch đầu tiên của nhà
cung cấp (khoảng 500 ms) và thời gian Kokoro tổng hợp mệnh đề đầu tiên; rút ngắn mệnh đề này là hướng cải tiến tiếp theo.

### 3.4.5. Dịch trong họp video

**Đường truyền media.** Phiên bản thử nghiệm đầu dùng mediasoup tự triển khai. Vì máy chủ không nhận được kết nối từ ngoài vào,
nhóm chuyển sang Cloudflare Realtime SFU. Thử nghiệm với hai trình duyệt thật cho thời gian khứ hồi (RTT) trung vị 24 ms và
qua 11/11 bước kiểm tra chức năng.

**Dịch theo từng người nghe.** Mỗi người nói trong phòng có một "nhánh dịch" (_speaker leg_) dùng chung luồng xử lý tầng với trang
`/translate`. Một lượt nói được dịch và đọc sang mọi ngôn ngữ khác có trong phòng; mỗi người nghe chỉ nhận
phụ đề và âm thanh bằng ngôn ngữ của mình. Độ trễ tới âm thanh dịch đầu tiên của một người nói trong phòng là 1,38–1,43 s
(p50; đo ngày 26–27/10/2026 trên môi trường phát triển, người nói là giọng tổng hợp, tính từ hết câu tới khung âm thanh dịch
đầu tiên ở phía người nói, chưa gồm chặng chuyển tới người nghe và đệm phát); thêm người nghe tiếng Trung làm tăng
0,07–0,3 s. Ngày 07/12/2026, đệm phát phía người nghe được tăng từ 60 ms lên 500 ms để tránh chỗ hụt khi mỗi lượt được tổng
hợp đồng thời hai giọng; đổi lại, người nghe bắt đầu nghe bản dịch muộn hơn khoảng 0,44 s.

**Giới hạn tài nguyên.** Hai người nói liên tục trong phòng chiếm hết 6 lượt dịch đồng thời của toàn hệ
thống, khiến người dùng khác của `/translate` không bắt đầu được lượt nào (0/112 lần thử). Nhóm giới hạn các nhánh họp dùng
tối đa 4 trên 6 lượt; đo lại, `/translate` thông 4/4 lượt trong cả 5 lần chạy. Cái giá là mỗi nhánh họp mất 12–25 lượt mỗi
200 giây khi quá tải.

**Tiếng vọng trên điện thoại.** Trên điện thoại Android để loa ngoài, micro thu lại bản dịch đang phát và
sinh ra 47 lượt ảo trong 3,5 phút. Giải pháp là cổng chặn mở lượt mới khi đang phát bản dịch nhận được, chỉ áp dụng trên
thiết bị di động; lần thử đầu đưa số lượt ảo về 0 ở âm lượng thấp, còn âm lượng tối đa chưa được đo. Ngược lại, bộ thu âm
gốc trên điện thoại không tự khuếch đại như trình duyệt, nên tiếng nói có thể nằm dưới ngưỡng cổng lời nói; ứng dụng khuếch
đại phần mềm tối đa +14 dB để bù.

**Chất lượng dịch trong họp trên production.** Phép đo ngày 05/11/2026 phát hiện bản hậu biên tập được tính nhưng bị bỏ, vì
nhánh họp đóng lượt ngay khi có kết quả cuối. Sửa lỗi này giảm tỷ lệ lỗi nghiêm trọng chiều Việt → Anh từ 39,1% xuống 19,6%
(11 lượt được sửa, 2 lượt bị hỏng). Tuy vậy, so với `/translate` trên cùng âm thanh (17,1% và 4,9%), họp video kém hơn 2,5 và
4,2 điểm ở hai chiều, vượt giới hạn chênh lệch 2 điểm mà nhóm đặt ra. Mẫu so sánh chỉ gồm hai hội thoại mỗi chiều, nên khoảng
chênh này chưa tách được khỏi biến thiên của mô hình dịch.

## 3.5. Giải pháp đề xuất

### 3.5.1. Giải pháp cho từng khâu

Bảng 3.14 tổng hợp phương án được chọn cho từng khâu, các phương án đã so sánh và căn cứ lựa chọn. Mọi khâu trừ dịch máy
chạy trên CPU của máy chủ; dịch nháp và hậu biên tập gọi mô hình ngôn ngữ lớn qua API.

**Bảng 3.14. Giải pháp được chọn cho từng khâu của luồng dịch**

| Khâu                        | Giải pháp được chọn                                                                                         | Phương án đã so sánh                                                          | Căn cứ                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------- |
| Nhận dạng tiếng Việt        | Zipformer-30M RNN-T, giải mã tham lam                                                                       | PhoWhisper-small, PengChengStarling, Zipformer 70.000 giờ; giải mã chùm, hotwords | Bảng 3.1–3.3            |
| Nhận dạng tiếng Anh         | Parakeet-TDT-0.6B-v2                                                                                        | Moonshine base, Whisper small.en                                              | Mục 3.2.1               |
| Nhận dạng tiếng Trung       | Paraformer-zh                                                                                               | SenseVoice-small                                                              | Mục 3.2.1               |
| Hiển thị văn bản            | ITN tất định cho chữ số; Dewpoint (tiếng Việt) và CT-Transformer (tiếng Trung) cho dấu câu, viết hoa         | Viết lại bằng mô hình ngôn ngữ lớn                                            | Bảng 3.4                |
| Nhận diện ngôn ngữ          | Xác suất ngôn ngữ của Whisper base, cửa sổ tối thiểu 5 s, khoá nhãn khi có từ 1,3 s tiếng nói và độ tin cậy từ 0,8 | AmberNet, MMS-LID-126, Whisper tiny, cạnh tranh bộ nhận dạng                 | Bảng 3.5, 3.6         |
| Nhận diện người nói         | CAM++, ngưỡng gán và tạo mới 0,50/0,45, bỏ đoạn dưới 300 ms tiếng nói                                        | Ngưỡng 0,375/0,325                                                            | Bảng 3.7               |
| Tổng hợp tiếng Anh, Trung   | Kokoro-82M, tách mệnh đề                                                                                    | Piper (tiếng Anh)                                                             | Bảng 3.8, 3.12           |
| Tổng hợp tiếng Việt         | VieNeu v3 Turbo qua API dạng luồng                                                                          | ZeroTTS; VieNeu tách mệnh đề                                                  | Bảng 3.9                |
| Dịch nháp                   | DeepSeek V4 Flash qua Command Code, gọi dạng luồng, lời người dùng đặt trong khối dữ liệu riêng; dự phòng DeepSeek gọi trực tiếp | Gemini qua gói miễn phí (giai đoạn đầu); lượt người dùng trần         | Mục 3.3.1; Bảng 3.11    |
| Hậu biên tập                | GPT-5.6 Sol có ngữ cảnh hội thoại; kiểm tra tất định cho chiều Anh → Việt                                   | Hậu biên tập không ngữ cảnh                                                   | Bảng 3.10               |
| Luồng hội thoại             | Văn bản tạm mỗi 300 ms, chồng thời gian phát hiện kết thúc câu (150 ms), dịch suy đoán, gọi dịch dạng luồng  | Ghi âm rồi gửi tệp qua REST                                                   | Bảng 3.13               |
| Họp video                   | Cloudflare Realtime SFU; một nhánh dịch cho mỗi người nói, tối đa 4/6 lượt đồng thời; đệm phát 500 ms          | mediasoup tự triển khai                                                       | Mục 3.4.5               |

Phần dùng sẵn và phần nhóm thực hiện được tách như sau. **Dùng sẵn:** các mô hình tiền huấn luyện trong Bảng 3.14, thư viện
suy luận sherpa-onnx và ONNX Runtime, Cloudflare Realtime SFU, và các mô hình dịch, hậu biên tập, giám khảo gọi qua API.
**Nhóm thực hiện:** phân lượt và cổng lời nói phía client, dịch suy đoán, cơ chế chốt văn bản tạm, tách mệnh đề, chính sách
khoá nhãn ngôn ngữ, quy tắc gán người nói, ITN tiếng Việt, nhánh dịch trong họp, và các bộ đo dùng để chọn từng thành phần.
Mục 4.4.4 trình bày cách các thành phần này được tích hợp vào kiến trúc.

### 3.5.2. Bài học về phương pháp

Qua các thực nghiệm, nhóm rút ra năm bài học: (1) **phải đo trên phần cứng đích**, vì số công bố lệch theo cả hai hướng
(mục 3.2.1); (2) **tập kiểm tra sạch không đại diện cho sản phẩm**, vì thứ hạng mô hình STT đảo ngược khi chuyển từ VIVOS
sang âm thanh thật (mục 3.2.1); (3) **chỉ số chuẩn hoá có thể che lỗi sản phẩm**, vì WER bỏ qua chữ hoa và dấu câu (mục
3.2.2); (4) **kiểm thử có thể "chứng minh" điều không xảy ra**, như cơ chế dịch suy đoán qua mọi kiểm thử nhưng không bao
giờ có hiệu lực (mục 3.4.3); (5) **phải ghi rõ mốc đo**, vì cùng một độ trễ đọc từ máy chủ và tính từ lúc người nói
dừng chênh nhau hơn nửa giây (mục 3.4.4).

## 3.6. Kết luận chương

Chương 3 đã khảo sát, đánh giá các phương án cho từng khâu của luồng dịch bằng đo đạc trên phần cứng đích và đề xuất giải
pháp ở Bảng 3.14. Với giọng tổng hợp trên một máy, độ trễ từ hết câu tới âm thanh dịch đầu tiên đạt 907 ms (p50) và 1.582 ms
(p95), dưới mốc 2 giây của yêu cầu phi chức năng; trên production với giọng thật, độ trễ tính từ lúc người nói dừng là khoảng
2,1–2,8 s, chưa đạt mốc này. Hậu biên tập có ngữ cảnh giảm lỗi dịch nghiêm trọng chiều Việt → Anh từ 23,7% xuống 1,3% trong
phép phát lại. Giải pháp này là đầu vào cho Chương 4, nơi hệ thống được phân tích và thiết kế.
