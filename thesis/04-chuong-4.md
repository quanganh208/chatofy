# CHƯƠNG 4. PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Nguồn: docs/architecture/*.md, apps/api/prisma/{identity,workspace,billing,conference}/schema.prisma,
  apps/api/src/services/*/**/*.controller.ts, packages/types/src/events/ws-events.ts tại commit f1ac542f.
- Mục 4.4 (kiến trúc) và 4.5.5 (truy vết yêu cầu) chuyển từ Chương 5 sang ngày 15/12/2026.
- Hình nằm trong thư mục hinh/ (mã nguồn .mmd và ảnh .png).
-->

Dựa trên giải pháp đã chọn ở Chương 3, chương này phân tích và thiết kế hệ thống Chatofy theo phương pháp hướng đối
tượng với ký pháp UML, qua năm bước: xác định yêu cầu; phân tích use case; phân tích hệ thống bằng biểu đồ lớp thực
thể, biểu đồ tuần tự và biểu đồ trạng thái; thiết kế kiến trúc, gồm các service và cách tích hợp giải pháp AI; và thiết
kế chi tiết gồm biểu đồ lớp pha thiết kế, cơ sở dữ liệu, giao diện lập trình và bảo mật, kèm ma trận truy vết yêu cầu.
Việc cài đặt, triển khai và kiểm thử được trình bày ở Chương 5.

## 4.1. Xác định yêu cầu

### 4.1.1. Mô tả bài toán

Chatofy giúp hai hoặc nhiều người không cùng ngôn ngữ trò chuyện trực tiếp với nhau. Mỗi người nói bằng
ngôn ngữ của mình và nghe hoặc đọc bản dịch sang ngôn ngữ của mình với độ trễ dưới 2 giây. Hệ thống hỗ trợ
tiếng Việt, tiếng Anh và tiếng Trung giản thể, dịch được giữa mọi cặp trong ba ngôn ngữ.

Hệ thống phục vụ ba tình huống: **hội thoại trực tiếp** trên trang `/translate` (hai người dùng chung một thiết bị, nói
lần lượt); **họp video** trên trang `/conference` (mỗi người từ thiết bị riêng, chọn ngôn ngữ nói, nhận phụ đề và giọng
đọc bản dịch theo ngôn ngữ của mình); và **cuộc gọi trên nền tảng khác** (Google Meet, Zoom bản web, Facebook) qua tiện
ích Chrome. Hội thoại trực tiếp và họp video cũng có trên ứng dụng di động, dùng chung API và giao thức với web.

### 4.1.2. Đối tượng người dùng

Từ các khoảng trống ở Bảng 1.1, đồ án đặt giả định về hai nhóm người dùng chính và hai nhóm phụ. Đây là giả định
thiết kế để định hướng chức năng, chưa được kiểm chứng bằng khảo sát hay phỏng vấn người dùng:

- **Người đi làm Việt Nam trao đổi với đối tác nói tiếng Anh hoặc tiếng Trung** (nhóm chính): cần dịch trong các
  buổi gặp trực tiếp và các cuộc gọi trên Google Meet hoặc Zoom.
- **Nhóm làm việc đa quốc gia quy mô nhỏ** (nhóm chính): cần một phòng họp mà mỗi người nói tiếng của mình.
- **Khách du lịch và người Việt ra nước ngoài** (nhóm phụ): cần hội thoại ngắn mặt đối mặt.
- **Doanh nghiệp nhỏ có thuật ngữ chuyên ngành** (nhóm phụ): cần một bảng thuật ngữ dùng chung cho cả nhóm.

Hai số liệu chính thức cho thấy bối cảnh của các giả định trên. Năm 2025, Việt Nam đón khoảng 21,2 triệu lượt khách
quốc tế, tăng trên 20% so với năm 2024; hai thị trường lớn nhất là Trung Quốc với hơn 5 triệu lượt và Hàn Quốc với
khoảng 4,3 triệu lượt, đều là nơi tiếng mẹ đẻ không phải tiếng Anh [73]; tiếng Trung của nhóm khách đông nhất này là
một trong ba ngôn ngữ Chatofy hỗ trợ. Ở chiều ngược lại, chỉ số thông thạo tiếng Anh
EF EPI công bố năm 2026 xếp Việt Nam thứ 62 với 489 điểm, thuộc nhóm thấp, và kỹ năng nghe chỉ đạt 440 điểm, thuộc nhóm
rất thấp [74]. Chỉ số này đo trên những người tự làm bài kiểm tra của EF nên không đại diện cho toàn dân số, nhưng nó cho
thấy nghe hiểu, đúng là kỹ năng mà một cuộc trò chuyện trực tiếp cần nhất, đang là điểm yếu.

### 4.1.3. Xác định các tác nhân

**Bảng 4.1. Các tác nhân của hệ thống**

| Tác nhân                 | Mô tả                                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| Khách                    | Người chưa đăng nhập. Xem trang giới thiệu, bảng giá, đăng ký và đăng nhập.                         |
| Người dùng               | Người đã đăng nhập. Dùng chức năng dịch, xem lịch sử, quản lý ngữ cảnh dịch và bảng thuật ngữ.      |
| Chủ phòng họp            | Người dùng tạo phòng họp. Có thêm quyền kết thúc phòng (hiện có ở mức API, mục 5.3.4).             |
| Người tham gia họp       | Người dùng có đường dẫn phòng họp và đã vào phòng.                                                  |
| Chủ nhóm / Quản trị nhóm | Người dùng sở hữu hoặc quản trị một nhóm. Mời thành viên, quản lý thư viện dùng chung; riêng chủ nhóm được đổi vai trò, đổi tên và xoá nhóm. |
| Thành viên nhóm          | Người dùng thuộc một nhóm. Dùng ngữ cảnh dịch và bảng thuật ngữ của nhóm trong phiên của mình.      |
| Dịch vụ AI đám mây       | Tác nhân hệ thống: mô hình ngôn ngữ lớn bên ngoài, dùng để dịch máy, hậu biên tập và tóm tắt biên bản. |
| Cổng thanh toán          | Tác nhân hệ thống: Polar và SePay, gửi thông báo thanh toán qua webhook.                            |

Bảng 4.1 không tính nhận dạng và tổng hợp tiếng nói là tác nhân, vì hai sidecar `local-stt` và `local-tts` chạy trên
chính máy chủ (mục 4.4.1); chỉ dịch vụ do bên thứ ba vận hành mới là tác nhân.

### 4.1.4. Yêu cầu chức năng

**Bảng 4.2. Yêu cầu chức năng**

| Mã  | Chức năng                                                                          | Tác nhân                          | Phạm vi   |
| --- | ---------------------------------------------------------------------------------- | --------------------------------- | --------- |
| F01 | Đăng ký bằng email, xác thực email, đăng nhập bằng email/mật khẩu hoặc Google      | Khách                             | Hỗ trợ    |
| F02 | Quên mật khẩu, đặt lại hoặc đổi mật khẩu (vô hiệu mọi phiên cũ), đăng xuất         | Người dùng                        | Hỗ trợ    |
| F03 | Cập nhật hồ sơ, ảnh đại diện, ngôn ngữ giao diện và tuỳ chọn                       | Người dùng                        | Hỗ trợ    |
| F04 | Dịch hội thoại một chiều (chọn ngôn ngữ nguồn hoặc tự nhận diện)                   | Người dùng                        | Trọng tâm |
| F05 | Dịch hội thoại hai chiều Việt–Anh, tự gán ngôn ngữ và người nói cho từng lượt      | Người dùng                        | Trọng tâm |
| F06 | Hiển thị văn bản nguồn và bản dịch trong lúc nói; đọc bản dịch bằng giọng tổng hợp | Người dùng                        | Trọng tâm |
| F07 | Lưu hội thoại, xem, tìm kiếm, đổi tên, xoá, nghe lại bản ghi âm                    | Người dùng                        | Hỗ trợ    |
| F08 | Sinh biên bản (tóm tắt, ý chính, quyết định, việc cần làm) từ hội thoại            | Người dùng                        | Hỗ trợ    |
| F09 | Quản lý ngữ cảnh dịch (AI Context): chủ đề, từ khoá, văn phong, bảng thuật ngữ     | Người dùng                        | Hỗ trợ    |
| F10 | Quản lý bảng thuật ngữ (glossary) và các mục thuật ngữ                             | Người dùng                        | Hỗ trợ    |
| F11 | Tạo phòng họp, chia sẻ đường dẫn hoặc mã QR                                        | Chủ phòng họp                     | Trọng tâm |
| F12 | Tham gia phòng họp, bật/tắt micro và camera, chọn ngôn ngữ nói                     | Người tham gia họp                | Trọng tâm |
| F13 | Nhận phụ đề và giọng đọc bản dịch theo ngôn ngữ của mình trong họp                 | Người tham gia họp                | Trọng tâm |
| F14 | Chat trong họp, tin nhắn được dịch cho từng người nhận                             | Người tham gia họp                | Trọng tâm |
| F15 | Kết thúc họp, xem biên bản cuộc họp                                                | Chủ phòng họp, Người tham gia họp | Hỗ trợ    |
| F16 | Tạo nhóm, mời thành viên qua email, đổi vai trò, xoá thành viên                    | Chủ nhóm / Quản trị nhóm          | Hỗ trợ    |
| F17 | Dùng ngữ cảnh dịch và bảng thuật ngữ của nhóm                                      | Thành viên nhóm                   | Hỗ trợ    |
| F18 | Xem số dư credit, lịch sử sử dụng, mua gói hoặc nạp thêm                           | Người dùng, Cổng thanh toán       | Hỗ trợ    |
| F19 | Dịch cuộc gọi trên Google Meet, Zoom web, Facebook qua tiện ích Chrome             | Người dùng                        | Hỗ trợ    |

Cột phạm vi theo cách chia ở mục 1.3.3: các yêu cầu trọng tâm (dịch hội thoại và họp video có dịch) được
phân tích, thiết kế và đo đạc đầy đủ ở chương này, Chương 3 và Chương 5; các yêu cầu hỗ trợ được trình bày ở mức thiết kế và giao
diện.

### 4.1.5. Yêu cầu phi chức năng

**Bảng 4.3. Yêu cầu phi chức năng**

| Nhóm                 | Yêu cầu                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------ |
| Hiệu năng            | Độ trễ từ lúc dừng nói đến âm thanh dịch đầu tiên dưới 2 giây; văn bản tạm cập nhật mỗi 300 ms               |
| Ổn định              | Hội thoại 10 phút không bị kết thúc và không mất lượt; mất kết nối ngắn thì tự nối lại và gửi lại lượt dang dở |
| Chất lượng dịch      | Ít nhất 70% lượt dịch không có lỗi nghiêm trọng theo thang MQM, trên hội thoại thường ngày (tiêu chí ban đầu do người bản ngữ chấm; đồ án đo bằng giám khảo LLM, mục 3.3.2) |
| Tải đồng thời        | Một máy chủ CPU xử lý tối đa 6 lượt dịch cùng lúc; lượt vượt mức bị từ chối kèm mã lỗi, không làm chậm lượt đang chạy |
| Chi phí              | Nhận dạng và tổng hợp tiếng nói chạy cục bộ trên CPU, không cần khoá API                                     |
| Bảo mật              | Mật khẩu băm, token truy cập ngắn hạn, refresh token xoay vòng; WebSocket xác thực ngay khi bắt tay          |
| Riêng tư             | Chỉ chủ hội thoại đọc được lịch sử và nghe lại bản ghi âm của mình, qua API có xác thực                      |
| Khả năng mở rộng     | Thêm ngôn ngữ chỉ cần thêm một mục vào registry và mô hình tiếng nói tương ứng                               |
| Khả dụng             | Giao diện tiếng Việt, tiếng Anh và tiếng Trung; dùng được ở chiều rộng 375, 768 và 1440 px; chữ đạt tương phản tối thiểu 4,5:1 (WCAG 2.1 mức AA) |
| Kiểm soát chi phí AI | Mỗi tài khoản có 120 credit miễn phí mỗi tháng (1 credit = 1 phút phụ đề; giao diện tiếng Việt gọi đơn vị này là "điểm"); hết credit thì không mở lượt dịch mới |

Bảng 5.5 ở Chương 5 đối chiếu từng yêu cầu trong Bảng 4.3 với phép đo hoặc test kiểm chứng nó. Mục 4.5.5 nối các yêu
cầu chức năng với phần thiết kế đáp ứng chúng.

## 4.2. Phân tích use case

### 4.2.1. Biểu đồ use case tổng quát

![Hình 4.1. Biểu đồ use case tổng quát](hinh/hinh-2-1-use-case-tong-quat.png)

Trong Hình 4.1, Khách chỉ xem được trang giới thiệu, bảng giá, đăng ký và đăng nhập. Thành viên nhóm và Người tham gia
họp là trường hợp riêng của Người dùng (quan hệ tổng quát hoá), dùng mọi chức năng của Người dùng cộng các chức năng của
vai trò mình; Chủ nhóm / Quản trị nhóm là trường hợp riêng của Thành viên nhóm (chi tiết ở Hình 4.4), và Chủ phòng họp
là trường hợp riêng của Người tham gia họp. Vai trò gắn với từng tài
nguyên, không cố định cho tài khoản. Dịch vụ AI đám mây tham gia các use case cần dịch máy hoặc tóm tắt; Cổng thanh toán
tham gia việc mua credit.

### 4.2.2. Use case dịch hội thoại

![Hình 4.2. Biểu đồ use case dịch hội thoại](hinh/hinh-2-2-use-case-dich-hoi-thoai.png)

Trong Hình 4.2, "Dịch một chiều" và "Dịch hai chiều Việt–Anh" là hai dạng cụ thể của use case trừu tượng "Dịch hội thoại".
"Dịch hội thoại" luôn bao gồm (_include_) "Nhận dạng tiếng nói", "Dịch văn bản" và "Lưu hội thoại", và được mở rộng
(_extend_) bởi "Đọc bản dịch", "Áp dụng ngữ cảnh dịch" và "Tự nhận diện ngôn ngữ"; "Dịch hai chiều Việt–Anh" luôn bao gồm
nhận diện ngôn ngữ và gán người nói. Chỉ "Dịch văn bản" và "Sinh biên bản" nối với Dịch vụ AI đám mây; nhận dạng và đọc
bản dịch do hai sidecar của hệ thống thực hiện.

### 4.2.3. Use case họp video

![Hình 4.3. Biểu đồ use case họp video](hinh/hinh-2-3-use-case-hop-video.png)

Trong Hình 4.3, chủ phòng có thêm quyền tạo và kết thúc phòng. Tạo phòng bao gồm sinh đường dẫn và mã QR; tham gia phòng
bao gồm chọn ngôn ngữ nói ở sảnh chờ, vì ngôn ngữ này quyết định bản dịch người khác nhận. Trong phòng, người tham gia
bật/tắt micro và camera, nhận phụ đề và giọng đọc bản dịch, chat có dịch (mục Tin nhắn trên giao diện) và xem biên bản;
ba use case cuối dùng Dịch vụ AI đám mây.

<!-- TODO nhóm (giao diện cần sửa, ghi 03/12/2026): use case "Kết thúc phòng" của chủ phòng (Bảng 4.1, Hình 4.3, dòng
"Chủ phòng họp" ở bảng tác nhân) mới có ở API `DELETE /conference/:id` (conference.controller.ts); web và ứng dụng di
động chưa có nút gọi API này, người tham gia chỉ có nút Rời họp. Khi giao diện có nút kết thúc phòng cho chủ phòng: bỏ câu
"Web và ứng dụng di động hiện chưa có nút gọi API đó." ở cuối mục 5.3.4 và chụp lại Hình 5.6 nếu thanh dưới đổi. -->

### 4.2.4. Use case quản lý nhóm

![Hình 4.4. Biểu đồ use case quản lý nhóm](hinh/hinh-2-4-use-case-quan-ly-nhom.png)

Nhóm có ba vai trò (Hình 4.4): chủ nhóm (_owner_), quản trị (_admin_) và thành viên (_member_). Quản trị được mời thành
viên thường, thu hồi lời mời, xoá thành viên thường và quản lý thư viện dùng chung. Chủ nhóm làm được mọi việc của
quản trị, và chỉ chủ nhóm được mời quản trị, đổi vai trò, đổi tên hoặc xoá nhóm. Thành viên dùng được thư viện của
nhóm và chỉ sửa được các mục do mình tạo. Người được mời trong Hình 4.4 là một Người dùng chưa thuộc nhóm, đăng nhập
đúng email nhận lời mời. Chủ nhóm và quản trị thấy email của các thành viên, thành viên thường chỉ thấy của mình; quản trị và thành viên được rời nhóm, còn chủ nhóm phải xoá nhóm. Lịch sử, phòng
họp và credit luôn là của cá nhân, không chia sẻ trong nhóm.

### 4.2.5. Kịch bản các chức năng chính

Bảng 4.4–4.6 là kịch bản đầy đủ của ba use case chính, mô tả tương tác ở mức người dùng; tên sự kiện và endpoint để lại cho mục 4.3.2 và 4.5.3. Số đầu mỗi dòng
ngoại lệ chỉ bước của kịch bản chính nơi nó xảy ra.

**Bảng 4.4. Kịch bản use case "Dịch hội thoại hai chiều"**

| Thành phần     | Nội dung                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Điều kiện      | Trước: đã đăng nhập, có quyền micro, còn ít nhất 1 credit. Sau: hội thoại, các lượt và bản ghi âm được lưu; credit trừ theo số giây âm thanh đã dịch nhân hệ số của lượt (có giọng đọc thì gấp đôi) |
| Kịch bản chính | 1. Người dùng mở trang dịch hai chiều Việt–Anh và bấm bắt đầu; hệ thống mở kết nối và giữ chỗ credit.<br>2. Người thứ nhất nói tiếng Việt; văn bản tạm và bản dịch tạm cập nhật khoảng 300 ms một lần.<br>3. Người đó dừng nói; hệ thống nhận dạng lần cuối, xác định ngôn ngữ, gán người nói, hiện và đọc bản dịch tiếng Anh.<br>4. Người thứ hai trả lời bằng tiếng Anh; bước 2–3 lặp lại theo chiều ngược.<br>5. Sau mỗi lượt, bản dịch được hậu biên tập theo ngữ cảnh; nếu bản sửa khác bản nháp, dòng dịch được thay.<br>6. Người dùng bấm kết thúc; hệ thống lưu hội thoại và trả phần credit giữ chỗ chưa dùng. |
| Luồng thay thế | 1a. Dịch một chiều: mọi lượt theo một hướng cố định. 1b. Tự nhận diện nguồn: mỗi lượt được nhận diện riêng, dịch ra ngôn ngữ đích đã chọn                                                                                                                                                                                                                                                                                                                        |
| Ngoại lệ       | 1c. Hết credit: không mở lượt mới, hiện liên kết mua thêm.<br>1d. Bộ nhận diện ngôn ngữ quá tải: chạy một chiều, báo lý do.<br>2a. Chạm trần lượt đồng thời (máy chủ đủ 6 lượt hoặc tài khoản đủ 3 lượt): lượt mới bị từ chối kèm thông báo.<br>3a. Không chắc ngôn ngữ của lượt (độ tin cậy dưới 0,6): dùng ngôn ngữ của lượt trước, nếu chưa có thì dùng ngôn ngữ nguồn đã chọn.<br>3b. Dịch máy chạm hạn mức: chuyển mô hình dự phòng; nếu tất cả bị chặn thì báo lỗi riêng lượt đó.<br>3c. Bộ tổng hợp bận quá 15 giây: lượt có chữ nhưng không đọc.<br>*a. Mất kết nối: tự nối lại và gửi lại các lượt chưa được trả lời. |

**Bảng 4.5. Kịch bản use case "Tham gia phòng họp"**

| Thành phần     | Nội dung                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Điều kiện      | Trước: đã đăng nhập, có đường dẫn, phòng chưa kết thúc. Sau: được ghi nhận là người tham gia với ngôn ngữ nói đã chọn; nhận video, âm thanh, phụ đề và giọng đọc bản dịch của người khác                                                                                                                                                                                                                              |
| Kịch bản chính | 1. Người dùng mở đường dẫn phòng (hoặc quét mã QR bằng ứng dụng di động).<br>2. Sảnh chờ cho xem trước camera, chọn micro và ngôn ngữ nói.<br>3. Người dùng bấm tham gia; hệ thống ghi nhận và kết nối media với SFU.<br>4. Khi có người nói, người dùng nhận phụ đề và giọng đọc bản dịch bằng ngôn ngữ của mình; tin nhắn chat được dịch cho từng người nhận.<br>5. Người dùng rời phòng; hệ thống ghi thời điểm rời và báo cho người còn lại. |
| Ngoại lệ       | 1a. Chưa đăng nhập: chuyển tới trang đăng nhập rồi quay lại phòng. 1b. Phòng đã kết thúc: hiện màn hình kết thúc kèm biên bản. 2a. Bị từ chối quyền camera, micro: vẫn vào phòng, chỉ xem và nghe. 4a. Quá tải dịch: lượt dịch của nhánh họp bị bỏ, phụ đề nguồn vẫn hiện                                                                                                                                       |

**Bảng 4.6. Kịch bản use case "Dịch cuộc gọi qua tiện ích Chrome"**

| Thành phần     | Nội dung                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Điều kiện      | Trước: đã cài tiện ích, đang trong cuộc gọi trên Google Meet, Zoom bản web hoặc Facebook, còn credit. Sau: người dùng đọc và nghe lời người khác bằng ngôn ngữ của mình                                                                                                                                                                                                                                                             |
| Kịch bản chính | 1. Người dùng đăng nhập: tiện ích mở web Chatofy và nhận phiên riêng mà không cần nhập mật khẩu.<br>2. Người dùng chọn ngôn ngữ của cuộc gọi và của mình, bấm bắt đầu trên tab cuộc gọi.<br>3. Tiện ích thu âm thanh của tab, chia lượt và gửi lên hệ thống như ở trang dịch.<br>4. Lớp phụ đề nổi hiện văn bản gốc và bản dịch; nếu bật đọc bản dịch, tiếng gốc được giảm nhỏ trong lúc phát.<br>5. Người dùng bấm dừng; tiện ích ngừng thu và giải phóng credit giữ chỗ. |
| Luồng thay thế | 2a. Bật chiều ngược lại: tiện ích dịch lời người dùng từ micro và phát giọng đọc bản dịch vào cuộc gọi                                                                                                                                                                                                                                                                                                                                       |
| Ngoại lệ       | 1a. Mã đăng nhập quá 60 giây hoặc chuỗi bí mật không khớp: từ chối, yêu cầu đăng nhập lại. 3a. Chiều dịch cuộc gọi lỗi: dừng cả phiên thu. 3b. Chiều dịch lời người dùng lỗi: chiều kia vẫn chạy. 3c. Hết credit: không mở lượt mới, hiện liên kết nạp thêm                                                                                                                                                                    |

Bảng 4.7 tóm tắt ba use case còn lại có luồng đơn giản hơn.

**Bảng 4.7. Kịch bản rút gọn của các use case "Đăng nhập", "Mời thành viên vào nhóm" và "Mua credit"**

| Use case (tác nhân)                     | Kịch bản chính                                                                                                                                                                                             | Luồng thay thế và ngoại lệ                                                                                                                                                                                                                                                                         |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Đăng nhập (Khách)                       | Khách nhập email và mật khẩu; hệ thống kiểm tra với giá trị băm, cấp token truy cập 15 phút và refresh token                                                                                             | Google: vào tài khoản đã liên kết hoặc tài khoản cùng email chưa có mật khẩu, hoặc tạo tài khoản mới. Email Google trùng tài khoản đã có mật khẩu: từ chối liên kết tự động (409). Email Google chưa xác thực: 401. Sai thông tin: một lỗi chung, không lộ email có tồn tại không. Quá 10 yêu cầu mỗi phút: 429 |
| Mời thành viên (Chủ nhóm, Quản trị)     | Người mời nhập email và vai trò (quản trị chỉ mời được thành viên thường); hệ thống lưu băm mã mời và gửi email; người được mời đăng nhập đúng email, xem trước rồi chấp nhận; hệ thống tạo bản ghi thành viên | Chưa có tài khoản: đăng ký đúng email rồi quay lại liên kết. Quản trị mời quản trị: 403. Lời mời hết hạn, đã thu hồi hoặc đăng nhập sai email: từ chối. Đã là thành viên: báo thành công, không tạo bản ghi trùng                                                                                  |
| Mua credit (Người dùng, Cổng thanh toán) | Người dùng chọn gói và VietQR; hệ thống tạo đơn có mã riêng và hiện mã QR; SePay báo giao dịch; hệ thống kiểm tra chữ ký, khớp mã đơn và số tiền, cộng credit đúng một lần                                     | Thanh toán thẻ: chuyển tới Polar, cộng khi đơn đã trả. Tài khoản ngoài danh sách cho phép (mục 4.5.2): nút mua bị tắt, API trả 403. Chữ ký sai: không ghi gì. Sai số tiền hoặc mã: chờ chủ hệ thống xem xét. Thông báo gửi lại: không cộng lần hai. Chuyển khoản sau 30 phút: vẫn cộng, ghi nhận độ trễ |

## 4.3. Phân tích hệ thống

Pha phân tích xác định các lớp thực thể mà hệ thống phải lưu giữ (phân tích tĩnh), rồi mô tả cách các đối tượng phối
hợp để thực hiện các use case chính và các trạng thái mà một lượt dịch đi qua (phân tích động).

### 4.3.1. Biểu đồ lớp thực thể

![Hình 4.5. Biểu đồ lớp thực thể](hinh/hinh-3-lop-thuc-the.png)

Hình 4.5 gồm 16 lớp thực thể thuộc sáu nhóm nghiệp vụ: tài khoản, hội thoại, thư viện dịch, nhóm, họp video và
credit. Ở pha này, lớp chỉ ghi thuộc tính nghiệp vụ, chưa có kiểu dữ liệu hay khoá. Quan hệ hợp thành (hình thoi đặc) dùng cho
những phần không tồn tại riêng: xoá một hội thoại thì các lượt và biên bản của nó cũng bị xoá theo. Quan hệ kết tập
(hình thoi rỗng) giữa `Team` và thư viện dịch cho biết một ngữ cảnh dịch hay một bảng thuật ngữ thuộc về một người dùng
và có thể được chia sẻ cho nhiều nhất một nhóm. Vai trò trong nhóm và tư cách tham gia phòng họp được tách thành lớp
riêng (`TeamMember`, `ConferenceParticipant`), vì cùng một người có thể giữ vai trò khác nhau ở từng nhóm và từng phòng.
Các lớp phụ được trình bày ở mục 4.5.2, gồm tuỳ chọn người dùng, việc cần làm trong biên bản, biên bản họp, gói và
thanh toán.

### 4.3.2. Biểu đồ tuần tự

**Luồng một lượt dịch.** Giao thức có hai cấp. **Kết nối** WebSocket tới `/ws/translate` sống suốt một cuộc hội
thoại, và credit được giữ chỗ theo kết nối. Mỗi **lượt nói** là một "session" trên giao thức (tên giữ lại vì lý do lịch
sử): `client.session.start` mở lượt, `client.session.end` đóng lượt, và `sessionId` do máy chủ cấp là mã của lượt.
Một lượt gồm sáu bước:

1. **Mở lượt:** API kiểm tra credit và giới hạn lượt đồng thời, quyết định chế độ thực tế (`declared`, `two-way`,
   `detect`) và trả `server.session.ready`.
2. **Truyền âm thanh:** client chỉ gửi khung PCM16 khi có tiếng nói. Cứ 300 ms, API đọc lại tối đa 9 giây gần nhất để
   sinh văn bản tạm, và dịch phần đã ổn định mỗi khi có thêm 15 ký tự mới (7 chữ Hán với tiếng Trung). Bản dịch tạm
   chỉ hiện chữ, không bao giờ được đọc, vì một phỏng đoán đã đọc ra thì không rút lại được.
3. **Dịch suy đoán:** khi người nói im lặng ngắn, client gửi `client.turn.speculate` để API dịch trước phần đã có.
4. **Chốt lượt:** khi nhận `client.session.end`, API nhận dạng lần cuối, nhận diện ngôn ngữ và gán người nói. Nếu không
   có âm thanh mới, API dùng lại bản suy đoán. Sau đó API gửi văn bản cuối, bản dịch, âm thanh dạng luồng và
   `server.session.ended`.
5. **Hậu biên tập:** API sửa bản dịch nháp ở chế độ nền, có dùng ngữ cảnh của các lượt trước, và gửi
   `server.translation.polished` nếu bản sửa khác bản nháp.
6. **Lưu hội thoại:** khi kết thúc, client gửi cả hội thoại qua `PUT /conversations/:id` rồi tải bản ghi âm lên. Mã
   hội thoại do client sinh, nên gửi lại sau khi mất mạng không tạo bản trùng.

![Hình 4.6. Biểu đồ tuần tự một lượt dịch](hinh/hinh-2-7-tuan-tu-luot-dich.png "cao 22,5 cm")

Hình 4.6 thể hiện các bước trên ở mức lớp (tên sự kiện bỏ tiền tố `client.` và `server.`). `TranslateGateway`
nhận sự kiện WebSocket và hỏi `TranslationMeter` trước khi mở lượt; `TranslationSessionService` điều phối lượt và giữ
trạng thái của từng lượt trong một đối tượng `TurnSession`; `PipelineTranslatorService` thực hiện mọi việc cần đến mô
hình: nhận dạng và tổng hợp tiếng nói qua sidecar, dịch và hậu biên tập qua mô hình ngôn ngữ lớn. Ở bước chốt lượt, nếu `TurnSession` còn giữ một bản suy đoán dùng được thì lượt không phải dịch lại.

**Tham gia phòng họp.** Hình 4.7 mô tả việc một người dùng vào phòng họp video, từ lúc mở kết nối tới khi nhận được
media của người khác.

![Hình 4.7. Biểu đồ tuần tự tham gia phòng họp](hinh/hinh-2-8-tuan-tu-tham-gia-hop.png "cao 22,5 cm")

Trong Hình 4.7, client mở `/ws/conference` với token trong header `Sec-WebSocket-Protocol`, và `ConferenceGateway`
chuyển mỗi sự kiện cho lớp phụ trách. `ConferencePeerLifecycle` xử lý việc vào và rời phòng, ghi người tham gia qua
`ConferencePersistenceService`; `ConferenceSfuSignaling` chuyển tiếp hai lượt đàm phán SDP tới Cloudflare qua
`CloudflareRealtimeClient` (phiên phát, và phiên nhận cần thêm `media.renegotiate`). Media đi thẳng giữa client và SFU,
còn phụ đề và giọng đọc bản dịch đi qua `/ws/conference`. Các nhánh lỗi gồm phòng không tồn tại hoặc đã kết thúc
(`room_not_found`, `room_ended`), SFU lỗi (`sfu_unavailable`), cùng tài khoản vào lần nữa (socket cũ bị đóng mã 4000),
và chủ phòng kết thúc họp (`conference.ended`, đóng mã 4001, client không kết nối lại).

**Làm mới token.** Hình 4.8 mô tả việc trình duyệt dùng refresh token để lấy cặp token mới.

![Hình 4.8. Biểu đồ tuần tự làm mới token](hinh/hinh-2-9-tuan-tu-lam-moi-token.png "cao 17,5 cm")

Hình 4.8 mô tả refresh token xoay vòng: mỗi token chỉ dùng được một lần. `AuthController` chuyển token cho
`SessionRefreshService`, lớp này gọi `RefreshTokenStore.rotate()`; việc kiểm tra, vô hiệu token cũ và cấp token mới chạy
trong một script Lua nguyên tử trên Redis. Dấu hiệu bị đánh cắp được xác định theo dòng dõi token chứ không theo thời
gian: nếu một token cũ được gửi lại sau khi token thế hệ sau của nó đã được dùng, cả họ token bị thu hồi và mọi socket
của tài khoản bị đóng. Token đã dùng nhưng chưa có thế hệ sau nào được dùng (thường do trình duyệt không nhận được phản
hồi lần trước) được chấp nhận lại một lần, và token kế tiếp mà trình duyệt chưa từng nhận bị vô hiệu.

### 4.3.3. Biểu đồ trạng thái

![Hình 4.9. Biểu đồ trạng thái của một lượt dịch](hinh/hinh-2-10-trang-thai-luot-dich.png)

Hình 4.9 bổ sung mọi cách một lượt có thể kết thúc. Lượt bị từ chối ngay khi hết credit (`credits_exhausted`),
không kiểm tra được credit (`credits_unavailable`) hoặc chạm trần lượt đồng thời (`too_many_turns`: 3 lượt mỗi kết nối
hoặc mỗi tài khoản, 6 lượt trên máy chủ). Từ trạng thái Đang nghe, mỗi khoảng im lặng ngắn đưa lượt sang Đang suy đoán,
tối đa bốn lần; có âm thanh mới thì bản suy đoán bị bỏ. Lượt kết thúc với một trong các lý do chính: hoàn tất (kể cả khi
người dùng tắt giọng đọc); không có tiếng nói (`no_audio` khi không có khung âm thanh nào; lượt bị cổng lời nói từ chối
kết thúc lặng lẽ bằng `server.session.ended` với lý do `no_speech`; nếu đã qua cổng mà nhận dạng vẫn không ra chữ thì
báo `turn_failed` kèm chi tiết `no_speech`); quá lâu không có âm thanh (`turn_abandoned`) hoặc quá dài
(`turn_too_long`); lỗi ở một khâu; bộ tổng hợp tiếng Việt bận quá 15 giây (có chữ nhưng không có tiếng); hoặc client
rời đi. Hậu biên tập chạy nền ngoài vòng đời này nên không làm chậm âm thanh hay lượt kế tiếp; khi thất bại, bản nháp
được giữ nguyên. Khi kết nối rớt, các lượt chưa được trả lời được mở lại với cùng mã lượt sau khi client nối lại, và chỉ được gửi lại
một lần.

## 4.4. Thiết kế kiến trúc

### 4.4.1. Kiến trúc tổng thể

![Hình 4.10. Kiến trúc tổng thể của hệ thống Chatofy](hinh/hinh-2-5-kien-truc-tong-the.png)

Hình 4.10 thể hiện các thành phần của hệ thống. Mã nguồn là một monorepo (Turborepo + pnpm) gồm ba nhóm thư mục:
`apps/` chứa bốn ứng dụng (`api` NestJS, `web` Next.js, `extension` Chrome Manifest V3, `mobile` Expo); `packages/`
chứa thư viện dùng chung (`types` với hợp đồng zod, `api-client`, `ai-providers`, `realtime-client` cho thu âm, phân
lượt và phát âm thanh, `i18n` ba ngôn ngữ, `ui` và `config`); `services/` chứa hai sidecar Python `local-stt` (nhận
dạng, nhận diện ngôn ngữ, speaker embedding, khôi phục dấu câu) và `local-tts` (tổng hợp tiếng nói).

API được chia thành năm service (mục 4.4.3). Từ ngày 01/12/2026, production chạy trên một cụm K3s gồm hai máy nối với
nhau qua Tailscale. Máy đám mây (OCI A1, Singapore) chạy bốn service identity, workspace, billing, conference, cùng
web, PostgreSQL và Redis. Máy tại chỗ (desktop) chạy realtime-translate cạnh hai sidecar tiếng nói, vì phần tiếng nói
cần CPU của máy này, và đặt chung thì âm thanh không phải đi qua WAN hai lần. Mọi yêu cầu từ Internet vào qua
Cloudflare Tunnel tới máy đám mây. Ảnh đại diện, bản ghi âm và bản sao lưu nằm trên Cloudflare R2; media cuộc họp đi
qua Cloudflare Realtime SFU; dịch máy và tóm tắt gọi dịch vụ đám mây; thanh toán qua Polar và SePay; đăng nhập Google
được xác minh bằng ID token; email gửi qua SMTP. Lý do chọn SFU thay vì lưới hay MCU đã nêu ở mục 2.3.3.

### 4.4.2. Nguyên tắc thiết kế

1. **Thiết kế theo giao diện:** mọi phụ thuộc ngoài nằm sau một giao diện (`SttProvider`, `TranslationProvider`,
   `TtsProvider`, `SpeakerEmbeddingProvider`, `SummarizationProvider`, `AuthAdapter`…); đổi nhà cung cấp chỉ cần
   thêm một lớp cài đặt.
2. **Một hợp đồng dữ liệu:** mỗi endpoint và sự kiện WebSocket có một schema zod trong `@chatofy/types`; API kiểm
   tra đầu vào và client kiểm tra đầu ra bằng cùng schema, nên đổi hợp đồng gây lỗi biên dịch ở mọi nơi dùng nó.
3. **Phong bì phản hồi thống nhất** `{ success, data | error, meta }` với mã trạng thái HTTP thật.
4. **Registry ngôn ngữ:** mọi cặp ngôn ngữ suy ra từ một danh sách (`packages/types/src/domain/languages.ts`).
5. **Dùng chung mã qua package** giữa web, tiện ích và ứng dụng di động.

### 4.4.3. Kiến trúc microservice của API

Trước ngày 01/12/2026, API là một ứng dụng NestJS nguyên khối chạy trên một máy. Nhóm tách API thành năm service theo
kiến trúc microservice (mục 2.2.1); Bảng 4.8 liệt kê nơi chạy, module và phần dữ liệu mỗi service sở hữu.

**Bảng 4.8. Các service của API NestJS**

| Service            | Nơi chạy | Module chính                                                              | Schema (số bảng) |
| ------------------ | -------- | ------------------------------------------------------------------------- | ---------------- |
| identity           | Đám mây  | `auth` (đăng ký, đăng nhập, token, khoá ký), `users`, `preferences`       | identity (2)     |
| workspace          | Đám mây  | `conversations`, `minutes`, `glossaries`, `translation-contexts`, `teams` | workspace (11)   |
| billing            | Đám mây  | `credits` (sổ cái, thanh toán, webhook), `usage`                          | billing (8)      |
| conference         | Đám mây  | `conference` (phòng họp, `/ws/conference`, điều khiển SFU, chat)          | conference (6)   |
| realtime-translate | Tại chỗ  | `translate` (`POST /translate`, `/ws/translate`), `metering`              | Không có         |

**Ranh giới service** được vạch theo dữ liệu. Service identity giữ tài khoản, token và khoá ký; workspace giữ lịch sử hội
thoại, biên bản, thư viện ngữ cảnh dịch và nhóm; billing giữ sổ cái credit, thanh toán và bản ghi chi phí gọi mô hình
ngôn ngữ lớn; conference giữ phòng họp và kênh `/ws/conference`. Service realtime-translate không sở hữu bảng nào: nó chỉ xử lý
luồng âm thanh, hỏi identity để xác thực người dùng và giữ chỗ credit ở billing. realtime-translate cũng không đọc thư
viện ngữ cảnh dịch: client đọc ngữ cảnh và thuật ngữ qua REST rồi gửi kèm `client.session.start`. Nhờ cách chia này, phần
cần CPU của máy tại chỗ (realtime-translate và hai sidecar) tách khỏi phần phải chạy liên tục trên máy đám mây.

**Tổ chức mã.** Mỗi service nằm trong `apps/api/src/services/<service>/`, có module gốc và điểm khởi chạy riêng; mã dùng
chung (bộ bảo vệ xác thực, client tới identity và sổ cái credit, event stream, mail, storage, Redis) nằm trong
`apps/api/src/libs/`. Một service chỉ được import thư mục của mình và `libs`, không import service khác; quy tắc này
được kiểm tra bằng ESLint và bằng một test duyệt các import của từng service. Các service vẫn ở chung package
`apps/api` để dùng chung một tệp khoá phụ thuộc, một Dockerfile và một lần chạy test; ranh giới được giữ bằng hai bước
kiểm tra trên thay vì tách thành nhiều package. Mỗi service được build thành một image riêng (khoảng 185 MB) chỉ chứa
mã của nó, và CI kiểm tra điều này (Bảng 5.3). Khi phát triển và chạy test e2e, cả năm service chạy chung một tiến
trình, các lời gọi giữa service được nối trực tiếp trong tiến trình, và mỗi service vẫn dùng schema riêng.

**Giao tiếp giữa các service** dùng cả hai dạng ở mục 2.2.1, tóm tắt trong Bảng 4.9.

**Bảng 4.9. Giao tiếp giữa các service**

| Dạng                | Bên gọi hoặc gửi                                    | Bên nhận                       | Nội dung                                                                                  |
| ------------------- | --------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------- |
| REST đồng bộ        | workspace, billing, conference, realtime-translate | identity                       | Khoá công khai để kiểm tra chữ ký token; thông tin người dùng                                 |
| REST đồng bộ        | realtime-translate, conference, workspace           | billing                        | Giữ chỗ, trừ và quyết toán credit cho lượt dịch và biên bản                               |
| Redis stream        | workspace, conference, realtime-translate           | billing                        | `llm-call.recorded`: bản ghi mỗi lần gọi mô hình ngôn ngữ lớn (mô hình, độ trễ, số token) |
| Redis stream        | identity                                            | realtime-translate, conference | `user.sessions.revoke`: đóng các socket mở trước thời điểm thu hồi phiên                   |

Lời gọi REST dùng cho việc mà bên gọi phải chờ; hợp đồng của chúng là schema zod trong `@chatofy/types`, giống API
công khai. REST được chọn thay cho gRPC hay NATS vì chỉ có khoảng mười lời gọi nội bộ với lưu lượng thấp, và một
lượt dịch chỉ giữ chỗ rồi quyết toán credit, không gọi service khác theo từng khung âm thanh. Hai sự kiện trong Bảng 4.9
đi qua Redis stream vì không được làm chậm lượt dịch và có thể đến muộn: bên gửi đặt sẵn mã bản ghi nên một sự kiện bị
giao lại không tạo bản ghi trùng, còn lệnh thu hồi chỉ đóng các socket mở trước thời điểm thu hồi nên giao muộn vẫn
đúng. Redis đã có sẵn để lưu refresh token nên không phải thêm thành phần mới. Mỗi bên gọi nội bộ có token riêng và chỉ
gọi được các route được phép (mục 4.5.4). Lời gọi tới identity có thời hạn 1,5 giây và được thử lại một lần khi không
nhận được trả lời; nếu cả hai lần đều không có trả lời, yêu cầu được trả 503 (socket đóng mã 1013) thay vì bị coi là
đăng nhập sai.

**Ảnh hưởng khi sự cố.** Với bản nguyên khối, mọi chức năng chạy trên một máy nên máy đó hỏng là ngừng toàn bộ.
Bảng 4.10 cho thấy ảnh hưởng của từng loại sự cố sau khi tách.

**Bảng 4.10. Ảnh hưởng khi một phần của hệ thống gặp sự cố**

| Thành phần gặp sự cố         | Người dùng thấy                                                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Máy tại chỗ                  | `/ws/translate` bị từ chối (503); đăng nhập, lịch sử, thuật ngữ, nhóm và web vẫn chạy; họp video vẫn có hình và tiếng nhưng không có bản dịch          |
| Mạng Tailscale giữa hai máy  | Không mở được lượt dịch mới; lượt đang chạy dừng sau lần giữ chỗ credit kế tiếp; lệnh thu hồi phiên tới máy tại chỗ muộn; chức năng trên máy đám mây vẫn chạy |
| Máy đám mây                  | Ngừng toàn hệ thống, vì máy này giữ cơ sở dữ liệu, cổng vào từ Internet và phần điều khiển của cụm K3s                                                |
| identity không trả lời       | Các yêu cầu cần xác thực nhận 503 cho tới khi identity hoạt động lại                                                                                  |

Hai trường hợp đầu đã được diễn tập trước khi chuyển sang kiến trúc mới ngày 01/12/2026 (mục 5.4.5). Cái giá của kiến trúc này là chức năng dịch phụ thuộc
cả hai nơi chạy, mỗi socket dịch thêm khoảng 35 ms đường mạng (Cloudflare → máy đám mây → máy tại chỗ), và việc vận
hành gồm một cụm K3s, năm bản phát hành Helm cho API (tám bản cho mọi thành phần, chưa kể hai chart hạ tầng) và bốn
chuỗi migration thay cho một ứng dụng.

### 4.4.4. Tích hợp giải pháp AI vào kiến trúc

Các mô hình và kỹ thuật chọn ở Chương 3 (Bảng 3.14) được đặt vào kiến trúc theo ba quy tắc: mô hình tiếng nói chạy
trong hai sidecar Python trên máy tại chỗ, cạnh service realtime-translate; mô hình ngôn ngữ lớn được gọi qua API của
nhà cung cấp; và mọi mô hình đều nằm sau một giao diện provider trong package `ai-providers` (nguyên tắc 1, mục 4.4.2).
Bảng 4.11 cho biết mỗi thành phần AI chạy ở đâu và được service nào gọi.

**Bảng 4.11. Vị trí các thành phần AI trong kiến trúc**

| Thành phần                     | Mô hình                                                           | Nơi chạy                              | Service gọi (giao diện)                                                        |
| ------------------------------ | ----------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------ |
| Nhận dạng tiếng nói            | Zipformer-30M (vi), Parakeet-TDT-0.6B-v2 (en), Paraformer-zh (zh) | Sidecar `local-stt` (cổng 8002)       | realtime-translate (`SttProvider`)                                             |
| Nhận diện ngôn ngữ             | Whisper base                                                      | Sidecar `local-stt`                   | realtime-translate (`SttProvider`)                                             |
| Nhận diện người nói            | CAM++                                                             | Sidecar `local-stt`                   | realtime-translate (`SpeakerEmbeddingProvider`)                                |
| Dấu câu và viết hoa            | Dewpoint (vi), CT-Transformer (zh)                                | Sidecar `local-stt`                   | realtime-translate (`DisplayRestorer`)                                         |
| Chữ số (ITN)                   | Luật tất định                                                     | Trong tiến trình realtime-translate   | —                                                                              |
| Tổng hợp tiếng nói             | VieNeu v3 Turbo (vi), Kokoro-82M (en, zh)                         | Sidecar `local-tts` (cổng 8003)       | realtime-translate (`TtsProvider`)                                             |
| Dịch nháp, hậu biên tập        | DeepSeek V4 Flash, GPT-5.6 Sol qua Command Code; dự phòng DeepSeek | Đám mây                               | realtime-translate (`TranslationProvider`); conference khi dịch tin nhắn chat |
| Tóm tắt biên bản               | Gemini 3.7 Flash qua Command Code; dự phòng Gemini                | Đám mây                               | workspace, conference (`SummarizationProvider`)                                |

**Đường đi của một lượt nói.** Package `realtime-client`, dùng chung cho web, tiện ích và ứng dụng di động, thu âm,
chạy cổng lời nói và phân lượt ngay trên client, nên chỉ khung âm thanh có tiếng nói mới được gửi qua `/ws/translate`.
Service realtime-translate giữ trạng thái của lượt và điều phối các thành phần ở Bảng 4.11. Trong lúc người dùng nói,
cứ 300 ms service gửi đoạn âm thanh gần nhất tới `local-stt` để lấy văn bản tạm và dịch phần đã ổn định. Khi chốt
lượt, service gọi nhận dạng lần cuối, nhận diện ngôn ngữ và lấy đặc trưng giọng nói để gán người nói, rồi chạy song song
bước dịch nháp và bước khôi phục dấu câu (ngân sách 300 ms), sau đó áp dụng ITN cho văn bản hiển thị. Bản dịch được gửi
sang `local-tts`, và các khung âm thanh trả về được chuyển tiếp cho client ngay khi có; hậu biên tập chạy nền sau đó.
Ngữ cảnh dịch và bảng thuật ngữ do client đọc từ service workspace và gửi kèm `client.session.start`, nên
realtime-translate không phải đọc cơ sở dữ liệu.

**Kiểm soát tài nguyên.** Phần tiếng nói chạy trên một máy không có GPU, nên realtime-translate đặt trần lượt đồng thời
(6 lượt trên máy chủ, 3 lượt mỗi kết nối hoặc mỗi tài khoản, các nhánh họp dùng tối đa 4 lượt) trước khi gọi sidecar,
và hai sidecar được cấp phần CPU cố định (mục 5.1.3). Mỗi kết nối giữ chỗ credit ở service billing trước khi mở lượt, và
mỗi lần gọi mô hình ngôn ngữ lớn được ghi lại qua sự kiện `llm-call.recorded` (Bảng 4.9) để theo dõi chi phí.

**Xử lý khi một thành phần AI lỗi.** Mỗi thành phần có cách lùi riêng để lỗi ở một khâu không làm mất lượt: dịch nháp
chạm hạn mức thì chuyển sang mô hình dự phòng; hậu biên tập thất bại thì giữ bản nháp; khôi phục dấu câu lỗi hoặc quá
hạn thì chỉ hiển thị văn bản đã đổi chữ số; bộ tổng hợp tiếng Việt bận quá 15 giây thì lượt có chữ nhưng không đọc; bộ
nhận diện ngôn ngữ quá tải thì phiên chạy một chiều (Bảng 4.4).

**Thay đổi mô hình.** Vì các service chỉ phụ thuộc vào giao diện, đổi mô hình hay nhà cung cấp chỉ cần thêm một lớp
cài đặt và đổi cấu hình. Dịch máy đã chuyển từ Gemini sang DeepSeek qua Command Code (mục 3.3.1), và nhận dạng tiếng Anh
từ Moonshine sang Parakeet (mục 3.2.1), mà các client không phải thay đổi.

**Trong họp video**, giải pháp AI được dùng lại mà không thêm thành phần mới.

![Hình 4.11. Luồng media và dịch trong họp video](hinh/hinh-2-6-luong-hop-video.png)

Như Hình 4.11, service conference giữ khoá bí mật của Cloudflare và điều khiển SFU qua HTTPS; mỗi người tham gia có một
phiên SFU để phát và một để nhận. Client nói chuyện với service conference qua `/ws/conference` và với SFU qua WebRTC.
Việc dịch không đi qua SFU: client của người nói mở một "nhánh dịch" tới service realtime-translate qua chính luồng
`/ws/translate`, gửi kết quả qua `conference.translation.broadcast`, và service conference chuyển tới từng người nghe
đúng ngôn ngữ của họ.

## 4.5. Thiết kế chi tiết

### 4.5.1. Biểu đồ lớp pha thiết kế

Pha thiết kế chuyển các lớp phân tích thành các lớp cài đặt cụ thể. Hình 4.12 là biểu đồ lớp thiết kế của luồng dịch,
phần trọng tâm của hệ thống. Các module khác (xác thực, hội thoại, nhóm, họp video, credit) theo cùng khuôn
controller – service – kho dữ liệu của NestJS.

![Hình 4.12. Biểu đồ lớp pha thiết kế của luồng dịch](hinh/hinh-3-lop-thiet-ke-luong-dich.png)

Các lớp trong Hình 4.12 chia thành ba tầng.

- **Tầng biên:** `TranslateGateway` nhận kết nối WebSocket và chuyển từng sự kiện xuống tầng dưới.
- **Tầng điều phối:** `TranslationSessionService` điều phối các lượt; `SessionRegistry` giữ các `TurnSession` theo
  từng kết nối và đếm số lượt cho các trần đồng thời; mỗi `TurnSession` chứa phần dịch suy đoán (`TurnSpeculation`)
  và phần chốt văn bản tạm (`StreamingCommitter`). `TranslationMeter` giữ chỗ và trừ credit qua giao diện
  `CreditLedgerClientPort`, có cài đặt là `HttpCreditLedger` gọi service billing qua HTTP nội bộ.
- **Tầng mô hình:** `PipelineTranslatorService` chỉ làm việc với các interface `SttProvider`, `TranslationProvider`,
  `TtsProvider` và `TranslationPolisher` của gói `ai-providers`. `AiProvidersFactory` chọn cài đặt theo cấu hình:
  `LocalSpeechSttProvider` và `LocalSpeechTtsProvider` gọi hai sidecar tiếng nói; `FailoverTranslationProvider` gọi
  mô hình chính trước và chuyển sang mô hình dự phòng ở máy chủ khác khi mô hình chính lỗi.

Vì luồng dịch chỉ phụ thuộc vào interface (nguyên lý đảo ngược phụ thuộc), muốn đổi mô hình chỉ cần thêm một cài đặt
mới, không phải sửa luồng dịch (mục 4.4.4).

### 4.5.2. Thiết kế cơ sở dữ liệu

Cơ sở dữ liệu PostgreSQL gồm 27 bảng, chia thành bảy nhóm (Bảng 4.12). Hình 4.13–4.15 thể hiện các bảng nghiệp vụ chính
cùng kiểu dữ liệu và khoá; các thuộc tính phụ không được vẽ. Hai quyết định thiết kế cần giải thích:

- **Mỗi service một schema, không có khoá ngoại xuyên schema.** 27 bảng nằm trong bốn schema (identity 2, workspace
  11, billing 8, conference 6); mỗi schema có một vai trò đăng nhập riêng, chỉ đọc được bảng của mình; realtime-translate
  không có vai trò nào, và chỉ các pod trên máy đám mây mới kết nối được tới PostgreSQL. Vì `User` ở schema identity,
  các cột `ownerId` (và `TeamMember.userId`, `ConferenceParticipant.userId`) là cột thường, vẽ bằng nét đứt để phân
  biệt với khoá ngoại thật. Mọi truy vấn lịch sử lọc theo `ownerId` lấy từ token đã xác thực, không theo mã do client
  gửi, nên không đọc được dữ liệu của người khác (chống lỗi tham chiếu trực tiếp đối tượng không an toàn, IDOR). Cái
  giá là cơ sở dữ liệu không tự xoá dữ liệu theo tài khoản; việc đó thuộc tầng ứng dụng, và hệ thống hiện chưa có chức
  năng xoá tài khoản. Quan hệ cha–con trong cùng một schema là khoá ngoại có xoá theo (_cascade_); riêng liên kết từ
  ngữ cảnh dịch tới bảng thuật ngữ được đặt về rỗng khi bảng thuật ngữ bị xoá, và các bảng sổ cái credit không dùng
  khoá ngoại.
- **Bản dịch của một lượt lưu dạng JSON** (`ConversationTurn.translations`, mã ngôn ngữ → bản dịch), vì số ngôn ngữ
  đích thay đổi theo lượt, bản dịch luôn được đọc cùng lượt và không truy vấn nào lọc theo nội dung của nó. Tìm kiếm
  đi qua cột `searchText` (văn bản gốc và mọi bản dịch đã bỏ dấu, đánh chỉ mục trigram).

![Hình 4.13. Lược đồ dữ liệu: tài khoản và hội thoại](hinh/hinh-2-11-erd-hoi-thoai.png)

Trong Hình 4.13, `passwordHash` rỗng với tài khoản chỉ dùng Google; `passwordChangedAt` (không vẽ) vô hiệu các token
cấp trước lần đổi mật khẩu; `clientId` do client sinh để lưu lặp không tạo bản trùng; `displayText` là văn bản nguồn
đã thêm dấu câu và chữ số; `offsetMs` là vị trí của lượt trong bản ghi âm.

![Hình 4.14. Lược đồ dữ liệu: ngữ cảnh dịch, thuật ngữ và nhóm](hinh/hinh-2-12-erd-ngu-canh-nhom.png)

![Hình 4.15. Lược đồ dữ liệu: họp video](hinh/hinh-2-13-erd-hop-video.png)

**Bảng 4.12. Các nhóm bảng của cơ sở dữ liệu**

| Nhóm (schema)                          | Bảng                                                                                  | Mô tả                                                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Tài khoản (identity)                   | User, UserPreferences                                                                 | Tài khoản; một tài liệu JSON tuỳ chọn cho mỗi tài khoản                                                  |
| Hội thoại và biên bản (workspace)      | Conversation, ConversationTurn, MeetingMinutes, MinutesActionItem                     | Hội thoại, lượt nói và bản dịch, biên bản và việc cần làm                                                |
| Ngữ cảnh dịch và thuật ngữ (workspace) | TranslationContext, GlossaryTerm, Glossary, GlossaryItem                              | Ngữ cảnh dịch, bảng thuật ngữ (cá nhân hoặc của nhóm qua `teamId`)                                       |
| Nhóm (workspace)                       | Team, TeamMember, TeamInvite                                                          | Nhóm, thành viên với vai trò, lời mời (lưu băm của mã mời)                                               |
| Họp video (conference)                 | Conference, ConferenceParticipant, ConferenceTurn, ConferenceMessage, ConferenceMinutes, ConferenceMinutesActionItem | Phòng họp (mặc định `waiting` khi mới tạo), người tham gia và ngôn ngữ nói, lượt nói, tin nhắn (lưu bằng ngôn ngữ gốc), biên bản |
| Credit, thanh toán (billing)           | Plan, CreditGrant, CreditLease, CreditEntry, Subscription, PaymentOrder, WebhookEvent | Gói, khoản cấp, giữ chỗ khi lượt đang chạy, sổ cái bút toán, thuê bao, đơn hàng, chống xử lý trùng webhook |
| Giám sát chi phí (billing)             | LlmCallRecord                                                                         | Mỗi lần gọi mô hình ngôn ngữ lớn: mô hình, độ trễ, số token                                              |

Credit dùng mô hình sổ cái: mỗi thay đổi số dư là một bút toán `CreditEntry` có khoá chống trùng (`idempotencyKey`).
Khi một kết nối dịch bắt đầu, hệ thống giữ chỗ một lượng credit (`CreditLease`), trừ dần theo số giây được chấp nhận
nhân hệ số của lượt, và trả lại phần chưa dùng khi kết thúc. Luồng thanh toán đã xây dựng đầy đủ nhưng chỉ mở cho các
tài khoản trong một danh sách cho phép, vì giấy phép của mô hình nhận dạng tiếng Việt chỉ cho phép dùng phi thương mại
(mục 3.2.1); danh sách được kiểm tra cả khi tạo đơn và khi cộng credit.

### 4.5.3. Thiết kế giao diện lập trình

**REST API.** Bảng 4.13 liệt kê các nhóm endpoint REST chính cùng quyền truy cập của từng nhóm.

**Bảng 4.13. Các nhóm endpoint REST chính**

| Nhóm                | Endpoint                                                                                                                                      | Mô tả                                              | Quyền truy cập                                         |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------ |
| Xác thực            | `POST /auth/register`, `/verify-email`, `/login`, `/google`, `/refresh`, `/revoke`, `/forgot-password`, `/reset-password`, `/change-password` | Vòng đời tài khoản và phiên                        | Công khai; đổi mật khẩu cần token                      |
| Đăng nhập tiện ích  | `POST /auth/extension/code`, `POST /auth/extension/token`                                                                                     | Cấp mã dùng một lần, đổi mã lấy phiên              | `/code` cần token của web; `/token` công khai          |
| Hồ sơ               | `GET/PATCH /auth/me`, `PUT/DELETE /auth/me/avatar`, `GET/PATCH/DELETE /me/preferences`                                                        | Hồ sơ, ảnh đại diện, tuỳ chọn                      | Cần token                                              |
| Dịch                | `POST /translate`, `GET /translate/voices`, `POST /translate/voices/preview`                                                                  | Dịch một lượt qua REST; danh sách giọng; nghe thử  | Cần token                                              |
| Hội thoại           | `GET /conversations`, `GET/PUT/PATCH/DELETE /conversations/:id`, `PUT/GET /conversations/:id/audio`                                           | Lịch sử, tìm kiếm, bản ghi âm                      | Cần token, chỉ chủ sở hữu                              |
| Biên bản            | `POST/GET /conversations/:id/minutes`, `POST/GET /conference/:id/minutes`                                                                     | Sinh và đọc biên bản                               | Cần token; biên bản hội thoại chỉ chủ sở hữu, biên bản họp cả chủ phòng và người tham gia |
| Ngữ cảnh, thuật ngữ | `/translation-contexts`, `/glossaries`, `/teams/:teamId/translation-contexts`, `/teams/:teamId/glossaries`                                    | Thư viện cá nhân và của nhóm                       | Cần token; tài nguyên nhóm theo vai trò                |
| Họp                 | `POST/GET /conference`, `GET/DELETE /conference/:id`                                                                                          | Tạo, xem, kết thúc phòng họp                       | Cần token; kết thúc chỉ chủ phòng                      |
| Nhóm                | `/teams`, `/teams/:teamId/members`, `/teams/:teamId/invites`, `POST /team-invites/preview`, `/accept`                                         | Nhóm, thành viên, lời mời                          | Cần token, theo vai trò                                |
| Credit              | `GET /billing/plans`, `/me`, `/usage`, `POST /billing/checkout`, `POST /billing/webhooks/polar`, `/sepay`                                     | Số dư, mua gói, webhook                            | `/plans` công khai; webhook kiểm tra chữ ký; còn lại cần token |

Như cột quyền truy cập của Bảng 4.13 cho thấy, hầu hết route cần token: bộ bảo vệ JWT áp dụng toàn cục, và route chỉ mở cho người chưa đăng nhập
khi được đánh dấu công khai. Danh tính người gọi luôn lấy từ token, không bao giờ từ tham số đường dẫn hay thân yêu
cầu. Ngoài production, API tự sinh tài liệu OpenAPI tại `/docs` từ các schema zod.

**Sự kiện WebSocket.** Bảng 4.14 liệt kê các sự kiện chính trên hai kênh `/ws/translate` và `/ws/conference`.

**Bảng 4.14. Sự kiện WebSocket chính**

| Kênh             | Chiều           | Sự kiện và ý nghĩa                                                                                                                                                                                                                                                                                       |
| ---------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/ws/translate`  | Client → Server | `client.session.start` (mở lượt: cặp ngôn ngữ, chế độ, giọng); `client.audio.frame` (khung PCM16 có số thứ tự); `client.turn.speculate` (im lặng ngắn, dịch suy đoán); `client.session.end` (đóng lượt)                                                                                           |
|                  | Server → Client | `server.session.ready` (mã lượt, chế độ thực tế); `server.transcript.partial` / `.delta` / `.final` (văn bản tạm, phần mới, văn bản cuối kèm trường `display` đã thêm dấu câu và chữ số); `server.translation.delta` / `.partial` / `.polished` (bản dịch từng phần, tạm, sau hậu biên tập); `server.audio.frame`; `server.session.ended` (kèm lý do); `server.language.mismatch` (gợi ý cặp ngôn ngữ bị đảo); `server.error` (mã ổn định) |
| `/ws/conference` | Client → Server | `conference.join` / `.leave`; `conference.media.publish` / `.subscribe` / `.renegotiate` (đàm phán WebRTC qua service conference); `conference.participant.mute` / `.video`; `conference.chat`; `conference.translation.broadcast` (phụ đề, bản dịch, giọng đọc bản dịch của nhánh dịch)                                  |
|                  | Server → Client | `conference.media.published` (track mới lên SFU); `conference.peer.joined` / `.peer.left`; `conference.participant.state`; `conference.chat.message` (đã dịch cho người nhận); `conference.translation.subtitle` / `.revised` / `.audio` (chỉ gửi cho người nghe đúng ngôn ngữ); `conference.ended`   |

Trong Bảng 4.14, nội dung gửi vào `/ws/conference` được tin nhưng danh tính thì không: API ghi đè mọi trường định danh
người nói bằng giá trị của chính socket đã gửi, nên không thể mạo danh người khác. Mọi mã lỗi của `server.error` được
liệt kê trong `@chatofy/types`; mỗi client tự diễn đạt lỗi từ mã bằng ngôn ngữ giao diện của người dùng, ví dụ
`turn_failed` với chi tiết `no_speech`.

### 4.5.4. Thiết kế bảo mật

Các biện pháp bảo mật của hệ thống gồm:

- **Mật khẩu** băm bằng Argon2. Đăng ký không tạo tài khoản ngay: dữ liệu được đóng gói vào một token ký có hạn 24
  giờ gửi qua email, và endpoint trả cùng phản hồi 202 cho mọi email nên không dò được email đã đăng ký. Lời mời nhóm
  gắn với email được mời, dùng một lần, chỉ lưu giá trị băm.
- **Token truy cập** là JWT ký EdDSA (Ed25519) có `kid`, hiệu lực 15 phút. Chỉ identity giữ khoá riêng; các service
  khác kiểm tra chữ ký bằng khoá công khai identity công bố, và token ký bằng thuật toán khác đều bị từ chối. **Refresh token** 256 bit, chỉ lưu băm SHA-256 trong Redis, dùng
  một lần; kiểm tra, vô hiệu và cấp mới chạy trong một script Lua nguyên tử; token đã dùng dưới 10 giây vẫn được chấp
  nhận cho các yêu cầu đồng thời; họ token hết hạn tuyệt đối sau 30 ngày. Khi một
  refresh token cũ được gửi lại sau khi thế hệ sau của nó đã được dùng, cả họ bị thu hồi và mọi token truy cập cấp
  trước thời điểm đó cũng mất hiệu lực.
- **Tiện ích Chrome đăng nhập qua web theo PKCE (_Proof Key for Code Exchange_, S256)**, không bao giờ nhận mật khẩu. Tiện ích giữ một chuỗi bí mật
  và chỉ gửi giá trị băm sang web; web đã đăng nhập xin API một mã dùng một lần sống 60 giây (lưu băm trong Redis) và
  chuyển cho tiện ích qua `externally_connectable`, chỉ mở cho đúng địa chỉ web. Thiếu chuỗi bí mật thì mã vô dụng;
  tiện ích nhận họ refresh token riêng; mọi lần từ chối trả cùng một lỗi 401. Web chỉ xin được mã khi người dùng đã
  đăng nhập bằng mật khẩu hoặc Google trong 10 phút gần nhất.
- **WebSocket** xác thực ngay khi bắt tay HTTP (`verifyClient`), từ chối 401 trước khi socket được tạo; token đi trong
  header `Sec-WebSocket-Protocol` thay vì trên URL nên không lọt vào nhật ký truy cập.
- **Giới hạn tần suất** theo IP: đăng ký 5, quên mật khẩu 3, đăng nhập và đặt lại mật khẩu 10 yêu cầu mỗi phút (vượt
  thì 429); nghe thử giọng chỉ tổng hợp câu mẫu của máy chủ và có giới hạn theo tài khoản.
- **Phân quyền theo tài nguyên:** dữ liệu cá nhân lọc theo chủ sở hữu lấy từ token; tài nguyên nhóm kiểm tra vai trò
  như mục 4.2.4. Người ngoài nhóm nhận 404 trên mọi route của nhóm, thành viên thiếu quyền nhận 403.
- **API nội bộ giữa các service:** mỗi bên gọi có token riêng và chỉ gọi được các route được phép; `/internal`
  không có route công khai và trả 404 với mọi cách viết đường dẫn. Mạng giữa các pod chặn mặc định, chỉ mở theo từng
  cặp gọi.
- **Lời nhắc dịch** đặt lời người dùng trong khối dữ liệu riêng để chống chèn lệnh (mục 3.3.4); **khoá dịch vụ** chỉ
  nằm ở API.
- **Webhook thanh toán** kiểm tra chữ ký trên dữ liệu thô (so sánh an toàn về thời gian, cửa sổ ±300 giây); bản ghi chống
  trùng `WebhookEvent` và khoản cộng credit nằm trong cùng một giao dịch.
- **Bản ghi âm** chỉ nghe lại được qua route có xác thực của chủ hội thoại, nhưng tệp nằm trong bucket R2 đọc công
  khai và chỉ được bảo vệ bằng khoá đối tượng 64 bit ngẫu nhiên. Đây là đánh đổi có chủ ý; trước khi ra công chúng,
  bản ghi âm cần chuyển sang bucket riêng tư.

### 4.5.5. Truy vết yêu cầu

Bảng 4.15 nối mỗi yêu cầu chức năng ở Bảng 4.2 với use case, kịch bản và phần thiết kế đáp ứng nó.

**Bảng 4.15. Ma trận truy vết yêu cầu chức năng**

| Mã  | Use case (hình)                    | Kịch bản | Service (module)                     | Giao diện lập trình                                  |
| --- | ---------------------------------- | -------- | ------------------------------------ | ---------------------------------------------------- |
| F01 | Đăng ký / Đăng nhập (4.1)          | 4.7      | identity (`auth`)                    | `/auth/register`, `/verify-email`, `/login`, `/google` |
| F02 | Quản lý tài khoản (4.1)            | —        | identity (`auth`)                    | `/auth/forgot-password`, `/reset-password`, `/change-password`, `/revoke` |
| F03 | Quản lý tài khoản (4.1)            | —        | identity (`users`, `preferences`)    | `/auth/me`, `/auth/me/avatar`, `/me/preferences`     |
| F04 | Dịch một chiều (4.2)               | 4.4      | realtime-translate, billing          | `/ws/translate`                                      |
| F05 | Dịch hai chiều (4.2)               | 4.4      | realtime-translate, billing          | `/ws/translate`, chế độ `two-way`                    |
| F06 | Đọc bản dịch (4.2)                 | 4.4      | realtime-translate                   | `server.transcript.*`, `server.translation.*`, `server.audio.frame` |
| F07 | Lưu hội thoại (4.2)                | 4.4      | workspace (`conversations`)          | `/conversations`, `/conversations/:id/audio`         |
| F08 | Sinh biên bản (4.2)                | —        | workspace (`minutes`)                | `/conversations/:id/minutes`                         |
| F09 | Quản lý ngữ cảnh dịch và thuật ngữ (4.1); Áp dụng ngữ cảnh dịch (4.2) | —        | workspace (`translation-contexts`)   | `/translation-contexts`                              |
| F10 | Quản lý ngữ cảnh dịch và thuật ngữ (4.1) | —        | workspace (`glossaries`)             | `/glossaries`                                        |
| F11 | Tạo phòng họp (4.3)                | —        | conference                           | `POST /conference`                                   |
| F12 | Tham gia phòng họp (4.3)           | 4.5      | conference                           | `conference.join`, `conference.media.*`              |
| F13 | Nhận phụ đề, giọng đọc bản dịch (4.3)      | 4.5      | conference                           | `conference.translation.*`                           |
| F14 | Chat có dịch (4.3)                 | 4.5      | conference                           | `conference.chat`, `conference.chat.message`         |
| F15 | Kết thúc họp, xem biên bản (4.3)   | —        | conference                           | `DELETE /conference/:id`, `/conference/:id/minutes`  |
| F16 | Quản lý nhóm (4.4)                 | 4.7      | workspace (`teams`)                  | `/teams`, `/teams/:teamId/members`, `/invites`       |
| F17 | Dùng thư viện nhóm (4.4)           | —        | workspace (`translation-contexts`, `glossaries`, `teams`) | `/teams/:teamId/translation-contexts`, `/glossaries` |
| F18 | Mua credit (4.1)                   | 4.7      | billing (`credits`)                  | `/billing/*`, `/billing/webhooks/*`                  |
| F19 | Dịch cuộc gọi qua tiện ích (4.1)   | 4.6      | identity, realtime-translate         | `/auth/extension/*`, `/ws/translate`                 |

Cột "Kịch bản" ghi số bảng kịch bản. Mọi yêu cầu đều có use case và phần thiết kế tương ứng; các yêu cầu không có
kịch bản riêng là thao tác tạo, đọc, sửa, xoá đơn giản, đã được mô tả đủ qua endpoint.

## 4.6. Kết luận chương

Chương 4 đã phân tích và thiết kế hệ thống theo phương pháp hướng đối tượng. Phần xác định yêu cầu nêu 8 tác nhân,
19 yêu cầu chức năng và 10 nhóm yêu cầu phi chức năng có cách đo, quan trọng nhất là độ trễ dưới 2 giây và việc chạy
tiếng nói trên CPU. Phần phân tích mô hình hoá chức năng bằng bốn biểu đồ use case và các bảng kịch bản, xác định 16 lớp
thực thể, và đặc tả hành vi của một lượt dịch, việc vào phòng họp và việc làm mới token bằng biểu đồ tuần tự và biểu
đồ trạng thái. Phần thiết kế kiến trúc chia API thành năm service theo dữ liệu sở hữu, chạy trên cụm K3s ở hai nơi, và
tích hợp giải pháp AI của Chương 3 qua các giao diện provider: mô hình tiếng nói chạy trong hai sidecar cạnh
realtime-translate, mô hình ngôn ngữ lớn được gọi qua API có mô hình dự phòng. Phần thiết kế chi tiết đưa ra biểu đồ lớp của luồng dịch, trong đó mô hình AI chỉ được gọi qua interface; cơ sở
dữ liệu 27 bảng trong bốn schema; các nhóm endpoint REST và hai kênh WebSocket dùng chung hợp đồng zod; và thiết kế bảo
mật dựa trên token ký bất đối xứng, refresh token xoay vòng và phân quyền theo tài nguyên. Ma trận truy vết cho thấy mọi yêu cầu chức năng đều có use case và phần thiết kế tương ứng.
Chương 5 trình bày việc cài đặt, triển khai và kiểm thử hệ thống theo thiết kế này.
