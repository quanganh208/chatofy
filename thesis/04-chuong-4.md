# CHƯƠNG 4. CÀI ĐẶT, GIAO DIỆN VÀ KIỂM THỬ

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Số liệu kiểm thử lấy từ lần chạy CI 46696674932 trên main (commit df603891, 01/12/2026).
- Nguồn: README.md, apps/mobile/README.md, docs/deployment-guide.md, .github/workflows/ci.yml, deploy-k8s.yml,
  extension-release.yml, docs/development-journey.md.
- [ẢNH 4.x] là chỗ cần chèn ảnh chụp màn hình; xem danh sách ở cuối file.
-->

Chương này trình bày môi trường phát triển và triển khai, quy trình tích hợp và triển khai liên tục, giao diện
của các chức năng chính, và kết quả kiểm thử hệ thống.

## 4.1 Môi trường phát triển và triển khai

### 4.1.1 Môi trường phát triển

Mã nguồn là một monorepo trên GitHub. Mọi thành phần không phải ứng dụng Node (PostgreSQL, Redis, hai sidecar tiếng
nói) chạy trong Docker, và toàn bộ cấu hình nằm trong một tệp `.env` ở thư mục gốc. Bảng 4.1 liệt kê các thành phần
của môi trường phát triển.

**Bảng 4.1. Môi trường phát triển**

| Thành phần                 | Phiên bản / công cụ                                |
| -------------------------- | -------------------------------------------------- |
| Node.js                    | 26 (theo CI)                                       |
| Trình quản lý gói          | pnpm, Turborepo                                    |
| Cơ sở dữ liệu              | PostgreSQL 16 (Docker, kèm extension `pg_trgm`)    |
| Bộ nhớ đệm                 | Redis (Docker)                                     |
| Sidecar tiếng nói          | Python, quản lý bằng `uv`, chạy trong Docker       |
| Máy phát triển và chạy thử | Intel Core i7-11700K, 8 nhân, 32 GB RAM, không GPU |

_Nguồn: nhóm thực hiện._

### 4.1.2 Môi trường triển khai

Hệ thống tự triển khai (_self-hosted_). Trước ngày 01/12/2026, toàn bộ API chạy như một ứng dụng nguyên khối trên một
máy bằng Docker Compose. Từ ngày đó, production chạy trên một cụm K3s gồm hai node nối với nhau qua Tailscale
(Bảng 4.2); lần chuyển đổi mất khoảng 12 phút ngừng dịch vụ. Mỗi service là một bản phát hành Helm riêng, image được ghim
theo commit, và mạng giữa các pod chặn mặc định, chỉ mở cho đúng cặp gọi. Truy cập từ Internet đi qua Cloudflare
Tunnel tới Traefik trên máy đám mây, nên không máy nào mở cổng ra ngoài.

**Bảng 4.2. Hai node của cụm K3s**

| Thành phần          | Máy đám mây                                                                         | Máy tại chỗ                                                     |
| ------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Phần cứng           | OCI A1 (arm64), 4 OCPU, 24 GB RAM, Singapore                                        | Intel Core i7-11700K (amd64), 32 GB RAM                         |
| Pod                 | identity, workspace, billing, conference, web, PostgreSQL 16, Redis 8, cloudflared | realtime-translate, local-stt, local-tts                        |
| Bộ nhớ đo 01/12     | Cả node dùng 2,8 GiB                                                                | local-stt 3,4 GiB, local-tts 1,9 GiB, realtime-translate 92 MiB |

_Nguồn: nhóm thực hiện._

Hai sidecar tiếng nói được cấp cố định 8,25 CPU logic (STT) và 6 CPU logic (TTS), với giới hạn bộ nhớ lần lượt 5 GiB
và 4 GiB. i7-11700K có 8 nhân, 16 luồng; sau khi giữ lại 1,5 CPU cho hệ điều hành và K3s và 0,25 CPU cho
realtime-translate, hai sidecar dùng toàn bộ phần còn lại. Ngày 07/12/2026, 1,75 CPU được chuyển từ STT sang TTS, vì
trong cuộc họp ba ngôn ngữ mỗi lượt nói được tổng hợp đồng thời hai giọng và với 4,25 CPU bộ tổng hợp bị giới hạn CPU. Trọng số mô hình được gắn vào pod ở chế độ chỉ đọc. Máy tại chỗ được gắn taint
`site=onprem:NoSchedule` nên chỉ nhận các pod của đường tiếng nói; mọi pod khác chạy trên máy đám mây. Mỗi pod trên máy
đám mây đều có giới hạn bộ nhớ, tổng cộng khoảng 4 GiB, nên nếu phát sinh chi phí, máy này có thể hạ xuống 2 OCPU / 12 GB
(trong hạn mức miễn phí của OCI) mà không phải thiết kế lại; việc hạ cấu hình cần khởi động lại máy nên hệ thống sẽ ngừng
trong thời gian ngắn.

## 4.2 Cài đặt hệ thống

Môi trường phát triển được dựng bằng các bước: `pnpm install`; `pnpm --filter api prisma:generate` (sinh bốn Prisma
client); tạo `.env` từ `.env.example` và đặt `AUTH_JWT_SECRET`, `AUTH_JWT_PRIVATE_KEY` (sinh bằng
`apps/api/scripts/generate-jwt-keypair.mts`), `AUTH_SECRET` và `CLOUDFLARE_REALTIME_APP_*`;
`docker compose up -d --wait postgres redis`; `pnpm --filter api prisma:migrate` (áp dụng bốn chuỗi migration); và
`pnpm dev`. Khi phát triển, năm service chạy chung một tiến trình, mỗi service vẫn dùng schema riêng. Không cần SMTP,
vì liên kết xác thực email được in ra console của API. Ứng dụng di động chạy bằng `pnpm --filter mobile start` trên
một bản build phát triển đã cài sẵn, với `EXPO_PUBLIC_API_BASE_URL` là địa chỉ mà điện thoại truy cập được (không phải
`localhost`).

## 4.3 Tích hợp và triển khai liên tục

### 4.3.1 Quy trình tích hợp liên tục

Mỗi lần đẩy mã hoặc tạo pull request, GitHub Actions chạy workflow CI và chỉ chạy các job liên quan tới phần thay đổi.
Bảng 4.3 liệt kê các job. Hai workflow khác build image cho từng service (amd64 và arm64) và kiểm tra các Helm chart.
Ngoài CI, husky, commitlint và lint-staged kiểm tra thông điệp commit và định dạng mã.

**Bảng 4.3. Các job của workflow CI**

| Job                          | Nội dung                                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Detect changes               | Xác định phần mã thay đổi để chỉ chạy các job liên quan                                                     |
| Lint                         | ESLint trên mọi workspace; lỗi nếu còn vi phạm sau khi tự sửa                                               |
| Type check                   | Kiểm tra kiểu TypeScript trên 10 workspace                                                                  |
| Test                         | Kiểm thử đơn vị của 10 workspace qua Turborepo và các script gốc                                            |
| API e2e                      | Kiểm thử đầu-cuối API không cần cơ sở dữ liệu                                                               |
| API e2e (Postgres)           | Áp dụng migration lên PostgreSQL thật, kiểm tra migration khớp schema, chạy các bộ test cần cơ sở dữ liệu   |
| Build                        | Build mọi workspace, kiểm tra sản phẩm build, thử khởi động máy chủ web                                     |
| Extension e2e                | Build tiện ích, chạy kiểm thử trên Chromium thật bằng Playwright                                            |
| Display ITN gates            | Kiểm tra ITN không sinh chữ số bịa trên tập VIVOS, LibriSpeech và đạt tỷ lệ chữ số đúng trên tập round-trip |
| TTS sidecar unit tests       | Kiểm thử đơn vị sidecar tổng hợp tiếng nói (Python)                                                         |
| STT sidecar unit tests       | Kiểm thử đơn vị sidecar nhận dạng tiếng nói (Python)                                                        |
| Realtime replay              | Phát lại các lượt nói qua chính sách phân lượt và committer                                                 |
| Supply chain                 | Kiểm tra chuỗi cung ứng phụ thuộc                                                                           |
| API image                    | Build image của một service và kiểm tra image chỉ chứa mã của service đó                                   |

_Nguồn: nhóm thực hiện._

### 4.3.2 Quy trình triển khai liên tục

Workflow `deploy-k8s.yml` chạy khi CI và workflow build image trên `main` đều thành công, và chỉ triển khai lại các
service có đầu vào thay đổi. Với mỗi service, các bước theo thứ tự:

```
sao lưu schema của service → hook chatofy-migrate chạy migration → helm upgrade (image ghim theo commit) → smoke test
```

Ngoài bản sao lưu trước mỗi lần triển khai, cơ sở dữ liệu được sao lưu 6 giờ một lần, mã hoá bằng `age` và giữ 56 bản
trong một bucket R2 riêng tư; khoá giải mã chỉ nằm trên máy của người vận hành. Lỗi mã được hoàn tác bằng
`rollback-service.sh`, quay một service về bản Helm trước và đặt "giữ triển khai" để lần đẩy mã kế tiếp không tự triển
khai đè. Lỗi migration được hoàn tác bằng `pg_restore` schema đó từ bản sao lưu trước khi triển khai.

Workflow `extension-release.yml` cũng chạy sau CI: nếu phiên bản trong `apps/extension/package.json` chưa có bản phát
hành `extension-vX.Y.Z`, nó build tiện ích trỏ tới production và đăng tệp zip lên GitHub Releases, nên tăng số phiên
bản chính là quyết định phát hành. Ứng dụng di động được build trên EAS (Expo Application Services) với hồ sơ
`development`; bản iOS được ký ad hoc cho các iPhone đã đăng ký và chưa có quy trình phát hành lên kho ứng dụng.

## 4.4 Giao diện hệ thống

Web, ứng dụng di động và tiện ích dùng chung một bộ chuỗi giao diện tiếng Việt, tiếng Anh và tiếng Trung; ngôn ngữ
giao diện lưu theo tài khoản. Giao diện web có chế độ sáng và tối, và tuân theo hai quy tắc được kiểm tra tự động: mỗi
trạng thái màn hình có tối đa một nút màu nhấn và tối đa hai bề mặt nổi (mục 4.5.3). Mô tả trong mục này được đối
chiếu với production ngày 30/11/2026 (ảnh đối chiếu ở `bang-chung/doi-chieu-giao-dien-261130/`). Phần họp video
(mục 4.4.4) được đối chiếu với mã nguồn bản hiện tại. Hình 4.1, 4.8, 4.9 và 4.12 chụp lại trên production ngày
03–04/12/2026 (mã cuộc họp trong Hình 4.9 đã được làm mờ). Riêng ô chọn ngữ cảnh AI ở thanh dưới trang dịch được
sửa ngày 07/12/2026, sau khi chụp Hình 4.3 và 4.4 (mục 4.4.2).

### 4.4.1 Trang giới thiệu, đăng ký và đăng nhập

![Hình 4.1. Trang giới thiệu](anh/anh-4-1-trang-gioi-thieu.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

![Hình 4.2. Trang đăng nhập](anh/anh-4-2-dang-nhap.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

Trang giới thiệu (Hình 4.1) trình bày sản phẩm, ba tình huống sử dụng và bảng giá; trang có dữ liệu có cấu trúc
(JSON-LD), sitemap và tệp `llms.txt`. Trên trang đăng nhập (Hình 4.2), người dùng đăng nhập bằng email và mật khẩu
hoặc tài khoản Google. Trên màn hình rộng, các trang tài khoản chia đôi: khung thương hiệu bên trái, biểu mẫu bên phải;
trên màn hình hẹp chỉ còn biểu mẫu. Trang đăng ký hiện yêu cầu độ dài mật khẩu và tự đánh dấu khi đã đạt.

### 4.4.2 Dịch hội thoại

![Hình 4.3. Trang dịch một chiều](anh/anh-4-3-dich-mot-chieu.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

![Hình 4.4. Trang dịch hai chiều trong lúc dịch](anh/anh-4-4-dich-hai-chieu.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

Hình 4.3 là trang dịch một chiều khi chưa bắt đầu. Hình 4.4 được chụp trên production ở phút thứ hai của lần đo hội
thoại 10 phút (mục 4.5.5); đầu vào là giọng tổng hợp tiếng Anh qua micro giả, còn văn bản, bản dịch và nhãn ngôn ngữ
là đầu ra thật của hệ thống.

Thanh bên trái gồm dịch một chiều, dịch hai chiều, cuộc họp, lịch sử, bảng thuật ngữ, trang tải tiện ích, cài đặt và
số credit còn lại. Thanh dưới có trạng thái nghe, nút bắt đầu (nút màu nhấn duy nhất), ô chọn ngữ cảnh AI (khi tài khoản đã có
ngữ cảnh), và các nút toàn màn hình, phụ đề, hiển thị. Từ ngày 07/12/2026, tên ngữ cảnh nằm ngay trong ô chọn và ô thẳng
hàng với các nút khác; ghi chú "không đổi được khi đang chạy" chuyển lên dòng trạng thái, và trên màn hình hẹp ô này ẩn
khi đang dịch, nên khác Hình 4.3 và 4.4. Màn hình dịch gồm hai tấm, văn bản nguồn và bản dịch; chữ tạm chuyển dần thành chữ
chính thức khi lượt kết thúc. Bộ chọn ngôn ngữ nguồn có tuỳ chọn tự nhận diện; nút đổi chiều hoán đổi hai tấm.

### 4.4.3 Lịch sử hội thoại, thuật ngữ và ngữ cảnh dịch

![Hình 4.5. Trang lịch sử, tìm kiếm không dấu](anh/anh-4-5-lich-su.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

![Hình 4.6. Chi tiết một hội thoại hai chiều, thẻ Biên bản](anh/anh-4-6-chi-tiet-hoi-thoai.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

![Hình 4.7. Trang bảng thuật ngữ](anh/anh-4-7-thuat-ngu.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

Trang lịch sử tìm kiếm không phân biệt dấu (chuẩn hoá văn bản ở cả phía ghi và phía truy vấn, kết hợp chỉ mục
trigram): trong Hình 4.5, từ khoá "ha noi" tìm ra cụm "ga tàu Hà Nội". Trang chi tiết có thẻ Bản chép lời (từng lượt
kèm thời điểm, văn bản gốc và bản dịch) và thẻ Biên bản (Hình 4.6: tóm tắt, ý chính, quyết định, việc cần làm), cùng
thanh nghe lại bản ghi âm. Mỗi bảng thuật ngữ (Hình 4.7) có ngôn ngữ nguồn, công tắc "Dùng khi dịch" và danh sách mục
thuật ngữ; khi bật, các mục được đưa vào lời nhắc dịch để tên riêng và thuật ngữ được dịch nhất quán.

### 4.4.4 Họp video

![Hình 4.8. Sảnh chờ trước khi vào phòng họp](anh/anh-4-8-sanh-cho.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

![Hình 4.9. Phòng họp](anh/anh-4-9-phong-hop.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

![Hình 4.10. Màn hình kết thúc cuộc họp kèm biên bản](anh/anh-4-10-ket-thuc-hop.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

Sảnh chờ (Hình 4.8) cho xem trước camera kèm thanh mức âm micro, và chọn tên hiển thị, ngôn ngữ nói, micro, camera và
giọng đọc bản dịch. Trong phòng họp (Hình 4.9), thanh trên có mã cuộc họp, mã QR để vào từ điện thoại, nút sao chép
liên kết mời và nút ẩn hoặc hiện danh sách người tham gia; danh sách ghi ngôn ngữ của từng người, mỗi người thấy phụ đề
bằng ngôn ngữ của mình, và khung tin nhắn dịch tin nhắn sang ngôn ngữ của người đọc. Thanh dưới có nút micro, camera,
menu âm thanh và phụ đề (bật phụ đề, cỡ chữ, âm lượng tiếng gốc) và nút Rời họp. Người bấm Rời họp được chuyển tới màn
hình kết thúc (Hình 4.10) với thời lượng, người tham gia, cặp ngôn ngữ và biên bản cuộc họp, sao chép hoặc tạo lại
được. Chủ phòng kết thúc phòng qua API `DELETE /conference/:id`; khi đó mọi người còn trong phòng cũng được chuyển tới
màn hình này. Web và ứng dụng di động hiện chưa có nút gọi API đó.

### 4.4.5 Tiện ích Chrome

![Hình 4.11. Khung dịch của tiện ích bản 0.7.1, dựng bằng bộ test e2e với dữ liệu mẫu](anh/anh-4-11-tien-ich-meet.png)

_Nguồn: nhóm chụp từ bộ test e2e của tiện ích._

Hình 4.11 do bộ test e2e của tiện ích chụp ngày 03/12/2026: bản build 0.7.1 nạp vào Chromium, khung dịch dựng trên một trang giả lập
địa chỉ Google Meet với ba lượt hội thoại mẫu, giao diện tiếng Anh. Tiện ích thu âm thanh của tab cuộc gọi; khung dịch
nổi trên trang kéo được, đổi được cỡ, thu gọn thành một viên nhỏ nhấp nháy đỏ khi đang thu, và chứa menu cặp ngôn ngữ,
giọng đọc, công tắc dịch lời của chính người dùng (tắt mặc định) và nút Dừng. Tiện ích không có ô nhập mật khẩu mà
đăng nhập qua web bằng mã dùng một lần (mục 2.8); thiết lập giọng đọc đồng bộ với tài khoản. Tiện ích phát hành ở trang
`/extension` dưới dạng tệp zip cài ở chế độ nhà phát triển, vì Chrome trên Windows và macOS từ chối tệp đóng gói tiện ích (CRX) tự lưu trữ;
trang cập nhật tự tải, giải nén và ghi đè bản mới. Từ bản 0.7.0 (hiện tại 0.7.1), người dùng chọn ngôn ngữ theo người
nói (mình nói gì, người khác nói gì; phía người khác có thể để tự nhận diện), và lựa chọn được nhớ theo từng phòng họp
trên máy. Nếu ba lượt liên tiếp, mỗi lượt từ 2 giây, được nhận diện là ngôn ngữ đích với độ tin cậy từ 0,9 trở lên, máy
chủ gửi gợi ý `server.language.mismatch` và khung dịch đề nghị đổi cặp ngôn ngữ, không tự đổi.

<!-- TODO nhóm (tuỳ chọn): thay Hình 4.11 bằng ảnh khung dịch trên một cuộc gọi Google Meet thật (làm mờ mã cuộc họp),
ghi đè anh/anh-4-11-tien-ich-meet.png và bỏ câu giải thích về dữ liệu mẫu ở trên. -->

### 4.4.6 Cài đặt và credit

![Hình 4.12. Hộp thoại cài đặt, mục Chung](anh/anh-4-12-cai-dat.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

![Hình 4.13. Hộp thoại cài đặt, mục Điểm và gói](anh/anh-4-13-credit.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

Cài đặt là một hộp thoại (Hình 4.12) chia ba nhóm: cá nhân (chung, dịch), không gian làm việc (nhóm, ngữ cảnh AI) và
tài khoản (tài khoản, điểm và gói); giao diện tiếng Việt gọi credit là "điểm". Mục Chung (Hình 4.12) chọn chế độ màu
sáng, tối hoặc theo hệ thống, chọn ngôn ngữ giao diện (cũng là ngôn ngữ của email Chatofy gửi) và đặt lại mọi tuỳ chọn
về mặc định; các tuỳ chọn được đồng bộ trên mọi thiết bị của người dùng. Mục Điểm và gói (Hình 4.13) hiện số
điểm còn lại, phân bổ giữa điểm của gói (làm mới mỗi tháng) và điểm nạp thêm (không hết hạn), cùng hai gói: Miễn phí
với 120 điểm mỗi tháng, và Pro với 600 điểm mỗi chu kỳ, giá 9,99 US$ mỗi tháng qua thẻ hoặc 249.000 đ cho 30 ngày qua
VietQR.

### 4.4.7 Ứng dụng di động

![Hình 4.14. Trang chủ của ứng dụng di động](anh/anh-4-14-di-dong-trang-chu.png) ![Hình 4.15. Dịch hai chiều trên ứng dụng di động](anh/anh-4-15-di-dong-dich.png)

_Nguồn: nhóm chụp trên ứng dụng Chatofy chạy trên iPhone._

![Hình 4.16. Thư viện: lịch sử hội thoại theo ngày](anh/anh-4-16-di-dong-thu-vien.png) ![Hình 4.17. Phòng họp trên ứng dụng di động](anh/anh-4-17-di-dong-phong-hop.png)

_Nguồn: nhóm chụp trên ứng dụng Chatofy chạy trên iPhone._

Hình 4.14–4.17 được chụp trên iPhone bằng bản build phát triển ngày 30/11 và 01/12/2026 (đã cắt thanh trạng thái, làm
mờ mã cuộc họp), trước đợt đồng bộ giao diện ứng dụng di động với web ngày 05/12/2026; bố cục chung không đổi, còn
danh sách dưới đây mô tả theo mã nguồn bản hiện tại. Ứng dụng viết bằng Expo, dùng lại các package chung với web và nói cùng giao thức `/ws/translate`,
`/ws/conference`, nên dịch và họp trên điện thoại đi qua đúng luồng xử lý của Chương 3. Ứng dụng có năm thẻ:

- **Trang chủ:** lời chào, số credit, bốn lối vào (dịch một chiều, dịch hai chiều, cuộc họp, thư viện) và ba hội
  thoại gần nhất.
- **Dịch:** một màn có bộ chuyển chế độ một chiều và hai chiều; nút micro lớn là nút màu nhấn duy nhất; có chip ngữ
  cảnh AI và chế độ phụ đề toàn màn hình.
- **Cuộc họp:** vào phòng bằng mã, liên kết hoặc quét mã QR trên web; bước chuẩn bị có xem trước camera và thanh mức âm
  micro; trong phòng có lưới video, dải phụ đề, mã QR và nút sao chép liên kết mời, bảng trượt cho tin nhắn, bản chép
  lời và người tham gia; màn hình kết thúc có biên bản cuộc họp.
- **Thư viện:** lịch sử theo ngày, tìm kiếm không dấu, nghe lại bản ghi âm theo từng lượt, xuất bản chép lời (TXT,
  Markdown, SRT) hoặc bản ghi âm, bảng thuật ngữ cá nhân hoặc của nhóm.
- **Thêm:** cài đặt, ngữ cảnh AI, nhóm, tài khoản, credit và thanh toán (thẻ hoặc VietQR).

<!-- TODO nhóm (ghi 06/12/2026): chụp lại Hình 4.15–4.17 trên bản build sau đợt đồng bộ giao diện 05/12/2026 (màn dịch,
thư viện, phòng họp đã đổi), rồi bỏ cụm "trước đợt đồng bộ giao diện ... bản hiện tại" ở đoạn trên. -->

Bộ thu âm gốc trên điện thoại không tự khuếch đại như trình duyệt, nên từ ngày 07/12/2026 ứng dụng khuếch đại phần mềm
tối đa +14 dB cho cả trang dịch lẫn phòng họp (mục 3.9.2). Chưa có trên điện thoại: chọn micro (thư viện WebRTC gốc chỉ dùng micro mặc định của hệ thống) và nút kết thúc phòng cho
chủ phòng (giống web, mục 4.4.4). Ứng dụng cần bản build
phát triển vì các module âm thanh và WebRTC gốc không chạy trong Expo Go, và chưa được phát hành lên kho ứng dụng.

## 4.5 Kiểm thử

### 4.5.1 Chiến lược kiểm thử

Hệ thống được kiểm thử ở năm mức: (1) kiểm thử đơn vị bằng Vitest, trình chạy test của Node (ứng dụng di động) và
pytest (hai sidecar); (2) kiểm thử đầu-cuối API, gồm một bộ chạy trên PostgreSQL thật; (3) kiểm thử trên trình duyệt
thật bằng Playwright, với micro thay bằng tệp WAV; (4) kiểm thử phát lại bản ghi hội thoại thật qua API để đo độ trễ,
nhận diện ngôn ngữ và khả năng chịu rớt kết nối; (5) kiểm tra thiết kế tự động.

### 4.5.2 Kết quả kiểm thử tự động

**Bảng 4.4. Kết quả kiểm thử trên CI (01/12/2026, nhánh `main`)**

| Bộ kiểm thử                | Số test đạt | Bỏ qua | Lỗi   |
| -------------------------- | ----------- | ------ | ----- |
| `web`                      | 2.614       | 0      | 0     |
| `api` (đơn vị)             | 2.339       | 0      | 0     |
| `extension` (đơn vị)       | 1.100       | 0      | 0     |
| `@chatofy/realtime-client` | 626         | 8      | 0     |
| `@chatofy/ai-providers`    | 426         | 0      | 0     |
| `mobile`                   | 266         | 0      | 0     |
| `@chatofy/types`           | 256         | 0      | 0     |
| `@chatofy/ui`              | 194         | 0      | 0     |
| `@chatofy/i18n`            | 55          | 0      | 0     |
| `@chatofy/api-client`      | 41          | 0      | 0     |
| Script gốc                 | 16          | 0      | 0     |
| API e2e                    | 105         | 12     | 0     |
| API e2e (PostgreSQL)       | 319         | 0      | 0     |
| Extension e2e (Chromium)   | 139         | 0      | 0     |
| Realtime replay            | 121         | 1      | 0     |
| Sidecar STT (pytest)       | 58          | 7      | 0     |
| Sidecar TTS (pytest)       | 100         | 0      | 0     |
| **Tổng**                   | **8.775**   | **28** | **0** |

_Nguồn: lần chạy CI 46696674932 trên GitHub Actions, ngày 01/12/2026._

Bảng 4.4 tổng hợp số test của từng bộ. Cả 14 job của workflow CI đều thành công; lint và kiểm tra kiểu chạy sạch trên mọi
workspace. So với lần chạy ngày 29/11/2026 (8.215 test), số test tăng thêm 560, phần lớn ở tiện ích (từ 912 lên 1.100
test đơn vị) và API (từ 2.125 lên 2.339 test đơn vị, từ 261 lên 319 test e2e trên PostgreSQL) khi API được tách thành
năm service.

Để so sánh, khi bắt đầu giai đoạn xây dựng luồng dịch tiếng nói (giữa tháng 7/2026) API có 82 test, ứng dụng web chưa có test và chưa có lint, và CI chỉ chạy lint,
kiểm tra kiểu và build. Việc bổ sung test cho web xuất phát từ một quan sát cụ thể: cả ba lỗi nghiêm trọng của một vòng phát
triển đều nằm trong mã phía client chưa có test, trong khi lint, kiểm tra kiểu và build đều xanh (mục 3.5.3).

### 4.5.3 Kiểm tra thiết kế tự động

Hai quy tắc thiết kế được viết thành test: mỗi trạng thái màn hình ứng dụng có tối đa một nút màu nhấn chính (trang giới
thiệu: một nút mỗi phần), và tối đa hai bề mặt nổi. Bảng vi phạm đã biết được kiểm tra theo cả hai chiều (sửa một vi
phạm thì test buộc xoá dòng tương ứng) và hiện rỗng. Các test khác kiểm tra ngưỡng tương phản của mọi cặp màu chữ–nền
và sự đồng bộ design token giữa chế độ sáng và tối. Môi trường test (happy-dom) không có mô hình hộp, nên việc tràn
khung được kiểm tra bằng trình duyệt thật ở mục 4.5.5. Ứng dụng di động có bộ kiểm tra riêng (`style-gate.test.ts`) cấm
mã màu viết tay và đếm nút màu nhấn bằng cách đọc mã tĩnh, nên phép đếm này chỉ là xấp xỉ.

### 4.5.4 Kiểm thử khả năng chịu lỗi

**Rớt kết nối.** Bộ đo `benchmarks/socket-drop` cắt kết nối phía trình duyệt ở giây thứ 45: trên production, hội thoại
giữ được 19/19 lượt, trình duyệt kết nối lại sau 593 ms và gửi lại lượt chưa được trả lời; heartbeat 15 giây giải phóng
socket chết sau khoảng 30 giây. **Quá tải sidecar.** Chạy đồng thời một phiên tự nhận diện và hai phiên hai chiều,
sidecar STT nhận 20.632 yêu cầu và không trả lỗi 503 nào; năm socket hai chiều mở cùng lúc từ một tài khoản nhận một
phiên hai chiều và bốn phiên một chiều có ghi lý do giới hạn. **Hạn mức dịch máy.** Test đơn vị mô phỏng lỗi 429 và kiểm
tra hệ thống chờ đúng thời gian, chuyển sang mô hình dự phòng và vẫn giữ văn bản nguồn khi dịch thất bại.

### 4.5.5 Kiểm thử trên production

Ngày 30/11/2026, khi production còn chạy bản nguyên khối, nhóm chạy ba đợt kiểm thử bằng Playwright với một tài khoản thử; kịch bản và kết quả
thô nằm trong `bang-chung/kiem-thu-production-261130/`.

**Hội thoại liên tục 10 phút.** Trình duyệt mở trang dịch hai chiều và dùng micro giả phát lặp lại 8 câu tiếng Anh (53
giây, cách nhau 2,5 giây) do bộ tổng hợp giọng nói của Windows tạo, tức là giọng máy. Sau 601 giây:

- Hội thoại không bị kết thúc, không có `server.error` nào, và được lưu với 103 lượt cùng bản ghi âm dài 10 phút 01 giây.
- Kết nối WebSocket bị đóng hai lần (giây thứ 184 và 474) và tự nối lại sau 7,0 giây và 0,6 giây; ba lượt chưa được trả
  lời được gửi lại và đều có bản dịch, nên không mất lượt nào. Khoảng trống dài nhất giữa hai lần nhận văn bản chính thức là 17,9 giây.
  Phép đo không xác định được nguyên nhân rớt.
- Văn bản tạm cập nhật với khoảng cách trung vị 332 ms (p95 442 ms, 581 khoảng); văn bản tạm đầu tiên đến sau trung vị
  522 ms kể từ khi mở lượt.
- Từ lệnh chốt lượt tới khung âm thanh dịch đầu tiên: trung vị 1.466 ms, p95 2.518 ms (102 lượt), chưa gồm thời gian
  chờ khoảng lặng nên không so trực tiếp với độ trễ đầu-cuối.
- Lịch sử ghi hai người nói dù chỉ có một giọng: phần gán người nói đã tách nhầm ít nhất một lượt.

Một lần đo với giọng máy cho thấy cơ chế tự nối lại hoạt động trong hội thoại dài, nhưng chưa đủ để ước lượng tần suất rớt.

**Giao diện.** 5 trang công khai được tải với ba ngôn ngữ, hai chế độ sáng và tối, ở 375×812, 768×1024 và 1440×900 (90
lần tải), và 5 màn hình ứng dụng sau đăng nhập ở ba độ rộng và hai chế độ (30 lần tải): mọi trang trả mã 200, thuộc tính
`lang` và tiêu đề đổi đúng ngôn ngữ, không trang nào cuộn ngang. Quy tắc `color-contrast` của axe-core 4.10.2 (WCAG 2.1
mức AA) cho 0 vi phạm trên 3.972 nút chữ (2.936 của trang công khai, 1.036 của màn hình ứng dụng); 206 nút axe không tự tính được, nên chưa được kiểm chứng tự động. Ứng dụng di
động không nằm trong đợt này.

**Test bảo mật và giới hạn tải.** Chạy lại 11 tệp test đơn vị của API (xác thực WebSocket, xoay vòng và phát hiện dùng
lại refresh token, đăng nhập tiện ích, xác minh token Google, thu hồi phiên khi đổi mật khẩu, vai trò nhóm, trả 404 khi
đọc hội thoại của người khác, giới hạn lượt đồng thời): 119/119 test đạt.

**Khi tách service (30/11–01/12/2026).** Điều kiện để chuyển là độ trễ tới âm thanh đầu tiên (đo ở client, p50) không
chậm hơn bản nguyên khối quá 100 ms. Độ trễ ở đây tính từ lúc client gửi lệnh chốt lượt tới lúc nhận khung âm thanh dịch
đầu tiên, gồm cả hai chiều đi qua mạng, và gộp mọi lượt của cả hai chiều dịch, dù bản dịch suy đoán có được dùng lại hay
không. Vì thời gian tới token đầu tiên của nhà cung cấp dịch có lúc lệch tới 275 ms giữa hai lần đo cách nhau 25 phút, hai
bản được đo xen kẽ theo thứ tự nguyên khối, tách, tách, nguyên khối (5 bản ghi, mỗi bản 81 lượt, có đọc bản dịch): bản
tách nhanh hơn ở mọi cặp 67–137 ms, gộp lại 2.410/4.367 ms so với 2.522/5.293 ms (p50/p95). Các số này chỉ dùng để so hai
bản với nhau. Chúng không so được với mốc 2 giây hay với số 1,54 s và 2,16 s ở mục 3.5.4, vốn đo phía máy chủ, chỉ cho
chiều Việt → Anh và tách riêng lượt dùng lại hay không dùng lại bản dịch suy đoán. Đường đi Cloudflare → Singapore → máy tại chỗ làm thời gian mạng tăng khoảng 35 ms. Trên môi trường thử trước
khi chuyển: tắt máy tại chỗ thì mọi chức năng trừ `/ws/translate` vẫn chạy và socket dịch bị từ chối (503) trong vòng 1
giây; mất Tailscale 10 giây không làm đứt lượt đang chạy; thu hồi phiên đóng cả hai loại socket trong 0,3–1,1 giây. Sau
khi chuyển, một trong ba lần thử dịch có đọc bản dịch bị từ chối 503 ở bước bắt tay vì không gọi được identity. Đo từ pod
realtime-translate, khoảng 1,5% kết nối mới mất một gói DNS khi phân giải địa chỉ identity qua Tailscale, và thư viện C
trong image chỉ gửi lại gói đó sau 2,5 giây, quá thời hạn 1,5 giây của lời gọi. Lời gọi tới identity được sửa để thử lại
một lần khi không nhận được trả lời (mục 2.4.3).

### 4.5.6 Đối chiếu tiêu chí thành công và yêu cầu phi chức năng

Bảng 4.5 đối chiếu từng yêu cầu phi chức năng ở Bảng 2.3, cùng tiêu chí thử nghiệm người dùng ở phần Mở đầu, với bằng
chứng hiện có; một yêu cầu chỉ được đánh giá "Đạt" khi có phép đo hoặc test kiểm chứng trực tiếp.

**Bảng 4.5. Đối chiếu kết quả với tiêu chí thành công và yêu cầu phi chức năng**

| Yêu cầu                                         | Bằng chứng                                                                                                                                                                                                                                      | Đánh giá                                    |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Độ trễ tới âm thanh dịch đầu tiên dưới 2 s      | Phòng thí nghiệm: 907 ms p50, 1.582 ms p95. Production, giọng thật: 1,54 s p50 khi dùng lại bản dịch suy đoán, 2,16 s khi không. Họp video: 1,38–1,43 s p50, đo trước khi thêm đệm phát 500 ms ngày 07/12/2026 (ước tính thêm khoảng 0,44 s), chưa đo lại                                                                                                                  | Đạt trong phòng thí nghiệm; đạt một phần trên production |
| Văn bản tạm cập nhật mỗi 300 ms                 | Production (mục 4.5.5): khoảng cách trung vị 332 ms, p95 442 ms                                                                                                                                                                                  | Đạt một phần (chậm hơn mục tiêu 32 ms)      |
| Hội thoại 10 phút không kết thúc, không mất lượt | Production, 601 s liên tục: hội thoại không bị kết thúc; 2 lần rớt kết nối tự nối lại sau 7,0 s và 0,6 s, 3 lượt được gửi lại và đều có bản dịch; lưu đủ 103 lượt. Phép đo cắt kết nối có chủ ý (mục 4.5.4): giữ 19/19 lượt                     | Đạt (một lần đo, giọng máy)                 |
| Ít nhất 70% lượt không có lỗi nghiêm trọng      | 77,8% lượt không có lỗi nghiêm trọng nào, kể cả lỗi nghe (162 lượt, 17 hội thoại). Bổ sung ngữ cảnh cho hậu biên tập giảm lỗi dịch nghiêm trọng chiều Việt → Anh từ 23,7% xuống 1,3%                                                             | Đạt                                         |
| Tối đa 6 lượt đồng thời, vượt mức thì từ chối   | Khi chưa giới hạn nhánh họp, hai người nói trong phòng làm `/translate` bị từ chối 112/112 lượt trong 5 trên 6 lần chạy; sau khi giới hạn nhánh họp ở 4/6, `/translate` thông 4/4 lượt trong 5 lần chạy (mục 3.9.2). Test giới hạn lượt đồng thời đạt                   | Đạt; chưa đo theo số người dùng đồng thời   |
| Nhận dạng và tổng hợp tiếng nói chạy cục bộ     | Nhận dạng, nhận diện ngôn ngữ và tổng hợp tiếng nói chạy trên CPU của máy chủ; chỉ dịch máy và tóm tắt gọi dịch vụ đám mây (Bảng 3.1)                                                                                                            | Đạt                                         |
| Bảo mật                                         | 119/119 test bảo mật chạy lại ngày 30/11/2026 (mục 4.5.5), nằm trong 8.775 test của CI. Chưa có kiểm thử xâm nhập độc lập                                                                                                                        | Đạt ở mức test tự động                      |
| Riêng tư                                        | Lịch sử và bản ghi âm chỉ đọc được qua API có xác thực, theo chủ sở hữu (test trả 404 với người khác đạt). Tệp ghi âm nằm trong bucket đọc công khai, chỉ được bảo vệ bằng khoá ngẫu nhiên 64 bit (mục 2.8)                                     | Đạt một phần                                |
| Thêm ngôn ngữ chỉ cần một mục registry          | Mọi cặp ngôn ngữ được suy ra từ một danh sách (mục 2.4.2). Chưa thử thêm ngôn ngữ thứ tư                                                                                                                                                         | Chưa kiểm chứng                             |
| Ba ngôn ngữ giao diện, ba độ rộng, tương phản AA | 90 lần tải trang công khai ở ba ngôn ngữ và 30 lần tải màn hình ứng dụng, ba độ rộng, hai chế độ: tiêu đề đổi đúng ngôn ngữ, không trang nào cuộn ngang; axe: 0 vi phạm tương phản trên 3.972 nút chữ, 206 nút chưa tự xác định được (mục 4.5.5). Ứng dụng di động chưa đo                          | Đạt trên web                                |
| 120 credit miễn phí mỗi tháng, chặn khi hết     | Đã triển khai sổ cái credit, đo theo giây, không mở lượt mới khi dưới 1 credit                                                                                                                                                                  | Đạt                                         |
| Người dùng thử tự cài đặt và dùng không cần hỗ trợ | Chưa tổ chức thử nghiệm người dùng                                                                                                                                                                                                           | Chưa kiểm chứng                             |

_Nguồn: nhóm tổng hợp từ các kết quả ở Chương 3 và Chương 4._

## 4.6 Kết luận

Chương 4 đã trình bày môi trường triển khai tự quản trên cụm K3s hai node, quy trình CI gồm 14 job, quy trình triển khai
từng service có sao lưu trước migration và quy trình phát hành tiện ích, giao diện của các chức năng chính trên web, tiện ích Chrome và
ứng dụng di động, và kết quả kiểm thử. Tại thời điểm viết báo cáo, hệ thống có 8.775 test tự động đều đạt, các quy tắc thiết
kế được kiểm tra bằng test, và một hội thoại liên tục 10 phút trên production đã tự phục hồi sau hai lần rớt kết nối mà không
mất lượt nào. Trong 12 yêu cầu ở Bảng 4.5, bảy yêu cầu đạt, ba yêu cầu đạt một phần (độ trễ trên production, nhịp cập
nhật văn bản tạm, riêng tư của bản ghi âm), và hai yêu cầu chưa được kiểm chứng: khả năng thêm ngôn ngữ mới và thử nghiệm
với người dùng.

<!--
Nguồn gốc ảnh chương 4 (cập nhật 03/12/2026):
- 4.1, 4.12: chụp lại 04/12/2026 trên production (1440×900, sáng, tiếng Việt; 4.12 chụp mục Chung để không lộ email;
  script ở bang-chung/doi-chieu-giao-dien-261203/).
- 4.8, 4.9: chụp lại 03/12/2026 trên production (main df603891, 1440×900, camera giả, micro im lặng, mã cuộc họp làm mờ;
  script ở bang-chung/doi-chieu-giao-dien-261203/).
- 4.2: chụp lại 29/11/2026 trên production. 4.3, 4.7, 4.13: chụp lại 30/11/2026 trên production khi đối chiếu giao diện.
- 4.4: production 30/11/2026, lần đo 10 phút (giọng tổng hợp tiếng Anh).
- 4.5, 4.6, 4.10: production 28/11/2026 (tài khoản thử B22DCCN748); 4.10 khớp nhãn hiện tại.
- 4.11: bộ test e2e tiện ích bản 0.7.1, 03/12/2026, dữ liệu mẫu.
- 4.14–4.17: nhóm chụp trên iPhone, 01/12/2026.
-->
