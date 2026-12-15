// Chuyển báo cáo Markdown sang HTML mà Word mở được với đúng style (Normal, Heading 1–3, chú thích hình/bảng).
// Chỉ hỗ trợ đúng tập cú pháp báo cáo đang dùng: tiêu đề #/##/###, đoạn văn, danh sách -, 1., bảng |,
// khối ```, ảnh ![Hình x.y. ...](...), công thức $...$ / $$...$$, **đậm**, *nghiêng*, `mã`, <br> trong ô bảng.
// Dùng: node md-sang-word-html.mjs <file.md> <file.html>
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) throw new Error('Dùng: node md-sang-word-html.mjs <file.md> <file.html>');
const baseDir = dirname(resolve(inPath));

// Khổ chữ: A4, lề trái 3 cm, phải 2 cm → vùng chữ 16 cm. Ảnh rộng tối đa 15,5 cm, cao tối đa 20 cm.
const PX_PER_CM = 96 / 2.54;
const MAX_W = 15.5 * PX_PER_CM;
const MAX_H = 20 * PX_PER_CM;
// Sơ đồ cao tối đa 23 cm (gần trọn trang) để chữ trong sơ đồ in ra từ khoảng 7 pt; ảnh chụp màn hình rộng tối đa bằng
// khổ ảnh 15,5 cm (ảnh desktop 1440 px in ra chữ giao diện khoảng 4 pt; hẹp hơn thì không đọc được); ảnh đặt cạnh nhau
// cao tối đa 11 cm, nên ảnh trong hàng đôi được cắt sát vùng có thông tin (tệp *-cat.png).
const MAX_H_DIAGRAM = 23 * PX_PER_CM;
const MAX_W_SHOT = 15.5 * PX_PER_CM;
const MAX_H_ROW = 11 * PX_PER_CM;

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Công thức trong dòng: chỉ có ký hiệu đơn và chỉ số dưới \text{...}, đổi sang chữ nghiêng + <sub>.
function inlineMath(tex) {
  // Giãn dấu chia trước khi sinh thẻ <sub>, nếu không sẽ làm hỏng thẻ đóng "</sub>".
  let s = tex.replace(/\\text\{([^}]*)\}/g, '$1').replace(/\s*\/\s*/g, ' / ');
  s = s.replace(/_\{([^}]*)\}/g, '<sub>$1</sub>').replace(/_(\w)/g, '<sub>$1</sub>');
  return `<i>${s}</i>`;
}

// Định dạng trong dòng. Mã và công thức được tách ra trước để không bị xử lý đậm/nghiêng nhầm.
function inline(text) {
  const slots = [];
  const keep = (html) => `\u0000${slots.push(html) - 1}\u0000`;
  let s = text.replace(/`([^`]+)`/g, (_, c) => keep(`<code>${esc(c)}</code>`));
  s = s.replace(/\$([^$]+)\$/g, (_, m) => keep(inlineMath(m)));
  s = s.replace(/<br\s*\/?>/gi, () => keep('<br>'));
  // "(*)" là dấu đánh dấu tài liệu cần kiểm, không phải mở chữ nghiêng.
  s = s.replace(/\(\*\)/g, () => keep('(*)'));
  s = esc(s);
  s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  s = s.replace(/(?<![\w*])\*(?![\s*])(.+?)(?<![\s*])\*(?![\w*])/g, '<i>$1</i>');
  // Prettier (hook pre-commit) đổi *nghiêng* thành _nghiêng_; không đụng tới tên_có_gạch_dưới.
  s = s.replace(/(?<![\p{L}\p{N}_])_(?![\s_])(.+?)(?<![\s_])_(?![\p{L}\p{N}_])/gu, '<i>$1</i>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => slots[Number(i)]);
}

function pngSize(file) {
  const b = readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

// Sơ đồ render ở tỉ lệ 2x; cho phóng tới 1,5 lần cỡ gốc để chữ trong sơ đồ dễ đọc, nhưng cao tối đa MAX_H_DIAGRAM.
// Ảnh chụp màn hình thu cho vừa bề rộng MAX_W_SHOT để báo cáo gọn.
function figure(alt, src, maxW, maxH) {
  const file = resolve(baseDir, src);
  const { w, h } = pngSize(file);
  const diagram = src.startsWith('hinh/');
  const natural = diagram ? 0.75 : 1;
  const capW = maxW ?? (diagram ? MAX_W : MAX_W_SHOT);
  const capH = maxH ?? (diagram ? MAX_H_DIAGRAM : MAX_H);
  const k = Math.min(natural, capW / w, capH / h);
  const width = Math.round(w * k);
  const height = Math.round(h * k);
  const m = alt.match(/^(Hình \d+\.\d+\.)\s*(.*)$/);
  const caption = m ? `<b>${esc(m[1])}</b> ${inline(m[2])}` : inline(alt);
  return (
    `<p class=AnhGiua><img width=${width} height=${height} src="${pathToFileURL(file).href}" alt="${esc(alt)}"></p>\n` +
    `<p class=ChuThichHinh>${caption}</p>`
  );
}

// Bảng ở phần đầu (danh mục viết tắt) dùng ô sát dòng hơn để danh mục gọn.
// keepRows (các bảng có chú thích): không cắt đôi một dòng; bảng ngắn (tối đa 8 dòng kể cả tiêu đề) nằm trọn một trang,
// bảng dài giữ ít nhất hai dòng nội dung ở mỗi đầu chỗ ngắt. Đặt ở HTML vì chỉnh qua Rows trong Word làm co cột.
function table(rows, cellClass = 'OBang', keepRows = false) {
  const cells = (line) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());
  const head = cells(rows[0]);
  const body = rows.slice(2).map(cells);
  const total = body.length + 1;
  const keepNext = (row) => keepRows && row < total && (total <= 8 || row <= 2 || row === total - 1); // row đếm từ 1
  let keep = false; // dòng đang dựng có phải giữ cùng trang với dòng sau không
  const para = (style, html) => {
    const css = [style, keep && 'page-break-after:avoid'].filter(Boolean).join(';');
    return `<p class=${cellClass}${css ? ` style="${css}"` : ''}>${html}</p>`;
  };
  // Ô có danh sách ("- a<br>• b"): mỗi ý một đoạn thụt treo, ý con "•" lùi sâu hơn.
  const listItem = (t) => {
    const indent = t.startsWith('• ') ? 0.95 : t.startsWith('- ') ? 0.3 : 0;
    const style = indent ? `margin-left:${indent}cm;text-indent:-0.23cm;margin-top:0;margin-bottom:0` : '';
    return para(style, inline(t));
  };
  const cell = (c) =>
    c.startsWith('- ') && c.includes('<br>')
      ? c.split('<br>').map(listItem).join('')
      : para('', inline(c) || '&nbsp;');
  // Bảng có ô danh sách (phân công nhiệm vụ): cột tên cố định 20%, nếu không Word tự nới cột này và làm rớt dòng.
  const hasList = body.some((r) => r[1]?.startsWith('- ') && r[1].includes('<br>'));
  const width = (col) => (hasList && head.length === 2 ? ` width="${col ? 80 : 20}%"` : '');
  const td = (c, tag, col) => `<${tag}${width(col)}>${cell(c)}</${tag}>`;
  let html = '<table class=Bang border=1 cellspacing=0 cellpadding=0 width="100%">\n';
  const tr = keepRows ? '<tr style="page-break-inside:avoid">' : '<tr>';
  keep = keepNext(1);
  html += `<thead>${tr}${head.map((c, col) => td(c, 'th', col)).join('')}</tr></thead>\n<tbody>\n`;
  body.forEach((r, k) => {
    keep = keepNext(k + 2);
    html += `${tr}${r.map((c, col) => td(c, 'td', col)).join('')}</tr>\n`;
  });
  return html + '</tbody></table>';
}

const md = readFileSync(inPath, 'utf8')
  .replace(/\r\n/g, '\n')
  .replace(/<!--[\s\S]*?-->/g, '');
// Trang bìa trong Markdown chỉ để đọc; bản Word chèn trang bìa theo mẫu (cong-cu/trang-bia.docx) vào dấu @@BIA@@.
const allLines = md.split('\n');
const lines = allLines.slice(allLines.findIndex((l) => l.startsWith('# ')));
const out = ['<p class=MsoNormal>@@BIA@@</p>'];
let frontMatter = true; // trước Chương 1: tiêu đề không vào mục lục
let lastH1 = '';
let signature = false; // khối "Hà Nội, ngày..." tới hết trang: căn phải
let afterFrontTitle = false;
let chapter = 0; // số chương hiện tại, để đánh số công thức (1.1), (1.2)...
let eqNo = 0;

const isBlockStart = (l) => /^(#{1,3} |```|\||- |\$\$|!\[|---\s*$)/.test(l);
// Dòng nguồn (chỉ khi hình/bảng lấy từ tài liệu ngoài) hoặc ghi chú dưới bảng: _Nguồn: ..._ / _Ghi chú: ..._
const NGUON = /^[_*](Nguồn|Ghi chú): (.*)[_*]$/;
const nextNonEmpty = (i) => {
  while (i < lines.length && !lines[i].trim()) i++;
  return lines[i] ?? '';
};

for (let i = 0; i < lines.length;) {
  const line = lines[i];
  if (!line.trim()) {
    i++;
    continue;
  }

  if (line.startsWith('```')) {
    const code = [];
    for (i++; i < lines.length && !lines[i].startsWith('```'); i++) code.push(lines[i]);
    i++;
    out.push(`<pre>${esc(code.join('\n'))}</pre>`);
    continue;
  }

  if (/^---\s*$/.test(line)) {
    signature = false;
    i++;
    continue;
  }

  const h = line.match(/^(#{1,3}) (.*)$/);
  if (h) {
    const level = h[1].length;
    const text = h[2].trim();
    signature = false;
    if (level === 1) {
      if (/^CHƯƠNG \d/.test(text)) frontMatter = false;
      lastH1 = text;
      const ch = text.match(/^CHƯƠNG (\d+)/);
      if (ch) {
        chapter = Number(ch[1]);
        eqNo = 0;
      }
      // Mỗi phần cấp 1, kể cả mục lục và từng danh mục, bắt đầu ở một trang riêng.
      const brk = out.length ? ' style="page-break-before:always"' : '';
      if (frontMatter) {
        // Lời cảm ơn, mục lục và các trang "DANH MỤC ..." được liệt kê trong mục lục (theo Mẫu 7), các trang khác thì không.
        const inToc = text.startsWith('DANH MỤC') || text === 'LỜI CẢM ƠN' || text === 'MỤC LỤC';
        const cls = inToc ? 'TieuDeDanhMuc' : 'TieuDeTrang';
        out.push(`<p class=${cls}${brk}>${inline(text)}</p>`);
        afterFrontTitle = true;
      } else out.push(`<h1${brk}>${inline(text)}</h1>`);
    } else if (frontMatter) {
      // Tiêu đề phụ trên một trang phần đầu (vd. "NHÓM THỰC HIỆN TỰ ĐÁNH GIÁ"): không vào mục lục.
      out.push(`<p class=TieuDeTrang style="margin-top:18pt">${inline(text)}</p>`);
    } else out.push(`<h${level}>${inline(text)}</h${level}>`);
    i++;
    continue;
  }

  const disp = line.match(/^\$\$(.+)\$\$\s*$/);
  if (disp) {
    // Word dựng lại thành phương trình (OMath) ở bước PowerShell; ở đây giữ dạng tuyến tính UnicodeMath.
    const unicodeMath = disp[1]
      .replace(/\\text\{([^}]*)\}/g, '"$1"')
      .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)')
      .replace(/\\lVert\s*([^\\]*?)\s*\\rVert/g, '‖$1‖')
      .replace(/\\cdot/g, '⋅')
      .replace(/\\cos\b/g, 'cos')
      .replace(/\s*\\,\s*/g, ' ')
      .replace(/"([A-Z]+)"/g, '$1');
    // Số công thức theo chương, đặt sát lề phải ở bước PowerShell.
    out.push(`<p class=CongThuc>@@EQ@@(${chapter}.${++eqNo})@@${esc(unicodeMath)}</p>`);
    i++;
    continue;
  }

  // Tiêu đề ảnh dạng "cao 16,2 cm" giới hạn chiều cao riêng cho một hình (để hình vừa phần trang còn trống).
  const img = line.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"cao ([\d,.]+) cm")?\)\s*$/);
  if (img) {
    const capH = img[3] ? Number(img[3].replace(',', '.')) * PX_PER_CM : undefined;
    out.push(figure(img[1], img[2], undefined, capH));
    i++;
    continue;
  }

  // Hai ảnh trở lên trên cùng một dòng: đặt cạnh nhau trong một bảng không viền, mỗi ô một ảnh kèm chú thích
  // (dùng cho ảnh dọc như ảnh chụp điện thoại). Chú thích vẫn mang style "Chu thich hinh" nên vẫn vào danh mục hình.
  // Ô căn dưới để chú thích của các ảnh cao khác nhau nằm trên cùng một dòng.
  const imgs = [...line.matchAll(/!\[([^\]]*)\]\(([^)]+)\)/g)];
  if (imgs.length >= 2 && line.replace(/!\[[^\]]*\]\([^)]+\)/g, '').trim() === '') {
    const cellW = (MAX_W - 12) / imgs.length;
    const cells = imgs.map(([, alt, src]) => `<td width="${Math.round(100 / imgs.length)}%" valign=bottom>${figure(alt, src, cellW, MAX_H_ROW)}</td>`);
    out.push(`<table class=AnhHang border=0 cellspacing=0 cellpadding=0 width="100%"><tr>${cells.join('')}</tr></table>`);
    i++;
    continue;
  }

  if (line.startsWith('|')) {
    const rows = [];
    while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
    // Danh mục viết tắt dùng ô sát dòng; bảng phân công ở phần đầu để nhóm điền tay nên giữ ô thường.
    out.push(table(rows, frontMatter && lastH1.startsWith('DANH MỤC') ? 'OBangGon' : 'OBang', !frontMatter));
    // Khoảng đệm nhỏ để đoạn văn sau bảng không dính sát đường kẻ cuối bảng (dòng nguồn tự có khoảng cách).
    if (!NGUON.test(nextNonEmpty(i))) out.push('<p class=MsoNormal style="margin:0;font-size:5pt;line-height:100%">&nbsp;</p>');
    continue;
  }

  const listMatch = line.match(/^(- |(\d+)\. )/);
  if (listMatch) {
    const ordered = Boolean(listMatch[2]);
    const marker = ordered ? /^\d+\. / : /^- /;
    const items = [];
    while (i < lines.length) {
      if (!lines[i].trim()) {
        // Dòng trống giữa hai mục vẫn cùng một danh sách.
        let j = i;
        while (j < lines.length && !lines[j].trim()) j++;
        if (j < lines.length && marker.test(lines[j])) {
          i = j;
          continue;
        }
        break;
      }
      if (marker.test(lines[i])) {
        items.push(lines[i].replace(marker, ''));
        i++;
        continue;
      }
      if (isBlockStart(lines[i])) break;
      items[items.length - 1] += ' ' + lines[i].trim();
      i++;
    }
    const start = ordered ? Number(listMatch[2]) : 1;
    const tag = ordered ? 'ol' : 'ul';
    const startAttr = ordered && start !== 1 ? ` start=${start}` : '';
    out.push(
      `<${tag}${startAttr}>${items.map((t) => `<li class=MsoNormal>${inline(t)}</li>`).join('')}</${tag}>`,
    );
    continue;
  }

  // Đoạn văn: nối các dòng bị ngắt cứng.
  const para = [];
  while (i < lines.length && lines[i].trim() && !(para.length && isBlockStart(lines[i])))
    para.push(lines[i++].trim());
  const text = para.join(' ');

  if (/^\[Tạo tự động trong Word/.test(text)) {
    const tag = lastH1 === 'MỤC LỤC' ? 'TOC' : lastH1.includes('HÌNH') ? 'TOF_HINH' : 'TOF_BANG';
    out.push(`<p class=MsoNormal>@@${tag}@@</p>`);
    continue;
  }
  if (/^\[ẢNH \d/.test(text)) {
    out.push(`<p class=ChoAnh>${inline(text)}</p>`);
    continue;
  }
  const nguon = text.match(NGUON);
  if (nguon) {
    out.push(`<p class=Nguon>${nguon[1]}: ${inline(nguon[2])}</p>`);
    continue;
  }
  const cap = text.match(/^\*\*(Bảng \d+\.\d+\.)\s*(.*)\*\*$/);
  if (cap) {
    out.push(`<p class=ChuThichBang><b>${esc(cap[1])}</b> ${inline(cap[2])}</p>`);
    continue;
  }
  if (/^[*_]Hà Nội, ngày/.test(text)) signature = true;

  // Trang nhận xét: dòng kẻ chấm và dòng "Điểm" không lùi đầu dòng; dòng "Điểm" cách khối dòng kẻ một khoảng.
  if (/^\.{20,}$/.test(text)) {
    out.push(`<p class=DongKe>${text}</p>`);
    continue;
  }
  if (/^Điểm:/.test(text)) {
    out.push(`<p class=DongKe style="margin:12pt 0cm 18pt 0cm">${inline(text)}</p>`);
    continue;
  }

  let cls = 'VanBan';
  if (signature) cls = 'KyTen';
  else if (lastH1 === 'TÀI LIỆU THAM KHẢO' && /^\[\d+\]/.test(text)) cls = 'TaiLieu';
  else if (afterFrontTitle && /^\*\*\(.*\)\*\*$/.test(text)) cls = 'PhuDe';
  afterFrontTitle = false;
  out.push(`<p class=${cls}>${inline(text)}</p>`);
}

const css = readFileSync(new URL('./word-styles.css', import.meta.url), 'utf8');
const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head><meta charset="utf-8"><title>Báo cáo đồ án tốt nghiệp</title>
<style>
${css}
</style></head>
<body lang=VI>
${out.join('\n')}
</body></html>
`;
writeFileSync(outPath, html, 'utf8');
console.log(`ok: ${out.length} khối → ${outPath}`);
