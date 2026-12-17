# Mở HTML do md-sang-word-html.mjs sinh ra bằng Word, hoàn thiện và lưu thành .docx (kèm bản PDF để kiểm tra).
# Việc làm: đặt khổ A4 và lề, chèn trang bìa theo mẫu, dựng mục lục / danh mục hình / danh mục bảng, dựng công thức có
# số, nhúng ảnh vào file, chia section để đánh số trang (La Mã cho phần đầu, Ả Rập từ Chương 1) và ghi đầu/chân trang
# theo phụ lục QĐ 4228/QĐ-HV (30/11/2026), cập nhật trường.
# File lưu UTF-8 có BOM để Windows PowerShell 5.1 đọc đúng tiếng Việt.
param(
  [Parameter(Mandatory = $true)][string]$Html,
  [Parameter(Mandatory = $true)][string]$Docx,
  [string]$Pdf,
  [string]$TrangBia = (Join-Path $PSScriptRoot 'trang-bia.docx')
)
$ErrorActionPreference = 'Stop'

function Find-Marker($doc, [string]$marker) {
  $r = $doc.Content
  $f = $r.Find
  $f.ClearFormatting()
  $f.Text = $marker
  $f.Forward = $true
  $f.Wrap = 0
  if ($f.Execute()) { return $r }
  return $null
}

# Thay doan chua dau @@...@@ bang mot vung rong (giu dau ngat doan) va tra ve vung do.
function Clear-MarkerParagraph($doc, [string]$marker) {
  $hit = Find-Marker $doc $marker
  if (-not $hit) { throw "Khong tim thay $marker" }
  $p = $hit.Paragraphs.Item(1).Range
  $r = $doc.Range($p.Start, $p.End - 1)
  $r.Text = ''
  return $r
}

$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
  $doc = $word.Documents.Open($Html, $false, $false, $false)
  $doc.ActiveWindow.View.Type = 3   # wdPrintView
  try { $doc.SetCompatibilityMode(15) } catch { }

  # Kho A4, le tren 2 cm, duoi 2 cm, trai 3 cm, phai 2 cm.
  foreach ($sec in $doc.Sections) {
    $ps = $sec.PageSetup
    $ps.PageWidth = $word.CentimetersToPoints(21)
    $ps.PageHeight = $word.CentimetersToPoints(29.7)
    $ps.TopMargin = $word.CentimetersToPoints(2)
    $ps.BottomMargin = $word.CentimetersToPoints(2)
    $ps.LeftMargin = $word.CentimetersToPoints(3)
    $ps.RightMargin = $word.CentimetersToPoints(2)
    $ps.HeaderDistance = $word.CentimetersToPoints(1)   # header/footer 1,0 cm theo phụ lục
    $ps.FooterDistance = $word.CentimetersToPoints(1)
  }

  # Kiem tra cac style tu HTML da duoc tao dung ten (danh muc hinh/bang dua vao ten style).
  foreach ($name in @('Chu thich hinh', 'Chu thich bang', 'Tieu de trang', 'Tieu de danh muc', 'Van ban', 'Dong ke')) {
    try { $null = $doc.Styles.Item($name) } catch { throw "Thieu style '$name' sau khi mo HTML" }
  }
  $normal = $doc.Styles.Item(-1)   # wdStyleNormal
  $normal.Font.Name = 'Times New Roman'
  $normal.Font.Size = 13

  # Nhung anh vao file thay vi lien ket toi file PNG.
  $linked = 0
  for ($i = $doc.InlineShapes.Count; $i -ge 1; $i--) {
    $s = $doc.InlineShapes.Item($i)
    if ($s.LinkFormat) {
      $s.LinkFormat.SavePictureWithDocument = $true
      $s.LinkFormat.BreakLink()
      $linked++
    }
  }
  Write-Output "anh da nhung: $linked / $($doc.InlineShapes.Count)"

  # Trang bìa theo mẫu (khung hoa văn, logo, bảng thông tin) từ trang-bia.docx (tạo bằng tao-trang-bia.ps1).
  $r = Clear-MarkerParagraph $doc '@@BIA@@'
  $start = $r.Start
  $before = $doc.Content.End
  $r.InsertFile($TrangBia)
  $bia = $doc.Range($start, $start + ($doc.Content.End - $before))
  $bia.ParagraphFormat.SpaceBefore = 0
  $bia.ParagraphFormat.SpaceAfter = 0
  # Đoạn cuối ("Hà Nội - năm") nhận định dạng của đoạn đánh dấu: căn giữa lại cho giống mẫu.
  $bia.Paragraphs.Item($bia.Paragraphs.Count).Alignment = 1
  # Mẫu 2: dòng "HÀ NỘI - năm" nằm sát đáy khung.
  $bia.Paragraphs.Item($bia.Paragraphs.Count).SpaceBefore = 150
  Write-Output "trang bia: $($bia.Paragraphs.Count) doan, $($doc.Shapes.Count) khung"

  # Bảng chữ viết tắt: HTML để cột Tiếng Anh rộng thừa, cột Tiếng Việt hẹp nên nhiều dòng xuống hàng. Đặt cứng
  # độ rộng 2,0 / 6,6 / 7,4 cm (tổng 16 cm = vùng chữ) để mỗi mục gần như chỉ một dòng.
  foreach ($t in $doc.Tables) {
    if ($t.Cell(1, 1).Range.Text -like 'Từ viết tắt*') {
      $t.AllowAutoFit = $false
      $cw = 2.0, 6.6, 7.4
      for ($c = 1; $c -le 3; $c++) {
        $col = $t.Columns.Item($c)
        $col.PreferredWidthType = 3   # wdPreferredWidthPoints
        $col.PreferredWidth = $word.CentimetersToPoints($cw[$c - 1])
        $col.Width = $word.CentimetersToPoints($cw[$c - 1])
      }
      break
    }
  }

  # Cong thuc: van ban UnicodeMath -> phuong trinh Word.
  $eq = 0
  while ($true) {
    $hit = Find-Marker $doc '@@EQ@@'
    if (-not $hit) { break }
    $p = $hit.Paragraphs.Item(1).Range
    $r = $doc.Range($p.Start, $p.End - 1)
    # "@@EQ@@(1.1)@@<UnicodeMath>": số công thức đi sau dấu "#" để Word đặt nó sát lề phải.
    $m = [regex]::Match($r.Text, '^@@EQ@@(\([0-9.]+\))@@(.*)$')
    if (-not $m.Success) { throw "Cong thuc sai dinh dang: $($r.Text)" }
    $r.Text = $m.Groups[2].Value + '#' + $m.Groups[1].Value
    $null = $doc.OMaths.Add($r)
    $r.OMaths.Item(1).BuildUp()
    $eq++
  }
  Write-Output "cong thuc: $eq"

  # Muc luc: Heading 1-3 cung cac trang "DANH MUC ..." (theo mau); muc con cua MO DAU khong co cap de muc nen khong vao.
  # Danh muc hinh/bang lay chu thich vao cap 9 (style TOC 9) de khong dung chung dinh dang dam cua cap 1.
  $r = Clear-MarkerParagraph $doc '@@TOC@@'
  $null = $doc.Fields.Add($r, -1, 'TOC \o "1-3" \h \z \t "Tieu de danh muc,1"', $false)
  $r = Clear-MarkerParagraph $doc '@@TOF_HINH@@'
  $null = $doc.Fields.Add($r, -1, 'TOC \h \z \t "Chu thich hinh,9"', $false)
  $r = Clear-MarkerParagraph $doc '@@TOF_BANG@@'
  $null = $doc.Fields.Add($r, -1, 'TOC \h \z \t "Chu thich bang,9"', $false)
  foreach ($lv in -20, -21, -22, -28) {   # wdStyleTOC1..3, wdStyleTOC9
    $st = $doc.Styles.Item($lv)
    # Chỉ cấp 1 (tên chương, mở đầu, kết luận...) in đậm; cấp 2, 3 và danh mục hình/bảng chữ thường.
    # Cấp 1 vốn đã in hoa trong văn bản; không bật AllCaps vì số trang La Mã (i, ii...) cũng sẽ bị in hoa.
    $st.Font.Name = 'Times New Roman'; $st.Font.Size = 12
    $st.Font.Bold = ($lv -eq -20); $st.Font.AllCaps = $false
    if ($lv -eq -28) { $st.ParagraphFormat.LeftIndent = 0 }
    $st.ParagraphFormat.SpaceBefore = 0; $st.ParagraphFormat.SpaceAfter = 0
    $st.ParagraphFormat.LineSpacingRule = 4; $st.ParagraphFormat.LineSpacing = 13   # exactly 13 pt: muc luc va danh muc gon
  }

  # Chia section theo phụ lục: (1) bìa, phân công, lời cam đoan: không in số trang; (2) Lời cảm ơn đến Danh mục các
  # hình vẽ: số La Mã i, ii, iii...; (3) từ Chương 1: số 1, 2, 3... Mỗi phần cấp 1 từ Chương 1 là một section để đầu trang
  # ghi đúng tên chương.
  $targets = @()
  foreach ($p in $doc.Paragraphs) {
    $st = $p.Style.NameLocal
    if ($st -eq 'Heading 1' -or ($st -eq 'Tieu de danh muc' -and $p.Range.Text.Trim() -eq 'LỜI CẢM ƠN')) {
      $targets += $p.Range.Start
    }
  }
  [array]::Reverse($targets)
  foreach ($pos in $targets) {
    $prev = $doc.Range($pos - 1, $pos - 1).Paragraphs.Item(1)   # đoạn ngay trước tiêu đề
    $doc.Range($pos, $pos).InsertBreak(2)   # wdSectionBreakNextPage
    # Dấu ngắt section tạo một đoạn riêng; nếu để nguyên, đoạn đó có thể rơi sang một trang trắng khi trang trước đã
    # đầy. Cho nó mang định dạng của đoạn trước rồi xoá dấu xuống dòng của đoạn trước: dấu ngắt nằm ngay cuối đoạn đó.
    $brk = $doc.Range($pos, $pos).Paragraphs.Item(1)
    $brk.Style = $prev.Style
    $brk.Format = $prev.Format
    if ($doc.Range($pos - 1, $pos).Text -ne "`r") { throw "Khong noi duoc dau ngat section tai $pos" }
    $doc.Range($pos - 1, $pos).Delete() | Out-Null
    $doc.Range($pos, $pos).Paragraphs.Item(1).PageBreakBefore = 0   # tiêu đề đã sang trang nhờ section mới
  }

  $textWidth = $word.CentimetersToPoints(16)
  $nguoiLam = 'Nguyễn Việt Tú, Nguyễn Mạc Quang Anh – D22CNPM02'
  $vi = [Globalization.CultureInfo]::GetCultureInfo('vi-VN')
  for ($k = 1; $k -le $doc.Sections.Count; $k++) {
    $sec = $doc.Sections.Item($k)
    $sec.PageSetup.DifferentFirstPageHeaderFooter = [int]($k -eq 1) * -1   # trang bìa không có đầu/chân trang
    $hdr = $sec.Headers.Item(1)
    $ftr = $sec.Footers.Item(1)
    if ($k -gt 1) { $hdr.LinkToPrevious = $false; $ftr.LinkToPrevious = $false }

    # Đầu trang: trái "Đồ án tốt nghiệp Đại học", phải chương và tên chương (phần đầu để trống), kẻ một đường dưới.
    $right = ''
    if ($k -ge 3) {
      foreach ($p in $sec.Range.Paragraphs) {
        if ($p.Style.NameLocal -eq 'Heading 1') { $right = $p.Range.Text.Trim(); break }
      }
      $low = $right.ToLower($vi)
      $right = $low.Substring(0, 1).ToUpper($vi) + $low.Substring(1)
      # "Chương 1. tổng quan..." → viết hoa chữ đầu của tên chương sau số chương.
      $mm = [regex]::Match($right, '^(Chương \d+\. )(.)(.*)$')
      if ($mm.Success) { $right = $mm.Groups[1].Value + $mm.Groups[2].Value.ToUpper($vi) + $mm.Groups[3].Value }
    }
    $h = $hdr.Range
    $h.Text = "Đồ án tốt nghiệp Đại học`t$right"
    $h.Font.Name = 'Times New Roman'; $h.Font.Size = 11; $h.Font.Bold = $false; $h.Font.Italic = $false
    $h.ParagraphFormat.Alignment = 0
    $h.ParagraphFormat.SpaceBefore = 0; $h.ParagraphFormat.SpaceAfter = 0
    $h.ParagraphFormat.LineSpacingRule = 0   # đơn
    $h.ParagraphFormat.TabStops.ClearAll()
    $null = $h.ParagraphFormat.TabStops.Add($textWidth, 2)   # wdAlignTabRight
    $line = $h.ParagraphFormat.Borders.Item(-3)   # wdBorderBottom
    $line.LineStyle = 1; $line.LineWidth = 12; $line.Color = 0   # nét liền 1,5 pt, màu đen

    # Chân trang: trái tên sinh viên và lớp, phải số trang (section 1 không in số).
    $f = $ftr.Range
    $f.Text = "$nguoiLam`t"
    $f.Font.Name = 'Times New Roman'; $f.Font.Size = 11; $f.Font.Bold = $false; $f.Font.Italic = $false
    $f.ParagraphFormat.Alignment = 0
    $f.ParagraphFormat.SpaceBefore = 0; $f.ParagraphFormat.SpaceAfter = 0
    $f.ParagraphFormat.LineSpacingRule = 0
    $f.ParagraphFormat.TabStops.ClearAll()
    $null = $f.ParagraphFormat.TabStops.Add($textWidth, 2)
    $nums = $ftr.PageNumbers
    if ($k -ge 2) {
      $at = $ftr.Range
      $at.SetRange($at.End - 1, $at.End - 1)
      $null = $at.Fields.Add($at, 33)   # wdFieldPage
      $nums.NumberStyle = if ($k -eq 2) { 2 } else { 0 }   # La Mã thường / Ả Rập
      $nums.RestartNumberingAtSection = ($k -le 3)
      if ($k -le 3) { $nums.StartingNumber = 1 }
    }
    if ($k -eq 1) {
      $sec.Headers.Item(2).Range.Text = ''   # wdHeaderFooterFirstPage
      $sec.Footers.Item(2).Range.Text = ''
    }
  }
  Write-Output "section: $($doc.Sections.Count)"

  $doc.Repaginate()
  $null = $doc.Fields.Update()
  foreach ($t in $doc.TablesOfContents) { $t.Update() }
  $doc.Repaginate()
  $null = $doc.Fields.Update()
  # Danh muc bang/hinh chep ca chu dam cua nhan "Bang x.y." tu chu thich; bo dam de ca dong chu thuong nhu style TOC 9.
  # (Cap nhat lai truong trong Word se dam lai nhan; chay lai script nay de sua.)
  foreach ($k in 2..$doc.TablesOfContents.Count) { $doc.TablesOfContents.Item($k).Range.Font.Bold = $false }

  $doc.SaveAs2($Docx, 16)   # wdFormatDocumentDefault (.docx)
  Write-Output "so trang: $($doc.ComputeStatistics(2))"
  if ($Pdf) { $doc.ExportAsFixedFormat($Pdf, 17) }   # wdExportFormatPDF
  $doc.Close($false)
  Write-Output "da luu: $Docx"
}
finally {
  $word.Quit()
  [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word)
}
