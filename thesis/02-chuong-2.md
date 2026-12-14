# CHƯƠNG 2. CƠ SỞ LÝ THUYẾT

Chương này trình bày cơ sở lý thuyết và các công nghệ dùng để xây dựng hệ thống Chatofy, chia thành bốn nhóm: công nghệ
AI cho luồng dịch thoại (nhận dạng, tổng hợp tiếng nói, nhận diện ngôn ngữ và người nói, dịch máy và thư viện suy luận),
công nghệ triển khai (kiến trúc microservice, container, Kubernetes, mạng riêng và CI/CD), công nghệ frontend (ứng
dụng web, truyền thông thời gian thực trên trình duyệt, tiện ích Chrome và ứng dụng di động) và công nghệ backend
(framework máy chủ, WebSocket, cơ sở dữ liệu, bộ nhớ đệm và lưu trữ tệp). Với mỗi công nghệ, chương nêu khái niệm, đặc
điểm chính và cách Chatofy sử dụng; chi tiết cài đặt nằm ở Chương 5.

## 2.1 Công nghệ AI

Mục này trình bày các kỹ thuật AI mà luồng dịch dạng tầng (mục 1.1.2) dựa vào: nhận dạng tiếng nói, phát hiện giọng
nói và phân lượt, nhận diện ngôn ngữ và người nói, tổng hợp tiếng nói, dịch máy bằng mô hình ngôn ngữ lớn, cùng thư
viện suy luận dùng để chạy các mô hình tiếng nói trên CPU.

### 2.1.1 Nhận dạng tiếng nói

Nhận dạng tiếng nói tự động (_Automatic Speech Recognition_, ASR) chuyển tín hiệu âm thanh thành chuỗi ký tự hoặc
từ. Âm thanh thường được biến đổi thành đặc trưng phổ Mel (_log-Mel filterbank_), mỗi khung khoảng 10 ms, rồi đưa
qua một bộ mã hoá (_encoder_) mạng nơ-ron. Có ba họ kiến trúc giải mã phổ biến: transducer (kèm biến thể TDT), mã hoá–giải mã và
không tự hồi quy.

**Mô hình transducer (RNN-T).** Đề xuất bởi Graves [7], gồm bộ mã hoá âm thanh, mạng dự đoán (_prediction
network_) mô hình hoá chuỗi token đã sinh, và mạng nối (_joint network_) kết hợp hai nguồn để dự đoán token tiếp
theo hoặc ký hiệu rỗng. Transducer phù hợp với nhận dạng streaming và có độ trễ thấp. Zipformer [8] là
một bộ mã hoá cho transducer, xử lý chuỗi ở nhiều tốc độ khung khác nhau theo cấu trúc giống U-Net để giảm chi phí
tính toán. Chatofy dùng mô hình Zipformer 30 triệu tham số cho tiếng Việt.

**Token-and-Duration Transducer (TDT).** Mở rộng của transducer: ngoài token, mô hình dự đoán thêm số khung cần bỏ
qua, giúp giải mã nhanh hơn. Parakeet-TDT-0.6B-v2, mô hình Chatofy dùng cho tiếng Anh, kết hợp bộ mã hoá
FastConformer [9] với bộ giải mã TDT [10], và tự sinh dấu câu, chữ hoa.

**Mô hình mã hoá–giải mã (encoder–decoder).** Whisper [11] là mô hình Transformer mã hoá–giải mã được
huấn luyện trên khoảng 680.000 giờ dữ liệu đa ngôn ngữ có giám sát yếu, đồng thời thực hiện nhiều tác vụ: nhận dạng,
dịch sang tiếng Anh và nhận diện ngôn ngữ. Giải mã tự hồi quy của Whisper chậm trên CPU, nên Chatofy chỉ dùng phần
xác suất ngôn ngữ của Whisper base để nhận diện ngôn ngữ. PhoWhisper [12] là Whisper được tinh chỉnh
cho tiếng Việt.

**Mô hình không tự hồi quy.** Paraformer [13] dự đoán số token và sinh toàn bộ chuỗi trong một bước,
nhanh hơn giải mã tự hồi quy. Chatofy dùng Paraformer cho tiếng Trung.

**Giải mã và danh sách từ ưu tiên.** Giải mã tham lam (_greedy search_) chọn token có xác suất cao nhất ở mỗi bước;
giải mã chùm (_beam search_) giữ nhiều giả thuyết song song. Danh sách từ ưu tiên (_hotwords_ hoặc _contextual
biasing_) cộng điểm cho các cụm từ biết trước như tên riêng.

**Chỉ số đánh giá.** Tỷ lệ lỗi từ được tính:

$$\text{WER} = \frac{S + D + I}{N}$$

trong đó $S$, $D$, $I$ là số từ bị thay thế, xoá, chèn, và $N$ là số từ của câu tham chiếu. Với tiếng Trung, không
có khoảng trắng giữa các từ, nên dùng tỷ lệ lỗi ký tự (CER). Tốc độ được đo bằng hệ số thời gian thực
$\text{RTF} = t_{\text{xử lý}} / t_{\text{âm thanh}}$.

### 2.1.2 Phát hiện giọng nói và phân lượt

Bộ phát hiện giọng nói (_Voice Activity Detection_, VAD) phân loại mỗi khung âm thanh là có tiếng nói hay không.
Cách đơn giản nhất là so biên độ căn quân phương (_root mean square_, RMS) của khung với một ngưỡng; các mô hình học sâu như Silero VAD [14] phân biệt
tốt hơn tiếng nói với nhạc và tiếng ồn.

Từ đầu ra VAD, hệ thống xác định điểm kết thúc lượt: một lượt kết thúc khi im lặng kéo dài quá một khoảng chờ
(_hangover_). Khoảng chờ dài làm tăng độ trễ, khoảng chờ ngắn làm cắt câu khi người nói ngập ngừng. Một kỹ thuật bù
trừ là **dịch suy đoán**: bắt đầu xử lý ngay khi có im lặng ngắn, và chỉ dùng kết quả nếu sau đó người nói thực sự
dừng.

### 2.1.3 Nhận diện ngôn ngữ và nhận diện người nói

**Nhận diện ngôn ngữ** (_Language Identification_, LID) xác định ngôn ngữ của một đoạn âm thanh. Có thể dùng mô hình
chuyên dụng (như MMS-LID [15], AmberNet [16]), dùng xác suất ngôn ngữ của một mô hình ASR đa ngôn ngữ (như Whisper),
hoặc cho nhiều bộ nhận dạng cùng chạy rồi so sánh độ tin cậy. Độ chính xác giảm mạnh với đoạn âm thanh ngắn, nên
hệ thống thời gian thực phải cân bằng giữa hiển thị nhãn sớm và hiển thị nhãn đúng.

**Nhận diện người nói** dựa trên vector đặc trưng giọng nói (_speaker embedding_): một mạng nơ-ron ánh xạ đoạn âm
thanh thành một vector có số chiều cố định, sao cho các đoạn của cùng một người gần nhau. Độ tương đồng giữa hai vector
$a$ và $b$ được đo bằng cosine:

$$\cos(a, b) = \frac{a \cdot b}{\lVert a \rVert \, \lVert b \rVert}$$

Chatofy dùng CAM++ [17], một mạng xác minh người nói dựa trên mạng nơ-ron trễ thời gian (TDNN) với cơ chế che theo ngữ cảnh, sinh vector
192 chiều.

### 2.1.4 Tổng hợp tiếng nói

Tổng hợp tiếng nói (_Text-to-Speech_, TTS) hiện đại gồm hai phần: mô hình âm học sinh biểu diễn trung gian (như phổ
Mel) từ văn bản, và bộ tạo sóng âm (_vocoder_) chuyển biểu diễn đó thành tín hiệu. Nhiều mô hình mới gộp hai phần
thành một. Kokoro-82M [18] là mô hình 82 triệu tham số, giấy phép Apache-2.0, được Chatofy dùng cho tiếng Anh và tiếng
Trung. VieNeu [19] là mô hình TTS tiếng Việt mã nguồn mở có API sinh âm thanh dạng luồng; Chatofy dùng bản VieNeu v3
Turbo cho tiếng Việt.

Ba chỉ số chính để đánh giá TTS:

- **MOS** (_Mean Opinion Score_): người nghe chấm điểm từ 1 đến 5, lấy trung bình, theo khuyến nghị ITU-T P.800
  [20].
- **Độ dễ hiểu**: đưa âm thanh tổng hợp qua một mô hình ASR rồi đo WER so với văn bản gốc (_round-trip WER_).
- **TTFA** (_time to first audio_): thời gian tới mẫu âm thanh đầu tiên. Với dạng luồng, cần xét thêm việc âm thanh
  có bị ngắt quãng không (_underrun_), tức tốc độ sinh có theo kịp tốc độ phát không.

### 2.1.5 Dịch máy bằng mô hình ngôn ngữ lớn

Các mô hình ngôn ngữ lớn (LLM) hiện nay dịch tốt nhiều cặp ngôn ngữ mà không cần huấn luyện riêng. Chất lượng có thể
cải thiện bằng lời nhắc (_prompt_) chứa ngữ cảnh hội thoại trước đó, chủ đề và bảng thuật ngữ. Gọi API ở chế độ luồng
(_streaming_) giúp nhận token đầu tiên sớm hơn. Hai rủi ro cần xử lý: hạn mức yêu cầu của nhà cung cấp, và **tấn công
chèn lệnh** (_prompt injection_), tức văn bản cần dịch là lời người dùng nên có thể chứa câu lệnh khiến mô hình làm
theo thay vì dịch.

**Đánh giá chất lượng dịch.** Các thước đo tự động truyền thống so bản dịch với bản tham chiếu: BLEU [21] dựa
trên n-gram từ, chrF [22] dựa trên n-gram ký tự. COMET [23] dùng mô hình nơ-ron học từ điểm do người
chấm; biến thể CometKiwi [24] không cần bản tham chiếu. Khung MQM (_Multidimensional Quality Metrics_)
[25] phân loại từng lỗi theo loại và mức độ nghiêm trọng. Gần đây, nhiều nghiên cứu dùng chính LLM làm giám khảo
(_LLM-as-a-judge_) [26]; cách này cần được hiệu chuẩn trên các lỗi biết trước để đảm bảo đáng tin.

**Nhà cung cấp mô hình.** Chatofy không tự chạy mô hình ngôn ngữ lớn mà gọi qua API: DeepSeek V4 Flash [27] dịch nháp,
GPT-5.6 Sol hậu biên tập bản nháp với ngữ cảnh hội thoại, và Gemini 3.7 Flash tóm tắt biên bản. Các mô hình được gọi
qua cổng Command Code [28], một API chung cho nhiều nhà cung cấp, với DeepSeek gọi trực tiếp làm dự phòng. Mọi lời gọi
nằm sau giao diện `TranslationProvider` và `SummarizationProvider`, nên đổi mô hình không phải sửa luồng dịch. Cách
chọn từng mô hình bằng đo chất lượng và độ trễ được trình bày ở mục 3.3.

### 2.1.6 Thư viện suy luận ONNX Runtime và sherpa-onnx

Mô hình học sâu thường được huấn luyện bằng PyTorch hay TensorFlow, nhưng khi đưa vào sản phẩm, việc kéo theo cả
framework huấn luyện vừa nặng vừa chậm. ONNX (_Open Neural Network Exchange_) là định dạng mở biểu diễn mô hình dưới
dạng đồ thị tính toán, độc lập với framework đã tạo ra nó. ONNX Runtime [29] là engine suy luận đa nền tảng cho định dạng
này: nó tối ưu đồ thị (gộp các phép toán liền nhau, bỏ nút thừa) và chọn bộ thực thi phù hợp với phần cứng, nên cùng
một tệp mô hình chạy được trên CPU amd64 lẫn arm64. Mô hình còn có thể được lượng tử hoá (_quantization_) từ số thực
32 bit xuống số nguyên 8 bit (int8), giảm khoảng bốn lần kích thước và tăng tốc trên CPU, đổi lại một sai số nhỏ.

sherpa-onnx [30] là thư viện mã nguồn mở của dự án k2-fsa, xây trên ONNX Runtime, gói sẵn các thành phần của một hệ
thống tiếng nói: nhận dạng dạng luồng và không dạng luồng cho nhiều họ mô hình (transducer, Paraformer, Whisper…), phát
hiện giọng nói, trích vector người nói, khôi phục dấu câu và tổng hợp tiếng nói, có API cho C++, Python và nhiều ngôn
ngữ khác. Thư viện chạy hoàn toàn trên CPU, không cần PyTorch lúc chạy, và nhiều mô hình được phát hành sẵn ở định
dạng ONNX, nên phù hợp với mục tiêu chạy phần tiếng nói trên máy không có GPU.

Chatofy dùng sherpa-onnx 1.13 trên ONNX Runtime 1.27 trong hai sidecar Python. Sidecar `local-stt` chạy ba mô hình
nhận dạng, Silero VAD, CAM++ và mô hình dấu câu tiếng Trung qua sherpa-onnx, còn phần xác suất ngôn ngữ của Whisper và
mô hình dấu câu tiếng Việt chạy trực tiếp trên ONNX Runtime. Sidecar `local-tts` chạy Kokoro-82M qua sherpa-onnx, còn
VieNeu chạy bằng engine ONNX riêng của gói `vieneu`. Mỗi sidecar là một máy chủ HTTP nhỏ viết bằng FastAPI [31], một
framework web Python dựa trên chuẩn ASGI, và được service realtime-translate gọi qua mạng nội bộ (Bảng 5.4).

## 2.2 Công nghệ triển khai

Mục này trình bày các công nghệ dùng để chia hệ thống thành các phần độc lập, đóng gói, triển khai và vận hành chúng:
kiến trúc microservice, container, Kubernetes và Helm, mạng riêng giữa các máy, và quy trình tích hợp, triển khai liên
tục.

### 2.2.1 Kiến trúc microservice

Ứng dụng nguyên khối (_monolith_) gói mọi chức năng trong một tiến trình và triển khai một lần cho cả hệ thống. Kiến trúc
microservice chia ứng dụng thành nhiều service nhỏ, mỗi service phụ trách một miền nghiệp vụ, chạy trong tiến trình riêng
và giao tiếp với service khác qua mạng [32]. Mỗi service được build, triển khai và đặt lên máy chạy độc lập với các service
còn lại, nên lỗi hay việc nâng cấp một service không buộc dừng cả hệ thống. Cái giá là hệ thống trở thành hệ phân tán: lời
gọi giữa các service có thể chậm hoặc thất bại, dữ liệu nằm ở nhiều nơi, và việc triển khai, giám sát phức tạp hơn [33].
Để phần lớn thao tác chỉ cần một service, ranh giới service thường được vạch theo dữ liệu mà mỗi miền nghiệp vụ sở
hữu.

**Mỗi service một cơ sở dữ liệu** (_database per service_) là mẫu thiết kế trong đó dữ liệu của một service chỉ được
đọc và ghi qua chính service đó [34]. Mẫu này giữ các service tách rời nhau, nhưng giữa dữ liệu của hai service không còn
khoá ngoại hay giao dịch chung; tính nhất quán giữa chúng do tầng ứng dụng đảm bảo.

**Giao tiếp giữa các service** có hai dạng. Giao tiếp đồng bộ (REST qua HTTP, hoặc gRPC) dùng khi bên gọi phải có câu trả
lời mới làm tiếp được. Giao tiếp bất đồng bộ qua hàng đợi hoặc luồng sự kiện, ví dụ Redis Streams [35], dùng khi bên gửi
không cần chờ: bên nhận đọc sự kiện theo nhịp của mình, và sự kiện vẫn được giữ lại nếu bên nhận tạm ngừng.

Bảng 2.1 so sánh hai kiến trúc theo các tiêu chí ảnh hưởng tới việc chọn kiến trúc cho Chatofy.

**Bảng 2.1. So sánh kiến trúc nguyên khối và kiến trúc microservice**

| Tiêu chí           | Nguyên khối                                         | Microservice                                                           |
| ------------------ | --------------------------------------------------- | ---------------------------------------------------------------------- |
| Triển khai         | Một lần cho cả hệ thống                             | Từng service, độc lập                                                  |
| Đặt lên máy chạy   | Toàn bộ trên cùng một máy                           | Mỗi service đặt trên máy phù hợp với tài nguyên nó cần                 |
| Ảnh hưởng khi lỗi  | Một lỗi có thể làm ngừng cả hệ thống                | Lỗi khoanh vùng trong một service                                      |
| Dữ liệu            | Một cơ sở dữ liệu, có khoá ngoại và giao dịch chung | Mỗi service một phần dữ liệu; nhất quán do tầng ứng dụng đảm bảo       |
| Giao tiếp nội bộ   | Gọi hàm trong cùng tiến trình                       | Gọi qua mạng, có thể chậm hoặc thất bại                                |
| Vận hành           | Đơn giản                                            | Phức tạp hơn: nhiều image, nhiều bản phát hành, cần giám sát phân tán |

_Nguồn: nhóm tổng hợp từ [32]–[34]._

Chatofy tách API NestJS thành năm service theo dữ liệu mỗi miền sở hữu: identity (tài khoản, token), workspace (lịch sử
hội thoại, thuật ngữ, nhóm), billing (credit, thanh toán), conference (phòng họp) và realtime-translate (luồng dịch,
không sở hữu bảng nào). Mỗi service dùng một schema PostgreSQL riêng; các service gọi nhau bằng REST khi cần câu trả lời
và gửi sự kiện qua Redis Streams khi không cần chờ. Lý do chính của việc tách là đặt phần cần CPU (realtime-translate
và hai sidecar tiếng nói) trên máy tại chỗ, tách khỏi phần phải chạy liên tục trên máy đám mây (mục 5.1.3).

### 2.2.2 Container và Docker

Container đóng gói một ứng dụng cùng các thư viện, môi trường chạy và cấu hình nó cần thành một image, chạy giống nhau
trên mọi máy. Khác với máy ảo mang theo cả một hệ điều hành khách, các container dùng chung nhân hệ điều hành của máy
chủ và chỉ được cô lập về tiến trình, mạng, hệ thống tệp và tài nguyên nhờ hai cơ chế namespace và cgroup của Linux, nên
khởi động trong vài giây và tốn ít bộ nhớ hơn.

Docker [36] là bộ công cụ phổ biến nhất để build và chạy container. Image được mô tả bằng một Dockerfile, mỗi lệnh tạo
ra một lớp (_layer_) xếp chồng lên lớp trước; lớp không đổi được lấy lại từ bộ nhớ đệm nên build lại nhanh. Kỹ thuật
build nhiều giai đoạn (_multi-stage build_) cài trình biên dịch và công cụ build ở các giai đoạn đầu, rồi chỉ chép sản
phẩm cần chạy sang image cuối, nên image nhỏ và ít thành phần có thể bị tấn công. Một image có thể được build cho nhiều
kiến trúc CPU (amd64, arm64) dưới cùng một tên, và máy chạy tự chọn bản phù hợp. Docker Compose mô tả nhiều container
chạy cùng nhau (cổng, biến môi trường, ổ đĩa) trong một tệp YAML, thường dùng cho môi trường phát triển.

Trong Chatofy, Dockerfile của API dùng build nhiều giai đoạn để mỗi service ra một image riêng chỉ chứa mã của service
đó (khoảng 185 MB), build cho cả amd64 và arm64 vì hai máy của cụm khác kiến trúc. Hai sidecar tiếng nói cũng có image
riêng; trọng số mô hình không đóng vào image mà được gắn vào lúc chạy ở chế độ chỉ đọc. Khi phát triển, PostgreSQL,
Redis và hai sidecar chạy bằng Docker Compose (mục 5.2.1).

### 2.2.3 Kubernetes và K3s

Khi hệ thống gồm nhiều container chạy trên nhiều máy, cần một bộ điều phối quyết định container chạy ở máy nào, khởi
động lại container bị lỗi và thay phiên bản mà không ngừng dịch vụ. Kubernetes [37] là bộ điều phối container mã nguồn
mở phổ biến nhất. Một cụm Kubernetes gồm mặt phẳng điều khiển (_control plane_), nơi lưu trạng thái mong muốn của cụm
và ra quyết định, và các máy chạy công việc gọi là node. Người vận hành khai báo trạng thái mong muốn bằng các đối tượng
viết bằng YAML; các bộ điều khiển liên tục so sánh và đưa trạng thái thực tế về trạng thái đó.

Các đối tượng chính gồm: **pod**, đơn vị chạy nhỏ nhất, gồm một hoặc vài container dùng chung mạng; **Deployment**, giữ
đúng số bản sao của một pod và thay dần pod cũ bằng phiên bản mới (_rolling update_); **Service**, cấp cho một nhóm pod
một địa chỉ ổn định trong cụm; **Ingress**, định tuyến yêu cầu HTTP từ ngoài cụm vào Service; **ConfigMap** và
**Secret**, chứa cấu hình và dữ liệu bí mật; và **PersistentVolume**, ổ lưu trữ bền vững cho cơ sở dữ liệu. Bộ lập lịch
đặt pod lên node theo tài nguyên pod yêu cầu và giới hạn (_requests_, _limits_), cùng các ràng buộc như taint: node có
taint từ chối mọi pod không khai báo chịu được taint đó. Chính sách mạng (_NetworkPolicy_) quy định pod nào được gọi tới
pod nào; khi đặt chính sách chặn mặc định, chỉ các cặp gọi được khai báo mới thông.

K3s [38] là bản phân phối Kubernetes được chứng nhận, gọn nhẹ, đóng gói trong một tệp chạy, dùng ít bộ nhớ, chạy được
trên arm64 và kèm sẵn Traefik làm ingress, phù hợp với cụm nhỏ vài máy.

Production của Chatofy là một cụm K3s gồm hai node: máy đám mây chạy bốn service, web, PostgreSQL và Redis; máy tại chỗ
chạy realtime-translate và hai sidecar tiếng nói. Máy tại chỗ có taint `site=onprem:NoSchedule` nên chỉ nhận pod của
đường tiếng nói; mạng giữa các pod chặn mặc định, chỉ mở cho đúng cặp gọi; mỗi pod có giới hạn CPU và bộ nhớ (mục
5.2.3).

### 2.2.4 Helm

Một ứng dụng trên Kubernetes cần nhiều tệp cấu hình (Deployment, Service, NetworkPolicy, Secret…) gần như giống nhau
giữa các service và các môi trường, chỉ khác vài giá trị như tên image hay giới hạn tài nguyên. Helm [39] là trình quản
lý gói cho Kubernetes: nó gói các tệp này thành một chart gồm các mẫu (_template_) và một tệp giá trị (`values.yaml`);
khi cài, Helm thay giá trị vào mẫu để sinh cấu hình cuối cùng. Mỗi lần cài hoặc nâng cấp tạo một bản phát hành
(_release_) có số thứ tự, nên có thể quay lại bản trước bằng một lệnh. Helm còn hỗ trợ hook, tức các job chạy ở một thời
điểm xác định trong vòng đời của bản phát hành, ví dụ chạy migration cơ sở dữ liệu trước khi nâng cấp ứng dụng.

Trong Chatofy, mỗi service là một bản phát hành Helm riêng với image ghim theo commit. Hook `chatofy-migrate` chạy
migration của service trước khi nâng cấp, và khi bản mới lỗi, script `rollback-service.sh` quay service đó về bản phát
hành trước (mục 5.3.2).

### 2.2.5 Mạng riêng và cổng vào: WireGuard, Tailscale và Cloudflare Tunnel

Khi các node của một cụm nằm ở những mạng khác nhau, ví dụ một máy trên đám mây và một máy sau bộ chuyển đổi địa chỉ
mạng (NAT) của mạng gia đình, chúng cần một mạng riêng để nhìn thấy nhau. WireGuard [40] là giao thức mạng riêng ảo (VPN)
mã hoá mọi gói tin giữa hai máy bằng các thuật toán mật mã hiện đại (Curve25519, ChaCha20-Poly1305); mã nguồn chỉ vài
nghìn dòng nên dễ kiểm tra, và có bản cài trong nhân Linux nên nhanh. Tailscale [41] dựng mạng riêng giữa nhiều máy dựa
trên WireGuard: tự phân phối khoá, tự tìm đường vượt NAT và cấp cho mỗi máy một địa chỉ cố định trong mạng riêng, nên
không phải mở cổng trên router.

Chiều còn lại là đưa người dùng từ Internet vào hệ thống. Cách truyền thống là mở cổng 443 trên máy chủ, để lộ địa chỉ
IP của máy ra ngoài. Cloudflare Tunnel [42] đảo chiều kết nối: tiến trình `cloudflared` trong hệ thống chủ động mở kết
nối ra mạng của Cloudflare, và yêu cầu của người dùng đi từ Cloudflare vào qua kết nối đó. Máy chủ không cần mở cổng nào
ra ngoài, đồng thời được Cloudflare cấp chứng chỉ TLS và lọc lưu lượng tấn công trước khi tới hệ thống.

Trong Chatofy, hai node của cụm K3s nối với nhau qua Tailscale, còn mọi yêu cầu từ Internet đi qua Cloudflare Tunnel tới
Traefik trên máy đám mây, nên không máy nào mở cổng ra ngoài (mục 5.2.3).

### 2.2.6 Tích hợp và triển khai liên tục với GitHub Actions

Tích hợp liên tục (_Continuous Integration_, CI) là thực hành tự động build và kiểm thử mỗi thay đổi mã ngay khi được
đẩy lên, để lỗi được phát hiện sớm thay vì tích tụ tới lúc phát hành. Triển khai liên tục (_Continuous Deployment_, CD)
tự động đưa bản đã qua kiểm thử lên môi trường chạy thật. GitHub Actions [43] là nền tảng CI/CD tích hợp trong GitHub.
Mỗi workflow là một tệp YAML trong thư mục `.github/workflows`, được kích hoạt bởi một sự kiện như đẩy mã, mở pull
request hay một workflow khác chạy xong. Workflow gồm các job chạy song song hoặc nối tiếp trên máy chạy (_runner_); mỗi
job gồm các bước, là lệnh shell hoặc action dựng sẵn. Secret của kho mã được đưa vào job dưới dạng biến môi trường và
được che trong log.

Trong monorepo, chạy lại mọi kiểm thử cho mỗi thay đổi rất tốn thời gian. Turborepo lưu đệm kết quả build và kiểm thử
theo nội dung đầu vào của từng package, nên phần không đổi không phải chạy lại; CI còn xác định phần mã thay đổi để bỏ
qua các job không liên quan.

Chatofy có sáu workflow: `ci.yml` chạy lint, kiểm tra kiểu, kiểm thử và build (Bảng 5.8); `images.yml` build image cho
hai kiến trúc; `helm.yml` kiểm tra các chart; `deploy-k8s.yml` triển khai các service có thay đổi; `extension-release.yml`
phát hành tiện ích; và `main-failure-alert.yml` cảnh báo khi nhánh `main` lỗi (mục 5.3).

## 2.3 Công nghệ Frontend

Chatofy có ba ứng dụng phía người dùng: ứng dụng web, tiện ích Chrome và ứng dụng di động. Cả ba viết bằng TypeScript và
React, nằm chung một monorepo quản lý bằng Turborepo và pnpm, nên dùng chung các package: hợp đồng dữ liệu (`types`),
client gọi API (`api-client`), thư viện thu âm, phân lượt và phát âm thanh (`realtime-client`) và bản dịch giao diện ba
ngôn ngữ (`i18n`) (mục 5.1.1).

### 2.3.1 React và Next.js

React [44] là thư viện JavaScript xây dựng giao diện theo component. Giao diện được chia thành các component nhỏ, mỗi
component là một hàm nhận dữ liệu đầu vào (_props_) và trả về mô tả giao diện. Khi trạng thái (_state_) thay đổi, React
tính lại phần giao diện bị ảnh hưởng, so với bản trước và chỉ cập nhật những nút DOM thực sự khác. Hook (`useState`,
`useEffect`…) cho phép component giữ trạng thái và xử lý tác dụng phụ như mở kết nối WebSocket hay xin quyền dùng micro.
React 19 bổ sung React Server Components, cho phép một phần component chạy trên máy chủ và chỉ gửi kết quả xuống trình
duyệt.

Next.js [45] là framework React cho ứng dụng web đầy đủ. App Router của Next.js tổ chức trang theo cấu trúc thư mục và
hỗ trợ kết xuất phía máy chủ (_Server-Side Rendering_, SSR) cũng như sinh trang tĩnh, nên trang công khai có sẵn nội dung
HTML ngay khi tải, tốt cho tốc độ hiển thị đầu tiên và cho công cụ tìm kiếm. Route handler cho phép viết endpoint phía
máy chủ ngay trong ứng dụng web; Next.js còn tự chia nhỏ mã theo trang và tối ưu việc tải ảnh, phông chữ.

Ứng dụng web của Chatofy dùng Next.js 16 với React 19. Các trang giới thiệu, đăng ký và đăng nhập được kết xuất phía máy
chủ; các màn hình ứng dụng (dịch hội thoại, lịch sử, thuật ngữ, họp video) là component phía client, gọi API qua REST và
WebSocket. Phiên đăng nhập trên web do Auth.js quản lý như một lớp mỏng phía trên API, giữ token trong cookie của máy
chủ web thay vì trong bộ nhớ trình duyệt.

### 2.3.2 Tailwind CSS và shadcn/ui

Tailwind CSS [46] là framework CSS theo hướng tiện ích (_utility-first_): thay vì viết lớp CSS riêng cho từng thành phần,
giao diện được tạo bằng cách ghép các lớp nhỏ có sẵn, mỗi lớp ứng với một thuộc tính, như `flex`, `p-4` hay `text-sm`.
Màu sắc, khoảng cách và cỡ chữ được định nghĩa tập trung thành các biến thiết kế (_design token_), nên giao diện nhất
quán và đổi được giữa chế độ sáng, tối. Tiền tố như `md:` hay `dark:` áp dụng lớp theo độ rộng màn hình hay chế độ màu,
và khi build, Tailwind chỉ sinh các lớp thực sự được dùng nên tệp CSS nhỏ.

shadcn/ui [47] không phải thư viện cài dưới dạng gói phụ thuộc mà là bộ mã nguồn component (nút, hộp thoại, menu, thông
báo…) được chép thẳng vào dự án để tuỳ biến. Các component xây trên Radix UI, vốn đã xử lý sẵn thao tác bằng bàn phím,
quản lý focus và thuộc tính ARIA cho trình đọc màn hình, rồi được tạo kiểu bằng Tailwind.

Chatofy dùng Tailwind CSS 4 và các component theo shadcn/ui đặt trong package `ui`, dùng chung cho web và tiện ích; ứng
dụng di động dùng NativeWind để viết cùng kiểu lớp Tailwind trên React Native. Các quy tắc thiết kế như số nút nhấn mạnh
trên mỗi màn hình và độ tương phản tối thiểu được kiểm tra tự động (mục 5.5.3).

### 2.3.3 WebRTC và mô hình kết nối cuộc họp

WebRTC [48] là tập chuẩn cho phép trình duyệt truyền âm thanh, video và dữ liệu trực tiếp với độ trễ thấp qua giao thức
UDP. Ba API chính là `getUserMedia` lấy luồng từ camera và micro, `RTCPeerConnection` thiết lập kết nối và truyền media
(luôn được mã hoá bằng DTLS-SRTP), và `RTCDataChannel` truyền dữ liệu tuỳ ý. Hai bên trao đổi mô tả phiên (SDP) theo mô
hình offer/answer qua một kênh báo hiệu do ứng dụng tự dựng. Giao thức thiết lập kết nối ICE [49] tìm đường vượt qua bộ
chuyển đổi địa chỉ mạng (NAT): thử địa chỉ cục bộ, địa chỉ công khai do máy chủ STUN (_Session Traversal Utilities for
NAT_) cho biết, và cuối cùng là chuyển tiếp qua máy chủ TURN (_Traversal Using Relays around NAT_).

**Mô hình kết nối cho cuộc họp nhiều người.** Một cuộc họp nhiều người có thể tổ chức theo ba mô hình kết nối, so sánh
trong Bảng 2.2.

**Bảng 2.2. So sánh các mô hình kết nối cuộc họp**

| Mô hình       | Cách hoạt động                                           | Ưu điểm                                   | Nhược điểm                                                   |
| ------------- | -------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------ |
| Lưới (_mesh_) | Mỗi người gửi trực tiếp tới mọi người khác               | Không cần máy chủ media                   | Băng thông tải lên tăng theo số người; chỉ hợp với 2–4 người |
| MCU           | Máy chủ giải mã, trộn tất cả thành một luồng rồi gửi lại | Mỗi người chỉ nhận một luồng              | Máy chủ tốn CPU; tăng độ trễ                                 |
| SFU           | Máy chủ chuyển tiếp chọn lọc các luồng, không giải mã    | Nhẹ cho máy chủ, độ trễ thấp, mở rộng tốt | Mỗi người nhận nhiều luồng                                   |

_Nguồn: nhóm tổng hợp._

Trong ba mô hình ở Bảng 2.2, Chatofy dùng SFU do Cloudflare Realtime [50] cung cấp, vì SFU nhẹ và trễ thấp, còn dùng dịch
vụ có sẵn thì nhóm không phải tự vận hành máy chủ media. Ứng dụng điều khiển SFU qua API HTTPS: mỗi người tham gia có một
phiên, đẩy track âm thanh, hình ảnh của mình lên và kéo track của người khác về. API của Chatofy giữ khoá bí mật và gọi
SFU thay cho client; trình duyệt (qua WebRTC) và ứng dụng di động (qua thư viện `react-native-webrtc`) chỉ trao đổi media
với SFU.

### 2.3.4 Tiện ích Chrome Manifest V3 và WXT

Tiện ích trình duyệt là chương trình nhỏ viết bằng HTML, CSS và JavaScript, mở rộng chức năng của trình duyệt. Manifest
V3 [51] là chuẩn hiện hành của tiện ích Chrome: logic nền chạy trong một service worker mà trình duyệt có thể tắt khi
rảnh, mã tải từ xa bị cấm, và mọi quyền phải khai báo trong tệp manifest. Service worker không có DOM nên không thu hay
xử lý âm thanh được; những việc này được đưa sang một tài liệu ẩn (_offscreen document_). API `tabCapture` cho phép lấy
luồng âm thanh của một tab khi người dùng chủ động bấm vào tiện ích trên tab đó, và content script chèn giao diện vào
trang đang mở.

WXT [52] là framework phát triển tiện ích: tự sinh manifest từ cấu trúc thư mục các điểm vào (_entrypoint_), hỗ trợ
TypeScript và React, nạp lại tự động khi phát triển, và đóng gói tiện ích cho nhiều trình duyệt.

Tiện ích của Chatofy dùng WXT với React 19 và Tailwind CSS 4. Khi người dùng bấm vào tiện ích trên tab Google Meet, Zoom
hoặc Facebook, tiện ích lấy âm thanh của tab bằng `tabCapture`, xử lý trong tài liệu ẩn và gửi lên cùng kênh
`/ws/translate` với ứng dụng web; bản dịch hiện trong một khung nổi trên trang cuộc gọi (mục 5.4.5).

### 2.3.5 Expo và React Native

React Native [53] cho phép viết ứng dụng di động bằng React: component được ánh xạ sang thành phần giao diện gốc của iOS
và Android thay vì chạy trong trình duyệt nhúng, nên ứng dụng có cảm giác và hiệu năng của ứng dụng gốc mà vẫn dùng chung
ngôn ngữ và nhiều mã với web. Expo [54] là bộ công cụ và nền tảng xây quanh React Native: cung cấp sẵn module truy cập
micro, camera và bộ nhớ an toàn của thiết bị; Expo Router định tuyến màn hình theo cấu trúc thư mục giống Next.js; bản
build phát triển (_development build_) cho phép dùng thư viện có mã gốc như WebRTC; và dịch vụ EAS build, ký ứng dụng
trên đám mây.

Ứng dụng di động của Chatofy dùng Expo SDK 58 (React Native 0.88), với Expo Router để định tuyến, NativeWind để tạo kiểu,
TanStack Query để lấy và lưu đệm dữ liệu từ API, `react-native-webrtc` cho họp video và bộ nhớ an toàn của thiết bị để
giữ phiên đăng nhập. Ứng dụng dùng lại các package `types`, `api-client`, `realtime-client` và `i18n` của web, và được
build trên EAS với hồ sơ phát triển (mục 5.3.2).

## 2.4 Công nghệ Backend

Phía máy chủ của Chatofy gồm API NestJS chia thành năm service, hai sidecar tiếng nói (mục 2.1.6), cơ sở dữ liệu
PostgreSQL, Redis và kho lưu trữ tệp Cloudflare R2.

### 2.4.1 NestJS

NestJS [55] là framework Node.js để xây dựng ứng dụng phía máy chủ bằng TypeScript. Ứng dụng được tổ chức thành các
module; mỗi module gom các controller (nhận yêu cầu HTTP), provider (xử lý nghiệp vụ) và gateway (nhận sự kiện WebSocket)
của một miền nghiệp vụ. Cơ chế tiêm phụ thuộc (_dependency injection_) tự tạo và nối các đối tượng, nên một thành phần
chỉ phụ thuộc vào giao diện của thành phần khác và dễ được thay bằng bản giả khi kiểm thử. Mỗi yêu cầu đi qua một chuỗi
thành phần có thể tái sử dụng: guard kiểm tra quyền truy cập, pipe kiểm tra và chuyển đổi dữ liệu đầu vào, interceptor
xử lý trước và sau handler, và exception filter chuyển lỗi thành phản hồi thống nhất. NestJS chạy trên Express hoặc
Fastify và có sẵn module cho WebSocket, giới hạn tần suất yêu cầu và sinh tài liệu OpenAPI.

Chatofy dùng NestJS 12 trên Express. Mỗi trong năm service là một module gốc có điểm khởi chạy riêng (mục 5.1.3). Dữ liệu
đầu vào được kiểm tra bằng schema zod: cùng một schema trong package `types` vừa kiểm tra yêu cầu ở API, vừa sinh kiểu
TypeScript cho client và tài liệu OpenAPI. Guard xác thực token truy cập, module giới hạn tần suất chặn yêu cầu dồn dập,
và mật khẩu được băm bằng Argon2 (mục 4.4.4).

### 2.4.2 WebSocket

HTTP hoạt động theo mô hình yêu cầu–phản hồi: client hỏi, máy chủ trả lời, nên máy chủ không tự gửi dữ liệu cho client
khi có kết quả mới. WebSocket [56] giải quyết điều này. Kết nối bắt đầu bằng một yêu cầu HTTP có header
`Upgrade: websocket`; máy chủ trả mã 101 (_Switching Protocols_), và từ đó kết nối TCP được giữ mở làm kênh hai chiều,
cả hai phía gửi được bất cứ lúc nào. Dữ liệu đi dưới dạng khung (_frame_) văn bản hoặc nhị phân với phần đầu chỉ vài
byte, nên phù hợp để gửi liên tục các khung âm thanh nhỏ. Vì chạy trên TCP, dữ liệu đến đủ và đúng thứ tự, điều cần
thiết khi gửi âm thanh để nhận dạng; đổi lại, một gói tin bị mất làm chậm các gói phía sau. So với WebRTC, WebSocket đơn
giản hơn vì không cần báo hiệu, ICE hay máy chủ TURN, và máy chủ nhận trực tiếp dữ liệu để xử lý.

Chatofy dùng WebSocket cho hai kênh: `/ws/translate`, qua đó client gửi khung âm thanh và lệnh điều khiển, còn máy chủ
trả văn bản tạm, bản dịch và âm thanh bản dịch; và `/ws/conference`, kênh báo hiệu và sự kiện của cuộc họp. Mỗi loại
thông điệp có một schema zod dùng chung giữa API và client (mục 4.4.3).

### 2.4.3 PostgreSQL và Prisma

PostgreSQL [57] là hệ quản trị cơ sở dữ liệu quan hệ mã nguồn mở, bảo đảm các tính chất ACID của giao dịch (nguyên tử,
nhất quán, cô lập, bền vững). Cơ chế đa phiên bản (_MVCC_) cho phép thao tác đọc không chặn thao tác ghi. PostgreSQL hỗ
trợ kiểu dữ liệu JSONB, nhiều loại chỉ mục (B-tree, GIN, GiST) và cơ chế extension; extension `pg_trgm` chia chuỗi
thành các bộ ba ký tự (_trigram_) để tìm kiếm gần đúng và tìm chuỗi con nhanh bằng chỉ mục GIN. Một cơ sở dữ liệu có
thể chia thành nhiều schema, mỗi schema là một không gian tên chứa bảng riêng và có thể phân quyền theo vai trò (_role_).

Prisma [58] là ORM cho TypeScript. Mô hình dữ liệu được khai báo trong tệp `schema.prisma`, từ đó Prisma sinh một client
có kiểu đầy đủ, nên truy vấn sai tên cột hay sai kiểu bị phát hiện ngay khi biên dịch. Prisma Migrate sinh tệp migration
SQL từ mỗi thay đổi của mô hình và áp dụng chúng theo thứ tự lên cơ sở dữ liệu.

Chatofy dùng PostgreSQL 16 với bốn schema identity, workspace, billing và conference theo mẫu mỗi service một cơ sở dữ
liệu (mục 2.2.1): mỗi service đăng nhập bằng vai trò riêng, chỉ sở hữu bảng trong schema của mình, và có Prisma client
cùng chuỗi migration riêng. Chỉ mục trigram phục vụ tìm kiếm lịch sử hội thoại (mục 4.4.2).

### 2.4.4 Redis

Redis là kho dữ liệu khoá–giá trị lưu trong bộ nhớ, đọc ghi với độ trễ dưới một mili giây. Ngoài chuỗi, Redis hỗ trợ
nhiều cấu trúc dữ liệu (hash, tập hợp, danh sách, stream) và thời hạn sống (_TTL_) cho từng khoá. Script Lua chạy nguyên
tử trên máy chủ Redis, không lệnh nào khác chen vào giữa, nên dùng được cho thao tác "kiểm tra rồi ghi" mà không cần
khoá. Redis Streams [35] là cấu trúc nhật ký chỉ ghi thêm: bên gửi thêm sự kiện vào cuối, các nhóm tiêu thụ (_consumer
group_) đọc theo nhịp riêng và xác nhận sự kiện đã xử lý; sự kiện chưa được xác nhận sẽ được giao lại, nên không mất khi
bên nhận tạm ngừng.

Chatofy dùng Redis 8 cho hai việc: lưu refresh token và xoay vòng chúng bằng script Lua nguyên tử, để mỗi token chỉ dùng
được một lần (mục 4.4.4); và làm luồng sự kiện giữa các service, như `llm-call.recorded` và `user.sessions.revoke`
(Bảng 5.2).

### 2.4.5 Lưu trữ đối tượng Cloudflare R2

Lưu trữ đối tượng (_object storage_) lưu tệp dưới dạng đối tượng trong các bucket, truy cập qua HTTP theo khoá, phù hợp
cho dữ liệu lớn, không có cấu trúc như ảnh, âm thanh và bản sao lưu, thay vì lưu thẳng trong cơ sở dữ liệu. API S3 của
Amazon đã trở thành chuẩn chung cho loại dịch vụ này. Cloudflare R2 [59] là dịch vụ lưu trữ đối tượng tương thích API
S3 và không tính phí băng thông khi tải dữ liệu ra.

Chatofy dùng R2 qua thư viện AWS SDK cho S3 để lưu ảnh đại diện, bản ghi âm hội thoại và bản sao lưu cơ sở dữ liệu đã
mã hoá; bản sao lưu nằm trong một bucket riêng tư (mục 5.3.2).

## 2.5 Kết luận chương

Chương 2 đã trình bày cơ sở lý thuyết và các công nghệ dùng để xây dựng Chatofy theo bốn nhóm: công nghệ AI cho từng
khâu của luồng dịch dạng tầng, công nghệ triển khai cho một hệ microservice chạy trên cụm K3s hai máy, công nghệ
frontend cho ba ứng dụng web, tiện ích và di động, và công nghệ backend gồm API NestJS, WebSocket, PostgreSQL, Redis và
R2. Bảng 2.3 tổng hợp các công nghệ, lý do chọn và mục trình bày. Chương 3 khảo sát và đánh giá các phương án cụ thể cho
từng khâu của luồng dịch để chọn ra giải pháp.

**Bảng 2.3. Tổng hợp các công nghệ sử dụng**

| Thành phần                       | Công nghệ                                                           | Lý do lựa chọn                                                         | Mục   |
| -------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----- |
| Suy luận mô hình tiếng nói       | sherpa-onnx, ONNX Runtime, gói vieneu, FastAPI                      | Chạy STT, TTS, speaker embedding trên CPU                              | 2.1.6 |
| Dịch máy, hậu biên tập, biên bản | DeepSeek V4 Flash, GPT-5.6 Sol, Gemini 3.7 Flash (qua Command Code) | Chọn bằng đo chất lượng và độ trễ; đổi nhà cung cấp không sửa luồng dịch | 2.1.5 |
| Kiến trúc API                    | Năm service NestJS                                                  | Đặt phần cần CPU trên máy tại chỗ, tách khỏi phần chạy liên tục        | 2.2.1 |
| Đóng gói                         | Docker, image đa kiến trúc                                          | Một image chạy trên cả máy amd64 và arm64                              | 2.2.2 |
| Triển khai                       | K3s, Helm, Tailscale, Cloudflare Tunnel                             | Cụm hai máy, triển khai và quay lại từng service, không mở cổng        | 2.2.3–2.2.5 |
| CI/CD                            | GitHub Actions, Turborepo                                           | Chỉ chạy job liên quan tới phần thay đổi; triển khai tự động           | 2.2.6 |
| Tổ chức mã nguồn                 | Turborepo + pnpm (monorepo), TypeScript                             | Dùng chung mã giữa web, tiện ích, di động; kiểu tĩnh xuyên suốt        | 2.3   |
| Web                              | Next.js, React, Tailwind CSS, shadcn/ui                             | Kết xuất phía máy chủ; component hỗ trợ truy cập                       | 2.3.1, 2.3.2 |
| Media họp video                  | WebRTC, Cloudflare Realtime SFU                                     | Không cần tự vận hành máy chủ media                                    | 2.3.3 |
| Tiện ích trình duyệt             | Chrome Manifest V3 (WXT)                                            | Thu âm thanh tab cuộc gọi trên Meet, Zoom, Facebook                    | 2.3.4 |
| Di động                          | Expo (React Native), react-native-webrtc                            | Dùng lại mã TypeScript và package chung                                | 2.3.5 |
| Máy chủ                          | NestJS (Express), zod                                               | Module, tiêm phụ thuộc; một schema vừa kiểm tra vừa sinh kiểu          | 2.4.1 |
| Truyền thông thời gian thực      | WebSocket                                                           | Kênh hai chiều cho âm thanh, văn bản và bản dịch                       | 2.4.2 |
| Cơ sở dữ liệu                    | PostgreSQL + Prisma ORM                                             | Dữ liệu quan hệ; migration; chỉ mục trigram                            | 2.4.3 |
| Bộ nhớ đệm và luồng sự kiện      | Redis                                                               | Refresh token xoay vòng (Lua nguyên tử); sự kiện giữa các service       | 2.4.4 |
| Lưu trữ tệp                      | Cloudflare R2                                                       | Ảnh đại diện, bản ghi âm, bản sao lưu                                  | 2.4.5 |
| Thanh toán                       | Polar, SePay                                                        | Thanh toán quốc tế và chuyển khoản ngân hàng Việt Nam (VietQR)         | —     |
| Kiểm thử                         | Vitest, Playwright, node:test, pytest                               | Đơn vị, tích hợp và e2e trên trình duyệt thật                          | 5.5   |

_Nguồn: nhóm tổng hợp._
