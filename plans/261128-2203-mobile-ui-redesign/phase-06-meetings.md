# Giai đoạn 6: Cuộc họp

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
