# CHƯƠNG 2. PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Nguồn: docs/architecture/*.md, apps/api/prisma/schema.prisma, apps/api/src/modules/*/*.controller.ts,
  packages/types/src/events/ws-events.ts tại commit a660e471.
- Hình nằm trong thư mục hinh/ (mã nguồn .mmd và ảnh .png).
-->

Chương này trình bày quá trình phân tích yêu cầu và thiết kế hệ thống Chatofy. Phần phân tích xác định
các tác nhân, yêu cầu chức năng và phi chức năng, biểu đồ use case và kịch bản của các chức năng chính.
Phần thiết kế mô tả kiến trúc tổng thể, luồng dữ liệu, biểu đồ tuần tự, vòng đời của một lượt dịch, cơ sở
dữ liệu, giao diện lập trình và các cơ chế bảo mật. Chương kết thúc bằng ma trận truy vết nối từng yêu cầu chức
năng với phần thiết kế đáp ứng nó.

## 2.1 Phân tích yêu cầu

### 2.1.1 Mô tả bài toán

Chatofy giúp hai hoặc nhiều người không cùng ngôn ngữ trò chuyện trực tiếp với nhau. Mỗi người nói bằng
ngôn ngữ của mình và nghe hoặc đọc bản dịch sang ngôn ngữ của mình với độ trễ dưới 2 giây. Hệ thống hỗ trợ
tiếng Việt, tiếng Anh và tiếng Trung giản thể, dịch được giữa mọi cặp trong ba ngôn ngữ.

Hệ thống phục vụ ba tình huống sử dụng:

1. **Hội thoại trực tiếp** trên trang web `/translate`: hai người dùng chung một thiết bị, nói lần lượt.
2. **Họp video** trên trang `/conference`: mỗi người tham gia từ thiết bị riêng, chọn ngôn ngữ mình nói,
   và nhận phụ đề cùng giọng đọc bản dịch theo ngôn ngữ của mình.
3. **Cuộc gọi trên nền tảng khác** (Google Meet, Zoom bản web, Facebook) qua tiện ích mở rộng Chrome.

Hội thoại trực tiếp và họp video cũng có trên ứng dụng di động. Ứng dụng này dùng chung API và giao thức thời gian thực
với web.

### 2.1.2 Xác định các tác nhân

**Bảng 2.1. Các tác nhân của hệ thống**

| Tác nhân                 | Mô tả                                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| Khách                    | Người chưa đăng nhập. Xem trang giới thiệu, bảng giá, đăng ký và đăng nhập.                         |
| Người dùng               | Người đã đăng nhập. Dùng chức năng dịch, xem lịch sử, quản lý ngữ cảnh dịch và bảng thuật ngữ.      |
| Chủ phòng họp            | Người dùng tạo phòng họp. Có thêm quyền kết thúc phòng.                                           |
| Người tham gia họp       | Người dùng có đường dẫn phòng họp và đã vào phòng.                                                  |
| Chủ nhóm / Quản trị nhóm | Người dùng sở hữu hoặc quản trị một nhóm. Mời thành viên, đổi vai trò, quản lý thư viện dùng chung. |
| Thành viên nhóm          | Người dùng thuộc một nhóm. Dùng ngữ cảnh dịch và bảng thuật ngữ của nhóm trong phiên của mình.      |
| Dịch vụ AI đám mây       | Tác nhân hệ thống: mô hình ngôn ngữ lớn bên ngoài, dùng để dịch máy, hậu biên tập và tóm tắt biên bản. |
| Cổng thanh toán          | Tác nhân hệ thống: Polar và SePay, gửi thông báo thanh toán qua webhook.                            |

Bảng 2.1 không tính nhận dạng và tổng hợp tiếng nói là tác nhân. Hai sidecar `local-stt` và `local-tts` chạy trên chính máy
chủ của hệ thống (mục 2.4.1), nên chúng nằm trong ranh giới hệ thống. Chỉ những dịch vụ do bên thứ ba vận hành
mới được mô hình hoá thành tác nhân.

### 2.1.3 Yêu cầu chức năng

**Bảng 2.2. Yêu cầu chức năng**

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

Cột phạm vi theo cách chia ở phần Mở đầu: các yêu cầu trọng tâm (dịch hội thoại và họp video có dịch) được
phân tích, thiết kế và đo đạc đầy đủ ở chương 3 và 4; các yêu cầu hỗ trợ được trình bày ở mức thiết kế và giao
diện.

### 2.1.4 Yêu cầu phi chức năng

**Bảng 2.3. Yêu cầu phi chức năng**

| Nhóm                 | Yêu cầu                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------ |
| Hiệu năng            | Độ trễ từ lúc dừng nói đến âm thanh dịch đầu tiên dưới 2 giây; văn bản tạm cập nhật mỗi 300 ms               |
| Ổn định              | Hội thoại 10 phút không bị rớt; mất kết nối ngắn không làm kết thúc hội thoại                                |
| Chất lượng dịch      | Ít nhất 70% lượt dịch không có lỗi nghiêm trọng theo thang MQM, trên hội thoại thường ngày                   |
| Tải đồng thời        | Một máy chủ CPU xử lý tối đa 6 lượt dịch cùng lúc; lượt vượt mức bị từ chối kèm mã lỗi, không làm chậm lượt đang chạy |
| Chi phí              | Nhận dạng và tổng hợp tiếng nói chạy cục bộ trên CPU, không cần khoá API                                     |
| Bảo mật              | Mật khẩu băm, token truy cập ngắn hạn, refresh token xoay vòng; WebSocket xác thực ngay khi bắt tay          |
| Riêng tư             | Chỉ chủ hội thoại đọc được lịch sử và nghe lại bản ghi âm của mình, qua API có xác thực                      |
| Khả năng mở rộng     | Thêm ngôn ngữ chỉ cần thêm một mục vào registry và mô hình tiếng nói tương ứng                               |
| Khả dụng             | Giao diện tiếng Việt, tiếng Anh và tiếng Trung; dùng được ở chiều rộng 375, 768 và 1440 px; chữ đạt tương phản tối thiểu 4,5:1 (WCAG 2.1 mức AA) |
| Kiểm soát chi phí AI | Mỗi tài khoản có 120 credit miễn phí mỗi tháng (1 credit = 1 phút phụ đề); hết credit thì không mở lượt dịch mới |

Bảng 4.5 ở chương 4 đối chiếu từng yêu cầu trong Bảng 2.3 với phép đo hoặc test kiểm chứng nó. Mục 2.9 nối các yêu
cầu chức năng với phần thiết kế đáp ứng chúng.

## 2.2 Biểu đồ use case

### 2.2.1 Biểu đồ use case tổng quát

![Hình 2.1. Biểu đồ use case tổng quát](hinh/hinh-2-1-use-case-tong-quat.png)

Hình 2.1 thể hiện các nhóm chức năng chính và tác nhân tương ứng. Khách chỉ xem được trang giới thiệu, bảng giá,
và đăng ký hoặc đăng nhập; mọi chức năng còn lại yêu cầu đăng nhập. Ba tác nhân Thành viên nhóm, Chủ nhóm / Quản
trị nhóm và Người tham gia họp là trường hợp riêng của Người dùng (quan hệ tổng quát hoá, mũi tên tam giác rỗng).
Mỗi tác nhân này dùng được mọi chức năng của Người dùng, cộng thêm các chức năng gắn với vai trò của mình. Chủ
phòng họp lại là trường hợp riêng của Người tham gia họp, vì người tạo phòng cũng vào phòng như mọi người khác.
Các vai trò này gắn với từng tài nguyên chứ không cố định cho tài khoản: một người có thể là chủ của phòng họp
này và là người tham gia ở phòng họp khác.

Dịch vụ AI đám mây và Cổng thanh toán là hai tác nhân hệ thống. Dịch vụ AI đám mây tham gia vào các use case cần dịch
máy hoặc tóm tắt; Cổng thanh toán tham gia vào việc mua credit.

### 2.2.2 Use case dịch hội thoại

![Hình 2.2. Biểu đồ use case dịch hội thoại](hinh/hinh-2-2-use-case-dich-hoi-thoai.png)

Trong Hình 2.2, "Dịch một chiều" và "Dịch hai chiều Việt–Anh" là hai dạng cụ thể của use case trừu tượng "Dịch hội thoại"
(quan hệ tổng quát hoá). "Dịch hội thoại" luôn bao gồm (_include_) "Nhận dạng tiếng nói", "Dịch văn bản" và
"Lưu hội thoại", và được mở rộng (_extend_) bởi "Đọc bản dịch", "Áp dụng ngữ cảnh dịch" và "Tự nhận diện ngôn
ngữ" khi người dùng bật các tuỳ chọn tương ứng. Riêng "Dịch hai chiều Việt–Anh" luôn bao gồm nhận diện ngôn ngữ
và gán người nói cho từng lượt. Từ hội thoại đã lưu, người dùng có thể sinh biên bản.

Trong hình, chỉ "Dịch văn bản" và "Sinh biên bản" nối với Dịch vụ AI đám mây. "Nhận dạng tiếng nói" và "Đọc bản
dịch" do hai sidecar của hệ thống thực hiện nên không có tác nhân ngoài.

### 2.2.3 Use case họp video

![Hình 2.3. Biểu đồ use case họp video](hinh/hinh-2-3-use-case-hop-video.png)

Trong Hình 2.3, Chủ phòng họp là một trường hợp riêng của Người tham gia họp: ngoài mọi chức năng của người tham gia, chủ phòng
được tạo và kết thúc phòng. Tạo phòng bao gồm việc sinh đường dẫn và mã QR để chia sẻ; tham gia phòng bao gồm
bước chọn ngôn ngữ nói ở sảnh chờ, vì ngôn ngữ này quyết định bản dịch mà những người khác nhận được. Trong phòng,
người tham gia bật/tắt micro và camera, nhận phụ đề và giọng đọc bản dịch bằng ngôn ngữ của mình, chat với tin nhắn
được dịch cho từng người nhận, và xem biên bản sau khi họp kết thúc. Ba use case cuối dùng Dịch vụ AI đám mây để
dịch và tóm tắt.

### 2.2.4 Use case quản lý nhóm

![Hình 2.4. Biểu đồ use case quản lý nhóm](hinh/hinh-2-4-use-case-quan-ly-nhom.png)

Nhóm có ba vai trò (Hình 2.4): chủ nhóm (_owner_), quản trị (_admin_) và thành viên (_member_). Quản trị được mời thành
viên thường, thu hồi lời mời, xoá thành viên thường và quản lý thư viện dùng chung. Chủ nhóm làm được mọi việc của
quản trị, và chỉ chủ nhóm được mời quản trị, đổi vai trò, đổi tên hoặc xoá nhóm. Thành viên dùng được thư viện của
nhóm và chỉ sửa được các mục do mình tạo. Bảng 2.18 ở mục 2.8 liệt kê đủ quyền của từng vai trò. Lịch sử, phòng
họp và credit luôn là của cá nhân, không chia sẻ trong nhóm.

## 2.3 Kịch bản các chức năng chính

Các kịch bản dưới đây mô tả tương tác ở mức người dùng và hệ thống. Tên sự kiện và endpoint cụ thể được để lại cho
phần thiết kế (mục 2.5 và 2.7). Mỗi kịch bản tách luồng thay thế (người dùng chọn một cách khác để đạt cùng mục
tiêu) khỏi luồng ngoại lệ (mục tiêu không đạt được hoặc chỉ đạt một phần). Số đầu mỗi dòng ngoại lệ chỉ bước của
kịch bản chính nơi nó xảy ra.

**Bảng 2.4. Kịch bản use case "Dịch hội thoại hai chiều"**

| Thành phần       | Nội dung                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tác nhân         | Người dùng (chính); Dịch vụ AI đám mây                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Tiền điều kiện   | Đã đăng nhập; trình duyệt được cấp quyền micro; tài khoản còn ít nhất 1 credit                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Hậu điều kiện    | Hội thoại, các lượt nói và bản ghi âm được lưu vào lịch sử; credit bị trừ theo số giây âm thanh đã dịch                                                                                                                                                                                                                                                                                                                                                                                                        |
| Kịch bản chính   | 1. Người dùng mở trang dịch hai chiều với cặp Việt–Anh và bấm bắt đầu.<br>2. Hệ thống mở kết nối thời gian thực và giữ chỗ một lượng credit cho kết nối.<br>3. Người thứ nhất nói tiếng Việt. Trong lúc nói, màn hình hiện văn bản tạm và bản dịch tạm, cập nhật khoảng 300 ms một lần.<br>4. Người thứ nhất dừng nói. Hệ thống chốt lượt: nhận dạng lần cuối, xác định lượt là tiếng Việt, gán cho người nói thứ nhất, hiện bản dịch tiếng Anh và đọc to bản dịch.<br>5. Người thứ hai trả lời bằng tiếng Anh. Hệ thống lặp lại bước 3–4 theo chiều ngược lại.<br>6. Sau mỗi lượt, bản dịch được hậu biên tập theo ngữ cảnh các lượt trước; nếu bản sửa khác bản nháp, dòng dịch trên màn hình được thay.<br>7. Người dùng bấm kết thúc. Hệ thống lưu hội thoại và bản ghi âm, trả lại phần credit giữ chỗ chưa dùng. |
| Luồng thay thế   | 1a. Người dùng chọn dịch một chiều: mọi lượt dịch theo một hướng cố định, không cần nhận diện ngôn ngữ.<br>1b. Người dùng chọn tự nhận diện ngôn ngữ nguồn: mỗi lượt được nhận diện riêng, bản dịch luôn ra ngôn ngữ đích đã chọn.                                                                                                                                                                                                                                                                                  |
| Luồng ngoại lệ   | 1c. Hết credit: hệ thống không mở lượt mới và hiện liên kết mua thêm.<br>2a. Bộ nhận diện ngôn ngữ đang quá tải: hội thoại chạy một chiều theo cặp đã chọn, giao diện báo lý do.<br>3a. Máy chủ đang xử lý đủ 6 lượt: lượt mới bị từ chối kèm thông báo, người nói có thể nói lại.<br>4a. Lượt ngắn dưới 1,5 giây: hệ thống dùng ngôn ngữ dự phòng của cặp thay vì nhận diện.<br>4b. Dịch vụ dịch máy chạm giới hạn hạn mức: hệ thống chuyển sang mô hình dự phòng; nếu mọi mô hình đều bị chặn thì báo lỗi riêng lượt đó, hội thoại vẫn tiếp tục.<br>4c. Bộ tổng hợp tiếng nói đang bận quá 15 giây: lượt hiện chữ nhưng không đọc to.<br>*a. Mất kết nối giữa chừng: trình duyệt tự kết nối lại và gửi lại những lượt chưa được trả lời, hội thoại không bị kết thúc. |

**Bảng 2.5. Kịch bản use case "Tham gia phòng họp"**

| Thành phần       | Nội dung                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tác nhân         | Người tham gia họp (chính); Dịch vụ AI đám mây                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Tiền điều kiện   | Đã đăng nhập; có đường dẫn phòng họp; phòng chưa kết thúc                                                                                                                                                                                                                                                                                                                                                                                                      |
| Hậu điều kiện    | Người dùng được ghi nhận là người tham gia với ngôn ngữ nói đã chọn; nhận được video, âm thanh, phụ đề và giọng dịch của người khác                                                                                                                                                                                                                                                                                                                             |
| Kịch bản chính   | 1. Người dùng mở đường dẫn phòng.<br>2. Hệ thống hiển thị sảnh chờ: xem trước camera, chọn micro, chọn ngôn ngữ nói.<br>3. Người dùng bấm tham gia. Hệ thống ghi nhận người tham gia và kết nối media của người đó với máy chủ chuyển tiếp (SFU).<br>4. Người dùng thấy và nghe những người khác. Khi có người nói, người dùng nhận phụ đề và giọng đọc bản dịch bằng ngôn ngữ của mình.<br>5. Người dùng gửi tin nhắn chat; mỗi người nhận đọc tin nhắn bằng ngôn ngữ của họ.<br>6. Người dùng rời phòng. Hệ thống ghi thời điểm rời và báo cho những người còn lại. |
| Luồng thay thế   | 1a. Người dùng quét mã QR của phòng trên điện thoại và tham gia bằng ứng dụng di động; các bước còn lại như trên.                                                                                                                                                                                                                                                                                                                                               |
| Luồng ngoại lệ   | 1b. Chưa đăng nhập: chuyển tới trang đăng nhập, quay lại phòng sau khi đăng nhập.<br>1c. Phòng đã kết thúc: hiển thị màn hình kết thúc kèm biên bản.<br>2a. Trình duyệt từ chối quyền camera hoặc micro: vẫn vào phòng được, chỉ xem và nghe.<br>4a. Máy chủ quá tải dịch: lượt dịch của nhánh họp bị bỏ qua, phụ đề nguồn vẫn hiển thị.                                                                                                                       |

**Bảng 2.6. Kịch bản use case "Mời thành viên vào nhóm"**

| Thành phần       | Nội dung                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tác nhân         | Chủ nhóm hoặc Quản trị nhóm (chính); Người được mời                                                                                                                                                                                                                                                                                                                                             |
| Tiền điều kiện   | Người mời có vai trò owner hoặc admin trong nhóm; nhóm còn chỗ                                                                                                                                                                                                                                                                                                                                  |
| Hậu điều kiện    | Người được mời trở thành thành viên với vai trò đã chọn                                                                                                                                                                                                                                                                                                                                         |
| Kịch bản chính   | 1. Người mời nhập email và chọn vai trò. Quản trị chỉ được chọn vai trò thành viên; chủ nhóm được chọn thành viên hoặc quản trị.<br>2. Hệ thống tạo lời mời, chỉ lưu giá trị băm của mã mời, và gửi email chứa liên kết.<br>3. Người được mời mở liên kết và đăng nhập bằng đúng email được mời.<br>4. Hệ thống hiển thị trang xem trước: tên nhóm, người mời, vai trò. Người được mời bấm chấp nhận.<br>5. Hệ thống tạo bản ghi thành viên và đánh dấu lời mời đã dùng. |
| Luồng thay thế   | 3a. Người được mời chưa có tài khoản: đăng ký bằng đúng email được mời, xác thực email, rồi quay lại liên kết.                                                                                                                                                                                                                                                                                  |
| Luồng ngoại lệ   | 1a. Quản trị chọn vai trò quản trị: hệ thống từ chối (403).<br>4a. Lời mời hết hạn hoặc đã bị thu hồi: báo lỗi, không cho chấp nhận.<br>4b. Đăng nhập bằng email khác email được mời: từ chối chấp nhận.<br>5a. Người được mời đã là thành viên: hệ thống báo thành công, không thêm bản ghi trùng và giữ nguyên lời mời.                                                                     |

**Bảng 2.7. Kịch bản use case "Đăng nhập"**

| Thành phần       | Nội dung                                                                                                                                                                                                                                       |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tác nhân         | Khách                                                                                                                                                                                                                                          |
| Tiền điều kiện   | Đã có tài khoản email đã xác thực, hoặc có tài khoản Google                                                                                                                                                                                    |
| Hậu điều kiện    | Khách trở thành Người dùng với một phiên đăng nhập: token truy cập 15 phút và refresh token                                                                                                                                                    |
| Kịch bản chính   | 1. Khách nhập email và mật khẩu.<br>2. Hệ thống kiểm tra mật khẩu với giá trị băm đã lưu.<br>3. Hệ thống cấp token truy cập và refresh token, rồi chuyển người dùng tới trang dịch.                                                            |
| Luồng thay thế   | 1a. Khách chọn đăng nhập bằng Google: hệ thống xác minh mã định danh Google. Nếu tài khoản Google này đã liên kết, hoặc email trùng một tài khoản chưa có mật khẩu, hệ thống đăng nhập vào tài khoản đó; nếu email chưa có tài khoản, hệ thống tạo tài khoản mới không mật khẩu. Tiếp tục từ bước 3. |
| Luồng ngoại lệ   | 1b. Email Google trùng một tài khoản đã đặt mật khẩu: hệ thống từ chối liên kết tự động (409), để người chiếm được hộp thư không chiếm luôn tài khoản.<br>1c. Google báo email chưa xác thực: hệ thống từ chối (401).<br>2a. Sai email hoặc mật khẩu: hệ thống trả một lỗi chung, không tiết lộ email có tồn tại hay không.<br>2b. Gửi quá 10 yêu cầu đăng nhập trong một phút: hệ thống từ chối tạm thời (429). |

**Bảng 2.8. Kịch bản use case "Dịch cuộc gọi qua tiện ích Chrome"**

| Thành phần       | Nội dung                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tác nhân         | Người dùng (chính); Dịch vụ AI đám mây                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Tiền điều kiện   | Đã cài tiện ích; đang ở trong một cuộc gọi trên Google Meet, Zoom bản web hoặc Facebook; tài khoản còn credit                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Hậu điều kiện    | Người dùng đọc và nghe được lời của những người khác trong cuộc gọi bằng ngôn ngữ của mình                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Kịch bản chính   | 1. Người dùng mở tiện ích và đăng nhập. Tiện ích mở trang web Chatofy; nếu web đã đăng nhập, tiện ích nhận phiên đăng nhập riêng mà không cần nhập mật khẩu.<br>2. Người dùng chọn ngôn ngữ của cuộc gọi và ngôn ngữ của mình, rồi bấm bắt đầu trên tab cuộc gọi.<br>3. Tiện ích thu âm thanh của tab, chia thành từng lượt và gửi lên hệ thống như ở trang dịch.<br>4. Một lớp phụ đề nổi trên trang cuộc gọi hiện văn bản gốc và bản dịch của từng lượt. Nếu người dùng bật đọc bản dịch, tiếng gốc của cuộc gọi được giảm nhỏ trong lúc phát bản dịch.<br>5. Người dùng bấm dừng. Tiện ích ngừng thu âm và giải phóng credit giữ chỗ. |
| Luồng thay thế   | 2a. Người dùng bật chiều ngược lại: tiện ích dịch cả lời của người dùng từ micro và phát giọng dịch vào cuộc gọi, để những người khác nghe bằng ngôn ngữ của họ.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Luồng ngoại lệ   | 1a. Mã đăng nhập hết hạn (quá 60 giây) hoặc chuỗi bí mật không khớp: hệ thống từ chối, tiện ích yêu cầu đăng nhập lại.<br>3a. Chiều dịch âm thanh cuộc gọi bị lỗi: tiện ích dừng cả phiên thu, không để biểu tượng ghi âm sáng khi không còn dịch gì.<br>3b. Chiều dịch lời của người dùng bị lỗi: chiều dịch cuộc gọi vẫn tiếp tục.<br>3c. Hết credit: tiện ích không mở lượt mới và hiện liên kết nạp thêm trên web.                                                                                                                                                     |

**Bảng 2.9. Kịch bản use case "Mua credit"**

| Thành phần       | Nội dung                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tác nhân         | Người dùng (chính); Cổng thanh toán                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Tiền điều kiện   | Đã đăng nhập; tài khoản nằm trong danh sách được phép thanh toán (mục 2.6)                                                                                                                                                                                                                                                                                                                                                                                 |
| Hậu điều kiện    | Số dư credit tăng đúng theo gói đã trả tiền, đúng một lần                                                                                                                                                                                                                                                                                                                                                                                                  |
| Kịch bản chính   | 1. Người dùng mở phần thanh toán, chọn gói và chọn chuyển khoản VietQR.<br>2. Hệ thống tạo đơn hàng có mã riêng và hiển thị mã QR kèm số tiền.<br>3. Người dùng quét mã bằng ứng dụng ngân hàng và chuyển khoản.<br>4. SePay gửi thông báo giao dịch tới hệ thống. Hệ thống kiểm chữ ký, khớp mã đơn và số tiền, rồi cộng credit.<br>5. Màn hình thanh toán hiện số dư mới.                                                                       |
| Luồng thay thế   | 1a. Người dùng chọn thanh toán thẻ: hệ thống chuyển tới trang thanh toán của Polar; Polar gửi thông báo khi đơn đã trả, hệ thống cộng credit như bước 4.                                                                                                                                                                                                                                                                                                    |
| Luồng ngoại lệ   | 1b. Tài khoản không được phép thanh toán: nút mua bị tắt kèm giải thích; gọi trực tiếp API nhận lỗi 403.<br>4a. Chữ ký sai: hệ thống từ chối và không ghi gì.<br>4b. Sai số tiền hoặc mã không khớp đơn nào: không cộng credit, giao dịch chuyển sang chờ chủ hệ thống xem xét.<br>4c. Cổng thanh toán gửi lại cùng một thông báo: hệ thống nhận ra giao dịch đã xử lý và không cộng lần thứ hai.<br>4d. Chuyển khoản tới sau khi đơn hết hạn 30 phút: vẫn cộng credit và ghi nhận độ trễ. |

## 2.4 Thiết kế kiến trúc

### 2.4.1 Kiến trúc tổng thể

![Hình 2.5. Kiến trúc tổng thể của hệ thống Chatofy](hinh/hinh-2-5-kien-truc-tong-the.png)

Hình 2.5 thể hiện các thành phần của hệ thống và kết nối giữa chúng. Hệ thống tổ chức dạng monorepo (Turborepo +
pnpm) với ba nhóm thư mục:

- **`apps/`** gồm bốn ứng dụng: `api` (NestJS, REST và WebSocket), `web` (Next.js), `extension` (tiện ích
  Chrome Manifest V3) và `mobile` (React Native với Expo).
- **`packages/`** gồm các thư viện dùng chung: `types` (hợp đồng zod), `api-client`, `ai-providers` (giao
  diện nhà cung cấp AI), `realtime-client` (thu âm, chính sách phân lượt, phát âm thanh theo thứ tự, client
  WebSocket, hiệu ứng chữ hiện dần), `i18n` (chuỗi giao diện tiếng Việt, tiếng Anh và tiếng Trung), `ui` (design
  token và bộ component) và `config`.
- **`services/`** gồm hai sidecar Python: `local-stt` (nhận dạng, nhận diện ngôn ngữ, speaker embedding,
  khôi phục dấu câu) và `local-tts` (tổng hợp tiếng nói).

Dữ liệu lưu trong PostgreSQL (qua Prisma ORM). Redis lưu refresh token. Ảnh đại diện và bản ghi âm hội thoại
lưu trên Cloudflare R2. Media cuộc họp đi qua Cloudflare Realtime SFU. Dịch máy và tóm tắt gọi dịch vụ đám
mây; thanh toán qua Polar và SePay. Đăng nhập Google được API xác minh bằng ID token với Google, và email xác thực,
đặt lại mật khẩu, lời mời nhóm được gửi qua một máy chủ SMTP. Chương 1 (mục 1.4.3) đã so sánh SFU với hai kiến trúc
họp video còn lại là lưới và MCU; chương này chỉ trình bày cách SFU được tích hợp.

### 2.4.2 Nguyên tắc thiết kế

1. **Thiết kế theo giao diện.** Mọi phụ thuộc bên ngoài nằm sau một giao diện: `SttProvider`,
   `TranslationProvider`, `TtsProvider`, `SpeakerEmbeddingProvider`, `DisplayRestorer`,
   `SummarizationProvider`, `AuthAdapter`. Đổi nhà cung cấp chỉ cần thêm một lớp cài đặt và đăng ký.
2. **Hợp đồng kiểu dữ liệu duy nhất.** Mỗi endpoint và mỗi sự kiện WebSocket có một schema zod trong
   `@chatofy/types`. Kiểu TypeScript được suy ra từ schema; API kiểm tra đầu vào bằng schema, client kiểm tra
   đầu ra bằng cùng schema. Một thay đổi hợp đồng làm lỗi biên dịch ở mọi nơi dùng nó.
3. **Phong bì phản hồi thống nhất.** Mọi phản hồi HTTP có dạng `{ success, data | error, meta: { requestId,
timestamp } }`, dùng mã trạng thái HTTP thật (không trả 200 kèm `success: false`).
4. **Registry ngôn ngữ.** Danh sách ngôn ngữ nằm ở một chỗ (`packages/types/src/domain/languages.ts`); mọi
   cặp ngôn ngữ được suy ra từ danh sách này.
5. **Dùng chung mã qua package**, không sao chép giữa web, extension và mobile.

### 2.4.3 Tổ chức module của API

**Bảng 2.10. Các module của API NestJS**

| Module                               | Trách nhiệm                                                                               | Phụ thuộc trực tiếp                                    |
| ------------------------------------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `auth`, `users`, `mail`              | Đăng ký, xác thực email, đăng nhập (email, Google, tiện ích qua mã dùng một lần), token, ảnh đại diện, gửi email | `redis`, `storage`                    |
| `translate`                          | `POST /translate`, cổng WebSocket `/ws/translate`, phiên dịch, phân lượt, nhà cung cấp AI | `auth`, `credits`, `usage`                             |
| `conversations`                      | Lưu, liệt kê, tìm kiếm, xoá hội thoại và bản ghi âm                                       | `auth`, `storage`, `summarization`, `usage`            |
| `minutes`, `summarization`           | Sinh biên bản bằng mô hình ngôn ngữ lớn                                                   | `auth`, `conversations`, `credits`, `usage`            |
| `translation-contexts`, `glossaries` | Ngữ cảnh dịch và bảng thuật ngữ (cá nhân và nhóm)                                         | `auth`, `teams`                                        |
| `conference`                         | Phòng họp, cổng `/ws/conference`, điều khiển SFU, chat, biên bản họp                      | `auth`, `credits`, `minutes`, `translate`, `usage`     |
| `teams`                              | Nhóm, thành viên, vai trò, lời mời                                                        | `auth`                                                 |
| `credits`, `usage`                   | Sổ cái credit, đo lượng sử dụng, thanh toán, webhook                                      | —                                                      |
| `preferences`                        | Tuỳ chọn tài khoản dùng chung mọi client                                                  | `auth`                                                 |
| `storage`, `redis`, `health`, `meta` | Hạ tầng: R2, Redis, kiểm tra sức khoẻ                                                     | —                                                      |

Bảng 2.10 liệt kê các module của API. Cột cuối lấy từ danh sách `imports` của từng module NestJS. Các phụ thuộc chỉ đi một chiều, từ chức năng xuống
hạ tầng, và không có vòng: `conference` dùng `translate` và `minutes`, nhưng không module nào dùng ngược lại
`conference`. Có một chỗ thiếu phụ thuộc là cố ý: `translate` không phụ thuộc vào `translation-contexts` hay
`glossaries`. Client đọc ngữ cảnh dịch và thuật ngữ qua REST rồi gửi các gợi ý cần dùng kèm `client.session.start`,
nên luồng dịch thời gian thực không phải truy vấn thư viện ở mỗi lượt, và quyền đọc thư viện chỉ được kiểm tra ở
một chỗ.

### 2.4.4 Luồng dữ liệu một lượt dịch

Giao thức phân biệt hai cấp. **Kết nối** WebSocket tới `/ws/translate` sống suốt một cuộc hội thoại, và credit
được giữ chỗ theo kết nối. Mỗi **lượt nói** là một "session" trên giao thức: `client.session.start` mở một lượt,
`client.session.end` đóng lượt đó, và mã `sessionId` mà máy chủ cấp chính là mã của lượt. Tên gọi "session" được
giữ trong giao thức vì lý do lịch sử; trong báo cáo, "phiên" theo nghĩa giao thức luôn là một lượt. Một lượt dịch
gồm các bước:

1. **Mở lượt.** `client.session.start` mang cặp ngôn ngữ, chế độ và giọng đọc. API kiểm tra credit và giới hạn
   lượt đồng thời, quyết định chế độ thực tế (`declared`, `two-way` hoặc `detect`) và trả `server.session.ready`
   kèm mã lượt.
2. **Truyền âm thanh.** Trình duyệt chỉ gửi khung PCM16 khi có tiếng nói (cổng giọng nói phía client). API
   đọc lại tối đa 9 giây âm thanh gần nhất mỗi 300 ms để sinh văn bản tạm, và dịch phần văn bản đã ổn định
   sau mỗi 15 ký tự mới.
3. **Dịch suy đoán.** Khi im lặng ngắn, client gửi `client.turn.speculate`; API bắt đầu nhận dạng và dịch phần
   đã có.
4. **Chốt lượt.** `client.session.end` làm API chạy nhận dạng cuối, nhận diện ngôn ngữ, gán người nói, dùng lại
   bản dịch suy đoán nếu không có âm thanh mới, rồi gửi văn bản cuối, bản dịch và âm thanh dạng stream. Lượt khép
   lại bằng `server.session.ended` kèm lý do (hoàn tất, lỗi, hoặc bộ tổng hợp bận).
5. **Hậu biên tập.** Bản dịch được gửi cho bước hậu biên tập chạy nền, kèm ngữ cảnh các lượt trước; nếu bản
   sửa khác bản nháp, API gửi `server.translation.polished`.
6. **Lưu hội thoại.** Khi người dùng kết thúc, client gửi toàn bộ hội thoại một lần qua
   `PUT /conversations/:id`, rồi tải bản ghi âm lên. Mã hội thoại do client sinh (`clientId`), nên gửi lại sau
   khi mất mạng không tạo bản trùng.

Bản dịch tạm giữa câu chỉ hiển thị chữ, không bao giờ được đọc thành tiếng, vì một phỏng đoán trên màn hình
có thể thay thế lặng lẽ còn một phỏng đoán đã đọc ra thì không rút lại được.

### 2.4.5 Luồng media và dịch trong họp video

![Hình 2.6. Luồng media và dịch trong họp video](hinh/hinh-2-6-luong-hop-video.png)

Như Hình 2.6, API giữ khoá bí mật của Cloudflare và điều khiển SFU qua HTTPS: mỗi người tham gia có hai phiên SFU, một để
phát và một để nhận. Client (trình duyệt hoặc ứng dụng di động) chỉ nói chuyện với API qua `/ws/conference` và
với SFU qua WebRTC. Việc dịch không đi qua SFU: client của người nói mở thêm một "nhánh dịch" dùng chính luồng
`/ws/translate`, rồi gửi kết quả qua `conference.translation.broadcast`; API chuyển tới từng người nghe đúng ngôn
ngữ của họ.

## 2.5 Biểu đồ tuần tự và biểu đồ trạng thái

![Hình 2.7. Biểu đồ tuần tự một lượt dịch streaming](hinh/hinh-2-7-tuan-tu-luot-dich.png)

Hình 2.7 chia một lượt dịch thành ba giai đoạn, sau bước mở lượt. Khi mở lượt, API hỏi sổ cái credit và bộ đếm lượt
đồng thời; nếu một trong hai từ chối, lượt kết thúc ngay với mã lỗi. Trong lúc người dùng nói, mỗi khung âm thanh được gửi lên API; cứ
300 ms API nhờ local-stt đọc lại tối đa 9 giây gần nhất và trả văn bản tạm, đồng thời dịch phần văn bản đã ổn định
và trả bản dịch tạm chỉ dưới dạng chữ. Khi có im lặng ngắn, trình duyệt gửi `client.turn.speculate` để API dịch
trước phần đã có. Khi lượt kết thúc, API chạy nhận dạng cuối, nhận diện ngôn ngữ và tính vector giọng; nếu không có
âm thanh mới sau mốc suy đoán, bản dịch suy đoán được dùng lại, nếu có thì dịch lại. Sau đó bản dịch được tổng hợp
thành giọng nói và gửi về dạng luồng. Cuối cùng, bước hậu biên tập chạy nền và chỉ gửi
`server.translation.polished` khi bản sửa khác bản nháp.

![Hình 2.8. Biểu đồ tuần tự tham gia phòng họp](hinh/hinh-2-8-tuan-tu-tham-gia-hop.png)

Hình 2.8 cho thấy API đứng giữa client và SFU trong mọi bước đàm phán. Sau `conference.join`, API ghi người tham
gia vào cơ sở dữ liệu rồi chuyển tiếp hai lượt đàm phán SDP tới Cloudflare qua HTTPS. Phiên phát đẩy audio/video của
người dùng lên. Phiên nhận kéo track của những người khác về, và cần thêm bước `conference.media.renegotiate` để
client trả SDP answer. Sau khi đàm phán xong, media đi trực tiếp giữa client và SFU qua WebRTC, còn phụ đề và giọng dịch vẫn đi qua `/ws/conference`. Khi người dùng rời phòng, API cập
nhật thời điểm rời (`leftAt`).

Hình cũng có các nhánh lỗi. Phòng không tồn tại hoặc đã kết thúc thì `conference.join` bị từ chối với mã
`room_not_found` hoặc `room_ended`. SFU lỗi hoặc quá hạn thì yêu cầu phát nhận mã `sfu_unavailable`. Cùng một tài
khoản vào phòng lần nữa (ví dụ mở thêm trên điện thoại) thì socket cũ bị đóng với mã 4000. Khi chủ phòng kết thúc
họp, mọi socket nhận `conference.ended` rồi bị đóng với mã 4001, và client không được kết nối lại. Client ở đây là
trình duyệt hoặc ứng dụng di động, vì cả hai nói cùng giao thức.

![Hình 2.9. Biểu đồ tuần tự làm mới token](hinh/hinh-2-9-tuan-tu-lam-moi-token.png)

Hình 2.9 mô tả cơ chế refresh token xoay vòng: mỗi refresh token chỉ dùng được một lần. Khi một token đã dùng
bị gửi lại (dấu hiệu bị đánh cắp), toàn bộ họ token bị thu hồi và người dùng phải đăng nhập lại.

![Hình 2.10. Biểu đồ trạng thái của một lượt dịch](hinh/hinh-2-10-trang-thai-luot-dich.png)

Biểu đồ tuần tự chỉ cho thấy đường đi thuận lợi. Hình 2.10 bổ sung mọi cách một lượt có thể kết thúc, theo vòng đời
mà API cài đặt:

- **Chờ cấp phép.** Lượt vừa mở bị từ chối nếu tài khoản hết credit (`credits_exhausted`), không kiểm tra được
  credit (`credits_unavailable`) hoặc máy chủ đã chạy đủ 6 lượt (`too_many_turns`).
- **Đang nghe.** Lượt nhận khung âm thanh và đẩy văn bản tạm, bản dịch tạm về client. Một khoảng im lặng ngắn
  đưa lượt sang **Đang suy đoán**, nơi API dịch trước phần đã có. Nếu người nói tiếp tục, bản suy đoán bị bỏ và
  lượt quay lại Đang nghe; một lượt suy đoán tối đa bốn lần.
- **Đang chốt.** Khi nhận `client.session.end`, API nhận dạng lần cuối, nhận diện ngôn ngữ và gán người nói. Bản
  suy đoán chỉ được dùng lại nếu không có âm thanh mới sau mốc suy đoán.
- **Đang phát.** Văn bản cuối và bản dịch được gửi trước, rồi âm thanh được stream theo từng khung.
- **Kết thúc.** Lượt khép lại với một trong các lý do: hoàn tất; lỗi ở một khâu xử lý; bộ tổng hợp tiếng Việt bận
  quá 15 giây (lượt có chữ nhưng không có tiếng); hoặc client rời đi giữa chừng (lượt bị huỷ, bộ tổng hợp được giải
  phóng cho lượt sau).

Hậu biên tập không nằm trong vòng đời này. Nó chạy nền, bắt đầu sau khi văn bản cuối đã gửi, và không làm chậm âm
thanh hay lượt kế tiếp. Mọi cách nó có thể thất bại (hết hạn mức, quá thời gian, client đã rời) đều kết thúc như
nhau: bản nháp được giữ nguyên, và lượt không nhận lỗi nào. Khi kết nối rớt, những lượt chưa được trả lời được mở lại với
cùng mã lượt sau khi client nối lại, và chỉ được gửi lại một lần.

## 2.6 Thiết kế cơ sở dữ liệu

Cơ sở dữ liệu PostgreSQL gồm 27 bảng, chia thành bảy nhóm: tài khoản (2 bảng), hội thoại và biên bản (4),
ngữ cảnh dịch và thuật ngữ (4), nhóm (3), họp video (6), credit và thanh toán (7), giám sát chi phí (1). Hình 2.11
và Hình 2.12 thể hiện các bảng nghiệp vụ chính; các bảng thanh toán được mô tả ngắn trong Bảng 2.15.

Hai quyết định thiết kế cần giải thích trước khi đọc lược đồ:

- **Dữ liệu cá nhân không có khoá ngoại tới `User`.** Các cột `ownerId` của `Conversation`, `Conference`,
  `TranslationContext` và `Glossary` là cột thường (`TeamMember.userId` và
  `ConferenceParticipant.userId` cũng vậy). Trong Hình 2.11 và Hình 2.12, các liên kết này được vẽ bằng nét đứt để
  phân biệt với khoá ngoại thật (nét liền). Lựa chọn này có chủ ý. Mọi truy vấn lịch sử đều lọc theo `ownerId` lấy từ token đã xác thực,
  không bao giờ theo mã do client gửi, nên một người không đọc được dữ liệu của người khác (chống lỗi IDOR) dù không
  có phép nối nào tới bảng tài khoản. Bảng định danh và bảng lịch sử vì thế tách rời: có thể dọn lịch sử mà không
  đụng tới schema tài khoản. Cái giá là cơ sở dữ liệu không tự xoá dữ liệu theo tài khoản; việc đó thuộc về tầng
  ứng dụng. Hệ thống hiện chưa có chức năng xoá tài khoản. Ngược lại, quan hệ giữa các bảng nghiệp vụ với nhau
  (lượt nói thuộc hội thoại, thành viên thuộc nhóm) đều là khoá ngoại có xoá theo (_cascade_).
- **Bản dịch của một lượt lưu dạng JSON.** `ConversationTurn.translations` ánh xạ mã ngôn ngữ sang bản dịch. Số
  ngôn ngữ đích thay đổi theo lượt (một với hội thoại thường, nhiều với hội thoại nhiều ngôn ngữ), bản dịch luôn
  được đọc cùng lượt, và không truy vấn nào lọc theo nội dung bản dịch. Tìm kiếm đi qua cột `searchText`, nơi
  văn bản gốc và mọi bản dịch đã được bỏ dấu, chuyển chữ thường và đánh chỉ mục trigram. Tách bản dịch thành bảng
  riêng sẽ thêm một phép nối cho mỗi lần đọc lịch sử mà không phục vụ truy vấn nào.

![Hình 2.11. Lược đồ dữ liệu: tài khoản, hội thoại, ngữ cảnh dịch và nhóm](hinh/hinh-2-11-erd-hoi-thoai.png)

![Hình 2.12. Lược đồ dữ liệu: họp video](hinh/hinh-2-12-erd-hop-video.png)

Bảng 2.11–2.14 mô tả chi tiết các bảng nghiệp vụ chính; Bảng 2.15 tóm tắt các bảng còn lại.

**Bảng 2.11. Bảng `User` (người dùng)**

| Trường               | Kiểu              | Mô tả                                               |
| -------------------- | ----------------- | --------------------------------------------------- |
| id                   | String (cuid)     | Khoá chính                                          |
| email                | String, duy nhất  | Email đăng nhập                                     |
| name                 | String?           | Tên hiển thị                                        |
| passwordHash         | String?           | Mật khẩu đã băm; rỗng với tài khoản chỉ dùng Google |
| googleSub            | String?, duy nhất | Định danh tài khoản Google đã liên kết              |
| passwordChangedAt    | DateTime?         | Thời điểm đổi mật khẩu, dùng để vô hiệu token cũ    |
| locale               | String            | Ngôn ngữ giao diện (mặc định `en`)                  |
| avatarKey            | String?           | Khoá ảnh đại diện trên R2                           |
| createdAt, updatedAt | DateTime          | Thời điểm tạo, cập nhật                             |

**Bảng 2.12. Bảng `Conversation` (hội thoại)**

| Trường                         | Kiểu     | Mô tả                                                   |
| ------------------------------ | -------- | ------------------------------------------------------- |
| id                             | String   | Khoá chính                                              |
| ownerId                        | String   | Người dùng sở hữu                                       |
| clientId                       | String   | Mã do client sinh, giúp lưu lặp lại không tạo bản trùng |
| languages                      | String[] | Các ngôn ngữ có trong hội thoại                         |
| startedAt, endedAt             | DateTime | Thời điểm bắt đầu, kết thúc                             |
| pausedMs                       | Int      | Tổng thời gian tạm dừng                                 |
| title, searchTitle             | String?  | Tiêu đề và tiêu đề đã chuẩn hoá để tìm kiếm             |
| mode                           | String?  | Chế độ: một chiều, hai chiều, tự nhận diện              |
| audioKey                       | String?  | Khoá bản ghi âm trên R2                                 |
| audioOffsetMs, audioDurationMs | Int?     | Vị trí căn chỉnh và độ dài bản ghi âm                   |

**Bảng 2.13. Bảng `ConversationTurn` (lượt nói)**

| Trường                    | Kiểu     | Mô tả                                              |
| ------------------------- | -------- | -------------------------------------------------- |
| id                        | String   | Khoá chính                                         |
| conversationId            | String   | Khoá ngoại tới `Conversation` (xoá theo)           |
| position                  | Int      | Thứ tự lượt                                        |
| speakerRole, speakerLabel | String   | Vai trò và nhãn người nói                          |
| sourceText                | String   | Văn bản nhận dạng gốc                              |
| displayText               | String?  | Văn bản hiển thị (đã thêm dấu câu, chữ số)         |
| sourceLanguages           | String[] | Ngôn ngữ của lượt                                  |
| translations              | Json     | Bản dịch theo từng ngôn ngữ đích                   |
| searchText                | String?  | Văn bản đã chuẩn hoá để tìm kiếm (chỉ mục trigram) |
| offsetMs                  | Int?     | Vị trí của lượt trong bản ghi âm                   |

**Bảng 2.14. Các bảng của họp video**

| Bảng                  | Trường chính (kiểu)                                                                                                                            | Mô tả                                                    |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Conference            | id (String), ownerId (String), title (String?), status (String), startedAt, endedAt (DateTime?)                                                | Phòng họp và trạng thái (mặc định `waiting` khi mới tạo) |
| ConferenceParticipant | id, conferenceId, userId (String), displayName (String?), sourceLanguage (String), status (String), joinedAt (DateTime), leftAt (DateTime?)    | Người tham gia và ngôn ngữ nói (mặc định `joined`)       |
| ConferenceTurn        | id, conferenceId, participantId (String), sourceLanguage (String), sourceText (String), translations (Json?)                                   | Lượt nói trong họp và bản dịch                           |
| ConferenceMessage     | id, conferenceId, participantId (String), text (String), sourceLanguage (String)                                                               | Tin nhắn chat, lưu bằng ngôn ngữ gốc                      |
| ConferenceMinutes     | id, conferenceId (String), status (String), summary (String), keyPoints, decisions (String[]), generatedAt (DateTime?)                         | Biên bản họp                                             |

**Bảng 2.15. Các bảng còn lại**

| Nhóm               | Bảng                                                                                  | Mô tả                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Biên bản           | MeetingMinutes, MinutesActionItem, ConferenceMinutesActionItem                        | Biên bản và việc cần làm                                                                                           |
| Ngữ cảnh dịch      | TranslationContext, GlossaryTerm, Glossary, GlossaryItem                              | Ngữ cảnh dịch, bảng thuật ngữ (cá nhân hoặc của nhóm qua `teamId`)                                                 |
| Nhóm               | Team, TeamMember, TeamInvite                                                          | Nhóm, thành viên với vai trò, lời mời (lưu băm của mã mời)                                                         |
| Tuỳ chọn           | UserPreferences                                                                       | Một tài liệu JSON tuỳ chọn cho mỗi tài khoản                                                                       |
| Credit, thanh toán | Plan, CreditGrant, CreditLease, CreditEntry, Subscription, PaymentOrder, WebhookEvent | Gói, khoản cấp credit, giữ chỗ khi phiên đang chạy, sổ cái bút toán, thuê bao, đơn hàng, chống xử lý trùng webhook |
| Giám sát chi phí   | LlmCallRecord                                                                         | Mỗi lần gọi mô hình ngôn ngữ lớn: mô hình, độ trễ, số token                                                        |

Thiết kế credit dùng mô hình sổ cái: mỗi thay đổi số dư là một bút toán `CreditEntry` có khoá chống trùng
(`idempotencyKey`). Khi một phiên dịch bắt đầu, hệ thống giữ chỗ một lượng credit (`CreditLease`), trừ dần theo
giây được chấp nhận, và trả lại phần chưa dùng khi phiên kết thúc.

Luồng thanh toán đã được xây dựng đầy đủ nhưng chỉ mở cho các tài khoản trong một danh sách cho phép do chủ hệ thống
cấu hình. Lý do là giấy phép của mô hình nhận dạng tiếng Việt chỉ cho phép dùng phi thương mại (mục 3.2.1). Danh
sách được kiểm tra hai lần: khi tạo đơn hàng và khi cộng credit, nên một liên kết thanh toán tạo ngoài API cũng
không cộng credit cho ai.

## 2.7 Thiết kế giao diện lập trình

### 2.7.1 REST API

**Bảng 2.16. Các nhóm endpoint REST chính**

| Nhóm                | Endpoint                                                                                                                                      | Mô tả                                                               | Quyền truy cập |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ---------------- |
| Xác thực            | `POST /auth/register`, `/verify-email`, `/login`, `/google`, `/refresh`, `/revoke`, `/forgot-password`, `/reset-password`, `/change-password` | Vòng đời tài khoản và phiên                                         | Công khai; đổi mật khẩu cần token |
| Đăng nhập tiện ích  | `POST /auth/extension/code`, `POST /auth/extension/token`                                                                                     | Cấp mã dùng một lần và đổi mã lấy phiên cho tiện ích                | `/code` cần token của web; `/token` công khai |
| Hồ sơ               | `GET/PATCH /auth/me`, `PUT/DELETE /auth/me/avatar`, `GET/PATCH/DELETE /me/preferences`                                                        | Hồ sơ, ảnh đại diện, tuỳ chọn                                       | Cần token |
| Dịch                | `POST /translate`, `GET /translate/voices`, `POST /translate/voices/preview`                                                                  | Dịch một lượt qua REST (dùng làm đối chứng đo đạc); danh sách giọng; nghe thử giọng | Cần token |
| Hội thoại           | `GET /conversations`, `GET/PUT/PATCH/DELETE /conversations/:id`, `PUT/GET /conversations/:id/audio`                                           | Lịch sử, tìm kiếm, bản ghi âm                                       | Cần token, chỉ chủ sở hữu |
| Biên bản            | `POST/GET /conversations/:id/minutes`, `POST/GET /conference/:id/minutes`                                                                     | Sinh và đọc biên bản                                                | Cần token, chỉ chủ sở hữu |
| Ngữ cảnh, thuật ngữ | `/translation-contexts`, `/glossaries`, `/teams/:teamId/translation-contexts`, `/teams/:teamId/glossaries`                                    | Thư viện cá nhân và của nhóm                                        | Cần token; tài nguyên nhóm theo vai trò |
| Họp                 | `POST/GET /conference`, `GET/DELETE /conference/:id`                                                                                          | Tạo, xem, kết thúc phòng họp                                             | Cần token; kết thúc chỉ chủ phòng |
| Nhóm                | `/teams`, `/teams/:teamId/members`, `/teams/:teamId/invites`, `POST /team-invites/preview`, `/accept`                                         | Nhóm, thành viên, lời mời                                           | Cần token, theo vai trò |
| Credit              | `GET /billing/plans`, `/me`, `/usage`, `POST /billing/checkout`, `POST /billing/webhooks/polar`, `/sepay`                                     | Số dư, mua gói, webhook                                             | `/plans` công khai; webhook kiểm chữ ký; còn lại cần token |

Bảng 2.16 liệt kê các nhóm endpoint chính. Xác thực được bật mặc định: bộ bảo vệ JWT đăng ký toàn cục cho mọi route, và một route chỉ mở cho người chưa đăng
nhập khi được đánh dấu công khai một cách tường minh. Các route công khai gồm nhóm đăng ký, xác thực email, đăng
nhập, làm mới và thu hồi token, quên và đặt lại mật khẩu, đổi mã của tiện ích lấy phiên, danh sách gói credit,
hai webhook thanh toán (được bảo vệ bằng chữ ký thay cho token) và kiểm tra sức khoẻ. Mọi route khác yêu cầu
token, và danh tính người gọi luôn lấy từ token, không bao giờ từ tham số đường dẫn hay thân yêu cầu.

Khi không chạy ở môi trường production, API tự sinh tài liệu OpenAPI tại `/docs` từ các schema zod.

### 2.7.2 Sự kiện WebSocket

**Bảng 2.17. Sự kiện WebSocket chính**

| Kênh             | Chiều           | Sự kiện                                                    | Ý nghĩa                                                |
| ---------------- | --------------- | ---------------------------------------------------------- | ------------------------------------------------------ |
| `/ws/translate`  | Client → Server | `client.session.start`                                     | Mở một lượt với cặp ngôn ngữ, chế độ và giọng đọc      |
|                  |                 | `client.audio.frame`                                       | Khung âm thanh PCM16 có số thứ tự                      |
|                  |                 | `client.turn.speculate`                                    | Báo im lặng ngắn, bắt đầu dịch suy đoán                |
|                  |                 | `client.session.end`                                       | Đóng lượt, yêu cầu chốt và dịch                        |
|                  | Server → Client | `server.session.ready`                                     | Lượt được chấp nhận: mã lượt, chế độ thực tế           |
|                  |                 | `server.transcript.partial` / `.delta` / `.final` / `.display` | Văn bản tạm (`.delta` tách phần đã ổn định và chưa ổn định), văn bản cuối, văn bản hiển thị |
|                  |                 | `server.translation.delta` / `.partial` / `.polished`      | Bản dịch từng phần, bản dịch tạm, bản sau hậu biên tập |
|                  |                 | `server.audio.frame`                                       | Âm thanh bản dịch                                      |
|                  |                 | `server.session.ended`                                     | Lượt khép lại, kèm lý do                               |
|                  |                 | `server.error`                                             | Lỗi có mã ổn định                                      |
| `/ws/conference` | Client → Server | `conference.join` / `.leave`                               | Vào, rời phòng                                         |
|                  |                 | `conference.media.publish` / `.subscribe` / `.renegotiate` | Đàm phán WebRTC qua API                                |
|                  |                 | `conference.participant.mute` / `.video`                   | Bật, tắt micro và camera                               |
|                  |                 | `conference.chat`                                          | Gửi tin nhắn                                           |
|                  |                 | `conference.translation.broadcast`                         | Gửi phụ đề, bản dịch và giọng dịch của nhánh dịch      |
|                  | Server → Client | `conference.media.published`                               | Track của một người đã lên SFU; người nhận xin kéo về  |
|                  |                 | `conference.peer.joined` / `.peer.left`                    | Có người vào hoặc rời phòng                            |
|                  |                 | `conference.participant.state`                             | Trạng thái micro, camera của một người                 |
|                  |                 | `conference.chat.message`                                  | Tin nhắn đã dịch sang ngôn ngữ của người nhận          |
|                  |                 | `conference.translation.subtitle` / `.revised`             | Phụ đề của một lượt nói; bản sửa sau hậu biên tập      |
|                  |                 | `conference.translation.audio`                             | Giọng dịch, chỉ gửi cho người nghe đúng ngôn ngữ       |
|                  |                 | `conference.ended`                                         | Chủ phòng kết thúc cuộc họp                            |

Bảng 2.17 liệt kê các sự kiện chính của hai kênh. Một yêu cầu gửi vào `/ws/conference` chỉ được tin ở nội dung, không được tin ở danh tính. Trước khi chuyển tiếp hoặc
lưu, API ghi đè mọi trường định danh người nói bằng giá trị của chính socket đã gửi, nên một client không thể mạo
danh người khác trong phòng.

Mọi mã lỗi mà `server.error` có thể mang được liệt kê trong `@chatofy/types`, nên một mã chưa khai báo sẽ làm API
lỗi biên dịch. Mỗi client tự diễn đạt lỗi từ mã và chi tiết đi kèm bằng ngôn ngữ giao diện của người dùng, ví dụ
`turn_failed` với chi tiết `no_speech` khi một lượt không nghe thấy tiếng nói. Câu tiếng Anh của máy chủ chỉ còn dùng
cho nhật ký.

## 2.8 Thiết kế bảo mật

- **Mật khẩu** được băm bằng Argon2. `POST /auth/register` không tạo tài khoản ngay: mật khẩu đã băm, email và
  tên được đóng gói vào một token ký có hạn 24 giờ và gửi qua email; tài khoản chỉ được tạo khi người dùng bấm
  liên kết. Endpoint đăng ký trả cùng một phản hồi 202 cho mọi email, nên không thể dò xem email nào đã đăng ký.
- **Lời mời nhóm** gắn với địa chỉ email được mời, chỉ dùng một lần, và chỉ lưu giá trị băm của mã mời.
- **Token truy cập** là JWT ký HS256, hiệu lực 15 phút.
- **Refresh token** là chuỗi ngẫu nhiên 256 bit, chỉ lưu giá trị băm SHA-256 trong Redis. Mỗi token dùng một
  lần; việc kiểm tra, vô hiệu và cấp mới chạy trong một script Lua nguyên tử. Một token đã dùng chưa quá 10 giây
  vẫn được chấp nhận để xử lý các yêu cầu làm mới đồng thời từ cùng một màn hình. Họ token có hạn tuyệt đối 30
  ngày.
- **Tiện ích Chrome đăng nhập qua web** theo PKCE (S256), không bao giờ nhận mật khẩu. Tiện ích giữ một chuỗi bí
  mật ngẫu nhiên và chỉ gửi giá trị băm của nó sang trang web. Trang web đã đăng nhập xin API một mã dùng một lần gắn
  với giá trị băm đó; mã sống 60 giây và chỉ được lưu dưới dạng băm SHA-256 trong Redis. Trang web chuyển mã cho tiện
  ích qua kênh `externally_connectable`, chỉ mở cho đúng địa chỉ web Chatofy. Tiện ích đổi mã kèm chuỗi bí mật để
  nhận một họ refresh token riêng, nên đăng xuất ở web không làm tiện ích đăng xuất và ngược lại. Kẻ lấy được mã từ
  trang web cũng không dùng được nó nếu thiếu chuỗi bí mật. Mã cấp trước lần đổi mật khẩu gần nhất bị từ chối, và mọi
  lần từ chối đều trả cùng một lỗi 401.
- **Nghe thử giọng** (`POST /translate/voices/preview`) chỉ tổng hợp một câu mẫu do máy chủ quy định, nên người gọi
  không thể gửi văn bản tuỳ ý để tổng hợp miễn phí; endpoint có giới hạn tần suất theo tài khoản.
- **WebSocket** được xác thực trong lúc bắt tay HTTP (`verifyClient`): yêu cầu không hợp lệ bị từ chối với mã 401
  trước khi socket được tạo, nên không có khung nào được xử lý trước khi xác thực xong. Token truy cập đi trong
  header `Sec-WebSocket-Protocol` chứ không nằm trên URL, nên không bị ghi vào nhật ký truy cập hay lịch sử trình
  duyệt.
- **Giới hạn tần suất** theo địa chỉ IP trên các endpoint xác thực: đăng ký 5 yêu cầu mỗi phút, quên mật khẩu 3,
  đăng nhập và đặt lại mật khẩu 10. Vượt mức, API trả 429.
- **Phân quyền theo tài nguyên.** Mọi truy vấn dữ liệu cá nhân lọc theo chủ sở hữu lấy từ token. Với tài nguyên
  của nhóm, API kiểm tra vai trò theo Bảng 2.18. Người ngoài nhóm nhận 404 trên mọi route của nhóm, nên không biết
  nhóm có tồn tại hay không; thành viên thiếu quyền nhận 403. Không vai trò nào nhận được mã người dùng của thành
  viên khác, và thành viên thường không thấy email của đồng đội.
- **Lời nhắc dịch** đặt lời nói của người dùng trong một khối dữ liệu riêng để chống tấn công chèn lệnh (mục
  3.8.4).
- **Khoá dịch vụ** (Cloudflare, dịch máy) chỉ nằm ở API; trình duyệt không bao giờ nhận khoá.
- **Webhook thanh toán** được kiểm chữ ký trên dữ liệu thô (so sánh an toàn về thời gian, cửa sổ ±300 giây) và
  chống xử lý trùng qua bảng `WebhookEvent`. Bản ghi chống trùng và khoản cộng credit nằm trong cùng một giao
  dịch cơ sở dữ liệu, nên nếu cộng credit thất bại thì lần gửi lại của cổng thanh toán vẫn được xử lý.
- **Bản ghi âm hội thoại** chỉ được nghe lại qua `GET /conversations/:id/audio`, route có xác thực và chỉ phục vụ
  chủ hội thoại. Tệp nằm trong một bucket R2 dùng chung với ảnh đại diện, và bucket này cho đọc công khai. Vì vậy,
  thứ duy nhất bảo vệ tệp ở tầng lưu trữ là khoá đối tượng chứa 64 bit ngẫu nhiên, không suy ra được từ mã người
  dùng hay mã hội thoại. Đây là một đánh đổi có chủ ý để không phải dựng bucket thứ hai; trước khi đưa hệ thống ra
  công chúng, bản ghi âm cần được chuyển sang bucket riêng tư.

**Bảng 2.18. Quyền của các vai trò trong nhóm**

| Thao tác                                        | Chủ nhóm | Quản trị                 | Thành viên                |
| ----------------------------------------------- | -------- | ------------------------ | ------------------------- |
| Đọc và dùng ngữ cảnh dịch, thuật ngữ của nhóm   | Có       | Có                       | Có                        |
| Tạo ngữ cảnh dịch, thuật ngữ của nhóm           | Có       | Có                       | Có                        |
| Sửa, xoá ngữ cảnh dịch, thuật ngữ của nhóm      | Mọi mục  | Mọi mục                  | Chỉ mục do mình tạo       |
| Xem email của thành viên khác                   | Có       | Có                       | Không                     |
| Mời thành viên thường, thu hồi lời mời          | Có       | Có                       | Không                     |
| Mời quản trị, đổi vai trò                       | Có       | Không                    | Không                     |
| Xoá thành viên khỏi nhóm                        | Có       | Chỉ thành viên thường    | Không                     |
| Rời nhóm                                        | Không (phải xoá nhóm) | Có          | Có                        |
| Đổi tên, xoá nhóm                               | Có       | Không                    | Không                     |

## 2.9 Truy vết yêu cầu

Bảng 2.19 nối mỗi yêu cầu chức năng ở Bảng 2.2 với use case, kịch bản và phần thiết kế đáp ứng nó, để kiểm tra
rằng không yêu cầu nào bị bỏ sót trong thiết kế.

**Bảng 2.19. Ma trận truy vết yêu cầu chức năng**

| Mã  | Use case (hình)           | Kịch bản  | Module API                           | Giao diện lập trình                                         |
| --- | ------------------------- | --------- | ------------------------------------ | ----------------------------------------------------------- |
| F01 | Đăng ký / Đăng nhập (2.1) | Bảng 2.7  | `auth`, `mail`                       | `POST /auth/register`, `/verify-email`, `/login`, `/google` |
| F02 | Quản lý tài khoản (2.1)   | —         | `auth`                               | `/auth/forgot-password`, `/reset-password`, `/change-password`, `/revoke` |
| F03 | Quản lý tài khoản (2.1)   | —         | `users`, `preferences`, `storage`    | `/auth/me`, `/auth/me/avatar`, `/me/preferences`            |
| F04 | Dịch một chiều (2.2)      | Bảng 2.4  | `translate`, `credits`               | `/ws/translate`                                             |
| F05 | Dịch hai chiều (2.2)      | Bảng 2.4  | `translate`, `credits`               | `/ws/translate` (chế độ `two-way`)                          |
| F06 | Đọc bản dịch (2.2)        | Bảng 2.4  | `translate`                          | `server.transcript.*`, `server.audio.frame`                 |
| F07 | Lưu hội thoại (2.2)       | Bảng 2.4  | `conversations`, `storage`           | `/conversations`, `/conversations/:id/audio`                |
| F08 | Sinh biên bản (2.2)       | —         | `minutes`, `summarization`           | `/conversations/:id/minutes`                                |
| F09 | Quản lý ngữ cảnh dịch và thuật ngữ (2.1); Áp dụng ngữ cảnh dịch (2.2) | — | `translation-contexts` | `/translation-contexts`                         |
| F10 | Quản lý ngữ cảnh dịch và thuật ngữ (2.1) | — | `glossaries`                        | `/glossaries`                                               |
| F11 | Tạo phòng họp (2.3)       | —         | `conference`                         | `POST /conference`                                          |
| F12 | Tham gia phòng họp (2.3)  | Bảng 2.5  | `conference`                         | `/ws/conference`, `conference.join`, `conference.media.*`   |
| F13 | Nhận phụ đề, giọng dịch (2.3) | Bảng 2.5 | `conference`, `translate`         | `conference.translation.*`                                  |
| F14 | Chat có dịch (2.3)        | Bảng 2.5  | `conference`                         | `conference.chat`, `conference.chat.message`                |
| F15 | Kết thúc họp, xem biên bản (2.3) | —  | `conference`, `minutes`              | `DELETE /conference/:id`, `conference.ended`, `/conference/:id/minutes` |
| F16 | Quản lý nhóm (2.4)        | Bảng 2.6  | `teams`, `mail`                      | `/teams`, `/teams/:teamId/members`, `/teams/:teamId/invites` |
| F17 | Dùng thư viện nhóm (2.4)  | —         | `translation-contexts`, `glossaries` | `/teams/:teamId/translation-contexts`, `/teams/:teamId/glossaries` |
| F18 | Mua credit (2.1)          | Bảng 2.9  | `credits`                            | `/billing/*`, `/billing/webhooks/*`                         |
| F19 | Dịch cuộc gọi qua tiện ích (2.1) | Bảng 2.8 | `auth`, `translate`            | `/auth/extension/*`, `/ws/translate`                        |

Mọi yêu cầu đều có use case và phần thiết kế tương ứng. Các yêu cầu không có kịch bản riêng là thao tác tạo, đọc,
sửa, xoá đơn giản trên một tài nguyên, nên luồng của chúng đã được mô tả đủ qua endpoint.

## 2.10 Kết luận

Chương 2 đã xác định 8 tác nhân, 19 yêu cầu chức năng và 10 nhóm yêu cầu phi chức năng có cách đo, trong đó quan
trọng nhất là độ trễ dưới 2 giây và việc chạy tiếng nói trên CPU. Sáu kịch bản mô tả các chức năng chính, kể cả
dịch cuộc gọi qua tiện ích và mua credit. Kiến trúc được thiết kế theo giao diện, với hợp đồng zod dùng chung cho
mọi ứng dụng, hai sidecar tiếng nói chạy cục bộ và SFU của Cloudflare cho họp video. Vòng đời của một lượt dịch
được đặc tả bằng biểu đồ trạng thái, gồm cả các cách lượt bị từ chối hoặc kết thúc sớm. Cơ sở dữ liệu gồm 27 bảng,
tách bạch dữ liệu cá nhân, dữ liệu nhóm và sổ cái credit. Ma trận truy vết cho thấy mọi yêu cầu chức năng đều có
phần thiết kế đáp ứng. Chương 3 trình bày chi tiết các kỹ thuật xử lý tiếng nói và dịch, cùng các thực nghiệm
dùng để chọn và tinh chỉnh chúng.
