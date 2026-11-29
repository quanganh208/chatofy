# Giai đoạn 6: Cuộc họp

> **Đã làm** (PR `feat/mobile-meetings`): sảnh (xem trước camera, tên, ngôn ngữ nói, giọng; "Cuộc họp mới" là accent duy nhất; nhập mã hoặc dán liên kết; **quét QR** bằng `expo-camera`, nạp lúc mở); phòng họp kiểu app gọi video (thanh trên có mã phòng, ngôn ngữ, chia sẻ liên kết mời; lưới 1–6 người lấp màn hình, quá 6 thì cuộn; người đang nói có viền mực; chạm để phóng to; dải phụ đề ở dưới; thanh điều khiển tròn: micro, camera, chat, bản chép lời, người tham gia, Rời phòng màu `live`); chat là sheet có ô soạn nằm trên bàn phím; màn kết thúc dùng chung `MinutesPanel` có Sao chép / Chia sẻ (cũng có ở biên bản hội thoại); ẩn tab bar và giữ màn hình sáng trong phòng; danh sách `LEGACY_STYLE_FILES` chỉ còn `app/index.tsx`. **Khác kế hoạch:** không hiện mã QR trong phòng (cần thư viện vẽ QR; chia sẻ liên kết thay thế); không có "cuộc họp gần đây" vì API không có danh sách phòng; biên bản viết theo ngôn ngữ giao diện thay vì ngôn ngữ nói. **Chốt (2026-11-29):** giữ theo ngôn ngữ giao diện, giống trang kết thúc họp của web (`generate(locale)`) và biên bản hội thoại ở cả hai nền tảng.

**PR:** `feat/mobile-meetings` · **Phụ thuộc:** giai đoạn 1

## Bối cảnh

Sảnh (`conference/index.tsx`), phòng (`[roomId].tsx`), màn kết thúc (`ended.tsx`) và 8 component
trong `src/components/conference/` đều là `StyleSheet`. Logic WebRTC/SFU trong `src/conference/`
không đổi.

## Việc cần làm

1. **Sảnh:** "Tạo cuộc họp" (accent duy nhất), "Nhập mã" và "Quét QR" (camera, `expo-camera`);
   xem trước camera, chọn micro, ngôn ngữ nói và giọng đọc trong bottom sheet; cuộc họp gần đây.
2. **Phòng họp:** video toàn màn hình kiểu app gọi video (lưới 1–6 người, người đang nói có viền
   mực, chạm để phóng to một người), phụ đề bằng ngôn ngữ của mình ở dưới, thanh điều khiển nổi
   (micro, camera, phụ đề và âm thanh, chat, người tham gia, rời phòng). Mã phòng, mã QR và chia sẻ
   liên kết mời qua share sheet. Chat có dịch và danh sách người tham gia (ngôn ngữ từng người) là
   bottom sheet. Chủ phòng có Kết thúc cho mọi người.
3. **Kết thúc:** thời lượng, người tham gia, ngôn ngữ và biên bản (tóm tắt, ý chính, quyết định,
   việc cần làm); Sao chép, Chia sẻ, Tạo lại.
4. **Trạng thái:** đang kết nối, mất kết nối và tự nối lại, bị từ chối quyền camera/micro (vẫn vào
   để xem và nghe), phòng đã kết thúc, biên bản đang tạo / lỗi.
5. Giữ màn hình sáng trong phòng; tab bar ẩn.

## Tệp

`app/(app)/conference/*`, `src/components/conference/*`, mới: `src/conference/qr-scan.tsx`. Xoá dòng
tương ứng khỏi `LEGACY_STYLE_FILES`.

## Kiểm tra

- Unit test: đọc mã phòng từ QR / liên kết.
- Ảnh: sảnh, quét QR, phòng 2 người có phụ đề, chat, người tham gia, kết thúc có biên bản;
  sáng/tối; vi/en.
- Một cuộc họp thật giữa điện thoại và web, vào phòng bằng quét QR từ màn hình web.

## Rủi ro

Màn hình phức tạp nhất và gắn với native module: tách commit theo từng component để dễ khoanh
vùng lỗi.
