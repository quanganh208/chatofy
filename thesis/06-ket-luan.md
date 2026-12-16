# KẾT LUẬN, KIẾN NGHỊ

## 1. Kết quả đạt được

Hệ thống Chatofy dịch hội thoại giữa tiếng Việt, tiếng Anh và tiếng Trung, đang chạy trên production cho hội thoại trực
tiếp, họp video và tiện ích Chrome, và trên ứng dụng di động (bản build phát triển). Đối chiếu với mục tiêu:

- **Độ trễ dưới 2 giây:** đạt với giọng tổng hợp trên một máy (907 ms p50, 1.582 ms p95, tháng 7/2026); chưa đạt với
  giọng thật: ngày 01/12/2026, tính từ lúc người nói dừng là khoảng 2,9–3,0 s (p50) và 4,9–5,8 s (p95), chỉ khoảng 10%
  lượt dưới 2 giây (mục 3.4.4). Họp video trên production, tính từ lúc đóng lượt, là 2,1–2,2 s (p50) khi nói lần lượt và
  3,7–4,6 s khi hai người cùng nói (mục 3.4.5).
- **Tiếng nói chạy cục bộ trên CPU:** đạt. Trên một câu thử, nhận dạng tiếng Việt cục bộ trả kết quả nhanh hơn dịch vụ
  đám mây khoảng 13 lần; trên 6 hội thoại production, bản chép cục bộ lệch khoảng 6% WER so với bản chép của dịch vụ đó
  (mục 3.2.1). Tổng hợp tiếng Việt dạng luồng phát âm thanh đầu tiên sau khoảng 0,2 s; trước khi chuyển sang dạng luồng,
  nó chậm hơn dịch vụ đám mây 3,5–4,4 lần (mục 3.4.4).
- **Hội thoại hai chiều Việt–Anh:** đạt phần nhận diện ngôn ngữ trên tập phát lại (181/181 lượt từ 1,5 s trên
  production); trên hội thoại thật vẫn có lượt tiếng Việt bị nhận thành tiếng Anh (mục 3.3.3). Đạt một phần ở khâu gán
  người nói (độ chính xác 0,945 trên âm thanh sạch, 0,910 với micro xa; mục 3.2.4).
- **Dùng chung luồng dịch:** đạt; họp video, tiện ích và ứng dụng di động dùng lại cùng luồng xử lý. Tiện ích mới được
  kiểm trên trang giả lập, chưa có số đo trên cuộc gọi thật.
- **Thực nghiệm tái lập được:** đạt một phần. Các bộ đo trên dữ liệu công khai có mã, seed và kết quả trong kho mã; các
  phép đo trên hội thoại thật chỉ chạy lại được với dữ liệu riêng của nhóm. **Thử nghiệm người dùng:** chưa thực hiện.

Ngoài các mục tiêu trên, API được tách thành năm service, mỗi service một schema, chạy trên cụm K3s ở hai nơi; bản tách
không chậm hơn bản nguyên khối, và máy tại chỗ hỏng chỉ làm mất chức năng dịch.

Chuẩn hoá văn bản ngược đổi đúng mọi chữ số tiếng Việt trên tập giữ lại (59/59, mục 3.2.2).

Về chất lượng dịch, 77,8% trong 162 lượt của 17 bản ghi production không có lỗi nghiêm trọng theo giám khảo LLM (khoảng
tin cậy 95% khoảng 64–89%; Việt → Anh 68,4%, Anh → Việt 90,0%). Khoảng này còn chứa mốc 70% nên chưa khẳng định được là
đạt. Khi phát lại trên cùng tập, hậu biên tập có ngữ cảnh giảm lỗi dịch nghiêm trọng chiều Việt → Anh trên dòng chữ từ
23,7% xuống 1,3%, trong đó 14,5 điểm nhờ thêm lượt sửa bằng mô hình mạnh hơn và 7,9 điểm nhờ ngữ cảnh.

## 2. Hạn chế

- **Dịch máy phụ thuộc đám mây:** chưa chạy được ngoại tuyến; độ trễ phụ thuộc nhà cung cấp.
- **Giấy phép mô hình nhận dạng tiếng Việt** (CC-BY-NC-ND-4.0) chỉ cho phép dùng phi thương mại.
- **Chưa tự nhận diện được tiếng Trung:** các cặp có tiếng Trung chỉ chạy một chiều. Tiếng Trung mới được đo trên giọng
  đọc, chưa có trên hội thoại thật.
- **Nhận dạng là nguồn lỗi lớn nhất:** 53,5% lỗi nghiêm trọng do nghe sai; WER tiếng Việt khoảng 6% trên 6 hội thoại
  production (2.222 từ), so với bản chép của máy (mục 3.2.1).
- **Giọng đọc dùng bản dịch nháp,** chưa được đo tỷ lệ lỗi riêng. Giọng tiếng Việt kém ZeroTTS về độ dễ hiểu (mục
  3.2.5).
- **Chỉ phân biệt tối đa hai người nói** trên một thiết bị; nối lời nhanh thường bị gộp (bắt được 60/113 lần đổi người).
- **Dữ liệu đánh giá hẹp:** bản ghi đánh giá dịch đến từ tài khoản của nhóm, một phần là podcast và video phát qua
  micro, chưa xin phép riêng chủ các giọng đó. Giọng đọc mới có một người nghe đánh giá; chất lượng dịch chưa đối chiếu
  với người chấm. Phần lớn số đo độ trễ chỉ ở chiều Việt → Anh.


- **Khả năng phục vụ đồng thời nhỏ:** một máy không GPU, giới hạn 6 lượt dịch cùng lúc, cuộc họp dùng tối đa 4 (mục
  3.4.5). Chưa đo tải theo số người dùng.
- **Phụ thuộc vào hai nơi chạy:** mất Tailscale thì không mở được lượt mới; hỏng máy đám mây là ngừng hệ thống.
- **Họp video** có tỷ lệ lỗi nghiêm trọng cao hơn trang dịch 2,5–4,2 điểm (mẫu nhỏ), và bỏ bớt lượt khi quá tải.
- **Chưa kiểm chứng** họp giữa hai mạng khác nhau, tiếng vọng ở âm lượng tối đa, tiện ích trên cuộc gọi thật, và nguyên nhân hai lần rớt WebSocket (mục 5.4.5).
- **Chống chèn lệnh của mô hình dịch chính** kém mô hình dự phòng (4/213 lần chạy lược bỏ câu lệnh bị chèn; mục 3.3.4).
- **Bản ghi âm** ở bucket công khai, chỉ được bảo vệ bằng khoá ngẫu nhiên 64 bit. **Phát hành:** ứng dụng di động chạy ở
  bản build phát triển; tiện ích Chrome chưa có trên Chrome Web Store.

## 3. Hướng phát triển

- Chạy dịch máy cục bộ để tiến tới chế độ ngoại tuyến; thay mô hình nhận dạng tiếng Việt bằng mô hình có giấy phép
  thương mại; tự nhận diện tiếng Trung.
- Chạy nhiều bản sao của phần tiếng nói, dùng chung giới hạn lượt qua Redis.
- Phát hành ứng dụng di động và tiện ích, thử nghiệm với người dùng thật; mở bán credit.
