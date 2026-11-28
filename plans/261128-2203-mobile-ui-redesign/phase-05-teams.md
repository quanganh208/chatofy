# Giai đoạn 5: Nhóm và không gian làm việc (mới trên mobile)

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
