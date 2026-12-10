# CHƯƠNG 1. TỔNG QUAN VÀ CƠ SỞ LÝ THUYẾT

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Mục 1.2 dựa trên tìm kiếm web ngày 19/11/2026; tính năng sản phẩm thương mại thay đổi nhanh, cần kiểm lại
  trước khi nộp. Nguồn ghi ở cuối file.
- Trích dẫn đã đánh số theo IEEE, khớp với 06-tai-lieu-tham-khao.md.
-->

Chương này giới thiệu bài toán dịch thoại thời gian thực, khảo sát một số sản phẩm hiện có, trình bày cơ sở
lý thuyết về xử lý tiếng nói, dịch máy, truyền thông thời gian thực, kiến trúc microservice, và các công nghệ được
dùng để xây dựng hệ thống Chatofy.

## 1.1 Bài toán dịch thoại thời gian thực

### 1.1.1 Phát biểu bài toán

Dịch thoại thời gian thực (_real-time speech translation_) là bài toán nhận lời nói ở ngôn ngữ nguồn và tạo
ra bản dịch ở ngôn ngữ đích, dưới dạng chữ, giọng nói hoặc cả hai, trong khi cuộc hội thoại đang diễn ra.
Khác với dịch văn bản, đầu vào là một luồng âm thanh liên tục: hệ thống phải tự quyết định khi nào một câu đã
kết thúc, câu đó thuộc ngôn ngữ nào và do ai nói, rồi mới dịch.

Với hội thoại, trải nghiệm phụ thuộc vào ba yếu tố: **độ trễ** từ khi người nói dừng đến khi người nghe nhận được bản
dịch (trễ quá lớn thì hai người nói chồng lên nhau hoặc phải chờ lâu); **độ chính xác**, với lỗi đến từ nghe sai, dịch sai
hoặc cắt câu sai chỗ; và **phản hồi liên tục**, tức người dùng thấy chữ hiện ra trong lúc đang nói.

### 1.1.2 Hai hướng tiếp cận

**Hướng tầng (_cascade_)** ghép ba thành phần độc lập: nhận dạng tiếng nói (ASR hoặc STT) chuyển âm thanh thành
văn bản, dịch máy (MT) chuyển văn bản sang ngôn ngữ đích, và tổng hợp tiếng nói (TTS) đọc bản dịch. Ưu điểm là
mỗi thành phần có thể thay thế và đánh giá riêng, văn bản trung gian dùng được cho phụ đề và lưu trữ. Nhược điểm
là độ trễ cộng dồn qua ba bước và lỗi của bước trước lan sang bước sau.

**Hướng đầu-cuối (_end-to-end_)** dùng một mô hình duy nhất nhận âm thanh và sinh trực tiếp bản dịch, thường là
giọng nói. Hướng này có thể giảm độ trễ và giữ được ngữ điệu, nhưng khó kiểm soát từng bước, khó thêm thuật ngữ
riêng, thường chỉ có dưới dạng dịch vụ đám mây, và không nhất thiết hỗ trợ mọi cặp ngôn ngữ.

Chatofy chọn hướng tầng. Nhóm đã dùng thử một mô hình đầu-cuối (Gemini Live [1]); lý do lựa chọn được trình bày ở mục
3.1.1.

### 1.1.3 Các thách thức kỹ thuật

Các thách thức chính gồm: **phát hiện điểm kết thúc câu** (_endpointing_), vì chờ im lặng lâu thì chậm, chờ ngắn thì cắt
giữa câu; **phân lượt** (_turn-taking_) khi hai người dùng chung một micro; **nhận diện ngôn ngữ** của từng lượt ở chế độ
hai chiều; **tiếng vọng**, khi micro thu lại bản dịch phát ra loa; **tài nguyên**, vì mô hình lớn cần GPU; và **tiếng
Việt**, ngôn ngữ có thanh điệu, nhiều từ đồng âm, còn ít mô hình mã nguồn mở chất lượng cao.

## 1.2 Khảo sát các sản phẩm hiện có

### 1.2.1 Google Translate và thiết bị phiên dịch cầm tay

Chế độ hội thoại của Google Translate cho phép hai người dùng chung một điện thoại: ứng dụng nghe, dịch qua lại giữa hai ngôn
ngữ và đọc bản dịch. Ứng dụng không lưu lịch sử có cấu trúc, không có bảng thuật ngữ riêng và không dùng được trong cuộc
họp trực tuyến. Các máy phiên dịch cầm tay hoạt động tương tự trên phần cứng riêng, tiện cho du lịch nhưng tốn chi phí
thiết bị và không phục vụ họp trực tuyến.

### 1.2.2 Microsoft Translator – hội thoại nhiều thiết bị

Microsoft Translator từng cho phép mỗi người tham gia hội thoại bằng thiết bị riêng, nói và đọc bản dịch bằng ngôn ngữ
của mình [2]. Từ cuối năm 2022, hội thoại chỉ tạo được từ ứng dụng di động; ứng dụng web chỉ còn dùng để tham gia [3].
Tính năng này không dùng được trong các nền tảng họp.

### 1.2.3 Google Meet – dịch giọng nói và phụ đề dịch

Google Meet có phụ đề dịch và dịch giọng nói bằng Gemini; tháng 10/2026, dịch giọng nói mở rộng lên 63 ngôn ngữ trên web,
Android và iOS, có tự nhận diện ngôn ngữ, thay cho bản trước chỉ có một số cặp ngôn ngữ và phải đặt một cặp cho cả cuộc
họp [4]. Các tính năng này gắn với gói Google Workspace hoặc Google AI trả phí và chỉ dùng trong Google Meet.

### 1.2.4 Zoom – phụ đề dịch và dịch giọng nói

Zoom có phụ đề dịch là tiện ích trả phí, hỗ trợ 35 ngôn ngữ, có tiếng Việt [5]. Tháng 7/2026, Zoom ra mắt
Voice Translator dịch bằng giọng nói trong cuộc họp, dành cho tài khoản Pro, Business và Enterprise qua ứng dụng máy tính
kèm ZoomMate hoặc gói Live Translation; tính năng hỗ trợ tiếng Anh, Trung, Tây Ban Nha, Pháp, Nhật, chưa có tiếng Việt [6].

### 1.2.5 So sánh và định hướng

**Bảng 1.1. So sánh tính năng các sản phẩm (theo thông tin công bố đến tháng 11/2026)**

| Tiêu chí                              | Google Translate | Google Meet           | Zoom                   | Chatofy                   |
| ------------------------------------- | ---------------- | --------------------- | ---------------------- | ------------------------- |
| Hội thoại mặt đối mặt                 | Có               | Không                 | Không                  | Có                        |
| Họp video có dịch                     | Không            | Có (gói trả phí)      | Có (gói trả phí)       | Có                        |
| Dịch trong cuộc gọi của nền tảng khác | Không            | Không                 | Không                  | Có (tiện ích Chrome)      |
| Đọc bản dịch thành tiếng              | Có               | Có                    | Có, chưa có tiếng Việt | Có                        |
| Lưu và tìm kiếm lịch sử hội thoại     | Hạn chế          | Theo bản ghi cuộc họp | Theo bản ghi cuộc họp  | Có                        |
| Bảng thuật ngữ, ngữ cảnh dịch riêng   | Không            | Không                 | Không                  | Có, dùng chung trong nhóm |
| Biên bản tự động                      | Không            | Có (gói trả phí)      | Có (gói trả phí)       | Có                        |
| Tự triển khai trên máy chủ riêng      | Không            | Không                 | Không                  | Có (phần tiếng nói)       |

_Nguồn: nhóm tổng hợp từ thông tin công bố của các sản phẩm [4]–[6]; cột Google Translate, cùng hai dòng lưu lịch sử và
biên bản tự động, theo dùng thử của nhóm._

Microsoft Translator (mục 1.2.2) không được đưa vào Bảng 1.1 vì hội thoại nhiều thiết bị chỉ còn tạo được từ ứng dụng di
động [3] và chỉ phục vụ hội thoại mặt đối mặt, không dùng được cho họp trực tuyến hay cuộc gọi trên nền tảng khác. Với
Chatofy, chỉ phần tiếng nói tự chạy; dịch máy và media cuộc họp vẫn dùng dịch vụ đám mây.

Theo Bảng 1.1, các sản phẩm lớn hoặc chỉ phục vụ hội thoại mặt đối mặt, hoặc chỉ phục vụ cuộc họp trên chính nền tảng
của mình, và đều là dịch vụ đám mây. Chatofy dùng chung một luồng dịch cho cả ba tình huống (hội thoại trực tiếp, họp video và cuộc gọi trên nền tảng
khác), hỗ trợ thuật ngữ riêng của
người dùng và nhóm, và chạy phần tiếng nói trên chính máy chủ của hệ thống (trong báo cáo gọi là chạy cục bộ), nên phần
này không tốn phí theo lượt và giọng nói không phải gửi tới dịch vụ nhận dạng hay tổng hợp bên ngoài; chỉ văn bản cần
dịch được gửi tới nhà cung cấp dịch. Bản ghi âm (nếu bật lưu) nằm trên Cloudflare R2, và media cuộc họp đi qua
Cloudflare.

### 1.2.6 Đối tượng người dùng

Từ các khoảng trống ở Bảng 1.1, đồ án đặt giả định về hai nhóm người dùng chính và hai nhóm phụ. Đây là giả định
thiết kế để định hướng chức năng, chưa được kiểm chứng bằng khảo sát hay phỏng vấn người dùng:

- **Người đi làm Việt Nam trao đổi với đối tác nói tiếng Anh hoặc tiếng Trung** (nhóm chính): cần dịch trong các
  buổi gặp trực tiếp và các cuộc gọi trên Google Meet hoặc Zoom.
- **Nhóm làm việc đa quốc gia quy mô nhỏ** (nhóm chính): cần một phòng họp mà mỗi người nói tiếng của mình.
- **Khách du lịch và người Việt ra nước ngoài** (nhóm phụ): cần hội thoại ngắn mặt đối mặt.
- **Doanh nghiệp nhỏ có thuật ngữ chuyên ngành** (nhóm phụ): cần một bảng thuật ngữ dùng chung cho cả nhóm.

Hai số liệu chính thức cho thấy bối cảnh của các giả định trên. Năm 2025, Việt Nam đón khoảng 21,2 triệu lượt khách
quốc tế, tăng trên 20% so với năm 2024; hai thị trường lớn nhất là Trung Quốc với hơn 5 triệu lượt và Hàn Quốc với
khoảng 4,3 triệu lượt, đều là nơi tiếng mẹ đẻ không phải tiếng Anh [7]. Tiếng Trung là một trong ba ngôn ngữ của Chatofy. Ở chiều ngược lại, chỉ số thông thạo tiếng Anh
EF EPI công bố năm 2026 xếp Việt Nam thứ 62 với 489 điểm, thuộc nhóm thấp, và kỹ năng nghe chỉ đạt 440 điểm, thuộc nhóm
rất thấp [8]. Chỉ số này đo trên những người tự làm bài kiểm tra của EF nên không đại diện cho toàn dân số, nhưng nó cho
thấy nghe hiểu, đúng là kỹ năng mà một cuộc trò chuyện trực tiếp cần nhất, đang là điểm yếu.

## 1.3 Cơ sở lý thuyết xử lý tiếng nói

### 1.3.1 Nhận dạng tiếng nói

Nhận dạng tiếng nói tự động (_Automatic Speech Recognition_, ASR) chuyển tín hiệu âm thanh thành chuỗi ký tự hoặc
từ. Âm thanh thường được biến đổi thành đặc trưng phổ Mel (_log-Mel filterbank_), mỗi khung khoảng 10 ms, rồi đưa
qua một bộ mã hoá (_encoder_) mạng nơ-ron. Có ba họ kiến trúc giải mã phổ biến: transducer (kèm biến thể TDT), mã hoá–giải mã và
không tự hồi quy.

**Mô hình transducer (RNN-T).** Đề xuất bởi Graves [9], gồm bộ mã hoá âm thanh, mạng dự đoán (_prediction
network_) mô hình hoá chuỗi token đã sinh, và mạng nối (_joint network_) kết hợp hai nguồn để dự đoán token tiếp
theo hoặc ký hiệu rỗng. Transducer phù hợp với nhận dạng streaming và có độ trễ thấp. Zipformer [10] là
một bộ mã hoá cho transducer, xử lý chuỗi ở nhiều tốc độ khung khác nhau theo cấu trúc giống U-Net để giảm chi phí
tính toán. Chatofy dùng mô hình Zipformer 30 triệu tham số cho tiếng Việt.

**Token-and-Duration Transducer (TDT).** Mở rộng của transducer: ngoài token, mô hình dự đoán thêm số khung cần bỏ
qua, giúp giải mã nhanh hơn. Parakeet-TDT-0.6B-v2, mô hình Chatofy dùng cho tiếng Anh, kết hợp bộ mã hoá
FastConformer [11] với bộ giải mã TDT [12], và tự sinh dấu câu, chữ hoa.

**Mô hình mã hoá–giải mã (encoder–decoder).** Whisper [13] là mô hình Transformer mã hoá–giải mã được
huấn luyện trên khoảng 680.000 giờ dữ liệu đa ngôn ngữ có giám sát yếu, đồng thời thực hiện nhiều tác vụ: nhận dạng,
dịch sang tiếng Anh và nhận diện ngôn ngữ. Giải mã tự hồi quy của Whisper chậm trên CPU, nên Chatofy chỉ dùng phần
xác suất ngôn ngữ của Whisper base để nhận diện ngôn ngữ. PhoWhisper [14] là Whisper được tinh chỉnh
cho tiếng Việt.

**Mô hình không tự hồi quy.** Paraformer [15] dự đoán số token và sinh toàn bộ chuỗi trong một bước,
nhanh hơn giải mã tự hồi quy. Chatofy dùng Paraformer cho tiếng Trung.

**Giải mã và danh sách từ ưu tiên.** Giải mã tham lam (_greedy search_) chọn token có xác suất cao nhất ở mỗi bước;
giải mã chùm (_beam search_) giữ nhiều giả thuyết song song. Danh sách từ ưu tiên (_hotwords_ hoặc _contextual
biasing_) cộng điểm cho các cụm từ biết trước như tên riêng.

**Chỉ số đánh giá.** Tỷ lệ lỗi từ được tính:

$$\text{WER} = \frac{S + D + I}{N}$$

trong đó $S$, $D$, $I$ là số từ bị thay thế, xoá, chèn, và $N$ là số từ của câu tham chiếu. Với tiếng Trung, không
có khoảng trắng giữa các từ, nên dùng tỷ lệ lỗi ký tự (CER). Tốc độ được đo bằng hệ số thời gian thực
$\text{RTF} = t_{\text{xử lý}} / t_{\text{âm thanh}}$.

### 1.3.2 Phát hiện giọng nói và phân lượt

Bộ phát hiện giọng nói (_Voice Activity Detection_, VAD) phân loại mỗi khung âm thanh là có tiếng nói hay không.
Cách đơn giản nhất là so biên độ căn quân phương (_root mean square_, RMS) của khung với một ngưỡng; các mô hình học sâu như Silero VAD [16] phân biệt
tốt hơn tiếng nói với nhạc và tiếng ồn.

Từ đầu ra VAD, hệ thống xác định điểm kết thúc lượt: một lượt kết thúc khi im lặng kéo dài quá một khoảng chờ
(_hangover_). Khoảng chờ dài làm tăng độ trễ, khoảng chờ ngắn làm cắt câu khi người nói ngập ngừng. Một kỹ thuật bù
trừ là **dịch suy đoán**: bắt đầu xử lý ngay khi có im lặng ngắn, và chỉ dùng kết quả nếu sau đó người nói thực sự
dừng.

### 1.3.3 Nhận diện ngôn ngữ và nhận diện người nói

**Nhận diện ngôn ngữ** (_Language Identification_, LID) xác định ngôn ngữ của một đoạn âm thanh. Có thể dùng mô hình
chuyên dụng (như MMS-LID [17], AmberNet [18]), dùng xác suất ngôn ngữ của một mô hình ASR đa ngôn ngữ (như Whisper),
hoặc cho nhiều bộ nhận dạng cùng chạy rồi so sánh độ tin cậy. Độ chính xác giảm mạnh với đoạn âm thanh ngắn, nên
hệ thống thời gian thực phải cân bằng giữa hiển thị nhãn sớm và hiển thị nhãn đúng.

**Nhận diện người nói** dựa trên vector đặc trưng giọng nói (_speaker embedding_): một mạng nơ-ron ánh xạ đoạn âm
thanh thành một vector có số chiều cố định, sao cho các đoạn của cùng một người gần nhau. Độ tương đồng giữa hai vector
$a$ và $b$ được đo bằng cosine:

$$\cos(a, b) = \frac{a \cdot b}{\lVert a \rVert \, \lVert b \rVert}$$

Chatofy dùng CAM++ [19], một mạng xác minh người nói dựa trên mạng nơ-ron trễ thời gian (TDNN) với cơ chế che theo ngữ cảnh, sinh vector
192 chiều.

### 1.3.4 Tổng hợp tiếng nói

Tổng hợp tiếng nói (_Text-to-Speech_, TTS) hiện đại gồm hai phần: mô hình âm học sinh biểu diễn trung gian (như phổ
Mel) từ văn bản, và bộ tạo sóng âm (_vocoder_) chuyển biểu diễn đó thành tín hiệu. Nhiều mô hình mới gộp hai phần
thành một. Kokoro-82M là mô hình 82 triệu tham số, giấy phép Apache-2.0, được Chatofy dùng cho tiếng Anh và tiếng
Trung. VieNeu [20] là mô hình TTS tiếng Việt mã nguồn mở có API sinh âm thanh dạng luồng; Chatofy dùng bản VieNeu v3
Turbo cho tiếng Việt.

Ba chỉ số chính để đánh giá TTS:

- **MOS** (_Mean Opinion Score_): người nghe chấm điểm từ 1 đến 5, lấy trung bình, theo khuyến nghị ITU-T P.800
  [21].
- **Độ dễ hiểu**: đưa âm thanh tổng hợp qua một mô hình ASR rồi đo WER so với văn bản gốc (_round-trip WER_).
- **TTFA** (_time to first audio_): thời gian tới mẫu âm thanh đầu tiên. Với dạng luồng, cần xét thêm việc âm thanh
  có bị ngắt quãng không (_underrun_), tức tốc độ sinh có theo kịp tốc độ phát không.

### 1.3.5 Dịch máy bằng mô hình ngôn ngữ lớn

Các mô hình ngôn ngữ lớn (LLM) hiện nay dịch tốt nhiều cặp ngôn ngữ mà không cần huấn luyện riêng. Chất lượng có thể
cải thiện bằng lời nhắc (_prompt_) chứa ngữ cảnh hội thoại trước đó, chủ đề và bảng thuật ngữ. Gọi API ở chế độ luồng
(_streaming_) giúp nhận token đầu tiên sớm hơn. Hai rủi ro cần xử lý: hạn mức yêu cầu của nhà cung cấp, và **tấn công
chèn lệnh** (_prompt injection_), tức văn bản cần dịch là lời người dùng nên có thể chứa câu lệnh khiến mô hình làm
theo thay vì dịch.

**Đánh giá chất lượng dịch.** Các thước đo tự động truyền thống so bản dịch với bản tham chiếu: BLEU [22] dựa
trên n-gram từ, chrF [23] dựa trên n-gram ký tự. COMET [24] dùng mô hình nơ-ron học từ điểm do người
chấm; biến thể CometKiwi [25] không cần bản tham chiếu. Khung MQM (_Multidimensional Quality Metrics_)
[26] phân loại từng lỗi theo loại và mức độ nghiêm trọng. Gần đây, nhiều nghiên cứu dùng chính LLM làm giám khảo
(_LLM-as-a-judge_) [27]; cách này cần được hiệu chuẩn trên các lỗi biết trước để đảm bảo đáng tin.

## 1.4 Truyền thông thời gian thực

### 1.4.1 WebSocket

WebSocket [28] cung cấp kênh truyền hai chiều, liên tục giữa client và máy chủ trên một kết nối TCP, được thiết lập
bằng cách nâng cấp (_upgrade_) một yêu cầu HTTP. Chatofy dùng WebSocket để gửi khung âm thanh từ trang web, tiện ích hoặc
ứng dụng di động lên máy chủ và nhận văn bản, bản dịch, âm thanh về.

### 1.4.2 WebRTC

WebRTC [29] là tập chuẩn cho phép trình duyệt truyền âm thanh, video và dữ liệu trực tiếp với độ trễ thấp qua giao thức
UDP. Hai bên trao đổi mô tả phiên (SDP) theo mô hình offer/answer qua một kênh báo hiệu riêng. Giao thức thiết lập kết nối
ICE [30] tìm đường vượt qua bộ chuyển đổi địa chỉ mạng (NAT): thử địa chỉ cục bộ, địa chỉ công khai do máy chủ STUN
(_Session Traversal Utilities for NAT_) cho biết, và cuối cùng là chuyển tiếp qua máy chủ TURN (_Traversal Using
Relays around NAT_).

### 1.4.3 Mô hình kết nối cho cuộc họp nhiều người

**Bảng 1.2. So sánh các mô hình kết nối cuộc họp**

| Mô hình       | Cách hoạt động                                           | Ưu điểm                                   | Nhược điểm                                                   |
| ------------- | -------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------ |
| Lưới (_mesh_) | Mỗi người gửi trực tiếp tới mọi người khác               | Không cần máy chủ media                   | Băng thông tải lên tăng theo số người; chỉ hợp với 2–4 người |
| MCU           | Máy chủ giải mã, trộn tất cả thành một luồng rồi gửi lại | Mỗi người chỉ nhận một luồng              | Máy chủ tốn CPU; tăng độ trễ                                 |
| SFU           | Máy chủ chuyển tiếp chọn lọc các luồng, không giải mã    | Nhẹ cho máy chủ, độ trễ thấp, mở rộng tốt | Mỗi người nhận nhiều luồng                                   |

_Nguồn: nhóm tổng hợp._

Trong ba mô hình ở Bảng 1.2, Chatofy dùng SFU do Cloudflare Realtime cung cấp. API giữ khoá bí mật và điều khiển SFU qua HTTPS; trình duyệt và ứng
dụng di động chỉ trao đổi media với SFU qua WebRTC.

## 1.5 Kiến trúc microservice và triển khai container

### 1.5.1 Kiến trúc nguyên khối và kiến trúc microservice

Ứng dụng nguyên khối (_monolith_) gói mọi chức năng trong một tiến trình và triển khai một lần cho cả hệ thống. Kiến trúc
microservice chia ứng dụng thành nhiều service nhỏ, mỗi service phụ trách một miền nghiệp vụ, chạy trong tiến trình riêng
và giao tiếp với service khác qua mạng [31]. Mỗi service được build, triển khai và đặt lên máy chạy độc lập với các service
còn lại, nên lỗi hay việc nâng cấp một service không buộc dừng cả hệ thống. Cái giá là hệ thống trở thành hệ phân tán: lời
gọi giữa các service có thể chậm hoặc thất bại, dữ liệu nằm ở nhiều nơi, và việc triển khai, giám sát phức tạp hơn [32].
Để phần lớn thao tác chỉ cần một service, ranh giới service thường được vạch theo dữ liệu mà mỗi miền nghiệp vụ sở
hữu.

**Mỗi service một cơ sở dữ liệu** (_database per service_) là mẫu thiết kế trong đó dữ liệu của một service chỉ được
đọc và ghi qua chính service đó [33]. Mẫu này giữ các service tách rời nhau, nhưng giữa dữ liệu của hai service không còn
khoá ngoại hay giao dịch chung; tính nhất quán giữa chúng do tầng ứng dụng đảm bảo.

**Giao tiếp giữa các service** có hai dạng. Giao tiếp đồng bộ (REST qua HTTP, hoặc gRPC) dùng khi bên gọi phải có câu trả
lời mới làm tiếp được. Giao tiếp bất đồng bộ qua hàng đợi hoặc luồng sự kiện, ví dụ Redis Streams [34], dùng khi bên gửi
không cần chờ: bên nhận đọc sự kiện theo nhịp của mình, và sự kiện vẫn được giữ lại nếu bên nhận tạm ngừng.

### 1.5.2 Container và điều phối bằng Kubernetes

Container đóng gói một ứng dụng cùng các thư viện nó cần thành một image, chạy giống nhau trên mọi máy. Kubernetes [35]
điều phối container trên một cụm nhiều máy (_node_). Đơn vị chạy nhỏ nhất là pod, gồm một hoặc vài container dùng chung
mạng. Kubernetes đặt pod lên node theo tài nguyên còn trống và theo các ràng buộc như taint (node có taint từ chối mọi pod
không khai báo chịu được taint đó), khởi động lại pod bị lỗi và thay dần pod cũ bằng phiên bản mới. Chính sách mạng
(_NetworkPolicy_) quy định pod nào được gọi tới pod nào. K3s [36] là bản phân phối Kubernetes gọn nhẹ, đóng gói trong một
tệp chạy, phù hợp với cụm nhỏ. Helm [37] gói các tệp cấu hình Kubernetes của một ứng dụng thành một chart có tham số; mỗi
lần cài hoặc nâng cấp tạo một bản phát hành (_release_) có thể quay lại bản trước.

Khi các node nằm ở những mạng khác nhau, chúng cần một mạng riêng để nhìn thấy nhau. WireGuard [38] là giao thức mạng
riêng ảo (VPN) mã hoá mọi gói tin giữa hai máy; Tailscale dựng mạng riêng giữa nhiều máy dựa trên WireGuard. Mục 2.4.3
và 4.1.2 trình bày cách Chatofy áp dụng các khái niệm này.

## 1.6 Công nghệ phát triển

Bảng 1.3 tóm tắt các công nghệ được dùng và lý do lựa chọn; chi tiết kỹ thuật tham khảo từ tài liệu chính thức
của một số công nghệ chính [39]–[48].

**Bảng 1.3. Các công nghệ sử dụng**

| Thành phần                       | Công nghệ                                            | Lý do lựa chọn                                                                 |
| -------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------ |
| Tổ chức mã nguồn                 | Turborepo + pnpm (monorepo)                          | Dùng chung mã giữa web, extension, mobile; cache build                         |
| Ngôn ngữ                         | TypeScript (ứng dụng), Python (sidecar tiếng nói)    | Kiểu tĩnh xuyên suốt; hệ sinh thái mô hình tiếng nói của Python                |
| Hợp đồng dữ liệu                 | zod                                                  | Một schema vừa kiểm tra lúc chạy, vừa sinh kiểu TypeScript và tài liệu OpenAPI |
| Máy chủ                          | NestJS (Express), chia năm service                   | Hỗ trợ WebSocket, tiêm phụ thuộc, tổ chức theo module                          |
| Web                              | Next.js, React, Tailwind CSS, shadcn/ui              | Kết xuất phía máy chủ cho trang công khai; bộ component hỗ trợ khả năng truy cập |
| Tiện ích trình duyệt             | Chrome Manifest V3 (WXT)                             | Thu âm thanh tab cuộc gọi trên Meet, Zoom, Facebook                            |
| Di động                          | Expo (React Native), react-native-webrtc             | Dùng lại mã TypeScript và package chung                                        |
| Cơ sở dữ liệu                    | PostgreSQL + Prisma ORM                              | Dữ liệu quan hệ; migration có kiểm soát; chỉ mục trigram cho tìm kiếm          |
| Bộ nhớ đệm và luồng sự kiện      | Redis                                                | Lưu refresh token xoay vòng, thao tác nguyên tử bằng Lua; Redis Streams cho sự kiện giữa các service |
| Lưu trữ tệp                      | Cloudflare R2                                        | Ảnh đại diện, bản ghi âm hội thoại                                             |
| Media họp video                  | Cloudflare Realtime SFU                              | Không cần tự vận hành máy chủ media; máy chủ không cần nhận kết nối từ ngoài   |
| Suy luận mô hình tiếng nói       | sherpa-onnx, ONNX Runtime, gói vieneu                | Chạy mô hình STT, TTS, speaker embedding trên CPU                              |
| Dịch máy, hậu biên tập, biên bản | Qua Command Code: DeepSeek V4 Flash (dịch nháp), GPT-5.6 Sol (hậu biên tập), Gemini 3.7 Flash (biên bản); dự phòng DeepSeek, Gemini | Chất lượng tốt, chi phí thấp, dễ đổi nhà cung cấp |
| Thanh toán                       | Polar, SePay                                         | Thanh toán quốc tế và chuyển khoản ngân hàng Việt Nam (VietQR)                 |
| Triển khai                       | K3s, Helm, Tailscale, GitHub Actions                 | Cụm hai máy (đám mây và tại chỗ), triển khai từng service; CI kiểm tra mọi thay đổi |
| Kiểm thử                         | Vitest, Playwright, node:test, pytest                | Vitest cho đơn vị và tích hợp, Playwright cho e2e trên trình duyệt thật, node:test cho ứng dụng di động, pytest cho sidecar |

_Nguồn: nhóm tổng hợp từ tài liệu chính thức của một số công nghệ chính [39]–[48]._

## 1.7 Kết luận

Chương 1 đã phát biểu bài toán, khảo sát sản phẩm hiện có và trình bày cơ sở lý thuyết về xử lý tiếng nói, dịch máy,
truyền thông thời gian thực và kiến trúc microservice. Từ khảo sát, đồ án chọn một luồng dịch dạng tầng, phần tiếng nói
chạy cục bộ trên CPU, dùng chung cho hội thoại trực tiếp, họp video và cuộc gọi trên nền tảng khác; Chương 2 phân tích và
thiết kế hệ thống theo hướng đó.

<!--
Nguồn tra cứu cho mục 1.2 (19/11/2026):
- https://workspaceupdates.googleblog.com/2026/10/real-time-speech-translation-in-google-Meet-expands-to-63-languages-with-automatic-language-detection.html
- https://workspaceupdates.googleblog.com/2026/04/speech-translation-in-google-meet-is-now-rolling-out-to-mobile-devices.html
- https://www.microsoft.com/en-us/translator/help/live-feature/
- https://www.microsoft.com/en-us/translator/blog/2022/08/03/transitioning-the-microsoft-translator-web-app-to-a-simplified-experience
- https://techcommunity.microsoft.com/discussions/microsoft-365/microsoft-translator-conversation-feature-stopped-working-%E2%80%9Cunable-to-create-new-/4460628
- https://www.whistleout.com/CellPhones/Apps/is-microsoft-translator-worth-downloading (nguồn thứ cấp, mốc 06/2026)
- https://www.zoom.com/en/blog/translated-captions
- https://news.zoom.com/bridge-the-language-gap-and-connect-people-with-zoom-translated-captions/
-->
