# MỞ ĐẦU

## 1. Lý do chọn đề tài

Người Việt Nam làm việc với đối tác nước ngoài hay đi du lịch thường phải trò chuyện bằng một ngôn ngữ không phải tiếng
mẹ đẻ. Các công cụ dịch phổ biến chỉ phục vụ một tình huống (dịch mặt đối mặt trên điện thoại, hoặc phụ đề dịch gắn với một
nền tảng họp trả phí) và xử lý hoàn toàn trên đám mây. Trong khi đó, mô hình tiếng nói mã nguồn mở đã đủ nhỏ để chạy trên
CPU, và mô hình ngôn ngữ lớn dịch tốt nhiều cặp ngôn ngữ. Đề tài "Nghiên cứu và phát triển hệ thống dịch thoại thời gian
thực Chatofy" kiểm chứng việc ghép các thành phần này thành một hệ thống đủ nhanh để trò chuyện tự nhiên, chạy trên máy
không có GPU, dùng chung cho hội thoại trực tiếp lẫn họp trực tuyến.

## 2. Mục tiêu của đề tài

- Dịch hội thoại giữa tiếng Việt, tiếng Anh và tiếng Trung với độ trễ từ lúc người nói dừng đến lúc nghe bản dịch dưới 2
  giây.
- Chạy nhận dạng và tổng hợp tiếng nói cục bộ trên CPU, không cần khoá API cho phần tiếng nói.
- Hỗ trợ hội thoại hai chiều Việt–Anh trên một thiết bị, tự nhận diện ngôn ngữ và người nói của từng lượt.
- Dùng chung một luồng dịch cho hội thoại trực tiếp trên web, họp video có dịch, và cuộc gọi trên Google Meet, Zoom,
  Facebook qua tiện ích Chrome.
- Đánh giá từng lựa chọn kỹ thuật bằng thực nghiệm có thể tái lập.
- Người dùng thử tự cài đặt và sử dụng được hệ thống mà không cần hỗ trợ.

## 3. Đối tượng, phạm vi và phương pháp nghiên cứu

**Đối tượng nghiên cứu** là các kỹ thuật nhận dạng và tổng hợp tiếng nói, nhận diện ngôn ngữ và người nói, dịch máy bằng
mô hình ngôn ngữ lớn, truyền thông thời gian thực qua WebSocket và WebRTC, và kiến trúc microservice triển khai trên cụm
Kubernetes. **Phạm vi:** trọng tâm là luồng dịch hội thoại
trên web và họp video có dịch; các chức năng hỗ trợ (tài khoản, lịch sử, thuật ngữ, nhóm, credit), tiện ích Chrome và ứng
dụng di động (đã có các chức năng chính của web nhưng mới chạy ở bản build phát triển) được trình bày ở mức thiết kế và
giao diện. Đồ án không huấn luyện mô hình mới; đóng góp nằm ở kỹ thuật hệ thống và phương pháp đánh giá.

**Phương pháp** là "khảo sát → đo đạc → quyết định": đo các phương án bằng bộ đo tái lập được trên chính phần cứng sẽ chạy,
quyết định theo ngưỡng đặt trước, đo lại sau mỗi thay đổi và kiểm chứng bằng nhiều cách (phát lại offline, trình duyệt
thật, production); kho mã có khoảng 25 bộ đo trong thư mục `benchmarks/`.

## 4. Đóng góp chính của đồ án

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

## 5. Bố cục của báo cáo

Chương 1 trình bày cơ sở lý thuyết: bài toán dịch thoại thời gian thực, khảo sát các sản phẩm hiện có, lý thuyết xử lý
tiếng nói và dịch máy, và các công nghệ phát triển. Chương 2 khảo sát và đánh giá các phương pháp cho từng khâu của
luồng dịch thoại thời gian thực, từ đó đề xuất giải pháp mô hình và kỹ thuật. Chương 3 phân tích và thiết kế hệ thống
dựa trên giải pháp đó. Chương 4 trình bày kiến trúc hệ thống, cách tích hợp giải pháp AI vào kiến trúc, cài đặt, giao
diện và kiểm thử, kèm đối chiếu yêu cầu. Phần Kết luận, kiến nghị tổng kết kết quả, hạn chế và hướng phát triển.
