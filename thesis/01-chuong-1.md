# CHƯƠNG 1. TỔNG QUAN VỀ BÀI TOÁN

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Mục 1.2 dựa trên tìm kiếm web ngày 19/11/2026; tính năng sản phẩm thương mại thay đổi nhanh, cần kiểm lại
  trước khi nộp. Nguồn ghi ở cuối file.
- Trích dẫn đã đánh số theo IEEE, khớp với 07-tai-lieu-tham-khao.md.
-->

Chương này giới thiệu tổng quan về bài toán của đồ án: phát biểu bài toán dịch thoại thời gian thực và các thách thức
kỹ thuật của nó, khảo sát các sản phẩm hiện có để xác định khoảng trống mà đồ án hướng tới, rồi từ đó đặt ra mục tiêu
và phạm vi của đồ án. Cuối chương nêu các đóng góp chính và bố cục của báo cáo.

## 1.1. Đặt vấn đề

Người Việt Nam làm việc với đối tác nước ngoài hay đi du lịch thường phải trò chuyện bằng một ngôn ngữ không phải tiếng
mẹ đẻ. Các công cụ dịch phổ biến chỉ phục vụ một tình huống (dịch mặt đối mặt trên điện thoại, hoặc phụ đề dịch gắn với một
nền tảng họp trả phí) và xử lý hoàn toàn trên đám mây. Trong khi đó, mô hình tiếng nói mã nguồn mở đã đủ nhỏ để chạy trên
CPU, và mô hình ngôn ngữ lớn dịch tốt nhiều cặp ngôn ngữ. Đề tài "Nghiên cứu và phát triển hệ thống dịch thoại thời gian
thực Chatofy" kiểm chứng việc ghép các thành phần này thành một hệ thống đủ nhanh để trò chuyện tự nhiên, chạy trên máy
không có GPU, dùng chung cho hội thoại trực tiếp lẫn họp trực tuyến.

### 1.1.1. Phát biểu bài toán

Dịch thoại thời gian thực (_real-time speech translation_) là bài toán nhận lời nói ở ngôn ngữ nguồn và tạo
ra bản dịch ở ngôn ngữ đích, dưới dạng chữ, giọng nói hoặc cả hai, trong khi cuộc hội thoại đang diễn ra.
Khác với dịch văn bản, đầu vào là một luồng âm thanh liên tục: hệ thống phải tự quyết định khi nào một câu đã
kết thúc, câu đó thuộc ngôn ngữ nào và do ai nói, rồi mới dịch.

Với hội thoại, trải nghiệm phụ thuộc vào ba yếu tố: **độ trễ** từ khi người nói dừng đến khi người nghe nhận được bản
dịch (trễ quá lớn thì hai người nói chồng lên nhau hoặc phải chờ lâu); **độ chính xác**, với lỗi đến từ nghe sai, dịch sai
hoặc cắt câu sai chỗ; và **phản hồi liên tục**, tức người dùng thấy chữ hiện ra trong lúc đang nói.

### 1.1.2. Hai hướng tiếp cận

**Hướng tầng (_cascade_)** ghép ba thành phần độc lập: nhận dạng tiếng nói (ASR hoặc STT) chuyển âm thanh thành
văn bản, dịch máy (MT) chuyển văn bản sang ngôn ngữ đích, và tổng hợp tiếng nói (TTS) đọc bản dịch. Ưu điểm là
mỗi thành phần có thể thay thế và đánh giá riêng, văn bản trung gian dùng được cho phụ đề và lưu trữ. Nhược điểm
là độ trễ cộng dồn qua ba bước và lỗi của bước trước lan sang bước sau.

**Hướng đầu-cuối (_end-to-end_)** dùng một mô hình duy nhất nhận âm thanh và sinh trực tiếp bản dịch, thường là
giọng nói. Hướng này có thể giảm độ trễ và giữ được ngữ điệu, nhưng khó kiểm soát từng bước, khó thêm thuật ngữ
riêng, thường chỉ có dưới dạng dịch vụ đám mây, và không nhất thiết hỗ trợ mọi cặp ngôn ngữ.

Chatofy chọn hướng tầng. Nhóm đã dùng thử một mô hình đầu-cuối (Gemini Live [1]); lý do lựa chọn được trình bày ở
mục 3.1.1.

### 1.1.3. Các thách thức kỹ thuật

Các thách thức chính gồm: **phát hiện điểm kết thúc câu** (_endpointing_), vì chờ im lặng lâu thì chậm, chờ ngắn thì cắt
giữa câu; **phân lượt** (_turn-taking_) khi hai người dùng chung một micro; **nhận diện ngôn ngữ** của từng lượt ở chế độ
hai chiều; **tiếng vọng**, khi micro thu lại bản dịch phát ra loa; **tài nguyên**, vì mô hình lớn cần GPU; và **tiếng
Việt**, ngôn ngữ có thanh điệu, nhiều từ đồng âm, còn ít mô hình mã nguồn mở chất lượng cao.

## 1.2. Khảo sát các sản phẩm hiện có

### 1.2.1. Google Translate và thiết bị phiên dịch cầm tay

Chế độ hội thoại của Google Translate cho phép hai người dùng chung một điện thoại: ứng dụng nghe, dịch qua lại giữa hai ngôn
ngữ và đọc bản dịch. Ứng dụng không lưu lịch sử có cấu trúc, không có bảng thuật ngữ riêng và không dùng được trong cuộc
họp trực tuyến. Các máy phiên dịch cầm tay hoạt động tương tự trên phần cứng riêng, tiện cho du lịch nhưng tốn chi phí
thiết bị và không phục vụ họp trực tuyến.

### 1.2.2. Microsoft Translator – hội thoại nhiều thiết bị

Microsoft Translator từng cho phép mỗi người tham gia hội thoại bằng thiết bị riêng, nói và đọc bản dịch bằng ngôn ngữ
của mình [2]. Từ cuối năm 2022, hội thoại chỉ tạo được từ ứng dụng di động; ứng dụng web chỉ còn dùng để tham gia [3].
Tính năng này không dùng được trong các nền tảng họp.

### 1.2.3. Google Meet – dịch giọng nói và phụ đề dịch

Google Meet có phụ đề dịch và dịch giọng nói bằng Gemini; tháng 10/2026, dịch giọng nói mở rộng lên 63 ngôn ngữ trên web,
Android và iOS, có tự nhận diện ngôn ngữ, thay cho bản trước chỉ có một số cặp ngôn ngữ và phải đặt một cặp cho cả cuộc
họp [4]. Các tính năng này gắn với gói Google Workspace hoặc Google AI trả phí và chỉ dùng trong Google Meet.

### 1.2.4. Zoom – phụ đề dịch và dịch giọng nói

Zoom có phụ đề dịch là tiện ích trả phí, hỗ trợ 35 ngôn ngữ, có tiếng Việt [5]. Tháng 7/2026, Zoom ra mắt
Voice Translator dịch bằng giọng nói trong cuộc họp, dành cho tài khoản Pro, Business và Enterprise qua ứng dụng máy tính
kèm ZoomMate hoặc gói Live Translation; tính năng hỗ trợ tiếng Anh, Trung, Tây Ban Nha, Pháp, Nhật, chưa có tiếng Việt [6].

### 1.2.5. So sánh và định hướng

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

_Nguồn: tổng hợp từ [4]–[6]; cột Google Translate và hai dòng lưu lịch sử, biên bản tự động theo dùng thử của nhóm._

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

## 1.3. Mục tiêu của đồ án

### 1.3.1. Mục tiêu tổng quát

Từ các khoảng trống ở mục 1.2.5, đồ án đặt mục tiêu xây dựng một hệ thống dịch thoại thời gian thực đủ nhanh để hai
người trò chuyện tự nhiên, chạy phần tiếng nói trên máy chủ không có GPU, và dùng chung một luồng dịch cho cả ba tình
huống: hội thoại trực tiếp, họp video và cuộc gọi trên nền tảng khác. Đồ án không huấn luyện mô hình mới; mỗi lựa chọn
kỹ thuật được quyết định bằng phép đo trên chính phần cứng sẽ chạy.

### 1.3.2. Mục tiêu cụ thể

Mục tiêu tổng quát được cụ thể hoá thành sáu mục tiêu:

- Dịch hội thoại giữa tiếng Việt, tiếng Anh và tiếng Trung với độ trễ từ lúc người nói dừng đến lúc nghe bản dịch dưới 2
  giây.
- Chạy nhận dạng và tổng hợp tiếng nói cục bộ trên CPU, không cần khoá API cho phần tiếng nói.
- Hỗ trợ hội thoại hai chiều Việt–Anh trên một thiết bị, tự nhận diện ngôn ngữ và người nói của từng lượt.
- Dùng chung một luồng dịch cho hội thoại trực tiếp trên web, họp video có dịch, và cuộc gọi trên Google Meet, Zoom,
  Facebook qua tiện ích Chrome.
- Đánh giá từng lựa chọn kỹ thuật bằng thực nghiệm có thể tái lập.
- Người dùng thử tự cài đặt và sử dụng được hệ thống mà không cần hỗ trợ.

Bảng 1.2 cho biết mỗi mục tiêu xuất phát từ thách thức hay khoảng trống nào, và được đánh giá ở đâu trong báo cáo.

**Bảng 1.2. Mục tiêu cụ thể, nguồn gốc và nơi đánh giá**

| Mục tiêu                                          | Xuất phát từ                                                         | Đánh giá ở              |
| ------------------------------------------------- | -------------------------------------------------------------------- | ----------------------- |
| Độ trễ dưới 2 giây cho ba ngôn ngữ                | Thách thức về độ trễ và điểm kết thúc câu (mục 1.1.3)                | Mục 3.4, Bảng 5.5      |
| Tiếng nói chạy cục bộ trên CPU                    | Thách thức về tài nguyên; các sản phẩm khảo sát đều là dịch vụ đám mây | Mục 3.2, Bảng 5.5      |
| Hội thoại hai chiều Việt–Anh trên một thiết bị    | Thách thức về phân lượt và nhận diện ngôn ngữ (mục 1.1.3)            | Mục 3.2.3, 3.2.4        |
| Một luồng dịch cho ba tình huống                  | Mỗi sản phẩm chỉ phục vụ một tình huống (Bảng 1.1)                   | Mục 3.4.5, 4.4.4        |
| Thực nghiệm tái lập được                          | Số liệu công bố của mô hình không phản ánh phần cứng và dữ liệu thật | Chương 3                |
| Người dùng tự cài đặt và sử dụng                  | Hệ thống hướng tới người dùng phổ thông, không có người hỗ trợ       | Bảng 5.5               |

### 1.3.3. Đối tượng, phạm vi và phương pháp nghiên cứu

**Đối tượng nghiên cứu** là các kỹ thuật nhận dạng và tổng hợp tiếng nói, nhận diện ngôn ngữ và người nói, dịch máy bằng
mô hình ngôn ngữ lớn, truyền thông thời gian thực qua WebSocket và WebRTC, và kiến trúc microservice triển khai trên cụm
Kubernetes. **Phạm vi:** trọng tâm là luồng dịch hội thoại
trên web và họp video có dịch; các chức năng hỗ trợ (tài khoản, lịch sử, thuật ngữ, nhóm, credit), tiện ích Chrome và ứng
dụng di động (đã có các chức năng chính của web nhưng mới chạy ở bản build phát triển) được trình bày ở mức thiết kế và
giao diện. Đóng góp của đồ án nằm ở kỹ thuật hệ thống và phương pháp đánh giá.

**Phương pháp** là "khảo sát → đo đạc → quyết định": đo các phương án bằng bộ đo tái lập được trên chính phần cứng sẽ chạy,
quyết định theo ngưỡng đặt trước, đo lại sau mỗi thay đổi và kiểm chứng bằng nhiều cách (phát lại offline, trình duyệt
thật, production); kho mã có khoảng 25 bộ đo trong thư mục `benchmarks/`.

## 1.4. Đóng góp chính và bố cục của báo cáo

### 1.4.1. Đóng góp chính

1. Luồng dịch dạng tầng chạy phần tiếng nói trên CPU, đạt độ trễ từ hết câu tới âm thanh dịch đầu tiên 907 ms (p50) và
   1.582 ms (p95) với giọng tổng hợp trên một máy (32 lượt Việt → Anh, tháng 7/2026), nhờ cho các bước phát hiện kết thúc
   câu, tách mệnh đề, gọi API dạng luồng và dịch suy đoán chạy chồng lên nhau. Trên production với giọng thật, độ trễ tính
   từ lúc người nói dừng là khoảng 2,1–2,8 s (p50).
2. Nhận diện ngôn ngữ theo từng lượt cho hội thoại hai chiều Việt–Anh, chọn qua bộ đo so sánh năm phương án trên 8.126
   lượt hội thoại (mô hình Whisper base dùng sẵn; nhóm làm phần cửa sổ, chính sách khoá nhãn và bộ đo).
3. Họp video dịch theo từng người nghe trên SFU, dùng chung luồng dịch với hội thoại trực tiếp.
4. Lớp hiển thị tiếng Việt bằng chuẩn hoá văn bản ngược tất định, đưa tỷ lệ chữ số đúng từ 0% lên 100% (42/42 chữ số trên
   tập phát triển 22 câu; 59/59 trên tập giữ lại dạng văn bản) với chi phí dưới 1 ms mỗi lượt.
5. Đánh giá chất lượng dịch bằng mô hình ngôn ngữ lớn đã hiệu chuẩn; trong phép phát lại 162 lượt, hậu biên tập có ngữ
   cảnh hội thoại giảm lỗi dịch nghiêm trọng chiều Việt → Anh từ 23,7% (bản đã lưu) xuống 1,3%, trong đó riêng việc thêm
   ngữ cảnh giảm từ 9,2% xuống 1,3%.

### 1.4.2. Bố cục của báo cáo

Sau Chương 1, báo cáo gồm bốn chương và phần kết luận. Chương 2 trình bày cơ sở lý thuyết và các công nghệ sử dụng, gồm
công nghệ AI, công nghệ triển khai, công nghệ frontend và công nghệ backend. Chương 3 khảo sát và đánh giá các phương
pháp cho từng khâu của luồng dịch thoại thời gian thực, từ đó đề xuất giải pháp mô hình và kỹ thuật. Chương 4 phân tích
và thiết kế hệ thống dựa trên giải pháp đó, gồm kiến trúc hệ thống, cách tích hợp giải pháp AI vào kiến trúc và thiết kế
chi tiết. Chương 5 trình bày môi trường, cài đặt, triển khai, giao diện và kiểm thử, kèm đối chiếu yêu cầu. Phần Kết
luận, kiến nghị tổng kết kết quả, hạn chế và hướng phát triển.

## 1.5. Kết luận chương

Chương 1 đã phát biểu bài toán dịch thoại thời gian thực, nêu hai hướng tiếp cận và các thách thức kỹ thuật chính, và
khảo sát các sản phẩm hiện có. Khảo sát cho thấy các sản phẩm lớn hoặc chỉ phục vụ hội thoại mặt đối mặt, hoặc chỉ phục
vụ cuộc họp trên chính nền tảng của mình, và đều là dịch vụ đám mây. Từ đó đồ án đặt mục tiêu xây dựng một luồng dịch
dạng tầng, phần tiếng nói chạy cục bộ trên CPU, dùng chung cho hội thoại trực tiếp, họp video và cuộc gọi trên nền
tảng khác, với sáu mục tiêu cụ thể đo được. Chương 2 trình bày cơ sở lý thuyết và các công nghệ được dùng để xây dựng
hệ thống.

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
