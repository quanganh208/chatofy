# Giai đoạn 3: Thư viện (Lịch sử và Bảng thuật ngữ)

> **Đã làm** (PR `feat/mobile-library`): hai kệ Lịch sử / Bảng thuật ngữ bằng segmented control; danh sách nhóm theo ngày, tìm không dấu, tải thêm, kéo làm mới; chi tiết có hai thẻ Bản chép lời / Biên bản (tạo, tạo lại, đủ bốn nhóm); đổi tên, chia sẻ bản chép lời (văn bản) và xoá qua sheet, mở bằng nhấn giữ dòng hoặc menu header; bảng thuật ngữ cá nhân: tạo, bật/tắt dùng khi dịch, lọc, thêm / sửa / xoá mục, xoá bảng, chế độ chỉ xem. **Khác kế hoạch:** nhấn giữ thay cho vuốt trái (một cử chỉ cho cả ba thao tác). **Dời lại:** nghe lại bản ghi âm và nhấn thời điểm (cần module âm thanh native, làm cùng lần build lại dev client); tải Markdown / SRT (giai đoạn 7, cùng việc chuyển bộ xuất của web vào package dùng chung); bảng thuật ngữ của nhóm (giai đoạn 5).

**PR:** `feat/mobile-library` · **Phụ thuộc:** giai đoạn 1

Tab Thư viện có hai mục chuyển bằng segmented control ở đầu: Lịch sử và Bảng thuật ngữ, như
nhóm Library trên sidebar web.

## Lịch sử (làm lại và bổ sung)

1. **Danh sách:** tìm kiếm không dấu, nhóm theo Hôm nay / Hôm qua / ngày, dòng có tiêu đề, câu
   đầu, chế độ, cặp ngôn ngữ, thời lượng, số lượt; vuốt trái để xoá (qua `ConfirmSheet`), kéo để
   làm mới, tải thêm khi cuộn.
2. **Chi tiết:** hai thẻ như web.
   - Bản chép lời: từng lượt với thời điểm, người nói, câu gốc, bản dịch; nhấn thời điểm để nghe
     từ đó; thanh nghe lại bản ghi âm.
   - Biên bản (**mới trên mobile**): tạo / tạo lại, tóm tắt, ý chính, quyết định, việc cần làm kèm
     người phụ trách và hạn; sao chép.
3. **Thao tác** (menu ở header): đổi tên (sheet), xoá, tải xuống / chia sẻ bản chép lời qua share
   sheet theo các định dạng web hỗ trợ.
4. **Trạng thái:** khung xương khi tải, trống, không có kết quả, lỗi tải có Thử lại, ngoại tuyến,
   biên bản đang tạo / lỗi.

## Bảng thuật ngữ (mới trên mobile)

1. Danh sách bảng thuật ngữ (cá nhân và của nhóm đang chọn), công tắc "Dùng khi dịch", ngôn ngữ
   nguồn, số mục.
2. Chi tiết một bảng: thêm / sửa / xoá mục (gốc, bản dịch, ngôn ngữ đích, ghi chú) trong sheet;
   tìm trong bảng; quyền sửa theo vai trò trong nhóm.
3. Tạo bảng mới (sheet), đổi tên, xoá; trạng thái trống có hướng dẫn như web.

## Tệp

`app/(app)/history/*` (stack: lịch sử, chi tiết, `glossary/`, `glossary/[glossaryId]`; giữ đường dẫn `/history` để liên kết cũ không gãy), `src/history/*`, mới:
`src/glossary/*`. Xoá dòng `history/*` khỏi `LEGACY_STYLE_FILES`.

## Kiểm tra

- Unit test: nhóm theo ngày theo locale, định dạng tải xuống, quy tắc quyền sửa bảng thuật ngữ.
- Ảnh: danh sách, tìm không dấu, chi tiết hai thẻ, biên bản, bảng thuật ngữ và một mục; sáng/tối;
  vi/en.
- Bật một bảng thuật ngữ rồi dịch một câu có thuật ngữ để thấy bản dịch dùng đúng thuật ngữ.
