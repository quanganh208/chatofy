# CHƯƠNG 5. CÀI ĐẶT VÀ KIỂM THỬ

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Số liệu kiểm thử lấy từ lần chạy CI 46696674932 trên main (commit df603891, 01/12/2026).
- Nguồn: README.md, apps/mobile/README.md, docs/deployment-guide.md, .github/workflows/ci.yml, deploy-k8s.yml,
  extension-release.yml, docs/development-journey.md.
- [ẢNH 4.x] là chỗ cần chèn ảnh chụp màn hình; xem danh sách ở cuối file.
-->

Chương này trình bày việc cài đặt hệ thống đã thiết kế ở Chương 4: môi trường phát triển, kiến trúc
triển khai, cách tích hợp giải pháp AI, các biện pháp bảo mật, quy trình tích hợp và triển khai liên tục, giao diện của các chức năng chính, và kết quả kiểm thử hệ thống.

## 5.1. Môi trường phát triển, triển khai và tích hợp giải pháp AI

### 5.1.1. Môi trường phát triển

Mã nguồn là một monorepo (pnpm, Turborepo) trên GitHub, gồm ba nhóm thư mục. `apps/` chứa bốn ứng dụng: `api`, `web`,
`extension` và `mobile`. `packages/` chứa các thư viện dùng chung, trong đó có `types` (schema zod của mọi endpoint và sự kiện),
`ai-providers` (giao diện tới các mô hình), `realtime-client` (thu âm, phân lượt, phát âm thanh) và `i18n`. `services/` chứa hai
sidecar Python `local-stt` và `local-tts`. Vì API và client dùng chung một schema, đổi hợp đồng dữ liệu sẽ gây lỗi biên dịch ở
mọi nơi dùng nó.

Mã của mỗi service nằm trong `apps/api/src/services/<service>/` và chỉ được import thư mục của mình cùng phần dùng chung `libs/`;
ESLint kiểm tra quy tắc này. Bảng 5.1 liệt kê các công cụ của môi trường phát triển.

**Bảng 5.1. Môi trường phát triển**

| Thành phần                 | Phiên bản / công cụ                                |
| -------------------------- | -------------------------------------------------- |
| Node.js                    | 26 (theo CI)                                       |
| Trình quản lý gói          | pnpm, Turborepo                                    |
| Cơ sở dữ liệu              | PostgreSQL 16 (Docker, kèm extension `pg_trgm`)    |
| Bộ nhớ đệm                 | Redis (Docker)                                     |
| Sidecar tiếng nói          | Python, quản lý bằng `uv`, chạy trong Docker       |
| Máy phát triển và chạy thử | Intel Core i7-11700K, 8 nhân, 32 GB RAM, không GPU |

### 5.1.2. Cài đặt hệ thống

Môi trường phát triển được dựng theo các bước:

1. Cài các gói phụ thuộc bằng `pnpm install` và sinh bốn Prisma client bằng `pnpm --filter api prisma:generate`.
2. Tạo tệp `.env` ở thư mục gốc từ `.env.example` và điền các khoá bắt buộc.
3. Chạy `docker compose up -d --wait postgres redis`, rồi áp dụng bốn chuỗi migration bằng `pnpm --filter api prisma:migrate`.
4. Chạy `pnpm dev:all` để khởi động hai sidecar tiếng nói, API và các ứng dụng. Lần đầu, lệnh này tải khoảng 1,7 GB trọng số mô
   hình.

Khi phát triển, năm service chạy chung một tiến trình, và liên kết xác thực email được in ra console nên không cần máy chủ gửi
thư. Ứng dụng di động chạy bằng `pnpm --filter mobile start` trên một bản build phát triển đã cài sẵn.

### 5.1.3. Kiến trúc triển khai

![Hình 5.1. Kiến trúc tổng thể của hệ thống Chatofy](hinh/hinh-2-5-kien-truc-tong-the.png)

Hệ thống tự triển khai (_self-hosted_) trên một cụm K3s gồm hai máy nối với nhau qua Tailscale (Hình 5.1, Bảng 5.2). Máy tại chỗ
chạy realtime-translate cạnh hai sidecar tiếng nói, vì phần này cần CPU của máy đó và đặt chung thì âm thanh không phải đi qua
WAN hai lần; mọi phần khác chạy trên máy đám mây. Truy cập từ Internet đi qua Cloudflare Tunnel tới Traefik trên máy đám mây, nên
không máy nào mở cổng ra ngoài. Tệp nằm trên Cloudflare R2, còn hình và tiếng của cuộc họp đi qua Cloudflare Realtime SFU.

**Bảng 5.2. Hai node của cụm K3s**

| Thành phần          | Máy đám mây                                                                         | Máy tại chỗ                                                     |
| ------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Phần cứng           | OCI A1 (arm64), 4 OCPU, 24 GB RAM, Singapore                                        | Intel Core i7-11700K (amd64), 32 GB RAM                         |
| Pod                 | identity, workspace, billing, conference, web, PostgreSQL 16, Redis 8, cloudflared  | realtime-translate, local-stt, local-tts                        |
| Bộ nhớ đo 01/12     | Cả node dùng 2,8 GiB                                                                | local-stt 3,4 GiB, local-tts 1,9 GiB, realtime-translate 92 MiB |

Cụm được dựng theo các bước: cài K3s trên máy đám mây; cho máy tại chỗ tham gia cụm bằng một token có hạn 2 giờ; gắn nhãn và taint
để máy tại chỗ chỉ nhận các pod của đường tiếng nói; tạo các Secret từ tệp ngoài kho mã (mẫu ở Phụ lục 2); rồi cài PostgreSQL,
Redis, phần định tuyến và từng service bằng Helm. Image được ghim theo commit. Mạng giữa các pod chặn mặc định, chỉ mở cho đúng
cặp gọi.

Hai sidecar được cấp cố định 8,25 CPU logic (STT) và 6 CPU logic (TTS), với giới hạn bộ nhớ 5 GiB và 4 GiB. Cùng phần dành cho hệ
điều hành, K3s và realtime-translate, chúng dùng hết 16 luồng của máy tại chỗ.

**Bảng 5.3. Ảnh hưởng khi một phần của hệ thống gặp sự cố**

| Thành phần gặp sự cố         | Người dùng thấy                                                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Máy tại chỗ                  | Không dịch được (503); đăng nhập, lịch sử, thuật ngữ và nhóm vẫn chạy; họp video vẫn có hình và tiếng nhưng không có bản dịch                          |
| Mạng Tailscale giữa hai máy  | Không mở được lượt dịch mới; lượt đang chạy dừng sau lần giữ chỗ credit kế tiếp; chức năng trên máy đám mây vẫn chạy                                   |
| Máy đám mây                  | Ngừng toàn hệ thống, vì máy này giữ cơ sở dữ liệu và cổng vào từ Internet                                                                              |
| identity không trả lời       | Các yêu cầu cần xác thực nhận 503 cho tới khi identity hoạt động lại                                                                                  |

Trong Bảng 5.3, hai trường hợp đầu đã được diễn tập trước khi chuyển từ bản nguyên khối sang kiến trúc này ngày 01/12/2026 (mục
5.4.5). Đổi lại, mỗi kết nối dịch thêm khoảng 35 ms đường mạng, và việc vận hành gồm tám bản phát hành Helm cùng bốn chuỗi
migration thay cho một ứng dụng.

### 5.1.4. Tích hợp giải pháp AI

Các mô hình chọn ở Chương 3 (Bảng 3.14) được tích hợp theo hai cách. Mô hình tiếng nói chạy trong hai sidecar cạnh service
realtime-translate và được gọi qua HTTP trong mạng nội bộ; mô hình ngôn ngữ lớn được gọi qua API của nhà cung cấp. Bảng 5.4 cho
biết mỗi thành phần chạy ở đâu và được gọi qua giao diện nào của package `ai-providers`.

**Bảng 5.4. Vị trí các thành phần AI trong hệ thống**

| Thành phần | Mô hình | Nơi chạy | Service gọi (giao diện) |
| --- | --- | --- | --- |
| Nhận dạng tiếng nói | Zipformer-30M và ZipFormer-150M (vi; bản 150M chỉ cho dòng hiển thị), Parakeet-TDT-0.6B-v2 (en), Paraformer-zh (zh) | `local-stt` (cổng 8002) | realtime-translate (`SttProvider`) |
| Nhận diện ngôn ngữ | Whisper base | `local-stt` | realtime-translate (`SttProvider`) |
| Nhận diện người nói | CAM++ | `local-stt` | realtime-translate (`SpeakerEmbeddingProvider`) |
| Dấu câu và viết hoa | Dewpoint (vi), CT-Transformer (zh) | `local-stt` | realtime-translate (`DisplayRestorer`) |
| Chữ số (ITN) | Luật tất định | Trong realtime-translate | — |
| Sửa dòng hiển thị tiếng Việt | LLM trên cùng dịch vụ với bước dịch nháp | Đám mây | realtime-translate (`TranslationProvider`) |
| Tổng hợp tiếng nói | VieNeu v3 Turbo (vi), Kokoro-82M (en, zh) | `local-tts` (cổng 8003) | realtime-translate (`TtsProvider`) |
| Dịch nháp, hậu biên tập | DeepSeek V4 Flash, GPT-5.6 Sol qua Command Code; dự phòng DeepSeek | Đám mây | realtime-translate (`TranslationProvider`); conference khi dịch tin nhắn chat |
| Tóm tắt biên bản | Gemini 3.7 Flash qua Command Code; dự phòng Gemini | Đám mây | workspace, conference (`SummarizationProvider`) |

Luồng dịch chỉ phụ thuộc vào các giao diện, nên đổi mô hình chỉ cần thêm một lớp cài đặt và sửa cấu hình. Các cặp ngôn ngữ được
suy ra từ một danh sách duy nhất trong tệp `languages.ts` của package `types`.

Vì phần tiếng nói chạy trên một máy không có GPU, realtime-translate giới hạn số lượt đồng thời trước khi gọi sidecar: 6 lượt trên
máy chủ, 3 lượt mỗi kết nối hoặc mỗi tài khoản, và tối đa 4 lượt cho các cuộc họp. Khi một thành phần lỗi, lượt vẫn được giữ lại:
dịch nháp chạm hạn mức thì chuyển sang mô hình dự phòng, hậu biên tập lỗi thì giữ bản nháp, khôi phục dấu câu lỗi thì hiện văn bản
chỉ mới đổi chữ số, và bộ tổng hợp bận quá 15 giây thì lượt chỉ có chữ.

![Hình 5.2. Luồng media và dịch trong họp video](hinh/hinh-2-6-luong-hop-video.png)

Họp video dùng lại cùng các thành phần này (Hình 5.2). Client của người nói mở thêm một kết nối `/ws/translate` tới
realtime-translate, rồi gửi kết quả qua `/ws/conference`; service conference chuyển phụ đề và giọng đọc bản dịch tới từng người
nghe theo ngôn ngữ của họ. Việc dịch không đi qua SFU, và khoá bí mật của Cloudflare chỉ nằm ở service conference.

### 5.1.5. Các biện pháp bảo mật

- **Mật khẩu và phiên.** Mật khẩu được băm bằng Argon2. Token truy cập là JWT ký EdDSA, hiệu lực 15 phút; chỉ identity giữ khoá
  riêng, các service khác kiểm tra bằng khoá công khai. Refresh token chỉ được lưu dạng băm trong Redis, đổi sau mỗi lần làm mới
  và hết hạn sau 30 ngày; khi một token cũ được gửi lại sau khi token kế tiếp đã được dùng, cả phiên đó bị thu hồi.
- **Tiện ích Chrome** đăng nhập qua web theo PKCE (_Proof Key for Code Exchange_): web cấp một mã dùng một lần sống 60 giây, và mã
  này vô dụng nếu thiếu chuỗi bí mật do tiện ích giữ. Tiện ích không bao giờ nhận mật khẩu.
- **WebSocket** được xác thực ngay khi bắt tay. Token đi trong header `Sec-WebSocket-Protocol` thay vì trên URL nên không lọt vào
  nhật ký truy cập.
- **Giới hạn tần suất** theo IP: mỗi phút tối đa 5 yêu cầu đăng ký, 3 yêu cầu quên mật khẩu, 10 yêu cầu đăng nhập và 10 yêu cầu
  đặt lại mật khẩu.
- **Phân quyền.** Dữ liệu cá nhân được lọc theo chủ sở hữu lấy từ token. Với dữ liệu của nhóm, người ngoài nhóm nhận 404, thành
  viên thiếu quyền nhận 403.
- **Giữa các service,** mỗi bên gọi có token riêng và chỉ gọi được các route được phép. Webhook thanh toán được kiểm tra chữ ký
  trước khi xử lý.
- **Lời nhắc dịch** đặt lời người dùng trong khối dữ liệu riêng để chống chèn lệnh (mục 3.3.4). Khoá của dịch vụ AI chỉ nằm ở API.
- **Bản ghi âm** chỉ nghe lại được qua route có xác thực của chủ hội thoại. Tuy vậy tệp nằm trong bucket R2 đọc công khai, chỉ được
  bảo vệ bằng khoá 64 bit ngẫu nhiên trong đường dẫn; trước khi ra công chúng, tệp cần được chuyển sang bucket riêng tư.

## 5.2. Tích hợp và triển khai liên tục

### 5.2.1. Quy trình tích hợp liên tục

Mỗi lần đẩy mã hoặc tạo pull request, GitHub Actions chạy workflow CI và chỉ chạy các job liên quan tới phần thay đổi.
Bảng 5.5 liệt kê các job. Hai workflow khác build image cho từng service (amd64 và arm64) và kiểm tra các Helm chart.
Ngoài CI, husky, commitlint và lint-staged kiểm tra thông điệp commit và định dạng mã.

**Bảng 5.5. Các job của workflow CI**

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
| Display ITN gates            | Kiểm tra ITN không sinh chữ số bịa và đạt tỷ lệ chữ số đúng                                                 |
| TTS, STT sidecar unit tests  | Kiểm thử đơn vị hai sidecar tiếng nói (hai job, Python)                                                     |
| Realtime replay              | Phát lại các lượt nói qua chính sách phân lượt và committer                                                 |
| Supply chain                 | Kiểm tra chuỗi cung ứng phụ thuộc                                                                           |
| API image                    | Build image của một service và kiểm tra image chỉ chứa mã của service đó                                   |

### 5.2.2. Quy trình triển khai liên tục

Workflow `deploy-k8s.yml` (trích ở Phụ lục 1) chạy khi CI và workflow build image trên `main` đều thành công, và chỉ triển khai lại các
service có đầu vào thay đổi. Với mỗi service, các bước theo thứ tự:

```
sao lưu schema của service → hook chatofy-migrate chạy migration → helm upgrade (image ghim theo commit) → smoke test
```

Ngoài bản sao lưu trước mỗi lần triển khai, cơ sở dữ liệu được sao lưu 6 giờ một lần, mã hoá bằng `age` và giữ 56 bản
trong một bucket R2 riêng tư; khoá giải mã chỉ nằm trên máy của người vận hành. Lỗi mã được hoàn tác bằng
`rollback-service.sh`, quay một service về bản Helm trước và đặt "giữ triển khai" để lần đẩy mã kế tiếp không tự triển
khai đè. Lỗi migration được hoàn tác bằng `pg_restore` schema đó từ bản sao lưu trước khi triển khai.

Workflow `extension-release.yml` cũng chạy sau CI: khi số phiên bản của tiện ích tăng, nó build tiện ích và đăng tệp zip lên
GitHub Releases. Ứng dụng di động được build trên EAS (Expo Application Services) với hồ sơ `development` và chưa có quy
trình phát hành lên kho ứng dụng.

## 5.3. Giao diện hệ thống

Web, ứng dụng di động và tiện ích dùng chung một bộ chuỗi giao diện tiếng Việt, tiếng Anh và tiếng Trung; ngôn ngữ giao diện
lưu theo tài khoản, và giao diện web có chế độ sáng và tối. Ảnh trong mục này chụp trên production từ ngày 28/11 tới
04/12/2026, trừ Hình 5.10; mã cuộc họp đã được làm mờ.

### 5.3.1. Trang giới thiệu, đăng ký và đăng nhập

![Hình 5.3. Trang giới thiệu](anh/anh-4-1-trang-gioi-thieu-cat.png) ![Hình 5.4. Trang đăng nhập](anh/anh-4-2-dang-nhap-cat.png)

Trang giới thiệu (Hình 5.3) trình bày sản phẩm, ba tình huống sử dụng và bảng giá. Trên trang đăng nhập (Hình 5.4), người
dùng đăng nhập bằng email và mật khẩu hoặc tài khoản Google.

### 5.3.2. Dịch hội thoại

![Hình 5.5. Trang dịch hai chiều trong lúc dịch](anh/anh-4-4-dich-hai-chieu.png)

Hình 5.5 là trang dịch hai chiều, chụp trong lần đo hội thoại 10 phút (mục 5.4.5); đầu vào là giọng tổng hợp tiếng Anh qua
micro giả, còn văn bản, bản dịch và nhãn ngôn ngữ là đầu ra thật của hệ thống. Trang dịch một chiều có cùng bố cục, với một
hướng dịch cố định. Màn hình gồm hai tấm, văn bản nguồn và bản dịch; chữ tạm chuyển dần thành chữ chính thức khi lượt kết
thúc. Thanh dưới có trạng thái nghe, nút bắt đầu, ô chọn ngữ cảnh AI (đã đổi vị trí từ ngày 07/12/2026, sau khi chụp ảnh) và
các nút toàn màn hình, phụ đề, hiển thị.

### 5.3.3. Lịch sử hội thoại, thuật ngữ và ngữ cảnh dịch

![Hình 5.6. Biên bản của một hội thoại](anh/anh-4-6-chi-tiet-hoi-thoai-cat.png) ![Hình 5.7. Trang bảng thuật ngữ](anh/anh-4-7-thuat-ngu-cat.png)

Trang lịch sử tìm kiếm không phân biệt dấu: ví dụ, từ khoá "ha noi" tìm ra cụm "ga tàu Hà Nội". Trang chi tiết có thẻ Bản
chép lời và thẻ Biên bản (Hình 5.6: tóm tắt, ý chính, quyết định, việc cần làm), cùng thanh nghe lại bản ghi âm. Mỗi bảng
thuật ngữ (Hình 5.7) có ngôn ngữ nguồn, công tắc "Dùng khi dịch" và danh sách mục thuật ngữ; khi bật, các mục được đưa vào
lời nhắc dịch để tên riêng và thuật ngữ được dịch nhất quán.

### 5.3.4. Họp video

![Hình 5.8. Phòng họp](anh/anh-4-9-phong-hop.png)

![Hình 5.9. Màn hình kết thúc cuộc họp kèm biên bản](anh/anh-4-10-ket-thuc-hop-cat.png "cao 9 cm")

Sảnh chờ cho xem trước camera và chọn tên hiển thị, ngôn ngữ nói, micro, camera và giọng đọc bản dịch. Trong phòng họp (Hình
5.6), mỗi người thấy phụ đề bằng ngôn ngữ của mình, và khung tin nhắn dịch tin nhắn sang ngôn ngữ của người đọc; thanh trên
có mã QR và nút sao chép liên kết mời, thanh dưới có nút micro, camera, menu âm thanh, phụ đề và nút Rời họp. Người bấm Rời
họp được chuyển tới màn hình kết thúc (Hình 5.9) với thời lượng, người tham gia và biên bản cuộc họp (nội dung trong hình là
của một cuộc họp thử). Chủ phòng kết thúc phòng qua API `DELETE /conference/:id`; web và ứng dụng di động hiện chưa có nút
gọi API đó.

### 5.3.5. Tiện ích Chrome

![Hình 5.10. Khung dịch của tiện ích bản 0.7.1, dựng bằng bộ test e2e với dữ liệu mẫu](anh/anh-4-11-tien-ich-meet.png "cao 8 cm")

Hình 5.10 do bộ test e2e của tiện ích chụp trên một trang giả lập địa chỉ Google Meet với ba lượt hội thoại mẫu. Tiện ích thu
âm thanh của tab cuộc gọi; khung dịch nổi trên trang kéo được, đổi được cỡ, thu gọn được, và chứa menu cặp ngôn ngữ, giọng
đọc, công tắc dịch lời của chính người dùng và nút Dừng. Nếu ba lượt liên tiếp được nhận diện là ngôn ngữ đích, khung dịch đề
nghị đổi cặp ngôn ngữ. Tiện ích không có ô nhập mật khẩu mà đăng nhập qua web bằng mã dùng một lần (mục 5.1.5). Tiện ích phát
hành ở trang `/extension` dưới dạng tệp zip cài ở chế độ nhà phát triển, vì chưa có trên Chrome Web Store.

<!-- TODO nhóm (tuỳ chọn): thay Hình 5.10 bằng ảnh khung dịch trên một cuộc gọi Google Meet thật (làm mờ mã cuộc họp),
ghi đè anh/anh-4-11-tien-ich-meet.png và bỏ câu giải thích về dữ liệu mẫu ở trên. -->

### 5.3.6. Cài đặt và credit

![Hình 5.11. Hộp thoại cài đặt, mục Chung](anh/anh-4-12-cai-dat-cat.png) ![Hình 5.12. Hộp thoại cài đặt, mục Điểm và gói](anh/anh-4-13-credit-cat.png)

Cài đặt là một hộp thoại chia ba nhóm: cá nhân, không gian làm việc và tài khoản; giao diện tiếng Việt gọi credit là "điểm".
Mục Chung (Hình 5.11) chọn chế độ màu và ngôn ngữ giao diện; các tuỳ chọn được đồng bộ trên mọi thiết bị của người dùng. Mục
Điểm và gói (Hình 5.12) hiện số điểm còn lại cùng hai gói: Miễn phí với 120 điểm mỗi tháng, và Pro với 600 điểm mỗi chu kỳ,
giá 9,99 US$ mỗi tháng qua thẻ hoặc 249.000 đ cho 30 ngày qua VietQR.

### 5.3.7. Ứng dụng di động

![Hình 5.13. Trang chủ của ứng dụng di động](anh/anh-4-14-di-dong-trang-chu.png) ![Hình 5.14. Dịch hai chiều trên ứng dụng di động](anh/anh-4-15-di-dong-dich.png) ![Hình 5.15. Thư viện: lịch sử hội thoại theo ngày](anh/anh-4-16-di-dong-thu-vien.png) ![Hình 5.16. Phòng họp trên ứng dụng di động](anh/anh-4-17-di-dong-phong-hop.png)

Hình 5.13–5.16 được chụp trên iPhone bằng bản build phát triển, trước đợt đồng bộ giao diện ứng dụng di động với web ngày
05/12/2026. Ứng dụng viết bằng Expo, dùng lại các package chung với web và nói cùng giao thức `/ws/translate`,
`/ws/conference`, nên dịch và họp trên điện thoại đi qua đúng luồng xử lý của Chương 3. Ứng dụng có năm thẻ: Trang chủ (lối
vào các chức năng và hội thoại gần nhất), Dịch (một chiều và hai chiều), Cuộc họp (vào phòng bằng mã, liên kết hoặc quét mã
QR), Thư viện (lịch sử, nghe lại, xuất bản chép lời, bảng thuật ngữ) và Thêm (cài đặt, nhóm, tài khoản, credit).

<!-- TODO nhóm (ghi 06/12/2026): chụp lại Hình 5.14–5.16 trên bản build sau đợt đồng bộ giao diện 05/12/2026 (màn dịch,
thư viện, phòng họp đã đổi), rồi bỏ cụm "trước đợt đồng bộ giao diện ... bản hiện tại" ở đoạn trên. -->

Ứng dụng cần bản build phát triển vì các module âm thanh và WebRTC gốc không chạy trong Expo Go, và chưa được phát hành lên
kho ứng dụng.

## 5.4. Kiểm thử

### 5.4.1. Chiến lược kiểm thử

Hệ thống được kiểm thử ở năm mức: (1) kiểm thử đơn vị bằng Vitest, trình chạy test của Node (ứng dụng di động) và pytest
(hai sidecar); (2) kiểm thử đầu-cuối API, gồm một bộ chạy trên PostgreSQL thật; (3) kiểm thử trên trình duyệt thật bằng
Playwright, với micro thay bằng tệp WAV; (4) kiểm thử phát lại bản ghi trên production qua API để đo độ trễ, nhận diện
ngôn ngữ và khả năng chịu rớt kết nối; (5) kiểm tra thiết kế tự động.

### 5.4.2. Kết quả kiểm thử tự động

**Bảng 5.6. Kết quả kiểm thử trên CI (01/12/2026, nhánh `main`)**

| Bộ kiểm thử                                                        | Số test đạt | Bỏ qua | Lỗi   |
| ------------------------------------------------------------------ | ----------- | ------ | ----- |
| `web`                                                              | 2.614       | 0      | 0     |
| `api` (đơn vị)                                                     | 2.339       | 0      | 0     |
| `api` e2e (không và có PostgreSQL: 105 + 319)                      | 424         | 12     | 0     |
| `extension` (1.100 test đơn vị, 139 test e2e trên Chromium)        | 1.239       | 0      | 0     |
| `mobile`                                                           | 266         | 0      | 0     |
| Sáu package dùng chung (realtime-client 626, ai-providers 426, types 256, ui 194, i18n 55, api-client 41) và script gốc (16) | 1.614 | 8 | 0 |
| Realtime replay                                                    | 121         | 1      | 0     |
| Sidecar STT, TTS (pytest: 58 + 100)                                | 158         | 7      | 0     |
| **Tổng**                   | **8.775**   | **28** | **0** |

Bảng 5.6 tổng hợp số test của từng bộ trong lần chạy CI 46696674932 trên GitHub Actions ngày 01/12/2026. Cả 14 job của
workflow CI đều thành công; lint và kiểm tra kiểu chạy sạch trên mọi workspace. Để so sánh, khi bắt đầu giai đoạn xây dựng
luồng dịch tiếng nói (giữa tháng 7/2026), API có 82 test, còn ứng dụng web chưa có test và chưa có lint.

### 5.4.3. Kiểm tra thiết kế tự động

Hai quy tắc thiết kế được viết thành test: mỗi trạng thái màn hình ứng dụng có tối đa một nút màu nhấn chính (trang giới
thiệu: một nút mỗi phần), và tối đa hai bề mặt nổi. Các test khác kiểm tra ngưỡng tương phản của mọi cặp màu chữ–nền và sự
đồng bộ design token giữa chế độ sáng và tối. Môi trường test không có mô hình hộp, nên việc tràn khung được kiểm tra bằng
trình duyệt thật ở mục 5.4.5. Ứng dụng di động có bộ kiểm tra riêng, đếm nút màu nhấn bằng cách đọc mã tĩnh.

### 5.4.4. Kiểm thử khả năng chịu lỗi

**Rớt kết nối.** Bộ đo `benchmarks/socket-drop` cắt kết nối phía trình duyệt ở giây thứ 45: trên production, hội thoại
giữ được 19/19 lượt, trình duyệt kết nối lại sau 593 ms và gửi lại lượt chưa được trả lời; heartbeat 15 giây giải phóng
socket chết sau khoảng 30 giây. **Quá tải sidecar.** Chạy đồng thời một phiên tự nhận diện và hai phiên hai chiều,
sidecar STT nhận 20.632 yêu cầu và không trả lỗi 503 nào. **Hạn mức dịch máy.** Test đơn vị mô phỏng lỗi 429 và kiểm
tra hệ thống chờ đúng thời gian, chuyển sang mô hình dự phòng và vẫn giữ văn bản nguồn khi dịch thất bại.

### 5.4.5. Kiểm thử trên production

Ngày 30/11/2026, khi production còn chạy bản nguyên khối, nhóm chạy ba đợt kiểm thử bằng Playwright với một tài khoản thử.

**Hội thoại liên tục 10 phút.** Trình duyệt mở trang dịch hai chiều và dùng micro giả phát lặp lại 8 câu tiếng Anh (53
giây, cách nhau 2,5 giây) do bộ tổng hợp giọng nói của Windows tạo, tức là giọng máy. Sau 601 giây:

- Hội thoại không bị kết thúc, không có `server.error` nào, và được lưu với 103 lượt cùng bản ghi âm dài 10 phút 01 giây.
- Kết nối WebSocket bị đóng hai lần và tự nối lại sau 7,0 giây và 0,6 giây; ba lượt chưa được trả lời được gửi lại và đều
  có bản dịch, nên không mất lượt nào. Phép đo không xác định được nguyên nhân rớt.
- Văn bản tạm cập nhật với khoảng cách trung vị 332 ms (p95 442 ms).
- Từ lệnh chốt lượt tới khung âm thanh dịch đầu tiên: trung vị 1.466 ms, p95 2.518 ms (102 lượt), chưa gồm thời gian
  chờ khoảng lặng nên không so trực tiếp với độ trễ đầu-cuối.
- Lịch sử ghi hai người nói dù chỉ có một giọng: phần gán người nói đã tách nhầm ít nhất một lượt.

**Giao diện.** 5 trang công khai được tải với ba ngôn ngữ, hai chế độ sáng và tối, ở 375×812, 768×1024 và 1440×900 (90
lần tải), và 5 màn hình ứng dụng sau đăng nhập ở ba độ rộng và hai chế độ (30 lần tải): mọi trang trả mã 200, thuộc tính
`lang` và tiêu đề đổi đúng ngôn ngữ, không trang nào cuộn ngang. Quy tắc `color-contrast` của axe-core 4.10.2 (WCAG 2.1
mức AA) cho 0 vi phạm trên 3.972 nút chữ; 206 nút axe không tự tính được, nên chưa được kiểm chứng tự động. Ứng dụng di động
không nằm trong đợt này.

**Test bảo mật và giới hạn tải.** Chạy lại 11 tệp test đơn vị của API về xác thực, refresh token, phân quyền và giới hạn lượt
đồng thời: 119/119 test đạt.

**Khi tách service (30/11–01/12/2026).** Điều kiện để chuyển là độ trễ tới âm thanh đầu tiên (đo ở client, p50) không
chậm hơn bản nguyên khối quá 100 ms. Độ trễ ở đây tính từ lúc client gửi lệnh chốt lượt tới lúc nhận khung âm thanh dịch
đầu tiên, gộp mọi lượt của cả hai chiều dịch. Hai bản được đo xen kẽ theo thứ tự nguyên khối, tách, tách, nguyên khối (5
bản ghi, mỗi lần 81 lượt): bản tách nhanh hơn ở mọi cặp 67–137 ms, gộp lại 2.410/4.367 ms so với 2.522/5.293 ms
(p50/p95). Bản tách được đo trên môi trường thử, dùng cùng máy tại chỗ với production; sau khi chuyển chỉ có một lần
kiểm 11 lượt, với p50 phía máy chủ 2.557 ms. Trên môi trường thử trước khi chuyển: tắt máy tại chỗ thì mọi chức năng trừ
`/ws/translate` vẫn chạy và socket dịch bị từ chối (503) trong vòng 1 giây; mất Tailscale 10 giây không làm đứt lượt
đang chạy; thu hồi phiên đóng cả hai loại socket trong 0,3–1,1 giây. Sau khi chuyển, một trong ba lần thử dịch bị từ
chối 503 vì không gọi được identity: khoảng 1,5% kết nối mới mất một gói DNS khi phân giải địa chỉ qua Tailscale. Lời
gọi tới identity đã được sửa để thử lại một lần (mục 4.2.1).

### 5.4.6. Đối chiếu tiêu chí thành công và yêu cầu phi chức năng

Bảng 5.7 liệt kê các yêu cầu phi chức năng của hệ thống, cùng tiêu chí thử nghiệm người dùng ở mục 1.3.2, và đối chiếu với bằng
chứng hiện có; một yêu cầu chỉ được đánh giá "Đạt" khi có phép đo hoặc test kiểm chứng trực tiếp.

**Bảng 5.7. Đối chiếu kết quả với tiêu chí thành công và yêu cầu phi chức năng**

| Yêu cầu                                         | Bằng chứng                                                                                                                                                                                                                                      | Đánh giá                                    |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Độ trễ tới âm thanh dịch đầu tiên dưới 2 s      | Giọng tổng hợp, một máy: 907 ms p50, 1.582 ms p95. Giọng thật, 01/12/2026: khoảng 2,9–3,0 s p50 và 4,9–5,8 s p95 tính từ lúc người nói dừng (đo được 2,4–2,5 s và 4,4–5,3 s từ lệnh chốt lượt; mục 3.4.4). Họp video trên production, giọng thật: 2,1–2,2 s p50 từ lúc đóng lượt khi nói lần lượt, 3,7–4,6 s khi hai người cùng nói. Gần như chỉ đo chiều Việt → Anh; cặp có tiếng Trung chưa đo | Đạt với giọng tổng hợp; chưa đạt trên production |
| Văn bản tạm cập nhật mỗi 300 ms                 | Production (mục 5.4.5): khoảng cách trung vị 332 ms, p95 442 ms                                                                                                                                                                                  | Đạt một phần (chậm hơn mục tiêu 32 ms)      |
| Hội thoại 10 phút không kết thúc, không mất lượt; mất kết nối ngắn thì tự nối lại | Production, 601 s: 2 lần rớt kết nối tự nối lại, lưu đủ 103 lượt. Cắt kết nối có chủ ý (mục 5.4.4): giữ 19/19 lượt. Tiện ích và nhánh dịch trong họp chưa tự nối lại                     | Đạt trên trang dịch (một lần đo, giọng máy)                 |
| Ít nhất 70% lượt không có lỗi nghiêm trọng      | Theo giám khảo LLM, 77,8% của 162 lượt (17 bản ghi) không có lỗi nghiêm trọng, kể cả lỗi nghe; khoảng tin cậy 95% khoảng 64–89%. Việt → Anh 68,4% (52/76), Anh → Việt 90,0% (72/80) (mục 3.3.3) | Đạt một phần: ước lượng gộp vượt 70% nhưng khoảng tin cậy chứa mốc này, chiều Việt → Anh dưới mốc; chưa có người chấm |
| Tối đa 6 lượt đồng thời, vượt mức thì từ chối   | Test giới hạn lượt đồng thời đạt; khi giới hạn nhánh họp ở 4/6, `/translate` vẫn thông 4/4 lượt trong 5 lần chạy (mục 3.4.5)                   | Đạt phần giới hạn và từ chối; ảnh hưởng tới lượt đang chạy chưa đo   |
| Nhận dạng và tổng hợp tiếng nói chạy cục bộ     | Nhận dạng, nhận diện ngôn ngữ và tổng hợp tiếng nói chạy trên CPU của máy chủ; chỉ các bước xử lý văn bản bằng LLM (sửa dòng hiển thị, dịch, hậu biên tập, tóm tắt) gọi dịch vụ đám mây (Bảng 5.4)                                                                                                            | Đạt                                         |
| Bảo mật: mật khẩu băm, token truy cập ngắn hạn, WebSocket xác thực khi bắt tay | 119/119 test bảo mật chạy lại ngày 30/11/2026 (mục 5.4.5), nằm trong 8.775 test của CI. Chưa có kiểm thử xâm nhập độc lập                                                                                                                        | Đạt ở mức test tự động                      |
| Riêng tư: chỉ chủ hội thoại đọc được lịch sử và nghe lại bản ghi âm | Lịch sử và bản ghi âm chỉ đọc được qua API có xác thực, theo chủ sở hữu (test trả 404 với người khác đạt). Tệp ghi âm nằm trong bucket đọc công khai, chỉ được bảo vệ bằng khoá ngẫu nhiên 64 bit (mục 5.1.5)                                     | Đạt một phần                                |
| Thêm ngôn ngữ không sửa giao thức và luồng chung | Tiếng Trung được thêm ngày 13/10/2026: các cặp tự suy ra từ một danh sách (mục 5.1.4), nhưng phải bổ sung xử lý chữ số, dấu câu, tách từ và ngưỡng dịch tạm riêng; tự nhận diện ngôn ngữ chưa hỗ trợ                                                                                                                                                         | Đạt một phần                             |
| Ba ngôn ngữ giao diện, ba độ rộng, tương phản AA | 90 lần tải trang công khai (ba ngôn ngữ) và 30 lần tải màn hình ứng dụng, ba độ rộng: không trang nào cuộn ngang; axe: 0 vi phạm tương phản trên 3.972 nút chữ (mục 5.4.5). Ứng dụng di động chưa đo                          | Đạt trên web                                |
| 120 credit miễn phí mỗi tháng, chặn khi hết     | Đã triển khai sổ cái credit, đo theo giây, không mở lượt mới khi dưới 1 credit                                                                                                                                                                  | Đạt                                         |
| Người dùng thử tự cài đặt và dùng không cần hỗ trợ | Chưa tổ chức thử nghiệm người dùng                                                                                                                                                                                                           | Chưa kiểm chứng                             |

## 5.5. Kết luận chương

Chương 5 đã trình bày môi trường phát triển, kiến trúc triển khai, cách tích hợp giải pháp AI, quy trình CI/CD, giao diện của các chức năng chính trên web,
tiện ích Chrome và ứng dụng di động, và kết quả kiểm thử. Trong 12 yêu cầu ở Bảng 5.7, sáu yêu cầu đạt trong phạm vi đã
đo; năm yêu cầu chỉ đạt một phần hoặc chưa đạt trên production (độ trễ, nhịp cập nhật văn bản tạm, chất lượng dịch,
riêng tư của bản ghi âm, khả năng thêm ngôn ngữ); và việc thử nghiệm với người dùng chưa thực hiện.

<!--
Nguồn gốc ảnh chương 5 (số hình theo bản hiện tại, cập nhật 14/12/2026; tên tệp trong anh/ giữ số cũ):
- 5.3 (anh-4-1), 5.11 (anh-4-12): chụp lại 04/12/2026 trên production (1440×900, sáng, tiếng Việt; 5.11 chụp mục Chung
  để không lộ email; script ở bang-chung/doi-chieu-giao-dien-261203/).
- 5.8 (anh-4-9): chụp lại 03/12/2026 trên production (main df603891, 1440×900, camera giả, micro im lặng, mã cuộc họp
  làm mờ; script ở bang-chung/doi-chieu-giao-dien-261203/).
- 5.4 (anh-4-2): chụp lại 29/11/2026 trên production. 5.7 (anh-4-7), 5.12 (anh-4-13): chụp lại 30/11/2026 trên
  production khi đối chiếu giao diện.
- 5.5 (anh-4-4): production 30/11/2026, lần đo 10 phút (giọng tổng hợp tiếng Anh).
- 5.6 (anh-4-6), 5.9 (anh-4-10): production 28/11/2026 (tài khoản thử B22DCCN748); 5.9 khớp nhãn hiện tại.
- 5.10 (anh-4-11): bộ test e2e tiện ích bản 0.7.1, 03/12/2026, dữ liệu mẫu.
- 5.13–5.16 (anh-4-14 đến anh-4-17): nhóm chụp trên iPhone, 30/11 và 01/12/2026.
-->
