# Giai đoạn 7: Đăng nhập, lời mời qua liên kết và dọn dẹp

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
