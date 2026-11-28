# Giai đoạn 4: Thêm (Cài đặt, Ngữ cảnh AI, Tài khoản, Thanh toán)

> **Đã làm** (PR `feat/mobile-more`): trang Thêm (danh tính, credit, các mục theo thứ tự tab web, đăng xuất qua sheet, phiên bản app); Chung (ngôn ngữ giao diện, giao diện bằng ô, đồng bộ và đặt lại); Dịch (ngôn ngữ, ngữ cảnh AI mặc định, đọc to và giọng, micro); Ngữ cảnh AI (danh sách, soạn, xoá, liên kết bảng thuật ngữ, giọng văn) và **chọn ngữ cảnh ngay ở màn Dịch, gửi vào phiên như web**; Tài khoản (ảnh: chọn, cắt vuông, thu 128px WebP; đổi mật khẩu và nhận phiên mới); Thanh toán (số dư, Miễn phí / Pro, nạp thêm, thẻ qua Polar trong trình duyệt của app, VietQR hiện mã trong app và theo dõi đơn, lịch sử theo ngày, cổng quản lý gói). **Khác kế hoạch:** tên nhánh `feat/mobile-more`; báo lỗi / đã lưu bằng dòng thông báo tại chỗ thay cho toast có Hoàn tác (mobile chưa có hệ toast; để giai đoạn 7). **Không làm:** đăng xuất mọi thiết bị và xoá tài khoản, vì web không có. Mục Nhóm ở giai đoạn 5.

**PR:** `feat/mobile-settings` · **Phụ thuộc:** giai đoạn 1

## Bối cảnh

`app/(app)/settings.tsx` và `src/billing/credits-summary.tsx` là `StyleSheet`. Web chia Cài đặt
thành Chung, Dịch, Nhóm, Ngữ cảnh AI, Tài khoản, Thanh toán (`settings-tab-ids.ts`).

## Việc cần làm

1. **Trang Thêm:** hàng danh tính (ảnh, tên, email, nhãn gói; Pro trên nền dawn như web), dải
   credit, rồi danh sách dẫn vào các trang con theo đúng thứ tự tab của web; cuối là Trợ giúp,
   Đăng xuất (qua `ConfirmSheet`) và phiên bản app. Mục Nhóm làm ở giai đoạn 5.
2. **Chung:** ngôn ngữ giao diện (vi/en/zh, khoá khi đang dịch), giao diện chọn bằng ô hình
   (Sáng / Tối / Theo hệ thống), đồng bộ tuỳ chọn giữa các thiết bị.
3. **Dịch:** cặp ngôn ngữ mặc định cho từng chế độ, ngữ cảnh AI mặc định, đọc bản dịch, giọng, âm
   lượng, xử lý âm thanh micro (lọc ồn, khử vọng, tự cân âm lượng).
4. **Ngữ cảnh AI (mới trên mobile):** danh sách, tạo / sửa (chủ đề, từ khoá, văn phong, bảng thuật
   ngữ liên kết) trong một trang soạn có nút Lưu là accent duy nhất khi đang soạn, xoá.
5. **Tài khoản:** đổi tên, ảnh đại diện (chọn ảnh, cắt vuông), đổi mật khẩu, đăng xuất khỏi mọi
   thiết bị, xoá tài khoản nếu web có.
6. **Thanh toán:** số dư và thanh chia, so sánh gói Miễn phí / Pro, gói nạp thêm, chọn phương thức
   (thẻ qua Polar mở trình duyệt trong app; VietQR hiện mã QR ngay trong app, có lưu ảnh mã và
   theo dõi trạng thái thanh toán), lịch sử sử dụng theo ngày (dấu trừ thật, cộng thêm màu xanh).
   Các quy tắc accent của Billing trên web giữ nguyên.
7. Mỗi thay đổi lưu ngay và báo một toast có Hoàn tác, như web.

## Tệp

`app/(app)/settings.tsx` → `app/(app)/more/*` (stack), `src/billing/*`, mới: `src/ai-context/*`,
`src/account/*`. Xoá dòng tương ứng khỏi `LEGACY_STYLE_FILES`.

## Kiểm tra

- Unit test: quy tắc accent Billing (Miễn phí / Pro / đóng thanh toán), lịch sử sử dụng theo ngày,
  bản nháp ngữ cảnh AI.
- Ảnh: trang Thêm, từng trang con, Pro và Miễn phí, VietQR; sáng/tối; vi/en.
- Đổi ngôn ngữ giao diện: toàn app đổi ngay, và web đọc được lựa chọn đó.
- Một lần nạp thử ở chế độ test của cổng thanh toán (không dùng tiền thật).
