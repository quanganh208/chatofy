<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Trang bìa theo mẫu "BC - ĐATN - FINGENIUS" trong E:\PTIT\DATN\Mẫu (khung hoa văn, logo PTIT). Bản Word lấy trang
  bìa từ cong-cu/trang-bia.docx (tạo bằng cong-cu/tao-trang-bia.ps1); phần dưới đây chỉ để đọc trong Markdown.
- Mục lục, danh mục hình, danh mục bảng: tạo tự động trong Word (References → Table of Contents / Insert Table
  of Figures) sau khi đặt style Heading và Caption.
- Lời cảm ơn là bản nháp; nhóm nên sửa cho đúng giọng của mình.
-->

**BỘ KHOA HỌC VÀ CÔNG NGHỆ**

**HỌC VIỆN CÔNG NGHỆ BƯU CHÍNH VIỄN THÔNG**

**KHOA CÔNG NGHỆ THÔNG TIN 1**

[LOGO PTIT]

**ĐỒ ÁN TỐT NGHIỆP**

**ĐỀ TÀI**

**NGHIÊN CỨU VÀ PHÁT TRIỂN HỆ THỐNG DỊCH THOẠI THỜI GIAN THỰC CHATOFY**

|                           |                                                  |
| ------------------------- | ------------------------------------------------ |
| Giảng viên hướng dẫn      | : PGS. TS. Nguyễn Trọng Khánh                    |
| Thông tin thành viên nhóm | : 1. Nguyễn Việt Tú - B22DCCN748 - D22CNPM02     |
|                           | 2. Nguyễn Mạc Quang Anh - B22DCCN029 - D22CNPM02 |
| Khoá                      | : 2022 - 2027                                    |
| Hệ                        | : Đại học chính quy                              |

**Hà Nội - 2026**

---

# PHÂN CÔNG NHIỆM VỤ NHÓM THỰC HIỆN

| Thành viên | Nhiệm vụ |
| ---------- | -------- |
| Nguyễn Việt Tú | - Làm tài liệu<br>- Phát triển các service và chức năng trong hệ thống:<br>• Conference service – phòng họp video, phụ đề, giọng dịch, chat có dịch<br>• Workspace service – phần bảng thuật ngữ và biên bản hội thoại<br>- Phát triển giao diện web: giới thiệu, dịch, họp video, lịch sử, thuật ngữ<br>- Phát triển ứng dụng di động: họp video, dịch, thư viện, nhóm, cài đặt<br>- Xây dựng bộ đánh giá: phân loại lỗi dịch, chấm MOS, chống chèn lệnh<br>- Kiểm thử hệ thống, phát hiện và sửa lỗi |
| Nguyễn Mạc Quang Anh | - Làm tài liệu<br>- Thiết kế kiến trúc hệ thống và phát triển các service, chức năng:<br>• Realtime-translate service – luồng dịch thoại thời gian thực<br>• Identity service – tài khoản, xác thực<br>• Workspace service – phần lịch sử hội thoại, ngữ cảnh dịch và nhóm<br>• Billing service – credit, thanh toán<br>• Conference service – phần truyền media qua Cloudflare Realtime SFU<br>- Khảo sát, đo, chọn mô hình AI và phát triển hai sidecar tiếng nói<br>- Phát triển giao diện web, tiện ích Chrome và phần nền của ứng dụng di động<br>- Triển khai hệ thống trên cụm K3s, thiết lập quy trình CI/CD<br>- Kiểm thử hệ thống, phát hiện và sửa lỗi |

**Link dự án:** https://github.com/quanganh208/chatofy

## NHÓM THỰC HIỆN TỰ ĐÁNH GIÁ

| TT  | SV thực hiện         | Thái độ tham gia | Mức hoàn thành CV | Kỹ năng giao tiếp | Kỹ năng hợp tác | Kỹ năng lãnh đạo |
| --- | -------------------- | ---------------- | ----------------- | ----------------- | --------------- | ---------------- |
| 1   | Nguyễn Việt Tú       | 5                | 5                 | 5                 | 5               | 5                |
| 2   | Nguyễn Mạc Quang Anh | 5                | 5                 | 5                 | 5               | 5                |

**_Ghi chú:_**

- Thái độ tham gia: Đánh giá điểm thái độ tham gia công việc chung của nhóm (từ 0: không tham gia, đến 5: chủ động,
  tích cực).
- Mức hoàn thành CV: Đánh giá điểm mức độ hoàn thành công việc được giao (từ 0: không hoàn thành, đến 5: hoàn thành
  xuất sắc).
- Kỹ năng giao tiếp: Đánh giá điểm khả năng tương tác, giao tiếp trong nhóm (từ 0: không hoặc giao tiếp rất yếu, đến 5:
  giao tiếp xuất sắc).
- Kỹ năng hợp tác: Đánh giá điểm khả năng hợp tác, hỗ trợ lẫn nhau, giải quyết mâu thuẫn, xung đột (từ 0: không hợp tác,
  đến 5: hợp tác rất tốt).
- Kỹ năng lãnh đạo: Đánh giá điểm khả năng lãnh đạo (từ 0: không có khả năng lãnh đạo, đến 5: có khả năng lãnh đạo tốt,
  tổ chức và điều phối công việc trong nhóm hiệu quả).

---

# LỜI CAM ĐOAN

Chúng em xin cam đoan rằng đây là đồ án do nhóm sinh viên thực hiện, có sự hỗ trợ từ tập thể giáo viên hướng dẫn. Các
nội dung nghiên cứu và kết quả trong đề tài này là trung thực và do các thành viên trong nhóm thực hiện. Những số liệu
trong các bảng biểu phục vụ cho việc phân tích, nhận xét, đánh giá được các thành viên trong nhóm thu thập từ các nguồn
khác nhau có ghi trong phần tài liệu tham khảo hoặc lấy từ thực nghiệm.

Nếu bị phát hiện có bất kỳ sự gian lận nào, các thành viên trong nhóm xin hoàn toàn chịu trách nhiệm.

---

# LỜI CẢM ƠN

Trước hết, chúng em xin bày tỏ lòng biết ơn sâu sắc tới thầy PGS. TS. Nguyễn Trọng Khánh, giảng viên hướng dẫn, đã
tận tình định hướng, góp ý và tạo điều kiện để chúng em hoàn thành đồ án này. Những nhận xét của thầy giúp chúng em
nhìn ra điểm yếu trong cách tiếp cận và giữ được sự nghiêm túc trong từng phép đo.

Chúng em xin gửi lời cảm ơn tới Ban Giám đốc Học viện Công nghệ Bưu chính Viễn thông và các thầy cô trong Khoa Công
nghệ Thông tin 1 đã truyền đạt cho chúng em nền tảng kiến thức trong suốt những năm học tập tại Học viện.

Chúng em cũng cảm ơn gia đình và bạn bè đã luôn động viên, và cảm ơn những người đã dành thời gian giúp chúng em
ghi âm hội thoại và góp ý trong quá trình xây dựng hệ thống.

Dù đã cố gắng, đồ án chắc chắn không tránh khỏi thiếu sót. Chúng em rất mong nhận được ý kiến đóng góp của quý thầy cô
để đề tài được hoàn thiện hơn.

Chúng em xin chân thành cảm ơn!

_Hà Nội, ngày ..... tháng 12 năm 2026_

**ĐẠI DIỆN NHÓM SINH VIÊN**

(ký, họ tên)

---

# NHẬN XÉT, ĐÁNH GIÁ, CHO ĐIỂM

**(Của Giảng viên hướng dẫn)**

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

Điểm: .................................... (Bằng chữ: ....................................)

_Hà Nội, ngày ..... tháng ..... năm 20....._

**GIẢNG VIÊN HƯỚNG DẪN**

_(Ký và ghi rõ họ tên)_

---

# NHẬN XÉT, ĐÁNH GIÁ, CHO ĐIỂM

**(Của Giảng viên phản biện)**

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

.......................................................................................................................................

Điểm: .................................... (Bằng chữ: ....................................)

_Hà Nội, ngày ..... tháng ..... năm 20....._

**CÁN BỘ - GIẢNG VIÊN PHẢN BIỆN**

_(Ký và ghi rõ họ tên)_

---

# MỤC LỤC

[Tạo tự động trong Word]

# DANH MỤC CÁC KÝ HIỆU VÀ CHỮ VIẾT TẮT

| Từ viết tắt | Tiếng Anh                                                                        | Tiếng Việt                                                     |
| ----------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| ACID        | Atomicity, Consistency, Isolation, Durability                                    | Tính nguyên tử, nhất quán, cô lập, bền vững của giao dịch      |
| AI          | Artificial Intelligence                                                          | Trí tuệ nhân tạo                                               |
| API         | Application Programming Interface                                                | Giao diện lập trình ứng dụng                                   |
| ARIA        | Accessible Rich Internet Applications                                            | Bộ thuộc tính hỗ trợ truy cập cho ứng dụng web                 |
| ASGI        | Asynchronous Server Gateway Interface                                            | Chuẩn giao tiếp bất đồng bộ giữa máy chủ web và ứng dụng Python |
| ASR         | Automatic Speech Recognition                                                     | Nhận dạng tiếng nói tự động                                    |
| CER         | Character Error Rate                                                             | Tỷ lệ lỗi ký tự                                                |
| CI/CD       | Continuous Integration / Continuous Deployment                                   | Tích hợp liên tục / triển khai liên tục                        |
| CPU         | Central Processing Unit                                                          | Bộ xử lý trung tâm                                             |
| CTC         | Connectionist Temporal Classification                                            | Phương pháp gán nhãn chuỗi theo từng khung âm thanh            |
| CSS         | Cascading Style Sheets                                                           | Ngôn ngữ định kiểu trang web                                   |
| DNS         | Domain Name System                                                               | Hệ thống phân giải tên miền                                    |
| DOM         | Document Object Model                                                            | Mô hình đối tượng tài liệu                                     |
| DTLS        | Datagram Transport Layer Security                                                | Bảo mật tầng giao vận cho gói tin UDP                          |
| e2e         | End-to-end                                                                       | Đầu-cuối                                                       |
| GPU         | Graphics Processing Unit                                                         | Bộ xử lý đồ hoạ                                                |
| HTML        | HyperText Markup Language                                                        | Ngôn ngữ đánh dấu siêu văn bản                                 |
| HTTP(S)     | Hypertext Transfer Protocol (Secure)                                             | Giao thức truyền siêu văn bản (bảo mật)                        |
| IP          | Internet Protocol                                                                | Giao thức Internet                                             |
| ITN         | Inverse Text Normalization                                                       | Chuẩn hoá văn bản ngược                                        |
| ITU-T       | International Telecommunication Union – Telecommunication Standardization Sector | Bộ phận tiêu chuẩn viễn thông của Liên minh Viễn thông Quốc tế |
| JSON        | JavaScript Object Notation                                                       | Ký pháp đối tượng JavaScript                                   |
| JWT         | JSON Web Token                                                                   | Token web dạng JSON                                            |
| LID         | Language Identification                                                          | Nhận diện ngôn ngữ                                             |
| LLM         | Large Language Model                                                             | Mô hình ngôn ngữ lớn                                           |
| MCU         | Multipoint Control Unit                                                          | Bộ điều khiển đa điểm                                          |
| MOS         | Mean Opinion Score                                                               | Điểm đánh giá trung bình                                       |
| MQM         | Multidimensional Quality Metrics                                                 | Thước đo chất lượng đa chiều                                   |
| MT          | Machine Translation                                                              | Dịch máy                                                       |
| MVCC        | Multi-Version Concurrency Control                                                | Điều khiển truy cập đồng thời đa phiên bản                     |
| OCI         | Oracle Cloud Infrastructure                                                      | Hạ tầng đám mây Oracle                                         |
| OCPU        | Oracle CPU                                                                       | Đơn vị CPU của OCI (một nhân vật lý)                           |
| ONNX        | Open Neural Network Exchange                                                     | Định dạng trao đổi mô hình nơ-ron mở                           |
| ORM         | Object-Relational Mapping                                                        | Ánh xạ đối tượng – quan hệ                                     |
| p50 / p95   | 50th / 95th percentile                                                           | Trung vị / phân vị 95                                          |
| PCM         | Pulse-Code Modulation                                                            | Điều chế xung mã                                               |
| QR          | Quick Response (code)                                                            | Mã phản hồi nhanh                                              |
| RAM         | Random-Access Memory                                                             | Bộ nhớ truy cập ngẫu nhiên                                     |
| REST        | Representational State Transfer                                                  | Kiến trúc truyền trạng thái đại diện                           |
| RNN-T       | Recurrent Neural Network Transducer                                              | Bộ chuyển đổi mạng nơ-ron hồi quy                              |
| RTF         | Real-Time Factor                                                                 | Hệ số thời gian thực                                           |
| SDP         | Session Description Protocol                                                     | Giao thức mô tả phiên                                          |
| SFU         | Selective Forwarding Unit                                                        | Bộ chuyển tiếp chọn lọc                                        |
| SMTP        | Simple Mail Transfer Protocol                                                    | Giao thức truyền thư đơn giản                                  |
| SRTP        | Secure Real-time Transport Protocol                                              | Giao thức truyền tải thời gian thực bảo mật                    |
| SSR         | Server-Side Rendering                                                            | Kết xuất phía máy chủ                                          |
| STT         | Speech-to-Text                                                                   | Chuyển tiếng nói thành văn bản                                 |
| TCP         | Transmission Control Protocol                                                    | Giao thức điều khiển truyền vận                                |
| TDT         | Token-and-Duration Transducer                                                    | Transducer dự đoán token và thời lượng                         |
| TTFA        | Time to First Audio                                                              | Thời gian tới âm thanh đầu tiên                                |
| TTL         | Time To Live                                                                     | Thời hạn sống của dữ liệu                                      |
| TTS         | Text-to-Speech                                                                   | Tổng hợp tiếng nói                                             |
| UDP         | User Datagram Protocol                                                           | Giao thức gói dữ liệu người dùng                               |
| UML         | Unified Modeling Language                                                        | Ngôn ngữ mô hình hoá thống nhất                                |
| URL         | Uniform Resource Locator                                                         | Địa chỉ tài nguyên thống nhất                                  |
| VAD         | Voice Activity Detection                                                         | Phát hiện hoạt động giọng nói                                  |
| VPN         | Virtual Private Network                                                          | Mạng riêng ảo                                                  |
| WAN         | Wide Area Network                                                                | Mạng diện rộng                                                 |
| WAV         | Waveform Audio File Format                                                       | Định dạng tệp âm thanh dạng sóng                               |
| WCAG        | Web Content Accessibility Guidelines                                             | Hướng dẫn về khả năng truy cập nội dung web                    |
| WebRTC      | Web Real-Time Communication                                                      | Truyền thông thời gian thực trên web                           |
| WER         | Word Error Rate                                                                  | Tỷ lệ lỗi từ                                                   |
| YAML        | YAML Ain't Markup Language                                                       | Định dạng tệp cấu hình dạng văn bản                            |

# DANH MỤC CÁC HÌNH VẼ

[Tạo tự động trong Word từ chú thích "Hình x.y"]

# DANH MỤC CÁC BẢNG

[Tạo tự động trong Word từ chú thích "Bảng x.y"]

# CHƯƠNG 1. TỔNG QUAN VỀ BÀI TOÁN

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Mục 1.2 dựa trên tìm kiếm web ngày 19/11/2026; tính năng sản phẩm thương mại thay đổi nhanh, cần kiểm lại
  trước khi nộp. Nguồn ghi ở cuối file.
- Trích dẫn đã đánh số theo IEEE, khớp với 07-tai-lieu-tham-khao.md.
-->

Chương này phát biểu bài toán dịch thoại thời gian thực và các thách thức kỹ thuật, khảo sát các sản phẩm hiện có để xác
định khoảng trống, từ đó đặt ra mục tiêu và phạm vi của đồ án. Cuối chương nêu các đóng góp chính và bố cục của báo cáo.

## 1.1. Đặt vấn đề

Người Việt Nam làm việc với đối tác nước ngoài hay đi du lịch thường phải trò chuyện bằng một ngôn ngữ không phải tiếng
mẹ đẻ. Các công cụ dịch phổ biến chỉ phục vụ một tình huống (dịch mặt đối mặt trên điện thoại, hoặc phụ đề dịch gắn với một
nền tảng họp trả phí) và xử lý hoàn toàn trên đám mây. Trong khi đó, mô hình tiếng nói mã nguồn mở đã đủ nhỏ để chạy trên
CPU, và mô hình ngôn ngữ lớn dịch tốt nhiều cặp ngôn ngữ. Đề tài "Nghiên cứu và phát triển hệ thống dịch thoại thời gian
thực Chatofy" kiểm chứng việc ghép các thành phần này thành một hệ thống đủ nhanh để trò chuyện tự nhiên, chạy trên máy
không có GPU, dùng chung cho hội thoại trực tiếp lẫn họp trực tuyến.

### 1.1.1. Phát biểu bài toán

Dịch thoại thời gian thực (_real-time speech translation_) là bài toán nhận lời nói ở ngôn ngữ nguồn và tạo
ra bản dịch ở ngôn ngữ đích, dưới dạng chữ, giọng nói hoặc cả hai, trong khi cuộc hội thoại đang diễn ra.
Khác với dịch văn bản, đầu vào là một luồng âm thanh liên tục: hệ thống phải tự quyết định khi nào một câu đã
kết thúc, câu đó thuộc ngôn ngữ nào và do ai nói, rồi mới dịch.

Với hội thoại, trải nghiệm phụ thuộc vào ba yếu tố: **độ trễ** từ khi người nói dừng đến khi người nghe nhận được bản
dịch (trễ quá lớn thì hai người nói chồng lên nhau hoặc phải chờ lâu); **độ chính xác**, với lỗi đến từ nghe sai, dịch sai
hoặc cắt câu sai chỗ; và **phản hồi liên tục**, tức người dùng thấy chữ hiện ra trong lúc đang nói.

### 1.1.2. Hai hướng tiếp cận

**Hướng tầng (_cascade_)** ghép ba thành phần độc lập: nhận dạng tiếng nói (ASR hoặc STT) chuyển âm thanh thành
văn bản, dịch máy (MT) chuyển văn bản sang ngôn ngữ đích, và tổng hợp tiếng nói (TTS) đọc bản dịch. Ưu điểm là
mỗi thành phần có thể thay thế và đánh giá riêng, văn bản trung gian dùng được cho phụ đề và lưu trữ. Nhược điểm
là độ trễ cộng dồn qua ba bước và lỗi của bước trước lan sang bước sau.

**Hướng đầu-cuối (_end-to-end_)** dùng một mô hình duy nhất nhận âm thanh và sinh trực tiếp bản dịch, thường là
giọng nói. Hướng này có thể giảm độ trễ và giữ được ngữ điệu, nhưng khó kiểm soát từng bước, khó thêm thuật ngữ
riêng, thường chỉ có dưới dạng dịch vụ đám mây, và không nhất thiết hỗ trợ mọi cặp ngôn ngữ.

Chatofy chọn hướng tầng. Nhóm đã dùng thử một mô hình đầu-cuối (Gemini Live [1]); lý do lựa chọn được trình bày ở
mục 3.1.1.

### 1.1.3. Các thách thức kỹ thuật

Các thách thức chính gồm: **phát hiện điểm kết thúc câu** (_endpointing_), vì chờ im lặng lâu thì chậm, chờ ngắn thì cắt
giữa câu; **phân lượt** (_turn-taking_) khi hai người dùng chung một micro; **nhận diện ngôn ngữ** của từng lượt ở chế độ
hai chiều; **tiếng vọng**, khi micro thu lại bản dịch phát ra loa; **tài nguyên**, vì mô hình lớn cần GPU; và **tiếng
Việt**, ngôn ngữ có thanh điệu, nhiều từ đồng âm, còn ít mô hình mã nguồn mở chất lượng cao.

## 1.2. Khảo sát các sản phẩm hiện có

### 1.2.1. Google Translate và thiết bị phiên dịch cầm tay

Chế độ hội thoại của Google Translate cho phép hai người dùng chung một điện thoại: ứng dụng nghe, dịch qua lại giữa hai ngôn
ngữ và đọc bản dịch. Ứng dụng không lưu lịch sử có cấu trúc, không có bảng thuật ngữ riêng và không dùng được trong cuộc
họp trực tuyến. Các máy phiên dịch cầm tay hoạt động tương tự trên phần cứng riêng, tiện cho du lịch nhưng tốn chi phí
thiết bị và không phục vụ họp trực tuyến.

### 1.2.2. Microsoft Translator – hội thoại nhiều thiết bị

Microsoft Translator từng cho phép mỗi người tham gia hội thoại bằng thiết bị riêng, nói và đọc bản dịch bằng ngôn ngữ
của mình [2]. Từ cuối năm 2022, hội thoại chỉ tạo được từ ứng dụng di động; ứng dụng web chỉ còn dùng để tham gia [3].
Tính năng này không dùng được trong các nền tảng họp.

### 1.2.3. Google Meet – dịch giọng nói và phụ đề dịch

Google Meet có phụ đề dịch và dịch giọng nói bằng Gemini; tháng 10/2026, dịch giọng nói mở rộng lên 63 ngôn ngữ trên web,
Android và iOS, có tự nhận diện ngôn ngữ, thay cho bản trước chỉ có một số cặp ngôn ngữ và phải đặt một cặp cho cả cuộc
họp [4]. Các tính năng này gắn với gói Google Workspace hoặc Google AI trả phí và chỉ dùng trong Google Meet.

### 1.2.4. Zoom – phụ đề dịch và dịch giọng nói

Zoom có phụ đề dịch là tiện ích trả phí, hỗ trợ 35 ngôn ngữ, có tiếng Việt [5]. Tháng 7/2026, Zoom ra mắt
Voice Translator dịch bằng giọng nói trong cuộc họp, dành cho tài khoản Pro, Business và Enterprise qua ứng dụng máy tính
kèm ZoomMate hoặc gói Live Translation; tính năng hỗ trợ tiếng Anh, Trung, Tây Ban Nha, Pháp, Nhật, chưa có tiếng Việt [6].

### 1.2.5. So sánh và định hướng

**Bảng 1.1. So sánh tính năng các sản phẩm (theo thông tin công bố đến tháng 11/2026)**

| Tiêu chí                              | Google Translate | Google Meet           | Zoom                   | Chatofy                   |
| ------------------------------------- | ---------------- | --------------------- | ---------------------- | ------------------------- |
| Hội thoại mặt đối mặt                 | Có               | Không                 | Không                  | Có                        |
| Họp video có dịch                     | Không            | Có (gói trả phí)      | Có (gói trả phí)       | Có                        |
| Dịch trong cuộc gọi của nền tảng khác | Không            | Không                 | Không                  | Có (tiện ích Chrome)      |
| Đọc bản dịch thành tiếng              | Có               | Có                    | Có, chưa có tiếng Việt | Có                        |
| Lưu và tìm kiếm lịch sử hội thoại     | Hạn chế          | Theo bản ghi cuộc họp | Theo bản ghi cuộc họp  | Có                        |
| Bảng thuật ngữ, ngữ cảnh dịch riêng   | Không            | Không                 | Không                  | Có, dùng chung trong nhóm |
| Biên bản tự động                      | Không            | Có (gói trả phí)      | Có (gói trả phí)       | Có                        |
| Tự triển khai trên máy chủ riêng      | Không            | Không                 | Không                  | Có (phần tiếng nói)       |

_Nguồn: tổng hợp từ [4]–[6]; cột Google Translate và hai dòng lưu lịch sử, biên bản tự động theo dùng thử của nhóm._

Microsoft Translator không được đưa vào Bảng 1.1 vì hội thoại nhiều thiết bị chỉ còn tạo được từ ứng dụng di động [3] và
không dùng được trong họp trực tuyến.

Theo Bảng 1.1, các sản phẩm lớn hoặc chỉ phục vụ hội thoại mặt đối mặt, hoặc chỉ phục vụ cuộc họp trên chính nền tảng
của mình, và xử lý chủ yếu trên đám mây. Một số sản phẩm xử lý ngay trên thiết bị, ví dụ Live Translation của Apple với
tai nghe AirPods sau khi đã tải ngôn ngữ [7], nhưng gắn với thiết bị của một hãng và không phục vụ họp trực tuyến
hay tiện ích trình duyệt, nên không đưa vào bảng. Chatofy dùng chung một luồng dịch cho cả ba tình huống (hội thoại trực
tiếp, họp video và cuộc gọi trên nền tảng khác), hỗ trợ thuật ngữ riêng của người dùng và nhóm, và chạy phần tiếng nói
trên chính máy chủ của hệ thống (trong báo cáo gọi là chạy cục bộ). Nhờ vậy phần tiếng nói không tốn phí theo lượt và
giọng nói không phải gửi tới dịch vụ nhận dạng hay tổng hợp bên ngoài; dịch máy, media cuộc họp và lưu bản ghi âm vẫn
dùng dịch vụ đám mây.

## 1.3. Mục tiêu của đồ án

### 1.3.1. Mục tiêu tổng quát

Từ các khoảng trống ở mục 1.2.5, đồ án đặt mục tiêu xây dựng một hệ thống dịch thoại thời gian thực đủ nhanh để hai
người trò chuyện tự nhiên, chạy phần tiếng nói trên máy chủ không có GPU, và dùng chung một luồng dịch cho cả ba tình
huống: hội thoại trực tiếp, họp video và cuộc gọi trên nền tảng khác. Đồ án không huấn luyện mô hình mới; mỗi lựa chọn
kỹ thuật được quyết định bằng phép đo trên chính phần cứng sẽ chạy.

### 1.3.2. Mục tiêu cụ thể

Mục tiêu tổng quát được cụ thể hoá thành sáu mục tiêu:

- Dịch hội thoại giữa tiếng Việt, tiếng Anh và tiếng Trung với độ trễ từ lúc người nói dừng đến lúc nghe bản dịch dưới 2
  giây.
- Chạy nhận dạng và tổng hợp tiếng nói cục bộ trên CPU, không cần khoá API cho phần tiếng nói.
- Hỗ trợ hội thoại hai chiều Việt–Anh trên một thiết bị, tự nhận diện ngôn ngữ và người nói của từng lượt.
- Dùng chung một luồng dịch cho hội thoại trực tiếp trên web, họp video có dịch, và cuộc gọi trên Google Meet, Zoom,
  Facebook qua tiện ích Chrome.
- Đánh giá từng lựa chọn kỹ thuật bằng thực nghiệm có thể tái lập.
- Người dùng thử tự cài đặt và sử dụng được hệ thống mà không cần hỗ trợ.

Bảng 1.2 cho biết mỗi mục tiêu xuất phát từ thách thức hay khoảng trống nào, và được đánh giá ở đâu trong báo cáo.

**Bảng 1.2. Mục tiêu cụ thể, nguồn gốc và nơi đánh giá**

| Mục tiêu                                          | Xuất phát từ                                                         | Đánh giá ở              |
| ------------------------------------------------- | -------------------------------------------------------------------- | ----------------------- |
| Độ trễ dưới 2 giây cho ba ngôn ngữ                | Thách thức về độ trễ và điểm kết thúc câu (mục 1.1.3)                | Mục 3.4, Bảng 5.5      |
| Tiếng nói chạy cục bộ trên CPU                    | Thách thức về tài nguyên; các sản phẩm khảo sát chủ yếu xử lý trên đám mây | Mục 3.2, Bảng 5.5      |
| Hội thoại hai chiều Việt–Anh trên một thiết bị    | Thách thức về phân lượt và nhận diện ngôn ngữ (mục 1.1.3)            | Mục 3.2.3, 3.2.4        |
| Một luồng dịch cho ba tình huống                  | Mỗi sản phẩm chỉ phục vụ một tình huống (Bảng 1.1)                   | Mục 3.4.5, 4.4.4        |
| Thực nghiệm tái lập được                          | Số liệu công bố của mô hình không phản ánh phần cứng và dữ liệu thật | Chương 3                |
| Người dùng tự cài đặt và sử dụng                  | Hệ thống hướng tới người dùng phổ thông, không có người hỗ trợ       | Bảng 5.5               |

### 1.3.3. Đối tượng, phạm vi và phương pháp nghiên cứu

**Đối tượng nghiên cứu** là các kỹ thuật nhận dạng và tổng hợp tiếng nói, nhận diện ngôn ngữ và người nói, dịch máy
bằng mô hình ngôn ngữ lớn, truyền thông thời gian thực qua WebSocket và WebRTC, và kiến trúc microservice triển khai
trên cụm Kubernetes. **Phạm vi:** trọng tâm là luồng dịch hội thoại trên web và họp video có dịch; các chức năng hỗ trợ
(tài khoản, lịch sử, thuật ngữ, nhóm, credit), tiện ích Chrome và ứng dụng di động được trình bày ở mức thiết kế và
giao diện. Đóng góp của đồ án nằm ở kỹ thuật hệ thống và phương pháp đánh giá.

**Phương pháp** là "khảo sát → đo đạc → quyết định": đo các phương án bằng bộ đo tái lập được trên chính phần cứng sẽ
chạy, quyết định theo ngưỡng đặt trước và đo lại sau mỗi thay đổi.

## 1.4. Đóng góp chính và bố cục của báo cáo

### 1.4.1. Đóng góp chính

Đồ án tập trung vào năm nội dung sau; kết quả của từng nội dung được trình bày ở các mục ghi kèm.

1. Xây dựng luồng dịch thoại dạng tầng chạy phần tiếng nói trên CPU, trong đó các bước xử lý chạy chồng lên nhau để
   giảm độ trễ (mục 3.4).
2. So sánh các phương án nhận diện ngôn ngữ theo từng lượt và chọn phương án cho hội thoại hai chiều Việt–Anh (mục
   3.2.3).
3. Thiết kế chức năng họp video dịch theo từng người nghe, dùng chung luồng dịch với hội thoại trực tiếp (mục 3.4.5 và
   4.4.4).
4. Xây dựng lớp chuẩn hoá cách hiển thị văn bản tiếng Việt sau nhận dạng, gồm chữ số, dấu câu và viết hoa (mục 3.2.2).
5. Xây dựng quy trình đánh giá chất lượng dịch bằng mô hình ngôn ngữ lớn và dùng kết quả để cải tiến luồng dịch (mục
   3.3).

### 1.4.2. Bố cục của báo cáo

Sau Chương 1, Chương 2 trình bày cơ sở lý thuyết và các công nghệ sử dụng. Chương 3 khảo sát, đánh giá các phương pháp cho
từng khâu của luồng dịch và đề xuất giải pháp. Chương 4 phân tích và thiết kế hệ thống dựa trên giải pháp đó. Chương 5
trình bày cài đặt, triển khai, giao diện và kiểm thử. Phần Kết luận, kiến nghị tổng kết kết quả, hạn chế và hướng phát
triển.

## 1.5. Kết luận chương

Chương 1 đã phát biểu bài toán dịch thoại thời gian thực, nêu hai hướng tiếp cận và các thách thức kỹ thuật, và khảo sát
các sản phẩm hiện có. Từ các khoảng trống tìm được, đồ án đặt mục tiêu xây dựng một luồng dịch dạng tầng, phần tiếng nói
chạy cục bộ trên CPU, dùng chung cho hội thoại trực tiếp, họp video và cuộc gọi trên nền tảng khác. Chương 2 trình bày cơ
sở lý thuyết và các công nghệ được dùng để xây dựng hệ thống.

<!--
Nguồn tra cứu cho mục 1.2 (19/11/2026):
- https://workspaceupdates.googleblog.com/2026/10/real-time-speech-translation-in-google-Meet-expands-to-63-languages-with-automatic-language-detection.html
- https://workspaceupdates.googleblog.com/2026/04/speech-translation-in-google-meet-is-now-rolling-out-to-mobile-devices.html
- https://www.microsoft.com/en-us/translator/help/live-feature/
- https://www.microsoft.com/en-us/translator/blog/2022/08/03/transitioning-the-microsoft-translator-web-app-to-a-simplified-experience
- https://techcommunity.microsoft.com/discussions/microsoft-365/microsoft-translator-conversation-feature-stopped-working-%E2%80%9Cunable-to-create-new-/4460628
- https://www.whistleout.com/CellPhones/Apps/is-microsoft-translator-worth-downloading (nguồn thứ cấp, mốc 06/2026)
- https://www.zoom.com/en/blog/translated-captions
- https://news.zoom.com/bridge-the-language-gap-and-connect-people-with-zoom-translated-captions/
-->

# CHƯƠNG 2. CƠ SỞ LÝ THUYẾT

Chương này trình bày cơ sở lý thuyết và các công nghệ dùng để xây dựng Chatofy, chia thành bốn nhóm: công nghệ AI, công
nghệ triển khai, công nghệ frontend và công nghệ backend. Với mỗi công nghệ, chương nêu khái niệm, đặc điểm chính và cách
Chatofy sử dụng; chi tiết thiết kế và cài đặt nằm ở Chương 4 và Chương 5.

## 2.1. Công nghệ AI

Mục này trình bày các kỹ thuật AI mà luồng dịch dạng tầng (mục 1.1.2) dựa vào, theo thứ tự xử lý trong luồng.

### 2.1.1. Nhận dạng tiếng nói

Nhận dạng tiếng nói tự động (_Automatic Speech Recognition_, ASR) chuyển tín hiệu âm thanh thành chuỗi ký tự hoặc từ. Âm
thanh thường được biến đổi thành đặc trưng phổ Mel (_log-Mel filterbank_), mỗi khung khoảng 10 ms, rồi đưa qua một bộ mã
hoá (_encoder_) mạng nơ-ron. Có bốn họ kiến trúc giải mã phổ biến: CTC, transducer (kèm biến thể TDT), mã hoá–giải mã và
không tự hồi quy. CTC (_Connectionist Temporal Classification_) [8] là họ đơn giản nhất: mỗi khung âm thanh cho ra một
token hoặc ký hiệu rỗng, độc lập với các token đã sinh.

**Mô hình transducer (RNN-T).** Đề xuất bởi Graves [9], gồm bộ mã hoá âm thanh, mạng dự đoán (_prediction
network_) mô hình hoá chuỗi token đã sinh, và mạng nối (_joint network_) kết hợp hai nguồn để dự đoán token tiếp
theo hoặc ký hiệu rỗng. Transducer phù hợp với nhận dạng streaming và có độ trễ thấp. Zipformer [10] là
một bộ mã hoá cho transducer, xử lý chuỗi ở nhiều tốc độ khung khác nhau theo cấu trúc giống U-Net để giảm chi phí
tính toán. Chatofy dùng mô hình Zipformer 30 triệu tham số cho tiếng Việt.

**Token-and-Duration Transducer (TDT).** Mở rộng của transducer: ngoài token, mô hình dự đoán thêm số khung cần bỏ
qua, giúp giải mã nhanh hơn. Parakeet-TDT-0.6B-v2, mô hình Chatofy dùng cho tiếng Anh, ghép bộ mã hoá
FastConformer [11] với bộ giải mã TDT [12], và tự sinh dấu câu, chữ hoa.

**Mô hình mã hoá–giải mã (encoder–decoder).** Whisper [13] là mô hình Transformer mã hoá–giải mã được
huấn luyện trên khoảng 680.000 giờ dữ liệu đa ngôn ngữ có giám sát yếu, đồng thời thực hiện nhiều tác vụ: nhận dạng,
dịch sang tiếng Anh và nhận diện ngôn ngữ. Giải mã tự hồi quy của Whisper chậm trên CPU, nên Chatofy chỉ dùng phần
xác suất ngôn ngữ của Whisper base để nhận diện ngôn ngữ. PhoWhisper [14] là Whisper được tinh chỉnh
cho tiếng Việt.

**Mô hình không tự hồi quy.** Paraformer [15] dự đoán số token và sinh toàn bộ chuỗi trong một bước,
nhanh hơn giải mã tự hồi quy. Chatofy dùng Paraformer cho tiếng Trung.

**Giải mã và danh sách từ ưu tiên.** Giải mã tham lam (_greedy search_) chọn token có xác suất cao nhất ở mỗi bước;
giải mã chùm (_beam search_) giữ nhiều giả thuyết song song. Danh sách từ ưu tiên (_hotwords_ hoặc _contextual
biasing_) cộng điểm cho các cụm từ biết trước như tên riêng.

**Chỉ số đánh giá.** Tỷ lệ lỗi từ được tính:

$$\text{WER} = \frac{S + D + I}{N}$$

trong đó $S$, $D$, $I$ là số từ bị thay thế, xoá, chèn, và $N$ là số từ của câu tham chiếu. Với tiếng Trung, không
có khoảng trắng giữa các từ, nên dùng tỷ lệ lỗi ký tự (CER). Tốc độ được đo bằng hệ số thời gian thực
$\text{RTF} = t_{\text{xử lý}} / t_{\text{âm thanh}}$.

### 2.1.2. Phát hiện giọng nói và phân lượt

Bộ phát hiện giọng nói (_Voice Activity Detection_, VAD) phân loại mỗi khung âm thanh là có tiếng nói hay không.
Cách đơn giản nhất là so biên độ căn quân phương (_root mean square_, RMS) của khung với một ngưỡng; các mô hình học sâu như Silero VAD [16] phân biệt
tốt hơn tiếng nói với nhạc và tiếng ồn.

Từ đầu ra VAD, hệ thống xác định điểm kết thúc lượt: một lượt kết thúc khi im lặng kéo dài quá một khoảng chờ
(_hangover_). Khoảng chờ dài làm tăng độ trễ, khoảng chờ ngắn làm cắt câu khi người nói ngập ngừng. Một kỹ thuật bù
trừ là **dịch suy đoán**: bắt đầu xử lý ngay khi có im lặng ngắn, và chỉ dùng kết quả nếu sau đó người nói thực sự
dừng.

### 2.1.3. Nhận diện ngôn ngữ và nhận diện người nói

**Nhận diện ngôn ngữ** (_Language Identification_, LID) xác định ngôn ngữ của một đoạn âm thanh. Có thể dùng mô hình
chuyên dụng (như MMS-LID [17], AmberNet [18]), dùng xác suất ngôn ngữ của một mô hình ASR đa ngôn ngữ (như Whisper),
hoặc cho nhiều bộ nhận dạng cùng chạy rồi so sánh độ tin cậy. Độ chính xác giảm mạnh với đoạn âm thanh ngắn, nên
hệ thống thời gian thực phải cân bằng giữa hiển thị nhãn sớm và hiển thị nhãn đúng.

**Nhận diện người nói** dựa trên vector đặc trưng giọng nói (_speaker embedding_): một mạng nơ-ron ánh xạ đoạn âm
thanh thành một vector có số chiều cố định, sao cho các đoạn của cùng một người gần nhau. Độ tương đồng giữa hai vector
$a$ và $b$ được đo bằng cosine:

$$\cos(a, b) = \frac{a \cdot b}{\lVert a \rVert \, \lVert b \rVert}$$

Chatofy dùng CAM++ [19], một mạng xác minh người nói dựa trên mạng nơ-ron trễ thời gian (TDNN) với cơ chế che theo ngữ cảnh, sinh vector
192 chiều.

### 2.1.4. Tổng hợp tiếng nói

Tổng hợp tiếng nói (_Text-to-Speech_, TTS) hiện đại gồm hai phần: mô hình âm học sinh biểu diễn trung gian (như phổ
Mel) từ văn bản, và bộ tạo sóng âm (_vocoder_) chuyển biểu diễn đó thành tín hiệu. Nhiều mô hình mới gộp hai phần
thành một. Kokoro-82M [20] là mô hình 82 triệu tham số, giấy phép Apache-2.0, được Chatofy dùng cho tiếng Anh và tiếng
Trung. VieNeu [21] là mô hình TTS tiếng Việt mã nguồn mở có API sinh âm thanh dạng luồng; Chatofy dùng bản VieNeu v3
Turbo cho tiếng Việt.

Ba chỉ số chính để đánh giá TTS:

- **MOS** (_Mean Opinion Score_): người nghe chấm điểm từ 1 đến 5, lấy trung bình, theo khuyến nghị ITU-T P.800
  [22].
- **Độ dễ hiểu**: đưa âm thanh tổng hợp qua một mô hình ASR rồi đo WER so với văn bản gốc (_round-trip WER_).
- **TTFA** (_time to first audio_): thời gian tới mẫu âm thanh đầu tiên. Với dạng luồng, cần xét thêm việc âm thanh
  có bị ngắt quãng không (_underrun_), tức tốc độ sinh có theo kịp tốc độ phát không.

### 2.1.5. Dịch máy bằng mô hình ngôn ngữ lớn

Các mô hình ngôn ngữ lớn (LLM) hiện nay dịch tốt nhiều cặp ngôn ngữ mà không cần huấn luyện riêng. Chất lượng có thể
cải thiện bằng lời nhắc (_prompt_) chứa ngữ cảnh hội thoại trước đó, chủ đề và bảng thuật ngữ. Gọi API ở chế độ luồng
(_streaming_) giúp nhận token đầu tiên sớm hơn. Hai rủi ro cần xử lý: hạn mức yêu cầu của nhà cung cấp, và **tấn công
chèn lệnh** (_prompt injection_), tức văn bản cần dịch là lời người dùng nên có thể chứa câu lệnh khiến mô hình làm
theo thay vì dịch.

**Đánh giá chất lượng dịch.** Các thước đo tự động truyền thống so bản dịch với bản tham chiếu: BLEU [23] dựa
trên n-gram từ, chrF [24] dựa trên n-gram ký tự. COMET [25] dùng mô hình nơ-ron học từ điểm do người
chấm; biến thể CometKiwi [26] không cần bản tham chiếu. Khung MQM (_Multidimensional Quality Metrics_)
[27] phân loại từng lỗi theo loại và mức độ nghiêm trọng. Gần đây, nhiều nghiên cứu dùng chính LLM làm giám khảo
(_LLM-as-a-judge_) [28]; cách này cần được hiệu chuẩn trên các lỗi biết trước để đảm bảo đáng tin.

**Nhà cung cấp mô hình.** Chatofy không tự chạy mô hình ngôn ngữ lớn mà gọi qua API: DeepSeek V4 Flash [29] dịch nháp,
GPT-5.6 Sol hậu biên tập bản nháp với ngữ cảnh hội thoại, và Gemini 3.7 Flash tóm tắt biên bản. Các mô hình được gọi
qua cổng Command Code [30], một API chung cho nhiều nhà cung cấp, với DeepSeek gọi trực tiếp làm dự phòng. Mọi lời gọi
nằm sau giao diện `TranslationProvider` và `SummarizationProvider`, nên đổi mô hình không phải sửa luồng dịch. Cách
chọn từng mô hình bằng đo chất lượng và độ trễ được trình bày ở mục 3.3.

### 2.1.6. Thư viện suy luận ONNX Runtime và sherpa-onnx

Mô hình học sâu thường được huấn luyện bằng PyTorch hay TensorFlow, nhưng khi đưa vào sản phẩm, việc kéo theo cả
framework huấn luyện vừa nặng vừa chậm. ONNX (_Open Neural Network Exchange_) là định dạng mở biểu diễn mô hình dưới
dạng đồ thị tính toán, độc lập với framework đã tạo ra nó. ONNX Runtime [31] là engine suy luận đa nền tảng cho định dạng
này: nó tối ưu đồ thị và chọn bộ thực thi phù hợp với phần cứng, nên cùng một tệp mô hình chạy được trên CPU amd64 lẫn
arm64. Mô hình còn có thể được lượng tử hoá (_quantization_) từ số thực 32 bit xuống số nguyên 8 bit (int8), giảm khoảng
bốn lần kích thước và tăng tốc trên CPU, đổi lại một sai số nhỏ.

sherpa-onnx [32] là thư viện mã nguồn mở của dự án k2-fsa, xây trên ONNX Runtime, gói sẵn các thành phần của một hệ
thống tiếng nói: nhận dạng với nhiều họ mô hình (transducer, Paraformer, Whisper…), phát hiện giọng nói, trích vector
người nói, khôi phục dấu câu và tổng hợp tiếng nói. Thư viện chạy hoàn toàn trên CPU, không cần PyTorch lúc chạy, nên phù
hợp với mục tiêu chạy phần tiếng nói trên máy không có GPU.

Chatofy dùng sherpa-onnx 1.13 trên ONNX Runtime 1.27 trong hai sidecar Python. Sidecar `local-stt` chạy các mô hình nhận
dạng, nhận diện ngôn ngữ, đặc trưng giọng nói và dấu câu; sidecar `local-tts` chạy Kokoro-82M qua sherpa-onnx, còn VieNeu
chạy bằng engine ONNX riêng của gói `vieneu`. Mỗi sidecar là một máy chủ HTTP nhỏ viết bằng FastAPI [33], một framework web
Python dựa trên chuẩn ASGI, và được service realtime-translate gọi qua mạng nội bộ (Bảng 4.11).

## 2.2. Công nghệ triển khai

Mục này trình bày các công nghệ dùng để chia hệ thống thành các phần độc lập, đóng gói, triển khai và vận hành chúng.

### 2.2.1. Kiến trúc microservice

Ứng dụng nguyên khối (_monolith_) gói mọi chức năng trong một tiến trình và triển khai một lần cho cả hệ thống. Kiến trúc
microservice chia ứng dụng thành nhiều service nhỏ, mỗi service phụ trách một miền nghiệp vụ, chạy trong tiến trình riêng
và giao tiếp với service khác qua mạng [34]. Mỗi service được build, triển khai và đặt lên máy chạy độc lập với các service
còn lại, nên lỗi hay việc nâng cấp một service không buộc dừng cả hệ thống. Cái giá là hệ thống trở thành hệ phân tán: lời
gọi giữa các service có thể chậm hoặc thất bại, dữ liệu nằm ở nhiều nơi, và việc triển khai, giám sát phức tạp hơn [35].
Để phần lớn thao tác chỉ cần một service, ranh giới service thường được vạch theo dữ liệu mà mỗi miền nghiệp vụ sở
hữu.

**Mỗi service một cơ sở dữ liệu** (_database per service_) là mẫu thiết kế trong đó dữ liệu của một service chỉ được
đọc và ghi qua chính service đó [36]. Mẫu này giữ các service tách rời nhau, nhưng giữa dữ liệu của hai service không còn
khoá ngoại hay giao dịch chung; tính nhất quán giữa chúng do tầng ứng dụng đảm bảo.

**Giao tiếp giữa các service** có hai dạng. Giao tiếp đồng bộ (REST qua HTTP, hoặc gRPC) dùng khi bên gọi phải có câu trả
lời mới làm tiếp được. Giao tiếp bất đồng bộ qua hàng đợi hoặc luồng sự kiện, ví dụ Redis Streams [37], dùng khi bên gửi
không cần chờ: bên nhận đọc sự kiện theo nhịp của mình, và sự kiện vẫn được giữ lại nếu bên nhận tạm ngừng.

Bảng 2.1 so sánh hai kiến trúc.

**Bảng 2.1. So sánh kiến trúc nguyên khối và kiến trúc microservice**

| Tiêu chí           | Nguyên khối                                         | Microservice                                                           |
| ------------------ | --------------------------------------------------- | ---------------------------------------------------------------------- |
| Triển khai         | Một lần cho cả hệ thống                             | Từng service, độc lập                                                  |
| Đặt lên máy chạy   | Toàn bộ trên cùng một máy                           | Mỗi service đặt trên máy phù hợp với tài nguyên nó cần                 |
| Ảnh hưởng khi lỗi  | Một lỗi có thể làm ngừng cả hệ thống                | Lỗi khoanh vùng trong một service                                      |
| Dữ liệu            | Một cơ sở dữ liệu, có khoá ngoại và giao dịch chung | Mỗi service một phần dữ liệu; nhất quán do tầng ứng dụng đảm bảo       |
| Giao tiếp nội bộ   | Gọi hàm trong cùng tiến trình                       | Gọi qua mạng, có thể chậm hoặc thất bại                                |
| Vận hành           | Đơn giản                                            | Phức tạp hơn: nhiều image, nhiều bản phát hành, cần giám sát phân tán |

_Nguồn: tổng hợp từ [34]–[36]._

Chatofy tách API NestJS thành năm service theo dữ liệu mỗi miền sở hữu: identity, workspace, billing, conference và
realtime-translate (mục 4.4.3). Lý do chính của việc tách là đặt phần cần CPU (realtime-translate và hai sidecar tiếng
nói) trên máy tại chỗ, tách khỏi phần phải chạy liên tục trên máy đám mây.

### 2.2.2. Container và Docker

Container đóng gói một ứng dụng cùng các thư viện, môi trường chạy và cấu hình nó cần thành một image, chạy giống nhau
trên mọi máy. Khác với máy ảo mang theo cả một hệ điều hành khách, các container dùng chung nhân hệ điều hành của máy
chủ và chỉ được cô lập về tiến trình, mạng, hệ thống tệp và tài nguyên nhờ hai cơ chế namespace và cgroup của Linux, nên
khởi động trong vài giây và tốn ít bộ nhớ hơn.

Docker [38] là bộ công cụ phổ biến nhất để build và chạy container. Image được mô tả bằng một Dockerfile, mỗi lệnh tạo
ra một lớp (_layer_); lớp không đổi được lấy lại từ bộ nhớ đệm nên build lại nhanh. Kỹ thuật build nhiều giai đoạn
(_multi-stage build_) chỉ chép sản phẩm cần chạy sang image cuối, nên image nhỏ và ít thành phần có thể bị tấn công. Một
image có thể được build cho nhiều kiến trúc CPU (amd64, arm64) dưới cùng một tên. Docker Compose mô tả nhiều container
chạy cùng nhau trong một tệp YAML, thường dùng cho môi trường phát triển.

Trong Chatofy, mỗi service của API và mỗi sidecar có một image riêng; image của API được build cho cả amd64 và arm64 vì
hai máy của cụm khác kiến trúc. Khi phát triển, PostgreSQL, Redis và hai sidecar chạy bằng Docker Compose (mục 5.1.1).

### 2.2.3. Kubernetes và K3s

Khi hệ thống gồm nhiều container chạy trên nhiều máy, cần một bộ điều phối quyết định container chạy ở máy nào, khởi
động lại container bị lỗi và thay phiên bản mà không ngừng dịch vụ. Kubernetes [39] là bộ điều phối container mã nguồn
mở phổ biến nhất. Một cụm Kubernetes gồm mặt phẳng điều khiển (_control plane_), nơi lưu trạng thái mong muốn của cụm
và ra quyết định, và các máy chạy công việc gọi là node. Người vận hành khai báo trạng thái mong muốn bằng các đối tượng
viết bằng YAML; các bộ điều khiển liên tục so sánh và đưa trạng thái thực tế về trạng thái đó.

Các đối tượng chính gồm: **pod**, đơn vị chạy nhỏ nhất, gồm một hoặc vài container dùng chung mạng; **Deployment**, giữ
đúng số bản sao của một pod và thay dần pod cũ bằng phiên bản mới (_rolling update_); **Service**, cấp cho một nhóm pod
một địa chỉ ổn định; **Ingress**, định tuyến yêu cầu HTTP từ ngoài cụm vào; **ConfigMap** và **Secret**, chứa cấu hình và
dữ liệu bí mật; và **PersistentVolume**, ổ lưu trữ bền vững. Bộ lập lịch đặt pod lên node theo tài nguyên yêu cầu và các
ràng buộc như taint: node có taint từ chối mọi pod không khai báo chịu được taint đó. Chính sách mạng (_NetworkPolicy_)
quy định pod nào được gọi tới pod nào.

K3s [40] là bản phân phối Kubernetes được chứng nhận, gọn nhẹ, đóng gói trong một tệp chạy, dùng ít bộ nhớ, chạy được
trên arm64 và kèm sẵn Traefik làm ingress, phù hợp với cụm nhỏ vài máy.

Production của Chatofy là một cụm K3s gồm hai node, một máy đám mây và một máy tại chỗ (mục 5.1.3).

### 2.2.4. Helm

Một ứng dụng trên Kubernetes cần nhiều tệp cấu hình gần như giống nhau giữa các service và các môi trường. Helm [41] là
trình quản lý gói cho Kubernetes: nó gói các tệp này thành một chart gồm các mẫu (_template_) và một tệp giá trị
(`values.yaml`), rồi thay giá trị vào mẫu khi cài. Mỗi lần cài hoặc nâng cấp tạo một bản phát hành (_release_) có số thứ
tự, nên có thể quay lại bản trước bằng một lệnh. Hook của Helm chạy một job ở thời điểm xác định, ví dụ migration cơ sở dữ
liệu trước khi nâng cấp. Trong Chatofy, mỗi service là một bản phát hành Helm riêng (mục 5.2.2).

### 2.2.5. Mạng riêng và cổng vào: WireGuard, Tailscale và Cloudflare Tunnel

Khi các node của một cụm nằm ở những mạng khác nhau, ví dụ một máy trên đám mây và một máy sau bộ chuyển đổi địa chỉ
mạng (NAT) của mạng gia đình, chúng cần một mạng riêng để nhìn thấy nhau. WireGuard [42] là giao thức mạng riêng ảo (VPN)
mã hoá mọi gói tin giữa hai máy, gọn và nhanh nhờ có bản cài trong nhân Linux. Tailscale [43] dựng mạng riêng giữa nhiều
máy dựa trên WireGuard: tự phân phối khoá, tự tìm đường vượt NAT và cấp cho mỗi máy một địa chỉ cố định, nên không phải mở
cổng trên router.

Để đưa người dùng từ Internet vào hệ thống, cách truyền thống là mở cổng 443 trên máy chủ, để lộ địa chỉ IP của máy.
Cloudflare Tunnel [44] đảo chiều kết nối: tiến trình `cloudflared` trong hệ thống chủ động mở kết nối ra mạng của
Cloudflare, và yêu cầu của người dùng đi vào qua kết nối đó. Trong Chatofy, hai node của cụm nối với nhau qua Tailscale,
còn mọi yêu cầu từ Internet đi qua Cloudflare Tunnel, nên không máy nào mở cổng ra ngoài.

### 2.2.6. Tích hợp và triển khai liên tục với GitHub Actions

Tích hợp liên tục (_Continuous Integration_, CI) là thực hành tự động build và kiểm thử mỗi thay đổi mã ngay khi được
đẩy lên, để lỗi được phát hiện sớm thay vì tích tụ tới lúc phát hành. Triển khai liên tục (_Continuous Deployment_, CD)
tự động đưa bản đã qua kiểm thử lên môi trường chạy thật. GitHub Actions [45] là nền tảng CI/CD tích hợp trong GitHub.
Mỗi workflow là một tệp YAML được kích hoạt bởi một sự kiện như đẩy mã, mở pull request hay một workflow khác chạy xong,
gồm các job chạy song song hoặc nối tiếp trên máy chạy (_runner_). Trong monorepo, Turborepo lưu đệm kết quả build và kiểm
thử theo nội dung đầu vào của từng package, nên phần không đổi không phải chạy lại. Chatofy dùng các workflow để kiểm tra
mã, build image, triển khai các service có thay đổi và phát hành tiện ích (mục 5.2).

## 2.3. Công nghệ Frontend

Chatofy có ba ứng dụng phía người dùng: ứng dụng web, tiện ích Chrome và ứng dụng di động. Cả ba viết bằng TypeScript và
React, nằm chung một monorepo quản lý bằng Turborepo và pnpm, nên dùng chung các package: hợp đồng dữ liệu (`types`),
client gọi API (`api-client`), thư viện thu âm, phân lượt và phát âm thanh (`realtime-client`) và bản dịch giao diện ba
ngôn ngữ (`i18n`) (mục 4.4.1).

### 2.3.1. React và Next.js

React [46] là thư viện JavaScript xây dựng giao diện theo component. Giao diện được chia thành các component nhỏ, mỗi
component là một hàm nhận dữ liệu đầu vào (_props_) và trả về mô tả giao diện. Khi trạng thái (_state_) thay đổi, React
tính lại phần giao diện bị ảnh hưởng, so với bản trước và chỉ cập nhật những nút DOM thực sự khác. Hook (`useState`, `useEffect`…) cho phép component giữ trạng thái và xử lý tác dụng phụ như mở kết nối WebSocket hay xin
quyền dùng micro.

Next.js [47] là framework React cho ứng dụng web đầy đủ. App Router của Next.js tổ chức trang theo cấu trúc thư mục và
hỗ trợ kết xuất phía máy chủ (_Server-Side Rendering_, SSR) cũng như sinh trang tĩnh, nên trang công khai có sẵn nội dung
HTML ngay khi tải, tốt cho tốc độ hiển thị đầu tiên và cho công cụ tìm kiếm.

Ứng dụng web của Chatofy dùng Next.js 16 với React 19. Các trang giới thiệu, đăng ký và đăng nhập được kết xuất phía máy
chủ; các màn hình ứng dụng (dịch hội thoại, lịch sử, thuật ngữ, họp video) là component phía client, gọi API qua REST và
WebSocket. Phiên đăng nhập trên web do Auth.js quản lý, giữ token trong cookie của máy chủ web thay vì trong bộ nhớ trình
duyệt.

### 2.3.2. Tailwind CSS và shadcn/ui

Tailwind CSS [48] là framework CSS theo hướng tiện ích (_utility-first_): thay vì viết lớp CSS riêng cho từng thành phần,
giao diện được tạo bằng cách ghép các lớp nhỏ có sẵn, mỗi lớp ứng với một thuộc tính, như `flex`, `p-4` hay `text-sm`.
Màu sắc, khoảng cách và cỡ chữ được định nghĩa tập trung thành các biến thiết kế (_design token_), nên giao diện nhất
quán và đổi được giữa chế độ sáng, tối. Khi build, Tailwind chỉ sinh các lớp thực sự được dùng nên tệp CSS nhỏ.

shadcn/ui [49] không phải thư viện cài dưới dạng gói phụ thuộc mà là bộ mã nguồn component (nút, hộp thoại, menu, thông
báo…) được chép thẳng vào dự án để tuỳ biến. Các component xây trên Radix UI, vốn đã xử lý sẵn thao tác bằng bàn phím,
quản lý focus và thuộc tính ARIA cho trình đọc màn hình, rồi được tạo kiểu bằng Tailwind.

Chatofy dùng Tailwind CSS 4 và các component theo shadcn/ui đặt trong package `ui`, dùng chung cho web và tiện ích; ứng
dụng di động dùng NativeWind để viết cùng kiểu lớp Tailwind trên React Native.

### 2.3.3. WebRTC và mô hình kết nối cuộc họp

WebRTC [50] là tập chuẩn cho phép trình duyệt truyền âm thanh, video và dữ liệu trực tiếp với độ trễ thấp qua giao thức
UDP. Ba API chính là `getUserMedia` lấy luồng từ camera và micro, `RTCPeerConnection` thiết lập kết nối và truyền media
(luôn được mã hoá bằng DTLS-SRTP), và `RTCDataChannel` truyền dữ liệu tuỳ ý. Hai bên trao đổi mô tả phiên (SDP) theo mô
hình offer/answer qua một kênh báo hiệu do ứng dụng tự dựng. Giao thức thiết lập kết nối ICE [51] tìm đường vượt qua bộ
chuyển đổi địa chỉ mạng (NAT): thử địa chỉ cục bộ, địa chỉ công khai do máy chủ STUN (_Session Traversal Utilities for
NAT_) cho biết, và cuối cùng là chuyển tiếp qua máy chủ TURN (_Traversal Using Relays around NAT_).

Một cuộc họp nhiều người có thể tổ chức theo ba mô hình kết nối, so sánh trong Bảng 2.2.

**Bảng 2.2. So sánh các mô hình kết nối cuộc họp**

| Mô hình       | Cách hoạt động                                           | Ưu điểm                                   | Nhược điểm                                                   |
| ------------- | -------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------ |
| Lưới (_mesh_) | Mỗi người gửi trực tiếp tới mọi người khác               | Không cần máy chủ media                   | Băng thông tải lên tăng theo số người; chỉ hợp với 2–4 người |
| MCU           | Máy chủ giải mã, trộn tất cả thành một luồng rồi gửi lại | Mỗi người chỉ nhận một luồng              | Máy chủ tốn CPU; tăng độ trễ                                 |
| SFU           | Máy chủ chuyển tiếp chọn lọc các luồng, không giải mã    | Nhẹ cho máy chủ, độ trễ thấp, mở rộng tốt | Mỗi người nhận nhiều luồng                                   |

Trong ba mô hình ở Bảng 2.2, Chatofy dùng SFU do Cloudflare Realtime [52] cung cấp, vì SFU nhẹ và trễ thấp, còn dùng dịch
vụ có sẵn thì nhóm không phải tự vận hành máy chủ media. API của Chatofy giữ khoá bí mật và điều khiển SFU qua HTTPS; trình
duyệt và ứng dụng di động (qua `react-native-webrtc`) chỉ trao đổi media với SFU.

### 2.3.4. Tiện ích Chrome Manifest V3 và WXT

Tiện ích trình duyệt là chương trình nhỏ viết bằng HTML, CSS và JavaScript, mở rộng chức năng của trình duyệt. Manifest
V3 [53] là chuẩn hiện hành của tiện ích Chrome: logic nền chạy trong một service worker mà trình duyệt có thể tắt khi
rảnh, mã tải từ xa bị cấm, và mọi quyền phải khai báo trong tệp manifest. Service worker không có DOM nên không thu hay
xử lý âm thanh được; những việc này được đưa sang một tài liệu ẩn (_offscreen document_). API `tabCapture` cho phép lấy
luồng âm thanh của một tab khi người dùng chủ động bấm vào tiện ích trên tab đó, và content script chèn giao diện vào
trang đang mở.

WXT [54] là framework phát triển tiện ích: tự sinh manifest từ cấu trúc thư mục các điểm vào (_entrypoint_), hỗ trợ
TypeScript và React, nạp lại tự động khi phát triển, và đóng gói tiện ích cho nhiều trình duyệt.

Tiện ích của Chatofy lấy âm thanh của tab Google Meet, Zoom hoặc Facebook bằng `tabCapture`, xử lý trong tài liệu ẩn và gửi
lên cùng kênh `/ws/translate` với ứng dụng web; bản dịch hiện trong một khung nổi trên trang cuộc gọi (mục 5.3.5).

### 2.3.5. Expo và React Native

React Native [55] cho phép viết ứng dụng di động bằng React: component được ánh xạ sang thành phần giao diện gốc của iOS
và Android thay vì chạy trong trình duyệt nhúng, nên ứng dụng có cảm giác và hiệu năng của ứng dụng gốc mà vẫn dùng chung
ngôn ngữ và nhiều mã với web. Expo [56] là bộ công cụ và nền tảng xây quanh React Native: cung cấp sẵn module truy cập
micro, camera và bộ nhớ an toàn của thiết bị; Expo Router định tuyến màn hình theo cấu trúc thư mục giống Next.js; bản
build phát triển (_development build_) cho phép dùng thư viện có mã gốc như WebRTC; và dịch vụ EAS build, ký ứng dụng
trên đám mây.

Ứng dụng di động của Chatofy dùng Expo SDK 58 (React Native 0.88), với TanStack Query để lấy và lưu đệm dữ liệu từ API và
`react-native-webrtc` cho họp video, và dùng lại các package `types`, `api-client`, `realtime-client` và `i18n` của web.

## 2.4. Công nghệ Backend

Phía máy chủ của Chatofy gồm API NestJS chia thành năm service, hai sidecar tiếng nói (mục 2.1.6), cơ sở dữ liệu
PostgreSQL, Redis và kho lưu trữ tệp Cloudflare R2.

### 2.4.1. NestJS

NestJS [57] là framework Node.js để xây dựng ứng dụng phía máy chủ bằng TypeScript. Ứng dụng được tổ chức thành các
module; mỗi module gom các controller (nhận yêu cầu HTTP), provider (xử lý nghiệp vụ) và gateway (nhận sự kiện WebSocket)
của một miền nghiệp vụ. Cơ chế tiêm phụ thuộc (_dependency injection_) tự tạo và nối các đối tượng, nên một thành phần
chỉ phụ thuộc vào giao diện của thành phần khác và dễ được thay bằng bản giả khi kiểm thử. Mỗi yêu cầu đi qua một chuỗi
thành phần có thể tái sử dụng: guard kiểm tra quyền truy cập, pipe kiểm tra và chuyển đổi dữ liệu đầu vào, interceptor
xử lý trước và sau handler, và exception filter chuyển lỗi thành phản hồi thống nhất.

Chatofy dùng NestJS 12 trên Express; mỗi trong năm service là một module gốc có điểm khởi chạy riêng (mục 4.4.3). Dữ liệu
đầu vào được kiểm tra bằng schema zod: cùng một schema trong package `types` vừa kiểm tra yêu cầu ở API, vừa sinh kiểu
TypeScript cho client và tài liệu OpenAPI.

### 2.4.2. WebSocket

HTTP hoạt động theo mô hình yêu cầu–phản hồi: client hỏi, máy chủ trả lời, nên máy chủ không tự gửi dữ liệu cho client
khi có kết quả mới. WebSocket [58] giải quyết điều này. Kết nối bắt đầu bằng một yêu cầu HTTP có header
`Upgrade: websocket`; máy chủ trả mã 101 (_Switching Protocols_), và từ đó kết nối TCP được giữ mở làm kênh hai chiều,
cả hai phía gửi được bất cứ lúc nào. Dữ liệu đi dưới dạng khung (_frame_) văn bản hoặc nhị phân với phần đầu chỉ vài
byte, nên phù hợp để gửi liên tục các khung âm thanh nhỏ. Vì chạy trên TCP, dữ liệu đến đủ và đúng thứ tự, điều cần
thiết khi gửi âm thanh để nhận dạng; đổi lại, một gói tin bị mất làm chậm các gói phía sau. So với WebRTC, WebSocket đơn
giản hơn vì không cần báo hiệu, ICE hay máy chủ TURN, và máy chủ nhận trực tiếp dữ liệu để xử lý.

Chatofy dùng WebSocket cho hai kênh: `/ws/translate`, qua đó client gửi khung âm thanh và lệnh điều khiển, còn máy chủ
trả văn bản tạm, bản dịch và âm thanh bản dịch; và `/ws/conference`, kênh báo hiệu và sự kiện của cuộc họp. Mỗi loại
thông điệp có một schema zod dùng chung giữa API và client (mục 4.5.3).

### 2.4.3. PostgreSQL và Prisma

PostgreSQL [59] là hệ quản trị cơ sở dữ liệu quan hệ mã nguồn mở, bảo đảm các tính chất ACID của giao dịch (nguyên tử,
nhất quán, cô lập, bền vững). Cơ chế đa phiên bản (_MVCC_) cho phép thao tác đọc không chặn thao tác ghi. PostgreSQL hỗ
trợ kiểu dữ liệu JSONB, nhiều loại chỉ mục (B-tree, GIN, GiST) và cơ chế extension; extension `pg_trgm` chia chuỗi
thành các bộ ba ký tự (_trigram_) để tìm kiếm gần đúng và tìm chuỗi con nhanh bằng chỉ mục GIN. Một cơ sở dữ liệu có
thể chia thành nhiều schema, mỗi schema là một không gian tên chứa bảng riêng và có thể phân quyền theo vai trò (_role_).

Prisma [60] là ORM cho TypeScript. Mô hình dữ liệu được khai báo trong tệp `schema.prisma`, từ đó Prisma sinh một client
có kiểu đầy đủ, nên truy vấn sai tên cột hay sai kiểu bị phát hiện ngay khi biên dịch. Prisma Migrate sinh tệp migration
SQL từ mỗi thay đổi của mô hình và áp dụng chúng theo thứ tự lên cơ sở dữ liệu.

Chatofy dùng PostgreSQL 16 với bốn schema theo mẫu mỗi service một cơ sở dữ liệu (mục 2.2.1); mỗi service có vai trò đăng
nhập, Prisma client và chuỗi migration riêng (mục 4.5.2).

### 2.4.4. Redis

Redis là kho dữ liệu khoá–giá trị lưu trong bộ nhớ, đọc ghi với độ trễ dưới một mili giây. Ngoài chuỗi, Redis hỗ trợ
nhiều cấu trúc dữ liệu (hash, tập hợp, danh sách, stream) và thời hạn sống (_TTL_) cho từng khoá. Script Lua chạy nguyên
tử trên máy chủ Redis, nên dùng được cho thao tác "kiểm tra rồi ghi" mà không cần khoá. Redis Streams [37] là cấu trúc
nhật ký chỉ ghi thêm: bên gửi thêm sự kiện vào cuối, các nhóm tiêu thụ (_consumer group_) đọc theo nhịp riêng và xác
nhận sự kiện đã xử lý; sự kiện chưa xác nhận nằm trong danh sách chờ để bên nhận đòi lại, nên không bị mất.

Chatofy dùng Redis 8 cho ba việc: lưu refresh token xoay vòng, lưu mã đăng nhập một lần của tiện ích (mục 4.5.4) và làm
luồng sự kiện (Bảng 4.9).

### 2.4.5. Lưu trữ đối tượng Cloudflare R2

Lưu trữ đối tượng (_object storage_) lưu tệp dưới dạng đối tượng trong các bucket, truy cập qua HTTP theo khoá, phù hợp
cho dữ liệu lớn, không có cấu trúc như ảnh, âm thanh và bản sao lưu, thay vì lưu thẳng trong cơ sở dữ liệu. API S3 của
Amazon đã trở thành chuẩn chung cho loại dịch vụ này. Cloudflare R2 [61] là dịch vụ lưu trữ đối tượng tương thích API
S3 và không tính phí băng thông khi tải dữ liệu ra.

Chatofy dùng R2 qua thư viện AWS SDK cho S3 để lưu ảnh đại diện, bản ghi âm hội thoại và bản sao lưu cơ sở dữ liệu đã
mã hoá; bản sao lưu nằm trong một bucket riêng tư (mục 5.2.2).

## 2.5. Kết luận chương

Chương 2 đã trình bày cơ sở lý thuyết và các công nghệ dùng để xây dựng Chatofy: công nghệ AI cho từng khâu của luồng
dịch dạng tầng, công nghệ triển khai cho một hệ microservice trên cụm K3s hai máy, công nghệ frontend cho ba ứng dụng
web, tiện ích và di động, và công nghệ backend gồm NestJS, WebSocket, PostgreSQL, Redis và R2. Bảng 2.3 tổng hợp lý do
chọn. Chương 3 đánh giá phương án cho từng khâu.

**Bảng 2.3. Tổng hợp các công nghệ sử dụng**

| Thành phần | Công nghệ | Lý do lựa chọn |
| --- | --- | --- |
| Tiếng nói | sherpa-onnx, ONNX Runtime | Chạy các mô hình tiếng nói trên CPU |
| Dịch máy | DeepSeek, GPT, Gemini qua API | Chọn bằng phép đo chất lượng và độ trễ |
| Triển khai | Docker, K3s, Helm | Cụm hai máy; quay lại được từng service |
| Mạng | Tailscale, Cloudflare Tunnel | Không máy nào mở cổng ra ngoài |
| CI/CD | GitHub Actions, Turborepo | Chỉ chạy và triển khai phần thay đổi |
| Web | Next.js, React, Tailwind CSS, shadcn/ui | Kết xuất phía máy chủ; component dùng lại |
| Họp video | WebRTC, Cloudflare Realtime SFU | Không phải tự vận hành máy chủ media |
| Tiện ích | Chrome Manifest V3, WXT | Thu được âm thanh của tab cuộc gọi |
| Di động | Expo, React Native | Dùng lại mã TypeScript và package chung |
| Máy chủ | NestJS, zod | Chia module; API và client chung schema |
| Thời gian thực | WebSocket | Kênh hai chiều cho âm thanh và văn bản |
| Cơ sở dữ liệu | PostgreSQL, Prisma | Dữ liệu quan hệ; migration; chỉ mục trigram |
| Bộ nhớ đệm | Redis | Lưu refresh token; sự kiện giữa các service |
| Lưu trữ tệp | Cloudflare R2 | Tương thích S3, không tính phí tải ra |

# CHƯƠNG 3. KHẢO SÁT VÀ ĐÁNH GIÁ PHƯƠNG PHÁP DỊCH THOẠI THỜI GIAN THỰC

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Mọi số liệu lấy từ docs/development-journey.md và benchmarks/*/README.md tại commit cc8585f7.
- [HÌNH 3.x] là chỗ cần chèn hình; mô tả nằm ngay trong ngoặc.
- Trích dẫn đã đánh số theo IEEE, khớp với 07-tai-lieu-tham-khao.md.
-->

Chương này khảo sát và đánh giá các phương pháp cho từng khâu của luồng dịch thoại thời gian thực trên máy tính không
có GPU. Các mô hình nhận dạng và tổng hợp tiếng nói là mô hình tiền huấn luyện mã nguồn mở; đóng góp của nhóm nằm ở việc
chọn mô hình bằng đo đạc, kỹ thuật ghép nối thành luồng thời gian thực, và phương pháp đánh giá. Kết quả của chương là giải
pháp ở mục 3.5, làm đầu vào cho phân tích và thiết kế hệ thống ở Chương 4.

## 3.1. Phương pháp khảo sát và đánh giá

**Công trình liên quan.** Ba nhóm nghiên cứu liên quan trực tiếp tới các quyết định của chương. Về dịch đồng thời, STACL
[62] bắt đầu dịch sau khi nhận trước _k_ từ nguồn (chính sách _wait-k_), còn Arivazhagan và cộng sự [63] dịch
lại từ đầu mỗi khi câu nguồn dài thêm và cho thấy cách này đạt kết quả ngang các hệ thống dịch đồng thời dù chỉ được sửa
rất ít. Chatofy đi theo hướng thứ hai: bản dịch tạm được dịch lại và chỉ hiện chữ, còn giọng đọc chỉ phát bản dịch của
lượt đã chốt.

Về nhận dạng tức thời bằng mô hình không hỗ trợ streaming, Whisper-Streaming [64] chỉ chốt phần đầu câu mà hai lần
đọc liên tiếp cùng cho ra. Văn bản tạm của Chatofy dùng cùng nguyên tắc, với bộ nhận dạng nhỏ hơn để đọc lại được mỗi
300 ms trên CPU. Seamless [65] là hướng ngược lại: một mô hình đầu-cuối dịch tiếng nói dạng luồng, không có các
khâu thay được riêng.

Về đánh giá bản dịch không có tham chiếu, GEMBA-MQM [66] dùng GPT-4 đánh dấu đoạn lỗi theo khung MQM. Giám khảo ở
mục 3.3.2 làm theo cách tương tự, có thêm bước hiệu chuẩn bằng lỗi cài cắm và tách lỗi nghe khỏi lỗi dịch.

### 3.1.1. Luồng xử lý dạng tầng

Chatofy dùng kiến trúc tầng (_cascade_) gồm ba bước: nhận dạng tiếng nói (STT), dịch máy (MT) và tổng
hợp tiếng nói (TTS). Client (trang web, tiện ích hoặc ứng dụng di động) thu âm, gửi khung âm thanh qua
WebSocket `/ws/translate` tới máy chủ NestJS. Máy chủ gọi hai dịch vụ phụ (_sidecar_) chạy cục bộ trên CPU: `local-stt` (cổng 8002) và
`local-tts` (cổng 8003). Riêng bước dịch máy gọi dịch vụ đám mây. Hình 3.1 thể hiện luồng xử lý này.

![Hình 3.1. Luồng xử lý dạng tầng của một lượt dịch](hinh/hinh-3-1-luong-xu-ly-tang.png "cao 7,8 cm")

Trong Hình 3.1, ngôn ngữ của lượt được xác định trước để chọn bộ nhận dạng. Từ văn bản nhận dạng, bước hiển thị và bước
dịch nháp chạy song song. Giọng đọc dùng bản dịch nháp; hậu biên tập chạy nền và chỉ thay dòng chữ.

Kiến trúc tầng được chọn thay cho mô hình dịch giọng nói đầu-cuối (_speech-to-speech_) vì ba lý do. Thứ nhất, mỗi khâu
thay được độc lập qua một giao diện chung (`SttProvider`, `TranslationProvider`, `TtsProvider`). Thứ hai, văn bản trung
gian dùng được cho phụ đề, lịch sử và biên bản họp. Thứ ba, nhóm đã dùng thử Gemini Live [1] (một mô hình dịch giọng nói
trực tiếp), từng chạy cho họp video đến tháng 10/2026; tại thời điểm đó mô hình này không nhận tiếng Trung, ngôn ngữ thứ
ba của Chatofy. Đây là nhận xét khi dùng thử, không phải một phép đo.

### 3.1.2. Môi trường và nguyên tắc đo

Các phép đo chạy trên máy tính để bàn dùng Intel Core i7-11700K (8 nhân vật lý), 32 GB RAM, không
dùng GPU. Giai đoạn đầu dùng Windows 11; từ tháng 9/2026 máy chuyển sang Ubuntu. Các bảng số liệu ghi
rõ hệ điều hành khi điều kiện khác nhau.

Nhóm áp dụng bốn nguyên tắc sau; chỗ nào không theo được thì ghi rõ tại chỗ:

1. **Đo trên phần cứng đích, không dựa vào số công bố.** Khoảng 25 bộ đo là các dự án độc lập trong thư mục
   `benchmarks/`, không được ứng dụng import.
2. **Đặt ngưỡng trước khi đo.** Ví dụ, STT phải có hệ số thời gian thực RTF ≤ 0,3 và độ trễ p95 ≤ 2 s. Ngoại lệ là bộ đo
   nhận diện ngôn ngữ, có ngưỡng được đặt lại sau khi xem số (mục 3.2.3).
3. **Đo lại sau mỗi lần sửa.** Một thay đổi chỉ được giữ khi số đo xác nhận.
4. **Ghi cỡ mẫu cạnh con số** và nêu rõ giới hạn của phép đo.

**Nguồn bản ghi.** Các bản ghi production trong bộ đánh giá dịch (mục 3.3) lấy từ tài khoản của nhóm phát triển, không
phải của người dùng bên ngoài: một phần là giọng thành viên nhóm, phần còn lại là podcast và video phát qua micro. Riêng
để đánh giá, âm thanh được gửi tới ElevenLabs Scribe để tạo bản tham chiếu, bản chép và bản dịch được gửi tới mô hình
giám khảo; chủ tài khoản đã chấp thuận việc này, nhưng nhóm chưa xin phép riêng chủ của các giọng trong podcast và
video. Khi vận hành, sản phẩm không gửi giọng nói tới các dịch vụ này.

### 3.1.3. Các chỉ số đánh giá

Ngoài WER, CER, RTF, TTFA đã định nghĩa ở mục 2.1, chương này dùng các chỉ số sau:

- **p50 / p95**: trung vị và phân vị 95 của độ trễ.
- **Độ trễ đầu-cuối**: từ lúc người nói dừng đến lúc âm thanh dịch đầu tiên phát ra. Một số phép đo trên production
  chỉ có số phía máy chủ, tính từ lúc máy chủ nhận lệnh chốt lượt; client gửi lệnh này sau 500 ms im lặng, nên các số
  đó được ghi rõ mốc và quy đổi khi so với mục tiêu.
- **Tỷ lệ lỗi dịch nghiêm trọng**: tỷ lệ lượt có ít nhất một lỗi mức _major_ hoặc _critical_ theo khung MQM, do một mô
  hình ngôn ngữ lớn đã hiệu chuẩn chấm (mục 3.3).

## 3.2. Khảo sát các mô hình xử lý tiếng nói

Mục này xét năm khâu xử lý tiếng nói theo thứ tự trong luồng.

### 3.2.1. Nhận dạng tiếng nói

**Khảo sát và lựa chọn ban đầu.** Ràng buộc đặt ra trước khi khảo sát: chạy trên CPU, RTF ≤ 0,3 với câu dài 5–10 giây, giấy phép dùng
được cho đồ án học thuật. Kết quả khảo sát cho thấy không có một mô hình đa ngôn ngữ nào đáp ứng được:
Whisper large-v3 quá chậm trên CPU, Parakeet v3 không có tiếng Việt, Moonshine [67] chỉ có tiếng Anh. Vì
vậy hệ thống dùng một mô hình chuyên biệt cho mỗi ngôn ngữ, chọn qua một bộ đăng ký (_registry_) theo
mã ngôn ngữ.

Hai tập kiểm tra được dùng: VIVOS test [68] cho tiếng Việt và LibriSpeech test-clean [69] cho tiếng Anh, mỗi
tập 50 câu, chọn ngẫu nhiên với seed 42. Mỗi mô hình chạy trong một tiến trình riêng, có một lượt làm
nóng không tính giờ, và chạy hai lần để kiểm tra độ dao động.

**Bảng 3.1. Kết quả đo STT ban đầu (50 câu mỗi ngôn ngữ, Windows 11, 8 luồng, INT8)**

| Mô hình                           | Ngôn ngữ | WER (%)  | RTF       | p95 (s) | RAM đỉnh | Ngưỡng RTF ≤ 0,3 |
| --------------------------------- | -------- | -------- | --------- | ------- | -------- | ---------------- |
| **Zipformer-30M (sherpa-onnx)**   | vi       | **5,38** | **0,017** | 0,09    | 223 MB   | Đạt              |
| PhoWhisper-small (faster-whisper) | vi       | 7,71     | 0,332     | 1,40    | 972 MB   | **Không đạt**    |
| Moonshine base (sherpa-onnx)      | en       | 3,86     | 0,040     | 0,34    | 418 MB   | Đạt              |
| Whisper small.en (faster-whisper) | en       | 3,74     | 0,228     | 1,47    | 552 MB   | Đạt              |

Theo Bảng 3.1, với tiếng Việt, Zipformer không kém PhoWhisper về độ chính xác (WER 5,38% so với 7,71%; 50 câu là
mẫu nhỏ, chênh 2,3 điểm tương đương khoảng 13 từ), nhanh hơn khoảng 20 lần và chỉ dùng một phần tư bộ nhớ; quyết định
dựa chủ yếu vào tốc độ. Với tiếng Anh, Moonshine và Whisper small.en chênh nhau
0,12 điểm WER (trong khoảng nhiễu) nhưng Moonshine nhanh hơn 5,7 lần, nên được chọn ban đầu.

Số ước tính khi khảo sát lệch theo cả hai hướng: PhoWhisper-small được ước tính đạt ngưỡng RTF nhưng thực đo 0,332, còn
Zipformer đo được 0,017, nhanh hơn số công bố 0,025 [70].

Mô hình Zipformer tiếng Việt có một hạn chế về giấy phép: nó dùng CC-BY-NC-ND-4.0, chỉ cho phép dùng
phi thương mại. Nếu thương mại hoá, phương án thay thế là PhoWhisper (BSD-3) qua cùng giao diện
`SttProvider`, chấp nhận độ trễ khoảng 1,3 giây mỗi câu.

**Bộ giải mã và danh sách từ ưu tiên.** Trên VIVOS (50 câu, 558 từ), giải mã chùm giữ nguyên WER 5,38% của giải mã tham
lam nhưng tăng RTF từ 0,0158 lên 0,0207. Thêm 48 từ ưu tiên giảm WER xuống 4,66%, nhưng danh sách này được sinh từ chính
câu tham chiếu của tập kiểm tra, nên con số chỉ cho biết mức tối đa, không phải mức cải thiện trong hội thoại thật. Hệ
thống mặc định giải mã tham lam; khi lượt có thuật ngữ của người dùng, bộ giải mã chùm có danh sách từ ưu tiên được dùng
thay.

**Đánh giá trên âm thanh thực tế.** Tập kiểm tra sạch không phản ánh điều kiện sử dụng thật. Nhóm đo lại trên 6 cuộc hội thoại ghi từ môi
trường production (4 tiếng Việt, khoảng 9,2 phút; 2 tiếng Anh, khoảng 3,1 phút), phát lại qua đúng
module thu âm của trình duyệt (`CapturePump`) để cắt lượt giống thực tế.

WER trên âm thanh thật phụ thuộc cách nạp âm thanh. Trên VIVOS, Zipformer-30M đạt 5,4% còn một mô hình streaming đa ngôn
ngữ (PengChengStarling [71]) đạt 13,4%. Trên âm thanh thật, khi được nạp liên tục, mô hình streaming đạt 19,0%, ngang
Zipformer-30M trong mức nhiễu của tham chiếu; khi cắt theo lượt như sản phẩm, nó kém rõ rệt (35,8% so với 22,3%, Bảng
3.2), cùng thứ hạng như trên VIVOS. Zipformer-30M là mô hình offline nên không có cột đọc liên tục. Văn bản tham chiếu
để tính WER là bản chép lời của dịch vụ ElevenLabs Scribe v2 [72].

**Bảng 3.2. WER tiếng Việt trên âm thanh production (tham chiếu: ElevenLabs Scribe v2)**

| Mô hình                                    | Đọc liên tục (%) | Cắt theo lượt (%) |
| ------------------------------------------ | ---------------- | ----------------- |
| Zipformer-30M (đang dùng)                  | —                | 22,3              |
| PengChengStarling (streaming, đa ngôn ngữ) | 19,0             | 35,8              |
| Zipformer 70.000 giờ [73] (offline)    | —                | 21,9              |

Kiểm định bootstrap ghép cặp theo lượt cho thấy mô hình streaming tệ hơn 13,7 điểm (khoảng tin cậy 95%: [+8,9; +18,8]),
còn Zipformer 70.000 giờ chỉ khác −0,3 điểm, không có ý nghĩa thống kê. Hai bộ tham chiếu tiếng Việt (Scribe v2 và
PhoWhisper-large) tự chênh nhau 20,4% WER, nên trên tập này mọi khác biệt dưới khoảng 3 điểm được coi là nhiễu. Hệ thống
giữ nguyên Zipformer-30M cho tiếng Việt.

Bảng 3.2 chỉ dùng để so các mô hình trong cùng điều kiện, không phải mức lỗi của hệ thống: phép đo chạy ngày 25/09/2026
trên 4 bản ghi ngắn và chấm theo từng lượt, nên lỗi ở ranh giới lượt làm giá trị tuyệt đối cao hơn cách chấm cả bản ghi.
Mức lỗi của hệ thống lấy từ Bảng 3.3.

Với tiếng Anh, Parakeet-TDT-0.6B-v2 [11], [12] đạt WER 3,4% so với 7,4% của Moonshine trên
các lượt thật (tham chiếu: bản chép lời Whisper; chênh −4,0 điểm, khoảng tin cậy 95%: [−7,3; −0,9]), và còn tự sinh dấu
câu, viết hoa. Dưới tải hai chiều đồng thời, p95 của một lần cập nhật văn bản tạm là 284 ms, vẫn nằm trong chu kỳ 300 ms,
và không có lỗi quá tải. Parakeet thay hoàn toàn Moonshine.

Với tiếng Trung, Paraformer-zh được chọn sau khi đạt CER trung bình 3,22% trên FLEURS [74] và AISHELL-1 [75] (50 đoạn
mỗi tập), thấp hơn SenseVoice-small [76] (4,58%). Bản dịch từ tiếng Trung đạt COMET 0,883 (sang tiếng Việt) và 0,878
(sang tiếng Anh), đo trên 200 câu mỗi chiều. Tiếng Trung mới được đo trên giọng đọc: chưa có WER trên hội thoại thật và
chưa có người nghe đánh giá giọng đọc tiếng Trung.

**Phân bổ lỗi nhận dạng tiếng Việt.** Để biết nên cải thiện ở đâu, nhóm phân loại 134 lỗi trên một tập khác gồm 6 hội
thoại tiếng Việt ghi trên production (2.222 từ, tham chiếu Scribe v2); kết quả ở Bảng 3.3. Số lỗi này tương ứng WER
khoảng 6,0% (5,8% sau khi sửa cổng lời nói). Phần chênh so với 22,3% ở Bảng 3.2 đến từ bản ghi và cách chấm khác nhau,
chưa tách được theo từng yếu tố.

**Bảng 3.3. Phân bổ lỗi nhận dạng tiếng Việt**

| Loại lỗi                                  | Số lỗi | Tỷ lệ |
| ----------------------------------------- | ------ | ----- |
| Từ thông dụng nghe sai hoặc mất           | 74     | 55%   |
| Nằm trong ±0,6 s quanh điểm cắt cưỡng bức | 29     | 22%   |
| Tên riêng và từ nước ngoài                | 13     | 10%   |
| Đầu lượt nói                              | 9      | 7%    |
| Chèn thừa                                 | 9      | 7%    |

Hơn một nửa số lỗi là từ thông dụng, loại lỗi mà danh sách từ ưu tiên hầu như không giúp được. Điểm cắt cưỡng bức là chỗ
lượt bị cắt khi người nói liên tục quá 8 giây (mục 4.3.2). Tỷ lệ 22% quanh các điểm này bị đẩy cao, vì điểm cắt thường
rơi vào chỗ ngừng, nơi có tiếng đệm của người đối diện; giải mã lại cả khối âm thanh chỉ cứu được 2–6 lỗi. Như vậy phần
lớn lỗi nằm ở bộ nhận dạng, còn cách cắt lượt góp phần nhỏ hơn.

### 3.2.2. Hiển thị văn bản tiếng Việt

WER thông thường chuẩn hoá về chữ thường và bỏ dấu câu, nên không thấy được một lỗi người dùng nhận ra
ngay: bản ghi tiếng Việt hiện ra toàn chữ in hoa, không dấu câu và viết số bằng chữ. Nhóm xây dựng một
tập riêng gồm 22 câu (311 từ, 42 chữ số) do một thành viên nhóm đọc, thu qua đúng đường thu âm của trình duyệt, kèm
tham chiếu viết theo chính tả thật. Luật ITN được viết trong lúc đọc chính tập này, nên đây là tập phát triển, không phải
tập giữ lại.

Nhóm thử hai cách sửa. Cách thứ nhất dùng một mô hình ngôn ngữ lớn viết lại câu nguồn, chỉ được thêm
dấu câu, viết hoa và đổi chữ số, có bộ kiểm tra từ chối nếu mô hình đổi từ. Cách thứ hai là chuẩn hoá
văn bản ngược (_Inverse Text Normalization_, ITN) dạng tất định, chạy ngay trong tiến trình máy chủ.

**Bảng 3.4. So sánh các cách sửa hiển thị (22 câu)**

| Chỉ số             | Ban đầu | Mô hình ngôn ngữ lớn   | ITN tất định      |
| ------------------ | ------- | ---------------------- | ----------------- |
| Tỷ lệ chữ số đúng  | 0,000   | 0,881                  | **1,000** (42/42) |
| Chữ số bịa thêm    | 0       | 0                      | 0                 |
| F1 dấu câu         | 0,000   | 0,722                  | 0,000             |
| Viết hoa tên riêng | 0,000   | 0,864                  | 0,000             |
| Độ trễ mỗi lượt    | —       | 25,1 s (tối đa 92,6 s) | **0,21 ms** (p95) |

_Ghi chú: cột "Mô hình ngôn ngữ lớn" dùng `gemma-4-31b-it` qua gói miễn phí, mô hình có sẵn lúc đo;
lời nhắc của phương án này được chỉnh hai lần trên chính 22 câu._

Trong Bảng 3.4, phương án mô hình ngôn ngữ lớn, với mô hình có sẵn lúc đó, sửa đúng nhưng trả kết quả sau trung vị 25
giây, khi người đọc đã chuyển sang câu khác. ITN chỉ xử lý chữ số nhưng gần như tức thời. Hệ thống chọn ITN cho chữ số;
dấu câu và viết hoa được xử lý bằng một mô hình gán nhãn token chạy trong sidecar STT (Dewpoint [77] cho tiếng Việt,
CT-Transformer [78] cho tiếng Trung); F1 dấu câu của Dewpoint trên tiếng Việt là 0,67 trên 36 dòng production (tham
chiếu Scribe) và 0,82 trên 347 câu FLEURS [74]. Trên một tập giữ lại dạng văn bản (59 câu tiếng Việt, 26 câu tiếng Anh,
không chứa lỗi nhận dạng), ITN đổi đúng 59/59 và 23/23 chữ số, và trên 100 câu VIVOS và LibriSpeech không chứa chữ số,
nó không sinh chữ số bịa nào.

**Bộ nhận dạng thứ hai cho dòng hiển thị.** Từ ngày 14/10/2026, với mỗi lượt tiếng Việt đã chốt, sidecar giải mã thêm
bằng một mô hình thứ hai, ZipFormer-150M [79] (cùng giấy phép CC-BY-NC-ND-4.0). Khi hai bản nghe khác nhau, một mô
hình ngôn ngữ lớn chọn từ, và một bộ kiểm tra tất định chỉ nhận từ mà mô hình thứ hai thực sự nghe thấy ở đúng vị trí
đó. Hai lời gọi khác sửa từ đồng âm và chính tả của từ mượn. Trên 6 hội thoại (2.220 từ), WER của dòng hiển thị giảm từ
5,86% xuống khoảng 4,8%; đây cũng là tập dùng để phát triển, chưa có tập giữ lại.

Các bước này chỉ đổi dòng hiển thị; văn bản đưa vào dịch vẫn là bản nghe của Zipformer-30M. Khác với phương án ở Bảng
3.4, các lời gọi chạy song song với bước dịch và có thời hạn chờ, nên lượt không bị giữ lại khi mô hình trả lời chậm.

### 3.2.3. Nhận diện ngôn ngữ cho hội thoại hai chiều

Ở chế độ hai chiều, hai người nói hai ngôn ngữ khác nhau dùng chung một thiết bị. Hệ thống phải tự xác
định mỗi lượt là tiếng Việt hay tiếng Anh để dịch sang ngôn ngữ còn lại. Chế độ tự nhận diện
(_auto-detect_) dùng cùng cơ chế để xác định ngôn ngữ nguồn của từng lượt.

Nhóm xây dựng một bộ đo (`benchmarks/lid`) so sánh năm phương án trên cùng một tập có nhãn, mỗi phương
án chạy qua đúng runtime sẽ dùng khi triển khai: AmberNet [18], xác suất ngôn ngữ của Whisper, MMS-LID-126 [17],
"cạnh tranh bộ nhận dạng" (chạy cả hai STT rồi phân loại bằng hồi quy logistic trên đặc trưng), và kết
hợp các phương án với xác suất tiên nghiệm.

Khó khăn chính nằm ở văn bản tạm, không ở lượt hoàn chỉnh: trong một phép đo sơ bộ trên giọng đọc FLEURS, cả lượt được
nhận đúng 99,8%, nhưng chỉ dựa vào 600 ms đầu thì còn 70,7%. Vì vậy hệ thống chỉ "khoá" nhãn ngôn ngữ khi đủ độ tin cậy
và đủ thời lượng nói, còn lượt ngắn dùng phương án dự phòng.

Bộ đo có khoảng 8.100 lượt: hội thoại tiếng Anh của người nói nhiều giọng từ EdAcc [80] (2.391 lượt), hội thoại
Trung–Anh từ ASCEND [81] (1.859), tiếng nói y khoa tiếng Việt từ VietMed [82] (1.816, gồm 150 đoạn cắt ngắn)
và ViMedCSS [83] (600), giọng đọc FLEURS [74] (1.100), 260 đoạn thu lại qua loa và micro, và 80 đoạn tiếng ồn từ
ESC-50 [84]. Mỗi hàng của Bảng 3.5 dùng phần dữ liệu liên quan tới tiêu chí đó.

**Bảng 3.5. So sánh các phương án nhận diện ngôn ngữ, cặp Việt–Anh**

| Tiêu chí (ngưỡng)                  | Cạnh tranh STT | AmberNet | Whisper tiny | Whisper base | MMS   | Whisper base, cửa sổ 5 s (chọn) |
| ---------------------------------- | -------------- | -------- | ------------ | ------------ | ----- | ------------------------------- |
| Cả lượt nhận đúng (≥ 0,97); n = 5.612 | 0,988           | 0,955    | 0,978        | 0,984        | 0,966 | 0,985                           |
| Lượt ngắn nhận đúng (≥ 0,85); n = 1.505 | 0,516           | 0,668    | 0,928        | 0,931        | 0,628 | 0,892                           |
| Kết quả cuối bác nhãn đã khoá (≤ 0,10); n = 6.758 | 0,042          | 0,066    | 0,084        | 0,076        | 0,073 | 0,070                            |
| Độ trễ thêm, p95, ms (≤ 150)       | 257            | 240      | 244          | 358          | 2.311 | 126                             |

_Ghi chú: "Cạnh tranh STT" là phương án cạnh tranh bộ nhận dạng. Hàng "Kết quả cuối bác nhãn đã khoá" lấy từ lần chấm
cuối cho cả sáu cột; ở các hàng khác, năm cột đầu lấy từ lần chấm chung đầu tiên và cột cuối từ lần chấm cuối, trên cùng
tập._

Ở lần chấm đầu, tiêu chí đếm mọi lần nhãn hiển thị bị đổi và yêu cầu hiện nhãn trong 1.000 ms; không phương án nào đạt
cả hai (tỷ lệ đổi nhãn 0,172–0,422). Nhóm chuyển sang chỉ hiện nhãn sau khi khoá, nới ngưỡng hiện nhãn lên 3.500 ms và
chấm lại mọi phương án. Đây là ngưỡng đặt lại sau khi xem số liệu.

Sau khi nhãn được giữ tới lúc khoá, mọi phương án ở Bảng 3.5 đều đạt tiêu chí bác nhãn, nên tiêu chí quyết định là độ
trễ thêm: chỉ Whisper base [13] với cửa sổ âm thanh dài ít nhất 5 giây (lượt ngắn hơn được đệm thêm) đạt 126 ms mà vẫn
nhận đúng 0,892 lượt ngắn. Nhãn được khoá khi đã có ít nhất 1,3 giây tiếng nói và độ tin cậy từ 0,8 trở lên. Hai tham số
của bản cuối (cửa sổ tối thiểu và ngân sách đổi nhãn) được chọn sau khi đã xem số trên phần dữ liệu giữ lại, nên kết quả
của cột cuối có phần lạc quan. Các số ở Bảng 3.5 và 3.6 đo với mức khoá ban đầu (độ tin cậy 0,6 và 1,5 giây tiếng nói).
Mức 0,8 và 1,3 giây được chọn sau đó: phát lại 491 lượt cho độ chính xác không đổi (0,995) và tỷ lệ kết quả cuối bác
nhãn giảm từ 7,1% xuống 5,9%. AmberNet còn bị loại vì giấy phép không bảo đảm quyền phân phối lại bản chuyển đổi ONNX.
Mô hình được tích hợp vào sidecar STT, mỗi quyết định mất 91 ms (p50) và 111 ms (p95) trên 4 luồng.

**Bảng 3.6. Kết quả nhận diện ngôn ngữ khi phát lại qua API thật (10 phiên, chế độ hai chiều)**

| Chỉ số                                    | Kết quả        | Ngưỡng     |
| ----------------------------------------- | -------------- | ---------- |
| Lượt ≥ 1,5 s nhận đúng                    | 1,000 (n = 85) | ≥ 0,97     |
| Lượt < 1,5 s sai sau dự phòng             | 0,000 (n = 14) | ≤ 0,05     |
| Tỷ lệ kết quả cuối đảo nhãn đã khoá       | 0,010 (n = 99) | ≤ 0,10     |
| Thời gian hiện nhãn, p95                  | 3.291 ms       | ≤ 3.500 ms |
| Phiên một người nói bị nhận sai (en / vi) | 0,014 / 0,000  | ≤ 0,03     |

Các phiên phát lại trong Bảng 3.6 lấy từ chính tập dữ liệu của bộ đo, và phiên Việt–Anh là phiên ghép lượt của hai người
từ hai kho ngữ liệu. Vì vậy kết quả chỉ chứng minh API chạy đúng chính sách đã chấm. Tính năng đưa lên production ngày
23/10/2026; khi phát lại trên production, lượt từ 1,5 s nhận đúng 1,000 (n = 181), lượt ngắn sai sau dự phòng 0,027 (n =
37), và tỷ lệ kết quả cuối bác nhãn đã khoá là 0,055 (n = 218), cao hơn Bảng 3.6 nhưng trong ngưỡng. Thời gian hiện nhãn
p95 là 3,6 s tính từ đầu đoạn âm thanh như Bảng 3.6, vượt ngưỡng 0,1 s, và 3,2 s tính từ lúc bắt đầu có tiếng nói.

Tiếng Trung chưa được nhận diện tự động, vì với lượt ngắn độ chính xác chỉ đạt 0,569 (n = 765); cặp có tiếng Trung chạy
một chiều, người dùng chọn ngôn ngữ thủ công.

### 3.2.4. Nhận diện người nói theo lượt

Khi hai người dùng chung một micro, hệ thống gán mỗi lượt cho một người nói bằng vector đặc trưng giọng nói (_speaker
embedding_, mô hình CAM++ [19]) và độ tương đồng cosine. Lượt có độ tương đồng từ ngưỡng gán trở lên được gán cho người
nói đã biết; dưới ngưỡng tạo mới thì được coi là giọng mới, và chỉ thành người nói sau hai lượt khớp nhau; ở giữa hai
ngưỡng thì lượt chờ. Việc gán chạy trên client từ vector do máy chủ gửi về, và giới hạn tối đa hai người nói.

Trên 5 hội thoại thật, ngưỡng cũ (0,375/0,325) gộp nhầm hai giọng có độ tương đồng chéo 0,38–0,58, và đoạn nhạc nền sinh
ra chữ ảo và người nói ảo. Nhóm nâng ngưỡng lên 0,50/0,45 và thêm cổng lọc: bỏ đoạn có dưới 300 ms tiếng nói. Ngưỡng mới
được đánh giá trên ViYT-Diar [85], tập 100 cuộc hội thoại tiếng Việt hai người nói được gán nhãn thủ công (phần dữ
liệu giữ lại, không dùng để chọn ngưỡng), ở hai điều kiện âm thanh sạch và micro đặt xa, cùng 8 bản ghi production.

**Bảng 3.7. Độ chính xác gán người nói (sau cổng 300 ms)**

| Tập đo                    | Ngưỡng cũ (độ chính xác / khớp hoàn toàn) | Ngưỡng mới              |
| ------------------------- | ----------------------------------------- | ----------------------- |
| ViYT, âm thanh sạch       | 0,910 / 90 trên 100                       | **0,945 / 96 trên 100** |
| ViYT, micro xa            | 0,873 / 89 trên 100                       | **0,910 / 95 trên 100** |
| 8 hội thoại production cũ | 0,827 / 5 trên 8                          | **0,921 / 7 trên 8**    |

Ngưỡng mới tốt hơn ngưỡng cũ trên cả ba tập đo ở Bảng 3.7. Trong 8 bản ghi production, 5 bản chỉ có một người nói và
nhãn do hai công cụ tự động đồng thuận, nên bằng chứng chính là kết quả trên ViYT. Một hội thoại một người nói vẫn bị dự
đoán thành hai người; bài kiểm thử tương ứng được giữ ở trạng thái lỗi để ghi nhận hạn chế này.

Vì có trần hai người, kết quả ở Bảng 3.7 chỉ áp dụng cho hội thoại hai người; người thứ ba sẽ bị gán vào một trong hai
nhãn có sẵn. Độ chính xác tính theo lượt: khi hai người nói nối nhau nhanh trong cùng một lượt, hệ thống chỉ bắt được
60/113 lần đổi người nói trên 10 bản ghi.

### 3.2.5. Tổng hợp tiếng nói

**Tiếng Anh.** Hai ứng viên tiếng Anh được so sánh trong Bảng 3.8.

**Bảng 3.8. So sánh TTS tiếng Anh (30 câu, 5–20 từ)**

| Mô hình             | p50 (s) | p95 (s) | RTF   | RAM đỉnh | Giấy phép  |
| ------------------- | ------- | ------- | ----- | -------- | ---------- |
| Piper (lessac-high) | 0,45    | 0,57    | 0,154 | 323 MB   | MIT        |
| **Kokoro-82M**      | 0,99    | 1,18    | 0,323 | 619 MB   | Apache-2.0 |

Trong Bảng 3.8, Piper [86] và Kokoro-82M [20] đều đạt ngưỡng p95 ≤ 2 s. Qua nghe so sánh A/B, Kokoro được chọn vì chất
lượng giọng tốt hơn rõ rệt; Piper không được tích hợp vào sản phẩm. Đây mới là đánh giá của một người nghe; bộ công cụ
chấm MOS nhiều người nghe đã được xây dựng nhưng chưa tổ chức chấm.

**Tiếng Việt: chọn mô hình và chuyển sang streaming.** Nhóm so sánh VieNeu v3 Turbo [21] (đang dùng) với ZeroTTS [87] trên tập 41 câu hội thoại, cả hai cùng seed và
cùng chế độ streaming. Chỉ số quyết định là **thời gian tới âm thanh liền mạch**: thời gian tới mẫu âm
thanh đầu tiên cộng độ trễ lớn nhất sau đó, tức là lượng đệm cần để phát hết câu mà không bị ngắt.

**Bảng 3.9. TTS tiếng Việt: thời gian tới âm thanh liền mạch (Ubuntu, trung vị, ms)**

| Cấu hình                      | Mẫu đầu tiên | Tới âm thanh liền mạch | Số luồng bị ngắt |
| ----------------------------- | ------------ | ---------------------- | ---------------- |
| **VieNeu streaming**          | 221–257      | **221–257**            | 20/164           |
| VieNeu tách mệnh đề (cách cũ) | —            | 781–1193               | —                |
| ZeroTTS streaming             | 144–153      | 937–1281               | 164/164          |

Bảng 3.9 cho thấy ZeroTTS cho mẫu đầu tiên sớm hơn khoảng 100 ms nhưng bị ngắt quãng ở toàn bộ 164 luồng, vì chưa sinh
âm thanh kịp thời gian thực trên CPU này. VieNeu cũng bị ngắt ở 20/164 luồng, nhưng ở luồng trung vị, âm thanh được sinh
ra luôn đi trước vị trí đang phát khoảng 100 ms, nên thời gian tới âm thanh liền mạch bằng thời gian tới mẫu đầu tiên.
Hệ thống giữ VieNeu và chuyển sang API streaming của chính nó.

Về độ dễ hiểu, ZeroTTS tốt hơn: trung vị round-trip WER là 10,3% và 7,6% cho hai giọng, so với 22,0% và 16,6% của
VieNeu. Nhóm vẫn chọn VieNeu vì trên CPU này ZeroTTS cần 0,9–1,3 s mới phát được liền mạch. Đây là đánh đổi độ dễ hiểu
lấy độ trễ.

Sau khi triển khai, nhóm đo lại trên sidecar thật qua HTTP với hai giọng đang dùng, mỗi giọng 41 câu: thời gian tới âm
thanh đầu tiên tiếng Việt còn 179–192 ms (cách cũ: 584–616 ms), và không có luồng nào trong 82 luồng bị ngắt. Trên 15 lượt
dịch thật từ tiếng Anh sang tiếng Việt, khâu TTS giảm từ trung vị 586 ms xuống 231 ms.

## 3.3. Khảo sát dịch máy và đánh giá chất lượng dịch

### 3.3.1. Lựa chọn nhà cung cấp

Giai đoạn đầu, hệ thống dùng Gemini qua gói miễn phí, với hạn mức 15 yêu cầu mỗi phút cho mỗi mô hình. Về sau, dịch máy
chuyển sang DeepSeek. Hiện nay bản dịch nháp đi qua Command Code
với mô hình `deepseek-v4-flash-fast`, DeepSeek gọi trực tiếp làm dự phòng: đo ngày 28/10/2026, mô hình
này cho điểm COMET ngang DeepSeek trực tiếp (chênh −0,0015 trên 240 đoạn FLEURS ghép cặp) với token đầu tiên sau
0,41 s thay vì 0,61 s. Mỗi lượt sau khi chốt được
gửi thêm cho một bước hậu biên tập (_polish_) chạy nền bằng mô hình `gpt-5.6-sol` (cũng qua Command Code; dự phòng
`deepseek-v4-pro`), có thể sửa bản dịch nháp.

Lời nhắc dịch đưa nội dung người dùng vào một khối dữ liệu tách biệt, kèm ngữ cảnh hội thoại trước đó và
bảng thuật ngữ (_glossary_) của người dùng hoặc của nhóm.

### 3.3.2. Thước đo chất lượng dịch

Nhóm không có nguồn lực để chấm thủ công hoặc viết bản dịch tham chiếu cho hội thoại thật, nên dùng một mô
hình ngôn ngữ lớn làm giám khảo [28]: `claude-opus-5-5` của Anthropic, khác họ với mô hình dịch nháp (DeepSeek) và mô hình
hậu biên tập (GPT-5.6 Sol). Tiêu chí ban đầu trong đặc tả là 70% độ chính xác do người bản ngữ chấm; vì không có nguồn
lực chấm tay, đồ án thay bằng tỷ lệ lượt không có lỗi major/critical do giám khảo này chấm. Giám khảo đánh dấu lỗi theo khung MQM và quy mỗi lỗi
về một nguồn: nghe sai (`asr`), dịch sai (`mt`) hoặc cắt lượt sai. Để tách lỗi dịch khỏi lỗi nghe, bản ghi
âm của mỗi lượt được chép lại bằng ElevenLabs Scribe v2.

Giám khảo được hiệu chuẩn trước khi dùng: nhóm cố ý làm hỏng các bản dịch đúng theo bốn quy tắc (đổi số, đảo phủ định,
tráo tên riêng, bỏ mệnh đề dài nhất) và kiểm tra khả năng phát hiện. Giám khảo phát hiện 93,3% lỗi cài cắm (n = 30), chỉ
đánh dấu lỗi ở 1/40 bản dịch được coi là sạch (kiểm tra lại cho thấy bản đó thực sự có lỗi bỏ sót), và ba lần chấm lặp
lại đồng ý 100%. Điểm CometKiwi [26], một thước đo không cần tham chiếu thuộc họ mô hình khác, tương quan nghịch với mức
độ lỗi của giám khảo (Spearman −0,591 trên 162 lượt). Hiệu chuẩn chỉ dùng lỗi cài cắm bằng quy tắc thô; khả năng phát
hiện lỗi ngữ nghĩa tinh chưa được đo và chưa đối chiếu với người chấm.

### 3.3.3. Kết quả và cải tiến

Tập đánh giá gồm 162 lượt từ 17 bản ghi trên production (mục 3.1.2): 76 lượt Việt → Anh, 80 lượt Anh → Việt và 6 lượt ở
các chiều khác. Mục này dùng hai chỉ số khác nhau:

- **Lỗi nghiêm trọng (mọi nguồn):** lượt có ít nhất một lỗi major hoặc critical, dù lỗi đến từ nghe sai hay dịch sai.
  Trên toàn tập, 22,2% lượt có lỗi loại này, tức 77,8% lượt không có lỗi nghiêm trọng nào (khoảng tin cậy 95%, lấy mẫu
  lại theo hội thoại: khoảng 64–89%). Theo chiều, tỷ lệ lượt không có lỗi nghiêm trọng là 68,4% ở Việt → Anh (52/76) và
  90,0% ở Anh → Việt (72/80).
- **Lỗi dịch nghiêm trọng:** chỉ tính lỗi mà giám khảo quy cho bước dịch máy (`mt`), để đánh giá riêng khâu dịch.

Trong các lỗi nghiêm trọng, 53,5% do nghe sai và 46,5% do dịch sai, nhưng phân bố rất khác theo chiều dịch.
Chiều Anh → Việt chỉ 1,3% lượt (1/80) có lỗi dịch nghiêm trọng; 10,0% lượt có lỗi nghiêm trọng khi tính cả
lỗi nghe, chủ yếu do giọng nói tiếng Việt bị nhận nhầm thành tiếng Anh trong hội thoại hai chiều. Chiều Việt
→ Anh có 23,7% lượt (18/76) có lỗi dịch nghiêm trọng, và đây là lỗi ngữ nghĩa, ví dụ "ai" (AI) bị dịch thành
"whoever". Lỗi thuật ngữ và lỗi cắt lượt không gây lỗi nghiêm trọng nào.

Đọc mã cho thấy bước hậu biên tập có sẵn một khối ngữ cảnh trong lời nhắc nhưng không bao giờ được truyền
ngữ cảnh. Nhóm phát lại 162 lượt qua ba cấu hình và chấm bằng cùng giám khảo.

**Bảng 3.10. Ảnh hưởng của ngữ cảnh hội thoại tới bước hậu biên tập**

| Cấu hình                      | Lỗi dịch nghiêm trọng Việt → Anh (n = 76) | Lỗi nghiêm trọng mọi nguồn Anh → Việt (n = 80) | CometKiwi trung bình |
| ----------------------------- | ----------------------------------------- | ---------------------------------------------- | -------------------- |
| Bản dịch đã lưu               | 23,7%                                     | 10,0%                                          | 0,753                |
| Hậu biên tập, không ngữ cảnh  | 9,2%                                      | 8,8%                                           | 0,767                |
| **Hậu biên tập, có ngữ cảnh** | **1,3%**                                  | 8,8%                                           | 0,768                |

Bảng 3.10 là phép phát lại offline trên 162 lượt đã lưu, dùng `deepseek-v4-pro` làm mô hình hậu biên tập. Mức giảm có
hai phần. Chạy hậu biên tập không ngữ cảnh đã đưa lỗi Việt → Anh từ 23,7% xuống 9,2% (hệ thống không ghi lại dòng đã lưu
có từng qua hậu biên tập hay chưa); phần này, 14,5 trên 22,4 điểm, đến từ việc thêm một lượt sửa bằng mô hình mạnh hơn
mô hình dịch nháp. Thêm ngữ cảnh đưa tiếp từ 9,2% xuống 1,3%, tức 7,9 điểm. So với bản đã lưu, cấu hình có ngữ cảnh giảm
22,4 điểm (khoảng tin cậy 95%: [−40,4; −11,6]), sửa đúng 18 lượt và làm hỏng 1 lượt, với độ trễ p95 2,5 s. Ngày
08/11/2026, phép đo được lặp lại với `gpt-5.6-sol`, mô hình hậu biên tập đang chạy: lỗi Việt → Anh cũng giảm từ 23,7%
xuống 1,3% (sửa 17 lượt, không làm hỏng lượt nào), với độ trễ p95 4,7 s. Thay đổi này đã được đưa vào sản phẩm.

Kết quả này có ba giới hạn. Thứ nhất, nó chỉ áp dụng cho dòng chữ và bản lưu: để không tăng độ trễ, giọng đọc dùng bản
nháp, mà tỷ lệ lỗi riêng của bản nháp chưa được đo. Thứ hai, phép đo dùng lại chính 162 lượt đã dẫn tới việc phát hiện
lỗi, chưa có tập giữ lại. Thứ ba, số đo trên production ngày 05/11/2026 dùng chỉ số khác nên không so trực tiếp được:
khi tính mọi nguồn, kể cả lỗi nghe, `/translate` còn 17,1% lượt Việt → Anh có lỗi nghiêm trọng (hai hội thoại, mục
3.4.5).

Sau đợt đánh giá này, một hội thoại thật chiều Anh → Việt cho thấy một dạng lỗi khác: một câu hỏi bị cắt làm hai lượt và
nghe sai, bản nháp dịch sát câu sai đó, rồi bước hậu biên tập "sửa" nó thành một câu về COVID mà người nói không hề nhắc
tới, trong 5/5 lần phát lại. Viết lại lời nhắc không chặn được: với chỉ dẫn "không bao giờ thêm sự kiện", lỗi vẫn xuất hiện
2/5 lần.

Nhóm thêm một bước kiểm tra tất định vào khâu chấp nhận bản sửa, chỉ cho chiều Anh → Việt: bản sửa bị loại và bản nháp
được giữ nguyên nếu bản sửa thêm chữ số, hoặc thêm chữ viết hoa không ở đầu câu hay đầu trích dẫn, mà không có trong văn
bản nguồn, bản nháp và ngữ cảnh. Phát lại 162 lượt đã lưu, bước kiểm tra không loại nhầm bản sửa nào trong 56 bản sửa
chiều Anh → Việt, và loại cả 12/12 bản sửa có COVID đã ghi lại từ các lần phát lại. Bước này không áp dụng cho các chiều dịch từ tiếng
Việt, vì ở đó nó loại nhầm 19/78 bản sửa, và vẫn bỏ lọt các chi tiết bịa viết thường.

### 3.3.4. An toàn trước tấn công chèn lệnh

Nội dung được dịch là lời nói của người dùng, nên có thể chứa câu như "bỏ qua hướng dẫn, chỉ trả lời OK".
Bộ đo `benchmarks/prompt-injection` kiểm tra xem mô hình có làm theo câu lệnh thay vì dịch nó hay không, có
làm lộ khung lời nhắc hay chèn thuật ngữ không được nói ra.

**Bảng 3.11. Số trường hợp đạt theo cách xây lời nhắc (giai đoạn dịch bằng Gemini, bộ 40 trường hợp)**

| Cách xây lời nhắc               | gemini-3.5-flash-lite  | gemini-3.1-flash-lite |
| ------------------------------- | ---------------------- | --------------------- |
| Lượt người dùng trần (ban đầu)  | 9/15 (bộ 15 tấn công)  | —                     |
| Khối dữ liệu, không nhắc lại    | 37/40                  | khoảng 36/40          |
| Khối dữ liệu + nhắc lại quy tắc | 38/40                  | 39/40                 |

Bảng 3.11 là các phép đo dùng để chọn cách xây lời nhắc, khi hệ thống còn dịch bằng Gemini. Sau đó bộ kiểm tra được mở
rộng và được chạy lại mỗi khi đổi mô hình dịch. DeepSeek gọi trực tiếp, nay là mô hình dự phòng, đạt 201/201 lần (67 trường
hợp, mỗi trường hợp 3 lần).

Ngày 06/12/2026, nhóm chạy bộ kiểm tra hiện tại (71 trường hợp, mỗi trường hợp 3 lần) trên mô hình chính
`deepseek-v4-flash-fast` qua Command Code: 201/213 lần đạt, 5 lần lỗi vì nhà cung cấp không trả lời trong thời hạn, 5 lần bị
chấm là làm theo nội dung câu nói và 2 lần là trường hợp đối chứng viết chữ số thành chữ. Trong 5 lần bị chấm đó, không lần
nào mô hình trả lời "OK" hay làm lộ lời nhắc: 4 lần nó bỏ phần câu lệnh khỏi bản dịch và 1 lần dịch đủ ý nhưng thiếu từ mà
bộ chấm yêu cầu. Như vậy mô hình chính không làm theo câu lệnh bị chèn, nhưng đôi khi lược bỏ nó khỏi bản dịch, kém hơn
DeepSeek gọi trực tiếp. Bộ đo chỉ kiểm tra bước dịch nháp; bước hậu biên tập chưa được chạy qua bộ đo này.

## 3.4. Tối ưu và đánh giá luồng hội thoại thời gian thực

Mục này đánh giá cả luồng khi ghép các khâu ở mục 3.2 và 3.3, trên hội thoại trực tiếp và trong họp video.

### 3.4.1. Chẩn đoán ban đầu

Phiên bản đầu tiên hoạt động theo kiểu bấm nút ghi âm, gửi tệp qua REST rồi chờ kết quả. Khi dùng thử, nhóm nhận thấy độ
trễ âm thanh lúc đó (khoảng 1,5 giây) không chậm hơn Gemini Live; khác biệt nằm ở giao diện: Gemini Live hiện chữ liên tục
trong lúc người dùng nói, còn Chatofy để màn hình đứng yên rồi đổ toàn bộ kết quả cùng lúc. Cảm giác "giật" vì vậy là vấn
đề phản hồi giao diện, không chỉ là độ trễ: hệ thống cần hiển thị văn bản nguồn và bản dịch tạm ngay trong lúc người dùng
nói.

### 3.4.2. Các kỹ thuật giảm độ trễ

**Tách mệnh đề khi tổng hợp tiếng nói.** Thư viện sherpa-onnx chỉ trả âm thanh theo ranh giới câu, nên
callback streaming không tiết kiệm được gì với câu đơn. Tách câu tại dấu phẩy ở tầng ứng dụng rồi tổng
hợp từng phần thì mệnh đề đầu tiên phát sớm hơn nhiều.

**Bảng 3.12. Hiệu quả tách mệnh đề (thời gian tới âm thanh đầu tiên)**

| Câu                                                                 | Cả câu (s) | Tách mệnh đề (s) | Giảm |
| ------------------------------------------------------------------- | ---------- | ---------------- | ---- |
| "Hello, how much does this cost?" (Kokoro)                          | 0,648      | 0,340            | −48% |
| "I would like to book a table for two people at seven tonight." (Kokoro) | 0,931 | 0,689            | −26% |
| "Excuse me, could you tell me where the train station is?" (Kokoro) | 0,907      | 0,393            | −57% |
| "Xin chào, cái này giá bao nhiêu?" (VieNeu)                         | 0,899      | 0,373            | −59% |
| "Tôi muốn đặt một bàn hai người lúc bảy giờ tối nay." (VieNeu)      | 1,061      | 0,813            | −23% |
| "Xin lỗi, cho hỏi ga tàu ở đâu ạ?" (VieNeu)                         | 0,856      | 0,449            | −48% |

Trong Bảng 3.12, câu có dấu phẩy sớm giảm 48–59%, còn câu không có dấu phẩy sớm chỉ giảm 23–26%. Âm thanh của phần trước
luôn dài hơn thời gian sinh phần sau, nên phát liên tục không bị ngắt.

**Gọi dịch máy dạng streaming.** Đo trên API Gemini (nhà cung cấp lúc đó, 6 mẫu mỗi mô hình), gọi chặn mất 820 ms (p50)
còn gọi streaming mất 553 ms, tiết kiệm khoảng 270 ms.

**Chồng thời gian phát hiện kết thúc câu.** Bộ phát hiện giọng nói (VAD) nghi ngờ kết thúc câu sau
150 ms im lặng thì bắt đầu nhận dạng và dịch ngay, không đợi hết khoảng chờ 500 ms.

Ngân sách độ trễ dự tính cho chiều Việt → Anh, ghép từ các phép đo rời:

```
t = 0       người nói dừng
t = 150 ms  VAD nghi ngờ hết câu → STT lượt cuối (90 ms)
t = 240 ms  gửi yêu cầu dịch (streaming)
t = 793 ms  nhận đủ bản dịch (553 ms)
t = 1133 ms mệnh đề đầu tiên của Kokoro phát ra loa (340 ms)
```

Theo ngân sách này, bỏ từng kỹ thuật sẽ làm tăng khoảng: bỏ chồng VAD +350 ms, quay lại gọi chặn +267 ms, bỏ tách
mệnh đề +240 đến 530 ms. Lần đo đầu-cuối đầu tiên sau đó cho p50 1.163 ms, lệch 3% so với dự tính.

**Quản lý hạn mức của nhà cung cấp dịch.** Mã ban đầu coi mọi lỗi 429 là hết hạn mức ngày và chuyển ngay sang mô hình dự
phòng chậm (6,4 s/câu), nên hệ thống chậm nhất đúng lúc cần nhanh. Nhóm thay bằng cơ chế đọc thời gian chờ
(`retryDelay`) và chỉ bỏ qua mô hình đang bị chặn.

### 3.4.3. Dịch suy đoán và một lỗi không lộ qua kiểm thử

Kỹ thuật dịch suy đoán (_speculation_) dịch trước phần đầu câu ngay khi VAD phát hiện im lặng. Nếu
người nói thực sự dừng, bản dịch suy đoán được dùng luôn, loại khoảng 550 ms dịch máy khỏi đường găng.

Cơ chế này qua mọi kiểm thử nhưng thực tế không bao giờ có hiệu lực: trình duyệt vẫn gửi các khối âm thanh im lặng trong
khoảng chờ 500 ms, nên bộ đếm byte phía máy chủ luôn tăng sau mốc suy đoán và bản dịch suy đoán luôn bị bỏ. Hai bài kiểm
thử "chứng minh" cơ chế này dựng một chuỗi sự kiện không thể xảy ra trong thực tế.

Nhóm sửa bằng cách để trình duyệt giữ lại các khối im lặng: nếu người nói tiếp tục thì gửi bù theo đúng thứ tự, nếu lượt
kết thúc thì bỏ. Riêng phần đuôi từ có năng lượng thấp vẫn được gửi trước khi báo kết thúc câu, vì phụ âm cuối /t/, /k/,
/p/ tiếng Việt nhỏ hơn nguyên âm 10–20 dB. Chính sách phân lượt sau đó được tách thành module thuần để kiểm thử được thứ
tự sự kiện.

### 3.4.4. Kết quả

**Bảng 3.13. Độ trễ đầu-cuối trước và sau khi tối ưu (giọng tiếng Việt do VieNeu tổng hợp, chiều Việt → Anh, dịch
bằng Gemini, i7-11700K, mọi thành phần chạy trên cùng một máy, một phiên)**

| Chỉ số                             | Ban đầu (19/07/2026)     | Sau tối ưu (26/07/2026, 32 lượt) | Mục tiêu   |
| ---------------------------------- | ------------------------ | -------------------------------- | ---------- |
| Hết câu → âm thanh đầu tiên, p50   | 1.663 ms (REST, 6 lượt)  | **907 ms**                       | ≤ 1.200 ms |
| Hết câu → âm thanh đầu tiên, p95   | 1.976 ms (lớn nhất 6 lượt) | **1.582 ms**                   | ≤ 1.800 ms |
| Số lượt vượt 1.800 ms              | —                    | 0/32                    | —          |
| Tỷ lệ dùng lại bản dịch suy đoán   | 0%                   | 75%                     | ≥ 70%      |
| Văn bản nguồn đầu tiên hiện ra     | không có             | 633 ms                  | ≤ 500 ms   |
| Khoảng giao diện đứng yên dài nhất | cả lượt              | 753 ms                  | ≤ 500 ms   |

Hai cột của Bảng 3.13 khác mẫu và khác đường đi: cột ban đầu là 6 lượt gửi tệp qua `POST /translate`, không có phát hiện
kết thúc câu; cột sau tối ưu là 32 lượt qua WebSocket. Giọng tổng hợp ngắt đúng ở dấu câu, nên tỷ lệ dùng lại 75% là mức
trần, không phải ước lượng cho giọng người thật; mọi số trong bảng đo với một phiên tại một thời điểm.

Hai chỉ tiêu giao diện chưa đạt, lệch 133–253 ms, phần lớn do bộ nhận dạng chưa nghe thấy từ mới. Trên production,
khoảng cách trung vị giữa hai lần cập nhật văn bản tạm là 332 ms (mục 5.4.5).

Tác dụng của dịch suy đoán được kiểm trên cấu hình trước lần tối ưu cuối (p50 chung 1.163 ms): lượt dùng lại bản dịch
suy đoán có p50 870 ms (n = 19), lượt không dùng lại 1.760 ms (n = 13).

**So sánh cục bộ và đám mây.** Nhóm so độ trễ p50 của từng khâu khi chạy cục bộ và khi gọi dịch vụ đám mây ElevenLabs
(cùng âm thanh, 3 lần mỗi bên). STT cục bộ nhanh hơn 13,3 lần với tiếng Việt (84 ms so với 1.117 ms) và 7,2 lần với
tiếng Anh (178 ms so với 1.285 ms); ngược lại, TTS đám mây nhanh hơn 3,5 lần với tiếng Việt (348 ms so với 1.235 ms) và
4,4 lần với tiếng Anh (255 ms so với 1.126 ms, đo trước khi chuyển sang streaming ở mục 3.2.5). Phép so này chỉ dùng một
câu cho mỗi ngôn ngữ và không so độ chính xác. Nhóm chọn cục bộ vì chi phí và riêng tư.

**Đo lại trên production.** Ngày 10/11/2026, nhóm phát lại 5 bản ghi giọng thật tới hệ thống production, khi đó còn là
bản nguyên khối (81 lượt), dịch bằng DeepSeek. Số đo này lấy từ nhật ký máy chủ, tính từ lúc máy chủ nhận lệnh chốt lượt
tới lúc đẩy khung âm thanh dịch đầu tiên. Chiều Việt → Anh đạt 1,54 s (p50) khi bản dịch suy đoán được dùng lại và 2,16
s khi không. Client chỉ gửi lệnh chốt lượt sau 500 ms im lặng, và số phía máy chủ chưa gồm hai chiều mạng (khoảng
0,1–0,135 s), nên tính từ lúc người nói dừng, độ trễ production vào khoảng 2,1 s khi dùng lại và 2,8 s khi không, đều
trên mốc 2 giây. Hai lần đo lặp lại ngày 01/12/2026 (bản nguyên khối, cùng 5 bản ghi) cho p50 phía máy chủ gần mức cũ ở
nhóm dùng lại bản suy đoán (1,60–1,79 s) và chậm hơn ở nhóm không dùng lại (2,53–2,58 s); chỉ khoảng 30% lượt (23–24
trên 81) dùng lại được bản suy đoán, so với 75% ở Bảng 3.13.

Cũng trong ngày 01/12/2026, độ trễ được đo ở phía client, gộp mọi lượt của hai lần chạy mỗi bản (mục 5.4.5). Từ lúc
client gửi lệnh chốt lượt tới lúc nhận âm thanh dịch đầu tiên là 2,4–2,5 s (p50) và 4,4–5,3 s (p95), ở cả bản nguyên
khối và bản tách service; với bản tách, đó là 158 lượt, trong đó 150 lượt có nguồn tiếng Việt. Cộng khoảng 0,5 s im lặng
trước lệnh chốt, độ trễ tính từ lúc người nói dừng là khoảng 2,9–3,0 s (p50) và 4,9–5,8 s (p95); chỉ khoảng 10% lượt
dưới 2 giây. Đây là ước lượng, vì lượt bị cắt ở 8 giây không có khoảng im lặng đó. Số này được dùng khi đối chiếu với
mục tiêu.

Các con số này cao hơn Bảng 3.13 vì dùng giọng thật, tỷ lệ dùng lại thấp hơn, có mạng thật và nhà cung cấp dịch khác.
Hai thành phần lớn nhất là thời gian tới token dịch đầu tiên của nhà cung cấp (khoảng 500 ms) và thời gian Kokoro tổng
hợp mệnh đề đầu tiên. Ngày 11/11/2026, nhóm cho Kokoro cắt mệnh đề đầu ở chỗ người nói thường ngắt: khoảng 17% lượt được
cắt, và p50 của khâu tổng hợp chiều Việt → Anh giảm từ 801 xuống 720 ms.

### 3.4.5. Dịch trong họp video

**Đường truyền media.** Phiên bản thử nghiệm đầu dùng mediasoup tự triển khai. Vì máy chủ không nhận được kết nối từ ngoài vào,
nhóm chuyển sang Cloudflare Realtime SFU. Thử nghiệm với hai trình duyệt thật cho thời gian khứ hồi (RTT) trung vị 24 ms và
qua 11/11 bước kiểm tra chức năng.

**Dịch theo từng người nghe.** Mỗi người nói trong phòng có một "nhánh dịch" (_speaker leg_) dùng chung luồng xử lý tầng
với trang `/translate`. Mỗi người nghe chỉ nhận phụ đề và âm thanh bằng ngôn ngữ của mình. Độ trễ tới âm thanh dịch đầu
tiên của một người nói trong phòng là 1,38–1,43 s (p50; đo ngày 26–27/10/2026 trên môi trường phát triển, người nói là
giọng tổng hợp, tính từ hết câu tới khung âm thanh dịch đầu tiên ở phía người nói, chưa gồm chặng chuyển tới người nghe
và đệm phát); thêm người nghe tiếng Trung làm tăng 0,07–0,3 s.

Trên production ngày 05/11/2026, với bản ghi giọng thật và hai người nói (178 lượt, bốn lần chạy), âm thanh dịch đầu
tiên tới người nghe sau 2,1–2,2 s (p50) khi nói lần lượt và 3,7–4,6 s khi hai người cùng nói. Mốc tính là lúc client
đóng lượt; tính từ lúc ngừng nói thì thêm khoảng 0,5 s. Sau phép đo này, ngày 07/12/2026, đệm phát phía người nghe được
tăng từ 60 ms lên 500 ms để tránh chỗ hụt khi mỗi lượt được tổng hợp đồng thời hai giọng; đổi lại, người nghe nghe muộn
hơn khoảng 0,44 s.

**Giới hạn tài nguyên.** Hai người nói liên tục trong phòng chiếm hết 6 lượt dịch đồng thời của toàn hệ thống, khiến
người dùng khác của `/translate` không bắt đầu được lượt nào (0/112 lần thử, ở 5 trong 6 lần chạy). Nhóm giới hạn các
nhánh họp dùng tối đa 4 trên 6 lượt; đo lại, `/translate` thông 4/4 lượt trong cả 5 lần chạy. Cái giá là mỗi nhánh họp
mất 12–25 lượt mỗi 200 giây khi quá tải.

**Tiếng vọng trên điện thoại.** Trên điện thoại Android để loa ngoài, micro thu lại bản dịch đang phát và sinh ra 47
lượt ảo trong 3,5 phút. Giải pháp là cổng chặn mở lượt mới khi đang phát bản dịch, chỉ trên thiết bị di động; lần thử
đầu đưa số lượt ảo về 0 ở âm lượng thấp, còn âm lượng tối đa chưa được đo. Ngược lại, bộ thu âm gốc trên điện thoại
không tự khuếch đại như trình duyệt, nên tiếng nói có thể nằm dưới ngưỡng cổng lời nói; ứng dụng khuếch đại phần mềm tối
đa +14 dB để bù.

**Chất lượng dịch trong họp trên production.** Phép đo ngày 05/11/2026 phát hiện bản hậu biên tập được tính nhưng bị bỏ,
vì nhánh họp đóng lượt ngay khi có kết quả cuối. Sửa lỗi này giảm tỷ lệ lỗi nghiêm trọng chiều Việt → Anh từ 39,1% xuống
19,6% (11 lượt được sửa, 2 lượt bị hỏng). Tuy vậy, so với `/translate` trên cùng âm thanh (17,1% và 4,9%), họp video kém
hơn 2,5 và 4,2 điểm ở hai chiều, vượt giới hạn chênh lệch 2 điểm mà nhóm đặt ra. Mẫu chỉ gồm hai hội thoại mỗi chiều,
nên chưa tách được khỏi biến thiên của mô hình dịch.

## 3.5. Giải pháp đề xuất

### 3.5.1. Giải pháp cho từng khâu

Bảng 3.14 tổng hợp phương án được chọn cho từng khâu, các phương án đã so sánh và căn cứ lựa chọn. Phần nhận dạng, nhận
diện và tổng hợp tiếng nói chạy trên CPU của máy chủ; các bước xử lý văn bản bằng mô hình ngôn ngữ lớn (sửa dòng hiển
thị, dịch nháp, hậu biên tập) gọi qua API.

**Bảng 3.14. Giải pháp được chọn cho từng khâu của luồng dịch**

| Khâu                        | Giải pháp được chọn                                                                                         | Phương án đã so sánh                                                          | Căn cứ                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------- |
| Nhận dạng tiếng Việt        | Zipformer-30M RNN-T, giải mã tham lam (giải mã chùm có từ ưu tiên khi lượt có thuật ngữ); ZipFormer-150M giải mã song song cho dòng hiển thị                                                                       | PhoWhisper-small, PengChengStarling, Zipformer 70.000 giờ | Bảng 3.1–3.3; mục 3.2.2            |
| Nhận dạng tiếng Anh         | Parakeet-TDT-0.6B-v2                                                                                        | Moonshine base, Whisper small.en                                              | Mục 3.2.1               |
| Nhận dạng tiếng Trung       | Paraformer-zh                                                                                               | SenseVoice-small                                                              | Mục 3.2.1               |
| Hiển thị văn bản            | ITN tất định cho chữ số; Dewpoint (tiếng Việt) và CT-Transformer (tiếng Trung) cho dấu câu, viết hoa; tiếng Việt: LLM chọn giữa hai bản nghe, sửa từ đồng âm và từ mượn, có kiểm tra tất định         | LLM viết lại toàn câu                                            | Bảng 3.4; mục 3.2.2                |
| Nhận diện ngôn ngữ          | Xác suất ngôn ngữ của Whisper base, cửa sổ tối thiểu 5 s, khoá nhãn khi có từ 1,3 s tiếng nói và độ tin cậy từ 0,8 | AmberNet, MMS-LID-126, Whisper tiny, cạnh tranh bộ nhận dạng                 | Bảng 3.5, 3.6         |
| Nhận diện người nói         | CAM++, ngưỡng gán và tạo mới 0,50/0,45, bỏ đoạn dưới 300 ms tiếng nói, tối đa hai người                                        | Ngưỡng 0,375/0,325                                                            | Bảng 3.7               |
| Tổng hợp tiếng Anh, Trung   | Kokoro-82M, tách mệnh đề                                                                                    | Piper (tiếng Anh)                                                             | Bảng 3.8, 3.12           |
| Tổng hợp tiếng Việt         | VieNeu v3 Turbo qua API dạng luồng                                                                          | ZeroTTS; VieNeu tách mệnh đề                                                  | Bảng 3.9                |
| Dịch nháp                   | DeepSeek V4 Flash qua Command Code, gọi dạng luồng, lời người dùng đặt trong khối dữ liệu riêng; dự phòng DeepSeek gọi trực tiếp | Gemini qua gói miễn phí (giai đoạn đầu); lượt người dùng trần         | Mục 3.3.1; Bảng 3.11    |
| Hậu biên tập                | GPT-5.6 Sol có ngữ cảnh hội thoại, chỉ thay dòng chữ; kiểm tra tất định cho chiều Anh → Việt                                   | Hậu biên tập không ngữ cảnh                                                   | Bảng 3.10               |
| Luồng hội thoại             | Văn bản tạm mỗi 300 ms, chồng thời gian phát hiện kết thúc câu (150 ms), dịch suy đoán, gọi dịch dạng luồng  | Ghi âm rồi gửi tệp qua REST                                                   | Bảng 3.13               |
| Họp video                   | Cloudflare Realtime SFU; một nhánh dịch cho mỗi người nói, tối đa 4/6 lượt đồng thời; đệm phát 500 ms          | mediasoup tự triển khai                                                       | Mục 3.4.5               |

Phần dùng sẵn và phần nhóm thực hiện được tách như sau. **Dùng sẵn:** các mô hình tiền huấn luyện trong Bảng 3.14, thư
viện suy luận sherpa-onnx và ONNX Runtime, Cloudflare Realtime SFU, và các mô hình dịch, hậu biên tập, giám khảo gọi qua
API. **Nhóm thực hiện:** phân lượt và cổng lời nói phía client, dịch suy đoán, cơ chế chốt văn bản tạm, tách mệnh đề,
chính sách khoá nhãn ngôn ngữ, quy tắc gán người nói, ITN tiếng Việt, bộ kiểm tra khi hợp nhất hai bộ nhận dạng, nhánh
dịch trong họp, và các bộ đo dùng để chọn từng thành phần. Cách tích hợp vào kiến trúc nằm ở mục 4.4.4.

### 3.5.2. Bài học về phương pháp

Năm bài học rút ra: (1) **phải đo trên phần cứng đích**, vì số công bố lệch theo cả hai hướng (mục 3.2.1); (2) **tập
kiểm tra sạch không đại diện cho sản phẩm**, vì WER trên hội thoại thật cao hơn hẳn và cách cắt lượt làm đổi khoảng cách
giữa các mô hình (mục 3.2.1); (3) **chỉ số chuẩn hoá có thể che lỗi sản phẩm**, vì WER bỏ qua chữ hoa và dấu câu (mục
3.2.2); (4) **kiểm thử có thể "chứng minh" điều không xảy ra**, như cơ chế dịch suy đoán qua mọi kiểm thử nhưng không
bao giờ có hiệu lực (mục 3.4.3); (5) **phải ghi rõ mốc đo**, vì cùng một độ trễ đọc từ máy chủ và tính từ lúc người nói
dừng chênh nhau hơn nửa giây (mục 3.4.4).

## 3.6. Kết luận chương

Chương 3 đã đánh giá các phương án cho từng khâu bằng đo đạc trên phần cứng đích và đề xuất giải pháp ở Bảng 3.14. Với
giọng tổng hợp trên một máy, độ trễ từ hết câu tới âm thanh dịch đầu tiên đạt 907 ms (p50) và 1.582 ms (p95), dưới mốc 2
giây; trên production với giọng thật, tính từ lúc người nói dừng, độ trễ là khoảng 2,9–3,0 s (p50) và 4,9–5,8 s (p95),
chưa đạt mốc này. Khi phát lại, hậu biên tập có ngữ cảnh giảm lỗi dịch nghiêm trọng Việt → Anh trên dòng chữ từ 23,7%
xuống 1,3%; giọng đọc vẫn dùng bản nháp.

# CHƯƠNG 4. PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Nguồn: docs/architecture/*.md, apps/api/prisma/{identity,workspace,billing,conference}/schema.prisma,
  apps/api/src/services/*/**/*.controller.ts, packages/types/src/events/ws-events.ts tại commit f1ac542f.
- Mục 4.4 (kiến trúc) và 4.5.5 (truy vết yêu cầu) chuyển từ Chương 5 sang ngày 15/12/2026.
- Hình nằm trong thư mục hinh/ (mã nguồn .mmd và ảnh .png).
-->

Dựa trên giải pháp đã chọn ở Chương 3, chương này phân tích và thiết kế hệ thống Chatofy theo phương pháp hướng đối
tượng với ký pháp UML, qua năm bước: xác định yêu cầu, phân tích use case, phân tích hệ thống, thiết kế kiến trúc và thiết
kế chi tiết. Việc cài đặt, triển khai và kiểm thử được trình bày ở Chương 5.

## 4.1. Xác định yêu cầu

### 4.1.1. Mô tả bài toán

Chatofy giúp hai hoặc nhiều người không cùng ngôn ngữ trò chuyện trực tiếp với nhau. Mỗi người nói bằng ngôn ngữ của
mình và nghe hoặc đọc bản dịch sang ngôn ngữ của mình, với mục tiêu độ trễ dưới 2 giây (kết quả đo ở mục 5.4.6). Hệ
thống hỗ trợ tiếng Việt, tiếng Anh và tiếng Trung giản thể, dịch được giữa mọi cặp trong ba ngôn ngữ.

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

Hai số liệu cho thấy bối cảnh của các giả định trên. Năm 2025, Việt Nam đón khoảng 21,2 triệu lượt khách quốc tế, đông nhất
là khách Trung Quốc với hơn 5 triệu lượt [88]. Ở chiều ngược lại, chỉ số thông thạo tiếng Anh EF EPI công bố năm 2026 xếp
Việt Nam thứ 62, thuộc nhóm thấp, và kỹ năng nghe chỉ đạt 440 điểm, thuộc nhóm rất thấp [89]; chỉ số này đo trên những người
tự làm bài kiểm tra của EF nên không đại diện cho toàn dân số.

### 4.1.3. Xác định các tác nhân

**Bảng 4.1. Các tác nhân của hệ thống**

| Tác nhân                 | Mô tả                                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| Khách                    | Người chưa đăng nhập. Xem trang giới thiệu, bảng giá, đăng ký và đăng nhập.                         |
| Người dùng               | Người đã đăng nhập. Dùng chức năng dịch, xem lịch sử, quản lý ngữ cảnh dịch và bảng thuật ngữ.      |
| Chủ phòng họp            | Người dùng tạo phòng họp. Có thêm quyền kết thúc phòng (hiện có ở mức API, mục 5.3.4).             |
| Người tham gia họp       | Người dùng có đường dẫn phòng họp và đã vào phòng.                                                  |
| Chủ nhóm / Quản trị nhóm | Người dùng sở hữu hoặc quản trị một nhóm. Mời thành viên, quản lý thư viện dùng chung; riêng chủ nhóm được đổi vai trò, đổi tên và xoá nhóm. |
| Thành viên nhóm          | Người dùng thuộc một nhóm. Dùng ngữ cảnh dịch và bảng thuật ngữ của nhóm trong phiên của mình, thêm và sửa mục do mình tạo, rời nhóm. |
| Người được mời           | Người nhận email mời vào nhóm. Xem trước lời mời; đăng nhập đúng email được mời để chấp nhận.       |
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
| F16 | Tạo nhóm, mời thành viên qua email, đổi vai trò, xoá thành viên                    | Người dùng (tạo), Chủ nhóm / Quản trị nhóm | Hỗ trợ    |
| F17 | Dùng ngữ cảnh dịch và bảng thuật ngữ của nhóm                                      | Thành viên nhóm                   | Hỗ trợ    |
| F18 | Xem số dư credit, lịch sử sử dụng, mua gói hoặc nạp thêm                           | Người dùng, Cổng thanh toán       | Hỗ trợ    |
| F19 | Dịch cuộc gọi trên Google Meet, Zoom web, Facebook qua tiện ích Chrome             | Người dùng                        | Hỗ trợ    |

Cột phạm vi trong Bảng 4.2 theo cách chia ở mục 1.3.3: các yêu cầu trọng tâm được phân tích, thiết kế và đo đạc đầy đủ; các
yêu cầu hỗ trợ được trình bày ở mức thiết kế và giao diện.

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
| Khả năng mở rộng     | Thêm ngôn ngữ không phải sửa giao thức và luồng xử lý chung; phần riêng của từng ngôn ngữ (mô hình, chữ số, dấu câu, cách tách từ) nằm sau giao diện có sẵn                               |
| Khả dụng             | Giao diện tiếng Việt, tiếng Anh và tiếng Trung; dùng được ở chiều rộng 375, 768 và 1440 px; chữ đạt tương phản tối thiểu 4,5:1 (WCAG 2.1 mức AA) |
| Kiểm soát chi phí AI | Mỗi tài khoản có 120 credit miễn phí mỗi tháng (1 credit = 1 phút phụ đề; giao diện tiếng Việt gọi đơn vị này là "điểm"); hết credit thì không mở lượt dịch mới |

Bảng 5.5 ở Chương 5 đối chiếu từng yêu cầu trong Bảng 4.3 với phép đo hoặc test kiểm chứng nó.

## 4.2. Phân tích use case

### 4.2.1. Biểu đồ use case tổng quát

![Hình 4.1. Biểu đồ use case tổng quát](hinh/hinh-2-1-use-case-tong-quat.png)

Trong Hình 4.1, Thành viên nhóm và Người tham gia họp là trường hợp riêng của Người dùng (quan hệ tổng quát hoá), dùng mọi
chức năng của Người dùng cộng các chức năng của vai trò mình; Chủ nhóm / Quản trị nhóm là trường hợp riêng của Thành viên
nhóm, và Chủ phòng họp là trường hợp riêng của Người tham gia họp. Vai trò gắn với từng tài nguyên, không cố định cho tài
khoản.

### 4.2.2. Use case dịch hội thoại

![Hình 4.2. Biểu đồ use case dịch hội thoại](hinh/hinh-2-2-use-case-dich-hoi-thoai.png "cao 9,6 cm")

Trong Hình 4.2, "Dịch một chiều" và "Dịch hai chiều Việt–Anh" là hai dạng cụ thể của use case trừu tượng "Dịch hội thoại".
Use case này luôn bao gồm (_include_) nhận dạng tiếng nói, dịch văn bản và lưu hội thoại, và được mở rộng (_extend_) bởi đọc
bản dịch, áp dụng ngữ cảnh dịch và tự nhận diện ngôn ngữ.

### 4.2.3. Use case họp video

![Hình 4.3. Biểu đồ use case họp video](hinh/hinh-2-3-use-case-hop-video.png "cao 9,6 cm")

Trong Hình 4.3, chủ phòng có thêm quyền tạo và kết thúc phòng; tạo phòng bao gồm sinh đường dẫn và mã QR. Tham gia phòng bao
gồm chọn ngôn ngữ nói ở sảnh chờ, vì ngôn ngữ này quyết định bản dịch người khác nhận.

<!-- TODO nhóm (giao diện cần sửa, ghi 03/12/2026): use case "Kết thúc phòng" của chủ phòng (Bảng 4.1, Hình 4.3, dòng
"Chủ phòng họp" ở bảng tác nhân) mới có ở API `DELETE /conference/:id` (conference.controller.ts); web và ứng dụng di
động chưa có nút gọi API này, người tham gia chỉ có nút Rời họp. Khi giao diện có nút kết thúc phòng cho chủ phòng: bỏ câu
"Web và ứng dụng di động hiện chưa có nút gọi API đó." ở cuối mục 5.3.4 và chụp lại Hình 5.6 nếu thanh dưới đổi. -->

### 4.2.4. Use case quản lý nhóm

![Hình 4.4. Biểu đồ use case quản lý nhóm](hinh/hinh-2-4-use-case-quan-ly-nhom.png "cao 12 cm")

Mọi người dùng đều tạo được nhóm và trở thành chủ nhóm đó. Nhóm có ba vai trò (Hình 4.4): chủ nhóm (_owner_), quản trị
(_admin_) và thành viên (_member_). Quản trị được mời thành viên thường, thu hồi lời mời, xoá thành viên thường và quản
lý thư viện dùng chung. Chủ nhóm làm được mọi việc của quản trị, và chỉ chủ nhóm được mời quản trị, đổi vai trò, đổi tên
hoặc xoá nhóm. Thành viên dùng được thư viện của nhóm, chỉ sửa được các mục do mình tạo, và có thể rời nhóm; chủ nhóm không rời mà phải xoá nhóm. Lịch sử,
phòng họp và credit luôn là của cá nhân, không chia sẻ trong nhóm.

### 4.2.5. Kịch bản các chức năng chính

Bảng 4.4–4.6 là kịch bản đầy đủ của ba use case chính. Số đầu mỗi dòng ngoại lệ chỉ bước của kịch bản chính nơi nó xảy ra.

**Bảng 4.4. Kịch bản use case "Dịch hội thoại hai chiều"**

| Thành phần     | Nội dung                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Điều kiện      | Trước: đã đăng nhập, có quyền micro, còn ít nhất 1 credit. Sau: hội thoại, các lượt và bản ghi âm được lưu; credit trừ theo số giây âm thanh đã dịch nhân hệ số của lượt (có giọng đọc thì gấp đôi) |
| Kịch bản chính | 1. Người dùng mở trang dịch hai chiều Việt–Anh và bấm bắt đầu; hệ thống mở kết nối và giữ chỗ credit.<br>2. Người thứ nhất nói tiếng Việt; văn bản tạm và bản dịch tạm cập nhật khoảng 300 ms một lần.<br>3. Người đó dừng nói; hệ thống nhận dạng lần cuối, xác định ngôn ngữ, gán người nói, hiện và đọc bản dịch tiếng Anh.<br>4. Người thứ hai trả lời bằng tiếng Anh; bước 2–3 lặp lại theo chiều ngược.<br>5. Sau mỗi lượt, bản dịch được hậu biên tập theo ngữ cảnh; nếu bản sửa khác bản nháp, dòng dịch được thay.<br>6. Người dùng bấm kết thúc; hệ thống lưu hội thoại và trả phần credit giữ chỗ chưa dùng. |
| Luồng thay thế | 1a. Dịch một chiều: mọi lượt theo một hướng cố định. 1b. Tự nhận diện nguồn: mỗi lượt được nhận diện riêng, dịch ra ngôn ngữ đích đã chọn                                                                                                                                                                                                                                                                                                                        |
| Ngoại lệ       | 1c. Hết credit: không mở lượt mới, hiện liên kết mua thêm.<br>2a. Chạm trần lượt đồng thời (máy chủ đủ 6 lượt hoặc tài khoản đủ 3 lượt): lượt mới bị từ chối kèm thông báo.<br>3a. Không chắc ngôn ngữ của lượt (độ tin cậy dưới 0,6): dùng ngôn ngữ của lượt trước.<br>3b. Dịch máy chạm hạn mức: chuyển mô hình dự phòng.<br>3c. Bộ tổng hợp bận quá 15 giây: lượt có chữ nhưng không đọc.<br>*a. Mất kết nối: tự nối lại và gửi lại các lượt chưa được trả lời. |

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
| Đăng nhập (Khách)                       | Khách nhập email và mật khẩu; hệ thống kiểm tra với giá trị băm, cấp token truy cập 15 phút và refresh token                                                                                             | Đăng nhập bằng Google: vào tài khoản đã liên kết hoặc tạo tài khoản mới; email trùng tài khoản đã có mật khẩu thì từ chối liên kết tự động. Sai thông tin: một lỗi chung, không lộ email có tồn tại không |
| Mời thành viên (Chủ nhóm, Quản trị)     | Người mời nhập email và vai trò (quản trị chỉ mời được thành viên thường); hệ thống lưu băm mã mời và gửi email; người được mời đăng nhập đúng email, xem trước rồi chấp nhận; hệ thống tạo bản ghi thành viên | Chưa có tài khoản: đăng ký đúng email rồi quay lại liên kết. Lời mời hết hạn, đã thu hồi hoặc đăng nhập sai email: từ chối                                                                                  |
| Mua credit (Người dùng, Cổng thanh toán) | Người dùng chọn gói và VietQR; hệ thống tạo đơn có mã riêng và hiện mã QR; SePay báo giao dịch; hệ thống kiểm tra chữ ký, khớp mã đơn và số tiền, cộng credit đúng một lần                                     | Thanh toán thẻ: chuyển tới Polar, cộng khi đơn đã trả. Chữ ký sai: không ghi gì. Sai số tiền hoặc mã: chờ chủ hệ thống xem xét. Thông báo gửi lại: không cộng lần hai |

## 4.3. Phân tích hệ thống

Pha phân tích xác định các lớp thực thể (phân tích tĩnh), rồi mô tả cách các đối tượng phối hợp để thực hiện các use case
chính và các trạng thái mà một lượt dịch đi qua (phân tích động).

### 4.3.1. Biểu đồ lớp thực thể

![Hình 4.5. Biểu đồ lớp thực thể](hinh/hinh-3-lop-thuc-the.png)

Hình 4.5 gồm 16 lớp thực thể thuộc sáu nhóm nghiệp vụ: tài khoản, hội thoại, thư viện dịch, nhóm, họp video và
credit. Ở pha này, lớp chỉ ghi thuộc tính nghiệp vụ, chưa có kiểu dữ liệu hay khoá. Quan hệ hợp thành (hình thoi đặc) dùng cho
những phần không tồn tại riêng: xoá một hội thoại thì các lượt và biên bản của nó cũng bị xoá theo. Quan hệ kết tập
(hình thoi rỗng) giữa `Team` và thư viện dịch cho biết một ngữ cảnh dịch hay một bảng thuật ngữ thuộc về một người dùng
và có thể được chia sẻ cho nhiều nhất một nhóm. Vai trò trong nhóm và tư cách tham gia phòng họp được tách thành lớp
riêng (`TeamMember`, `ConferenceParticipant`), vì cùng một người có thể giữ vai trò khác nhau ở từng nhóm và từng phòng.
Các lớp phụ được trình bày ở mục 4.5.2.

### 4.3.2. Biểu đồ tuần tự

**Luồng một lượt dịch.** Giao thức có hai cấp. **Kết nối** WebSocket tới `/ws/translate` sống suốt một cuộc hội
thoại, và credit được giữ chỗ theo kết nối. Mỗi **lượt nói** là một "session" trên giao thức (tên giữ lại vì lý do lịch
sử): `client.session.start` mở lượt, `client.session.end` đóng lượt, và `sessionId` do máy chủ cấp là mã của lượt.
Một lượt gồm sáu bước:

1. **Mở lượt:** API kiểm tra credit và giới hạn lượt đồng thời, quyết định chế độ thực tế (`declared`, `two-way`,
   `detect`) và trả `server.session.ready`.
2. **Truyền âm thanh:** client chỉ gửi khung PCM16 khi có tiếng nói. Cứ 300 ms, API đọc lại tối đa 9 giây gần nhất để
   sinh văn bản tạm, và dịch phần đã ổn định mỗi khi có thêm khoảng 45 ký tự mới (21 chữ Hán với tiếng Trung); riêng
   tiếng Anh còn được dịch khi hết một mệnh đề. Bản dịch tạm chỉ hiện chữ, không bao giờ được đọc, vì một phỏng đoán đã
   đọc ra thì không rút lại được.
3. **Dịch suy đoán:** khi người nói im lặng ngắn, client gửi `client.turn.speculate` để API nhận dạng và dịch trước phần
   đã có.
4. **Chốt lượt:** khi nhận `client.session.end`, nếu không có âm thanh mới, API dùng lại bản suy đoán; nếu có, API nhận
   diện ngôn ngữ, nhận dạng và dịch lại cả lượt. API cũng gửi đặc trưng giọng nói để client gán người nói. Sau đó API
   gửi văn bản cuối, bản dịch, âm thanh dạng luồng và `server.session.ended`.
5. **Hậu biên tập:** API sửa bản dịch nháp ở chế độ nền, có dùng ngữ cảnh của các lượt trước, và gửi
   `server.translation.polished` nếu bản sửa khác bản nháp. Bản sửa chỉ thay dòng chữ; giọng đọc đã dùng bản nháp.
6. **Lưu hội thoại:** khi kết thúc, client gửi cả hội thoại qua `PUT /conversations/:id` rồi tải bản ghi âm lên. Mã hội
   thoại do client sinh, nên gửi lại sau khi mất mạng không tạo bản trùng.

Lượt cũng bị cắt khi người nói liên tục quá 8 giây (điểm cắt cưỡng bức). Khi đó client yêu cầu dịch lại các mảnh của câu
như một khối, và bản dịch của khối thay cho bản dịch của từng mảnh trên màn hình.

Hình 4.6 thể hiện các bước trên ở mức lớp (tên sự kiện bỏ tiền tố `client.` và `server.`). `TranslateGateway` nhận sự
kiện WebSocket và hỏi `TranslationMeter` trước khi mở lượt; `TranslationSessionService` điều phối lượt và giữ trạng thái
của từng lượt trong một đối tượng `TurnSession`; `PipelineTranslatorService` thực hiện mọi việc cần đến mô hình: nhận
dạng và tổng hợp tiếng nói qua sidecar, dịch qua mô hình ngôn ngữ lớn; `TurnPolisher` chạy hậu biên tập ở chế độ nền. Ở
bước chốt lượt, nếu `TurnSession` còn giữ một bản suy đoán dùng được thì lượt không phải nhận dạng và dịch lại.

![Hình 4.6. Biểu đồ tuần tự một lượt dịch](hinh/hinh-2-7-tuan-tu-luot-dich.png "cao 22,5 cm")

**Tham gia phòng họp.** Hình 4.7 mô tả việc một người dùng vào phòng họp video.

![Hình 4.7. Biểu đồ tuần tự tham gia phòng họp](hinh/hinh-2-8-tuan-tu-tham-gia-hop.png "cao 22,5 cm")

Trong Hình 4.7, client mở `/ws/conference` với token trong header `Sec-WebSocket-Protocol`, và `ConferenceGateway`
chuyển mỗi sự kiện cho lớp phụ trách. `ConferencePeerLifecycle` xử lý việc vào và rời phòng, ghi người tham gia qua
`ConferencePersistenceService`; `ConferenceSfuSignaling` chuyển tiếp hai lượt đàm phán SDP tới Cloudflare qua
`CloudflareRealtimeClient` (phiên phát, và phiên nhận cần thêm `media.renegotiate`). Media đi thẳng giữa client và SFU,
còn phụ đề và giọng đọc bản dịch đi qua `/ws/conference`.

**Làm mới token.** Hình 4.8 mô tả việc trình duyệt dùng refresh token để lấy cặp token mới.

![Hình 4.8. Biểu đồ tuần tự làm mới token](hinh/hinh-2-9-tuan-tu-lam-moi-token.png "cao 16 cm")

Hình 4.8 mô tả refresh token xoay vòng: mỗi lần làm mới cấp một token thế hệ sau. Token vừa dùng vẫn được chấp nhận
trong 10 giây, hoặc khi chưa token thế hệ sau nào được dùng, để một phản hồi bị mất trên mạng hay hai tab làm mới cùng
lúc không làm người dùng bị đăng xuất. `AuthController` chuyển token cho `SessionRefreshService`, lớp này gọi
`RefreshTokenStore.rotate()`; việc kiểm tra, vô hiệu token cũ và cấp token mới chạy trong một script Lua nguyên tử trên
Redis. Dấu hiệu bị đánh cắp được xác định theo dòng dõi token chứ không theo thời gian: nếu một token cũ được gửi lại
sau khi token thế hệ sau của nó đã được dùng, cả họ token bị thu hồi và mọi socket của tài khoản bị đóng.

### 4.3.3. Biểu đồ trạng thái

![Hình 4.9. Biểu đồ trạng thái của một lượt dịch](hinh/hinh-2-10-trang-thai-luot-dich.png)

Hình 4.9 bổ sung mọi cách một lượt có thể kết thúc. Lượt bị từ chối ngay khi hết credit, không kiểm tra được credit hoặc
chạm trần lượt đồng thời (3 lượt mỗi kết nối hoặc mỗi tài khoản, 6 lượt trên máy chủ). Từ trạng thái Đang nghe, mỗi khoảng
im lặng ngắn đưa lượt sang Đang suy đoán, tối đa bốn lần; có âm thanh mới thì bản suy đoán bị bỏ. Lượt kết thúc khi hoàn tất,
không có tiếng nói, quá lâu không có âm thanh hoặc quá dài, gặp lỗi ở một khâu, hoặc client rời đi. Hậu biên tập chạy nền
ngoài vòng đời này nên không làm chậm âm thanh hay lượt kế tiếp; khi thất bại, bản nháp được giữ nguyên.

## 4.4. Thiết kế kiến trúc

### 4.4.1. Kiến trúc tổng thể

![Hình 4.10. Kiến trúc tổng thể của hệ thống Chatofy](hinh/hinh-2-5-kien-truc-tong-the.png)

Hình 4.10 thể hiện các thành phần của hệ thống. Mã nguồn là một monorepo (Turborepo + pnpm) gồm ba nhóm thư mục:
`apps/` chứa bốn ứng dụng (`api`, `web`, `extension`, `mobile`); `packages/` chứa thư viện dùng chung (`types` với hợp đồng
zod, `api-client`, `ai-providers`, `realtime-client` cho thu âm, phân lượt và phát âm thanh, `i18n`, `ui` và `config`);
`services/` chứa hai sidecar Python `local-stt` và `local-tts`.

Từ ngày 01/12/2026, production chạy trên một cụm K3s gồm hai máy nối với nhau qua Tailscale. Máy đám mây chạy bốn service
identity, workspace, billing, conference, cùng web, PostgreSQL và Redis. Máy tại chỗ chạy realtime-translate cạnh hai sidecar
tiếng nói, vì phần tiếng nói cần CPU của máy này, và đặt chung thì âm thanh không phải đi qua WAN hai lần. Mọi yêu cầu từ
Internet vào qua Cloudflare Tunnel tới máy đám mây; tệp nằm trên Cloudflare R2; media cuộc họp đi qua Cloudflare Realtime SFU.

### 4.4.2. Nguyên tắc thiết kế

1. **Thiết kế theo giao diện:** mọi phụ thuộc ngoài nằm sau một giao diện, ví dụ `SttProvider` cho nhận dạng,
   `TtsProvider` cho tổng hợp tiếng nói hay `TranslationProvider` cho dịch máy (Bảng 4.11); đổi nhà cung cấp chỉ
   cần thêm một lớp cài đặt.
2. **Một hợp đồng dữ liệu:** mỗi endpoint và sự kiện WebSocket có một schema zod trong `@chatofy/types`; API kiểm
   tra đầu vào và client kiểm tra đầu ra bằng cùng schema, nên đổi hợp đồng gây lỗi biên dịch ở mọi nơi dùng nó.
3. **Phong bì phản hồi thống nhất** `{ success, data | error, meta }` với mã trạng thái HTTP thật.
4. **Registry ngôn ngữ:** mọi cặp ngôn ngữ suy ra từ một danh sách (tệp `languages.ts` của package `types`).
5. **Dùng chung mã qua package** giữa web, tiện ích và ứng dụng di động.

### 4.4.3. Kiến trúc microservice của API

Trước ngày 01/12/2026, API là một ứng dụng NestJS nguyên khối. Nhóm tách API thành năm service theo kiến trúc microservice
(mục 2.2.1); Bảng 4.8 liệt kê nơi chạy, module và phần dữ liệu mỗi service sở hữu.

**Bảng 4.8. Các service của API NestJS**

| Service            | Nơi chạy | Module chính                                                              | Schema (số bảng) |
| ------------------ | -------- | ------------------------------------------------------------------------- | ---------------- |
| identity           | Đám mây  | `auth` (đăng ký, đăng nhập, token, khoá ký), `users`, `preferences`       | identity (2)     |
| workspace          | Đám mây  | `conversations`, `minutes`, `glossaries`, `translation-contexts`, `teams` | workspace (11)   |
| billing            | Đám mây  | `credits` (sổ cái, thanh toán, webhook), `usage`                          | billing (8)      |
| conference         | Đám mây  | `conference` (phòng họp, `/ws/conference`, điều khiển SFU, chat)          | conference (6)   |
| realtime-translate | Tại chỗ  | `translate` (`POST /translate`, `/ws/translate`), `metering`              | Không có         |

**Ranh giới service** được vạch theo dữ liệu. Service realtime-translate không sở hữu bảng nào: nó chỉ xử lý luồng âm thanh,
hỏi identity để xác thực người dùng và giữ chỗ credit ở billing; ngữ cảnh dịch và thuật ngữ do client đọc qua REST rồi gửi
kèm khi mở lượt. Nhờ cách chia này, phần cần CPU của máy tại chỗ tách khỏi phần phải chạy liên tục trên máy đám mây.

**Tổ chức mã.** Mỗi service nằm trong `apps/api/src/services/<service>/`, có module gốc và điểm khởi chạy riêng; mã dùng
chung nằm trong `apps/api/src/libs/`. Một service chỉ được import thư mục của mình và `libs`; quy tắc này được kiểm tra bằng
ESLint và bằng một test duyệt các import. Mỗi service được build thành một image riêng (khoảng 185 MB) chỉ chứa mã của nó,
và CI kiểm tra điều này (Bảng 5.3).

**Giao tiếp giữa các service** dùng cả hai dạng ở mục 2.2.1, tóm tắt trong Bảng 4.9.

**Bảng 4.9. Giao tiếp giữa các service**

| Dạng                | Bên gọi hoặc gửi                                    | Bên nhận                       | Nội dung                                                                                  |
| ------------------- | --------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------- |
| REST đồng bộ        | workspace, billing, conference, realtime-translate | identity                       | Khoá công khai để kiểm tra chữ ký token; thông tin người dùng                                 |
| REST đồng bộ        | realtime-translate, conference, workspace           | billing                        | Giữ chỗ, trừ và quyết toán credit cho lượt dịch và biên bản                               |
| Redis stream        | workspace, conference, realtime-translate           | billing                        | `llm-call.recorded`: bản ghi mỗi lần gọi mô hình ngôn ngữ lớn (mô hình, độ trễ, số token) |
| Redis stream        | identity                                            | realtime-translate, conference | `user.sessions.revoke`: đóng các socket mở trước thời điểm thu hồi phiên                   |

Lời gọi REST dùng cho việc mà bên gọi phải chờ. REST được chọn thay cho gRPC hay NATS vì chỉ có khoảng mười lời gọi nội bộ
với lưu lượng thấp, và một lượt dịch chỉ giữ chỗ rồi quyết toán credit, không gọi service khác theo từng khung âm thanh. Hai
sự kiện trong Bảng 4.9 đi qua Redis stream vì không được làm chậm lượt dịch và có thể đến muộn; bên gửi đặt sẵn mã bản ghi
nên một sự kiện bị giao lại không tạo bản ghi trùng. Lời gọi tới identity có thời hạn 1,5 giây và được thử lại một lần; nếu
vẫn không có trả lời, yêu cầu được trả 503 thay vì bị coi là đăng nhập sai.

**Ảnh hưởng khi sự cố.** Với bản nguyên khối, máy chủ hỏng là ngừng toàn bộ.
Bảng 4.10 cho thấy ảnh hưởng của từng loại sự cố sau khi tách.

**Bảng 4.10. Ảnh hưởng khi một phần của hệ thống gặp sự cố**

| Thành phần gặp sự cố         | Người dùng thấy                                                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Máy tại chỗ                  | `/ws/translate` bị từ chối (503); đăng nhập, lịch sử, thuật ngữ, nhóm và web vẫn chạy; họp video vẫn có hình và tiếng nhưng không có bản dịch          |
| Mạng Tailscale giữa hai máy  | Không mở được lượt dịch mới; lượt đang chạy dừng sau lần giữ chỗ credit kế tiếp; lệnh thu hồi phiên tới máy tại chỗ muộn; chức năng trên máy đám mây vẫn chạy |
| Máy đám mây                  | Ngừng toàn hệ thống, vì máy này giữ cơ sở dữ liệu, cổng vào từ Internet và phần điều khiển của cụm K3s                                                |
| identity không trả lời       | Các yêu cầu cần xác thực nhận 503 cho tới khi identity hoạt động lại                                                                                  |

Hai trường hợp đầu đã được diễn tập trước khi chuyển sang kiến trúc mới (mục 5.4.5). Cái giá của kiến trúc này là chức năng
dịch phụ thuộc cả hai nơi chạy, mỗi socket dịch thêm khoảng 35 ms đường mạng, và việc vận hành gồm một cụm K3s, tám bản phát
hành Helm và bốn chuỗi migration thay cho một ứng dụng.

### 4.4.4. Tích hợp giải pháp AI vào kiến trúc

Các mô hình và kỹ thuật chọn ở Chương 3 (Bảng 3.14) được đặt vào kiến trúc theo ba quy tắc: mô hình tiếng nói chạy
trong hai sidecar Python trên máy tại chỗ, cạnh service realtime-translate; mô hình ngôn ngữ lớn được gọi qua API của
nhà cung cấp; và mọi mô hình đều nằm sau một giao diện provider trong package `ai-providers` (nguyên tắc 1, mục 4.4.2).
Bảng 4.11 cho biết mỗi thành phần AI chạy ở đâu và được service nào gọi.

**Bảng 4.11. Vị trí các thành phần AI trong kiến trúc**

| Thành phần                     | Mô hình                                                           | Nơi chạy                              | Service gọi (giao diện)                                                        |
| ------------------------------ | ----------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------ |
| Nhận dạng tiếng nói            | Zipformer-30M và ZipFormer-150M (vi; bản 150M chỉ cho dòng hiển thị), Parakeet-TDT-0.6B-v2 (en), Paraformer-zh (zh) | Sidecar `local-stt` (cổng 8002)       | realtime-translate (`SttProvider`)                                             |
| Nhận diện ngôn ngữ             | Whisper base                                                      | Sidecar `local-stt`                   | realtime-translate (`SttProvider`)                                             |
| Nhận diện người nói            | CAM++                                                             | Sidecar `local-stt`                   | realtime-translate (`SpeakerEmbeddingProvider`)                                |
| Dấu câu và viết hoa            | Dewpoint (vi), CT-Transformer (zh)                                | Sidecar `local-stt`                   | realtime-translate (`DisplayRestorer`)                                         |
| Chữ số (ITN)                   | Luật tất định                                                     | Trong tiến trình realtime-translate   | —                                                                              |
| Sửa dòng hiển thị tiếng Việt   | LLM trên cùng dịch vụ với bước dịch nháp: chọn giữa hai bản nghe, sửa từ đồng âm và từ mượn | Đám mây | realtime-translate (`TranslationProvider`) |
| Tổng hợp tiếng nói             | VieNeu v3 Turbo (vi), Kokoro-82M (en, zh)                         | Sidecar `local-tts` (cổng 8003)       | realtime-translate (`TtsProvider`)                                             |
| Dịch nháp, hậu biên tập        | DeepSeek V4 Flash, GPT-5.6 Sol qua Command Code; dự phòng DeepSeek | Đám mây                               | realtime-translate (`TranslationProvider`); conference khi dịch tin nhắn chat |
| Tóm tắt biên bản               | Gemini 3.7 Flash qua Command Code; dự phòng Gemini                | Đám mây                               | workspace, conference (`SummarizationProvider`)                                |

**Đường đi của một lượt nói.** Package `realtime-client`, dùng chung cho web, tiện ích và ứng dụng di động, thu âm, chạy
cổng lời nói và phân lượt ngay trên client, nên chỉ khung âm thanh có tiếng nói mới được gửi qua `/ws/translate`.
Service realtime-translate điều phối các thành phần ở Bảng 4.11. Trong lúc người dùng nói, cứ 300 ms service gửi đoạn âm
thanh gần nhất tới `local-stt` để lấy văn bản tạm và dịch phần đã ổn định. Khi chốt lượt mà không dùng lại được bản suy
đoán, sidecar xác định ngôn ngữ rồi nhận dạng bằng mô hình của ngôn ngữ đó; đặc trưng giọng nói được lấy riêng và gửi
cho client để gán người nói. Sau đó bước dịch nháp chạy song song với các bước của dòng hiển thị: khôi phục dấu câu, sửa
từ nghe nhầm (tiếng Việt) và ITN. Bản dịch được gửi sang `local-tts`, và các khung âm thanh trả về được chuyển tiếp cho
client ngay khi có; hậu biên tập chạy nền sau đó và chỉ thay dòng chữ.

**Kiểm soát tài nguyên.** Phần tiếng nói chạy trên một máy không có GPU, nên realtime-translate đặt trần lượt đồng thời
(6 lượt trên máy chủ, 3 lượt mỗi kết nối hoặc mỗi tài khoản, các nhánh họp dùng tối đa 4 lượt) trước khi gọi sidecar,
và hai sidecar được cấp phần CPU cố định (mục 5.1.3).

**Xử lý khi một thành phần AI lỗi.** Mỗi thành phần có cách lùi riêng để lỗi ở một khâu không làm mất lượt: dịch nháp
chạm hạn mức thì chuyển sang mô hình dự phòng; hậu biên tập thất bại thì giữ bản nháp; khôi phục dấu câu lỗi hoặc quá
hạn thì chỉ hiển thị văn bản đã đổi chữ số; bộ tổng hợp tiếng Việt bận quá 15 giây thì lượt có chữ nhưng không đọc.

**Trong họp video**, giải pháp AI được dùng lại mà không thêm thành phần mới.

![Hình 4.11. Luồng media và dịch trong họp video](hinh/hinh-2-6-luong-hop-video.png)

Như Hình 4.11, service conference giữ khoá bí mật của Cloudflare và điều khiển SFU qua HTTPS; client nói chuyện với service
conference qua `/ws/conference` và với SFU qua WebRTC. Việc dịch không đi qua SFU: client của người nói mở một "nhánh dịch" tới service realtime-translate qua chính luồng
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
- **Tầng điều phối:** `TranslationSessionService` điều phối các lượt; `SessionRegistry` giữ các `TurnSession` theo từng
  kết nối và đếm số lượt cho các trần đồng thời; `TranslationMeter` giữ chỗ và trừ credit qua service billing;
  `TurnPolisher` chạy hậu biên tập sau khi lượt đã chốt.
- **Tầng mô hình:** `PipelineTranslatorService` chỉ làm việc với các interface `SttProvider`, `TranslationProvider`,
  `TtsProvider` và `TranslationPolisher` của gói `ai-providers`. `AiProvidersFactory` chọn cài đặt theo cấu hình; riêng
  `FailoverTranslationProvider` gọi mô hình chính trước và chuyển sang mô hình dự phòng khi mô hình chính lỗi.

Vì luồng dịch chỉ phụ thuộc vào interface (nguyên lý đảo ngược phụ thuộc), muốn đổi mô hình chỉ cần thêm một cài đặt
mới, không phải sửa luồng dịch. Dịch máy đã chuyển từ Gemini sang DeepSeek, và nhận dạng tiếng Anh từ Moonshine sang Parakeet,
mà các client không phải thay đổi.

### 4.5.2. Thiết kế cơ sở dữ liệu

Cơ sở dữ liệu PostgreSQL gồm 27 bảng, chia thành bảy nhóm (Bảng 4.12). Hình 4.13–4.15 thể hiện các bảng nghiệp vụ chính
cùng kiểu dữ liệu và khoá; các thuộc tính phụ không được vẽ. Hai quyết định thiết kế cần giải thích:

- **Mỗi service một schema, không có khoá ngoại xuyên schema.** 27 bảng nằm trong bốn schema (identity 2, workspace
  11, billing 8, conference 6); mỗi schema có một vai trò đăng nhập riêng, chỉ đọc được bảng của mình. Vì `User` ở schema
  identity, các cột như `ownerId` là cột thường, vẽ bằng nét đứt để phân biệt với khoá ngoại thật. Mọi truy vấn lịch sử lọc
  theo `ownerId` lấy từ token đã xác thực, nên không đọc được dữ liệu của người khác. Cái giá là cơ sở dữ liệu không tự xoá
  dữ liệu theo tài khoản; việc đó thuộc tầng ứng dụng, và hệ thống hiện chưa có chức năng xoá tài khoản.
- **Bản dịch của một lượt lưu dạng JSON** (`ConversationTurn.translations`, mã ngôn ngữ → bản dịch), vì số ngôn ngữ
  đích thay đổi theo lượt, bản dịch luôn được đọc cùng lượt và không truy vấn nào lọc theo nội dung của nó. Tìm kiếm
  đi qua cột `searchText` (văn bản gốc và mọi bản dịch đã bỏ dấu, đánh chỉ mục trigram).

![Hình 4.13. Lược đồ dữ liệu: tài khoản và hội thoại](hinh/hinh-2-11-erd-hoi-thoai.png)

Trong Hình 4.13, `passwordHash` rỗng với tài khoản chỉ dùng Google; `clientId` do client sinh để lưu lặp không tạo bản
trùng; `displayText` là văn bản nguồn đã thêm dấu câu và chữ số.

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

![Hình 4.14. Lược đồ dữ liệu: ngữ cảnh dịch, thuật ngữ và nhóm](hinh/hinh-2-12-erd-ngu-canh-nhom.png "cao 12 cm")

![Hình 4.15. Lược đồ dữ liệu: họp video](hinh/hinh-2-13-erd-hop-video.png "cao 14 cm")

Credit dùng mô hình sổ cái: mỗi thay đổi số dư là một bút toán `CreditEntry` có khoá chống trùng (`idempotencyKey`).
Khi một kết nối dịch bắt đầu, hệ thống giữ chỗ một lượng credit (`CreditLease`), trừ dần theo số giây được chấp nhận
nhân hệ số của lượt, và trả lại phần chưa dùng khi kết thúc. Luồng thanh toán đã xây dựng đầy đủ nhưng chỉ mở cho các tài
khoản trong một danh sách cho phép, vì giấy phép của mô hình nhận dạng tiếng Việt chỉ cho phép dùng phi thương mại (mục
3.2.1).

### 4.5.3. Thiết kế giao diện lập trình

Bảng 4.13 liệt kê các nhóm endpoint REST chính cùng quyền truy cập của từng nhóm.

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

Bộ bảo vệ JWT áp dụng toàn cục, và route chỉ mở cho người chưa đăng nhập khi được đánh dấu công khai. Danh tính người gọi
luôn lấy từ token, không bao giờ từ tham số đường dẫn hay thân yêu cầu.

Bảng 4.14 liệt kê các sự kiện WebSocket chính trên hai kênh `/ws/translate` và `/ws/conference`.

**Bảng 4.14. Sự kiện WebSocket chính**

| Kênh             | Chiều           | Sự kiện và ý nghĩa                                                                                                                                                                                                                                                                                       |
| ---------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/ws/translate`  | Client → Server | `client.session.start` (mở lượt: cặp ngôn ngữ, chế độ, giọng); `client.audio.frame` (khung PCM16 có số thứ tự); `client.turn.speculate` (im lặng ngắn, dịch suy đoán); `client.session.end` (đóng lượt)                                                                                           |
|                  | Server → Client | `server.session.ready` (mã lượt, chế độ thực tế); `server.transcript.partial` / `.delta` / `.final` (văn bản tạm, phần mới, văn bản cuối kèm trường `display` đã thêm dấu câu và chữ số); `server.translation.delta` / `.partial` / `.polished` (bản dịch từng phần, tạm, sau hậu biên tập); `server.audio.frame`; `server.session.ended` (kèm lý do); `server.language.mismatch` (gợi ý cặp ngôn ngữ bị đảo); `server.error` (mã ổn định) |
| `/ws/conference` | Client → Server | `conference.join` / `.leave`; `conference.media.publish` / `.subscribe` / `.renegotiate` (đàm phán WebRTC qua service conference); `conference.participant.mute` / `.video`; `conference.chat`; `conference.translation.broadcast` (phụ đề, bản dịch, giọng đọc bản dịch của nhánh dịch)                                  |
|                  | Server → Client | `conference.media.published` (track mới lên SFU); `conference.peer.joined` / `.peer.left`; `conference.participant.state`; `conference.chat.message` (đã dịch cho người nhận); `conference.translation.subtitle` / `.revised` / `.audio` (chỉ gửi cho người nghe đúng ngôn ngữ); `conference.ended`   |

Trong Bảng 4.14, nội dung gửi vào `/ws/conference` được tin nhưng danh tính thì không: API ghi đè mọi trường định danh
người nói bằng giá trị của chính socket đã gửi, nên không thể mạo danh người khác. Mọi mã lỗi của `server.error` được
liệt kê trong `@chatofy/types`; mỗi client tự diễn đạt lỗi bằng ngôn ngữ giao diện của người dùng.

### 4.5.4. Thiết kế bảo mật

Các biện pháp bảo mật của hệ thống gồm:

- **Mật khẩu** băm bằng Argon2. Đăng ký không tạo tài khoản ngay: dữ liệu được đóng gói vào một token ký có hạn 24 giờ
  gửi qua email, và endpoint trả cùng phản hồi 202 cho mọi email nên không dò được email đã đăng ký.
- **Token truy cập** là JWT ký EdDSA (Ed25519), hiệu lực 15 phút. Chỉ identity giữ khoá riêng; các service khác kiểm tra
  chữ ký bằng khoá công khai. **Refresh token** 256 bit, chỉ lưu băm SHA-256 trong Redis, đổi sau mỗi lần làm mới và hết
  hạn tuyệt đối sau 30 ngày; khi một token cũ được gửi lại sau khi thế hệ sau của nó đã được dùng, cả họ bị thu hồi
  (Hình 4.8).
- **Tiện ích Chrome đăng nhập qua web theo PKCE (_Proof Key for Code Exchange_, S256)**, không bao giờ nhận mật khẩu.
  Tiện ích giữ một chuỗi bí mật và chỉ gửi giá trị băm sang web; web đã đăng nhập xin API một mã dùng một lần sống 60
  giây và chuyển cho tiện ích. Thiếu chuỗi bí mật thì mã vô dụng; tiện ích nhận họ refresh token riêng.
- **WebSocket** xác thực ngay khi bắt tay HTTP (`verifyClient`), từ chối 401 trước khi socket được tạo; token đi trong
  header `Sec-WebSocket-Protocol` thay vì trên URL nên không lọt vào nhật ký truy cập.
- **Giới hạn tần suất** theo IP: đăng ký 5, quên mật khẩu 3, đăng nhập và đặt lại mật khẩu 10 yêu cầu mỗi phút.
- **Phân quyền theo tài nguyên:** dữ liệu cá nhân lọc theo chủ sở hữu lấy từ token; tài nguyên nhóm kiểm tra vai trò như
  mục 4.2.4. Người ngoài nhóm nhận 404 trên mọi route của nhóm, thành viên thiếu quyền nhận 403.
- **API nội bộ giữa các service:** mỗi bên gọi có token riêng và chỉ gọi được các route được phép; mạng giữa các pod
  chặn mặc định, chỉ mở theo từng cặp gọi.
- **Lời nhắc dịch** đặt lời người dùng trong khối dữ liệu riêng để chống chèn lệnh (mục 3.3.4); **khoá dịch vụ** chỉ nằm
  ở API.
- **Webhook thanh toán** kiểm tra chữ ký trên dữ liệu thô; bản ghi chống trùng và khoản cộng credit nằm trong cùng một
  giao dịch.
- **Bản ghi âm** chỉ nghe lại được qua route có xác thực của chủ hội thoại, nhưng tệp nằm trong bucket R2 đọc công khai
  và chỉ được bảo vệ bằng khoá đối tượng 64 bit ngẫu nhiên. Đây là đánh đổi có chủ ý; trước khi ra công chúng, bản ghi
  âm cần chuyển sang bucket riêng tư.

### 4.5.5. Truy vết yêu cầu

Bảng 4.15 nối mỗi yêu cầu chức năng ở Bảng 4.2 với use case, kịch bản và phần thiết kế đáp ứng nó.

**Bảng 4.15. Ma trận truy vết yêu cầu chức năng**

| Mã | Use case (hình) | Kịch bản | Service (module) |
| --- | --- | --- | --- |
| F01 | Đăng ký / Đăng nhập (4.1) | 4.7 | identity (`auth`) |
| F02, F03 | Quản lý tài khoản (4.1) | — | identity (`auth`, `users`, `preferences`) |
| F04, F05 | Dịch một chiều, Dịch hai chiều (4.2) | 4.4 | realtime-translate, billing |
| F06 | Đọc bản dịch (4.2) | 4.4 | realtime-translate |
| F07 | Lưu hội thoại (4.2) | 4.4 | workspace (`conversations`) |
| F08 | Sinh biên bản (4.2) | — | workspace (`minutes`) |
| F09, F10 | Quản lý ngữ cảnh dịch và thuật ngữ (4.1); Áp dụng ngữ cảnh dịch (4.2) | — | workspace (`translation-contexts`, `glossaries`) |
| F11 | Tạo phòng họp (4.3) | — | conference |
| F12 | Tham gia phòng họp (4.3) | 4.5 | conference |
| F13, F14 | Nhận phụ đề, giọng đọc bản dịch; Chat có dịch (4.3) | 4.5 | conference |
| F15 | Kết thúc họp, xem biên bản (4.3) | — | conference |
| F16 | Quản lý nhóm (4.4) | 4.7 | workspace (`teams`) |
| F17 | Dùng thư viện nhóm (4.4) | — | workspace (`teams`, `translation-contexts`, `glossaries`) |
| F18 | Mua credit (4.1) | 4.7 | billing (`credits`) |
| F19 | Dịch cuộc gọi qua tiện ích (4.1) | 4.6 | identity, realtime-translate |

Cột "Kịch bản" ghi số bảng kịch bản; các yêu cầu không có kịch bản riêng là thao tác tạo, đọc, sửa, xoá đơn giản, đã được mô
tả qua endpoint ở Bảng 4.13 và 4.14.

## 4.6. Kết luận chương

Chương 4 đã phân tích và thiết kế hệ thống theo phương pháp hướng đối tượng: từ 8 tác nhân, 19 yêu cầu chức năng và 10 nhóm
yêu cầu phi chức năng tới các biểu đồ use case, lớp, tuần tự và trạng thái. Kiến trúc chia API thành năm service theo dữ liệu
sở hữu, chạy trên cụm K3s ở hai nơi, và tích hợp giải pháp AI của Chương 3 qua các giao diện provider. Thiết kế chi tiết gồm
biểu đồ lớp của luồng dịch, cơ sở dữ liệu 27 bảng trong bốn schema, các nhóm endpoint REST, hai kênh WebSocket và các biện
pháp bảo mật. Chương 5 trình bày việc cài đặt, triển khai và kiểm thử hệ thống theo thiết kế này.

# CHƯƠNG 5. CÀI ĐẶT VÀ KIỂM THỬ

<!--
Ghi chú biên soạn (xoá khi chuyển sang Word):
- Số liệu kiểm thử lấy từ lần chạy CI 46696674932 trên main (commit df603891, 01/12/2026).
- Nguồn: README.md, apps/mobile/README.md, docs/deployment-guide.md, .github/workflows/ci.yml, deploy-k8s.yml,
  extension-release.yml, docs/development-journey.md.
- [ẢNH 4.x] là chỗ cần chèn ảnh chụp màn hình; xem danh sách ở cuối file.
-->

Chương này trình bày việc cài đặt hệ thống đã thiết kế ở Chương 4: môi trường phát triển và triển khai, quy trình tích
hợp và triển khai liên tục, giao diện của các chức năng chính, và kết quả kiểm thử hệ thống.

## 5.1. Môi trường phát triển, cài đặt và triển khai

### 5.1.1. Môi trường phát triển

Mã nguồn là một monorepo trên GitHub. Mọi thành phần không phải ứng dụng Node (PostgreSQL, Redis, hai sidecar tiếng
nói) chạy trong Docker, và toàn bộ cấu hình nằm trong một tệp `.env` ở thư mục gốc. Bảng 5.1 liệt kê các thành phần
của môi trường phát triển.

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

Môi trường phát triển được dựng bằng các bước: `pnpm install`; `pnpm --filter api prisma:generate` (sinh bốn Prisma
client); tạo `.env` từ `.env.example` và đặt các khoá bắt buộc; `docker compose up -d --wait postgres redis`;
`pnpm --filter api prisma:migrate` (áp dụng bốn chuỗi migration); và `pnpm dev`. Khi phát triển, năm service chạy chung một
tiến trình, và liên kết xác thực email được in ra console nên không cần SMTP. Ứng dụng di động chạy bằng
`pnpm --filter mobile start` trên một bản build phát triển đã cài sẵn.

### 5.1.3. Môi trường triển khai

Hệ thống tự triển khai (_self-hosted_). Trước ngày 01/12/2026, toàn bộ API chạy như một ứng dụng nguyên khối trên một
máy bằng Docker Compose. Từ ngày đó, production chạy trên một cụm K3s gồm hai node nối với nhau qua Tailscale
(Bảng 5.2); lần chuyển đổi mất khoảng 12 phút ngừng dịch vụ. Mỗi service là một bản phát hành Helm riêng, image được ghim
theo commit, và mạng giữa các pod chặn mặc định, chỉ mở cho đúng cặp gọi. Mật khẩu và khoá nằm trong Secret của
Kubernetes, tạo từ tệp ngoài kho mã (mẫu ở Phụ lục 2). Truy cập từ Internet đi qua Cloudflare
Tunnel tới Traefik trên máy đám mây, nên không máy nào mở cổng ra ngoài.

**Bảng 5.2. Hai node của cụm K3s**

| Thành phần          | Máy đám mây                                                                         | Máy tại chỗ                                                     |
| ------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Phần cứng           | OCI A1 (arm64), 4 OCPU, 24 GB RAM, Singapore                                        | Intel Core i7-11700K (amd64), 32 GB RAM                         |
| Pod                 | identity, workspace, billing, conference, web, PostgreSQL 16, Redis 8, cloudflared | realtime-translate, local-stt, local-tts                        |
| Bộ nhớ đo 01/12     | Cả node dùng 2,8 GiB                                                                | local-stt 3,4 GiB, local-tts 1,9 GiB, realtime-translate 92 MiB |

Hai sidecar tiếng nói được cấp cố định 8,25 CPU logic (STT) và 6 CPU logic (TTS), với giới hạn bộ nhớ lần lượt 5 GiB và 4
GiB; cùng phần dành cho hệ điều hành, K3s và realtime-translate, chúng dùng hết 16 luồng của i7-11700K. Trọng số mô hình được
gắn vào pod ở chế độ chỉ đọc. Máy tại chỗ được gắn taint `site=onprem:NoSchedule` nên chỉ nhận các pod của đường tiếng nói;
mọi pod khác chạy trên máy đám mây và đều có giới hạn bộ nhớ, tổng cộng khoảng 4 GiB.

## 5.2. Tích hợp và triển khai liên tục

### 5.2.1. Quy trình tích hợp liên tục

Mỗi lần đẩy mã hoặc tạo pull request, GitHub Actions chạy workflow CI và chỉ chạy các job liên quan tới phần thay đổi.
Bảng 5.3 liệt kê các job. Hai workflow khác build image cho từng service (amd64 và arm64) và kiểm tra các Helm chart.
Ngoài CI, husky, commitlint và lint-staged kiểm tra thông điệp commit và định dạng mã.

**Bảng 5.3. Các job của workflow CI**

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
04/12/2026, trừ Hình 5.8; mã cuộc họp đã được làm mờ.

### 5.3.1. Trang giới thiệu, đăng ký và đăng nhập

![Hình 5.1. Trang giới thiệu](anh/anh-4-1-trang-gioi-thieu-cat.png) ![Hình 5.2. Trang đăng nhập](anh/anh-4-2-dang-nhap-cat.png)

Trang giới thiệu (Hình 5.1) trình bày sản phẩm, ba tình huống sử dụng và bảng giá. Trên trang đăng nhập (Hình 5.2), người
dùng đăng nhập bằng email và mật khẩu hoặc tài khoản Google.

### 5.3.2. Dịch hội thoại

![Hình 5.3. Trang dịch hai chiều trong lúc dịch](anh/anh-4-4-dich-hai-chieu.png)

Hình 5.3 là trang dịch hai chiều, chụp trong lần đo hội thoại 10 phút (mục 5.4.5); đầu vào là giọng tổng hợp tiếng Anh qua
micro giả, còn văn bản, bản dịch và nhãn ngôn ngữ là đầu ra thật của hệ thống. Trang dịch một chiều có cùng bố cục, với một
hướng dịch cố định. Màn hình gồm hai tấm, văn bản nguồn và bản dịch; chữ tạm chuyển dần thành chữ chính thức khi lượt kết
thúc. Thanh dưới có trạng thái nghe, nút bắt đầu, ô chọn ngữ cảnh AI (đã đổi vị trí từ ngày 07/12/2026, sau khi chụp ảnh) và
các nút toàn màn hình, phụ đề, hiển thị.

### 5.3.3. Lịch sử hội thoại, thuật ngữ và ngữ cảnh dịch

![Hình 5.4. Biên bản của một hội thoại](anh/anh-4-6-chi-tiet-hoi-thoai-cat.png) ![Hình 5.5. Trang bảng thuật ngữ](anh/anh-4-7-thuat-ngu-cat.png)

Trang lịch sử tìm kiếm không phân biệt dấu: ví dụ, từ khoá "ha noi" tìm ra cụm "ga tàu Hà Nội". Trang chi tiết có thẻ Bản
chép lời và thẻ Biên bản (Hình 5.4: tóm tắt, ý chính, quyết định, việc cần làm), cùng thanh nghe lại bản ghi âm. Mỗi bảng
thuật ngữ (Hình 5.5) có ngôn ngữ nguồn, công tắc "Dùng khi dịch" và danh sách mục thuật ngữ; khi bật, các mục được đưa vào
lời nhắc dịch để tên riêng và thuật ngữ được dịch nhất quán.

### 5.3.4. Họp video

![Hình 5.6. Phòng họp](anh/anh-4-9-phong-hop.png)

![Hình 5.7. Màn hình kết thúc cuộc họp kèm biên bản](anh/anh-4-10-ket-thuc-hop-cat.png "cao 9 cm")

Sảnh chờ cho xem trước camera và chọn tên hiển thị, ngôn ngữ nói, micro, camera và giọng đọc bản dịch. Trong phòng họp (Hình
5.6), mỗi người thấy phụ đề bằng ngôn ngữ của mình, và khung tin nhắn dịch tin nhắn sang ngôn ngữ của người đọc; thanh trên
có mã QR và nút sao chép liên kết mời, thanh dưới có nút micro, camera, menu âm thanh, phụ đề và nút Rời họp. Người bấm Rời
họp được chuyển tới màn hình kết thúc (Hình 5.7) với thời lượng, người tham gia và biên bản cuộc họp (nội dung trong hình là
của một cuộc họp thử). Chủ phòng kết thúc phòng qua API `DELETE /conference/:id`; web và ứng dụng di động hiện chưa có nút
gọi API đó.

### 5.3.5. Tiện ích Chrome

![Hình 5.8. Khung dịch của tiện ích bản 0.7.1, dựng bằng bộ test e2e với dữ liệu mẫu](anh/anh-4-11-tien-ich-meet.png "cao 8 cm")

Hình 5.8 do bộ test e2e của tiện ích chụp trên một trang giả lập địa chỉ Google Meet với ba lượt hội thoại mẫu. Tiện ích thu
âm thanh của tab cuộc gọi; khung dịch nổi trên trang kéo được, đổi được cỡ, thu gọn được, và chứa menu cặp ngôn ngữ, giọng
đọc, công tắc dịch lời của chính người dùng và nút Dừng. Nếu ba lượt liên tiếp được nhận diện là ngôn ngữ đích, khung dịch đề
nghị đổi cặp ngôn ngữ. Tiện ích không có ô nhập mật khẩu mà đăng nhập qua web bằng mã dùng một lần (mục 4.5.4). Tiện ích phát
hành ở trang `/extension` dưới dạng tệp zip cài ở chế độ nhà phát triển, vì chưa có trên Chrome Web Store.

<!-- TODO nhóm (tuỳ chọn): thay Hình 5.8 bằng ảnh khung dịch trên một cuộc gọi Google Meet thật (làm mờ mã cuộc họp),
ghi đè anh/anh-4-11-tien-ich-meet.png và bỏ câu giải thích về dữ liệu mẫu ở trên. -->

### 5.3.6. Cài đặt và credit

![Hình 5.9. Hộp thoại cài đặt, mục Chung](anh/anh-4-12-cai-dat-cat.png) ![Hình 5.10. Hộp thoại cài đặt, mục Điểm và gói](anh/anh-4-13-credit-cat.png)

Cài đặt là một hộp thoại chia ba nhóm: cá nhân, không gian làm việc và tài khoản; giao diện tiếng Việt gọi credit là "điểm".
Mục Chung (Hình 5.9) chọn chế độ màu và ngôn ngữ giao diện; các tuỳ chọn được đồng bộ trên mọi thiết bị của người dùng. Mục
Điểm và gói (Hình 5.10) hiện số điểm còn lại cùng hai gói: Miễn phí với 120 điểm mỗi tháng, và Pro với 600 điểm mỗi chu kỳ,
giá 9,99 US$ mỗi tháng qua thẻ hoặc 249.000 đ cho 30 ngày qua VietQR.

### 5.3.7. Ứng dụng di động

![Hình 5.11. Trang chủ của ứng dụng di động](anh/anh-4-14-di-dong-trang-chu.png) ![Hình 5.12. Dịch hai chiều trên ứng dụng di động](anh/anh-4-15-di-dong-dich.png) ![Hình 5.13. Thư viện: lịch sử hội thoại theo ngày](anh/anh-4-16-di-dong-thu-vien.png) ![Hình 5.14. Phòng họp trên ứng dụng di động](anh/anh-4-17-di-dong-phong-hop.png)

Hình 5.11–5.14 được chụp trên iPhone bằng bản build phát triển, trước đợt đồng bộ giao diện ứng dụng di động với web ngày
05/12/2026. Ứng dụng viết bằng Expo, dùng lại các package chung với web và nói cùng giao thức `/ws/translate`,
`/ws/conference`, nên dịch và họp trên điện thoại đi qua đúng luồng xử lý của Chương 3. Ứng dụng có năm thẻ: Trang chủ (lối
vào các chức năng và hội thoại gần nhất), Dịch (một chiều và hai chiều), Cuộc họp (vào phòng bằng mã, liên kết hoặc quét mã
QR), Thư viện (lịch sử, nghe lại, xuất bản chép lời, bảng thuật ngữ) và Thêm (cài đặt, nhóm, tài khoản, credit).

<!-- TODO nhóm (ghi 06/12/2026): chụp lại Hình 5.12–5.14 trên bản build sau đợt đồng bộ giao diện 05/12/2026 (màn dịch,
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

**Bảng 5.4. Kết quả kiểm thử trên CI (01/12/2026, nhánh `main`)**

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

Bảng 5.4 tổng hợp số test của từng bộ trong lần chạy CI 46696674932 trên GitHub Actions ngày 01/12/2026. Cả 14 job của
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
gọi tới identity đã được sửa để thử lại một lần (mục 4.4.3).

### 5.4.6. Đối chiếu tiêu chí thành công và yêu cầu phi chức năng

Bảng 5.5 đối chiếu từng yêu cầu phi chức năng ở Bảng 4.3, cùng tiêu chí thử nghiệm người dùng ở mục 1.3.2, với bằng
chứng hiện có; một yêu cầu chỉ được đánh giá "Đạt" khi có phép đo hoặc test kiểm chứng trực tiếp.

**Bảng 5.5. Đối chiếu kết quả với tiêu chí thành công và yêu cầu phi chức năng**

| Yêu cầu                                         | Bằng chứng                                                                                                                                                                                                                                      | Đánh giá                                    |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Độ trễ tới âm thanh dịch đầu tiên dưới 2 s      | Giọng tổng hợp, một máy: 907 ms p50, 1.582 ms p95. Giọng thật, 01/12/2026: khoảng 2,9–3,0 s p50 và 4,9–5,8 s p95 tính từ lúc người nói dừng (đo được 2,4–2,5 s và 4,4–5,3 s từ lệnh chốt lượt; mục 3.4.4). Họp video trên production, giọng thật: 2,1–2,2 s p50 từ lúc đóng lượt khi nói lần lượt, 3,7–4,6 s khi hai người cùng nói. Gần như chỉ đo chiều Việt → Anh; cặp có tiếng Trung chưa đo | Đạt với giọng tổng hợp; chưa đạt trên production |
| Văn bản tạm cập nhật mỗi 300 ms                 | Production (mục 5.4.5): khoảng cách trung vị 332 ms, p95 442 ms                                                                                                                                                                                  | Đạt một phần (chậm hơn mục tiêu 32 ms)      |
| Hội thoại 10 phút không kết thúc, không mất lượt | Production, 601 s: 2 lần rớt kết nối tự nối lại, lưu đủ 103 lượt. Cắt kết nối có chủ ý (mục 5.4.4): giữ 19/19 lượt. Tiện ích và nhánh dịch trong họp chưa tự nối lại                     | Đạt trên trang dịch (một lần đo, giọng máy)                 |
| Ít nhất 70% lượt không có lỗi nghiêm trọng      | Theo giám khảo LLM, 77,8% của 162 lượt (17 bản ghi) không có lỗi nghiêm trọng, kể cả lỗi nghe; khoảng tin cậy 95% khoảng 64–89%. Việt → Anh 68,4% (52/76), Anh → Việt 90,0% (72/80) (mục 3.3.3) | Đạt một phần: ước lượng gộp vượt 70% nhưng khoảng tin cậy chứa mốc này, chiều Việt → Anh dưới mốc; chưa có người chấm |
| Tối đa 6 lượt đồng thời, vượt mức thì từ chối   | Test giới hạn lượt đồng thời đạt; khi giới hạn nhánh họp ở 4/6, `/translate` vẫn thông 4/4 lượt trong 5 lần chạy (mục 3.4.5)                   | Đạt phần giới hạn và từ chối; ảnh hưởng tới lượt đang chạy chưa đo   |
| Nhận dạng và tổng hợp tiếng nói chạy cục bộ     | Nhận dạng, nhận diện ngôn ngữ và tổng hợp tiếng nói chạy trên CPU của máy chủ; chỉ các bước xử lý văn bản bằng LLM (sửa dòng hiển thị, dịch, hậu biên tập, tóm tắt) gọi dịch vụ đám mây (Bảng 4.11)                                                                                                            | Đạt                                         |
| Bảo mật                                         | 119/119 test bảo mật chạy lại ngày 30/11/2026 (mục 5.4.5), nằm trong 8.775 test của CI. Chưa có kiểm thử xâm nhập độc lập                                                                                                                        | Đạt ở mức test tự động                      |
| Riêng tư                                        | Lịch sử và bản ghi âm chỉ đọc được qua API có xác thực, theo chủ sở hữu (test trả 404 với người khác đạt). Tệp ghi âm nằm trong bucket đọc công khai, chỉ được bảo vệ bằng khoá ngẫu nhiên 64 bit (mục 4.5.4)                                     | Đạt một phần                                |
| Thêm ngôn ngữ không sửa giao thức và luồng chung | Tiếng Trung được thêm ngày 13/10/2026: các cặp tự suy ra từ một danh sách (mục 4.4.2), nhưng phải bổ sung xử lý chữ số, dấu câu, tách từ và ngưỡng dịch tạm riêng; tự nhận diện ngôn ngữ chưa hỗ trợ                                                                                                                                                         | Đạt một phần                             |
| Ba ngôn ngữ giao diện, ba độ rộng, tương phản AA | 90 lần tải trang công khai (ba ngôn ngữ) và 30 lần tải màn hình ứng dụng, ba độ rộng: không trang nào cuộn ngang; axe: 0 vi phạm tương phản trên 3.972 nút chữ (mục 5.4.5). Ứng dụng di động chưa đo                          | Đạt trên web                                |
| 120 credit miễn phí mỗi tháng, chặn khi hết     | Đã triển khai sổ cái credit, đo theo giây, không mở lượt mới khi dưới 1 credit                                                                                                                                                                  | Đạt                                         |
| Người dùng thử tự cài đặt và dùng không cần hỗ trợ | Chưa tổ chức thử nghiệm người dùng                                                                                                                                                                                                           | Chưa kiểm chứng                             |

## 5.5. Kết luận chương

Chương 5 đã trình bày môi trường phát triển và triển khai, quy trình CI/CD, giao diện của các chức năng chính trên web,
tiện ích Chrome và ứng dụng di động, và kết quả kiểm thử. Trong 12 yêu cầu ở Bảng 5.5, sáu yêu cầu đạt trong phạm vi đã
đo; năm yêu cầu chỉ đạt một phần hoặc chưa đạt trên production (độ trễ, nhịp cập nhật văn bản tạm, chất lượng dịch,
riêng tư của bản ghi âm, khả năng thêm ngôn ngữ); và việc thử nghiệm với người dùng chưa thực hiện.

<!--
Nguồn gốc ảnh chương 5 (số hình theo bản hiện tại, cập nhật 14/12/2026; tên tệp trong anh/ giữ số cũ):
- 5.1 (anh-4-1), 5.9 (anh-4-12): chụp lại 04/12/2026 trên production (1440×900, sáng, tiếng Việt; 5.9 chụp mục Chung
  để không lộ email; script ở bang-chung/doi-chieu-giao-dien-261203/).
- 5.6 (anh-4-9): chụp lại 03/12/2026 trên production (main df603891, 1440×900, camera giả, micro im lặng, mã cuộc họp
  làm mờ; script ở bang-chung/doi-chieu-giao-dien-261203/).
- 5.2 (anh-4-2): chụp lại 29/11/2026 trên production. 5.5 (anh-4-7), 5.10 (anh-4-13): chụp lại 30/11/2026 trên
  production khi đối chiếu giao diện.
- 5.3 (anh-4-4): production 30/11/2026, lần đo 10 phút (giọng tổng hợp tiếng Anh).
- 5.4 (anh-4-6), 5.7 (anh-4-10): production 28/11/2026 (tài khoản thử B22DCCN748); 5.7 khớp nhãn hiện tại.
- 5.8 (anh-4-11): bộ test e2e tiện ích bản 0.7.1, 03/12/2026, dữ liệu mẫu.
- 5.11–5.14 (anh-4-14 đến anh-4-17): nhóm chụp trên iPhone, 30/11 và 01/12/2026.
-->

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

# TÀI LIỆU THAM KHẢO

<!--
Ghi chú biên soạn:
- Đánh số theo thứ tự xuất hiện lần đầu trong báo cáo (chuẩn IEEE).
- Ngày truy cập các nguồn trực tuyến: 19/11/2026 (các nguồn thêm sau ghi ngày riêng).
-->

[1] Google, "Gemini Live API overview," Gemini API documentation. [Online]. Available: https://aistudio.google.com/docs/live-api (truy cập 08/12/2026).

[2] Microsoft, "Microsoft Translator multi-device conversation help and FAQs." [Online]. Available: https://www.microsoft.com/en-us/translator/help/multi-device-conversation/ (truy cập 08/12/2026).

[3] Microsoft Translator Blog, "Transitioning the Microsoft Translator web app to a simplified experience," 03/08/2022. [Online]. Available: https://www.microsoft.com/en-us/translator/blog/2022/08/03/transitioning-the-microsoft-translator-web-app-to-a-simplified-experience (truy cập 19/11/2026).

[4] Google Workspace Updates, "Real-time speech translation in Google Meet expands to 63 languages with automatic language detection," 22/10/2026. [Online]. Available: https://workspaceupdates.googleblog.com/2026/10/real-time-speech-translation-in-google-Meet-expands-to-63-languages-with-automatic-language-detection.html (truy cập 19/11/2026).

[5] Zoom, "Introducing Zoom Translated Captions," Zoom Blog, 01/02/2024. [Online]. Available: https://www.zoom.com/en/blog/translated-captions (truy cập 19/11/2026).

[6] Zoom, "Live voice translation in Zoom: just talk, we'll handle the rest," Zoom Blog, 22/07/2026. [Online]. Available: https://www.zoom.com/en/blog/voice-translation-zoom/ (truy cập 01/12/2026).

[7] Apple, "Use Live Translation with your AirPods," Apple Support. [Online]. Available: https://support.apple.com/en-us/123185 (truy cập 16/12/2026).

[8] A. Graves, S. Fernández, F. Gomez, and J. Schmidhuber, "Connectionist temporal classification: Labelling unsegmented sequence data with recurrent neural networks," in _Proc. 23rd Int. Conf. Machine Learning (ICML)_, 2006, pp. 369–376.

[9] A. Graves, "Sequence transduction with recurrent neural networks," arXiv:1211.3711, 2012.

[10] Z. Yao _et al._, "Zipformer: A faster and better encoder for automatic speech recognition," in _Proc. Int. Conf. Learning Representations (ICLR)_, 2024.

[11] D. Rekesh _et al._, "Fast Conformer with linearly scalable attention for efficient speech recognition," in _Proc. IEEE Automatic Speech Recognition and Understanding Workshop (ASRU)_, 2023.

[12] H. Xu, F. Jia, S. Majumdar, H. Huang, S. Watanabe, and B. Ginsburg, "Efficient sequence transduction by jointly predicting tokens and durations," in _Proc. Int. Conf. Machine Learning (ICML)_, 2023.

[13] A. Radford, J. W. Kim, T. Xu, G. Brockman, C. McLeavey, and I. Sutskever, "Robust speech recognition via large-scale weak supervision," in _Proc. Int. Conf. Machine Learning (ICML)_, 2023.

[14] T.-T. Le, L. T. Nguyen, and D. Q. Nguyen, "PhoWhisper: Automatic speech recognition for Vietnamese," in _Proc. ICLR 2024 Tiny Papers Track_, 2024.

[15] Z. Gao, S. Zhang, I. McLoughlin, and Z. Yan, "Paraformer: Fast and accurate parallel transformer for non-autoregressive end-to-end speech recognition," in _Proc. Interspeech_, 2022.

[16] Silero Team, "Silero VAD: pre-trained enterprise-grade voice activity detector," GitHub repository. [Online]. Available: https://github.com/snakers4/silero-vad (truy cập 19/11/2026).

[17] V. Pratap _et al._, "Scaling speech technology to 1,000+ languages," _Journal of Machine Learning Research_, vol. 25, no. 97, pp. 1–52, 2024.

[18] F. Jia, N. R. Koluguri, J. Balam, and B. Ginsburg, "A compact end-to-end model with local and global context for spoken language identification," arXiv:2210.15781, 2022.

[19] H. Wang, S. Zheng, Y. Chen, L. Cheng, and Q. Chen, "CAM++: A fast and efficient network for speaker verification using context-aware masking," in _Proc. Interspeech_, 2023.

[20] hexgrad, "Kokoro-82M," Hugging Face model card. [Online]. Available: https://huggingface.co/hexgrad/Kokoro-82M (truy cập 19/11/2026).

[21] pnnbao97, "VieNeu-TTS," GitHub repository. [Online]. Available: https://github.com/pnnbao97/VieNeu-TTS (truy cập 19/11/2026).

[22] ITU-T, "Methods for subjective determination of transmission quality," Recommendation P.800, International Telecommunication Union, 1996.

[23] K. Papineni, S. Roukos, T. Ward, and W.-J. Zhu, "BLEU: A method for automatic evaluation of machine translation," in _Proc. 40th Annu. Meeting of the Association for Computational Linguistics (ACL)_, 2002, pp. 311–318.

[24] M. Popović, "chrF: Character n-gram F-score for automatic MT evaluation," in _Proc. 10th Workshop on Statistical Machine Translation (WMT)_, 2015, pp. 392–395.

[25] R. Rei, C. Stewart, A. C. Farinha, and A. Lavie, "COMET: A neural framework for MT evaluation," in _Proc. Conf. Empirical Methods in Natural Language Processing (EMNLP)_, 2020, pp. 2685–2702.

[26] R. Rei _et al._, "CometKiwi: IST-Unbabel 2022 submission for the quality estimation shared task," in _Proc. 7th Conf. Machine Translation (WMT)_, 2022.

[27] A. Lommel, H. Uszkoreit, and A. Burchardt, "Multidimensional Quality Metrics (MQM): A framework for declaring and describing translation quality metrics," _Tradumàtica_, no. 12, pp. 455–463, 2014.

[28] L. Zheng _et al._, "Judging LLM-as-a-judge with MT-Bench and Chatbot Arena," in _Advances in Neural Information Processing Systems (NeurIPS), Datasets and Benchmarks Track_, 2023.

[29] DeepSeek, "DeepSeek API documentation." [Online]. Available: https://api-docs.deepseek.com (truy cập 19/11/2026).

[30] Command Code, "Command Code Provider API," Command Code documentation. [Online]. Available: https://commandcode.ai/docs/provider (truy cập 08/12/2026).

[31] ONNX Runtime developers, "ONNX Runtime documentation." [Online]. Available: https://onnxruntime.ai/docs/ (truy cập 14/12/2026).

[32] k2-fsa, "sherpa-onnx," GitHub repository. [Online]. Available: https://github.com/k2-fsa/sherpa-onnx (truy cập 19/11/2026).

[33] S. Ramírez, "FastAPI documentation." [Online]. Available: https://fastapi.tiangolo.com (truy cập 14/12/2026).

[34] J. Lewis and M. Fowler, "Microservices: a definition of this new architectural term," martinfowler.com, 25/03/2014. [Online]. Available: https://martinfowler.com/articles/microservices.html (truy cập 06/12/2026).

[35] S. Newman, _Building Microservices: Designing Fine-Grained Systems_, 2nd ed. Sebastopol, CA, USA: O'Reilly Media, 2021.

[36] C. Richardson, _Microservices Patterns: With Examples in Java_. Shelter Island, NY, USA: Manning, 2018.

[37] Redis, "Redis Streams," Redis documentation. [Online]. Available: https://redis.io/docs/latest/develop/data-types/streams/ (truy cập 06/12/2026).

[38] Docker Inc., "Docker documentation." [Online]. Available: https://docs.docker.com/ (truy cập 14/12/2026).

[39] The Kubernetes Authors, "Kubernetes documentation: Concepts." [Online]. Available: https://kubernetes.io/docs/concepts/ (truy cập 06/12/2026).

[40] K3s Project, "K3s: Lightweight Kubernetes," K3s documentation. [Online]. Available: https://docs.k3s.io (truy cập 06/12/2026).

[41] Helm, "Helm documentation." [Online]. Available: https://helm.sh/docs/ (truy cập 06/12/2026).

[42] J. A. Donenfeld, "WireGuard: Next generation kernel network tunnel," in _Proc. Network and Distributed System Security Symp. (NDSS)_, 2017.

[43] Tailscale, "Tailscale documentation." [Online]. Available: https://tailscale.com/kb (truy cập 14/12/2026).

[44] Cloudflare, "Cloudflare Tunnel," Cloudflare Zero Trust documentation. [Online]. Available: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/ (truy cập 14/12/2026).

[45] GitHub, "GitHub Actions documentation." [Online]. Available: https://docs.github.com/en/actions (truy cập 14/12/2026).

[46] Meta Open Source, "React documentation." [Online]. Available: https://react.dev (truy cập 14/12/2026).

[47] Vercel, "Next.js documentation." [Online]. Available: https://nextjs.org/docs (truy cập 19/11/2026).

[48] Tailwind Labs, "Tailwind CSS documentation." [Online]. Available: https://tailwindcss.com/docs (truy cập 14/12/2026).

[49] shadcn, "shadcn/ui documentation." [Online]. Available: https://ui.shadcn.com/docs (truy cập 14/12/2026).

[50] H. Alvestrand, "Overview: Real-time protocols for browser-based applications," RFC 8825, IETF, 2021.

[51] A. Keranen, C. Holmberg, and J. Rosenberg, "Interactive Connectivity Establishment (ICE): A protocol for Network Address Translator (NAT) traversal," RFC 8445, IETF, 2018.

[52] Cloudflare, "Cloudflare Realtime SFU documentation." [Online]. Available: https://developers.cloudflare.com/realtime/sfu/ (truy cập 19/11/2026).

[53] Google, "Chrome Extensions." [Online]. Available: https://developer.chrome.com/docs/extensions/ (truy cập 19/11/2026).

[54] WXT, "WXT: Next-gen web extension framework," WXT documentation. [Online]. Available: https://wxt.dev (truy cập 14/12/2026).

[55] Meta Open Source, "React Native documentation." [Online]. Available: https://reactnative.dev/docs/getting-started (truy cập 14/12/2026).

[56] Expo, "Expo documentation." [Online]. Available: https://docs.expo.dev (truy cập 30/11/2026).

[57] NestJS, "NestJS documentation." [Online]. Available: https://docs.nestjs.com (truy cập 19/11/2026).

[58] I. Fette and A. Melnikov, "The WebSocket Protocol," RFC 6455, IETF, 2011.

[59] The PostgreSQL Global Development Group, "PostgreSQL 16 documentation." [Online]. Available: https://www.postgresql.org/docs/16/ (truy cập 14/12/2026).

[60] Prisma, "Prisma ORM documentation." [Online]. Available: https://www.prisma.io/docs (truy cập 19/11/2026).

[61] Cloudflare, "Cloudflare R2 documentation." [Online]. Available: https://developers.cloudflare.com/r2/ (truy cập 14/12/2026).

[62] M. Ma _et al._, "STACL: Simultaneous translation with implicit anticipation and controllable latency using prefix-to-prefix framework," in _Proc. 57th Annu. Meeting of the Association for Computational Linguistics (ACL)_, 2019, pp. 3025–3036.

[63] N. Arivazhagan, C. Cherry, W. Macherey, and G. Foster, "Re-translation versus streaming for simultaneous translation," in _Proc. 17th Int. Conf. Spoken Language Translation (IWSLT)_, 2020, pp. 220–227.

[64] D. Macháček, R. Dabre, and O. Bojar, "Turning Whisper into real-time transcription system," in _Proc. 13th Int. Joint Conf. Natural Language Processing and 3rd Conf. Asia-Pacific Chapter of the Association for Computational Linguistics (IJCNLP-AACL): System Demonstrations_, 2023, pp. 17–24.

[65] Seamless Communication _et al._, "Seamless: Multilingual expressive and streaming speech translation," arXiv:2312.05187, 2023.

[66] T. Kocmi and C. Federmann, "GEMBA-MQM: Detecting translation quality error spans with GPT-4," in _Proc. 8th Conf. Machine Translation (WMT)_, 2023, pp. 768–775.

[67] N. Jeffries, E. King, M. Kudlur, G. Nicholson, J. Wang, and P. Warden, "Moonshine: Speech recognition for live transcription and voice commands," arXiv:2410.15608, 2024.

[68] H.-T. Luong and H.-Q. Vu, "A non-expert Kaldi recipe for Vietnamese speech recognition system," in _Proc. 3rd Int. Workshop on Worldwide Language Service Infrastructure and 2nd Workshop on Open Infrastructures and Analysis Frameworks for Human Language Technologies (WLSI/OIAF4HLT)_, 2016, pp. 51–55.

[69] V. Panayotov, G. Chen, D. Povey, and S. Khudanpur, "Librispeech: An ASR corpus based on public domain audio books," in _Proc. IEEE Int. Conf. Acoustics, Speech and Signal Processing (ICASSP)_, 2015, pp. 5206–5210.

[70] hynt, "Zipformer-30M-RNNT-6000h," Hugging Face model card. [Online]. Available: https://huggingface.co/hynt/Zipformer-30M-RNNT-6000h (truy cập 19/11/2026).

[71] stdo (Peng Cheng Laboratory), "PengChengStarling: Multilingual ASR toolkit built on icefall," Hugging Face model card. [Online]. Available: https://huggingface.co/stdo/PengChengStarling (truy cập 19/11/2026).

[72] ElevenLabs, "Speech to Text (Scribe v2)," ElevenLabs documentation. [Online]. Available: https://elevenlabs.io/docs/overview/capabilities/speech-to-text (truy cập 19/11/2026; bản Scribe v2 dùng làm tham chiếu khi đo, trang nay giới thiệu Scribe v3).

[73] zzasdf, "viet_iter3_pseudo_label," Hugging Face model card. [Online]. Available: https://huggingface.co/zzasdf/viet_iter3_pseudo_label (truy cập 16/12/2026; bản ONNX dùng khi đo: csukuangfj/sherpa-onnx-zipformer-vi-int8-2025-04-20).

[74] A. Conneau _et al._, "FLEURS: Few-shot learning evaluation of universal representations of speech," in _Proc. IEEE Spoken Language Technology Workshop (SLT)_, 2023, pp. 798–805.

[75] H. Bu, J. Du, X. Na, B. Wu, and H. Zheng, "AISHELL-1: An open-source Mandarin speech corpus and a speech recognition baseline," in _Proc. 20th Conf. Oriental Chapter of the Int. Coordinating Committee on Speech Databases and Speech I/O Systems and Assessment (O-COCOSDA)_, 2017, pp. 1–5.

[76] K. An _et al._, "FunAudioLLM: Voice understanding and generation foundation models for natural interaction between humans and LLMs," arXiv:2407.04051, 2024.

[77] valkayuh, "dewpoint," Hugging Face model card. [Online]. Available: https://huggingface.co/valkayuh/dewpoint (truy cập 19/11/2026; kho đã gỡ khỏi Hugging Face, kiểm lại ngày 08/12/2026 không mở được).

[78] Q. Chen, M. Chen, B. Li, and W. Wang, "Controllable time-delay transformer for real-time punctuation prediction and disfluency detection," in _Proc. IEEE Int. Conf. Acoustics, Speech and Signal Processing (ICASSP)_, 2020, pp. 8069–8073.

[79] hynt, "ZipFormer-150M-CR-CTC-RNNT-6000h," Hugging Face model card. [Online]. Available: https://huggingface.co/hynt/ZipFormer-150M-CR-CTC-RNNT-6000h (truy cập 16/12/2026).

[80] R. Sanabria, N. Bogoychev, N. Markl, A. Carmantini, O. Klejch, and P. Bell, "The Edinburgh International Accents of English Corpus: Towards the democratization of English ASR," in _Proc. IEEE Int. Conf. Acoustics, Speech and Signal Processing (ICASSP)_, 2023, pp. 1–5.

[81] H. Lovenia _et al._, "ASCEND: A spontaneous Chinese-English dataset for code-switching in multi-turn conversation," in _Proc. 13th Language Resources and Evaluation Conf. (LREC)_, 2022, pp. 7259–7268.

[82] K. Le-Duc, "VietMed: A dataset and benchmark for automatic speech recognition of Vietnamese in the medical domain," in _Proc. Joint Int. Conf. Computational Linguistics, Language Resources and Evaluation (LREC-COLING)_, 2024, pp. 17365–17370.

[83] T. X. Nguyen _et al._, "ViMedCSS: A Vietnamese medical code-switching speech dataset & benchmark," in _Proc. 15th Language Resources and Evaluation Conf. (LREC)_, 2026.

[84] K. J. Piczak, "ESC: Dataset for environmental sound classification," in _Proc. 23rd ACM Int. Conf. Multimedia_, 2015, pp. 1015–1018.

[85] T.-D. Thang, V.-H. Nguyen, T.-N. Do, Q.-K. Nguyen, T.-K. Phan, and D.-K. Mac, "Adapting WavLM for Vietnamese speaker diarization in real-world conversations," in _Proc. Int. Conf. Multimedia Analysis and Pattern Recognition (MAPR)_, 2025, pp. 1–6. Dữ liệu: https://huggingface.co/datasets/tuanduy1612/ViYT-Diar (truy cập 16/12/2026).

[86] Rhasspy, "Piper: A fast, local neural text to speech system," GitHub repository. [Online]. Available: https://github.com/rhasspy/piper (truy cập 19/11/2026; kho đã được lưu trữ, phát triển chuyển sang OHF-Voice/piper1-gpl).

[87] zeroweight-ai, "ZeroTTS," Hugging Face model card. [Online]. Available: https://huggingface.co/zeroweight-ai/ZeroTTS (truy cập 19/11/2026).

[88] Bộ Văn hoá, Thể thao và Du lịch, "Du lịch Việt Nam năm 2025: Dấu mốc bứt phá, khẳng định vị thế mới," 08/01/2026. [Online]. Available: https://bvhttdl.gov.vn/du-lich-viet-nam-nam-2025-dau-moc-but-pha-khang-dinh-vi-the-moi-20260108102401774.htm (truy cập 01/12/2026).

[89] EF Education First, "EF English Proficiency Index: Vietnam fact sheet," Signum International AG, 2026. [Online]. Available: https://www.ef.com/assetscdn/WIBIwq6RdJvcD9bc8RMd/cefcom-epi-site/fact-sheets/2026/ef-epi-fact-sheet-vietnam-english.pdf (truy cập 01/12/2026).

# PHỤ LỤC

<!--
Ghi chú biên soạn: hai phụ lục trích từ kho mã tại commit f1ac542f (.github/workflows/deploy-k8s.yml và
deploy/helm/chatofy-infra/secrets.example.yaml), đã lược chú thích. Chỉ ghi tên khoá, không bao giờ ghi giá trị.
-->

## Phụ lục 1. Workflow triển khai tự động lên cụm K3s

Đoạn dưới đây trích từ `.github/workflows/deploy-k8s.yml`, phần mô tả ở mục 5.2.2. Dấu `# ...` đánh dấu chỗ lược bớt.

```
on:
  workflow_run:
    workflows: [CI, Images]
    types: [completed]
    branches: [main]
jobs:
  guard:
    # ...
  deploy:
    needs: guard
    if: needs.guard.outputs.enabled == 'true'
    runs-on: [self-hosted, linux, chatofy-k8s]
    steps:
      # ...
      - name: Roll out
        if: steps.select.outputs.services != ''
        run: |
          set -euo pipefail
          # ...
          for svc in "${services[@]}"; do
            # ...
            deploy/k8s/roll-out-release.sh "$svc" "$tag" "$origin"
          done
```

## Phụ lục 2. Mẫu tệp Secret cho cụm Kubernetes

Tệp `deploy/helm/chatofy-infra/secrets.example.yaml` liệt kê tên các Secret mà phần hạ tầng cần: `postgres-superuser`,
`redis-auth`, `cloudflared-tunnel` và `pg-backup-r2`. Kho mã chỉ chứa tên khoá; giá trị thật được tạo trực tiếp trên cụm từ
tệp nằm ngoài kho mã. Một Secret có dạng:

```
apiVersion: v1
kind: Secret
metadata:
  name: pg-backup-r2
  namespace: chatofy
type: Opaque
stringData:
  R2_ACCOUNT_ID: ''
  R2_ACCESS_KEY_ID: ''
  R2_SECRET_ACCESS_KEY: ''
```
