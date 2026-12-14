# CHƯƠNG 5. CÀI ĐẶT VÀ KIỂM THỬ

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Số liệu kiểm thử lấy từ lần chạy CI 46696674932 trên main (commit df603891, 01/12/2026).
- Nguồn: README.md, apps/mobile/README.md, docs/deployment-guide.md, .github/workflows/ci.yml, deploy-k8s.yml,
  extension-release.yml, docs/development-journey.md.
- [ẢNH 4.x] là chỗ cần chèn ảnh chụp màn hình; xem danh sách ở cuối file.
- Mục 5.1 (kiến trúc) chuyển từ chương phân tích thiết kế; nguồn: docs/architecture/*.md, gồm ai-providers.md, tại
  commit f1ac542f.
-->

Chương này trình bày kiến trúc hệ thống và cách tích hợp giải pháp AI đã chọn ở Chương 3 vào kiến trúc đó, môi trường
phát triển và triển khai, quy trình tích hợp và triển khai liên tục, giao diện của các chức năng chính, và kết quả
kiểm thử hệ thống.

## 5.1 Kiến trúc hệ thống

### 5.1.1 Kiến trúc tổng thể

![Hình 5.1. Kiến trúc tổng thể của hệ thống Chatofy](hinh/hinh-2-5-kien-truc-tong-the.png)

_Nguồn: nhóm thực hiện._

Hình 5.1 thể hiện các thành phần của hệ thống. Mã nguồn là một monorepo (Turborepo + pnpm) gồm ba nhóm thư mục:
`apps/` chứa bốn ứng dụng (`api` NestJS, `web` Next.js, `extension` Chrome Manifest V3, `mobile` Expo); `packages/`
chứa thư viện dùng chung (`types` với hợp đồng zod, `api-client`, `ai-providers`, `realtime-client` cho thu âm, phân
lượt và phát âm thanh, `i18n` ba ngôn ngữ, `ui` và `config`); `services/` chứa hai sidecar Python `local-stt` (nhận
dạng, nhận diện ngôn ngữ, speaker embedding, khôi phục dấu câu) và `local-tts` (tổng hợp tiếng nói).

API được chia thành năm service (mục 5.1.3). Từ ngày 01/12/2026, production chạy trên một cụm K3s gồm hai máy nối với
nhau qua Tailscale. Máy đám mây (OCI A1, Singapore) chạy bốn service identity, workspace, billing, conference, cùng
web, PostgreSQL và Redis. Máy tại chỗ (desktop) chạy realtime-translate cạnh hai sidecar tiếng nói, vì phần tiếng nói
cần CPU của máy này, và đặt chung thì âm thanh không phải đi qua WAN hai lần. Mọi yêu cầu từ Internet vào qua
Cloudflare Tunnel tới máy đám mây. Ảnh đại diện, bản ghi âm và bản sao lưu nằm trên Cloudflare R2; media cuộc họp đi
qua Cloudflare Realtime SFU; dịch máy và tóm tắt gọi dịch vụ đám mây; thanh toán qua Polar và SePay; đăng nhập Google
được xác minh bằng ID token; email gửi qua SMTP. Lý do chọn SFU thay vì lưới hay MCU đã nêu ở mục 2.3.3.

### 5.1.2 Nguyên tắc thiết kế

1. **Thiết kế theo giao diện:** mọi phụ thuộc ngoài nằm sau một giao diện (`SttProvider`, `TranslationProvider`,
   `TtsProvider`, `SpeakerEmbeddingProvider`, `SummarizationProvider`, `AuthAdapter`…); đổi nhà cung cấp chỉ cần
   thêm một lớp cài đặt.
2. **Một hợp đồng dữ liệu:** mỗi endpoint và sự kiện WebSocket có một schema zod trong `@chatofy/types`; API kiểm
   tra đầu vào và client kiểm tra đầu ra bằng cùng schema, nên đổi hợp đồng gây lỗi biên dịch ở mọi nơi dùng nó.
3. **Phong bì phản hồi thống nhất** `{ success, data | error, meta }` với mã trạng thái HTTP thật.
4. **Registry ngôn ngữ:** mọi cặp ngôn ngữ suy ra từ một danh sách (`packages/types/src/domain/languages.ts`).
5. **Dùng chung mã qua package** giữa web, tiện ích và ứng dụng di động.

### 5.1.3 Kiến trúc microservice của API

Trước ngày 01/12/2026, API là một ứng dụng NestJS nguyên khối chạy trên một máy. Nhóm tách API thành năm service theo
kiến trúc microservice (mục 2.2.1); Bảng 5.1 liệt kê nơi chạy, module và phần dữ liệu mỗi service sở hữu.

**Bảng 5.1. Các service của API NestJS**

| Service            | Nơi chạy | Module chính                                                              | Schema (số bảng) |
| ------------------ | -------- | ------------------------------------------------------------------------- | ---------------- |
| identity           | Đám mây  | `auth` (đăng ký, đăng nhập, token, khoá ký), `users`, `preferences`       | identity (2)     |
| workspace          | Đám mây  | `conversations`, `minutes`, `glossaries`, `translation-contexts`, `teams` | workspace (11)   |
| billing            | Đám mây  | `credits` (sổ cái, thanh toán, webhook), `usage`                          | billing (8)      |
| conference         | Đám mây  | `conference` (phòng họp, `/ws/conference`, điều khiển SFU, chat)          | conference (6)   |
| realtime-translate | Tại chỗ  | `translate` (`POST /translate`, `/ws/translate`), `metering`              | Không có         |

_Nguồn: nhóm thực hiện._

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
mã của nó, và CI kiểm tra điều này (Bảng 5.8). Khi phát triển và chạy test e2e, cả năm service chạy chung một tiến
trình, các lời gọi giữa service được nối trực tiếp trong tiến trình, và mỗi service vẫn dùng schema riêng.

**Giao tiếp giữa các service** dùng cả hai dạng ở mục 2.2.1, tóm tắt trong Bảng 5.2.

**Bảng 5.2. Giao tiếp giữa các service**

| Dạng                | Bên gọi hoặc gửi                                    | Bên nhận                       | Nội dung                                                                                  |
| ------------------- | --------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------- |
| REST đồng bộ        | workspace, billing, conference, realtime-translate | identity                       | Khoá công khai để kiểm tra chữ ký token; thông tin người dùng                                 |
| REST đồng bộ        | realtime-translate, conference, workspace           | billing                        | Giữ chỗ, trừ và quyết toán credit cho lượt dịch và biên bản                               |
| Redis stream        | workspace, conference, realtime-translate           | billing                        | `llm-call.recorded`: bản ghi mỗi lần gọi mô hình ngôn ngữ lớn (mô hình, độ trễ, số token) |
| Redis stream        | identity                                            | realtime-translate, conference | `user.sessions.revoke`: đóng các socket mở trước thời điểm thu hồi phiên                   |

_Nguồn: nhóm thực hiện._

Lời gọi REST dùng cho việc mà bên gọi phải chờ; hợp đồng của chúng là schema zod trong `@chatofy/types`, giống API
công khai. REST được chọn thay cho gRPC hay NATS vì chỉ có khoảng mười lời gọi nội bộ với lưu lượng thấp, và một
lượt dịch chỉ giữ chỗ rồi quyết toán credit, không gọi service khác theo từng khung âm thanh. Hai sự kiện trong Bảng 5.2
đi qua Redis stream vì không được làm chậm lượt dịch và có thể đến muộn: bên gửi đặt sẵn mã bản ghi nên một sự kiện bị
giao lại không tạo bản ghi trùng, còn lệnh thu hồi chỉ đóng các socket mở trước thời điểm thu hồi nên giao muộn vẫn
đúng. Redis đã có sẵn để lưu refresh token nên không phải thêm thành phần mới. Mỗi bên gọi nội bộ có token riêng và chỉ
gọi được các route được phép (mục 4.4.4). Lời gọi tới identity có thời hạn 1,5 giây và được thử lại một lần khi không
nhận được trả lời; nếu cả hai lần đều không có trả lời, yêu cầu được trả 503 (socket đóng mã 1013) thay vì bị coi là
đăng nhập sai.

**Ảnh hưởng khi sự cố.** Với bản nguyên khối, mọi chức năng chạy trên một máy nên máy đó hỏng là ngừng toàn bộ.
Bảng 5.3 cho thấy ảnh hưởng của từng loại sự cố sau khi tách.

**Bảng 5.3. Ảnh hưởng khi một phần của hệ thống gặp sự cố**

| Thành phần gặp sự cố         | Người dùng thấy                                                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Máy tại chỗ                  | `/ws/translate` bị từ chối (503); đăng nhập, lịch sử, thuật ngữ, nhóm và web vẫn chạy; họp video vẫn có hình và tiếng nhưng không có bản dịch          |
| Mạng Tailscale giữa hai máy  | Không mở được lượt dịch mới; lượt đang chạy dừng sau lần giữ chỗ credit kế tiếp; lệnh thu hồi phiên tới máy tại chỗ muộn; chức năng trên máy đám mây vẫn chạy |
| Máy đám mây                  | Ngừng toàn hệ thống, vì máy này giữ cơ sở dữ liệu, cổng vào từ Internet và phần điều khiển của cụm K3s                                                |
| identity không trả lời       | Các yêu cầu cần xác thực nhận 503 cho tới khi identity hoạt động lại                                                                                  |

_Nguồn: nhóm thực hiện._

Hai trường hợp đầu đã được diễn tập trước khi chuyển sang kiến trúc mới ngày 01/12/2026 (mục 5.5.5). Cái giá của kiến trúc này là chức năng dịch phụ thuộc
cả hai nơi chạy, mỗi socket dịch thêm khoảng 35 ms đường mạng (Cloudflare → máy đám mây → máy tại chỗ), và việc vận
hành gồm một cụm K3s, năm bản phát hành Helm cho API (tám bản cho mọi thành phần, chưa kể hai chart hạ tầng) và bốn
chuỗi migration thay cho một ứng dụng.

### 5.1.4 Tích hợp giải pháp AI vào kiến trúc

Các mô hình và kỹ thuật chọn ở Chương 3 (Bảng 3.14) được đặt vào kiến trúc theo ba quy tắc: mô hình tiếng nói chạy
trong hai sidecar Python trên máy tại chỗ, cạnh service realtime-translate; mô hình ngôn ngữ lớn được gọi qua API của
nhà cung cấp; và mọi mô hình đều nằm sau một giao diện provider trong package `ai-providers` (nguyên tắc 1, mục 5.1.2).
Bảng 5.4 cho biết mỗi thành phần AI chạy ở đâu và được service nào gọi.

**Bảng 5.4. Vị trí các thành phần AI trong kiến trúc**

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

_Nguồn: nhóm thực hiện._

**Đường đi của một lượt nói.** Package `realtime-client`, dùng chung cho web, tiện ích và ứng dụng di động, thu âm,
chạy cổng lời nói và phân lượt ngay trên client, nên chỉ khung âm thanh có tiếng nói mới được gửi qua `/ws/translate`.
Service realtime-translate giữ trạng thái của lượt và điều phối các thành phần ở Bảng 5.4. Trong lúc người dùng nói,
cứ 300 ms service gửi đoạn âm thanh gần nhất tới `local-stt` để lấy văn bản tạm và dịch phần đã ổn định. Khi chốt
lượt, service gọi nhận dạng lần cuối, nhận diện ngôn ngữ và lấy đặc trưng giọng nói để gán người nói, rồi chạy song song
bước dịch nháp và bước khôi phục dấu câu (ngân sách 300 ms), sau đó áp dụng ITN cho văn bản hiển thị. Bản dịch được gửi
sang `local-tts`, và các khung âm thanh trả về được chuyển tiếp cho client ngay khi có; hậu biên tập chạy nền sau đó.
Ngữ cảnh dịch và bảng thuật ngữ do client đọc từ service workspace và gửi kèm `client.session.start`, nên
realtime-translate không phải đọc cơ sở dữ liệu.

**Kiểm soát tài nguyên.** Phần tiếng nói chạy trên một máy không có GPU, nên realtime-translate đặt trần lượt đồng thời
(6 lượt trên máy chủ, 3 lượt mỗi kết nối hoặc mỗi tài khoản, các nhánh họp dùng tối đa 4 lượt) trước khi gọi sidecar,
và hai sidecar được cấp phần CPU cố định (mục 5.2.3). Mỗi kết nối giữ chỗ credit ở service billing trước khi mở lượt, và
mỗi lần gọi mô hình ngôn ngữ lớn được ghi lại qua sự kiện `llm-call.recorded` (Bảng 5.2) để theo dõi chi phí.

**Xử lý khi một thành phần AI lỗi.** Mỗi thành phần có cách lùi riêng để lỗi ở một khâu không làm mất lượt: dịch nháp
chạm hạn mức thì chuyển sang mô hình dự phòng; hậu biên tập thất bại thì giữ bản nháp; khôi phục dấu câu lỗi hoặc quá
hạn thì chỉ hiển thị văn bản đã đổi chữ số; bộ tổng hợp tiếng Việt bận quá 15 giây thì lượt có chữ nhưng không đọc; bộ
nhận diện ngôn ngữ quá tải thì phiên chạy một chiều (Bảng 4.4).

**Thay đổi mô hình.** Vì các service chỉ phụ thuộc vào giao diện, đổi mô hình hay nhà cung cấp chỉ cần thêm một lớp
cài đặt và đổi cấu hình. Dịch máy đã chuyển từ Gemini sang DeepSeek qua Command Code (mục 3.3.1), và nhận dạng tiếng Anh
từ Moonshine sang Parakeet (mục 3.2.1), mà các client không phải thay đổi.

**Trong họp video**, giải pháp AI được dùng lại mà không thêm thành phần mới.

![Hình 5.2. Luồng media và dịch trong họp video](hinh/hinh-2-6-luong-hop-video.png)

_Nguồn: nhóm thực hiện._

Như Hình 5.2, service conference giữ khoá bí mật của Cloudflare và điều khiển SFU qua HTTPS; mỗi người tham gia có một
phiên SFU để phát và một để nhận. Client nói chuyện với service conference qua `/ws/conference` và với SFU qua WebRTC.
Việc dịch không đi qua SFU: client của người nói mở một "nhánh dịch" tới service realtime-translate qua chính luồng
`/ws/translate`, gửi kết quả qua `conference.translation.broadcast`, và service conference chuyển tới từng người nghe
đúng ngôn ngữ của họ.

### 5.1.5 Truy vết yêu cầu

Bảng 5.5 nối mỗi yêu cầu chức năng ở Bảng 4.2 với use case, kịch bản và phần thiết kế đáp ứng nó.

**Bảng 5.5. Ma trận truy vết yêu cầu chức năng**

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

_Nguồn: nhóm thực hiện._

Cột "Kịch bản" ghi số bảng kịch bản. Mọi yêu cầu đều có use case và phần thiết kế tương ứng; các yêu cầu không có
kịch bản riêng là thao tác tạo, đọc, sửa, xoá đơn giản, đã được mô tả đủ qua endpoint.

## 5.2 Môi trường phát triển, cài đặt và triển khai

### 5.2.1 Môi trường phát triển

Mã nguồn là một monorepo trên GitHub. Mọi thành phần không phải ứng dụng Node (PostgreSQL, Redis, hai sidecar tiếng
nói) chạy trong Docker, và toàn bộ cấu hình nằm trong một tệp `.env` ở thư mục gốc. Bảng 5.6 liệt kê các thành phần
của môi trường phát triển.

**Bảng 5.6. Môi trường phát triển**

| Thành phần                 | Phiên bản / công cụ                                |
| -------------------------- | -------------------------------------------------- |
| Node.js                    | 26 (theo CI)                                       |
| Trình quản lý gói          | pnpm, Turborepo                                    |
| Cơ sở dữ liệu              | PostgreSQL 16 (Docker, kèm extension `pg_trgm`)    |
| Bộ nhớ đệm                 | Redis (Docker)                                     |
| Sidecar tiếng nói          | Python, quản lý bằng `uv`, chạy trong Docker       |
| Máy phát triển và chạy thử | Intel Core i7-11700K, 8 nhân, 32 GB RAM, không GPU |

_Nguồn: nhóm thực hiện._

### 5.2.2 Cài đặt hệ thống

Môi trường phát triển được dựng bằng các bước: `pnpm install`; `pnpm --filter api prisma:generate` (sinh bốn Prisma
client); tạo `.env` từ `.env.example` và đặt `AUTH_JWT_SECRET`, `AUTH_JWT_PRIVATE_KEY` (sinh bằng
`apps/api/scripts/generate-jwt-keypair.mts`), `AUTH_SECRET` và `CLOUDFLARE_REALTIME_APP_*`;
`docker compose up -d --wait postgres redis`; `pnpm --filter api prisma:migrate` (áp dụng bốn chuỗi migration); và
`pnpm dev`. Khi phát triển, năm service chạy chung một tiến trình, mỗi service vẫn dùng schema riêng. Không cần SMTP,
vì liên kết xác thực email được in ra console của API. Ứng dụng di động chạy bằng `pnpm --filter mobile start` trên
một bản build phát triển đã cài sẵn, với `EXPO_PUBLIC_API_BASE_URL` là địa chỉ mà điện thoại truy cập được (không phải
`localhost`).

### 5.2.3 Môi trường triển khai

Hệ thống tự triển khai (_self-hosted_). Trước ngày 01/12/2026, toàn bộ API chạy như một ứng dụng nguyên khối trên một
máy bằng Docker Compose. Từ ngày đó, production chạy trên một cụm K3s gồm hai node nối với nhau qua Tailscale
(Bảng 5.7); lần chuyển đổi mất khoảng 12 phút ngừng dịch vụ. Mỗi service là một bản phát hành Helm riêng, image được ghim
theo commit, và mạng giữa các pod chặn mặc định, chỉ mở cho đúng cặp gọi. Truy cập từ Internet đi qua Cloudflare
Tunnel tới Traefik trên máy đám mây, nên không máy nào mở cổng ra ngoài.

**Bảng 5.7. Hai node của cụm K3s**

| Thành phần          | Máy đám mây                                                                         | Máy tại chỗ                                                     |
| ------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Phần cứng           | OCI A1 (arm64), 4 OCPU, 24 GB RAM, Singapore                                        | Intel Core i7-11700K (amd64), 32 GB RAM                         |
| Pod                 | identity, workspace, billing, conference, web, PostgreSQL 16, Redis 8, cloudflared | realtime-translate, local-stt, local-tts                        |
| Bộ nhớ đo 01/12     | Cả node dùng 2,8 GiB                                                                | local-stt 3,4 GiB, local-tts 1,9 GiB, realtime-translate 92 MiB |

_Nguồn: nhóm thực hiện._

Hai sidecar tiếng nói được cấp cố định 8,25 CPU logic (STT) và 6 CPU logic (TTS), với giới hạn bộ nhớ lần lượt 5 GiB
và 4 GiB. i7-11700K có 8 nhân, 16 luồng; sau khi giữ lại 1,5 CPU cho hệ điều hành và K3s và 0,25 CPU cho
realtime-translate, hai sidecar dùng toàn bộ phần còn lại. Ngày 07/12/2026, 1,75 CPU được chuyển từ STT sang TTS, vì
trong cuộc họp ba ngôn ngữ mỗi lượt nói được tổng hợp đồng thời hai giọng, và với 4,25 CPU, bộ tổng hợp bị hãm CPU (_throttling_) khi đọc hai giọng cùng lúc. Trọng số mô hình được gắn vào pod ở chế độ chỉ đọc. Máy tại chỗ được gắn taint
`site=onprem:NoSchedule` nên chỉ nhận các pod của đường tiếng nói; mọi pod khác chạy trên máy đám mây. Mỗi pod trên máy
đám mây đều có giới hạn bộ nhớ, tổng cộng khoảng 4 GiB, nên nếu phát sinh chi phí, máy này có thể hạ xuống 2 OCPU / 12 GB
(trong hạn mức miễn phí của OCI) mà không phải thiết kế lại; việc hạ cấu hình cần khởi động lại máy nên hệ thống sẽ ngừng
trong thời gian ngắn.

## 5.3 Tích hợp và triển khai liên tục

### 5.3.1 Quy trình tích hợp liên tục

Mỗi lần đẩy mã hoặc tạo pull request, GitHub Actions chạy workflow CI và chỉ chạy các job liên quan tới phần thay đổi.
Bảng 5.8 liệt kê các job. Hai workflow khác build image cho từng service (amd64 và arm64) và kiểm tra các Helm chart.
Ngoài CI, husky, commitlint và lint-staged kiểm tra thông điệp commit và định dạng mã.

**Bảng 5.8. Các job của workflow CI**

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

### 5.3.2 Quy trình triển khai liên tục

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

## 5.4 Giao diện hệ thống

Web, ứng dụng di động và tiện ích dùng chung một bộ chuỗi giao diện tiếng Việt, tiếng Anh và tiếng Trung; ngôn ngữ
giao diện lưu theo tài khoản. Giao diện web có chế độ sáng và tối, và tuân theo hai quy tắc được kiểm tra tự động: mỗi
trạng thái màn hình có tối đa một nút màu nhấn và tối đa hai bề mặt nổi (mục 5.5.3). Mô tả trong mục này được đối
chiếu với production ngày 30/11/2026 (ảnh đối chiếu ở `bang-chung/doi-chieu-giao-dien-261130/`). Phần họp video
(mục 5.4.4) được đối chiếu với mã nguồn bản hiện tại. Hình 5.3, 5.8 và 5.11 chụp lại trên production ngày
03–04/12/2026 (mã cuộc họp trong Hình 5.8 đã được làm mờ). Riêng ô chọn ngữ cảnh AI ở thanh dưới trang dịch được
sửa ngày 07/12/2026, sau khi chụp Hình 5.5 (mục 5.4.2). Hình 5.6 và 5.9 chụp ngày 28/11/2026, trước khi thanh
bên có mục Tiện ích.

### 5.4.1 Trang giới thiệu, đăng ký và đăng nhập

![Hình 5.3. Trang giới thiệu](anh/anh-4-1-trang-gioi-thieu-cat.png) ![Hình 5.4. Trang đăng nhập](anh/anh-4-2-dang-nhap-cat.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

Trang giới thiệu (Hình 5.3) trình bày sản phẩm, ba tình huống sử dụng và bảng giá; trang có dữ liệu có cấu trúc
(JSON-LD), sitemap và tệp `llms.txt`. Trên trang đăng nhập (Hình 5.4), người dùng đăng nhập bằng email và mật khẩu
hoặc tài khoản Google. Trên màn hình rộng, các trang tài khoản chia đôi: khung thương hiệu bên trái, biểu mẫu bên phải;
trên màn hình hẹp chỉ còn biểu mẫu. Trang đăng ký hiện yêu cầu độ dài mật khẩu và tự đánh dấu khi đã đạt.

### 5.4.2 Dịch hội thoại

![Hình 5.5. Trang dịch hai chiều trong lúc dịch](anh/anh-4-4-dich-hai-chieu.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

Hình 5.5 là trang dịch hai chiều, chụp trên production ở phút thứ hai của lần đo hội
thoại 10 phút (mục 5.5.5); đầu vào là giọng tổng hợp tiếng Anh qua micro giả, còn văn bản, bản dịch và nhãn ngôn ngữ
là đầu ra thật của hệ thống. Trang dịch một chiều có cùng bố cục, với một hướng dịch cố định.

Thanh bên trái gồm dịch một chiều, dịch hai chiều, cuộc họp, lịch sử, bảng thuật ngữ, trang tải tiện ích, cài đặt và
số credit còn lại. Thanh dưới có trạng thái nghe, nút bắt đầu (nút màu nhấn duy nhất), ô chọn ngữ cảnh AI (khi tài khoản đã có
ngữ cảnh), và các nút toàn màn hình, phụ đề, hiển thị. Từ ngày 07/12/2026, tên ngữ cảnh nằm ngay trong ô chọn và ô thẳng
hàng với các nút khác; ghi chú "không đổi được khi đang chạy" chuyển lên dòng trạng thái, và trên màn hình hẹp ô này ẩn
khi đang dịch, nên khác Hình 5.5. Màn hình dịch gồm hai tấm, văn bản nguồn và bản dịch; chữ tạm chuyển dần thành chữ
chính thức khi lượt kết thúc. Bộ chọn ngôn ngữ nguồn có tuỳ chọn tự nhận diện; nút đổi chiều hoán đổi hai tấm.

### 5.4.3 Lịch sử hội thoại, thuật ngữ và ngữ cảnh dịch

![Hình 5.6. Chi tiết một hội thoại hai chiều, thẻ Biên bản](anh/anh-4-6-chi-tiet-hoi-thoai-cat.png) ![Hình 5.7. Trang bảng thuật ngữ](anh/anh-4-7-thuat-ngu-cat.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

Trang lịch sử tìm kiếm không phân biệt dấu (chuẩn hoá văn bản ở cả phía ghi và phía truy vấn, kết hợp chỉ mục
trigram): ví dụ, từ khoá "ha noi" tìm ra cụm "ga tàu Hà Nội". Trang chi tiết có thẻ Bản chép lời (từng lượt
kèm thời điểm, văn bản gốc và bản dịch) và thẻ Biên bản (Hình 5.6: tóm tắt, ý chính, quyết định, việc cần làm), cùng
thanh nghe lại bản ghi âm. Mỗi bảng thuật ngữ (Hình 5.7) có ngôn ngữ nguồn, công tắc "Dùng khi dịch" và danh sách mục
thuật ngữ; khi bật, các mục được đưa vào lời nhắc dịch để tên riêng và thuật ngữ được dịch nhất quán.

### 5.4.4 Họp video

![Hình 5.8. Phòng họp](anh/anh-4-9-phong-hop.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

![Hình 5.9. Màn hình kết thúc cuộc họp kèm biên bản](anh/anh-4-10-ket-thuc-hop-cat.png "cao 9 cm")

_Nguồn: nhóm chụp từ hệ thống Chatofy._

Sảnh chờ cho xem trước camera kèm thanh mức âm micro, và chọn tên hiển thị, ngôn ngữ nói, micro, camera và
giọng đọc bản dịch. Trong phòng họp (Hình 5.8), thanh trên có mã cuộc họp, mã QR để vào từ điện thoại, nút sao chép
liên kết mời và nút ẩn hoặc hiện danh sách người tham gia; danh sách ghi ngôn ngữ của từng người, mỗi người thấy phụ đề
bằng ngôn ngữ của mình, và khung tin nhắn dịch tin nhắn sang ngôn ngữ của người đọc. Thanh dưới có nút micro, camera,
menu âm thanh và phụ đề (bật phụ đề, cỡ chữ, âm lượng tiếng gốc) và nút Rời họp. Người bấm Rời họp được chuyển tới màn
hình kết thúc (Hình 5.9) với thời lượng, người tham gia, cặp ngôn ngữ và biên bản cuộc họp, sao chép hoặc tạo lại
được (nội dung biên bản trong hình là của một cuộc họp thử, không phải thông tin sản phẩm). Chủ phòng kết thúc phòng qua API `DELETE /conference/:id`; khi đó mọi người còn trong phòng cũng được chuyển tới
màn hình này. Web và ứng dụng di động hiện chưa có nút gọi API đó.

### 5.4.5 Tiện ích Chrome

![Hình 5.10. Khung dịch của tiện ích bản 0.7.1, dựng bằng bộ test e2e với dữ liệu mẫu](anh/anh-4-11-tien-ich-meet.png "cao 8 cm")

_Nguồn: nhóm chụp từ bộ test e2e của tiện ích._

Hình 5.10 do bộ test e2e của tiện ích chụp ngày 03/12/2026: bản build 0.7.1 nạp vào Chromium, khung dịch dựng trên một trang giả lập
địa chỉ Google Meet với ba lượt hội thoại mẫu, giao diện tiếng Anh. Tiện ích thu âm thanh của tab cuộc gọi; khung dịch
nổi trên trang kéo được, đổi được cỡ, thu gọn thành một viên nhỏ nhấp nháy đỏ khi đang thu, và chứa menu cặp ngôn ngữ,
giọng đọc, công tắc dịch lời của chính người dùng (tắt mặc định) và nút Dừng. Tiện ích không có ô nhập mật khẩu mà
đăng nhập qua web bằng mã dùng một lần (mục 4.4.4); thiết lập giọng đọc đồng bộ với tài khoản. Tiện ích phát hành ở trang
`/extension` dưới dạng tệp zip cài ở chế độ nhà phát triển, vì Chrome trên Windows và macOS từ chối tệp đóng gói tiện ích (CRX) tự lưu trữ;
trang cập nhật tự tải, giải nén và ghi đè bản mới. Từ bản 0.7.0 (hiện tại 0.7.1), người dùng chọn ngôn ngữ theo người
nói (mình nói gì, người khác nói gì; phía người khác có thể để tự nhận diện), và lựa chọn được nhớ theo từng phòng họp
trên máy. Nếu ba lượt liên tiếp, mỗi lượt từ 2 giây, được nhận diện là ngôn ngữ đích với độ tin cậy từ 0,9 trở lên, máy
chủ gửi gợi ý `server.language.mismatch` và khung dịch đề nghị đổi cặp ngôn ngữ, không tự đổi.

<!-- TODO nhóm (tuỳ chọn): thay Hình 5.10 bằng ảnh khung dịch trên một cuộc gọi Google Meet thật (làm mờ mã cuộc họp),
ghi đè anh/anh-4-11-tien-ich-meet.png và bỏ câu giải thích về dữ liệu mẫu ở trên. -->

### 5.4.6 Cài đặt và credit

![Hình 5.11. Hộp thoại cài đặt, mục Chung](anh/anh-4-12-cai-dat-cat.png) ![Hình 5.12. Hộp thoại cài đặt, mục Điểm và gói](anh/anh-4-13-credit-cat.png)

_Nguồn: nhóm chụp từ hệ thống Chatofy._

Cài đặt là một hộp thoại (Hình 5.11) chia ba nhóm: cá nhân (chung, dịch), không gian làm việc (nhóm, ngữ cảnh AI) và
tài khoản (tài khoản, điểm và gói); giao diện tiếng Việt gọi credit là "điểm". Mục Chung (Hình 5.11) chọn chế độ màu
sáng, tối hoặc theo hệ thống, chọn ngôn ngữ giao diện (cũng là ngôn ngữ của email Chatofy gửi) và đặt lại mọi tuỳ chọn
về mặc định; các tuỳ chọn được đồng bộ trên mọi thiết bị của người dùng. Mục Điểm và gói (Hình 5.12) hiện số
điểm còn lại, phân bổ giữa điểm của gói (làm mới mỗi tháng) và điểm nạp thêm (không hết hạn), cùng hai gói: Miễn phí
với 120 điểm mỗi tháng, và Pro với 600 điểm mỗi chu kỳ, giá 9,99 US$ mỗi tháng qua thẻ hoặc 249.000 đ cho 30 ngày qua
VietQR.

### 5.4.7 Ứng dụng di động

![Hình 5.13. Trang chủ của ứng dụng di động](anh/anh-4-14-di-dong-trang-chu.png) ![Hình 5.14. Dịch hai chiều trên ứng dụng di động](anh/anh-4-15-di-dong-dich.png) ![Hình 5.15. Thư viện: lịch sử hội thoại theo ngày](anh/anh-4-16-di-dong-thu-vien.png) ![Hình 5.16. Phòng họp trên ứng dụng di động](anh/anh-4-17-di-dong-phong-hop.png)

_Nguồn: nhóm chụp trên ứng dụng Chatofy chạy trên iPhone._

Hình 5.13–5.16 được chụp trên iPhone bằng bản build phát triển ngày 30/11 và 01/12/2026 (đã cắt thanh trạng thái, làm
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

<!-- TODO nhóm (ghi 06/12/2026): chụp lại Hình 5.14–5.16 trên bản build sau đợt đồng bộ giao diện 05/12/2026 (màn dịch,
thư viện, phòng họp đã đổi), rồi bỏ cụm "trước đợt đồng bộ giao diện ... bản hiện tại" ở đoạn trên. -->

Bộ thu âm gốc trên điện thoại không tự khuếch đại như trình duyệt, nên từ ngày 06/12/2026 ứng dụng khuếch đại phần mềm
tối đa +14 dB cho cả trang dịch lẫn phòng họp (mục 3.4.5). Chưa có trên điện thoại: chọn micro (thư viện WebRTC gốc chỉ dùng micro mặc định của hệ thống) và nút kết thúc phòng cho
chủ phòng (giống web, mục 5.4.4). Ứng dụng cần bản build
phát triển vì các module âm thanh và WebRTC gốc không chạy trong Expo Go, và chưa được phát hành lên kho ứng dụng.

## 5.5 Kiểm thử

### 5.5.1 Chiến lược kiểm thử

Hệ thống được kiểm thử ở năm mức: (1) kiểm thử đơn vị bằng Vitest, trình chạy test của Node (ứng dụng di động) và
pytest (hai sidecar); (2) kiểm thử đầu-cuối API, gồm một bộ chạy trên PostgreSQL thật; (3) kiểm thử trên trình duyệt
thật bằng Playwright, với micro thay bằng tệp WAV; (4) kiểm thử phát lại bản ghi hội thoại thật qua API để đo độ trễ,
nhận diện ngôn ngữ và khả năng chịu rớt kết nối; (5) kiểm tra thiết kế tự động.

### 5.5.2 Kết quả kiểm thử tự động

**Bảng 5.9. Kết quả kiểm thử trên CI (01/12/2026, nhánh `main`)**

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

_Nguồn: lần chạy CI 46696674932 trên GitHub Actions, ngày 01/12/2026._

Bảng 5.9 tổng hợp số test của từng bộ. Cả 14 job của workflow CI đều thành công; lint và kiểm tra kiểu chạy sạch trên mọi
workspace. So với lần chạy ngày 29/11/2026 (8.215 test), số test tăng thêm 560, phần lớn ở tiện ích (từ 912 lên 1.100
test đơn vị) và API (từ 2.125 lên 2.339 test đơn vị, từ 261 lên 319 test e2e trên PostgreSQL) khi API được tách thành
năm service.

Để so sánh, khi bắt đầu giai đoạn xây dựng luồng dịch tiếng nói (giữa tháng 7/2026) API có 82 test, ứng dụng web chưa có test và chưa có lint, và CI chỉ chạy lint,
kiểm tra kiểu và build. Việc bổ sung test cho web xuất phát từ một quan sát cụ thể: cả ba lỗi nghiêm trọng của một vòng phát
triển đều nằm trong mã phía client chưa có test, trong khi lint, kiểm tra kiểu và build đều xanh (mục 3.4.3).

### 5.5.3 Kiểm tra thiết kế tự động

Hai quy tắc thiết kế được viết thành test: mỗi trạng thái màn hình ứng dụng có tối đa một nút màu nhấn chính (trang giới
thiệu: một nút mỗi phần), và tối đa hai bề mặt nổi. Bảng vi phạm đã biết được kiểm tra theo cả hai chiều (sửa một vi
phạm thì test buộc xoá dòng tương ứng) và hiện rỗng. Các test khác kiểm tra ngưỡng tương phản của mọi cặp màu chữ–nền
và sự đồng bộ design token giữa chế độ sáng và tối. Môi trường test (happy-dom) không có mô hình hộp, nên việc tràn
khung được kiểm tra bằng trình duyệt thật ở mục 5.5.5. Ứng dụng di động có bộ kiểm tra riêng (`style-gate.test.ts`) cấm
mã màu viết tay và đếm nút màu nhấn bằng cách đọc mã tĩnh, nên phép đếm này chỉ là xấp xỉ.

### 5.5.4 Kiểm thử khả năng chịu lỗi

**Rớt kết nối.** Bộ đo `benchmarks/socket-drop` cắt kết nối phía trình duyệt ở giây thứ 45: trên production, hội thoại
giữ được 19/19 lượt, trình duyệt kết nối lại sau 593 ms và gửi lại lượt chưa được trả lời; heartbeat 15 giây giải phóng
socket chết sau khoảng 30 giây. **Quá tải sidecar.** Chạy đồng thời một phiên tự nhận diện và hai phiên hai chiều,
sidecar STT nhận 20.632 yêu cầu và không trả lỗi 503 nào; năm socket hai chiều mở cùng lúc từ một tài khoản nhận một
phiên hai chiều và bốn phiên một chiều có ghi lý do giới hạn. **Hạn mức dịch máy.** Test đơn vị mô phỏng lỗi 429 và kiểm
tra hệ thống chờ đúng thời gian, chuyển sang mô hình dự phòng và vẫn giữ văn bản nguồn khi dịch thất bại.

### 5.5.5 Kiểm thử trên production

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
tách nhanh hơn ở mọi cặp 67–137 ms, gộp lại 2.410/4.367 ms so với 2.522/5.293 ms (p50/p95). Các số này gộp mọi lượt và
chưa gồm 500 ms chờ im lặng trước lệnh chốt lượt, nên tính từ lúc người nói dừng thì độ trễ trung vị vào khoảng 2,9–3,0 s;
số phía máy chủ theo từng loại lượt của cùng các lần đo được nêu ở mục 3.4.4. Đường đi Cloudflare → Singapore → máy tại chỗ làm thời gian mạng tăng khoảng 35 ms. Trên môi trường thử trước
khi chuyển: tắt máy tại chỗ thì mọi chức năng trừ `/ws/translate` vẫn chạy và socket dịch bị từ chối (503) trong vòng 1
giây; mất Tailscale 10 giây không làm đứt lượt đang chạy; thu hồi phiên đóng cả hai loại socket trong 0,3–1,1 giây. Sau
khi chuyển, một trong ba lần thử dịch có đọc bản dịch bị từ chối 503 ở bước bắt tay vì không gọi được identity. Đo từ pod
realtime-translate, khoảng 1,5% kết nối mới mất một gói DNS khi phân giải địa chỉ identity qua Tailscale, và thư viện C
trong image chỉ gửi lại gói đó sau 2,5 giây, quá thời hạn 1,5 giây của lời gọi. Lời gọi tới identity được sửa để thử lại
một lần khi không nhận được trả lời (mục 5.1.3).

### 5.5.6 Đối chiếu tiêu chí thành công và yêu cầu phi chức năng

Bảng 5.10 đối chiếu từng yêu cầu phi chức năng ở Bảng 4.3, cùng tiêu chí thử nghiệm người dùng ở mục 1.3.2, với bằng
chứng hiện có; một yêu cầu chỉ được đánh giá "Đạt" khi có phép đo hoặc test kiểm chứng trực tiếp.

**Bảng 5.10. Đối chiếu kết quả với tiêu chí thành công và yêu cầu phi chức năng**

| Yêu cầu                                         | Bằng chứng                                                                                                                                                                                                                                      | Đánh giá                                    |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Độ trễ tới âm thanh dịch đầu tiên dưới 2 s      | Giọng tổng hợp, một máy: 907 ms p50, 1.582 ms p95. Production, giọng thật, Việt → Anh: khoảng 2,1–2,8 s tính từ lúc người nói dừng. Họp video (giọng tổng hợp): 1,38–1,43 s p50 phía người nói | Đạt với giọng tổng hợp; chưa đạt trên production |
| Văn bản tạm cập nhật mỗi 300 ms                 | Production (mục 5.5.5): khoảng cách trung vị 332 ms, p95 442 ms                                                                                                                                                                                  | Đạt một phần (chậm hơn mục tiêu 32 ms)      |
| Hội thoại 10 phút không kết thúc, không mất lượt | Production, 601 s: 2 lần rớt kết nối tự nối lại, lưu đủ 103 lượt. Cắt kết nối có chủ ý (mục 5.5.4): giữ 19/19 lượt                     | Đạt (một lần đo, giọng máy)                 |
| Ít nhất 70% lượt không có lỗi nghiêm trọng      | 77,8% của 162 lượt (17 hội thoại) không có lỗi nghiêm trọng, kể cả lỗi nghe, do giám khảo LLM chấm (mục 3.3.3) | Đạt theo giám khảo LLM; chưa có người chấm |
| Tối đa 6 lượt đồng thời, vượt mức thì từ chối   | Test giới hạn lượt đồng thời đạt; khi giới hạn nhánh họp ở 4/6, `/translate` vẫn thông 4/4 lượt trong 5 lần chạy (mục 3.4.5)                   | Đạt; chưa đo theo số người dùng đồng thời   |
| Nhận dạng và tổng hợp tiếng nói chạy cục bộ     | Nhận dạng, nhận diện ngôn ngữ và tổng hợp tiếng nói chạy trên CPU của máy chủ; chỉ dịch máy và tóm tắt gọi dịch vụ đám mây (Bảng 5.4)                                                                                                            | Đạt                                         |
| Bảo mật                                         | 119/119 test bảo mật chạy lại ngày 30/11/2026 (mục 5.5.5), nằm trong 8.775 test của CI. Chưa có kiểm thử xâm nhập độc lập                                                                                                                        | Đạt ở mức test tự động                      |
| Riêng tư                                        | Lịch sử và bản ghi âm chỉ đọc được qua API có xác thực, theo chủ sở hữu (test trả 404 với người khác đạt). Tệp ghi âm nằm trong bucket đọc công khai, chỉ được bảo vệ bằng khoá ngẫu nhiên 64 bit (mục 4.4.4)                                     | Đạt một phần                                |
| Thêm ngôn ngữ chỉ cần một mục registry          | Mọi cặp ngôn ngữ được suy ra từ một danh sách (mục 5.1.2). Chưa thử thêm ngôn ngữ thứ tư                                                                                                                                                         | Chưa kiểm chứng                             |
| Ba ngôn ngữ giao diện, ba độ rộng, tương phản AA | 90 lần tải trang công khai (ba ngôn ngữ) và 30 lần tải màn hình ứng dụng, ba độ rộng: không trang nào cuộn ngang; axe: 0 vi phạm tương phản trên 3.972 nút chữ (mục 5.5.5). Ứng dụng di động chưa đo                          | Đạt trên web                                |
| 120 credit miễn phí mỗi tháng, chặn khi hết     | Đã triển khai sổ cái credit, đo theo giây, không mở lượt mới khi dưới 1 credit                                                                                                                                                                  | Đạt                                         |
| Người dùng thử tự cài đặt và dùng không cần hỗ trợ | Chưa tổ chức thử nghiệm người dùng                                                                                                                                                                                                           | Chưa kiểm chứng                             |

_Nguồn: nhóm tổng hợp từ các kết quả ở Chương 3 và Chương 5._

## 5.6 Kết luận chương

Chương 5 đã trình bày kiến trúc của hệ thống: năm service chia theo dữ liệu sở hữu, mỗi service một schema, chạy trên
cụm K3s ở hai nơi. Giải pháp AI của Chương 3 được tích hợp qua các giao diện provider: mô hình tiếng nói chạy trong hai
sidecar cạnh realtime-translate, mô hình ngôn ngữ lớn được gọi qua API có mô hình dự phòng. Chương cũng trình bày môi
trường triển khai, CI/CD, giao diện và kết quả kiểm thử. Trong 12 yêu cầu ở Bảng 5.10, bảy yêu cầu đạt, ba yêu cầu chỉ đạt một phần hoặc chưa đạt trên production (độ trễ, nhịp cập
nhật văn bản tạm, riêng tư của bản ghi âm), và hai yêu cầu chưa được kiểm chứng: khả năng thêm ngôn ngữ mới và thử
nghiệm với người dùng.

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
