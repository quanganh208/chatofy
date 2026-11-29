# Làm lại app mobile: giao diện mới, đủ tính năng như web

**Trạng thái:** đã làm đủ 7 giai đoạn, chờ review cuối và kiểm tra trên điện thoại · PR xếp chồng #414 → #420 → #422 → #423 → #424 → #425 → giai đoạn 7 · **Nhánh gốc:** `main` (`9a7afaf1`) · **Mỗi giai đoạn một PR**

## Kết quả mong muốn

App mobile (`apps/mobile`) làm được mọi việc web làm được, theo cách thuận tay nhất trên điện
thoại, và nhìn là biết cùng một sản phẩm với web và tiện ích Chrome.

- **Đủ tính năng như web:** dịch một chiều và hai chiều, lịch sử (tìm, đổi tên, xoá, tải xuống,
  nghe lại, biên bản), bảng thuật ngữ, ngữ cảnh AI, nhóm và không gian làm việc (thành viên, vai
  trò, lời mời, thư viện dùng chung), họp video có dịch, cài đặt và thanh toán.
- **Mẫu tương tác của app di động:** tab bar, tiêu đề lớn, bottom sheet, nút micro lớn ở vùng
  ngón cái, vuốt để xoá, kéo để làm mới, quét QR bằng camera, chia sẻ qua share sheet, rung nhẹ.
- **Giữ nét đặc trưng của web:** nền stone ấm, mực đen là màu hành động duy nhất, sắc dawn của
  hoa sen chỉ để trang trí, Be Vietnam Pro, bản dịch là chữ lớn nhất trên màn hình dịch, một nút
  accent mỗi trạng thái màn hình, không quá hai bề mặt nổi.
- **Ba ngôn ngữ giao diện** (vi, en, zh) theo ngôn ngữ của tài khoản, dùng chung từ điển
  `@chatofy/i18n` với web.

## Kiến trúc thông tin: 5 tab

| Tab           | Nội dung                                                                                                                                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Trang chủ** | Không gian làm việc đang dùng (cá nhân / nhóm); ba lối vào lớn: Dịch một chiều, Dịch hai chiều, Họp video (tạo / tham gia bằng mã hoặc quét QR); hội thoại gần đây; số dư credit và gói; ngữ cảnh AI và bảng thuật ngữ đang bật; lời mời nhóm đang chờ |
| **Dịch**      | Một màn hình, chuyển chế độ một chiều / hai chiều bằng segmented control; chọn ngữ cảnh AI và bảng thuật ngữ cho phiên; cỡ chữ; chế độ toàn màn hình (xoay ngang) cho phụ đề lớn                                                                       |
| **Cuộc họp**  | Sảnh, phòng họp, màn kết thúc có biên bản                                                                                                                                                                                                              |
| **Thư viện**  | Hai mục như nhóm Library của web: Lịch sử và Bảng thuật ngữ                                                                                                                                                                                            |
| **Thêm**      | Hồ sơ, gói và credit, rồi Cài đặt như web: Chung, Dịch, Nhóm, Ngữ cảnh AI, Tài khoản, Thanh toán                                                                                                                                                       |

## Ràng buộc

- Mọi giá trị lấy từ token trong `packages/ui/src/tokens.ts`; style gate
  (`src/design/style-gate.test.ts`) vẫn chạy và được siết thêm, không nới.
- Dùng lại API và hợp đồng sẵn có (`@chatofy/api-client`, `@chatofy/types`, `/ws/translate`,
  `/ws/conference`); không đổi API trừ khi một tính năng web không có endpoint dùng được từ app
  (khi đó nêu trong PR và hỏi trước).
- Lời văn theo `docs/copy-voice-and-terminology.md` và mục "Copy register" của
  `docs/design-guidelines.md`.
- **Mọi native module mới được thêm cùng lúc ở giai đoạn 1** (camera, chọn ảnh, rung, giữ màn
  hình sáng, chia sẻ tệp, xoay màn hình) để dev build trên điện thoại chỉ phải build lại một lần.
- Máy phát triển không có Android SDK: mỗi giai đoạn được kiểm tra bằng ảnh chụp trên điện thoại
  thật của chủ dự án, cả sáng và tối, ít nhất tiếng Việt và tiếng Anh.

## Ngoài phạm vi

- Cửa sổ phụ đề nổi (Picture-in-Picture) của web: chế độ toàn màn hình thay thế trên điện thoại.
- Trang tải tiện ích Chrome và các trang marketing.
- Thay đổi design system của web hay tiện ích.

## Các giai đoạn

| #   | Giai đoạn                                                                          | PR / nhánh                   | Phụ thuộc |
| --- | ---------------------------------------------------------------------------------- | ---------------------------- | --------- |
| 1   | [Nền tảng: i18n, 5 tab, bộ component, native module](phase-01-foundation.md)       | `feat/mobile-ui-foundation`  | —         |
| 2   | [Trang chủ và màn hình Dịch](phase-02-home-and-translate.md)                       | `feat/mobile-home-translate` | 1         |
| 3   | [Thư viện: Lịch sử và Bảng thuật ngữ](phase-03-library.md)                         | `feat/mobile-library`        | 1         |
| 4   | [Thêm: Cài đặt, Ngữ cảnh AI, Tài khoản, Thanh toán](phase-04-more-and-settings.md) | `feat/mobile-settings`       | 1         |
| 5   | [Nhóm và không gian làm việc](phase-05-teams.md)                                   | `feat/mobile-teams`          | 3, 4      |
| 6   | [Cuộc họp](phase-06-meetings.md)                                                   | `feat/mobile-meetings`       | 1         |
| 7   | [Đăng nhập, lời mời qua liên kết, dọn dẹp](phase-07-auth-and-cleanup.md)           | `feat/mobile-auth`           | 1–6       |

Giai đoạn 2, 3, 4 và 6 độc lập với nhau sau khi giai đoạn 1 vào `main`.

## Tiêu chí hoàn thành (toàn kế hoạch)

1. Bảng đối chiếu tính năng web ↔ mobile trong `apps/mobile/README.md` không còn dòng "chưa có"
   ngoài những mục ghi ở Ngoài phạm vi.
2. `LEGACY_STYLE_FILES` trong style gate rỗng: không màn hình nào còn `StyleSheet` hay màu từ
   `useTheme()`.
3. Không còn `createTranslator(en)` cố định trong `app/` và `src/components/`; ba từ điển có đủ
   khoá (`i18n-shared-keys.spec.ts` qua).
4. Mỗi trạng thái màn hình có tối đa một nút accent và hai bề mặt nổi (gate tĩnh qua).
5. Bảng "State inventory" và mục "Mobile" của `docs/design-guidelines.md` cập nhật cho mọi màn
   hình mobile.
6. Ảnh chụp trên điện thoại thật cho mọi màn hình, sáng và tối, vi và en, được chủ dự án duyệt.
7. `pnpm --filter mobile typecheck`, `test`, `lint` sạch ở mỗi PR.
