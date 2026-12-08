# KẾT LUẬN, KIẾN NGHỊ

## 1. Kết quả đạt được

Hệ thống Chatofy dịch hội thoại giữa tiếng Việt, tiếng Anh và tiếng Trung, đang chạy trên production cho hội thoại trực
tiếp, họp video và cuộc gọi qua tiện ích Chrome, và trên ứng dụng di động (bản build phát triển). Đối chiếu với mục tiêu:

- **Độ trễ dưới 2 giây:** đạt trong điều kiện phòng thí nghiệm (907 ms p50, 1.582 ms p95). Trên production với giọng thật
  (chiều Việt → Anh, đo ngày 10/11/2026), độ trễ trung vị là 1,54 s khi bản dịch suy đoán được dùng lại và 2,16 s khi không. Trong họp video, độ trễ
  1,38–1,43 s (p50) đo trước khi thêm đệm phát 500 ms (mục 3.9.2) và chưa được đo lại.
- **Tiếng nói chạy cục bộ trên CPU:** đạt. Nhận dạng tiếng Việt cục bộ nhanh hơn dịch vụ đám mây 13,3 lần với cùng độ chính
  xác từ; tổng hợp tiếng Việt dạng luồng phát âm thanh đầu tiên sau khoảng 0,2 s.
- **Hội thoại hai chiều Việt–Anh:** đạt phần nhận diện ngôn ngữ (lượt từ 1,5 giây trở lên nhận đúng trong toàn bộ 85 lượt
  phát lại; nhãn hiện ra trong 3,3 s p95 trên production), đạt một phần ở khâu gán người nói (độ chính xác 0,921, 7/8
  hội thoại production cũ khớp hoàn toàn, nhưng hội thoại một người nói vẫn có lúc bị tách thành hai; mục 3.7, mục 4.5.5).
- **Dùng chung luồng dịch:** đạt; họp video, tiện ích và ứng dụng di động dùng lại cùng luồng xử lý và package client.
- **Thực nghiệm tái lập được:** đạt (khoảng 25 bộ đo, 8.775 test tự động). **Thử nghiệm người dùng:** chưa thực hiện.

Ngoài các mục tiêu trên, API được tách thành năm service theo kiến trúc microservice, chia theo dữ liệu, mỗi service một
schema, chạy trên cụm K3s ở hai nơi; đo xen kẽ với bản nguyên khối, bản tách không chậm hơn, và máy tại chỗ hỏng chỉ làm
mất chức năng dịch.

Về chất lượng dịch, 77,8% trong 162 lượt hội thoại thật không có lỗi nghiêm trọng, vượt mức 70% đặt ra; bổ sung ngữ cảnh
cho hậu biên tập giảm lỗi nghiêm trọng chiều Việt → Anh từ 23,7% xuống 1,3%. Bài học rút ra là quyết định đúng
thường đến từ việc đo đúng chỗ hơn là chọn mô hình mạnh hơn, như khi thứ hạng mô hình đảo ngược trên âm thanh thật, hay
một cơ chế tăng tốc vượt qua mọi kiểm thử nhưng chưa bao giờ thực sự có hiệu lực.

## 2. Hạn chế

- **Dịch máy phụ thuộc đám mây:** chưa chạy được ngoại tuyến; độ trễ chịu ảnh hưởng của nhà cung cấp (khoảng 0,4–0,5 s tới
  token đầu tiên).
- **Giấy phép mô hình nhận dạng tiếng Việt** (CC-BY-NC-ND-4.0) chỉ cho phép dùng phi thương mại.
- **Chưa tự nhận diện được tiếng Trung:** các cặp có tiếng Trung chỉ chạy một chiều.
- **Khả năng phục vụ đồng thời nhỏ:** phần tiếng nói chạy trên một máy không GPU, giới hạn 6 lượt dịch cùng lúc (khoảng
  hai người nói liên tục), cuộc họp dùng tối đa 4 trong 6 lượt (mục 3.9.2). Chưa đo tải theo số người dùng.
- **Phụ thuộc vào hai nơi chạy:** mất Tailscale thì không mở được lượt dịch mới; hỏng máy đám mây là ngừng toàn hệ thống.
- **Họp video** có tỷ lệ lượt lỗi nghiêm trọng cao hơn trang dịch 2,5–4,2 điểm phần trăm và bỏ bớt lượt khi nhiều
  người nói liên tục.
- **Chưa kiểm chứng** họp giữa hai mạng khác nhau (Wi-Fi và 4G), tiếng vọng trên loa ngoài, thử nghiệm với người dùng
  thật, và nguyên nhân hai lần rớt WebSocket trong lần đo 10 phút (cơ chế tự nối lại giữ được mọi lượt).
- **Chống chèn lệnh của mô hình dịch chính** kém mô hình dự phòng: trong bộ kiểm tra, mô hình không làm theo câu lệnh
  bị chèn nhưng 4/208 lần lược bỏ câu lệnh đó khỏi bản dịch; bước hậu biên tập chưa được kiểm tra bằng bộ đo này
  (mục 3.8.4).
- **Bản ghi âm** nằm trong bucket đọc công khai, chỉ được bảo vệ bằng khoá đối tượng ngẫu nhiên 64 bit; cần chuyển sang bucket
  riêng tư trước khi ra công chúng.
- **Phát hành:** ứng dụng di động chạy ở bản build phát triển, chưa lên kho ứng dụng;
  tiện ích Chrome chưa có trên Chrome Web Store.

## 3. Hướng phát triển

- Chạy dịch máy cục bộ để tiến tới chế độ ngoại tuyến; thay mô hình nhận dạng tiếng Việt bằng mô hình có giấy phép thương
  mại; tự nhận diện tiếng Trung khi có mô hình CPU đạt ngưỡng hoặc có GPU.
- Chạy nhiều bản sao sidecar tiếng nói và realtime-translate, với giới hạn lượt dùng chung qua Redis; rút ngắn mệnh đề đầu tiên đưa vào
  tổng hợp tiếng Anh, hướng tới độ trễ khoảng 0,5 s cho khâu này.
- Phát hành ứng dụng di động và tiện ích lên các kho ứng dụng, tổ chức thử nghiệm với người dùng thật; mở rộng ngôn ngữ qua
  registry và mở bán credit sau khi hoàn tất danh sách kiểm tra trước khi ra mắt.
