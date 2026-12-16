# KẾT LUẬN, KIẾN NGHỊ

## 1. Kết quả đạt được

Hệ thống Chatofy dịch hội thoại giữa tiếng Việt, tiếng Anh và tiếng Trung, đang chạy trên production cho hội thoại trực
tiếp, họp video và tiện ích Chrome, và trên ứng dụng di động (bản build phát triển). Đối chiếu với mục tiêu:

- **Độ trễ dưới 2 giây:** đạt với giọng tổng hợp trên một máy (907 ms p50, 1.582 ms p95, tháng 7/2026); chưa đạt trên
  production: với giọng thật chiều Việt → Anh, tính từ lúc người nói dừng là khoảng 2,1 s khi dùng lại được bản dịch suy
  đoán (khoảng 30% lượt) và 2,8 s khi không. Họp video (giọng tổng hợp): 1,38–1,43 s (p50) phía người nói (mục 3.4.5).
- **Tiếng nói chạy cục bộ trên CPU:** đạt. Trên một câu thử, nhận dạng tiếng Việt cục bộ trả kết quả nhanh hơn dịch vụ đám
  mây khoảng 13 lần; trên hội thoại thật, bản chép cục bộ lệch 22,3% WER so với bản chép của dịch vụ đó (Bảng 3.2). Tổng
  hợp tiếng Việt dạng luồng phát âm thanh đầu tiên sau khoảng 0,2 s.
- **Hội thoại hai chiều Việt–Anh:** đạt phần nhận diện ngôn ngữ trên tập phát lại (181/181 lượt từ 1,5 s trên
  production); trên hội thoại thật vẫn có lượt tiếng Việt bị nhận thành tiếng Anh (mục 3.3.3). Đạt một phần ở khâu gán người nói (độ chính xác 0,945 trên âm thanh sạch, 0,910 với micro xa; mục 3.2.4).
- **Dùng chung luồng dịch:** đạt; họp video, tiện ích và ứng dụng di động dùng lại cùng luồng xử lý và package client.
  Tiện ích mới được kiểm bằng test e2e trên trang giả lập, chưa có số đo trên cuộc gọi Google Meet, Zoom hay Facebook thật.
- **Thực nghiệm tái lập được:** đạt một phần. Các bộ đo trên dữ liệu công khai (nhận dạng, tổng hợp, nhận diện ngôn ngữ,
  dấu câu) có mã, seed và kết quả trong kho mã; các phép đo trên hội thoại thật và qua dịch vụ đám mây chỉ chạy lại được
  với dữ liệu riêng của nhóm. **Thử nghiệm người dùng:** chưa thực hiện.

Ngoài các mục tiêu trên, API được tách thành năm service theo kiến trúc microservice, chia theo dữ liệu, mỗi service một
schema, chạy trên cụm K3s ở hai nơi; đo xen kẽ với bản nguyên khối, bản tách không chậm hơn, và máy tại chỗ hỏng chỉ làm
mất chức năng dịch.

Phương án nhận diện ngôn ngữ được chọn từ năm phương án so sánh trên 8.126 lượt (Bảng 3.5). Chuẩn hoá văn bản ngược đưa
tỷ lệ chữ số tiếng Việt đúng từ 0% lên 100% trên tập phát triển 22 câu và đạt 59/59 trên tập giữ lại (mục 3.2.2).

Về chất lượng dịch, 77,8% trong 162 lượt hội thoại thật không có lỗi nghiêm trọng theo giám khảo LLM, vượt mức 70% đặt ra
(chưa có người bản ngữ chấm). Trong phép phát lại, hậu biên tập có ngữ cảnh giảm lỗi dịch nghiêm trọng chiều Việt → Anh
từ 23,7% xuống 1,3%. Mức giảm này đến từ việc kiểm tra từng khâu (bước hậu biên tập chưa từng
được truyền ngữ cảnh), không phải từ một mô hình mạnh hơn.

## 2. Hạn chế

- **Dịch máy phụ thuộc đám mây:** chưa chạy được ngoại tuyến; độ trễ chịu ảnh hưởng của nhà cung cấp (khoảng 0,4–0,5 s tới
  token đầu tiên).
- **Giấy phép mô hình nhận dạng tiếng Việt** (CC-BY-NC-ND-4.0) chỉ cho phép dùng phi thương mại.
- **Chưa tự nhận diện được tiếng Trung:** các cặp có tiếng Trung chỉ chạy một chiều. Tiếng Trung mới được đo trên giọng
  đọc; chưa có đánh giá trên hội thoại thật và chưa đánh giá độ tự nhiên của giọng đọc.
- **Nhận dạng là nguồn lỗi lớn nhất:** 53,5% lỗi nghiêm trọng do nghe sai; WER tiếng Việt khoảng 22% trên âm thanh thật,
  và tham chiếu là bản chép của máy (hai bản tham chiếu tự lệch nhau 20,4%).
- **Đánh giá chủ quan còn thiếu:** giọng đọc mới được một người nghe đánh giá; chất lượng dịch do giám khảo LLM chấm,
  chưa đối chiếu với người chấm. Mỗi số đo độ trễ là một phiên, phần lớn chỉ chiều Việt → Anh.
- **Khả năng phục vụ đồng thời nhỏ:** phần tiếng nói chạy trên một máy không GPU, giới hạn 6 lượt dịch cùng lúc (khoảng
  hai người nói liên tục), cuộc họp dùng tối đa 4 trong 6 lượt (mục 3.4.5). Chưa đo tải theo số người dùng.
- **Phụ thuộc vào hai nơi chạy:** mất Tailscale thì không mở được lượt dịch mới; hỏng máy đám mây là ngừng toàn hệ thống.
- **Họp video** có tỷ lệ lượt lỗi nghiêm trọng cao hơn trang dịch 2,5–4,2 điểm phần trăm (mẫu nhỏ), và bỏ bớt lượt khi
  nhiều người nói liên tục.
- **Chưa kiểm chứng** họp giữa hai mạng khác nhau, tiếng vọng trên loa ngoài, tiện ích trên cuộc gọi thật, thử nghiệm
  với người dùng thật, và nguyên nhân hai lần rớt WebSocket trong lần đo 10 phút.
- **Chống chèn lệnh của mô hình dịch chính** kém mô hình dự phòng (4/213 lần chạy lược bỏ câu lệnh bị chèn; mục 3.3.4).
- **Bản ghi âm** ở bucket công khai, chỉ được bảo vệ bằng khoá ngẫu nhiên 64 bit.
- **Phát hành:** ứng dụng di động chạy ở bản build phát triển; tiện ích Chrome chưa có trên Chrome Web Store.

## 3. Hướng phát triển

- Chạy dịch máy cục bộ để tiến tới chế độ ngoại tuyến; thay mô hình nhận dạng tiếng Việt bằng mô hình có giấy phép thương
  mại; tự nhận diện tiếng Trung khi có mô hình CPU đạt ngưỡng hoặc có GPU.
- Chạy nhiều bản sao sidecar tiếng nói và realtime-translate, với giới hạn lượt dùng chung qua Redis.
- Phát hành ứng dụng di động và tiện ích, thử nghiệm với người dùng thật; mở rộng ngôn ngữ và mở bán credit.
