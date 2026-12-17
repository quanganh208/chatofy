# Sửa cong-cu/trang-bia.docx (do tao-trang-bia.ps1 tạo) cho khớp Mẫu 2 "Trang bìa phụ" của phụ lục kèm Quyết định
# 4228/QĐ-HV ngày 30/11/2026: bỏ dòng tên khoa, "ĐỒ ÁN TỐT NGHIỆP ĐẠI HỌC", dòng "Đề tài: “...”", khối giảng viên và
# "Sinh viên/Nhóm sinh viên thực hiện" với từng dòng Mã SV / Họ và tên, dòng cuối "HÀ NỘI - 2026".
# Chạy một lần sau tao-trang-bia.ps1. File lưu UTF-8 có BOM để Windows PowerShell 5.1 đọc đúng tiếng Việt.
param([Parameter(Mandatory = $true)][string]$Bia)
$ErrorActionPreference = 'Stop'

function Get-Body($doc, [string]$text) {
  foreach ($p in $doc.Paragraphs) {
    if ($p.Range.Text.Trim() -eq $text) { return $doc.Range($p.Range.Start, $p.Range.End - 1) }
  }
  throw "Không tìm thấy đoạn '$text' trên trang bìa"
}

$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
  $doc = $word.Documents.Open($Bia)

  # Mẫu chỉ có tên Bộ và Học viện, kèm một đường gạch bên dưới.
  $khoa = Get-Body $doc 'KHOA CÔNG NGHỆ THÔNG TIN 1'
  $khoa.Text = '----------------------------------------'
  $khoa.Font.Bold = $false

  (Get-Body $doc 'ĐỒ ÁN TỐT NGHIỆP').Text = 'ĐỒ ÁN TỐT NGHIỆP ĐẠI HỌC'

  # "Đề tài: “...”" trên một đoạn; bỏ hai dòng tên đề tài cũ.
  $deTai = Get-Body $doc 'ĐỀ TÀI'
  $deTai.Text = 'Đề tài: “NGHIÊN CỨU VÀ PHÁT TRIỂN HỆ THỐNG DỊCH THOẠI THỜI GIAN THỰC CHATOFY”'
  $deTai.Font.Size = 14; $deTai.Font.Bold = $true; $deTai.Font.Italic = $false
  $deTai.ParagraphFormat.Alignment = 1
  $doc.Range($deTai.Start, $deTai.Start + 7).Font.Italic = $true   # "Đề tài:"
  foreach ($t in 'THỜI GIAN THỰC CHATOFY', 'NGHIÊN CỨU VÀ PHÁT TRIỂN HỆ THỐNG DỊCH THOẠI') {
    $r = Get-Body $doc $t
    $doc.Range($r.Start, $r.End + 1).Delete() | Out-Null
  }

  # Bảng thông tin cũ (thành viên, khoá, hệ) → các dòng theo mẫu.
  $tbl = $doc.Tables.Item(1)
  $start = $tbl.Range.Start
  $tbl.Delete()
  $lines = @(
    'Giảng viên hướng dẫn: PGS. TS. Nguyễn Trọng Khánh',
    'Sinh viên/Nhóm sinh viên thực hiện:',
    "Mã SV: B22DCCN748`tHọ và tên: Nguyễn Việt Tú",
    "Mã SV: B22DCCN029`tHọ và tên: Nguyễn Mạc Quang Anh",
    'Lớp: D22CNPM02'
  )
  $doc.Range($start, $start).InsertBefore(($lines -join "`r") + "`r")
  $info = $doc.Range($start, $start + (($lines -join "`r") + "`r").Length)
  $info.Font.Name = 'Times New Roman'; $info.Font.Size = 14; $info.Font.Bold = $false; $info.Font.Italic = $false
  $pf = $info.ParagraphFormat
  $pf.Alignment = 0; $pf.LeftIndent = $word.CentimetersToPoints(1.5); $pf.SpaceBefore = 0; $pf.SpaceAfter = 6
  $pf.TabStops.ClearAll(); $null = $pf.TabStops.Add($word.CentimetersToPoints(7.5))
  $doc.Range($info.Paragraphs.Item(1).Range.Start, $info.Paragraphs.Item(1).Range.Start + 21).Font.Bold = $true
  $info.Paragraphs.Item(2).Range.Font.Bold = $true
  $info.Paragraphs.Item(2).SpaceBefore = 12

  # Dòng cuối đặt sát đáy khung như mẫu (bảng thông tin cũ cao hơn khối dòng mới nên phải bù khoảng trống).
  $cuoi = Get-Body $doc 'Hà Nội - 2026'
  $cuoi.Text = 'HÀ NỘI - 2026'
  $cuoi.ParagraphFormat.SpaceBefore = 150

  $doc.Save()
  $doc.Close($false)
  Write-Output "đã sửa: $Bia"
}
finally {
  $word.Quit()
}
