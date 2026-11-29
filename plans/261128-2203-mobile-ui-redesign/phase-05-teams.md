# Giai đoạn 5: Nhóm và không gian làm việc (mới trên mobile)

> **Đã làm** (PR `feat/mobile-teams`): bộ chuyển Cá nhân / nhóm ở Trang chủ, Thư viện và Ngữ cảnh AI (nhớ trên máy, tự về Cá nhân khi nhóm không còn); bảng thuật ngữ và ngữ cảnh AI đọc / ghi theo không gian đang chọn, giới hạn theo nhóm, "chỉ xem" theo `canEdit`; Thêm › Nhóm: danh sách, tạo, đổi tên, xoá (gõ tên để xác nhận), rời nhóm, thành viên (đổi vai trò, xoá theo quyền), mời qua email kèm vai trò, lời mời đang chờ và thu hồi; màn chấp nhận lời mời mở từ `chatofy://invite?token=…` hoặc dán liên kết email, đủ các trường hợp bị từ chối như trang `/invite` của web. **Khác kế hoạch:** lời mời không hiện ở Trang chủ, vì API không có danh sách lời mời gửi tới mình (lời mời chỉ đi qua liên kết một lần trong email); thay bằng ô dán liên kết ở Thêm › Nhóm. Giữ lời mời qua bước đăng nhập ở giai đoạn 7. **Chốt (2026-11-29):** không thêm endpoint "lời mời gửi tới tôi". Web cũng không có danh sách này; lời mời là liên kết dùng một lần, chỉ lưu mã băm, và gắn với địa chỉ email (xem `docs/architecture/teams-and-shared-libraries.md`). Một danh sách kèm nút chấp nhận theo id sẽ đổi mô hình bảo mật đó ở cả API, web và mobile, trong khi mobile đã ngang web.

**PR:** `feat/mobile-teams` · **Phụ thuộc:** giai đoạn 3 và 4

Theo `docs/architecture/teams-and-shared-libraries.md`: nhóm có vai trò chủ nhóm, quản trị và
thành viên; lịch sử, phòng họp và credit luôn là của cá nhân.

## Việc cần làm

1. **Bộ chuyển không gian làm việc** ở Trang chủ và đầu Thư viện: Cá nhân và các nhóm; thư viện
   (ngữ cảnh AI, bảng thuật ngữ) đi theo không gian đang chọn, như web.
2. **Cài đặt › Nhóm:** tạo nhóm, đổi tên, xoá (chỉ chủ nhóm, qua `ConfirmSheet`); danh sách thành
   viên với vai trò; đổi vai trò, xoá thành viên theo quyền.
3. **Lời mời:** mời qua email với vai trò; danh sách lời mời đang chờ, thu hồi; người được mời thấy
   lời mời ở Trang chủ và chấp nhận trong app (xem trước tên nhóm, người mời, vai trò; từ chối khi
   đăng nhập bằng email khác, như web).
4. **Thư viện dùng chung:** bảng thuật ngữ và ngữ cảnh AI của nhóm hiện trong Thư viện / Cài đặt
   khi chọn nhóm; quyền sửa theo vai trò.

## Tệp

Mới: `src/teams/*`, `app/(app)/more/team/*`; sửa trang chủ, Thư viện, Ngữ cảnh AI để đọc không gian
đang chọn.

## Kiểm tra

- Unit test: quyền theo vai trò, chuyển không gian làm việc đổi đúng thư viện.
- Ảnh: bộ chuyển, quản lý nhóm, mời, chấp nhận lời mời; sáng/tối; vi/en.
- Mời một tài khoản thứ hai từ web, chấp nhận trên điện thoại, thấy bảng thuật ngữ của nhóm.
