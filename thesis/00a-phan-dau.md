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
| Nguyễn Việt Tú | - Nghiên cứu giải pháp họp video: thử nghiệm mediasoup, đo sức chứa SFU, thiết kế đường đi của âm thanh dịch<br>- Phát triển họp video trên web: phòng họp, phụ đề và giọng dịch hai chiều, chat có dịch, tham gia bằng mã QR<br>- Phát triển bảng thuật ngữ và biên bản hội thoại bằng mô hình ngôn ngữ lớn<br>- Thiết kế lại giao diện web: trang giới thiệu, dịch, họp, lịch sử, thuật ngữ<br>- Phát triển họp video và giao diện năm thẻ trên ứng dụng di động<br>- Đánh giá chất lượng: phân loại lỗi dịch, bộ chấm MOS, kiểm thử chống chèn lệnh; kiểm thử và sửa lỗi<br>- Chuẩn bị và vẽ các sơ đồ; viết phần lớn báo cáo |
| Nguyễn Mạc Quang Anh | - Thiết kế kiến trúc hệ thống, tách API thành năm service<br>- Phát triển luồng dịch thoại thời gian thực và các kỹ thuật giảm độ trễ<br>- Khảo sát, đo và chọn mô hình tiếng nói, nhận diện ngôn ngữ và người nói<br>- Phát triển API: xác thực, lịch sử, nhóm, credit và thanh toán<br>- Phát triển phần nền của web và ứng dụng di động, tiện ích Chrome<br>- Chuyển media họp video sang Cloudflare Realtime SFU; thiết lập CI/CD và cụm K3s<br>- Kiểm thử, sửa lỗi và tham gia viết báo cáo |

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
| TLS         | Transport Layer Security                                                         | Bảo mật tầng giao vận                                          |
| TTFA        | Time to First Audio                                                              | Thời gian tới âm thanh đầu tiên                                |
| TTL         | Time To Live                                                                     | Thời hạn sống của dữ liệu                                      |
| TTS         | Text-to-Speech                                                                   | Tổng hợp tiếng nói                                             |
| UDP         | User Datagram Protocol                                                           | Giao thức gói dữ liệu người dùng                               |
| UML         | Unified Modeling Language                                                        | Ngôn ngữ mô hình hoá thống nhất                                |
| URL         | Uniform Resource Locator                                                         | Địa chỉ tài nguyên thống nhất                                  |
| VAD         | Voice Activity Detection                                                         | Phát hiện hoạt động giọng nói                                  |
| VPN         | Virtual Private Network                                                          | Mạng riêng ảo                                                  |
| VPS         | Virtual Private Server                                                           | Máy chủ riêng ảo                                               |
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
