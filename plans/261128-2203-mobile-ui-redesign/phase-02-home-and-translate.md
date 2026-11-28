# Giai đoạn 2: Trang chủ và màn hình Dịch

> **Đã làm** (PR `feat/mobile-home-translate`): chế độ một chiều / hai chiều, thanh ngôn ngữ, nút micro, vùng đọc, dải trạng thái, sheet giọng, cỡ chữ, phụ đề toàn màn hình, giữ màn hình sáng, credit ở Trang chủ, hai lối vào Dịch. **Dời lại:** dòng gõ từng ký tự sang giai đoạn 7 (đưa `smooth-text-reveal` của web vào package dùng chung thay vì chép); chọn ngữ cảnh AI / bảng thuật ngữ cho phiên sang giai đoạn 3 và 4, khi hai tính năng đó có trên mobile.

**PR:** `feat/mobile-home-translate` · **Phụ thuộc:** giai đoạn 1

## Trang chủ (mới)

Mục tiêu: mở app là bắt đầu được việc thường làm nhất trong một chạm.

1. **Đầu trang:** lời chào theo giờ, bộ chuyển không gian làm việc (Cá nhân / tên nhóm; chỉ hiện
   khi có nhóm, nội dung ở giai đoạn 5), ảnh đại diện mở tab Thêm.
2. **Ba lối vào lớn** (hairline tile, không card nổi): Dịch một chiều, Dịch hai chiều, Họp video.
   Lối Họp video mở sheet: Tạo cuộc họp, Nhập mã, Quét QR. Không lối nào tô accent: trang chủ là
   chỗ chọn, accent dành cho hành động trong từng màn hình.
3. **Tiếp tục:** hội thoại gần nhất (mở chi tiết) và tối đa 3 hội thoại gần đây, lối "Xem tất cả"
   sang Thư viện.
4. **Trạng thái tài khoản:** số dư credit với thanh chia dawn, nhãn gói; khi sắp hết credit thì
   một dòng nhắc dẫn tới Thanh toán.
5. **Ngữ cảnh đang dùng:** ngữ cảnh AI và bảng thuật ngữ đang bật cho các phiên dịch, chạm để đổi.
6. **Lời mời nhóm đang chờ** (giai đoạn 5 nối dữ liệu).
7. Trạng thái: tài khoản mới chưa có hội thoại (hoa sen + hướng dẫn bước đầu), đang tải, ngoại tuyến.

## Màn hình Dịch

`app/(app)/translate.tsx` và `src/components/translate/*` đang là `StyleSheet`; logic ở
`src/translate/` không đổi.

1. **Chế độ:** segmented control Một chiều / Hai chiều ở đầu màn hình (tương ứng hai trang của
   web); deep link chọn sẵn chế độ.
2. **Bố cục:** hai tấm chồng nhau, tấm nguồn nền `card`, tấm bản dịch nền `muted`, ngăn bởi
   hairline, không đổ bóng. Bản dịch là chữ lớn nhất. Ở hai chiều, mỗi lượt ghi người nói và ngôn
   ngữ như web.
3. **Thanh ngôn ngữ:** hai nút chọn ngôn ngữ (bottom sheet, có "Tự nhận diện" khi cặp cho phép) và
   nút đổi chiều tròn; hiệu ứng đổi chỗ hai tấm theo "Motion"; khoá khi đang chạy.
4. **Nút micro tròn lớn** ở vùng ngón cái, accent duy nhất của màn hình, vòng mức âm thanh khi
   đang nghe, rung nhẹ khi bắt đầu/kết thúc.
5. **Dòng đang nói được gõ từng ký tự** (port `smooth-text-reveal` của web, cùng giới hạn, vẽ nguyên
   dòng khi giảm chuyển động).
6. **Tuỳ chọn phiên** trong bottom sheet: ngữ cảnh AI, bảng thuật ngữ, đọc bản dịch, giọng,
   âm lượng; khoá phần cần khoá khi đang chạy (giữ âm lượng), như popover giọng của web.
7. **Đọc thoải mái:** cỡ chữ người đọc (như "Reader appearance" của web) và chế độ toàn màn hình
   xoay ngang chỉ hiện phụ đề lớn.
8. **Trạng thái:** trống, đang kết nối, đang nghe, micro tạm dừng, lỗi, hết credit (dẫn tới Thanh
   toán), đã lưu / lưu thất bại có Thử lại; mở chi tiết hội thoại vừa lưu.
9. Ẩn tab bar khi đang chạy; giữ màn hình sáng khi đang nghe.

## Tệp

Mới: `app/(app)/home.tsx` (hoặc `index`), `src/components/home/*`,
`src/translate/smooth-text-reveal.ts`. Sửa: `app/(app)/translate.tsx`,
`src/components/translate/*`. Xoá dòng tương ứng khỏi `LEGACY_STYLE_FILES`.

## Kiểm tra

- Unit test: gõ chữ (tốc độ, giảm chuyển động, sửa một từ không làm dịch các từ khác), lời chào
  theo giờ và locale, quy tắc hiển thị nhắc credit.
- Ảnh: trang chủ (tài khoản mới và có dữ liệu), Dịch trống, đang nghe hai chiều Việt–Anh, toàn
  màn hình, sheet tuỳ chọn; sáng/tối; vi/en.
- Một hội thoại thật để kiểm tra gõ chữ không giật trên máy Android tầm trung.
