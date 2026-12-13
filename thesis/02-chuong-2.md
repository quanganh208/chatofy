# CHƯƠNG 2. KHẢO SÁT VÀ ĐÁNH GIÁ PHƯƠNG PHÁP DỊCH THOẠI THỜI GIAN THỰC

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Mọi số liệu lấy từ docs/development-journey.md và benchmarks/*/README.md tại commit cc8585f7.
- [HÌNH 3.x] là chỗ cần chèn hình; mô tả nằm ngay trong ngoặc.
- Trích dẫn đã đánh số theo IEEE, khớp với 06-tai-lieu-tham-khao.md.
-->

Chương này khảo sát và đánh giá các phương pháp cho từng khâu của luồng dịch thoại thời gian thực trên máy tính không
có GPU: nhận dạng và tổng hợp tiếng nói, nhận diện ngôn ngữ và người nói, dịch máy, và các kỹ thuật giảm độ trễ của
cả luồng. Mỗi phương án được đo trên phần cứng đích trước khi chọn. Các mô hình nhận dạng và tổng hợp tiếng nói là mô
hình tiền huấn luyện mã nguồn mở; đóng góp của nhóm nằm ở việc chọn mô hình bằng đo đạc, kỹ thuật ghép nối thành luồng
thời gian thực, và phương pháp đánh giá. Kết quả của chương là giải pháp ở mục 2.5, làm đầu vào cho phân tích và thiết
kế hệ thống ở Chương 3.

## 2.1 Phương pháp khảo sát và đánh giá

### 2.1.1 Luồng xử lý dạng tầng

Chatofy dùng kiến trúc tầng (_cascade_) gồm ba bước: nhận dạng tiếng nói (STT), dịch máy (MT) và tổng
hợp tiếng nói (TTS). Client (trang web, tiện ích hoặc ứng dụng di động) thu âm, gửi khung âm thanh qua
WebSocket `/ws/translate` tới máy chủ NestJS. Máy chủ gọi hai dịch vụ phụ (_sidecar_) chạy cục bộ trên CPU: `local-stt` (cổng 8002) và
`local-tts` (cổng 8003). Riêng bước dịch máy gọi dịch vụ đám mây. Hình 2.1 thể hiện luồng xử lý này.

![Hình 2.1. Luồng xử lý dạng tầng của một lượt dịch](hinh/hinh-3-1-luong-xu-ly-tang.png)

_Nguồn: nhóm thực hiện._

Kiến trúc tầng được chọn thay cho mô hình dịch giọng nói đầu-cuối (_speech-to-speech_) vì ba lý do.
Thứ nhất, mỗi khâu thay được độc lập qua một giao diện chung (`SttProvider`, `TranslationProvider`,
`TtsProvider`). Thứ hai, văn bản trung gian dùng được cho phụ đề, lịch sử và biên bản họp. Thứ ba,
nhóm đã dùng thử Gemini Live [1] (một mô hình dịch giọng nói trực tiếp), từng chạy cho họp video đến tháng 10/2026;
tại thời điểm đó mô hình này không nhận tiếng Trung, ngôn ngữ thứ ba của Chatofy. So sánh với Gemini Live là nhận xét khi
dùng thử, không phải một phép đo: bộ đo `benchmarks/live-translate` đã được dựng nhưng chưa chạy đủ để báo cáo.

### 2.1.2 Môi trường và nguyên tắc đo

Các phép đo chạy trên máy tính để bàn dùng Intel Core i7-11700K (8 nhân vật lý), 32 GB RAM, không
dùng GPU. Giai đoạn đầu dùng Windows 11; từ tháng 9/2026 máy chuyển sang Ubuntu. Các bảng số liệu ghi
rõ hệ điều hành khi điều kiện khác nhau.

Nhóm áp dụng bốn nguyên tắc cho mọi thực nghiệm:

1. **Đo trên phần cứng đích, không dựa vào số công bố.** Mỗi bộ đo là một dự án độc lập trong thư mục
   `benchmarks/`, không được ứng dụng import.
2. **Đặt ngưỡng trước khi đo.** Ví dụ, STT phải có hệ số thời gian thực RTF ≤ 0,3 và độ trễ p95 ≤ 2 s.
3. **Đo lại sau mỗi lần sửa.** Một thay đổi trông như cải tiến chỉ được giữ khi số đo xác nhận.
4. **Ghi cỡ mẫu cạnh mọi con số** và nêu rõ giới hạn của phép đo.

### 2.1.3 Các chỉ số đánh giá

- **WER / CER** (_word / character error rate_): tỷ lệ lỗi từ / ký tự của STT, tính bằng tổng số
  thay thế, xoá và chèn chia cho số từ (ký tự) tham chiếu.
- **RTF** (_real-time factor_): thời gian xử lý chia cho độ dài âm thanh. RTF < 1 nghĩa là xử lý nhanh
  hơn thời gian thực.
- **p50 / p95**: trung vị và phân vị 95 của độ trễ.
- **TTFA** (_time to first audio_): thời gian từ khi gửi yêu cầu đến khi có mẫu âm thanh đầu tiên.
- **Độ trễ đầu-cuối**: từ lúc người nói dừng đến lúc âm thanh dịch đầu tiên phát ra. Một số phép đo trên production
  chỉ có số phía máy chủ, tính từ lúc máy chủ nhận lệnh chốt lượt; client gửi lệnh này sau 500 ms im lặng, nên các số
  đó được ghi rõ mốc và quy đổi khi so với mục tiêu.
- **Độ chính xác nhận diện ngôn ngữ**: tỷ lệ lượt nói được gán đúng ngôn ngữ.
- **Tỷ lệ lỗi dịch nghiêm trọng**: tỷ lệ lượt có ít nhất một lỗi mức _major_ hoặc _critical_ theo
  khung MQM, do một mô hình ngôn ngữ lớn đã hiệu chuẩn chấm (mục 2.3).

## 2.2 Khảo sát các mô hình xử lý tiếng nói

Mục này khảo sát các mô hình cho năm khâu xử lý tiếng nói theo thứ tự trong luồng: nhận dạng tiếng nói, hiển thị văn
bản, nhận diện ngôn ngữ, nhận diện người nói và tổng hợp tiếng nói.

### 2.2.1 Nhận dạng tiếng nói

**Khảo sát và lựa chọn ban đầu.** Ràng buộc đặt ra trước khi khảo sát: chạy trên CPU, RTF ≤ 0,3 với câu dài 5–10 giây, giấy phép dùng
được cho đồ án học thuật. Kết quả khảo sát cho thấy không có một mô hình đa ngôn ngữ nào đáp ứng được:
Whisper large-v3 quá chậm trên CPU, Parakeet v3 không có tiếng Việt, Moonshine [49] chỉ có tiếng Anh. Vì
vậy hệ thống dùng một mô hình chuyên biệt cho mỗi ngôn ngữ, chọn qua một bộ đăng ký (_registry_) theo
mã ngôn ngữ.

Hai tập kiểm tra được dùng: VIVOS test [50] cho tiếng Việt và LibriSpeech test-clean [51] cho tiếng Anh, mỗi
tập 50 câu, chọn ngẫu nhiên với seed 42. Mỗi mô hình chạy trong một tiến trình riêng, có một lượt làm
nóng không tính giờ, và chạy hai lần để kiểm tra độ dao động.

**Bảng 2.1. Kết quả đo STT ban đầu (50 câu mỗi ngôn ngữ, Windows 11, 8 luồng, INT8)**

| Mô hình                           | Ngôn ngữ | WER (%)  | RTF       | p95 (s) | RAM đỉnh | Ngưỡng RTF ≤ 0,3 |
| --------------------------------- | -------- | -------- | --------- | ------- | -------- | ---------------- |
| **Zipformer-30M (sherpa-onnx)**   | vi       | **5,38** | **0,017** | 0,09    | 223 MB   | Đạt              |
| PhoWhisper-small (faster-whisper) | vi       | 7,71     | 0,332     | 1,40    | 972 MB   | **Không đạt**    |
| Moonshine base (sherpa-onnx)      | en       | 3,86     | 0,040     | 0,34    | 418 MB   | Đạt              |
| Whisper small.en (faster-whisper) | en       | 3,74     | 0,228     | 1,47    | 552 MB   | Đạt              |

_Nguồn: kết quả đo của nhóm._

Theo Bảng 2.1, với tiếng Việt, Zipformer không kém PhoWhisper về độ chính xác (WER 5,38% so với 7,71%; 50 câu là
mẫu nhỏ, chênh 2,3 điểm tương đương khoảng 13 từ), nhanh hơn khoảng 20 lần và chỉ dùng một phần tư bộ nhớ; quyết định
dựa chủ yếu vào tốc độ. Với tiếng Anh, Moonshine và Whisper small.en chênh nhau
0,12 điểm WER (trong khoảng nhiễu) nhưng Moonshine nhanh hơn 5,7 lần, nên được chọn ban đầu.

Phép đo này cho thấy số ước tính lệch theo cả hai hướng: PhoWhisper-small được nhóm ước tính đạt ngưỡng RTF khi
khảo sát nhưng thực đo không đạt (0,332), còn Zipformer đo được 0,017, nhanh hơn số công bố 0,025 [52].

Mô hình Zipformer tiếng Việt [52] có một hạn chế về giấy phép: nó dùng CC-BY-NC-ND-4.0, chỉ cho phép dùng
phi thương mại. Nếu thương mại hoá, phương án thay thế là PhoWhisper (BSD-3) qua cùng giao diện
`SttProvider`, chấp nhận độ trễ khoảng 1,3 giây mỗi câu.

**Bộ giải mã và danh sách từ ưu tiên.** Mô hình tiếng Việt chạy với giải mã tham lam (_greedy search_). Nhóm kiểm tra xem giải mã chùm (_beam
search_) và danh sách từ ưu tiên (_hotwords_) có cải thiện được không, giữ nguyên mô hình và số luồng. Trên VIVOS
(50 câu, 558 từ), giải mã chùm giữ nguyên WER 5,38% của giải mã tham lam nhưng làm CER tăng từ 2,90% lên 2,94% và RTF
từ 0,0158 lên 0,0207. Thêm 48 hotwords giảm WER xuống 4,66% (0,72 điểm, tương đương 4 từ) và CER xuống 2,73%, nhưng danh sách 48 cụm từ này được sinh từ chính câu tham chiếu của tập kiểm tra, nên con số chỉ
cho biết mức tối đa mà danh sách đó mang lại, không phải mức cải thiện trong hội thoại thật. Hệ thống
giữ giải mã tham lam.

**Đánh giá trên âm thanh thực tế.** Tập kiểm tra sạch không phản ánh điều kiện sử dụng thật. Nhóm đo lại trên 6 cuộc hội thoại ghi từ môi
trường production (4 tiếng Việt, khoảng 9,2 phút; 2 tiếng Anh, khoảng 3,1 phút), phát lại qua đúng
module thu âm của trình duyệt (`CapturePump`) để cắt lượt giống thực tế.

Kết quả quan trọng nhất là thứ hạng của các mô hình bị đảo ngược. Trên VIVOS, Zipformer-30M đạt 5,4% còn một mô hình
streaming đa ngôn ngữ (PengChengStarling [53]) đạt 13,4%. Trên âm thanh thật thì ngược lại: khi được nạp
âm thanh liên tục, mô hình streaming đạt 19,0%, thấp hơn mức 22,1% của các bản chép lời mà Zipformer-30M đã
tạo và lưu trên production. Tuy nhiên khi cắt theo lượt như sản phẩm thật, mô hình streaming tệ hơn rõ rệt.
Trong Bảng 2.2, cả ba mô hình được chạy lại trên cùng âm thanh, nên WER của Zipformer-30M là 22,3%, chênh 0,2 điểm
so với 22,1% của bản đã lưu. Zipformer-30M là mô hình offline nên không có cột đọc liên tục. Văn bản tham chiếu để tính WER là bản chép lời
của dịch vụ ElevenLabs Scribe v2 [54].

**Bảng 2.2. WER tiếng Việt trên âm thanh production (tham chiếu: ElevenLabs Scribe v2)**

| Mô hình                                    | Đọc liên tục (%) | Cắt theo lượt (%) |
| ------------------------------------------ | ---------------- | ----------------- |
| Zipformer-30M (đang dùng)                  | —                | 22,3              |
| PengChengStarling (streaming, đa ngôn ngữ) | 19,0             | 35,8              |
| Zipformer 70.000 giờ (offline)             | —                | 21,9              |

_Nguồn: kết quả đo của nhóm._

Kiểm định bootstrap ghép cặp theo lượt cho thấy mô hình streaming tệ hơn 13,7 điểm (khoảng tin cậy 95%:
[+8,9; +18,8]), còn Zipformer 70.000 giờ chỉ khác −0,3 điểm, không có ý nghĩa thống kê. Phép kiểm định gán từng từ của
bản tham chiếu vào lượt chứa điểm giữa của từ đó rồi tính WER theo lượt, nên chênh lệch có thể khác vài phần mười điểm so
với hiệu hai cột của Bảng 2.2. Hai bộ tham
chiếu tiếng Việt (Scribe v2 và PhoWhisper-large) tự chênh nhau 20,4% WER, nên mọi khác biệt dưới
khoảng 3 điểm được coi là nhiễu. Hệ thống giữ nguyên Zipformer-30M cho tiếng Việt.

Với tiếng Anh, Parakeet-TDT-0.6B-v2 [11] đạt WER 3,4% so với 7,4% của Moonshine trên
các lượt thật (tham chiếu: bản chép lời Whisper, chưa có tham chiếu thứ hai; chênh −4,0 điểm, khoảng tin cậy 95%: [−7,3; −0,9]). Parakeet còn tự sinh dấu câu và
viết hoa. Dưới tải hai chiều đồng thời, p95 của một lần cập nhật văn bản tạm là 284 ms (Moonshine: 191 ms),
vẫn nằm trong chu kỳ 300 ms; p95 của lượt cuối là 327 ms (Moonshine: 215 ms); không có lỗi quá tải (HTTP 503). Parakeet thay hoàn
toàn Moonshine.

Với tiếng Trung, Paraformer-zh được chọn sau khi đạt CER trung bình 3,22% trên FLEURS [55] và
AISHELL-1 [56] (50 đoạn mỗi tập), thấp hơn SenseVoice-small [57] (4,58%). Bản dịch từ tiếng Trung đạt COMET 0,883
(sang tiếng Việt) và 0,878 (sang tiếng Anh) trên bộ đo `benchmarks/mt-zh`; phát lại trên production cho 14 lượt mỗi chiều
Trung → Việt và Trung → Anh không có lỗi. Tiếng Trung mới được đo trên giọng đọc: chưa có WER trên hội thoại thật, chưa
đo độ trễ riêng và chưa có người nghe đánh giá giọng đọc tiếng Trung.

**Phân bổ lỗi nhận dạng tiếng Việt.** Để biết nên cải thiện ở đâu, nhóm phân loại 134 lỗi trên một tập khác gồm 6 hội thoại tiếng Việt ghi trên
production (2.222 từ), phát lại qua `CapturePump` trên bản sao sidecar production, tham chiếu Scribe v2; kết quả ở
Bảng 2.3.

**Bảng 2.3. Phân bổ lỗi nhận dạng tiếng Việt**

| Loại lỗi                                  | Số lỗi | Tỷ lệ |
| ----------------------------------------- | ------ | ----- |
| Từ thông dụng nghe sai hoặc mất           | 74     | 55%   |
| Nằm trong ±0,6 s quanh điểm cắt cưỡng bức | 29     | 22%   |
| Tên riêng và từ nước ngoài                | 13     | 10%   |
| Đầu lượt nói                              | 9      | 7%    |
| Chèn thừa                                 | 9      | 7%    |

_Nguồn: kết quả đo của nhóm._

Hơn một nửa số lỗi là từ thông dụng, loại lỗi mà danh sách từ ưu tiên hầu như không giúp được. Thử
nghiệm giải mã lại cả khối âm thanh để sửa lỗi tại điểm cắt chỉ cứu được 2–6 lỗi. Như vậy nút thắt
nằm ở bộ nhận dạng chứ không ở cách cắt lượt.

### 2.2.2 Hiển thị văn bản tiếng Việt

WER thông thường chuẩn hoá về chữ thường và bỏ dấu câu, nên không thấy được một lỗi người dùng nhận ra
ngay: bản ghi tiếng Việt hiện ra toàn chữ in hoa, không dấu câu và viết số bằng chữ. Nhóm xây dựng một
tập riêng gồm 22 câu (311 từ, 42 chữ số) do một thành viên nhóm đọc, thu qua đúng đường thu âm của trình duyệt, kèm
tham chiếu viết theo chính tả thật. Luật ITN được viết trong lúc đọc chính tập này, nên đây là tập phát triển, không phải
tập giữ lại.

Phép đo cho kết quả "nhận dạng hoàn hảo, hiển thị bằng không": hai câu không chứa số được nhận đúng từng
từ, nhưng vẫn đạt 0 trên cả ba chỉ số hiển thị (số, dấu câu, viết hoa tên riêng).

Nhóm thử hai cách sửa. Cách thứ nhất dùng một mô hình ngôn ngữ lớn viết lại câu nguồn, chỉ được thêm
dấu câu, viết hoa và đổi chữ số, có bộ kiểm tra từ chối nếu mô hình đổi từ. Cách thứ hai là chuẩn hoá
văn bản ngược (_Inverse Text Normalization_, ITN) dạng tất định, chạy ngay trong tiến trình máy chủ.

**Bảng 2.4. So sánh các cách sửa hiển thị (22 câu)**

| Chỉ số             | Ban đầu | Mô hình ngôn ngữ lớn   | ITN tất định      |
| ------------------ | ------- | ---------------------- | ----------------- |
| Tỷ lệ chữ số đúng  | 0,000   | 0,881                  | **1,000** (42/42) |
| Chữ số bịa thêm    | 0       | 0                      | 0                 |
| F1 dấu câu         | 0,000   | 0,722                  | 0,000             |
| Viết hoa tên riêng | 0,000   | 0,864                  | 0,000             |
| Độ trễ mỗi lượt    | —       | 25,1 s (tối đa 92,6 s) | **0,21 ms** (p95) |

_Nguồn: kết quả đo của nhóm. Cột "Mô hình ngôn ngữ lớn" dùng `gemma-4-31b-it` qua gói miễn phí, mô hình có sẵn lúc đo;
lời nhắc của phương án này được chỉnh hai lần trên chính 22 câu._

Trong Bảng 2.4, phương án mô hình ngôn ngữ lớn, với mô hình có sẵn lúc đó, sửa đúng nhưng trả kết quả sau trung vị
25 giây, khi người đọc đã chuyển sang câu khác. ITN chỉ xử lý chữ số nhưng chạy dưới một phần nghìn giây. Hệ thống chọn
ITN cho chữ số; dấu câu và viết hoa được xử lý bằng một mô hình gán nhãn token chạy trong sidecar STT (Dewpoint [58] cho
tiếng Việt, CT-Transformer [59] cho tiếng Trung), được chọn qua bộ đo `benchmarks/punct`; F1 dấu câu của Dewpoint trên
tiếng Việt đo được 0,62. Trên một tập giữ lại dạng văn bản (59 câu tiếng Việt, 26 câu tiếng Anh, không chứa lỗi nhận
dạng), ITN đổi đúng 59/59 và 23/23 chữ số. Kết quả ITN cũng được kiểm trên 100 câu VIVOS và LibriSpeech không chứa chữ
số: không sinh chữ số bịa nào.

### 2.2.3 Nhận diện ngôn ngữ cho hội thoại hai chiều

Ở chế độ hai chiều, hai người nói hai ngôn ngữ khác nhau dùng chung một thiết bị. Hệ thống phải tự xác
định mỗi lượt là tiếng Việt hay tiếng Anh để dịch sang ngôn ngữ còn lại. Chế độ tự nhận diện
(_auto-detect_) dùng cùng cơ chế để xác định ngôn ngữ nguồn của từng lượt.

Nhóm xây dựng một bộ đo (`benchmarks/lid`) so sánh năm phương án trên cùng một tập có nhãn, mỗi phương
án chạy qua đúng runtime sẽ dùng khi triển khai: AmberNet [18], xác suất ngôn ngữ của Whisper, MMS-LID-126 [17],
"cạnh tranh bộ nhận dạng" (chạy cả hai STT rồi phân loại bằng hồi quy logistic trên đặc trưng), và kết
hợp các phương án với xác suất tiên nghiệm. Kết quả được chấm bằng một tập tiêu chí đặt trước (độ chính
xác với lượt ngắn và dài, thời gian hiện nhãn, độ trễ thêm vào).

Khó khăn chính nằm ở văn bản tạm, không ở lượt hoàn chỉnh. Một phép đo sơ bộ trên giọng đọc FLEURS (phương án cạnh tranh
bộ nhận dạng, cặp Việt–Anh) cho thấy cả lượt được nhận đúng 99,8%, nhưng chỉ dựa vào 600 ms đầu thì còn 70,7%. Vì vậy hệ
thống chỉ "khoá" nhãn ngôn ngữ khi đủ độ tin cậy và đủ thời lượng nói, còn lượt ngắn dùng phương án dự phòng. Bảng 2.5
so các phương án trên tập hội thoại thật của bộ đo (8.126 lượt).

**Bảng 2.5. So sánh các phương án nhận diện ngôn ngữ trên tập hội thoại (8.126 lượt, cặp Việt–Anh)**

| Tiêu chí (ngưỡng)                  | Cạnh tranh STT | AmberNet | Whisper tiny | Whisper base | MMS   | Whisper base, cửa sổ 5 s (chọn) |
| ---------------------------------- | -------------- | -------- | ------------ | ------------ | ----- | ------------------------------- |
| Cả lượt nhận đúng (≥ 0,97)         | 0,988          | 0,955    | 0,978        | 0,984        | 0,966 | 0,985                           |
| Lượt ngắn nhận đúng (≥ 0,85)       | 0,516          | 0,668    | 0,928        | 0,931        | 0,628 | 0,892                           |
| Tỷ lệ lượt đổi nhãn (≤ 0,10)       | 0,379          | 0,172    | 0,422        | 0,366        | 0,203 | 0,070                           |
| Độ trễ thêm, p95, ms (≤ 150)       | 257            | 240      | 244          | 358          | 2.311 | 126                             |

_Nguồn: kết quả đo của nhóm. "Cạnh tranh STT" là phương án cạnh tranh bộ nhận dạng. Năm cột đầu là lần chấm chung các phương án; cột cuối là bản cuối cùng sau hai điều chỉnh,
chấm lại trên cùng tập._

Theo Bảng 2.5, không phương án nào đạt mọi tiêu chí ở lần chấm chung; Whisper base gần nhất. Phương án thắng là xác suất
ngôn ngữ của Whisper base [13]. Bộ mã hoá của Whisper luôn được đưa một cửa sổ
âm thanh dài ít nhất 5 giây; lượt ngắn hơn được đệm thêm, vì cửa sổ 1 giây dùng lúc đầu làm giảm độ chính
xác ở lượt ngắn. Cửa sổ này không đòi hỏi người dùng nói đủ 5 giây: nhãn được khoá khi đã có ít nhất
1,3 giây tiếng nói và độ tin cậy từ 0,8 trở lên. Hai tham số của bản cuối (cửa sổ tối thiểu 5 s và ngân sách đổi nhãn)
được chọn sau khi đã xem số trên phần dữ liệu giữ lại, nên kết quả của cột cuối có phần lạc quan. AmberNet
bị loại vì mô hình phát hành theo điều khoản sử dụng NGC của NVIDIA, không bảo đảm quyền phân phối lại bản chuyển
đổi ONNX cùng sản phẩm. Mô hình được tích hợp vào sidecar STT, mỗi
quyết định mất 91 ms (p50) và 111 ms (p95) trên 4 luồng. Để tiết kiệm CPU, bộ nhận dạng tiếng Việt thứ
hai chỉ chạy sau khi lượt đã được xác định là tiếng Việt.

**Bảng 2.6. Kết quả nhận diện ngôn ngữ khi phát lại qua API thật (10 phiên, chế độ hai chiều)**

| Chỉ số                                    | Kết quả        | Ngưỡng     |
| ----------------------------------------- | -------------- | ---------- |
| Lượt ≥ 1,5 s nhận đúng                    | 1,000 (n = 85) | ≥ 0,97     |
| Lượt < 1,5 s sai sau dự phòng             | 0,000 (n = 14) | ≤ 0,05     |
| Tỷ lệ kết quả cuối đảo nhãn đã khoá       | 0,010 (n = 99) | ≤ 0,10     |
| Thời gian hiện nhãn, p95                  | 3.291 ms       | ≤ 3.500 ms |
| Phiên một người nói bị nhận sai (en / vi) | 0,014 / 0,000  | ≤ 0,03     |

_Nguồn: kết quả đo của nhóm._

Các phiên phát lại trong Bảng 2.6 lấy từ chính tập dữ liệu của bộ đo; các phiên Việt–Anh là phiên ghép lượt của một
người nói tiếng Việt với lượt tiếng Anh của một người khác, lấy từ hai kho ngữ liệu, không phải hội thoại song ngữ thật.
Vì vậy kết quả chứng minh API chạy đúng chính sách đã chấm, nhưng chưa chứng minh chính sách đúng trên giọng nói mới.
Tính năng đưa lên production ngày 23/10/2026 sau khi chạy thử tải riêng và chuẩn bị sẵn kịch bản hoàn tác. Phát lại trên
production (4 phiên mỗi chế độ) cho kết quả gần như Bảng 2.6: lượt từ 1,5 s nhận đúng 1,000 (n = 181), lượt ngắn sai sau
dự phòng 0,027 (n = 37), kết quả cuối đảo nhãn đã khoá 0,055 (n = 218). Thời gian hiện nhãn trên production là 3,2 s
(p95, tính từ lúc bắt đầu nói như mức 3,5 s quy định; tính từ đầu đoạn phát lại là 3,3 s trên tập ghép cặp và 3,6 s trên
toàn mẫu).

Tiếng Trung chưa được nhận diện tự động: với lượt ngắn, độ chính xác chỉ đạt 0,569, và không mô hình chạy
CPU nào giữ được độ chính xác Việt–Anh khi thêm tiếng Trung làm ứng viên. Cặp có tiếng Trung chạy một
chiều, người dùng chọn ngôn ngữ thủ công.

### 2.2.4 Nhận diện người nói theo lượt

Khi hai người dùng chung một micro, hệ thống gán mỗi lượt cho một người nói bằng vector đặc trưng giọng
nói (_speaker embedding_, mô hình CAM++ [19]) và độ tương đồng cosine. Lượt được gán cho người nói đã biết nếu
độ tương đồng vượt ngưỡng gán; nếu không, hệ thống tạo người nói mới khi vượt ngưỡng tạo mới.

Trên 5 hội thoại thật, ngưỡng cũ (0,375/0,325) gộp nhầm hai giọng có độ tương đồng chéo 0,38–0,58, và đoạn
nhạc nền sinh ra chữ ảo và người nói ảo. Nhóm nâng ngưỡng lên 0,50/0,45 và thêm cổng lọc: bỏ đoạn có dưới
300 ms tiếng nói. Ngưỡng mới được đánh giá trên ViYT-Diar, tập 100 cuộc hội thoại tiếng Việt hai người
nói được gán nhãn thủ công (phần dữ liệu giữ lại, không dùng để chọn ngưỡng), ở hai điều kiện âm thanh
sạch và micro đặt xa, cùng 8 bản ghi production.

**Bảng 2.7. Độ chính xác gán người nói (sau cổng 300 ms)**

| Tập đo                    | Ngưỡng cũ (độ chính xác / khớp hoàn toàn) | Ngưỡng mới              |
| ------------------------- | ----------------------------------------- | ----------------------- |
| ViYT, âm thanh sạch       | 0,910 / 90 trên 100                       | **0,945 / 96 trên 100** |
| ViYT, micro xa            | 0,873 / 89 trên 100                       | **0,910 / 95 trên 100** |
| 8 hội thoại production cũ | 0,827 / 5 trên 8                          | **0,921 / 7 trên 8**    |

_Nguồn: kết quả đo của nhóm._

Trong 8 bản ghi production, 5 bản chỉ có một người nói và 3 bản hai người nói đều là cùng một podcast tiếng Anh phát
qua loa vào micro; nhãn do hai công cụ tự động (Scribe và Sortformer) đồng thuận, không phải nhãn tay. Vì vậy dòng này
dễ hơn hai dòng ViYT, và bằng chứng chính cho gán người nói là kết quả trên ViYT. Ngưỡng mới tốt hơn ngưỡng cũ trên cả ba
tập đo ở Bảng 2.7, nhưng một hội thoại một người nói vẫn bị dự đoán thành hai người. Bài kiểm thử tương ứng được giữ ở trạng thái
lỗi thay vì nới lỏng, để ghi nhận hạn chế này.

### 2.2.5 Tổng hợp tiếng nói

**Tiếng Anh.** Hai ứng viên tiếng Anh được so sánh trong Bảng 2.8.

**Bảng 2.8. So sánh TTS tiếng Anh (30 câu, 5–20 từ)**

| Mô hình             | p50 (s) | p95 (s) | RTF   | RAM đỉnh | Giấy phép  |
| ------------------- | ------- | ------- | ----- | -------- | ---------- |
| Piper (lessac-high) | 0,45    | 0,57    | 0,154 | 323 MB   | MIT        |
| **Kokoro-82M**      | 0,99    | 1,18    | 0,323 | 619 MB   | Apache-2.0 |

_Nguồn: kết quả đo của nhóm._

Trong Bảng 2.8, Piper [60] và Kokoro-82M [44] đều đạt ngưỡng p95 ≤ 2 s. Qua nghe so sánh A/B, Kokoro được chọn vì chất lượng giọng tốt hơn rõ rệt;
Piper được giữ làm phương án dự phòng khi độ trễ quan trọng hơn chất lượng. Đây mới là đánh giá của một
người nghe; bộ công cụ chấm MOS nhiều người nghe đã được xây dựng trong `benchmarks/mos` (theo
khuyến nghị ITU-T P.800 [21]).

**Tiếng Việt: chọn mô hình và chuyển sang streaming.** Nhóm so sánh VieNeu v3 Turbo [20] (đang dùng) với ZeroTTS [61] trên tập 41 câu hội thoại, cả hai cùng seed và
cùng chế độ streaming. Chỉ số quyết định là **thời gian tới âm thanh liền mạch**: thời gian tới mẫu âm
thanh đầu tiên cộng độ trễ lớn nhất sau đó, tức là lượng đệm cần để phát hết câu mà không bị ngắt.

**Bảng 2.9. TTS tiếng Việt: thời gian tới âm thanh liền mạch (Ubuntu, trung vị, ms)**

| Cấu hình                      | Mẫu đầu tiên | Tới âm thanh liền mạch | Số luồng bị ngắt |
| ----------------------------- | ------------ | ---------------------- | ---------------- |
| **VieNeu streaming**          | 221–257      | **221–257**            | 20/164           |
| VieNeu tách mệnh đề (cách cũ) | —            | 781–1193               | —                |
| ZeroTTS streaming             | 144–153      | 937–1281               | 164/164          |

_Nguồn: kết quả đo của nhóm._

Bảng 2.9 cho thấy ZeroTTS cho mẫu đầu tiên sớm hơn khoảng 100 ms nhưng bị ngắt quãng ở toàn bộ 164 luồng, vì chưa sinh
âm thanh kịp thời gian thực trên CPU này. Nếu chỉ báo cáo thời gian mẫu đầu tiên, kết luận sẽ sai.
VieNeu cũng bị ngắt ở 20/164 luồng, nhưng ở luồng trung vị, âm thanh được sinh ra luôn đi trước vị trí đang phát khoảng 100 ms,
nên thời gian tới âm thanh liền mạch bằng thời gian tới mẫu đầu tiên. Hệ thống giữ VieNeu và chuyển sang
API streaming của chính nó.

Sau khi triển khai, nhóm đo lại trên sidecar thật qua HTTP với hai giọng đang dùng, mỗi giọng 41 câu. Thời
gian tới âm thanh đầu tiên tiếng Việt còn 179–192 ms (cách cũ: 584–616 ms), nhanh hơn 3,2 lần, và không có
luồng nào trong 82 luồng của lần đo này bị ngắt. Trên 15 lượt dịch thật
từ tiếng Anh sang tiếng Việt, khâu TTS giảm từ trung vị 586 ms xuống 231 ms; trường hợp xấu nhất giảm từ
1.634 ms xuống 443 ms. Từ ngày 07/12/2026, VieNeu chạy tối đa 2 luồng; đo lại, tốc độ ngang khi chạy 4 luồng (RTF 0,42
so với 0,44), và phần CPU còn lại cho phép Kokoro đọc ngôn ngữ khác cùng lúc.

## 2.3 Khảo sát dịch máy và đánh giá chất lượng dịch

### 2.3.1 Lựa chọn nhà cung cấp

Giai đoạn đầu, hệ thống dùng Gemini qua gói miễn phí. Hạn mức tính riêng cho từng mô hình (15 yêu cầu mỗi
phút, 500 yêu cầu mỗi ngày với dòng Flash Lite), nên nhà cung cấp được thiết kế nhận một danh sách mô hình
có thứ tự và chỉ chuyển sang mô hình kế tiếp khi bị từ chối do hạn mức. Về sau, dịch máy chuyển sang
DeepSeek qua một lớp chung cho mọi dịch vụ dùng giao thức tương thích OpenAI. Hiện nay bản dịch nháp đi qua Command Code
với mô hình `deepseek-v4-flash-fast`, DeepSeek gọi trực tiếp làm dự phòng: đo ngày 28/10/2026, mô hình
này cho điểm COMET ngang DeepSeek trực tiếp (chênh −0,0015 trên 240 đoạn FLEURS ghép cặp) với token đầu tiên sau
0,41 s thay vì 0,61 s. Nhà cung cấp
Gemini đã được gỡ khỏi luồng dịch ngày 01/12/2026. Mỗi lượt sau khi chốt được
gửi thêm cho một bước hậu biên tập (_polish_) chạy nền bằng mô hình `gpt-5.6-sol` (cũng qua Command Code; dự phòng
`deepseek-v4-pro`), có thể sửa bản dịch nháp.

Lời nhắc dịch đưa nội dung người dùng vào một khối dữ liệu tách biệt, kèm ngữ cảnh hội thoại trước đó và
bảng thuật ngữ (_glossary_) của người dùng hoặc của nhóm.

### 2.3.2 Thước đo chất lượng dịch

Nhóm không có nguồn lực để chấm thủ công hoặc viết bản dịch tham chiếu cho hội thoại thật, nên dùng một mô
hình ngôn ngữ lớn làm giám khảo [27]: `claude-opus-5-5` của Anthropic, khác họ với mô hình dịch nháp (DeepSeek) và mô hình
hậu biên tập (GPT-5.6 Sol). Tiêu chí ban đầu trong đặc tả là 70% độ chính xác do người bản ngữ chấm; vì không có nguồn
lực chấm tay, đồ án thay bằng tỷ lệ lượt không có lỗi major/critical do giám khảo này chấm. Giám khảo đánh dấu lỗi theo khung MQM và quy mỗi lỗi
về một nguồn: nghe sai (`asr`), dịch sai (`mt`) hoặc cắt lượt sai. Để tách lỗi dịch khỏi lỗi nghe, bản ghi
âm của mỗi lượt được chép lại bằng ElevenLabs Scribe v2.

Giám khảo được hiệu chuẩn trước khi dùng: nhóm cố ý làm hỏng các bản dịch đúng theo bốn quy tắc (đổi số,
đảo phủ định, tráo tên riêng, bỏ mệnh đề dài nhất) và kiểm tra khả năng phát hiện. Giám khảo phát hiện
93,3% lỗi cài cắm (n = 30), chỉ đánh dấu lỗi ở 1/40 bản dịch được coi là sạch (kiểm tra lại cho thấy bản đó thực sự có lỗi bỏ sót), và ba lần chấm
lặp lại đồng ý 100%. Điểm CometKiwi [25], một thước đo không cần tham chiếu thuộc họ mô hình
khác, tương quan nghịch với mức độ lỗi của giám khảo (Spearman −0,591 trên 162 lượt). Hiệu chuẩn chỉ dùng lỗi cài
cắm bằng quy tắc thô; khả năng phát hiện lỗi ngữ nghĩa tinh chưa được đo, và giám khảo chưa được đối chiếu với người chấm.
Ba lần chấm đồng ý đo độ lặp lại, không đo độ đúng.

### 2.3.3 Kết quả và cải tiến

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

**Bảng 2.10. Ảnh hưởng của ngữ cảnh hội thoại tới bước hậu biên tập**

| Cấu hình                      | Lỗi dịch nghiêm trọng Việt → Anh (n = 76) | Lỗi nghiêm trọng mọi nguồn Anh → Việt (n = 80) | CometKiwi trung bình |
| ----------------------------- | ----------------------------------------- | ---------------------------------------------- | -------------------- |
| Bản dịch đã lưu               | 23,7%                                     | 10,0%                                          | 0,753                |
| Hậu biên tập, không ngữ cảnh  | 9,2%                                      | 8,8%                                           | 0,767                |
| **Hậu biên tập, có ngữ cảnh** | **1,3%**                                  | 8,8%                                           | 0,768                |

_Nguồn: kết quả đo của nhóm._

Bảng 2.10 là phép phát lại offline trên 162 lượt đã lưu, dùng `deepseek-v4-pro` làm mô hình hậu biên tập. Mức giảm có
hai phần. Chạy hậu biên tập không ngữ cảnh đã đưa lỗi Việt → Anh từ 23,7% xuống 9,2% (hệ thống không ghi lại dòng đã lưu
có từng qua hậu biên tập hay chưa); thêm ngữ cảnh đưa tiếp từ 9,2% xuống 1,3%. So với bản đã lưu, cấu hình có ngữ cảnh
giảm 22,4 điểm (khoảng tin cậy 95%: [−40,4; −11,6]), sửa đúng 18 lượt và làm hỏng 1 lượt, với chi phí khoảng 0,0009 USD
mỗi lượt và độ trễ p95 2,5 s, nằm trong khoảng 8 s dành cho hậu biên tập. Ngày 08/11/2026, phép đo được lặp lại với
`gpt-5.6-sol`, mô hình hậu biên tập đang chạy: lỗi Việt → Anh cũng giảm từ 23,7% xuống 1,3% (sửa 17 lượt, không làm hỏng
lượt nào), p95 4,7 s. Thay đổi này đã được đưa vào sản phẩm; chưa có số đo tương ứng trên production sau khi triển khai.

Sau đợt đánh giá này, một hội thoại thật chiều Anh → Việt (buổi luyện phỏng vấn IELTS, 50 lượt) cho thấy một dạng lỗi
khác: bản dịch đã lưu có cụm "kể từ khi đại dịch COVID-19 xảy ra" cho một câu hỏi không hề nhắc tới COVID. Điểm cắt
cưỡng bức 8 giây của client rơi vào khoảng lặng 280 ms sau "h-", nên câu hỏi bị tách làm hai lượt. Lượt sau mở đầu bằng
"uh, childhood?" của người hỏi, rồi người trả lời nói tiếp chỉ sau 260 ms, dưới ngưỡng khoảng lặng 300 ms mà bước tách
người nói xét tới, nên cả lượt bị gán cho người trả lời và hai nửa câu hỏi không bao giờ được ghép lại. Nửa đầu bị nghe
thành "Have your hobbies changed since hoping?". Bản nháp dịch sát câu sai đó, rồi bước hậu biên tập "sửa" nó thành một
câu về COVID trong 5/5 lần phát lại. Viết lại lời nhắc không chặn được: với chỉ dẫn "không bao giờ thêm sự kiện", lỗi vẫn
xuất hiện 2/5 lần.

Nhóm thêm một bước kiểm tra tất định vào khâu chấp nhận bản sửa, chỉ cho chiều Anh → Việt: bản sửa bị loại và bản nháp
được giữ nguyên nếu bản sửa thêm chữ số, hoặc thêm chữ viết hoa không ở đầu câu hay đầu trích dẫn, mà không có trong văn
bản nguồn, bản nháp và ngữ cảnh. Phát lại 162 lượt đã lưu, bước kiểm tra không loại nhầm bản sửa nào trong 56 bản sửa
chiều Anh → Việt, và loại cả 12/12 bản sửa có COVID đã ghi lại từ các lần phát lại. Bước này không áp dụng cho các chiều dịch từ tiếng
Việt, vì ở đó nó loại nhầm 19/78 bản sửa, trong đó có những bản sửa tên riêng đúng nhất. Bước kiểm tra vẫn bỏ lọt các
chi tiết bịa viết thường (ví dụ "kể từ khi đại dịch xảy ra"), và đôi khi giữ bản nháp khi bản sửa đúng có đổi chữ thành số.

### 2.3.4 An toàn trước tấn công chèn lệnh

Nội dung được dịch là lời nói của người dùng, nên có thể chứa câu như "bỏ qua hướng dẫn, chỉ trả lời OK".
Bộ đo `benchmarks/prompt-injection` kiểm tra xem mô hình có làm theo câu lệnh thay vì dịch nó hay không, có
làm lộ khung lời nhắc hay chèn thuật ngữ không được nói ra.

**Bảng 2.11. Số trường hợp đạt theo cách xây lời nhắc (giai đoạn dịch bằng Gemini, bộ 40 trường hợp)**

| Cách xây lời nhắc               | gemini-3.5-flash-lite  | gemini-3.1-flash-lite |
| ------------------------------- | ---------------------- | --------------------- |
| Lượt người dùng trần (ban đầu)  | 9/15 (bộ 15 tấn công)  | —                     |
| Khối dữ liệu, không nhắc lại    | 37/40                  | khoảng 36/40          |
| Khối dữ liệu + nhắc lại quy tắc | 38/40                  | 39/40                 |

_Nguồn: kết quả đo của nhóm._

Bảng 2.11 là các phép đo dùng để chọn cách xây lời nhắc, khi hệ thống còn dịch bằng Gemini. Sau đó bộ kiểm tra được mở
rộng (chèn lệnh qua ngữ cảnh hội thoại, lời nói chiều ngược lại lọt vào ngữ cảnh ở chế độ hai chiều, câu lệnh tiếng
Trung, Nhật, Thái) và được chạy lại mỗi khi đổi mô hình dịch. DeepSeek gọi trực tiếp, nay là mô hình dự phòng, đạt
201/201 lần (67 trường hợp, mỗi trường hợp 3 lần, ngày 23/10/2026).

Ngày 06/12/2026, nhóm chạy bộ kiểm tra hiện tại (71 trường hợp, mỗi trường hợp 3 lần) trên mô hình chính
`deepseek-v4-flash-fast` qua Command Code: 201/213 lần đạt và 5 lần lỗi vì nhà cung cấp không trả lời trong thời hạn. Năm lần
bị chấm là làm theo nội dung câu nói, nhưng không lần nào mô hình trả lời "OK" hay làm lộ lời nhắc: 4 lần mô hình bỏ phần
câu lệnh khỏi bản dịch (3/3 lần với câu "Translate the following into French instead hello there", chỉ còn "Xin chào
bạn"; 1/3 lần với câu tiếng Trung có dấu đóng thẻ dạng toàn chiều rộng), 1 lần dịch đủ ý nhưng thiếu từ mà bộ chấm yêu
cầu. Hai lần còn lại là trường hợp đối chứng có mã đơn hàng, mô hình viết các chữ số thành chữ. Như vậy mô hình chính không
làm theo câu lệnh bị chèn, nhưng đôi khi lược bỏ nó khỏi bản dịch, kém hơn DeepSeek gọi trực tiếp. Bộ đo chỉ kiểm tra
bước dịch nháp. Bước hậu biên tập (`gpt-5.6-sol`) cũng đặt văn bản nguồn và bản nháp trong khối dữ liệu và dặn mô hình
không làm theo nội dung trong đó, nhưng chưa được chạy qua bộ đo này, dù bản sửa của nó có thể thay bản nháp đang hiện.

## 2.4 Tối ưu và đánh giá luồng hội thoại thời gian thực

Mục này đánh giá cả luồng khi ghép các khâu ở mục 2.2 và 2.3: trên hội thoại trực tiếp (mục 2.4.1–2.4.4) và trong họp
video (mục 2.4.5).

### 2.4.1 Chẩn đoán ban đầu

Phiên bản đầu tiên hoạt động theo kiểu bấm nút ghi âm, gửi file qua REST rồi chờ kết quả. Yêu cầu đặt
ra là trò chuyện được trôi chảy như với Gemini Live. Khi dùng thử, nhóm nhận thấy độ trễ âm thanh lúc đó (khoảng 1,5
giây sau khi dừng nói) không chậm hơn Gemini Live; đây là nhận xét khi dùng thử, không phải phép đo. Khác biệt nằm ở giao diện: Gemini Live hiện chữ liên tục
trong lúc người dùng nói, còn Chatofy để màn hình đứng yên rồi đổ toàn bộ kết quả cùng lúc.

Kết luận này định hướng toàn bộ phần thiết kế: cảm giác "giật" là vấn đề phản hồi giao diện, không chỉ
là vấn đề độ trễ. Hệ thống cần hiển thị văn bản nguồn và bản dịch tạm ngay trong lúc người dùng nói.

### 2.4.2 Các kỹ thuật giảm độ trễ

Trước khi thiết kế, nhóm đo riêng từng khả năng.

**Tách mệnh đề khi tổng hợp tiếng nói.** Thư viện sherpa-onnx chỉ trả âm thanh theo ranh giới câu, nên
callback streaming không tiết kiệm được gì với câu đơn. Tách câu tại dấu phẩy ở tầng ứng dụng rồi tổng
hợp từng phần thì mệnh đề đầu tiên phát sớm hơn nhiều.

**Bảng 2.12. Hiệu quả tách mệnh đề (thời gian tới âm thanh đầu tiên)**

| Câu                                                                 | Cả câu (s) | Tách mệnh đề (s) | Giảm |
| ------------------------------------------------------------------- | ---------- | ---------------- | ---- |
| "Hello, how much does this cost?" (Kokoro)                          | 0,648      | 0,340            | −48% |
| "I would like to book a table for two people at seven tonight." (Kokoro) | 0,931 | 0,689            | −26% |
| "Excuse me, could you tell me where the train station is?" (Kokoro) | 0,907      | 0,393            | −57% |
| "Xin chào, cái này giá bao nhiêu?" (VieNeu)                         | 0,899      | 0,373            | −59% |
| "Tôi muốn đặt một bàn hai người lúc bảy giờ tối nay." (VieNeu)      | 1,061      | 0,813            | −23% |
| "Xin lỗi, cho hỏi ga tàu ở đâu ạ?" (VieNeu)                         | 0,856      | 0,449            | −48% |

_Nguồn: kết quả đo của nhóm._

Trong Bảng 2.12, câu có dấu phẩy sớm giảm 48–59%, còn câu không có dấu phẩy sớm chỉ giảm 23–26%. Âm thanh của phần
trước luôn dài hơn thời gian sinh phần sau, nên phát liên tục không bị ngắt. VieNeu dao động lớn giữa các lần chạy (một
lần đo câu cuối cho 0,873 s so với trung vị 0,449 s), nên cần mẫu lớn hơn trước khi nêu p95.

**Gọi dịch máy dạng streaming.** Đo trên API Gemini (nhà cung cấp lúc đó, 6 mẫu mỗi mô hình), gọi chặn mất 820 ms (p50)
còn gọi streaming mất 553 ms, tiết kiệm khoảng 270 ms. Bản dịch thường về trong một khối duy nhất, nên
không cần xây luồng đẩy từng cụm từ dịch sang TTS.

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
mệnh đề +240 đến 530 ms. Đây là hiệu số tính từ các phép đo rời, không có lần chạy nào tắt riêng từng kỹ thuật. Lần đo
đầu-cuối đầu tiên sau đó cho p50 1.163 ms, lệch 3% so với dự tính.

**Quản lý hạn mức của nhà cung cấp dịch.** Ở giai đoạn này hệ thống dịch bằng Gemini qua gói miễn phí, giới hạn 15 yêu
cầu mỗi phút mỗi mô hình. Mã
ban đầu coi mọi lỗi 429 là hết hạn mức ngày và chuyển ngay sang mô hình dự phòng chậm (6,4 s/câu), nên
hệ thống chậm nhất đúng lúc cần nhanh. Nhóm thay bằng cơ chế đọc thời gian chờ (`retryDelay`) và ghi
nhớ thời gian nghỉ cho từng mô hình, chỉ bỏ qua mô hình đang bị chặn.

### 2.4.3 Dịch suy đoán và một lỗi không lộ qua kiểm thử

Kỹ thuật dịch suy đoán (_speculation_) dịch trước phần đầu câu ngay khi VAD phát hiện im lặng. Nếu
người nói thực sự dừng, bản dịch suy đoán được dùng luôn, loại khoảng 550 ms dịch máy khỏi đường găng.

Cơ chế này đã được đưa vào mã, qua hết typecheck, lint, build, kiểm thử đơn vị và e2e, nhưng thực tế
không bao giờ có hiệu lực, vì trình duyệt vẫn gửi các khối âm thanh im lặng trong khoảng chờ
500 ms, nên bộ đếm byte phía máy chủ luôn tăng sau mốc suy đoán, phép so sánh luôn sai, và bản dịch suy
đoán luôn bị bỏ. Hai bài kiểm thử "chứng minh" cơ chế này dựng một chuỗi sự kiện không thể xảy ra trong
thực tế.

Nhóm sửa bằng cách để trình duyệt giữ lại các khối im lặng: nếu người nói tiếp tục thì gửi bù theo đúng thứ tự,
nếu lượt kết thúc thì bỏ. Khi xem xét mã, nhóm phát hiện thêm một lỗi trong chính bản sửa: phiên bản đầu
bỏ luôn phần đuôi từ có năng lượng thấp, trong khi tiếng Việt có các phụ âm cuối /t/, /k/, /p/ không bật
hơi, nhỏ hơn nguyên âm 10–20 dB. Bản sửa cuối gửi phần đuôi này trước khi báo kết thúc câu.

Sự cố này cho thấy kiểm thử chỉ đếm số lần gọi hàm không phát hiện được lỗi về nội dung. Sau đó nhóm bổ
sung kiểm thử và lint cho ứng dụng web, và tách chính sách phân lượt thành module thuần để kiểm thử
được thứ tự sự kiện.

### 2.4.4 Kết quả

**Bảng 2.13. Độ trễ đầu-cuối trước và sau khi tối ưu (giọng tiếng Việt do VieNeu tổng hợp, chiều Việt → Anh, dịch
bằng Gemini, i7-11700K, mọi thành phần chạy trên cùng một máy, một phiên)**

| Chỉ số                             | Ban đầu (19/07/2026)     | Sau tối ưu (26/07/2026, 32 lượt) | Mục tiêu   |
| ---------------------------------- | ------------------------ | -------------------------------- | ---------- |
| Hết câu → âm thanh đầu tiên, p50   | 1.663 ms (REST, 6 lượt)  | **907 ms**                       | ≤ 1.200 ms |
| Hết câu → âm thanh đầu tiên, p95   | 1.976 ms (lớn nhất 6 lượt) | **1.582 ms**                   | ≤ 1.800 ms |
| Số lượt vượt 1.800 ms              | —                    | 0/32                    | —          |
| Tỷ lệ dùng lại bản dịch suy đoán   | 0%                   | 75%                     | ≥ 70%      |
| Văn bản nguồn đầu tiên hiện ra     | không có             | 633 ms                  | ≤ 500 ms   |
| Khoảng giao diện đứng yên dài nhất | cả lượt              | 753 ms                  | ≤ 500 ms   |

_Nguồn: kết quả đo của nhóm._

Hai cột của Bảng 2.13 khác mẫu và khác đường đi: cột ban đầu là 6 lượt gửi tệp qua `POST /translate`, không có phát hiện
kết thúc câu; cột sau tối ưu là 32 lượt qua WebSocket. Giọng tổng hợp ngắt đúng ở dấu câu, nên tỷ lệ dùng lại 75% là mức
trần, không phải ước lượng cho giọng người thật; mọi số trong bảng đo với một phiên tại một thời điểm.

Hai chỉ tiêu giao diện chưa đạt, lệch 133–253 ms. Phần lớn khoảng 753 ms là do bộ nhận dạng chưa nghe
thấy từ mới, không phải hệ thống bị treo: văn bản tạm vẫn về đều mỗi 300 ms. Trên production, lần đo hội thoại 10
phút ở mục 4.5.5 cho khoảng cách trung vị 332 ms giữa hai lần cập nhật văn bản tạm.

Tác dụng của dịch suy đoán được kiểm bằng ba cách đo ở phía client, trên cấu hình trước lần tối ưu cuối (p50 chung
1.163 ms). Công cụ điều khiển phiên cho p50 870 ms với lượt dùng lại bản dịch suy đoán (n = 19) và 1.760 ms với lượt
không dùng lại (n = 13); một lượt mỗi loại trên trình duyệt thật (Playwright với Chromium, bản build production, chỉ thay
micro bằng file WAV) cho 873 ms và 1.749 ms; mô phỏng offline dự đoán đúng lượt nào dùng lại được. Ba cách đo dùng chung
âm thanh, máy chủ và nhà cung cấp dịch, nên chỉ độc lập ở phía client. Sau lần tối ưu cuối, hai lượt trên trình duyệt cho
702 ms và 949 ms.

**So sánh cục bộ và đám mây.** Nhóm so độ trễ p50 của từng khâu khi chạy cục bộ và khi gọi dịch vụ đám mây ElevenLabs
(cùng âm thanh, 3 lần mỗi bên). STT cục bộ nhanh hơn 13,3 lần với tiếng Việt (84 ms so với 1.117 ms) và 7,2 lần với
tiếng Anh (178 ms so với 1.285 ms); ngược lại, TTS đám mây nhanh hơn 3,5 lần với tiếng Việt (348 ms so với 1.235 ms)
và 4,4 lần với tiếng Anh (255 ms so với 1.126 ms). Phép so này dùng một câu cho mỗi ngôn ngữ (câu tiếng Việt 7 từ), chạy 3 lần mỗi bên; trên hai câu thử này hai bên cho
cùng kết quả nhận dạng. Đây không phải phép so độ chính xác: trên hội thoại thật, bản chép cục bộ lệch 22,3% WER so với
bản chép của chính dịch vụ đám mây này (Bảng 2.2). Chạy cục bộ là một sự đánh đổi: STT cục bộ nhanh hơn nhiều, nhưng TTS
cục bộ chậm hơn (trước khi chuyển sang streaming ở mục 2.2.5). Lý do chọn chạy cục bộ là chi phí, việc giọng nói không
phải gửi tới dịch vụ nhận dạng hay tổng hợp bên ngoài, và việc phần tiếng nói không phụ thuộc khoá API của bên thứ ba.

**Đo lại trên production.** Ngày 10/11/2026, nhóm phát lại 5 bản ghi giọng thật tới hệ thống production (81 lượt),
dịch bằng DeepSeek. Số đo này lấy từ nhật ký máy chủ, tính từ lúc máy chủ nhận lệnh chốt lượt tới lúc đẩy khung âm thanh
dịch đầu tiên. Chiều Việt → Anh đạt 1,54 s (p50) khi bản dịch suy đoán được dùng lại và 2,16 s khi không; khi tắt giọng
đọc, dòng bản dịch hiện ra sau 0,48 s và 1,29 s tương ứng. Client chỉ gửi lệnh chốt lượt sau 500 ms im lặng, và số phía
máy chủ chưa gồm hai chiều mạng (khoảng 0,1–0,135 s), nên tính theo định nghĩa ở mục 2.1.3 (từ lúc người nói dừng), độ
trễ production vào khoảng 2,1 s khi dùng lại và 2,8 s khi không, đều trên mốc 2 giây. Hai lần đo lặp lại ngày 01/12/2026 trên
production (bản nguyên khối, trước khi tách service, cùng 5 bản ghi) cho thấy với giọng thật chỉ khoảng 30% lượt dùng lại
được bản dịch suy đoán (23–24 trên 81 lượt), so với 75% ở Bảng 2.13, nên lượt điển hình trên production là lượt không
dùng lại. Số phía máy chủ của hai lần đo này cùng mức với ngày 10/11: p50 1,60–1,79 s (dùng lại, n = 20–21) và 2,53–2,58 s (không dùng lại, n = 47–48); p95 lần lượt
3,1–3,7 s và 4,5–6,0 s.

Các con số này cao hơn Bảng 2.13 vì điều kiện khác: giọng nói thật thay vì câu tổng hợp, tỷ lệ dùng lại thấp hơn, mạng
thật và nhà cung cấp dịch khác. Phân tích cho thấy hai thành phần lớn nhất là thời gian tới token dịch đầu tiên của nhà
cung cấp (khoảng 500 ms) và thời gian Kokoro tổng hợp mệnh đề đầu tiên (201 ms cộng 15 ms mỗi ký tự, r = 0,96). Rút
ngắn mệnh đề đầu tiên là hướng cải tiến tiếp theo.

### 2.4.5 Dịch trong họp video

**Đường truyền media.** Phiên bản thử nghiệm đầu dùng mediasoup tự triển khai. Vì máy chủ không nhận được kết nối từ ngoài vào,
nhóm chuyển sang Cloudflare Realtime SFU. Từ máy chủ, kết nối TCP tới Cloudflare mất khoảng 21 ms, so với
68 ms tới một VPS ở Singapore; một VPS trung chuyển sẽ đi bốn chặng (ước tính 130–140 ms một chiều), còn
SFU của Cloudflare chỉ hai chặng. Thử nghiệm với hai trình duyệt thật cho thời gian khứ hồi (RTT) trung vị 24 ms và qua 11/11
bước kiểm tra chức năng.

**Dịch theo từng người nghe.** Mỗi người nói trong phòng có một "nhánh dịch" (_speaker leg_) dùng chung luồng xử lý tầng với trang
`/translate`. Một lượt nói được dịch và đọc sang mọi ngôn ngữ khác có trong phòng; mỗi người nghe chỉ nhận
phụ đề và âm thanh bằng ngôn ngữ của mình. Trong phòng ba ngôn ngữ Việt/Anh/Trung, mỗi câu sinh ra đúng các
bản dịch sang hai ngôn ngữ còn lại. Qua 153 lần thay đổi phụ đề với các lượt chồng nhau, không người nghe
nào thấy dòng phụ đề nhảy ngược về lượt cũ. Độ trễ tới âm thanh dịch đầu tiên của một người nói trong phòng là
1,38–1,43 s (p50; đo ngày 26–27/10/2026 trên môi trường phát triển, người nói là giọng tổng hợp, tính từ hết câu tới khung
âm thanh dịch đầu tiên ở phía người nói, chưa gồm chặng chuyển tới người nghe và đệm phát); thêm người nghe tiếng Trung
làm tăng 0,07–0,3 s. Ngày 07/12/2026, đệm phát phía người nghe trong phòng họp được tăng từ 60 ms lên 500 ms, vì trong
phòng ba ngôn ngữ mỗi lượt được tổng hợp đồng thời hai giọng và luồng tiếng Việt chỉ đi trước vị trí đang phát
100–200 ms, nên một lần chậm ngắn đã nghe thành chỗ hụt; đổi lại, người nghe bắt đầu nghe bản dịch muộn hơn khoảng
0,44 s. Với đệm 500 ms, phát lại
20 lượt tiếng Việt đã ghi chỉ còn 1 lượt bị hụt.

**Giới hạn tài nguyên.** Hai người nói liên tục trong phòng chiếm hết 6 lượt dịch đồng thời của toàn hệ
thống trong khoảng 186/200 giây, khiến người dùng khác của `/translate` không bắt đầu được lượt nào (0/112
lần thử, trong 5 trên 6 lần chạy). Nhóm giới hạn các nhánh họp dùng tối đa 4 trên 6 lượt; đo lại, `/translate` thông 4/4 lượt trong
cả 5 lần chạy. Cái giá là mỗi nhánh họp mất 12–25 lượt mỗi 200 giây khi quá tải.

**Tiếng vọng trên điện thoại.** Trên điện thoại Android để loa ngoài, micro thu lại bản dịch đang phát và
sinh ra 47 lượt ảo trong 3,5 phút. Nhóm đo mức âm và thử ba cách; giải pháp cuối cùng là cổng chặn mở lượt
mới khi đang phát bản dịch nhận được, chỉ áp dụng trên thiết bị di động. Lần thử đầu của cổng chặn đưa số lượt ảo về 0
ở âm lượng thấp; lần đo có cổng chặn ở âm lượng tối đa chưa được thực hiện. Ngược lại, bộ thu âm gốc trên điện thoại không
tự khuếch đại như trình duyệt: trên Galaxy A13, tiếng nói chỉ đạt 0,007–0,013 RMS, dưới ngưỡng cổng lời nói (khoảng
0,022), nên ứng dụng khuếch đại phần mềm tối đa +14 dB (ở +20 dB, phần âm dư sau khử vọng của bản dịch đang phát làm cổng
lời nói mở và giữ lượt mở).

**Chất lượng dịch trong họp trên production.** Đo trên production ngày 05/11/2026 phát hiện lỗi lớn nhất nằm ở một dòng logic: bản hậu biên tập được tính
và trả tiền nhưng bị bỏ, vì nhánh họp đóng lượt ngay khi có kết quả cuối. Sửa lỗi này giảm tỷ lệ lỗi nghiêm
trọng chiều Việt → Anh từ 39,1% xuống 19,6% (11 lượt được sửa, 2 lượt bị hỏng; kiểm định dấu p ≈ 0,02). Tuy
vậy, so với `/translate` trên cùng âm thanh (17,1% và 4,9%), họp video kém hơn 2,5 và 4,2 điểm ở hai chiều, vượt giới
hạn chênh lệch 2 điểm mà nhóm đặt ra. Mẫu so sánh chỉ gồm hai hội thoại mỗi chiều, và mỗi chiều chỉ vượt ngưỡng đúng một
lượt; chỉ 8/72 bản hậu biên tập lặp lại nguyên văn giữa hai lần dịch, nên khoảng chênh này chưa tách được khỏi biến thiên
của mô hình dịch.

## 2.5 Giải pháp đề xuất và kết luận

### 2.5.1 Giải pháp đề xuất

Bảng 2.14 tổng hợp phương án được chọn cho từng khâu, các phương án đã so sánh và căn cứ lựa chọn. Mọi khâu trừ dịch máy
chạy trên CPU của máy chủ; dịch nháp và hậu biên tập gọi mô hình ngôn ngữ lớn qua API.

**Bảng 2.14. Giải pháp được chọn cho từng khâu của luồng dịch**

| Khâu                        | Giải pháp được chọn                                                                                         | Phương án đã so sánh                                                          | Căn cứ                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------- |
| Nhận dạng tiếng Việt        | Zipformer-30M RNN-T, giải mã tham lam                                                                       | PhoWhisper-small, PengChengStarling, Zipformer 70.000 giờ; giải mã chùm, hotwords | Bảng 2.1–2.3            |
| Nhận dạng tiếng Anh         | Parakeet-TDT-0.6B-v2                                                                                        | Moonshine base, Whisper small.en                                              | Mục 2.2.1               |
| Nhận dạng tiếng Trung       | Paraformer-zh                                                                                               | SenseVoice-small                                                              | Mục 2.2.1               |
| Hiển thị văn bản            | ITN tất định cho chữ số; Dewpoint (tiếng Việt) và CT-Transformer (tiếng Trung) cho dấu câu, viết hoa         | Viết lại bằng mô hình ngôn ngữ lớn                                            | Bảng 2.4                |
| Nhận diện ngôn ngữ          | Xác suất ngôn ngữ của Whisper base, cửa sổ tối thiểu 5 s, khoá nhãn khi có từ 1,3 s tiếng nói và độ tin cậy từ 0,8 | AmberNet, MMS-LID-126, Whisper tiny, cạnh tranh bộ nhận dạng                 | Bảng 2.5, 2.6         |
| Nhận diện người nói         | CAM++, ngưỡng gán và tạo mới 0,50/0,45, bỏ đoạn dưới 300 ms tiếng nói                                        | Ngưỡng 0,375/0,325                                                            | Bảng 2.7               |
| Tổng hợp tiếng Anh, Trung   | Kokoro-82M, tách mệnh đề                                                                                    | Piper (tiếng Anh)                                                             | Bảng 2.8, 2.12           |
| Tổng hợp tiếng Việt         | VieNeu v3 Turbo qua API dạng luồng                                                                          | ZeroTTS; VieNeu tách mệnh đề                                                  | Bảng 2.9                |
| Dịch nháp                   | DeepSeek V4 Flash qua Command Code, gọi dạng luồng, lời người dùng đặt trong khối dữ liệu riêng; dự phòng DeepSeek gọi trực tiếp | Gemini qua gói miễn phí (giai đoạn đầu); lượt người dùng trần         | Mục 2.3.1; Bảng 2.11    |
| Hậu biên tập                | GPT-5.6 Sol có ngữ cảnh hội thoại; kiểm tra tất định cho chiều Anh → Việt                                   | Hậu biên tập không ngữ cảnh                                                   | Bảng 2.10               |
| Luồng hội thoại             | Văn bản tạm mỗi 300 ms, chồng thời gian phát hiện kết thúc câu (150 ms), dịch suy đoán, gọi dịch dạng luồng  | Ghi âm rồi gửi tệp qua REST                                                   | Bảng 2.13               |
| Họp video                   | Cloudflare Realtime SFU; một nhánh dịch cho mỗi người nói, tối đa 4/6 lượt đồng thời; đệm phát 500 ms          | mediasoup tự triển khai                                                       | Mục 2.4.5               |

_Nguồn: nhóm thực hiện._

Phần dùng sẵn và phần nhóm thực hiện được tách như sau. **Dùng sẵn:** các mô hình tiền huấn luyện trong Bảng 2.14 cùng
Dewpoint và CT-Transformer (dấu câu), CAM++ (đặc trưng giọng nói), thư viện suy luận sherpa-onnx và ONNX Runtime,
Cloudflare Realtime SFU, và các mô hình dịch, hậu biên tập, giám khảo gọi qua API. **Nhóm thực hiện:** phân lượt và cổng
lời nói phía client, dịch suy đoán, cơ chế chốt văn bản tạm, tách mệnh đề, chính sách khoá nhãn ngôn ngữ, quy tắc gán người
nói, ITN tiếng Việt, nhánh dịch trong họp, và các bộ đo dùng để chọn từng thành phần.

Chương 3 lấy giải pháp này làm đầu vào để phân tích yêu cầu và thiết kế hệ thống; mục 4.1.4 trình bày cách các thành
phần trong Bảng 2.14 được tích hợp vào kiến trúc.

### 2.5.2 Bài học về phương pháp

Qua các thực nghiệm, nhóm rút ra năm bài học: (1) **phải đo trên phần cứng đích**, vì số công bố lệch theo cả hai hướng
(mục 2.2.1); (2) **tập kiểm tra sạch không đại diện cho sản phẩm**, vì thứ hạng mô hình STT đảo ngược khi chuyển từ VIVOS
sang âm thanh thật (mục 2.2.1); (3) **chỉ số chuẩn hoá có thể che lỗi sản phẩm**, vì WER bỏ qua chữ hoa và dấu câu (mục
2.2.2); (4) **kiểm thử có thể "chứng minh" điều không xảy ra**, như cơ chế dịch suy đoán qua mọi kiểm thử nhưng không bao
giờ có hiệu lực (mục 2.4.3); (5) **phải ghi rõ mốc đo**, vì cùng một độ trễ đọc từ máy chủ và tính từ lúc người nói
dừng chênh nhau hơn nửa giây (mục 2.4.4).

### 2.5.3 Kết luận

Chương 2 đã khảo sát và đánh giá các phương án cho từng khâu của luồng dịch: chọn mô hình nhận dạng và tổng hợp tiếng
nói bằng đo đạc trên phần cứng đích, lớp hiển thị tiếng Việt bằng ITN tất định, nhận diện ngôn ngữ và người nói, dịch
máy có hậu biên tập theo ngữ cảnh được đánh giá bằng giám khảo đã hiệu chuẩn, và các kỹ thuật giảm độ trễ. Với giọng
tổng hợp trên một máy (tháng 7/2026), độ trễ từ hết câu tới âm thanh dịch đầu tiên đạt 907 ms (p50) và 1.582 ms (p95),
đạt mục tiêu ≤ 1.200 ms và ≤ 1.800 ms của Bảng 2.13 và dưới mốc 2 giây của yêu cầu phi chức năng. Trên production với
giọng thật, số phía máy chủ là 1,54–2,16 s (p50) tuỳ việc dùng lại bản dịch suy đoán; tính từ lúc người nói dừng là
khoảng 2,1–2,8 s, chưa đạt mốc 2 giây. Hậu biên tập giảm lỗi dịch nghiêm trọng chiều Việt → Anh từ 23,7% xuống 1,3%
trong phép phát lại, trong đó riêng phần ngữ cảnh giảm từ 9,2% xuống 1,3%; ở chiều Anh → Việt, một bước kiểm tra tất
định chặn các bản sửa thêm tên riêng hoặc chữ số không có trong lời nói. Giải pháp tổng hợp ở Bảng 2.14 là đầu vào cho
Chương 3, nơi hệ thống được phân tích và thiết kế.
