// Vẽ năm biểu đồ use case (Hình 4.1–4.5) theo ký pháp UML rồi xuất PNG bằng Chrome headless.
// Mermaid không có biểu đồ use case, nên trước đây các hình được giả lập bằng flowchart: tác nhân là ô chữ nhật
// và không có quan hệ tổng quát hoá. Script này vẽ trực tiếp SVG: tác nhân hình người, use case hình elip,
// biên hệ thống, liên kết nét liền, «include»/«extend» nét đứt có mũi tên, tổng quát hoá có tam giác rỗng.
// Toạ độ đặt tay cho từng hình để các đường không cắt qua phần tử khác.
// Dùng: node cong-cu/ve-use-case-uml.mjs <đường-dẫn-chrome> [chuỗi lọc tên hình, ví dụ 2-4]
// Trên Linux và macOS, bước cắt ảnh cần `uv` (chạy Pillow).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const chrome = process.argv[2];
if (!chrome) throw new Error('Dùng: node ve-use-case-uml.mjs <đường-dẫn-chrome.exe>');
const outDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'hinh');

const FONT = "'Times New Roman', serif";
const FS = 19; // cỡ chữ nhãn (19 px để chữ in ra khoảng 7,5 pt khi hình rộng 15,5 cm)
const UC_RY = 26; // bán trục đứng của elip use case một dòng
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Ước lượng bề rộng chữ (Times New Roman, chữ thường ≈ 0,5 em) để định cỡ elip và nền nhãn.
const textW = (s, fs = FS) => s.length * fs * 0.5;

// Use case: elip quanh nhãn; nhãn có "\n" thì xuống dòng và elip cao hơn.
function ucGeom(u) {
  const lines = u.label.split('\n');
  const rx = Math.max(...lines.map((l) => textW(l))) / 2 + 26;
  const ry = lines.length > 1 ? UC_RY + 10 : UC_RY;
  return { ...u, lines, rx, ry };
}

// Điểm trên biên của phần tử theo hướng tới điểm (tx, ty), để đường nối dừng đúng ở viền.
function edgePoint(n, tx, ty) {
  if (n.kind === 'uc') {
    const dx = tx - n.x;
    const dy = ty - n.y;
    const t = 1 / Math.sqrt((dx / n.rx) ** 2 + (dy / n.ry) ** 2);
    return [n.x + dx * t, n.y + dy * t];
  }
  // Tác nhân: coi như một hình chữ nhật bao quanh hình người (không gồm nhãn tên bên dưới).
  const cx = n.x;
  const cy = n.y - 8;
  const hw = 20;
  const hh = 34;
  const dx = tx - cx;
  const dy = ty - cy;
  const s = Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9));
  return [cx + dx * s, cy + dy * s];
}

function actorSvg(a) {
  const { x, y } = a;
  const lines = a.label.split('\n');
  const label = lines
    .map(
      (l, i) => `<text x="${x}" y="${y + 48 + i * (FS + 2)}" text-anchor="middle">${esc(l)}</text>`,
    )
    .join('');
  return `<g stroke="#222" stroke-width="1.6" fill="none">
  <circle cx="${x}" cy="${y - 32}" r="9" fill="#fff"/>
  <line x1="${x}" y1="${y - 23}" x2="${x}" y2="${y + 4}"/>
  <line x1="${x - 17}" y1="${y - 13}" x2="${x + 17}" y2="${y - 13}"/>
  <line x1="${x}" y1="${y + 4}" x2="${x - 13}" y2="${y + 24}"/>
  <line x1="${x}" y1="${y + 4}" x2="${x + 13}" y2="${y + 24}"/>
</g><g fill="#111">${label}</g>`;
}

function ucSvg(u) {
  const n = u.lines.length;
  const text = u.lines
    .map(
      (l, i) =>
        `<text x="${u.x}" y="${u.y + 5 + (i - (n - 1) / 2) * (FS + 3)}" text-anchor="middle">${esc(l)}</text>`,
    )
    .join('');
  return `<ellipse cx="${u.x}" cy="${u.y}" rx="${u.rx}" ry="${u.ry}" fill="#f4f4f4" stroke="#222" stroke-width="1.4"/><g fill="#111">${text}</g>`;
}

// Nhãn giữa đường (ví dụ «include»), có nền trắng để không bị nét vẽ cắt qua.
function midLabel(x1, y1, x2, y2, text, at = 0.5) {
  const mx = x1 + (x2 - x1) * at;
  const my = y1 + (y2 - y1) * at;
  // Nhãn «include»/«extend» dùng cùng cỡ chữ với use case để in ra không dưới khoảng 7 pt.
  const w = textW(text, FS) + 8;
  return `<rect x="${mx - w / 2}" y="${my - 11}" width="${w}" height="20" fill="#fff"/><text x="${mx}" y="${my + 5}" text-anchor="middle" font-size="${FS}" font-style="italic" fill="#111">${esc(text)}</text>`;
}

// Mũi tên: 'open' (đầu nhọn hở, cho include/extend) hoặc 'hollow' (tam giác rỗng, cho tổng quát hoá).
function arrowHead(x1, y1, x2, y2, type) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const L = type === 'hollow' ? 16 : 12;
  const W = type === 'hollow' ? 0.45 : 0.4;
  const p1 = [x2 - L * Math.cos(a - W), y2 - L * Math.sin(a - W)];
  const p2 = [x2 - L * Math.cos(a + W), y2 - L * Math.sin(a + W)];
  if (type === 'hollow') {
    return `<polygon points="${x2},${y2} ${p1} ${p2}" fill="#fff" stroke="#222" stroke-width="1.4"/>`;
  }
  return `<polyline points="${p1} ${x2},${y2} ${p2}" fill="none" stroke="#222" stroke-width="1.4"/>`;
}

// Nhiều tác nhân con cùng tổng quát hoá về một tác nhân cha: một tam giác chung dưới nhãn của cha,
// một thân dọc và các nhánh ngang tới từng con (kiểu "cây" của UML, tránh nhiều tam giác chồng nhau).
// Các con phải nằm bên phải thân và thấp hơn nhãn của cha.
function genTreeSvg(kidIds, parentId, nodes) {
  const parent = nodes[parentId];
  const kids = kidIds.map((id) => nodes[id]);
  const px = parent.x;
  const apex = parent.y + 60;
  const base = apex + 16;
  const lastY = Math.max(...kids.map((k) => k.y - 13));
  const tri = `<polygon points="${px},${apex} ${px - 9},${base} ${px + 9},${base}" fill="#fff" stroke="#222" stroke-width="1.4"/>`;
  const trunk = `<line x1="${px}" y1="${base}" x2="${px}" y2="${lastY}" stroke="#222" stroke-width="1.3"/>`;
  const branches = kids
    .map(
      (k) =>
        `<line x1="${px}" y1="${k.y - 13}" x2="${k.x - 20}" y2="${k.y - 13}" stroke="#222" stroke-width="1.3"/>`,
    )
    .join('');
  return tri + trunk + branches;
}

function edgeSvg(e, nodes) {
  if (e.type === 'genTree') return genTreeSvg(e.from, e.to, nodes);
  const a = nodes[e.from];
  const b = nodes[e.to];
  if (!a || !b) throw new Error(`Thiếu phần tử ${e.from} hoặc ${e.to}`);
  const ac = a.kind === 'uc' ? [a.x, a.y] : [a.x, a.y - 8];
  const bc = b.kind === 'uc' ? [b.x, b.y] : [b.x, b.y - 8];
  let [x1, y1] = edgePoint(a, ...bc);
  const [x2, y2] = edgePoint(b, ...ac);
  // Tổng quát hoá giữa hai tác nhân xếp dọc: bắt đầu dưới nhãn tên của con để nét không đè lên chữ.
  if (e.type === 'gen' && a.kind === 'actor' && b.kind === 'actor' && b.y > a.y) {
    x1 = a.x;
    y1 = a.y + 56 + (a.label.split('\n').length - 1) * (FS + 2);
  }
  if (e.type === 'assoc') {
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#222" stroke-width="1.3"/>`;
  }
  if (e.type === 'gen') {
    // Rút đoạn thẳng lại trước đỉnh tam giác để nét không lộ trong tam giác rỗng.
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const ex = x2 - 14 * Math.cos(ang);
    const ey = y2 - 14 * Math.sin(ang);
    return `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="#222" stroke-width="1.3"/>${arrowHead(x1, y1, x2, y2, 'hollow')}`;
  }
  const label = e.type === 'include' ? '«include»' : '«extend»';
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#222" stroke-width="1.3" stroke-dasharray="7 5"/>${arrowHead(x1, y1, x2, y2, 'open')}${midLabel(x1, y1, x2, y2, label, e.at ?? 0.5)}`;
}

function render(d) {
  const nodes = {};
  for (const [id, a] of Object.entries(d.actors)) nodes[id] = { ...a, kind: 'actor' };
  for (const [id, u] of Object.entries(d.ucs)) nodes[id] = { ...ucGeom(u), kind: 'uc' };
  const edges = d.edges
    .map(([type, from, to, at]) => edgeSvg({ type, from, to, at }, nodes))
    .join('\n');
  const b = d.boundary;
  const body = [
    `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="#fff" stroke="#222" stroke-width="1.6"/>`,
    `<text x="${b.x + b.w / 2}" y="${b.y + 24}" text-anchor="middle" font-weight="bold" fill="#111">${esc(b.title)}</text>`,
    edges,
    ...Object.values(nodes)
      .filter((n) => n.kind === 'uc')
      .map(ucSvg),
    ...Object.values(nodes)
      .filter((n) => n.kind === 'actor')
      .map(actorSvg),
  ].join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${d.w}" height="${d.h}" viewBox="0 0 ${d.w} ${d.h}" font-family="${FONT}" font-size="${FS}"><rect width="100%" height="100%" fill="#fff"/>${body}</svg>`;
}

// ---------------- Tổng quát ----------------
// Các hàng trên xếp sát hơn một chút để đường Chủ phòng họp – Kết thúc họp không chạm elip phía trên.
const row = (i) => 85 + i * (i <= 10 ? 64 : 66);
// Nhận dạng và tổng hợp tiếng nói chạy trong sidecar của chính hệ thống, nên không có tác nhân; tác nhân AI chỉ là
// dịch vụ đám mây (dịch máy, tóm tắt). Mọi người dùng đều tạo được nhóm, nên "Tạo nhóm" nối với Người dùng; phần quản lý
// nối với Chủ nhóm / Quản trị nhóm, là trường hợp riêng của Thành viên nhóm. Phòng họp cũng vậy: Người dùng tạo phòng
// rồi mới thành Chủ phòng họp, là trường hợp riêng của Người tham gia họp.
const tongQuat = {
  w: 1120,
  h: 1135,
  boundary: { x: 400, y: 30, w: 480, h: 1090, title: 'Hệ thống Chatofy' },
  actors: {
    khach: { x: 130, y: 135, label: 'Khách' },
    nd: { x: 130, y: 440, label: 'Người dùng' },
    chuphong: { x: 280, y: 680, label: 'Chủ phòng họp' },
    thamgia: { x: 280, y: 812, label: 'Người tham gia họp' },
    chunhom: { x: 280, y: 915, label: 'Chủ nhóm / Quản trị nhóm' },
    tv: { x: 280, y: 1050, label: 'Thành viên nhóm' },
    tt: { x: 1010, y: row(3) + 4, label: 'Cổng thanh toán' },
    ai: { x: 1010, y: 660, label: 'Dịch vụ AI\nđám mây' },
    moi: { x: 1010, y: row(15) - 4, label: 'Người được mời' },
  },
  ucs: {
    xem: { x: 640, y: row(0), label: 'Xem giới thiệu, bảng giá' },
    dn: { x: 640, y: row(1), label: 'Đăng ký / Đăng nhập' },
    tk: { x: 640, y: row(2), label: 'Quản lý tài khoản' },
    credit: { x: 640, y: row(3), label: 'Mua credit' },
    ngucanh: { x: 640, y: row(4), label: 'Quản lý ngữ cảnh dịch và thuật ngữ' },
    taonhom: { x: 640, y: row(5), label: 'Tạo nhóm' },
    ls: { x: 640, y: row(7), label: 'Quản lý lịch sử hội thoại' },
    bb: { x: 640, y: row(8), label: 'Sinh biên bản' },
    dich: { x: 640, y: row(9), label: 'Dịch hội thoại' },
    ext: { x: 640, y: row(10), label: 'Dịch cuộc gọi qua tiện ích Chrome' },
    hop: { x: 640, y: row(12), label: 'Tham gia họp có dịch' },
    tao: { x: 640, y: row(6), label: 'Tạo phòng họp' },
    ketthuc: { x: 640, y: row(11), label: 'Kết thúc họp' },
    thuvien: { x: 640, y: row(14), label: 'Dùng thư viện chung của nhóm' },
    nhom: { x: 640, y: row(13), label: 'Quản lý nhóm' },
    nhan: { x: 640, y: row(15), label: 'Chấp nhận lời mời' },
  },
  edges: [
    ['assoc', 'khach', 'xem'],
    ['assoc', 'khach', 'dn'],
    ...['tk', 'credit', 'ngucanh', 'taonhom', 'tao', 'ls', 'bb', 'dich', 'ext'].map((u) => ['assoc', 'nd', u]),
    ['assoc', 'tv', 'thuvien'],
    ['assoc', 'chunhom', 'nhom'],
    ['assoc', 'chuphong', 'ketthuc'],
    ['assoc', 'thamgia', 'hop'],
    ['assoc', 'moi', 'nhan'],
    ['assoc', 'credit', 'tt'],
    ...['bb', 'dich', 'ext', 'hop'].map((u) => ['assoc', u, 'ai']),
    ['genTree', ['thamgia', 'tv'], 'nd'],
    ['gen', 'chunhom', 'tv'],
    ['gen', 'chuphong', 'thamgia'],
  ],
};

// ---------------- Tài khoản và credit ----------------
// Không có chức năng sửa tên: PATCH /auth/me chỉ nhận locale.
const taiKhoan = {
  w: 1120,
  h: 640,
  boundary: { x: 230, y: 25, w: 680, h: 600, title: 'Tài khoản và credit' },
  actors: {
    khach: { x: 90, y: 170, label: 'Khách' },
    nd: { x: 90, y: 490, label: 'Người dùng' },
    tt: { x: 1030, y: 575, label: 'Cổng thanh toán' },
  },
  ucs: {
    dk: { x: 430, y: 85, label: 'Đăng ký tài khoản' },
    xt: { x: 760, y: 85, label: 'Xác thực email' },
    dn: { x: 430, y: 165, label: 'Đăng nhập' },
    gg: { x: 760, y: 165, label: 'Đăng nhập bằng Google' },
    quen: { x: 430, y: 240, label: 'Đặt lại mật khẩu đã quên' },
    hs: { x: 430, y: 315, label: 'Đổi ảnh, ngôn ngữ, tuỳ chọn' },
    doi: { x: 430, y: 385, label: 'Đổi mật khẩu' },
    xuat: { x: 430, y: 455, label: 'Đăng xuất' },
    mua: { x: 430, y: 590, label: 'Mua credit' },
    sodu: { x: 430, y: 520, label: 'Xem số dư và lịch sử dùng' },
  },
  edges: [
    ...['dk', 'dn', 'quen'].map((u) => ['assoc', 'khach', u]),
    ...['hs', 'doi', 'xuat', 'sodu', 'mua'].map((u) => ['assoc', 'nd', u]),
    ['include', 'dk', 'xt'],
    ['extend', 'gg', 'dn'],
    ['assoc', 'mua', 'tt'],
  ],
};

// ---------------- Hình 2.2: dịch hội thoại ----------------
const dichHoiThoai = {
  w: 1180,
  h: 790,
  boundary: { x: 170, y: 30, w: 830, h: 745, title: 'Dịch hội thoại' },
  actors: {
    nd: { x: 75, y: 550, label: 'Người dùng' },
    ai: { x: 1100, y: 470, label: 'Dịch vụ AI\nđám mây' },
  },
  ucs: {
    dich: { x: 560, y: 330, label: 'Dịch hội thoại' },
    mot: { x: 320, y: 230, label: 'Dịch một chiều' },
    hai: { x: 320, y: 470, label: 'Dịch hai chiều\nViệt–Anh' },
    bb: { x: 860, y: 650, label: 'Sinh biên bản' },
    doc: { x: 430, y: 105, label: 'Đọc bản dịch' },
    ngucanh: { x: 690, y: 105, label: 'Áp dụng ngữ cảnh dịch' },
    lid: { x: 590, y: 560, label: 'Tự nhận diện ngôn ngữ' },
    nguoinoi: { x: 320, y: 630, label: 'Gán người nói' },
    nhandang: { x: 860, y: 230, label: 'Nhận dạng tiếng nói' },
    dichvb: { x: 860, y: 340, label: 'Dịch văn bản' },
    luu: { x: 860, y: 450, label: 'Lưu hội thoại' },
  },
  edges: [
    ['assoc', 'nd', 'mot'],
    ['assoc', 'nd', 'hai'],
    ['assoc', 'nd', 'bb'],
    ['gen', 'mot', 'dich'],
    ['gen', 'hai', 'dich'],
    ['include', 'dich', 'nhandang'],
    ['include', 'dich', 'dichvb'],
    ['include', 'dich', 'luu'],
    ['extend', 'doc', 'dich'],
    ['extend', 'ngucanh', 'dich'],
    ['extend', 'lid', 'dich'],
    ['include', 'hai', 'lid'],
    ['include', 'hai', 'nguoinoi'],
    ['assoc', 'dichvb', 'ai'],
    ['assoc', 'bb', 'ai'],
  ],
};

// ---------------- Hình 2.3: họp video ----------------
// Người dùng tạo phòng rồi mới thành chủ phòng; chia sẻ là tuỳ chọn nên mở rộng (extend) "Tạo phòng họp".
const hopVideo = {
  w: 1100,
  h: 760,
  boundary: { x: 250, y: 30, w: 620, h: 715, title: 'Họp video' },
  actors: {
    nd: { x: 100, y: 98, label: 'Người dùng' },
    chu: { x: 100, y: 255, label: 'Chủ phòng họp' },
    tv: { x: 100, y: 500, label: 'Người tham gia họp' },
    ai: { x: 1000, y: 470, label: 'Dịch vụ AI\nđám mây' },
  },
  ucs: {
    tao: { x: 410, y: 90, label: 'Tạo phòng họp' },
    // Không có chức năng xoá phòng: DELETE /conference/:id kết thúc phòng (status = ended).
    ketthuc: { x: 410, y: 235, label: 'Kết thúc họp' },
    chiase: { x: 750, y: 90, label: 'Chia sẻ đường dẫn\n/ mã QR' },
    thamgia: { x: 410, y: 365, label: 'Tham gia phòng họp' },
    chonnn: { x: 750, y: 365, label: 'Chọn ngôn ngữ nói' },
    mic: { x: 430, y: 450, label: 'Bật/tắt micro, camera' },
    phude: { x: 520, y: 535, label: 'Nhận phụ đề và\ngiọng đọc bản dịch' },
    chat: { x: 520, y: 615, label: 'Chat có dịch' },
    bienban: { x: 520, y: 695, label: 'Xem biên bản họp' },
  },
  edges: [
    ['assoc', 'nd', 'tao'],
    ['assoc', 'chu', 'ketthuc'],
    ['gen', 'chu', 'tv'],
    ...['thamgia', 'mic', 'phude', 'chat', 'bienban'].map((u) => ['assoc', 'tv', u]),
    ['extend', 'chiase', 'tao'],
    ['include', 'thamgia', 'chonnn'],
    ...['phude', 'chat', 'bienban'].map((u) => ['assoc', u, 'ai']),
  ],
};

// ---------------- Hình 2.4: quản lý nhóm ----------------
const quanLyNhom = {
  w: 1000,
  h: 970,
  boundary: { x: 260, y: 30, w: 560, h: 925, title: 'Quản lý nhóm' },
  // Quyền theo docs/architecture/teams-and-shared-libraries.md: chỉ chủ nhóm đổi tên, xoá nhóm, đổi vai trò và
  // mời quản trị; quản trị mời thành viên thường, thu hồi lời mời, xoá thành viên thường. Mọi người dùng đều tạo được
  // nhóm (vai trò chủ nhóm chỉ có sau khi tạo). Chủ nhóm không rời nhóm mà xoá nhóm.
  actors: {
    nd: { x: 920, y: 98, label: 'Người dùng' },
    owner: { x: 110, y: 235, label: 'Chủ nhóm' },
    admin: { x: 110, y: 515, label: 'Quản trị nhóm' },
    member: { x: 110, y: 815, label: 'Thành viên nhóm' },
    moi: { x: 920, y: 760, label: 'Người được mời' },
  },
  ucs: {
    tao: { x: 540, y: 90, label: 'Tạo nhóm' },
    xoa: { x: 540, y: 165, label: 'Xoá nhóm' },
    doiten: { x: 540, y: 240, label: 'Đổi tên nhóm' },
    vaitro: { x: 540, y: 315, label: 'Đổi vai trò, mời quản trị' },
    invite: { x: 540, y: 400, label: 'Mời thành viên qua email' },
    thuhoi: { x: 540, y: 475, label: 'Thu hồi lời mời' },
    xoatv: { x: 540, y: 550, label: 'Xoá thành viên thường' },
    thuvien: { x: 540, y: 630, label: 'Quản lý ngữ cảnh dịch\nvà thuật ngữ của nhóm' },
    dung: { x: 450, y: 735, label: 'Dùng thư viện nhóm\ntrong phiên dịch' },
    suamuc: { x: 450, y: 830, label: 'Thêm, sửa mục\ndo mình tạo' },
    roi: { x: 450, y: 910, label: 'Rời nhóm\n(trừ chủ nhóm)' },
    xem: { x: 690, y: 755, label: 'Xem trước lời mời' },
    nhan: { x: 690, y: 835, label: 'Chấp nhận lời mời' },
  },
  edges: [
    ['assoc', 'nd', 'tao'],
    ...['xoa', 'doiten', 'vaitro'].map((u) => ['assoc', 'owner', u]),
    ['gen', 'owner', 'admin'],
    ...['invite', 'thuhoi', 'xoatv', 'thuvien'].map((u) => ['assoc', 'admin', u]),
    ['gen', 'admin', 'member'],
    ...['dung', 'suamuc', 'roi'].map((u) => ['assoc', 'member', u]),
    ['assoc', 'moi', 'xem'],
    ['assoc', 'moi', 'nhan'],
  ],
};

// Cắt PNG về góc trên trái w×h: System.Drawing trên Windows, Pillow (qua uv) trên hệ khác; không cần thêm thư viện Node.
function cropPng(file, w, h) {
  if (process.platform !== 'win32') {
    const py = 'import sys; from PIL import Image; f, w, h = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); Image.open(f).convert("RGB").crop((0, 0, w, h)).save(f, optimize=True)';
    execFileSync('uv', ['run', '-q', '--no-project', '--with', 'pillow', 'python', '-c', py, file, String(w), String(h)], { stdio: 'inherit' });
    return;
  }
  const ps = `Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Bitmap]::FromFile('${file}')
$dst = $src.Clone([System.Drawing.Rectangle]::new(0, 0, ${w}, ${h}), $src.PixelFormat)
$src.Dispose()
$dst.Save('${file}', [System.Drawing.Imaging.ImageFormat]::Png)
$dst.Dispose()`;
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
    stdio: 'inherit',
  });
}

const work = mkdtempSync(join(tmpdir(), 'use-case-'));
const figures = [
  ['hinh-2-1-use-case-tong-quat', tongQuat],
  ['hinh-use-case-tai-khoan', taiKhoan],
  ['hinh-2-2-use-case-dich-hoi-thoai', dichHoiThoai],
  ['hinh-2-3-use-case-hop-video', hopVideo],
  ['hinh-2-4-use-case-quan-ly-nhom', quanLyNhom],
];
const only = process.argv[3];
for (const [name, d] of figures) {
  if (only && !name.includes(only)) continue;
  const svg = render(d);
  const html = join(work, `${name}.html`);
  writeFileSync(html, `<!doctype html><html><body style="margin:0">${svg}</body></html>`);
  const png = join(outDir, `${name}.png`);
  execFileSync(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=2',
      // Khung nhìn của Chrome headless thấp hơn --window-size khoảng 90 px, nên chụp dư rồi cắt về đúng cỡ hình.
      `--window-size=${d.w},${d.h + 200}`,
      `--screenshot=${png}`,
      pathToFileURL(html).href,
    ],
    { stdio: 'ignore' },
  );
  cropPng(png, d.w * 2, d.h * 2);
  console.log('Đã vẽ', png);
}
