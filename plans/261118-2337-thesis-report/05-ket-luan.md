# KẾT LUẬN

## 1. Kết quả đạt được

Đồ án đã xây dựng hệ thống Chatofy, cho phép những người không cùng ngôn ngữ trò chuyện với nhau bằng tiếng Việt, tiếng
Anh và tiếng Trung. Hệ thống đang chạy trên production và phục vụ ba tình huống: hội thoại trực tiếp trên web, họp video
có dịch, và cuộc gọi trên Google Meet, Zoom, Facebook qua tiện ích Chrome. Hội thoại trực tiếp và họp video cũng có trên
ứng dụng di động, hiện chạy ở bản build phát triển.

Đối chiếu với các mục tiêu đặt ra ở phần Mở đầu:

- **Độ trễ dưới 2 giây:** đạt trong điều kiện phòng thí nghiệm (907 ms p50, 1.582 ms p95). Trên production với giọng nói
  thật, độ trễ trung vị là 1,54 s khi bản dịch suy đoán được dùng lại và 2,16 s khi không.
- **Tiếng nói chạy cục bộ trên CPU:** đạt. Nhận dạng tiếng Việt cục bộ nhanh hơn dịch vụ đám mây 13,3 lần với cùng độ chính
  xác từ; tổng hợp tiếng Việt dạng luồng phát âm thanh đầu tiên sau khoảng 0,2 s.
- **Hội thoại hai chiều Việt–Anh:** đạt phần nhận diện ngôn ngữ, đạt một phần phần gán người nói. Lượt nói từ 1,5 giây trở
  lên được nhận đúng ngôn ngữ trong toàn bộ 85 lượt phát lại; nhãn ngôn ngữ hiện ra trong 3,3 s (p95) trên production. Gán
  người nói đúng 0,921 trên 8 hội thoại production cũ, nhưng hội thoại chỉ có một người nói vẫn có lúc bị tách thành hai
  người (mục 3.7, mục 4.5.5).
- **Dùng chung luồng dịch cho ba tình huống:** đạt; họp video và tiện ích Chrome dùng lại cùng luồng xử lý và cùng package
  client với trang dịch, và ứng dụng di động cũng dùng lại các package này.
- **Đánh giá bằng thực nghiệm tái lập được:** đạt, với khoảng 25 bộ đo và 8.215 test tự động.

Về chất lượng dịch, 77,8% lượt trong 162 lượt hội thoại thật không có lỗi nghiêm trọng, vượt mức 70% đặt ra; sau khi bổ
sung ngữ cảnh cho bước hậu biên tập, lỗi dịch nghiêm trọng chiều Việt → Anh giảm từ 23,7% xuống 1,3% trên cùng tập lượt.

Qua quá trình thực hiện, nhóm rút ra rằng trong một hệ thống thời gian thực, quyết định đúng thường đến từ việc đo đúng
chỗ hơn là từ việc chọn mô hình mạnh hơn: cảm giác "giật" hoá ra là vấn đề phản hồi giao diện; thứ hạng mô hình đảo ngược
khi chuyển từ tập kiểm tra sạch sang âm thanh thật; và một cơ chế tăng tốc đã qua mọi kiểm thử nhưng chưa bao giờ có hiệu lực.

## 2. Hạn chế

- **Dịch máy vẫn phụ thuộc đám mây**, nên hệ thống chưa chạy được hoàn toàn ngoại tuyến và độ trễ chịu ảnh hưởng của nhà
  cung cấp (khoảng 500 ms tới token đầu tiên).
- **Giấy phép mô hình nhận dạng tiếng Việt** (CC-BY-NC-ND-4.0) chỉ cho phép dùng phi thương mại; hệ thống chưa thể bán công
  khai nếu chưa thay mô hình.
- **Chưa tự nhận diện được tiếng Trung**: các cặp có tiếng Trung chỉ chạy một chiều.
- **Khả năng phục vụ đồng thời còn nhỏ.** Toàn bộ phần tiếng nói chạy trên một máy chủ không có GPU, nên hệ thống
  giới hạn tối đa 6 lượt dịch được xử lý cùng lúc, tương đương hai người nói liên tục, trong đó các cuộc họp
  dùng tối đa 4 (mục 3.9.2). Vượt mức này, các sidecar dùng quá số nhân CPU và mọi lượt cùng chậm đi. Mỗi lượt
  chỉ kéo dài vài giây nên số người dùng cùng lúc có thể lớn hơn 6, nhưng khi vượt giới hạn, lượt mới bị từ chối
  trên trang dịch hoặc bị bỏ qua ở nhánh họp. Đồ án chưa đo sức chịu tải theo số người dùng đồng thời, và chưa có cơ chế chạy nhiều bản sao
  sidecar tiếng nói trên nhiều máy.
- **Chất lượng dịch trong họp video** còn kém trang dịch trực tiếp 2,5–4,2 điểm phần trăm lỗi nghiêm trọng; khi nhiều người
  nói liên tục, nhánh dịch của cuộc họp bị bỏ bớt lượt.
- **Chưa kiểm chứng đầy đủ** cuộc họp giữa hai mạng thực khác nhau (Wi-Fi và 4G), tiếng vọng trên loa ngoài của máy tính, và
  thử nghiệm với người dùng thật.
- **Kết nối thời gian thực chưa ổn định hoàn toàn.** Trong lần đo hội thoại 10 phút trên production, kết nối WebSocket
  rớt hai lần. Cơ chế tự nối lại giữ được mọi lượt, nhưng nguyên nhân rớt chưa được xác định và một lần đo chưa đủ để
  biết tần suất.
- **Bản ghi âm hội thoại** nằm trong một bucket cho đọc công khai, chỉ được bảo vệ bằng tên tệp ngẫu nhiên 64 bit; cần
  chuyển sang bucket riêng tư trước khi đưa hệ thống ra công chúng.
- **Ứng dụng di động** đã có các chức năng chính của web nhưng mới chạy ở bản build phát triển trên các thiết bị đã đăng
  ký, chưa phát hành lên App Store hay Google Play, và chưa nghe lại được bản ghi âm hội thoại.
- **Tiện ích Chrome** chưa có trên Chrome Web Store; người dùng cài từ tệp zip ở chế độ nhà phát triển.

## 3. Hướng phát triển

- Chạy dịch máy cục bộ hoặc dùng mô hình dịch nhỏ cho các cặp phổ biến, tiến tới chế độ ngoại tuyến hoàn toàn.
- Thay mô hình nhận dạng tiếng Việt bằng mô hình có giấy phép thương mại và đo lại chất lượng trên âm thanh thật.
- Nhận diện tự động tiếng Trung khi có mô hình chạy CPU đạt ngưỡng chính xác, hoặc khi có GPU.
- Mở rộng theo chiều ngang: chạy nhiều bản sao sidecar tiếng nói sau một bộ cân bằng tải, chuyển giới hạn lượt
  đồng thời từ bộ nhớ của một tiến trình API sang Redis để dùng chung giữa nhiều máy, và đo sức chịu tải theo số
  người dùng đồng thời.
- Rút ngắn mệnh đề đầu tiên đưa vào tổng hợp tiếng nói tiếng Anh, hướng tới độ trễ âm thanh khoảng 0,5 s cho khâu này.
- Phát hành ứng dụng di động lên App Store và Google Play, đưa tiện ích lên Chrome Web Store; tổ chức thử nghiệm với
  người dùng thật.
- Mở rộng thêm ngôn ngữ thông qua registry ngôn ngữ, và đưa hệ thống credit sang bán công khai sau khi hoàn tất danh sách
  kiểm tra trước khi ra mắt.
