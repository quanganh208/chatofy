# CHƯƠNG 4. CÀI ĐẶT, GIAO DIỆN VÀ KIỂM THỬ

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Số liệu kiểm thử lấy từ lần chạy CI 46274582046 trên main (commit a660e471, 29/11/2026).
- Nguồn: README.md, apps/mobile/README.md, docs/deployment-guide.md, .github/workflows/ci.yml, deploy.yml,
  extension-release.yml, docs/development-journey.md.
- [ẢNH 4.x] là chỗ cần chèn ảnh chụp màn hình; xem danh sách ở cuối file.
-->

Chương này trình bày môi trường phát triển và triển khai, quy trình tích hợp và triển khai liên tục, giao diện
của các chức năng chính, và kết quả kiểm thử hệ thống.

## 4.1 Môi trường phát triển và triển khai

### 4.1.1 Môi trường phát triển

Mã nguồn được quản lý trên GitHub dưới dạng một monorepo. Mọi thành phần không phải ứng dụng Node (PostgreSQL,
Redis, hai sidecar tiếng nói) chạy trong Docker, nên máy phát triển không cần cài Python hay PostgreSQL. Toàn bộ
cấu hình nằm trong một tệp `.env` ở thư mục gốc, được đọc bởi Docker Compose, API, web, Prisma và các bộ đo. Bảng 4.1 liệt kê các thành
phần của môi trường phát triển.

**Bảng 4.1. Môi trường phát triển**

| Thành phần                 | Phiên bản / công cụ                                |
| -------------------------- | -------------------------------------------------- |
| Node.js                    | 26 (theo CI)                                       |
| Trình quản lý gói          | pnpm, Turborepo                                    |
| Cơ sở dữ liệu              | PostgreSQL 16 (Docker, kèm extension `pg_trgm`)    |
| Bộ nhớ đệm                 | Redis (Docker)                                     |
| Sidecar tiếng nói          | Python, quản lý bằng `uv`, chạy trong Docker       |
| Máy phát triển và chạy thử | Intel Core i7-11700K, 8 nhân, 32 GB RAM, không GPU |

### 4.1.2 Môi trường triển khai

Hệ thống tự triển khai (_self-hosted_) trên một máy chủ. Hai bộ dịch vụ phát triển và production chạy song song
trên cùng máy nhưng tách biệt hoàn toàn về tên dự án Compose, cổng và volume dữ liệu. Mọi cổng production chỉ
lắng nghe trên `127.0.0.1`; truy cập từ Internet đi qua Cloudflare Tunnel, nên máy chủ không cần mở cổng nào ra
ngoài.

**Bảng 4.2. Hai bộ dịch vụ trên máy chủ**

| Dịch vụ                  | Phát triển             | Production                 |
| ------------------------ | ---------------------- | -------------------------- |
| PostgreSQL               | 127.0.0.1:5432         | 127.0.0.1:5433             |
| Redis                    | 127.0.0.1:6379         | 127.0.0.1:6380             |
| API                      | :3000 (chạy trực tiếp) | 127.0.0.1:4000 (container) |
| Web                      | :3001 (chạy trực tiếp) | 127.0.0.1:4001 (container) |
| local-stt                | 127.0.0.1:8002         | 127.0.0.1:8012             |
| local-tts                | 127.0.0.1:8003         | 127.0.0.1:8013             |
| Số luồng cho mỗi sidecar | 8                      | 4                          |

Trong các dịch vụ ở Bảng 4.2, sidecar STT production được cấp giới hạn bộ nhớ 5 GiB, vì khi bật nhận diện ngôn ngữ và tải đủ mô hình ba ngôn ngữ,
mức dùng đỉnh đo được là 4,4 GiB. Trọng số mô hình nằm trên ổ đĩa máy chủ và được gắn vào container ở chế độ chỉ
đọc.

## 4.2 Cài đặt hệ thống

Các bước cài đặt môi trường phát triển:

```bash
pnpm install                                  # cài phụ thuộc, sinh Prisma client
cp .env.example .env                          # tạo cấu hình
# đặt AUTH_JWT_SECRET, AUTH_SECRET và hai khoá CLOUDFLARE_REALTIME_APP_*
docker compose up -d --wait postgres redis    # khởi động cơ sở dữ liệu và Redis
pnpm --filter api exec prisma migrate deploy  # tạo lược đồ dữ liệu
pnpm dev                                      # chạy api, web và trình theo dõi của extension
```

Ở môi trường phát triển không cần cấu hình SMTP: liên kết xác thực email và đặt lại mật khẩu được in ra console của
API, nên toàn bộ luồng đăng ký, xác thực, đặt lại mật khẩu dùng được ngay. Trọng số mô hình tiếng nói được tải bằng
script của từng sidecar.

Ứng dụng di động chạy bằng `pnpm --filter mobile start` trên một bản build phát triển (_development build_) đã cài
sẵn trên điện thoại. Biến `EXPO_PUBLIC_API_BASE_URL` phải là địa chỉ mà điện thoại truy cập được (địa chỉ IP trong
mạng LAN hoặc API production), không phải `localhost`. Bản build phát triển chỉ cần build lại khi thêm mô-đun gốc;
thay đổi mã JavaScript được nạp lại qua Metro.

## 4.3 Tích hợp và triển khai liên tục

### 4.3.1 Quy trình tích hợp liên tục

Mỗi lần đẩy mã hoặc tạo pull request, GitHub Actions chạy workflow CI. Workflow phát hiện phần nào thay đổi để chỉ
chạy các job liên quan. Bảng 4.3 liệt kê các job.

**Bảng 4.3. Các job của workflow CI**

| Job                          | Nội dung                                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Lint                         | ESLint trên mọi workspace; lỗi nếu còn vi phạm sau khi tự sửa                                               |
| Type check                   | Kiểm tra kiểu TypeScript trên 16 tác vụ                                                                     |
| Test                         | Kiểm thử đơn vị của 11 package qua Turborepo                                                                |
| API e2e                      | Kiểm thử đầu-cuối API không cần cơ sở dữ liệu                                                               |
| API e2e (Postgres)           | Áp dụng migration lên PostgreSQL thật, kiểm tra migration khớp schema, chạy các bộ test cần cơ sở dữ liệu   |
| Build                        | Build mọi workspace, kiểm tra sản phẩm build, thử khởi động máy chủ web                                     |
| Extension e2e                | Build tiện ích, chạy kiểm thử trên Chromium thật bằng Playwright                                            |
| Display ITN gates            | Kiểm tra ITN không sinh chữ số bịa trên tập VIVOS, LibriSpeech và đạt tỷ lệ chữ số đúng trên tập round-trip |
| STT / TTS sidecar unit tests | Kiểm thử đơn vị hai sidecar Python                                                                          |
| Realtime replay              | Phát lại các lượt nói qua chính sách phân lượt và committer                                                 |
| Supply chain                 | Kiểm tra chuỗi cung ứng phụ thuộc                                                                           |

Ngoài CI, kho mã dùng husky và commitlint để buộc thông điệp commit theo chuẩn Conventional Commits, và lint-staged để
định dạng mã trước khi commit.

### 4.3.2 Quy trình triển khai liên tục

Workflow `deploy.yml` chỉ chạy khi workflow CI trên nhánh `main` thành công, và chỉ khi lần chạy CI đến từ một lần đẩy
lên `main` của chính kho mã (không chạy cho pull request, vì runner là máy tự quản). Các bước theo thứ tự:

```
checkout(commit đã qua CI) → kiểm tra prod.env → build image → tải trọng số mô hình
→ pg_dump (sao lưu) → migrate → khởi động lại dịch vụ → smoke test cục bộ → smoke test qua tunnel → gắn tag → dọn dẹp
```

Sao lưu cơ sở dữ liệu luôn chạy ngay trước migration và được kiểm tra không rỗng. Migration là một bước riêng: nếu thất
bại, các container cũ vẫn tiếp tục phục vụ. Smoke test qua tunnel kiểm tra cả chính sách bảo mật nội dung (CSP) của web,
vì một image web cũ vẫn trả trang 200 nhưng chặn mọi yêu cầu tới API. Hệ thống giữ 14 bản sao lưu gần nhất.

**Hoàn tác.** Lỗi mã được hoàn tác bằng cách chạy lại workflow triển khai với một commit cũ hơn. Lỗi migration được hoàn
tác bằng `pg_restore` từ bản sao lưu ngay trước đó, vì `prisma migrate deploy` chỉ đi tiến. Khi `main` chuyển sang trạng
thái lỗi, một workflow riêng gửi cảnh báo.

**Phát hành tiện ích.** Workflow `extension-release.yml` cũng chạy sau khi CI trên `main` thành công. Nếu phiên bản ghi
trong `apps/extension/package.json` chưa có bản phát hành `extension-vX.Y.Z`, workflow build tiện ích trỏ tới API và web
production, chạy các kiểm tra gói, rồi đăng tệp zip lên GitHub Releases. Mọi lần gộp mã khác đều bỏ qua bước này, nên tăng
số phiên bản chính là quyết định phát hành. Trang `/extension` của web đọc bản mới nhất từ GitHub Releases để người dùng tải
về và để tiện ích tự kiểm tra bản cập nhật.

**Ứng dụng di động** được build trên EAS (Expo Application Services) với hồ sơ `development`: bản iOS được ký ad hoc cho các
iPhone đã đăng ký, nên không cần máy Mac. Ứng dụng chưa có quy trình phát hành tự động lên kho ứng dụng.

## 4.4 Giao diện hệ thống

Web, ứng dụng di động và tiện ích dùng chung một bộ chuỗi giao diện ba ngôn ngữ (tiếng Việt, tiếng Anh và tiếng
Trung), và ngôn ngữ giao diện được lưu theo tài khoản nên lựa chọn ở một nơi được áp dụng ở mọi nơi. Giao diện web hỗ
trợ chế độ sáng và tối, và được kiểm tra ở ba kích thước 1440×900, 768×1024 và 375×812. Thiết kế tuân theo hai quy tắc
được kiểm tra tự động: mỗi trạng thái màn hình có tối đa một nút dùng màu nhấn chính, và tối đa hai bề mặt nổi (mục
4.5.3).

Mô tả trong mục này được đối chiếu với bản production ngày 30/11/2026. Ảnh và các màn hình chụp khi đối chiếu được lưu
trong thư mục `bang-chung/doi-chieu-giao-dien-261130/` của báo cáo. Sảnh chờ, phòng họp và màn hình kết thúc họp (Hình
4.8–4.10) không được đối chiếu lại vì phải tạo phòng họp mới trên production; các ảnh này chụp ngày 19/11 và 28/11/2026.

### 4.4.1 Trang giới thiệu

![Hình 4.1. Trang giới thiệu](anh/anh-4-1-trang-gioi-thieu.png)

Trang giới thiệu (Hình 4.1) trình bày sản phẩm, ba tình huống sử dụng và bảng giá (`/pricing`). Trang có dữ liệu có cấu trúc
(JSON-LD), sitemap và tệp `llms.txt` để công cụ tìm kiếm và trợ lý AI đọc được.

### 4.4.2 Đăng ký và đăng nhập

![Hình 4.2. Trang đăng nhập](anh/anh-4-2-dang-nhap.png)

Trên trang đăng nhập (Hình 4.2), người dùng đăng nhập bằng email và mật khẩu hoặc bằng tài khoản Google. Liên kết "Tạo tài khoản" dẫn tới trang đăng
ký; tài khoản chỉ được tạo khi người dùng bấm liên kết xác thực gửi qua email.

Trên màn hình rộng, các trang đăng nhập, đăng ký, quên mật khẩu, đặt lại mật khẩu và nhận lời mời nhóm chia đôi: bên
trái là khung thương hiệu (hình hoa sen, khẩu hiệu và ba lợi ích chính), bên phải là biểu mẫu. Trên màn hình hẹp, khung
thương hiệu được ẩn và chỉ còn biểu mẫu. Mỗi ô nhập có biểu tượng riêng, ô mật khẩu có nút hiện/ẩn, và trang đăng ký
cùng trang đặt lại mật khẩu hiện yêu cầu độ dài mật khẩu, tự đánh dấu khi đã đạt. Nút gửi hiện vòng xoay trong lúc chờ
phản hồi.

### 4.4.3 Dịch hội thoại

![Hình 4.3. Trang dịch một chiều](anh/anh-4-3-dich-mot-chieu.png)

![Hình 4.4. Trang dịch hai chiều trong lúc dịch](anh/anh-4-4-dich-hai-chieu.png)

Hình 4.3 là trang dịch một chiều khi chưa bắt đầu. Hình 4.4 được chụp trên production ở phút thứ hai của lần đo hội thoại 10 phút (mục 4.5.5). Đầu vào là giọng tổng hợp
tiếng Anh phát qua micro giả, nên mọi lượt đều nằm bên tiếng Anh; văn bản, bản dịch và nhãn ngôn ngữ trên ảnh là đầu ra
thật của hệ thống.

Thanh bên trái là điều hướng chính: dịch một chiều, dịch hai chiều, cuộc họp, lịch sử, bảng thuật ngữ, trang tải tiện
ích trình duyệt, cài đặt, cùng số credit còn lại. Thanh dưới cùng có dòng trạng thái nghe, nút bắt đầu hội thoại (nút
duy nhất dùng màu nhấn trên màn hình), ô chọn ngữ cảnh AI cho cuộc hội thoại, và các nút toàn màn hình, phụ đề, hiển thị.

Màn hình dịch gồm hai tấm: văn bản nguồn và bản dịch. Trong lúc người dùng nói, văn bản nguồn hiện dần theo từng lần cập
nhật, bản dịch tạm xuất hiện phía sau; khi lượt kết thúc, chữ tạm chuyển dần thành chữ chính thức thay vì bị thay thế đột
ngột. Bộ chọn ngôn ngữ nguồn có tuỳ chọn tự nhận diện. Nút đổi chiều dịch làm hai tấm hoán đổi vị trí.

### 4.4.4 Lịch sử hội thoại

![Hình 4.5. Trang lịch sử, tìm kiếm không dấu](anh/anh-4-5-lich-su.png)

![Hình 4.6. Chi tiết một hội thoại hai chiều, thẻ Biên bản](anh/anh-4-6-chi-tiet-hoi-thoai.png)

Trang lịch sử liệt kê các hội thoại đã lưu, tìm kiếm không phân biệt dấu tiếng Việt (nhờ chuẩn hoá văn bản ở cả phía ghi
và phía truy vấn, kết hợp chỉ mục trigram): trong Hình 4.5, từ khoá "ha noi" tìm ra hội thoại có cụm "ga tàu Hà Nội".
Trang chi tiết có hai thẻ. Thẻ Bản chép lời (khung bên phải của Hình 4.5) hiển thị từng lượt nói kèm thời điểm, văn bản
gốc và bản dịch; ở chế độ hai chiều, các lượt tiếng Việt và tiếng Anh xen kẽ và mỗi lượt được dịch sang ngôn ngữ còn
lại. Thẻ Biên bản (Hình 4.6) sinh biên bản bằng mô hình ngôn ngữ lớn từ các lượt nói, gồm tóm tắt, ý chính, quyết định
và việc cần làm kèm người phụ trách và hạn. Thanh phía trên cho phép nghe lại bản ghi âm của hội thoại.

### 4.4.5 Thuật ngữ và ngữ cảnh dịch

![Hình 4.7. Trang bảng thuật ngữ](anh/anh-4-7-thuat-ngu.png)

Mỗi bảng thuật ngữ (Hình 4.7) có ngôn ngữ nguồn, công tắc "Dùng khi dịch" và danh sách mục thuật ngữ kèm ghi chú. Khi bảng được
bật, các mục thuật ngữ được đưa vào lời nhắc dịch để tên riêng và thuật ngữ chuyên ngành được dịch nhất quán.

### 4.4.6 Họp video

![Hình 4.8. Sảnh chờ trước khi vào phòng họp](anh/anh-4-8-sanh-cho.png)

![Hình 4.9. Phòng họp](anh/anh-4-9-phong-hop.png)

<!-- Ghi chú: khung video màu xanh là camera giả lập của trình duyệt dùng khi chụp tự động. Nhóm có thể thay bằng
ảnh cuộc họp thật có hai người và phụ đề. -->

![Hình 4.10. Màn hình kết thúc cuộc họp kèm biên bản](anh/anh-4-10-ket-thuc-hop.png)

Sảnh chờ (Hình 4.8) cho xem trước camera, chọn tên hiển thị, ngôn ngữ nói, micro, camera và giọng đọc bản dịch. Trong phòng họp
(Hình 4.9), danh sách người tham gia ghi rõ ngôn ngữ của từng người; khung trò chuyện dịch tin nhắn theo ngôn ngữ của người đọc.
Thanh trên cùng có mã cuộc họp, mã QR và nút sao chép liên kết mời.

Trong phòng họp, mỗi người thấy phụ đề bằng ngôn ngữ của mình. Menu phụ đề và âm thanh cho phép tắt giọng đọc bản dịch
hoặc chỉ xem phụ đề. Người dùng điện thoại có thể vào phòng bằng cách quét mã QR. Thanh bên và khung chat có thể kéo để
đổi kích thước. Khi chủ phòng kết thúc họp, mọi người được chuyển tới màn hình kết thúc (Hình 4.10) với thời lượng,
danh sách người tham gia, cặp ngôn ngữ và biên bản do mô hình ngôn ngữ lớn sinh từ các lượt nói, gồm tóm tắt, ý chính,
quyết định và việc cần làm.

### 4.4.7 Tiện ích Chrome

![Hình 4.11. Khung dịch của tiện ích bản 0.6.1, dựng bằng bộ test e2e với dữ liệu mẫu](anh/anh-4-11-tien-ich-meet.png)

Hình 4.11 là ảnh do bộ test e2e của tiện ích (`apps/extension/e2e/run.mjs`) chụp: bản build 0.6.1 được nạp vào Chromium,
và khung dịch được dựng trên một trang giả lập địa chỉ Google Meet với ba lượt hội thoại mẫu của bộ test, không phải một
cuộc gọi thật. Giao diện tiện ích đang ở tiếng Anh. Ảnh dùng để minh hoạ bố cục khung dịch hiện tại.

<!-- TODO nhóm (tuỳ chọn): nếu muốn, thay Hình 4.11 bằng ảnh khung dịch trên một cuộc gọi Google Meet thật (làm mờ mã cuộc
họp), ghi đè anh/anh-4-11-tien-ich-meet.png và bỏ đoạn giải thích về dữ liệu mẫu ở trên. -->

Tiện ích thu âm thanh của tab cuộc gọi, nên dịch được lời của những người khác mà không bị lẫn với âm thanh phát ra.
Trong cuộc gọi, khung dịch nổi trên trang (Hình 4.11) là nơi điều khiển chính. Người dùng kéo thanh tiêu đề để di chuyển
khung và kéo góc để đổi kích thước; vị trí được nhớ theo từng trang. Thanh tiêu đề có nhãn đang ghi kèm thời gian đã
chạy, và khi thu gọn, khung còn lại một viên nhỏ nhấp nháy đỏ để người dùng luôn biết âm thanh đang được thu. Khung chứa
menu cặp ngôn ngữ và giọng đọc, công tắc dịch cả lời của chính người dùng, nút Dừng và một dải thông báo lỗi. Mỗi lượt có
bản dịch ở dòng trên và câu gốc ở dòng dưới; cỡ chữ, độ mờ nền, nhãn người nói và thời điểm có thể chỉnh. Chiều ngược lại
(dịch lời người dùng và phát vào cuộc gọi) được tắt mặc định.

Tiện ích không có ô nhập mật khẩu. Người dùng bấm "Đăng nhập trên web", đăng nhập trên trang Chatofy, và tiện ích nhận
phiên riêng của mình qua một mã dùng một lần (mục 2.8). Ngôn ngữ giao diện và các thiết lập giọng đọc (giọng theo từng
ngôn ngữ, tốc độ, âm lượng, nghe thử giọng) được đồng bộ với tài khoản. Lần đầu cài đặt, một trang chào mừng hướng dẫn từng
bước đăng nhập, chọn cặp ngôn ngữ và cấp quyền micro; các thiết lập chi tiết nằm ở trang cài đặt riêng.

Tiện ích được phát hành từ trang `/extension` của web dưới dạng tệp zip để cài ở chế độ nhà phát triển, vì Chrome trên
Windows và macOS từ chối tệp CRX tự lưu trữ. Khi có bản mới, cửa sổ tiện ích hiện nút Cập nhật; trang cập nhật tải tệp
zip, giải nén ngay trong trình duyệt, kiểm tra tệp manifest rồi ghi đè vào thư mục tiện ích mà người dùng đã chọn. Phiên
bản hiện tại là 0.6.1.

### 4.4.8 Cài đặt và credit

![Hình 4.12. Hộp thoại cài đặt, mục Tài khoản](anh/anh-4-12-cai-dat.png)

![Hình 4.13. Hộp thoại cài đặt, mục Điểm và gói](anh/anh-4-13-credit.png)

Cài đặt là một hộp thoại mở trên trang hiện tại (Hình 4.12), chia thành ba nhóm: cá nhân (chung, dịch), không gian làm việc (nhóm,
ngữ cảnh AI) và tài khoản (tài khoản, điểm và gói). Giao diện tiếng Việt gọi credit là "điểm". Mục Điểm và gói (Hình 4.13) hiển thị
số điểm còn lại, phân bổ giữa điểm của gói (làm mới mỗi tháng) và điểm nạp thêm (không hết hạn), cùng hai gói: Miễn phí
với 120 điểm mỗi tháng, và Pro với 600 điểm mỗi chu kỳ, giá 9,99 US$ mỗi tháng qua thẻ hoặc 249.000 đ cho 30 ngày qua
VietQR.

### 4.4.9 Ứng dụng di động

![Hình 4.14. Trang chủ của ứng dụng di động](anh/anh-4-14-di-dong-trang-chu.png)

![Hình 4.15. Dịch hai chiều trên ứng dụng di động](anh/anh-4-15-di-dong-dich.png)

![Hình 4.16. Thư viện: lịch sử hội thoại theo ngày](anh/anh-4-16-di-dong-thu-vien.png)

![Hình 4.17. Phòng họp trên ứng dụng di động](anh/anh-4-17-di-dong-phong-hop.png)

Hình 4.14–4.17 được chụp trên iPhone bằng bản build phát triển ngày 30/11 và 01/12/2026, ở chế độ sáng, tiếng Việt;
thanh trạng thái của điện thoại đã được cắt bỏ và mã cuộc họp trong Hình 4.17 đã được làm mờ.

Ứng dụng di động được viết bằng Expo (React Native) và dùng lại các package chung với web: hợp đồng dữ liệu
`@chatofy/types`, client API, client thời gian thực `@chatofy/realtime-client` (thu âm, phân lượt, phát âm thanh theo thứ
tự và hiệu ứng chữ hiện dần), chuỗi giao diện `@chatofy/i18n` và design token `@chatofy/ui`. Ứng dụng nói cùng giao thức
WebSocket `/ws/translate` và `/ws/conference` với web, nên dịch và họp trên điện thoại đi qua đúng luồng xử lý đã mô tả ở
Chương 3.

Ứng dụng có năm thẻ (Hình 4.14–4.17):

- **Trang chủ:** lời chào theo họ tên, số credit còn lại, bốn lối vào (dịch một chiều, dịch hai chiều, cuộc họp,
  thư viện) và ba hội thoại gần nhất.
- **Dịch:** hai trang dịch một chiều và hai chiều của web được gộp thành một màn với bộ chuyển chế độ. Nút micro lớn trong
  tầm ngón cái là nút màu nhấn duy nhất; khi đang dịch, nút này đổi thành Kết thúc, kèm Tạm dừng và Tiếp tục. Màn dịch có
  chip chọn ngữ cảnh AI và chế độ phụ đề toàn màn hình có thể xoay ngang. Khi đang dịch, thanh thẻ được ẩn và màn hình
  không tự tắt.
- **Cuộc họp:** sảnh chờ có camera xem trước; người dùng vào phòng bằng mã, bằng liên kết, hoặc quét mã QR hiển thị trên
  web. Trong phòng, lưới video lấp đầy màn hình, phụ đề dịch hiện ở dải dưới video, và các bảng trượt chứa tin nhắn, bản
  chép lời và danh sách người tham gia. Màn hình kết thúc có thời lượng, người tham gia và biên bản.
- **Thư viện:** lịch sử hội thoại nhóm theo ngày, tìm kiếm không dấu, bản chép lời và biên bản của từng hội thoại; bảng
  thuật ngữ cá nhân hoặc của nhóm.
- **Thêm:** cài đặt chung và cài đặt dịch, ngữ cảnh AI, nhóm và lời mời, tài khoản (ảnh đại diện, đổi mật khẩu), credit
  và thanh toán. Thanh toán bằng thẻ mở trong trình duyệt của ứng dụng; nạp bằng VietQR hiển thị mã ngay trong ứng dụng
  và tự theo dõi trạng thái đơn.

Ngôn ngữ giao diện lấy theo tài khoản, nên lựa chọn trên web được áp dụng cho điện thoại. Lời mời nhóm mở được từ liên kết
`chatofy://invite?token=…` và được giữ lại qua bước đăng nhập. Một vài chức năng của web chưa có trên điện thoại: nghe lại
bản ghi âm hội thoại, tải bản chép lời dạng Markdown hoặc SRT, và hiển thị mã QR trong phòng họp (thay bằng chia sẻ liên
kết mời).

Ứng dụng cần bản build phát triển vì các mô-đun âm thanh và WebRTC gốc không chạy trong Expo Go. Bản iOS được build trên
EAS và cài lên các iPhone đã đăng ký (mục 4.3.2). Ứng dụng chưa được phát hành lên App Store hay Google Play.

## 4.5 Kiểm thử

### 4.5.1 Chiến lược kiểm thử

Hệ thống được kiểm thử ở năm mức:

1. **Kiểm thử đơn vị** bằng Vitest cho các package TypeScript (riêng ứng dụng di động dùng trình chạy test có sẵn của
   Node) và bằng pytest cho hai sidecar Python.
2. **Kiểm thử đầu-cuối API**, gồm một bộ chạy trên PostgreSQL thật sau khi áp dụng toàn bộ migration.
3. **Kiểm thử trên trình duyệt thật** bằng Playwright: tiện ích Chrome trên Chromium; luồng dịch với micro được thay bằng
   tệp WAV, phần còn lại (AudioWorklet, bộ lấy mẫu lại, socket, giao diện) chạy thật.
4. **Kiểm thử phát lại** (_replay_): phát lại bản ghi hội thoại thật qua chính sách phân lượt, qua API dev hoặc
   production, để đo độ trễ, độ chính xác nhận diện ngôn ngữ và khả năng chịu rớt kết nối.
5. **Kiểm tra thiết kế tự động**: ngân sách màu nhấn, số bề mặt nổi, ngưỡng tương phản và tính nhất quán của design token
   được viết thành test.

### 4.5.2 Kết quả kiểm thử tự động

**Bảng 4.4. Kết quả kiểm thử trên CI (29/11/2026, nhánh `main`)**

| Bộ kiểm thử                | Số test đạt | Bỏ qua | Lỗi   |
| -------------------------- | ----------- | ------ | ----- |
| `web`                      | 2.558       | 0      | 0     |
| `api` (đơn vị)             | 2.125       | 0      | 0     |
| `extension` (đơn vị)       | 912         | 0      | 0     |
| `@chatofy/realtime-client` | 626         | 8      | 0     |
| `@chatofy/ai-providers`    | 416         | 0      | 0     |
| `mobile`                   | 266         | 0      | 0     |
| `@chatofy/types`           | 246         | 0      | 0     |
| `@chatofy/ui`              | 211         | 0      | 0     |
| `@chatofy/i18n`            | 55          | 0      | 0     |
| `@chatofy/api-client`      | 41          | 0      | 0     |
| Script gốc                 | 14          | 0      | 0     |
| API e2e                    | 67          | 12     | 0     |
| API e2e (PostgreSQL)       | 261         | 0      | 0     |
| Extension e2e (Chromium)   | 138         | 0      | 0     |
| Realtime replay            | 121         | 1      | 0     |
| Sidecar STT (pytest)       | 58          | 7      | 0     |
| Sidecar TTS (pytest)       | 100         | 0      | 0     |
| **Tổng**                   | **8.215**   | **28** | **0** |

Bảng 4.4 tổng hợp số test của từng bộ. Cả 13 job của workflow CI đều thành công. Lint và kiểm tra kiểu chạy sạch trên mọi workspace. So với lần chạy ngày
16/11/2026 (7.159 test), số test tăng thêm 1.056, phần lớn ở tiện ích (từ 271 lên 912 test đơn vị, từ 78 lên 138 test
e2e) sau khi tiện ích được làm lại giao diện và chuyển sang đăng nhập qua web.

Để so sánh, khi bắt đầu giai đoạn xây dựng luồng dịch tiếng nói (giữa tháng 7/2026) API có 82 test, ứng dụng web chưa có test và chưa có lint, và CI chỉ chạy lint,
kiểm tra kiểu và build. Việc bổ sung test cho web xuất phát từ một quan sát cụ thể: cả ba lỗi nghiêm trọng của một vòng phát
triển đều nằm trong mã phía client chưa có test, trong khi lint, kiểm tra kiểu và build đều xanh (mục 3.5.3).

### 4.5.3 Kiểm tra thiết kế tự động

Hai quy tắc thiết kế khó kiểm tra bằng mắt được viết thành test:

- **Ngân sách màu nhấn:** mỗi trạng thái màn hình ứng dụng (trang dịch, lịch sử, glossary, phòng họp, hộp thoại cài đặt…)
  có tối đa một nút tô màu nhấn chính. Trang giới thiệu cho phép tối đa một nút mỗi phần.
- **Số bề mặt nổi:** tối đa hai bề mặt nổi trên một màn hình.

Bảng các vi phạm đã biết được kiểm tra theo cả hai chiều: khi một vi phạm được sửa, test buộc phải xoá dòng tương ứng. Bảng
này hiện rỗng. Ngoài ra, các test kiểm tra ngưỡng tương phản của mọi cặp màu chữ–nền và sự đồng bộ của design token giữa
chế độ sáng và tối.

Giới hạn của cách làm này: môi trường test (happy-dom) không có mô hình hộp, nên căn lề, tràn khung và mọi thứ đo bằng pixel
vẫn phải kiểm tra ngoài test đơn vị. Mục 4.5.5 kiểm tra việc tràn ngang ở ba kích thước màn hình bằng trình duyệt thật.

Ứng dụng di động có một bộ kiểm tra riêng (`style-gate.test.ts`) đọc toàn bộ mã nguồn của ứng dụng: cấm mã màu viết tay,
cấm cách định kiểu cũ ngoài danh sách cho phép (danh sách này nay đã rỗng), và đếm tối đa một nút màu nhấn cho mỗi trạng
thái màn hình. Vì test chạy trên Node mà không dựng giao diện React Native, phép đếm nút màu nhấn chỉ là xấp xỉ bằng cách đọc
mã tĩnh, nên vẫn cần kiểm tra trên máy thật.

### 4.5.4 Kiểm thử khả năng chịu lỗi

**Rớt kết nối.** Bộ đo `benchmarks/socket-drop` dùng một proxy cắt kết nối phía trình duyệt ở giây thứ 45 trong khi giữ
nguyên phía API. Trên production, với cùng một bản ghi, hội thoại giữ được 19/19 lượt, trình duyệt kết nối lại một lần sau
593 ms và gửi lại lượt chưa được trả lời. Cơ chế heartbeat 15 giây giải phóng socket chết sau khoảng 30 giây.

**Quá tải sidecar.** Khi chạy đồng thời một phiên tự nhận diện và hai phiên hai chiều, sidecar STT nhận 20.632 yêu cầu và không
trả lỗi 503 nào. Năm socket hai chiều mở cùng lúc từ một tài khoản nhận một phiên hai chiều và bốn phiên một chiều có ghi lý do
giới hạn, không phát sinh lỗi.

**Hạn mức dịch máy.** Test đơn vị mô phỏng nhà cung cấp trả lỗi 429 và kiểm tra hệ thống chờ đúng thời gian yêu cầu, chuyển sang
mô hình dự phòng, và vẫn giữ văn bản nguồn khi việc dịch thất bại.

### 4.5.5 Kiểm thử trên production

Ngày 30/11/2026, nhóm chạy thêm ba đợt kiểm thử trên bản production để có số liệu cho các yêu cầu phi chức năng chưa
được đo riêng. Các kịch bản dùng Playwright điều khiển Chromium và đăng nhập bằng một tài khoản thử của nhóm.
Kịch bản và kết quả thô (mọi sự kiện WebSocket của lần đo 10 phút, kết quả từng lần tải trang) được lưu trong
thư mục `bang-chung/kiem-thu-production-261130/` của báo cáo.

**Hội thoại liên tục 10 phút.** Trình duyệt mở trang dịch hai chiều Việt–Anh và dùng micro giả phát lặp lại một tệp âm
thanh dài 53 giây, gồm 8 câu tiếng Anh, mỗi câu cách nhau 2,5 giây. Tệp được tạo bằng bộ tổng hợp giọng nói có sẵn của
Windows, nên đây là giọng máy chứ không phải giọng người. Kịch bản ghi lại mọi kết nối WebSocket và thời điểm đến của
từng sự kiện. Kết quả sau 601 giây:

- Hội thoại không bị kết thúc và không có sự kiện `server.error` nào. Hội thoại được lưu vào lịch sử với 103 lượt và bản
  ghi âm dài 10 phút 01 giây.
- Kết nối WebSocket bị đóng hai lần, ở giây thứ 184 và 474 tính từ lúc bắt đầu. Lần thứ nhất, client thử nối lại hai lần
  không thành rồi nối lại được sau 7,0 giây; lần thứ hai nối lại sau 0,6 giây. Sau mỗi lần nối lại, client gửi lại các
  lượt chưa được trả lời (tổng cộng ba lượt), và cả ba đều có bản dịch, nên không lượt nói nào bị mất. Khoảng trống dài
  nhất giữa hai văn bản cuối liên tiếp là 17,9 giây, rơi vào lần rớt thứ nhất. Phép đo này không xác định được nguyên
  nhân của hai lần rớt.
- Văn bản tạm được cập nhật với khoảng cách trung vị 332 ms giữa hai lần (p95 442 ms, 581 khoảng). Văn bản tạm đầu tiên
  của một lượt đến sau trung vị 522 ms kể từ khi lượt được mở.
- Từ lúc client gửi lệnh chốt lượt tới khung âm thanh dịch đầu tiên: trung vị 1.466 ms, p95 2.518 ms (102 lượt). Con số
  này không gồm thời gian client chờ khoảng lặng trước khi chốt lượt, nên không so trực tiếp được với độ trễ đầu-cuối
  ở Bảng 4.5.
- Lịch sử ghi nhận hai người nói dù chỉ có một giọng: phần gán người nói đã tách nhầm ít nhất một lượt.

Đây là một lần đo, với giọng máy và một kết nối mạng, nên nó cho thấy cơ chế tự nối lại hoạt động trong một hội thoại
dài, chứ chưa đủ để ước lượng tần suất rớt kết nối.

**Giao diện ở ba ngôn ngữ và ba độ rộng màn hình.** Kịch bản tải 5 trang công khai (`/`, `/pricing`, `/extension`,
`/login`, `/register`) với cookie ngôn ngữ lần lượt là `vi`, `en`, `zh`, ở chế độ sáng và tối, tại 375×812, 768×1024 và
1440×900, tổng cộng 90 lần tải. Mọi trang trả mã 200, thuộc tính `lang` của trang khớp ngôn ngữ đã chọn, tiêu đề đổi đúng
ngôn ngữ, và không trang nào cuộn ngang. Sau khi đăng nhập, 5 màn hình ứng dụng (dịch một chiều, dịch hai chiều, lịch sử,
bảng thuật ngữ, họp) được kiểm tra ở ba độ rộng và hai chế độ (30 lần tải), cũng không màn hình nào cuộn ngang.

Độ tương phản được chấm bằng quy tắc `color-contrast` của axe-core 4.10.2, theo ngưỡng WCAG 2.1 mức AA. Trang công khai
được chấm ở độ rộng 375 và 1440, màn hình ứng dụng ở cả ba độ rộng. Kết quả là 0 vi phạm trên 3.972 nút chữ (2.936 của
trang công khai, 1.036 của màn hình ứng dụng). Có 206 nút axe không tự tính được độ tương phản; các nút này chưa được
kiểm chứng tự động. Ứng dụng di động không nằm trong đợt kiểm tra này.

**Test tự động cho bảo mật và giới hạn tải.** Nhóm chạy lại riêng 11 tệp test đơn vị của API: xác thực WebSocket khi bắt
tay, lưu và xoay vòng refresh token (gồm phát hiện token bị dùng lại), đăng nhập tiện ích bằng mã dùng một lần, xác
minh token Google, thu hồi phiên khi đổi mật khẩu, kiểm tra vai trò trong nhóm, trả 404 khi đọc hội thoại của người
khác, và giới hạn lượt dịch đồng thời. Cả 119 test đều đạt.

### 4.5.6 Đối chiếu tiêu chí thành công và yêu cầu phi chức năng

Bảng 4.5 đối chiếu từng yêu cầu phi chức năng ở Bảng 2.3, cùng tiêu chí thử nghiệm người dùng ở phần Mở đầu, với bằng
chứng hiện có. Một yêu cầu chỉ được đánh giá "Đạt" khi có phép đo hoặc test kiểm chứng trực tiếp.

**Bảng 4.5. Đối chiếu kết quả với tiêu chí thành công và yêu cầu phi chức năng**

| Yêu cầu                                         | Bằng chứng                                                                                                                                                                                                                                      | Đánh giá                                    |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Độ trễ tới âm thanh dịch đầu tiên dưới 2 s      | Phòng thí nghiệm: 907 ms p50, 1.582 ms p95. Production, giọng thật: 1,54 s p50 khi dùng lại bản dịch suy đoán, 2,16 s khi không                                                                                                                  | Đạt trong phòng thí nghiệm; đạt một phần trên production |
| Văn bản tạm cập nhật mỗi 300 ms                 | Production (mục 4.5.5): khoảng cách trung vị 332 ms, p95 442 ms                                                                                                                                                                                  | Đạt một phần (chậm hơn mục tiêu 32 ms)      |
| Hội thoại 10 phút không bị rớt                  | Production, 601 s liên tục: hội thoại không bị kết thúc; 2 lần rớt kết nối tự nối lại sau 7,0 s và 0,6 s, 3 lượt được gửi lại và đều có bản dịch; lưu đủ 103 lượt. Phép đo cắt kết nối có chủ ý (mục 4.5.4): giữ 19/19 lượt                     | Đạt (một lần đo, giọng máy)                 |
| Ít nhất 70% lượt không có lỗi nghiêm trọng      | 77,8% lượt không có lỗi nghiêm trọng nào, kể cả lỗi nghe (162 lượt, 17 hội thoại). Bổ sung ngữ cảnh cho hậu biên tập giảm lỗi dịch nghiêm trọng chiều Việt → Anh từ 23,7% xuống 1,3%                                                             | Đạt                                         |
| Tối đa 6 lượt đồng thời, vượt mức thì từ chối   | Khi chưa giới hạn nhánh họp, hai người nói trong phòng làm `/translate` bị từ chối 112/112 lượt; sau khi giới hạn nhánh họp ở 4/6, `/translate` thông 4/4 lượt trong 5 lần chạy (mục 3.9.2). Test giới hạn lượt đồng thời đạt                   | Đạt; chưa đo theo số người dùng đồng thời   |
| Nhận dạng và tổng hợp tiếng nói chạy cục bộ     | Nhận dạng, nhận diện ngôn ngữ và tổng hợp tiếng nói chạy trên CPU của máy chủ; chỉ dịch máy và tóm tắt gọi dịch vụ đám mây (Bảng 3.1)                                                                                                            | Đạt                                         |
| Bảo mật                                         | 119/119 test bảo mật chạy lại ngày 30/11/2026 (mục 4.5.5), nằm trong 8.215 test của CI. Chưa có kiểm thử xâm nhập độc lập                                                                                                                        | Đạt ở mức test tự động                      |
| Riêng tư                                        | Lịch sử và bản ghi âm chỉ đọc được qua API có xác thực, theo chủ sở hữu (test trả 404 với người khác đạt). Tệp ghi âm nằm trong bucket đọc công khai, chỉ được bảo vệ bằng khoá ngẫu nhiên 64 bit (mục 2.8)                                     | Đạt một phần                                |
| Thêm ngôn ngữ chỉ cần một mục registry          | Mọi cặp ngôn ngữ được suy ra từ một danh sách (mục 2.4.2). Chưa thử thêm ngôn ngữ thứ tư                                                                                                                                                         | Chưa kiểm chứng                             |
| Ba ngôn ngữ giao diện, ba độ rộng, tương phản AA | 90 lần tải trang công khai ở ba ngôn ngữ và 30 lần tải màn hình ứng dụng, ba độ rộng, hai chế độ: tiêu đề đổi đúng ngôn ngữ, không trang nào cuộn ngang; axe: 0 vi phạm tương phản trên 3.972 nút chữ, 206 nút chưa tự xác định được (mục 4.5.5). Ứng dụng di động chưa đo                          | Đạt trên web                                |
| 120 credit miễn phí mỗi tháng, chặn khi hết     | Đã triển khai sổ cái credit, đo theo giây, không mở lượt mới khi dưới 1 credit                                                                                                                                                                  | Đạt                                         |
| Người dùng thử tự cài đặt và dùng không cần hỗ trợ | Chưa tổ chức thử nghiệm người dùng                                                                                                                                                                                                           | Chưa kiểm chứng                             |

## 4.6 Kết luận

Chương 4 đã trình bày môi trường triển khai tự quản với hai bộ dịch vụ tách biệt, quy trình CI gồm 13 job, quy trình triển
khai có sao lưu trước migration và quy trình phát hành tiện ích, giao diện của các chức năng chính trên web, tiện ích Chrome và
ứng dụng di động, và kết quả kiểm thử. Tại thời điểm viết báo cáo, hệ thống có 8.215 test tự động đều đạt, các quy tắc thiết
kế được kiểm tra bằng test, và một hội thoại liên tục 10 phút trên production đã tự phục hồi sau hai lần rớt kết nối mà không
mất lượt nào. Trong 12 yêu cầu ở Bảng 4.5, bảy yêu cầu đạt, ba yêu cầu đạt một phần (độ trễ trên production, nhịp cập
nhật văn bản tạm, riêng tư của bản ghi âm), và hai yêu cầu chưa được kiểm chứng: khả năng thêm ngôn ngữ mới và thử nghiệm
với người dùng.

<!--
Đã chụp (19/11/2026, bản local, 1440×900, chế độ sáng, tiếng Việt, tài khoản thử demo.baocao@example.com):
4.1, 4.8, 4.9, 4.12 — thư mục anh/. 4.3, 4.7, 4.13 chụp lại 30/11/2026 trên production (tài khoản thử B22DCCN748), khi đối chiếu mô tả giao diện. 4.2 chụp lại 29/11/2026 trên production. 4.4 chụp 30/11/2026 trên production trong lần đo 10 phút (giọng tổng hợp tiếng Anh). 4.11 thay ngày 30/11/2026 bằng ảnh của bộ test e2e tiện ích (bản 0.6.1, dữ liệu mẫu). 4.5, 4.6, 4.10, 4.11 chụp ngày 28/11/2026 trên production (1440×881, riêng 4.6 ở 1440×900, tài khoản thử B22DCCN748, dữ liệu từ kịch bản đọc thật); mã cuộc họp trong 4.11 đã được làm mờ.
Danh sách ảnh ban đầu:
4.1 /  ·  4.2 /login  ·  4.3 /translate/one-way khi đang dịch  ·  4.4 /translate/two-way khi đang dịch
4.5 /history  ·  4.6 /history/[id]  ·  4.7 /glossary  ·  4.8 /conference sảnh  ·  4.9 phòng họp 2 người có phụ đề
4.10 màn hình kết thúc họp  ·  4.11 popup extension trên Google Meet  ·  4.12 hộp thoại cài đặt  ·  4.13 trang credit
Cập nhật 30/11/2026 theo main a660e471: 4.2 đã chụp lại trên production (1440×900, bố cục chia đôi). Còn cần chụp lại
4.11 (khung dịch mới của tiện ích, cần cuộc gọi Meet thật) và chụp mới 4.14–4.17 trên iPhone (xem ghi chú ở mục 4.4.9).
-->
