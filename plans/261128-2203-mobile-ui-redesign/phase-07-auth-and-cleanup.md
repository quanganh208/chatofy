# Giai đoạn 7: Đăng nhập, lời mời qua liên kết và dọn dẹp

> **Đã làm** (PR `feat/mobile-auth-polish`): đầu trang xác thực có hoa sen và câu khẩu hiệu của web; ô nhập có icon theo loại, nút hiện/ẩn mật khẩu, yêu cầu độ dài mật khẩu ở đăng ký và đặt lại; nút gửi có spinner; lời mời mở khi chưa đăng nhập được giữ qua đăng nhập và đăng ký (`next` mang theo `?token=`); dòng đang nói gõ từng ký tự bằng engine của web, đã chuyển `smooth-text-reveal` và `text-morph-diff` sang `@chatofy/realtime-client` (web import từ đó; fallback khi không có `Intl.Segmenter`); màn khởi động và `+not-found` theo token và ba ngôn ngữ; `LEGACY_STYLE_FILES` rỗng; README có bảng đối chiếu web ↔ mobile; design guidelines có mục Mobile cập nhật và bảng State inventory cho mobile. **Còn lại cho lần sau:** toast có Hoàn tác, tải Markdown / SRT, nghe lại bản ghi âm, mã QR trong phòng họp; rà lời văn ba ngôn ngữ chỉ làm cho chuỗi mới.

**PR:** `feat/mobile-auth` · **Phụ thuộc:** giai đoạn 1–6

## Việc cần làm

1. **Cụm xác thực** (đăng nhập, đăng ký, quên / đặt lại mật khẩu, xác thực email): đầu trang có hoa
   sen và tagline của web, biểu mẫu trên nền trang, ô nhập có icon và nút hiện mật khẩu, yêu cầu
   mật khẩu ở đăng ký, nút gửi là accent duy nhất kèm spinner, đăng nhập Google; bàn phím không che
   nút gửi.
2. **Mở lời mời từ liên kết** khi chưa đăng nhập: giữ lời mời qua bước đăng nhập / đăng ký rồi
   quay lại màn hình chấp nhận, như trang `/invite` của web.
3. **Dòng đang nói gõ từng ký tự:** chuyển `smooth-text-reveal` và `text-morph-diff` của web vào một package dùng chung (kèm fallback khi Hermes không có `Intl.Segmenter`), dùng ở web và mobile, cùng giới hạn tốc độ và tôn trọng giảm chuyển động.
4. **Màn hình khởi động và `+not-found`** theo cùng phong cách; bỏ chuỗi tiếng Anh cứng.
5. **Dọn dẹp:**
   - `LEGACY_STYLE_FILES` rỗng; xoá `src/ui/components/*` không còn dùng.
   - Bảng đối chiếu tính năng web ↔ mobile trong `apps/mobile/README.md`.
   - Cập nhật mục "Mobile" và bảng "State inventory" trong `docs/design-guidelines.md`.
   - Rà lời văn ba ngôn ngữ theo `docs/copy-voice-and-terminology.md`.

## Kiểm tra

- Ảnh toàn bộ cụm xác thực và luồng mở lời mời khi chưa đăng nhập; sáng/tối; vi/en/zh.
- Toàn bộ tiêu chí hoàn thành trong [plan.md](plan.md).
