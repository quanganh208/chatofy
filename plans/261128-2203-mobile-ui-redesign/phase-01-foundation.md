# Giai đoạn 1: Nền tảng

**PR:** `feat/mobile-ui-foundation` · **Phụ thuộc:** không

## Bối cảnh

- 27 file gọi `createTranslator(en)` ở cấp module, nên giao diện luôn là tiếng Anh dù tài khoản
  chọn tiếng Việt. Phiên đăng nhập đã có `user.locale`.
- `app/(app)/_layout.tsx` dùng `Tabs` mặc định với header mặc định; tab cuối là Cài đặt.
- Component dùng chung nằm ở hai chỗ: `src/components/ui` (Reusables, đã theo token) và
  `src/ui/components` (`StyleSheet`, cũ).

## Việc cần làm

1. **Ngôn ngữ giao diện**
   - `src/i18n/locale-provider.tsx`: chọn locale theo thứ tự `user.locale` → ngôn ngữ máy (nếu
     là vi/zh/en) → `en`; nhớ locale đã áp dụng lần trước để lần mở lạnh không nháy tiếng Anh.
   - Hook `useT()` trả về `Translate` của locale hiện tại; đổi locale vẽ lại toàn cây.
   - Số, ngày giờ và tên ngôn ngữ theo locale (`common.languageName.<code>`).
   - Thêm khoá còn thiếu cho chuỗi chỉ mobile có vào `en.ts`, `vi.ts`, `zh.ts` dưới nhánh
     `mobile.*`; chuỗi trùng nghĩa dùng lại khoá của web.
   - Style gate thêm luật: cấm `createTranslator(` trong `app/` và `src/components/` (cho phép
     trong provider và test).
2. **Khung điều hướng**
   - Tab bar 5 mục: Trang chủ, Dịch, Cuộc họp, Thư viện, Thêm (xem bảng trong `plan.md`). Icon
     lucide, nhãn luôn hiện, mục đang chọn là chữ đậm và icon mực (không tô nền accent), đường
     hairline phía trên, chiều cao tôn trọng safe area. Ở giai đoạn này Trang chủ, Thư viện và
     Thêm là khung trống dẫn tới màn hình cũ; các giai đoạn sau lấp nội dung.
   - Deep link: `chatofy://translate?mode=two-way`, `chatofy://conference/<id>`,
     `chatofy://history/<id>`, `chatofy://invite?token=…`, cùng các liên kết web tương ứng (App
     Links / Universal Links) nếu cấu hình domain cho phép.
   - Ẩn tab bar trong phòng họp và khi một cuộc hội thoại đang chạy (giống
     `useImmersiveChrome` của web).
   - Header: tiêu đề lớn kiểu app (28, đậm 600) thu về tiêu đề nhỏ khi cuộn; nút hành động bên
     phải là icon button 44px.
3. **Bộ component dùng chung** (NativeWind + token, re-skin theo bảng re-skin của guideline)
   - `ScreenHeader` (tiêu đề lớn), `Section` (tiêu đề nhỏ + hộp hairline, như nhóm cài đặt của
     web), `ListRow` (icon, tiêu đề, mô tả, giá trị, chevron, vuốt hành động), `IconButton`,
     `SegmentedControl` (nền giếng `surfaceRaised`, phần chọn nổi `sm`), `BottomSheet` (bề mặt
     nổi `lg`, tay nắm, đóng bằng vuốt), `EmptyState` (hoa sen dawn phía trên câu hướng dẫn,
     không sau chữ), `InlineNotice`, `Toast` (một host, góc dưới giữa, lỗi không tự tắt),
     `ConfirmSheet` thay `Alert` hệ thống cho thao tác không hoàn tác được.
   - Phản hồi rung nhẹ cho nút micro và thao tác vuốt (`expo-haptics`), tắt khi hệ thống giảm
     chuyển động.
   - Chuyển động theo token `motion` (120/200/320ms, các easing) qua Reanimated; tôn trọng
     `reduceMotion`.
4. **Native module, thêm một lần cho cả kế hoạch** (một lần build lại dev client):
   `expo-camera` (quét QR vào phòng họp), `expo-image-picker` (ảnh đại diện), `expo-haptics`,
   `expo-keep-awake`, `expo-sharing` + `expo-file-system` (tải xuống hội thoại),
   `expo-screen-orientation` (toàn màn hình), `expo-clipboard`. Khai báo quyền camera và thư viện
   ảnh với lời giải thích ba ngôn ngữ trong `app.json`. Hướng dẫn build lại trong README.
5. **Ghi lại quyết định thiết kế mobile** trong mục "Mobile" của `docs/design-guidelines.md`:
   mẫu nào của app di động được dùng, chỗ nào khác web (tiêu đề lớn, bottom sheet thay dialog,
   nút micro tròn là accent duy nhất của màn hình Dịch, nhóm hairline thay card) và lý do.

## Tệp

- Mới: `src/i18n/locale-provider.tsx`, `src/i18n/use-t.ts`, các component trong
  `src/components/ui/` nêu trên, test tương ứng.
- Sửa: `app/_layout.tsx`, `app/(app)/_layout.tsx`, `src/providers/app-providers.tsx`,
  `src/ui/navigation-colors.ts`, `src/design/style-gate*.ts`, `packages/i18n/src/{en,vi,zh}.ts`,
  `docs/design-guidelines.md`, `apps/mobile/README.md`.
- Xoá dần: `src/ui/components/*` khi màn hình cuối cùng thôi dùng (giai đoạn 6).

## Kiểm tra

- Unit test: chọn locale (tài khoản, máy, mặc định), đổi locale vẽ lại, gate cấm
  `createTranslator(`.
- `typecheck`, `test`, `lint` của mobile; `i18n-shared-keys.spec.ts`.
- Ảnh trên điện thoại: tab bar và header ở cả 4 tab, sáng/tối, vi/en.

## Rủi ro

- Đổi locale lúc đang chạy hội thoại làm vẽ lại cây: chặn đổi ngôn ngữ giao diện khi đang chạy,
  như web chặn đổi cặp ngôn ngữ.
- Tab bar tự vẽ có thể lệch safe area trên Android có thanh 3 nút: kiểm tra trên cả hai kiểu
  điều hướng.

## Hoàn tác

Revert PR; các giai đoạn sau chưa phụ thuộc vào `main`.
