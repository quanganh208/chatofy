# CHƯƠNG 4. PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Nguồn: apps/api/prisma/{identity,workspace,billing,conference}/schema.prisma, apps/api/src/services/*/**,
  packages/types/src/http/teams.ts, apps/web/src/components/{settings,history,team,glossary}.
- Bố cục theo bài mẫu từ ngày 16/12/2026. Kiến trúc triển khai, tích hợp AI và bảo mật nằm ở mục 5.1; yêu cầu phi chức
  năng nằm ở mục 5.4.6.
- Hình nằm trong thư mục hinh/ (mã nguồn .mmd hoặc cong-cu/ve-*.mjs, và ảnh .png).
-->

Dựa trên giải pháp đã chọn ở Chương 3, chương này phân tích các chức năng của hệ thống Chatofy rồi thiết kế các service, cơ sở
dữ liệu và luồng xử lý để đáp ứng chúng. Các biểu đồ dùng ký pháp UML.

## 4.1. Phân tích hệ thống

Chatofy giúp những người không cùng ngôn ngữ nói chuyện trực tiếp với nhau: mỗi người nói tiếng của mình và đọc hoặc nghe bản
dịch. Hệ thống hỗ trợ tiếng Việt, tiếng Anh và tiếng Trung giản thể trong ba tình huống: **hội thoại trực tiếp** trên một thiết
bị dùng chung, **họp video** mỗi người một thiết bị, và **cuộc gọi trên nền tảng khác** (Google Meet, Zoom bản web, Facebook) qua
tiện ích Chrome. Hội thoại trực tiếp và họp video có cả trên web và ứng dụng di động.

Nhóm giả định hai nhóm người dùng chính là người đi làm cần trao đổi với đối tác nước ngoài và nhóm làm việc đa quốc gia quy mô
nhỏ; hai nhóm phụ là khách du lịch và doanh nghiệp nhỏ có thuật ngữ riêng. Giả định này chưa được kiểm chứng bằng khảo sát. Các
yêu cầu phi chức năng được nêu cùng kết quả kiểm chứng ở Bảng 5.7.

### 4.1.1. Xác định tác nhân và chức năng

Bảng 4.1 liệt kê chín tác nhân và 19 chức năng, đánh mã từ F01 đến F19. Các mã in đậm là chức năng trọng tâm của đồ án.

**Bảng 4.1. Các tác nhân và chức năng của hệ thống**

| Tác nhân | Mô tả | Chức năng |
| --- | --- | --- |
| Khách | Người chưa đăng nhập | Xem trang giới thiệu, bảng giá<br>F01: Đăng ký, đăng nhập bằng email hoặc Google<br>F02: Đặt lại mật khẩu đã quên |
| Người dùng | Người đã đăng nhập | F02: Đổi mật khẩu, đăng xuất<br>F03: Đổi ảnh đại diện, ngôn ngữ giao diện, tuỳ chọn<br>**F04**: Dịch hội thoại một chiều<br>**F05**: Dịch hội thoại hai chiều Việt–Anh<br>**F06**: Xem bản dịch trong lúc nói, nghe giọng đọc bản dịch<br>F07: Xem, tìm, đổi tên, xoá hội thoại, nghe lại bản ghi âm<br>F08: Sinh biên bản từ hội thoại<br>F09: Quản lý ngữ cảnh dịch<br>F10: Quản lý bảng thuật ngữ<br>**F11**: Tạo phòng họp<br>F16: Tạo nhóm<br>F18: Xem số dư, lịch sử sử dụng, mua credit<br>F19: Dịch cuộc gọi qua tiện ích Chrome |
| Chủ phòng họp | Người dùng đã tạo phòng họp | **F11**: Chia sẻ đường dẫn hoặc mã QR<br>F15: Kết thúc họp |
| Người tham gia họp | Người dùng đã vào phòng họp | **F12**: Vào phòng, bật/tắt micro và camera, chọn ngôn ngữ nói<br>**F13**: Nhận phụ đề và giọng đọc bản dịch<br>**F14**: Chat có dịch<br>F15: Xem biên bản họp |
| Chủ nhóm / Quản trị nhóm | Người dùng sở hữu hoặc quản trị một nhóm | F16: Mời, xoá thành viên; riêng chủ nhóm đổi vai trò, đổi tên, xoá nhóm<br>F17: Quản lý thư viện chung của nhóm |
| Thành viên nhóm | Người dùng thuộc một nhóm | F17: Dùng ngữ cảnh dịch, bảng thuật ngữ của nhóm; thêm, sửa mục do mình tạo<br>F16: Rời nhóm |
| Người được mời | Người nhận email mời vào nhóm | F16: Xem trước và chấp nhận lời mời |
| Dịch vụ AI đám mây | Mô hình ngôn ngữ lớn của bên thứ ba | Dịch máy, hậu biên tập, tóm tắt biên bản |
| Cổng thanh toán | Polar và SePay | F18: Báo kết quả thanh toán qua webhook |

Nhận dạng và tổng hợp tiếng nói chạy trên máy chủ của hệ thống nên không phải là tác nhân.

### 4.1.2. Biểu đồ use case tổng quát

![Hình 4.1. Biểu đồ use case tổng quát](hinh/hinh-2-1-use-case-tong-quat.png "cao 15 cm")

Trong Hình 4.1, Người tham gia họp và Thành viên nhóm là trường hợp riêng của Người dùng, dùng được mọi chức năng của Người dùng.
Chủ phòng họp là trường hợp riêng của Người tham gia họp, và Chủ nhóm / Quản trị nhóm là trường hợp riêng của Thành viên nhóm.
Người dùng tạo phòng họp hoặc nhóm thì trở thành chủ của phòng hoặc nhóm đó; vai trò gắn với từng phòng họp hoặc từng nhóm,
không cố định cho tài khoản.

### 4.1.3. Chi tiết các chức năng

Các chức năng được chia thành bốn nhóm, mỗi nhóm có một biểu đồ use case và các bảng kịch bản. Số ở đầu mỗi ngoại lệ là bước của
kịch bản chính nơi ngoại lệ xảy ra.

**a) Tài khoản và credit** (Hình 4.2, Bảng 4.2–4.5)

![Hình 4.2. Biểu đồ use case tài khoản và credit](hinh/hinh-use-case-tai-khoan.png "cao 8 cm")

**Bảng 4.2. Kịch bản "Đăng ký tài khoản"**

| Tên use case | Đăng ký tài khoản (F01) |
| --- | --- |
| Tác nhân chính | Khách |
| Tiền điều kiện | Không có |
| Hậu điều kiện | Tài khoản được tạo với email đã xác thực |
| Kịch bản chính | 1. Khách nhập tên, email và mật khẩu trên trang đăng ký.<br>2. Hệ thống gửi một liên kết xác thực có hạn 24 giờ tới email và hiện thông báo kiểm tra hộp thư.<br>3. Khách mở liên kết và bấm Xác minh email.<br>4. Hệ thống tạo tài khoản và chuyển khách tới trang đăng nhập. |
| Ngoại lệ | 2a. Email đã có tài khoản: màn hình vẫn hiện thông báo như bước 2 để không lộ email nào đã đăng ký; chủ email nhận thư báo đã có tài khoản.<br>3a. Liên kết sai hoặc hết hạn: báo lỗi, khách đăng ký lại.<br>3b. Liên kết đã được dùng: báo tài khoản đã có và mời đăng nhập. |

**Bảng 4.3. Kịch bản "Đăng nhập"**

| Tên use case | Đăng nhập (F01, F02) |
| --- | --- |
| Tác nhân chính | Khách |
| Tiền điều kiện | Đã có tài khoản, hoặc có tài khoản Google |
| Hậu điều kiện | Khách trở thành Người dùng, có phiên đăng nhập |
| Kịch bản chính | 1. Khách nhập email và mật khẩu.<br>2. Hệ thống so mật khẩu với giá trị băm đã lưu.<br>3. Hệ thống cấp phiên đăng nhập và mở ứng dụng. |
| Ngoại lệ | 1a. Đăng nhập bằng Google: hệ thống vào tài khoản đã liên kết hoặc tạo tài khoản mới; nếu email đã có tài khoản dùng mật khẩu thì yêu cầu đăng nhập bằng mật khẩu.<br>1b. Quên mật khẩu: khách nhập email, nhận liên kết và đặt mật khẩu mới; mọi phiên cũ bị vô hiệu.<br>2a. Sai email hoặc mật khẩu: hiện một thông báo chung, không cho biết sai ở đâu. |

**Bảng 4.4. Kịch bản "Quản lý tài khoản"**

| Tên use case | Quản lý tài khoản (F02, F03) |
| --- | --- |
| Tác nhân chính | Người dùng |
| Tiền điều kiện | Đã đăng nhập |
| Hậu điều kiện | Thay đổi được lưu theo tài khoản và áp dụng trên các thiết bị khác |
| Kịch bản chính | 1. Người dùng mở hộp thoại Cài đặt.<br>2. Người dùng đổi ảnh đại diện, ngôn ngữ giao diện hoặc các tuỳ chọn; hệ thống lưu từng thay đổi.<br>3. Người dùng nhập mật khẩu hiện tại và mật khẩu mới; hệ thống lưu mật khẩu mới, vô hiệu các phiên cũ và cấp phiên mới cho thiết bị đang dùng.<br>4. Người dùng bấm Đăng xuất; hệ thống thu hồi phiên của trình duyệt đó. |
| Ngoại lệ | 2a. Ảnh sai định dạng hoặc quá dung lượng: từ chối, giữ ảnh cũ.<br>3a. Sai mật khẩu hiện tại: báo lỗi, không đổi mật khẩu.<br>3b. Tài khoản chỉ dùng Google, chưa có mật khẩu: hướng dẫn đặt mật khẩu qua chức năng Quên mật khẩu. |

**Bảng 4.5. Kịch bản "Mua credit"**

| Tên use case | Mua credit (F18) |
| --- | --- |
| Tác nhân chính | Người dùng, Cổng thanh toán |
| Tiền điều kiện | Đã đăng nhập; tài khoản nằm trong danh sách được phép mua |
| Hậu điều kiện | Số dư tăng đúng số credit của gói, sổ cái có thêm một bút toán |
| Kịch bản chính | 1. Người dùng mở mục Điểm và gói, xem số dư và lịch sử sử dụng.<br>2. Người dùng chọn gói và cách trả qua VietQR.<br>3. Hệ thống tạo đơn có mã riêng, hạn 30 phút, và hiện mã QR kèm số tiền.<br>4. Người dùng chuyển khoản; SePay gửi thông báo giao dịch.<br>5. Hệ thống kiểm tra chữ ký, khớp mã đơn và số tiền, cộng credit và báo đã nhận thanh toán. |
| Ngoại lệ | 2a. Trả bằng thẻ: chuyển tới trang của Polar, credit được cộng khi Polar báo đơn đã trả.<br>2b. Tài khoản ngoài danh sách: từ chối (403), không tạo đơn.<br>5a. Chữ ký sai: từ chối, không ghi gì.<br>5b. Sai số tiền hoặc không tìm thấy mã đơn: không cộng credit, chờ chủ hệ thống xem xét.<br>5c. Thông báo bị gửi lại: không cộng lần hai. |

**b) Dịch hội thoại, lịch sử và biên bản** (Hình 4.3, Bảng 4.6–4.9)

![Hình 4.3. Biểu đồ use case dịch hội thoại](hinh/hinh-2-2-use-case-dich-hoi-thoai.png "cao 9 cm")

Trong Hình 4.3, "Dịch một chiều" và "Dịch hai chiều Việt–Anh" là hai dạng của use case "Dịch hội thoại".

**Bảng 4.6. Kịch bản "Dịch hội thoại"**

| Tên use case | Dịch hội thoại (F04, F05, F06) |
| --- | --- |
| Tác nhân chính | Người dùng, Dịch vụ AI đám mây |
| Tiền điều kiện | Đã đăng nhập, cho phép dùng micro, còn ít nhất 1 credit |
| Hậu điều kiện | Hội thoại, các lượt và bản ghi âm được lưu; credit bị trừ theo số giây âm thanh đã dịch, gấp đôi khi có giọng đọc |
| Kịch bản chính | 1. Người dùng mở trang dịch hai chiều và bấm bắt đầu; hệ thống mở kết nối và giữ chỗ credit.<br>2. Người thứ nhất nói tiếng Việt; văn bản và bản dịch tạm hiện dần trong lúc nói.<br>3. Người đó dừng nói; hệ thống xác định ngôn ngữ, gán người nói, hiện và đọc bản dịch tiếng Anh.<br>4. Người thứ hai trả lời bằng tiếng Anh; bước 2–3 lặp lại theo chiều ngược.<br>5. Sau mỗi lượt, hệ thống sửa lại bản dịch theo ngữ cảnh và thay dòng chữ nếu bản sửa khác bản nháp.<br>6. Người dùng bấm kết thúc; hệ thống lưu hội thoại và trả phần credit chưa dùng. |
| Ngoại lệ | 1a. Dịch một chiều: người dùng chọn ngôn ngữ đích, và chọn ngôn ngữ nguồn hoặc để hệ thống tự nhận diện; mọi lượt dịch theo một hướng.<br>1b. Không đủ credit: không mở lượt, hiện liên kết mua thêm. Hết credit giữa lượt: dừng nhận âm thanh, phần đã nói vẫn được dịch.<br>2a. Máy chủ đã có 6 lượt hoặc tài khoản đã có 3 lượt đang chạy: từ chối lượt mới kèm thông báo.<br>3a. Không chắc ngôn ngữ (độ tin cậy dưới 0,6): dùng ngôn ngữ của lượt trước.<br>3b. Không có tiếng nói hoặc im lặng quá lâu: đóng lượt, không dịch.<br>3c. Dịch máy chạm hạn mức: chuyển mô hình dự phòng.<br>3d. Bộ tổng hợp bận quá 15 giây: lượt có chữ nhưng không đọc.<br>*a. Mất kết nối: tự nối lại và gửi lại các lượt chưa được trả lời. |

**Bảng 4.7. Kịch bản "Dịch cuộc gọi qua tiện ích Chrome"**

| Tên use case | Dịch cuộc gọi qua tiện ích Chrome (F19) |
| --- | --- |
| Tác nhân chính | Người dùng, Dịch vụ AI đám mây |
| Tiền điều kiện | Đã cài tiện ích, đang gọi trên Google Meet, Zoom bản web hoặc Facebook, còn credit |
| Hậu điều kiện | Người dùng đọc và nghe lời người khác bằng ngôn ngữ của mình |
| Kịch bản chính | 1. Người dùng bấm đăng nhập; tiện ích mở web Chatofy và nhận phiên riêng, không cần nhập mật khẩu.<br>2. Người dùng chọn ngôn ngữ của cuộc gọi và của mình, rồi bấm bắt đầu trên tab cuộc gọi.<br>3. Tiện ích thu âm thanh của tab và gửi từng lượt lên hệ thống.<br>4. Khung phụ đề nổi hiện văn bản gốc và bản dịch; nếu bật giọng đọc, tiếng gốc được giảm nhỏ trong lúc phát.<br>5. Người dùng bấm dừng; tiện ích ngừng thu, phần credit giữ chỗ chưa dùng được trả lại. |
| Ngoại lệ | 1a. Mã đăng nhập quá 60 giây hoặc chuỗi bí mật không khớp: từ chối, yêu cầu đăng nhập lại.<br>2a. Bật chiều ngược lại: tiện ích dịch lời người dùng từ micro và phát giọng đọc bản dịch vào cuộc gọi.<br>3a. Chiều dịch cuộc gọi lỗi: dừng cả phiên. Chiều dịch lời người dùng lỗi: chiều kia vẫn chạy.<br>3b. Hết credit: không mở lượt mới, hiện liên kết nạp thêm. |

**Bảng 4.8. Kịch bản "Quản lý lịch sử hội thoại"**

| Tên use case | Quản lý lịch sử hội thoại (F07) |
| --- | --- |
| Tác nhân chính | Người dùng |
| Tiền điều kiện | Đã đăng nhập, có ít nhất một hội thoại đã lưu |
| Hậu điều kiện | Người dùng xem được nội dung; thay đổi tên hoặc lệnh xoá được lưu |
| Kịch bản chính | 1. Người dùng mở trang Lịch sử; hệ thống hiện các hội thoại, mới nhất ở trên.<br>2. Người dùng gõ từ khoá; hệ thống tìm trong tiêu đề, lời nói và bản dịch, không phân biệt dấu.<br>3. Người dùng mở một hội thoại để đọc bản chép lời và nghe lại bản ghi âm từ một câu bất kỳ.<br>4. Người dùng đổi tên, sao chép, tải xuống hoặc xoá hội thoại. |
| Ngoại lệ | 2a. Không có kết quả: hiện thông báo, cho xoá từ khoá.<br>3a. Hội thoại đã bị xoá hoặc thuộc người khác: báo không còn hội thoại này.<br>4a. Xoá: hệ thống hỏi lại, rồi xoá cả các lượt, biên bản và bản ghi âm. |

**Bảng 4.9. Kịch bản "Sinh biên bản"**

| Tên use case | Sinh biên bản từ hội thoại (F08) |
| --- | --- |
| Tác nhân chính | Người dùng, Dịch vụ AI đám mây |
| Tiền điều kiện | Hội thoại đã được lưu; tài khoản còn ít nhất 3 credit |
| Hậu điều kiện | Biên bản được lưu cùng hội thoại; tài khoản bị trừ 3 credit |
| Kịch bản chính | 1. Người dùng mở thẻ Biên bản của một hội thoại và bấm Tạo biên bản.<br>2. Hệ thống trừ 3 credit và gửi bản chép lời tới mô hình ngôn ngữ lớn.<br>3. Hệ thống lưu và hiện phần tóm tắt, ý chính, quyết định và việc cần làm.<br>4. Người dùng sao chép biên bản hoặc bấm Tạo lại. |
| Ngoại lệ | 1a. Hội thoại không có lời nào: không cho tạo biên bản.<br>2a. Không đủ 3 credit: từ chối (402), không gọi mô hình.<br>2b. Mô hình lỗi: hoàn lại 3 credit và cho thử lại; biên bản đã có từ trước được giữ nguyên. |

**c) Họp video** (Hình 4.4, Bảng 4.10–4.12)

![Hình 4.4. Biểu đồ use case họp video](hinh/hinh-2-3-use-case-hop-video.png "cao 9 cm")

**Bảng 4.10. Kịch bản "Tạo phòng họp"**

| Tên use case | Tạo phòng họp (F11) |
| --- | --- |
| Tác nhân chính | Người dùng |
| Tiền điều kiện | Đã đăng nhập |
| Hậu điều kiện | Phòng họp được tạo ở trạng thái chờ; người tạo là chủ phòng |
| Kịch bản chính | 1. Người dùng mở trang Cuộc họp và bấm Cuộc họp mới.<br>2. Hệ thống tạo phòng và chuyển người dùng tới sảnh chờ của phòng.<br>3. Chủ phòng vào phòng, rồi sao chép liên kết mời hoặc hiện mã QR để gửi cho người khác.<br>4. Khi có người đầu tiên vào, phòng chuyển sang trạng thái đang họp. |
| Ngoại lệ | 2a. Không tạo được phòng: hiện thông báo và nút thử lại. |

**Bảng 4.11. Kịch bản "Tham gia phòng họp"**

| Tên use case | Tham gia phòng họp (F12, F13, F14) |
| --- | --- |
| Tác nhân chính | Người tham gia họp, Dịch vụ AI đám mây |
| Tiền điều kiện | Đã đăng nhập, có liên kết hoặc mã phòng; phòng chưa kết thúc |
| Hậu điều kiện | Người dùng được ghi là người tham gia cùng ngôn ngữ nói đã chọn |
| Kịch bản chính | 1. Người dùng mở liên kết, nhập mã phòng hoặc quét mã QR.<br>2. Ở sảnh chờ, người dùng xem trước camera, chọn micro và ngôn ngữ nói.<br>3. Người dùng bấm vào họp; hệ thống kết nối hình và tiếng với những người khác.<br>4. Khi có người nói, người dùng nhận phụ đề và giọng đọc bản dịch bằng ngôn ngữ của mình.<br>5. Người dùng gửi tin nhắn; mỗi người đọc tin bằng ngôn ngữ của mình.<br>6. Trong lúc họp, người dùng bật hoặc tắt micro và camera. |
| Ngoại lệ | 1a. Chưa đăng nhập: chuyển tới trang đăng nhập rồi quay lại phòng.<br>1b. Phòng không tồn tại hoặc đã kết thúc: báo cho người dùng, không cho vào.<br>2a. Bị từ chối quyền camera, micro: vẫn vào được phòng, chỉ xem và nghe.<br>4a. Hệ thống dịch quá tải: bỏ bản dịch của lượt đó, phụ đề nguồn vẫn hiện. |

**Bảng 4.12. Kịch bản "Kết thúc họp và xem biên bản"**

| Tên use case | Kết thúc họp và xem biên bản (F15) |
| --- | --- |
| Tác nhân chính | Người tham gia họp, Chủ phòng họp, Dịch vụ AI đám mây |
| Tiền điều kiện | Đang ở trong phòng họp |
| Hậu điều kiện | Thời điểm rời phòng được ghi lại; biên bản được lưu nếu có người tạo |
| Kịch bản chính | 1. Người tham gia bấm Rời họp; những người còn lại được báo.<br>2. Hệ thống hiện màn hình kết thúc với thời lượng và danh sách người tham gia.<br>3. Một người bấm Tạo biên bản; hệ thống trừ 3 credit của người đó và tóm tắt các lượt nói.<br>4. Chủ phòng và mọi người đã tham gia đều xem được biên bản. |
| Ngoại lệ | 1a. Chủ phòng kết thúc phòng: mọi người bị ngắt kết nối và không ai vào lại được. Thao tác này mới có ở mức API (mục 5.3.4).<br>3a. Cuộc họp không có lời nào, thiếu credit hoặc mô hình lỗi: xử lý như Bảng 4.9. |

<!-- TODO nhóm (giao diện cần sửa, ghi 03/12/2026): use case "Kết thúc họp" của chủ phòng (Bảng 4.1, 4.12, Hình 4.4) mới có ở
API `DELETE /conference/:id` (conference.controller.ts); web và ứng dụng di động chưa có nút gọi API này, người tham gia chỉ có
nút Rời họp. Khi giao diện có nút kết thúc phòng cho chủ phòng: sửa ngoại lệ 1a ở Bảng 4.12, bỏ câu "web và ứng dụng di động
hiện chưa có nút gọi API đó." ở cuối mục 5.3.4 và chụp lại ảnh phòng họp nếu thanh dưới đổi. -->

**d) Nhóm và thư viện dịch** (Hình 4.5, Bảng 4.13–4.14)

![Hình 4.5. Biểu đồ use case quản lý nhóm](hinh/hinh-2-4-use-case-quan-ly-nhom.png "cao 11 cm")

**Bảng 4.13. Kịch bản "Quản lý nhóm và mời thành viên"**

| Tên use case | Quản lý nhóm và mời thành viên (F16) |
| --- | --- |
| Tác nhân chính | Người dùng, Chủ nhóm / Quản trị nhóm, Người được mời |
| Tiền điều kiện | Đã đăng nhập; mỗi người ở tối đa 5 nhóm |
| Hậu điều kiện | Nhóm được tạo; người chấp nhận lời mời trở thành thành viên với vai trò ghi trong lời mời |
| Kịch bản chính | 1. Người dùng tạo nhóm và trở thành chủ nhóm.<br>2. Chủ nhóm nhập email và vai trò của người cần mời; hệ thống gửi email chứa liên kết mời có hạn 7 ngày.<br>3. Người được mời mở liên kết và đăng nhập bằng đúng email đó.<br>4. Hệ thống hiện tên nhóm, vai trò và người mời.<br>5. Người được mời bấm Tham gia nhóm; hệ thống thêm người này vào nhóm.<br>6. Chủ nhóm đổi vai trò hoặc xoá thành viên khi cần. |
| Ngoại lệ | 2a. Quản trị nhóm chỉ mời và xoá được thành viên thường; riêng chủ nhóm mời quản trị, đổi vai trò, đổi tên và xoá nhóm.<br>2b. Nhóm đã đủ 20 chỗ, hoặc email đã ở trong nhóm hay đang có lời mời chờ: từ chối.<br>3a. Chưa có tài khoản: đăng ký bằng đúng email rồi quay lại liên kết.<br>4a. Sai email, lời mời hết hạn, đã thu hồi hoặc đã dùng: báo lý do, không cho vào nhóm.<br>6a. Thành viên tự rời nhóm được; chủ nhóm không rời mà phải xoá nhóm. |

**Bảng 4.14. Kịch bản "Quản lý ngữ cảnh dịch và thuật ngữ"**

| Tên use case | Quản lý ngữ cảnh dịch và thuật ngữ (F09, F10, F17) |
| --- | --- |
| Tác nhân chính | Người dùng, Thành viên nhóm |
| Tiền điều kiện | Đã đăng nhập; với thư viện của nhóm thì phải là thành viên nhóm |
| Hậu điều kiện | Bảng thuật ngữ và ngữ cảnh dịch được lưu và dùng được cho các phiên dịch sau |
| Kịch bản chính | 1. Người dùng chọn không gian cá nhân hoặc một nhóm.<br>2. Người dùng tạo bảng thuật ngữ, rồi thêm các cặp từ gốc và bản dịch.<br>3. Người dùng tạo ngữ cảnh dịch gồm chủ đề, từ khoá, văn phong và bảng thuật ngữ đi kèm.<br>4. Trước khi dịch, người dùng chọn một ngữ cảnh; hệ thống đưa nội dung của nó vào lời nhắc dịch. |
| Ngoại lệ | 2a. Đã đủ 20 bảng thuật ngữ, 20 ngữ cảnh hoặc 500 mục trong một bảng: từ chối tạo thêm.<br>2b. Trong nhóm, thành viên thường chỉ sửa và xoá được bảng hoặc ngữ cảnh do mình tạo.<br>2c. Bảng thuật ngữ bị tắt: vẫn gắn với ngữ cảnh nhưng không được đưa vào lời nhắc dịch.<br>4a. Đang dịch dở: chỉ đổi được ngữ cảnh sau khi kết thúc hội thoại. |

### 4.1.4. Biểu đồ lớp thực thể

Từ các kịch bản trên, Hình 4.6 xác định 16 lớp thực thể chính và quan hệ giữa chúng.

![Hình 4.6. Biểu đồ lớp thực thể](hinh/hinh-3-lop-thuc-the.png)

Quan hệ hợp thành (hình thoi đặc) dùng cho phần không tồn tại riêng: xoá một hội thoại thì các lượt và biên bản của nó cũng bị
xoá. Quan hệ kết tập (hình thoi rỗng) cho biết ngữ cảnh dịch và bảng thuật ngữ thuộc về một người dùng và có thể nằm trong thư
viện của một nhóm. `TeamMember` và `ConferenceParticipant` là lớp riêng vì một người có thể giữ vai trò khác nhau ở từng nhóm và
từng phòng họp.

## 4.2. Thiết kế hệ thống

### 4.2.1. Phân tích hướng thiết kế vi dịch vụ

API được chia thành năm service theo kiến trúc microservice (mục 2.2.1). Mỗi service phụ trách một nhóm chức năng và sở hữu phần
dữ liệu của nhóm đó; service khác muốn dùng dữ liệu thì phải gọi qua API hoặc nhận sự kiện.

- **identity** (F01–F03) quản lý tài khoản, đăng nhập, phiên và tuỳ chọn. Service này tách riêng vì mọi service khác đều cần
  xác thực người dùng, và chỉ một nơi nên giữ khoá ký token.
- **workspace** (F07–F10, F16, F17) quản lý hội thoại đã lưu, biên bản, ngữ cảnh dịch, bảng thuật ngữ và nhóm. Các chức năng này
  nằm chung vì cùng đọc, ghi những bảng có quan hệ chặt với nhau.
- **billing** (F18) giữ sổ cái credit, đơn hàng và xử lý webhook của Polar, SePay. Tách riêng giúp phần liên quan tới tiền có một
  nơi ghi duy nhất.
- **conference** (F11–F15) quản lý phòng họp, người tham gia, chat và điều khiển kết nối media. Service này giữ nhiều kết nối
  WebSocket dài nên có đặc điểm tải khác các service còn lại.
- **realtime-translate** (F04–F06, F13, F19) xử lý luồng âm thanh và dịch trực tiếp. Service này cần nhiều CPU cho phần tiếng nói
  nên phải đặt được trên máy riêng; nó không sở hữu bảng dữ liệu nào.

**Bảng 4.15. Giao tiếp giữa các service**

| Dạng | Bên gọi hoặc gửi | Bên nhận | Nội dung |
| --- | --- | --- | --- |
| REST đồng bộ | workspace, billing, conference, realtime-translate | identity | Khoá công khai để kiểm tra chữ ký token; thông tin người dùng |
| REST đồng bộ | realtime-translate, conference, workspace | billing | Giữ chỗ, trừ và quyết toán credit cho lượt dịch và biên bản |
| Redis stream | workspace, conference, realtime-translate | billing | `llm-call.recorded`: bản ghi mỗi lần gọi mô hình ngôn ngữ lớn |
| Redis stream | identity | realtime-translate, conference | `user.sessions.revoke`: đóng các kết nối mở trước thời điểm thu hồi phiên |

Theo Bảng 4.15, REST dùng cho việc bên gọi phải chờ kết quả; sự kiện qua Redis stream dùng cho việc không được làm chậm lượt dịch
và có thể đến muộn. Lời gọi tới identity có thời hạn 1,5 giây và được thử lại một lần; nếu vẫn không có trả lời thì yêu cầu nhận
mã 503 thay vì bị coi là đăng nhập sai.

Client gọi các service qua REST và hai kênh WebSocket: `/ws/translate` cho dịch trực tiếp và `/ws/conference` cho họp video. Mỗi
endpoint và sự kiện có một schema zod trong package `@chatofy/types`, dùng chung cho API và client. Danh tính người gọi luôn lấy
từ token, không lấy từ đường dẫn hay nội dung yêu cầu.

### 4.2.2. Thiết kế cơ sở dữ liệu

Cơ sở dữ liệu PostgreSQL gồm 27 bảng trong bốn schema, mỗi service có dữ liệu một schema (Bảng 4.16). Không có khoá ngoại giữa
các schema: các cột như `ownerId`, `userId` chỉ lưu mã của tài khoản bên identity và được vẽ bằng nét đứt. Nhờ vậy mỗi service
chỉ đọc được bảng của mình, đổi lại cơ sở dữ liệu không tự xoá dữ liệu theo tài khoản.

**Bảng 4.16. Các nhóm bảng của cơ sở dữ liệu**

| Schema | Bảng | Mô tả |
| --- | --- | --- |
| identity (2) | User, UserPreferences | Tài khoản và tuỳ chọn |
| workspace (11) | Conversation, ConversationTurn, MeetingMinutes, MinutesActionItem | Hội thoại, lượt nói, biên bản và việc cần làm |
| | TranslationContext, GlossaryTerm, Glossary, GlossaryItem | Ngữ cảnh dịch và bảng thuật ngữ, của cá nhân hoặc của nhóm |
| | Team, TeamMember, TeamInvite | Nhóm, thành viên và lời mời |
| conference (6) | Conference, ConferenceParticipant, ConferenceTurn, ConferenceMessage, ConferenceMinutes, ConferenceMinutesActionItem | Phòng họp, người tham gia, lượt nói, tin nhắn và biên bản họp |
| billing (8) | Plan, CreditGrant, CreditLease, CreditEntry, Subscription, PaymentOrder, WebhookEvent, LlmCallRecord | Gói, khoản cấp, giữ chỗ và sổ cái credit, đơn hàng, webhook đã nhận, nhật ký gọi mô hình |

Hình 4.7–4.9 vẽ các bảng nghiệp vụ, và Bảng 4.17–4.20 mô tả thuộc tính của các bảng chính. Ký hiệu PK là khoá chính, FK là khoá ngoại; dấu ? là thuộc tính có thể rỗng.

**Bảng 4.17. Thuộc tính của bảng User (schema identity)**

| Thuộc tính | Kiểu | Mô tả |
| --- | --- | --- |
| id | String, PK | Mã tài khoản |
| email | String, duy nhất | Email đăng nhập |
| name | String? | Tên hiển thị |
| passwordHash | String? | Mật khẩu đã băm; rỗng với tài khoản chỉ dùng Google |
| googleSub | String?, duy nhất | Mã tài khoản Google đã liên kết |
| locale | String | Ngôn ngữ giao diện và email |
| avatarKey, avatarChangedAt | String?, DateTime? | Khoá tệp ảnh đại diện và lần đổi gần nhất |
| passwordChangedAt, sessionsRevokedAt | DateTime? | Mốc đổi mật khẩu và thu hồi phiên; token cấp trước đó hết hiệu lực |
| createdAt, updatedAt | DateTime | Thời điểm tạo và cập nhật |

![Hình 4.7. Lược đồ dữ liệu: tài khoản và hội thoại](hinh/hinh-2-11-erd-hoi-thoai.png "cao 9 cm")

**Bảng 4.18. Thuộc tính của bảng Conversation và ConversationTurn (schema workspace)**

| Thuộc tính | Kiểu | Mô tả |
| --- | --- | --- |
| **Conversation** | | |
| id | String, PK | Mã hội thoại |
| ownerId | String | Mã người sở hữu |
| clientId | String | Mã do client sinh; duy nhất theo người sở hữu, nên lưu lặp không tạo bản trùng |
| languages, mode | String[], String? | Các ngôn ngữ; kiểu dịch một chiều hoặc hai chiều |
| title, searchTitle | String? | Tiêu đề và bản bỏ dấu để tìm kiếm |
| startedAt, endedAt, pausedMs | DateTime, DateTime, Int | Thời điểm bắt đầu, kết thúc và tổng thời gian tạm dừng |
| audioKey, audioOffsetMs, audioDurationMs | String?, Int?, Int? | Khoá tệp ghi âm, độ lệch và độ dài |
| createdAt, updatedAt | DateTime | Thời điểm tạo và cập nhật |
| **ConversationTurn** | | |
| id | String, PK | Mã lượt nói |
| conversationId | String, FK | Hội thoại chứa lượt |
| position | Int | Thứ tự trong hội thoại |
| speakerRole, speakerLabel | String, String? | Người nói và nhãn hiển thị |
| sourceText, displayText | String, String? | Văn bản nhận dạng và bản đã thêm dấu câu, chữ số |
| sourceLanguages | String[] | Ngôn ngữ nguồn |
| translations | Json | Bản dịch theo mã ngôn ngữ; dùng JSON vì số ngôn ngữ đích thay đổi theo lượt |
| searchText | String? | Văn bản và bản dịch đã bỏ dấu, có chỉ mục trigram |
| offsetMs | Int? | Vị trí của lượt trong bản ghi âm |

![Hình 4.8. Lược đồ dữ liệu: ngữ cảnh dịch, thuật ngữ và nhóm](hinh/hinh-2-12-erd-ngu-canh-nhom.png "cao 12 cm")

**Bảng 4.19. Thuộc tính của bảng Conference và ConferenceParticipant (schema conference)**

| Thuộc tính | Kiểu | Mô tả |
| --- | --- | --- |
| **Conference** | | |
| id | String, PK | Mã phòng họp, cũng là mã mời |
| ownerId | String | Mã chủ phòng |
| title | String? | Tên cuộc họp |
| status | String | Trạng thái: chờ, đang họp, đã kết thúc |
| startedAt, endedAt | DateTime? | Thời điểm bắt đầu và kết thúc |
| createdAt, updatedAt | DateTime | Thời điểm tạo và cập nhật |
| **ConferenceParticipant** | | |
| id | String, PK | Mã người tham gia trong phòng |
| conferenceId | String, FK | Phòng họp |
| userId | String | Mã người dùng; mỗi người một bản ghi trong một phòng |
| displayName | String? | Tên hiển thị trong phòng |
| sourceLanguage | String | Ngôn ngữ nói đã chọn |
| status | String | Đang trong phòng hoặc đã rời |
| joinedAt, leftAt | DateTime, DateTime? | Thời điểm vào và rời phòng |

![Hình 4.9. Lược đồ dữ liệu: họp video](hinh/hinh-2-13-erd-hop-video.png "cao 14 cm")

**Bảng 4.20. Thuộc tính của bảng CreditEntry (schema billing)**

| Thuộc tính | Kiểu | Mô tả |
| --- | --- | --- |
| id | String, PK | Mã bút toán |
| userId | String | Mã người dùng |
| grantId, leaseId | String? | Khoản cấp và lần giữ chỗ liên quan (tham chiếu logic, không có khoá ngoại) |
| kind, reason | String, String? | Loại bút toán và lý do |
| amount | Int | Số credit thay đổi, tính theo giây |
| sessionId, conversationId | String? | Lượt dịch hoặc hội thoại phát sinh bút toán |
| idempotencyKey | String, duy nhất | Khoá chống ghi trùng |
| createdAt | DateTime | Thời điểm ghi |

Credit dùng mô hình sổ cái: mỗi thay đổi số dư là một bút toán `CreditEntry`. Khi một kết nối dịch bắt đầu, hệ thống giữ chỗ một
lượng credit (`CreditLease`), trừ dần theo số giây âm thanh được chấp nhận và trả lại phần chưa dùng khi kết thúc. Chức năng mua
chỉ mở cho một danh sách tài khoản, vì giấy phép của mô hình nhận dạng tiếng Việt chỉ cho dùng phi thương mại (mục 3.2.1).

### 4.2.3. Xây dựng biểu đồ tuần tự

Sáu biểu đồ dưới đây mô tả các luồng chính của từng nhóm chức năng. Tên sau dấu hai chấm là lớp trong mã nguồn.

![Hình 4.10. Biểu đồ tuần tự đăng nhập](hinh/hinh-tuan-tu-dang-nhap.png "cao 10 cm")

Trong Hình 4.10, hệ thống trả cùng một lỗi khi email không tồn tại và khi sai mật khẩu, nên không thể dò xem email nào đã đăng
ký.

![Hình 4.11. Biểu đồ tuần tự mua credit qua VietQR](hinh/hinh-tuan-tu-mua-credit.png "cao 10 cm")

Trong Hình 4.11, việc ghi `WebhookEvent` và cộng credit nằm trong một giao dịch cơ sở dữ liệu. Thông báo gửi lại bị bỏ qua vì mã
giao dịch của SePay đã có trong bảng này.

![Hình 4.12. Biểu đồ tuần tự một lượt dịch](hinh/hinh-2-7-tuan-tu-luot-dich.png "cao 22 cm")

Hình 4.12 vẽ một lượt nói, từ lúc mở lượt tới bước hậu biên tập (tên sự kiện bỏ tiền tố `client.` và `server.`).
`TranslateGateway` nhận sự kiện WebSocket, `TranslationSessionService` điều phối lượt, còn `PipelineTranslatorService` gọi các mô
hình nhận dạng, dịch và tổng hợp tiếng nói. Khi người nói im lặng ngắn, hệ thống nhận dạng và dịch trước phần đã có; nếu sau đó
không có thêm âm thanh thì dùng luôn kết quả này. Bản dịch tạm chỉ hiện chữ, không được đọc, vì một câu đã đọc ra thì không rút
lại được. Nếu người nói liên tục quá 8 giây, lượt bị cắt; các mảnh của câu được dịch lại như một khối và thay cho bản dịch từng
mảnh.
Việc lưu hội thoại nằm ngoài hình: client gửi một yêu cầu REST tới service workspace sau khi hội thoại kết thúc.

![Hình 4.13. Biểu đồ tuần tự sinh biên bản](hinh/hinh-tuan-tu-sinh-bien-ban.png "cao 11 cm")

Trong Hình 4.13, credit được trừ trước khi gọi mô hình và hoàn lại nếu mô hình lỗi. Biên bản họp theo cùng luồng, với các lượt nói
lấy từ phòng họp.

![Hình 4.14. Biểu đồ tuần tự tham gia phòng họp](hinh/hinh-2-8-tuan-tu-tham-gia-hop.png "cao 22 cm")

Trong Hình 4.14, client mở `/ws/conference`, và `ConferenceGateway` chuyển mỗi sự kiện cho lớp phụ trách.
`ConferencePeerLifecycle` xử lý việc vào và rời phòng; `ConferenceSfuSignaling` chuyển tiếp các lượt đàm phán SDP tới Cloudflare.
Hình và tiếng đi thẳng giữa client và SFU của Cloudflare, còn phụ đề và giọng đọc bản dịch đi qua `/ws/conference`.

![Hình 4.15. Biểu đồ tuần tự mời thành viên vào nhóm](hinh/hinh-tuan-tu-moi-thanh-vien.png "cao 10 cm")

Trong Hình 4.15, cơ sở dữ liệu chỉ lưu giá trị băm của mã mời, còn mã gốc chỉ có trong email. Khi chấp nhận, hệ thống kiểm tra lại
email, hạn lời mời và số chỗ trong cùng một giao dịch với việc tạo `TeamMember`.

## 4.3. Kết luận chương

Chương 4 đã xác định chín tác nhân và 19 chức năng, mô tả các chức năng bằng năm biểu đồ use case và 13 kịch bản. Trên cơ sở đó,
hệ thống được chia thành năm service theo dữ liệu sở hữu, với cơ sở dữ liệu 27 bảng trong bốn schema, và các luồng chính được thể
hiện bằng sáu biểu đồ tuần tự. Chương 5 trình bày kiến trúc triển khai, việc cài đặt và kiểm thử hệ thống theo thiết kế này.
