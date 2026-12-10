# KẾT LUẬN, KIẾN NGHỊ

## 1. Kết quả đạt được

Hệ thống Chatofy dịch hội thoại giữa tiếng Việt, tiếng Anh và tiếng Trung, đang chạy trên production cho hội thoại trực
tiếp, họp video và tiện ích Chrome, và trên ứng dụng di động (bản build phát triển). Đối chiếu với mục tiêu:

- **Độ trễ dưới 2 giây:** đạt với giọng tổng hợp trên một máy (907 ms p50, 1.582 ms p95, tháng 7/2026); chưa đạt trên
  production. Với giọng thật (chiều Việt → Anh, đo ngày 10/11/2026), số phía máy chủ là 1,54 s (p50) khi bản dịch suy
  đoán được dùng lại và 2,16 s khi không; tính từ lúc người nói dừng (cộng 500 ms chờ im lặng và thời gian mạng) là
  khoảng 2,1 s và 2,8 s, và chỉ khoảng 30% lượt giọng thật dùng lại được bản dịch suy đoán. Họp video (môi trường phát
  triển, giọng tổng hợp): 1,38–1,43 s (p50) tới khung âm thanh dịch đầu tiên phía người nói, chưa gồm chặng tới người nghe
  và đệm phát 500 ms (mục 3.9.2).
- **Tiếng nói chạy cục bộ trên CPU:** đạt. Trên một câu thử, nhận dạng tiếng Việt cục bộ trả kết quả nhanh hơn dịch vụ đám
  mây khoảng 13 lần; trên hội thoại thật, bản chép cục bộ lệch 22,3% WER so với bản chép của dịch vụ đó (Bảng 3.4). Tổng
  hợp tiếng Việt dạng luồng phát âm thanh đầu tiên sau khoảng 0,2 s.
- **Hội thoại hai chiều Việt–Anh:** đạt phần nhận diện ngôn ngữ trên tập phát lại của bộ đo (85/85 lượt từ 1,5 s trên môi
  trường phát triển, 181/181 trên production; nhãn hiện ra trong 3,2 s p95 trên production); trên hội thoại thật vẫn có
  lượt tiếng Việt bị nhận thành tiếng Anh (mục 3.8.3), và chưa có số đo độ chính xác trên giọng nói mới. Đạt một phần ở
  khâu gán người nói (độ chính xác 0,945 trên ViYT âm thanh sạch và 0,910 với micro xa, nhưng hội thoại một người nói vẫn
  có lúc bị tách thành hai; mục 3.7, mục 4.5.5).
- **Dùng chung luồng dịch:** đạt; họp video, tiện ích và ứng dụng di động dùng lại cùng luồng xử lý và package client.
  Tiện ích mới được kiểm bằng test e2e trên trang giả lập, chưa có số đo trên cuộc gọi Google Meet, Zoom hay Facebook thật.
- **Thực nghiệm tái lập được:** đạt một phần. Các bộ đo trên dữ liệu công khai (nhận dạng, tổng hợp, nhận diện ngôn ngữ,
  dấu câu) có mã, seed và kết quả trong kho mã; các phép đo trên hội thoại thật và qua dịch vụ đám mây chỉ chạy lại được
  với dữ liệu riêng của nhóm. **Thử nghiệm người dùng:** chưa thực hiện.

Ngoài các mục tiêu trên, API được tách thành năm service theo kiến trúc microservice, chia theo dữ liệu, mỗi service một
schema, chạy trên cụm K3s ở hai nơi; đo xen kẽ với bản nguyên khối, bản tách không chậm hơn, và máy tại chỗ hỏng chỉ làm
mất chức năng dịch.

Về chất lượng dịch, 77,8% trong 162 lượt hội thoại thật không có lỗi nghiêm trọng theo giám khảo LLM, vượt mức 70% đặt ra
(tiêu chí ban đầu là người bản ngữ chấm; chưa có người chấm). Trong phép phát lại, hậu biên tập có ngữ cảnh giảm lỗi dịch
nghiêm trọng chiều Việt → Anh từ 23,7% xuống 1,3%, trong đó riêng phần ngữ cảnh giảm từ 9,2% xuống 1,3%. Bài học rút ra là quyết định đúng
thường đến từ việc đo đúng chỗ hơn là chọn mô hình mạnh hơn, như khi thứ hạng mô hình đảo ngược trên âm thanh thật, hay
một cơ chế tăng tốc vượt qua mọi kiểm thử nhưng chưa bao giờ thực sự có hiệu lực.

## 2. Hạn chế

- **Dịch máy phụ thuộc đám mây:** chưa chạy được ngoại tuyến; độ trễ chịu ảnh hưởng của nhà cung cấp (khoảng 0,4–0,5 s tới
  token đầu tiên).
- **Giấy phép mô hình nhận dạng tiếng Việt** (CC-BY-NC-ND-4.0) chỉ cho phép dùng phi thương mại.
- **Chưa tự nhận diện được tiếng Trung:** các cặp có tiếng Trung chỉ chạy một chiều. Tiếng Trung mới được đo trên giọng
  đọc; chưa có đánh giá trên hội thoại thật và chưa đánh giá độ tự nhiên của giọng đọc.
- **Nhận dạng là nguồn lỗi lớn nhất:** 53,5% lỗi nghiêm trọng do nghe sai; WER tiếng Việt khoảng 22% trên âm thanh thật,
  và tham chiếu là bản chép của máy (hai bản tham chiếu tự lệch nhau 20,4%).
- **Chất lượng giọng đọc** mới được một người nghe đánh giá; bộ chấm MOS nhiều người nghe đã dựng nhưng chưa chạy.
- **Chất lượng dịch do giám khảo LLM chấm,** đã hiệu chuẩn bằng lỗi cài cắm nhưng chưa đối chiếu với người chấm.
- **Phạm vi số đo độ trễ:** mỗi số là một phiên tại một thời điểm, phần lớn chỉ chiều Việt → Anh; số tốt nhất (907 ms)
  dùng giọng tổng hợp.
- **Khả năng phục vụ đồng thời nhỏ:** phần tiếng nói chạy trên một máy không GPU, giới hạn 6 lượt dịch cùng lúc (khoảng
  hai người nói liên tục), cuộc họp dùng tối đa 4 trong 6 lượt (mục 3.9.2). Chưa đo tải theo số người dùng.
- **Phụ thuộc vào hai nơi chạy:** mất Tailscale thì không mở được lượt dịch mới; hỏng máy đám mây là ngừng toàn hệ thống.
- **Họp video** có tỷ lệ lượt lỗi nghiêm trọng cao hơn trang dịch 2,5–4,2 điểm phần trăm trên hai hội thoại mỗi chiều
  (mẫu chưa đủ để tách khỏi biến thiên của mô hình dịch), và bỏ bớt lượt khi nhiều người nói liên tục.
- **Chưa kiểm chứng** họp giữa hai mạng khác nhau (Wi-Fi và 4G), tiếng vọng trên loa ngoài ở âm lượng tối đa, tiện ích
  trên cuộc gọi thật, thử nghiệm với người dùng thật, và nguyên nhân hai lần rớt WebSocket trong lần đo 10 phút (cơ chế tự
  nối lại giữ được mọi lượt).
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
