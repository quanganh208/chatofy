// Vẽ hai biểu đồ lớp UML của Chương 3 rồi xuất PNG bằng Chrome headless:
//   hinh-3-lop-thuc-the            biểu đồ lớp thực thể (pha phân tích)
//   hinh-3-lop-thiet-ke-luong-dich biểu đồ lớp pha thiết kế của luồng dịch
// Mermaid tự xếp biểu đồ lớp nên đường nối cắt nhau nhiều; script này đặt lớp theo lưới và cho mỗi đường nối
// một lộ trình vuông góc đặt tay để không đường nào cắt qua lớp hay qua đường khác.
// Tên lớp, thuộc tính và phương thức lấy từ mã nguồn tại commit f1ac542f (apps/api/prisma/*/schema.prisma,
// apps/api/src/services/realtime-translate/**, packages/ai-providers/src/interfaces/*).
// Dùng: node cong-cu/ve-bieu-do-lop-uml.mjs <đường-dẫn-chrome.exe>
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const chrome = process.argv[2];
if (!chrome) throw new Error('Dùng: node ve-bieu-do-lop-uml.mjs <đường-dẫn-chrome.exe>');
const outDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'hinh');

const FONT = "'Times New Roman', serif";
const NAME_FS = 18; // cỡ chữ tên lớp (đậm)
const MEM_FS = 16; // cỡ chữ thuộc tính và phương thức
const STEREO_FS = 15;
const LH = 20; // chiều cao một dòng thành viên
const PAD = 6; // đệm trên và dưới mỗi ngăn
const MULT_FS = 14;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Ước lượng bề rộng chữ Times New Roman để cảnh báo khi chữ tràn khỏi lớp.
const charW = (c) => (/[A-Z]/.test(c) ? 0.68 : /[ilt.,:()\s]/.test(c) ? 0.3 : 0.48);
const textW = (s, fs, bold = false) => [...s].reduce((w, c) => w + charW(c), 0) * fs * (bold ? 1.06 : 1);

// Kích thước lớp: ngăn tên (kèm «interface» nếu có), ngăn thuộc tính và ngăn phương thức (nếu có khai báo).
function classGeom(n) {
  const nameH = (n.stereo ? STEREO_FS + 4 : 0) + NAME_FS + 2 * PAD + 2;
  const sec = (list) => (list ? Math.max(list.length, 0) * LH + 2 * PAD - (list.length ? 0 : PAD) : 0);
  const attrH = sec(n.attrs);
  const opsH = sec(n.ops);
  return { ...n, nameH, attrH, opsH, h: nameH + attrH + opsH };
}

function layout(d) {
  const colX = [];
  let x = d.margin.l;
  for (const w of d.colW) {
    colX.push(x);
    x += w + d.colGap;
  }
  const nodes = {};
  for (const n of d.classes) nodes[n.id] = classGeom(n);
  const rowY = [];
  let y = d.margin.t;
  for (let r = 0; r < d.rowGap.length + 1; r++) {
    rowY.push(y);
    const hs = Object.values(nodes).filter((n) => n.row === r).map((n) => n.h);
    y += Math.max(0, ...hs) + (d.rowGap[r] ?? 0);
  }
  for (const n of Object.values(nodes)) {
    n.w = n.w ?? d.colW[n.col];
    n.x = n.x ?? colX[n.col] + (n.dx ?? 0);
    n.y = rowY[n.row];
    for (const s of [n.name, ...(n.attrs ?? []), ...(n.ops ?? [])]) {
      const tw = textW(s, s === n.name ? NAME_FS : MEM_FS, s === n.name) + 12;
      if (tw > n.w) console.warn(`  cảnh báo: "${s}" (${Math.round(tw)} px) có thể tràn lớp ${n.id} (${n.w} px)`);
    }
  }
  const w = x - d.colGap + d.margin.r;
  const h = Math.max(...Object.values(nodes).map((n) => n.y + n.h)) + d.margin.b;
  return { nodes, w: Math.ceil(w), h: Math.ceil(h) };
}

function classSvg(n) {
  let s = `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" fill="#f7f7f7" stroke="#222" stroke-width="1.4"/>`;
  const cx = n.x + n.w / 2;
  let ty = n.y + PAD + 1;
  if (n.stereo) {
    s += `<text x="${cx}" y="${ty + STEREO_FS - 2}" text-anchor="middle" font-size="${STEREO_FS}" font-style="italic">«${esc(n.stereo)}»</text>`;
    ty += STEREO_FS + 4;
  }
  s += `<text x="${cx}" y="${ty + NAME_FS - 3}" text-anchor="middle" font-size="${NAME_FS}" font-weight="bold"${n.stereo ? ' font-style="italic"' : ''}>${esc(n.name)}</text>`;
  let y = n.y + n.nameH;
  for (const [list, h] of [
    [n.attrs, n.attrH],
    [n.ops, n.opsH],
  ]) {
    if (!list) continue;
    s += `<line x1="${n.x}" y1="${y}" x2="${n.x + n.w}" y2="${y}" stroke="#222" stroke-width="1.2"/>`;
    list.forEach((m, i) => {
      s += `<text x="${n.x + 7}" y="${y + PAD + (i + 1) * LH - 5}" font-size="${MEM_FS}">${esc(m)}</text>`;
    });
    y += h;
  }
  return s;
}

// Điểm neo trên cạnh của lớp: cạnh t/b nhận tỉ lệ theo chiều ngang, cạnh l/r nhận khoảng cách (px) tính từ đỉnh lớp.
function anchor(n, side, pos) {
  if (side === 't') return [n.x + n.w * pos, n.y];
  if (side === 'b') return [n.x + n.w * pos, n.y + n.h];
  if (side === 'l') return [n.x, n.y + pos];
  return [n.x + n.w, n.y + pos];
}

function routePoints(S, T, route, mid) {
  if (route === 'vhv') return [S, [S[0], mid], [T[0], mid], T];
  if (route === 'hvh') return [S, [mid, S[1]], [mid, T[1]], T];
  if (route === 'hv') return [S, [T[0], S[1]], T];
  if (route === 'vh') return [S, [S[0], T[1]], T];
  return [S, T];
}

const unit = (a, b) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  return [dx / l, dy / l];
};

// Hình thoi (hợp thành: đặc, kết tập: rỗng) có đỉnh tại P, nằm dọc theo hướng u đi ra khỏi lớp.
function diamond(P, u, filled) {
  const L = 22;
  const W = 7;
  const [ux, uy] = u;
  const pts = [
    P,
    [P[0] + ux * (L / 2) - uy * W, P[1] + uy * (L / 2) + ux * W],
    [P[0] + ux * L, P[1] + uy * L],
    [P[0] + ux * (L / 2) + uy * W, P[1] + uy * (L / 2) - ux * W],
  ];
  return `<polygon points="${pts.map((p) => p.join(',')).join(' ')}" fill="${filled ? '#222' : '#fff'}" stroke="#222" stroke-width="1.3"/>`;
}

// Đầu mũi tên tại P, hướng u là hướng đi vào lớp: mũi tên mở (điều hướng, phụ thuộc) hoặc tam giác rỗng (hiện thực hoá).
function head(P, u, type) {
  const [ux, uy] = u;
  const L = type === 'tri' ? 16 : 13;
  const W = type === 'tri' ? 9 : 6.5;
  const a = [P[0] - ux * L - uy * W, P[1] - uy * L + ux * W];
  const b = [P[0] - ux * L + uy * W, P[1] - uy * L - ux * W];
  if (type === 'tri')
    return `<polygon points="${[P, a, b].map((p) => p.join(',')).join(' ')}" fill="#fff" stroke="#222" stroke-width="1.3"/>`;
  return `<polyline points="${[a, P, b].map((p) => p.join(',')).join(' ')}" fill="none" stroke="#222" stroke-width="1.3"/>`;
}

// Bội số đặt cạnh đầu mút. Đoạn dọc: cách đầu mút 30 px (qua khỏi hình thoi), lệch sang phải (hoặc trái nếu side = 'l').
// Đoạn ngang: sát đầu mút, phía trên (side = 'above') hoặc phía dưới đường ('below'), để hai bội số của một cạnh
// ngang ngắn không chồng lên nhau.
function multSvg(P, u, text, side) {
  if (!text) return '';
  const [ux, uy] = u;
  const vertical = Math.abs(uy) > Math.abs(ux);
  let x;
  let y;
  let anchorAttr;
  if (vertical) {
    x = P[0] + (side === 'l' ? -6 : 6);
    y = P[1] + uy * 30 + 4;
    anchorAttr = side === 'l' ? 'end' : 'start';
  } else {
    x = P[0] + ux * 6;
    y = P[1] + (side === 'below' ? 16 : -9);
    anchorAttr = ux > 0 ? 'start' : 'end';
  }
  return `<text x="${x}" y="${y}" text-anchor="${anchorAttr}" font-size="${MULT_FS}">${esc(text)}</text>`;
}

// Bội số đặt lệch một khoảng cho sẵn so với đầu mút (dùng cho đường đi vòng qua lề).
const multAt = (P, [dx, dy], text) =>
  text ? `<text x="${P[0] + dx}" y="${P[1] + dy}" text-anchor="middle" font-size="${MULT_FS}">${esc(text)}</text>` : '';

function edgeSvg(e, nodes) {
  const S = anchor(nodes[e.a[0]], e.a[1], e.a[2]);
  const T = anchor(nodes[e.b[0]], e.b[1], e.b[2]);
  const pts = routePoints(S, T, e.route ?? 'straight', e.mid);
  const dashed = e.kind === 'dep' || e.kind === 'real';
  let s = `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#222" stroke-width="1.3"${dashed ? ' stroke-dasharray="7 5"' : ''}/>`;
  const uStart = unit(pts[0], pts[1]);
  const uEnd = unit(pts[pts.length - 2], pts[pts.length - 1]);
  if (e.kind === 'comp' || e.kind === 'aggr') s += diamond(S, uStart, e.kind === 'comp');
  if (e.kind === 'nav' || e.kind === 'dep') s += head(T, uEnd, 'open');
  if (e.kind === 'real') s += head(T, uEnd, 'tri');
  // Cạnh ngang có tên liên kết: tên nằm trên đường, hai bội số nằm dưới; không có tên: bội số đầu a trên, đầu b dưới.
  const horiz = (u) => Math.abs(u[0]) > Math.abs(u[1]);
  const maSide = e.maSide ?? (horiz(uStart) ? (e.label ? 'below' : 'above') : 'r');
  const mbSide = e.mbSide ?? (horiz(uEnd) ? 'below' : 'r');
  s += e.maOff ? multAt(S, e.maOff, e.ma) : multSvg(S, uStart, e.ma, maSide);
  s += e.mbOff ? multAt(T, e.mbOff, e.mb) : multSvg(T, [-uEnd[0], -uEnd[1]], e.mb, mbSide);
  if (e.label) {
    // Nhãn tên liên kết: giữa đoạn dài nhất, hoặc tại điểm cho sẵn.
    let at = e.labelAt;
    if (!at) {
      let best = 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        if (l > best) {
          best = l;
          at = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2];
        }
      }
    }
    if (e.label && !e.labelAt && pts.length === 2 && Math.abs(pts[0][1] - pts[1][1]) < 1) at = [at[0], at[1] - 11];
    const tw = textW(e.label, MULT_FS) + 8;
    s += `<rect x="${at[0] - tw / 2}" y="${at[1] - 10}" width="${tw}" height="18" fill="#fff"/>`;
    s += `<text x="${at[0]}" y="${at[1] + 4}" text-anchor="middle" font-size="${MULT_FS}" font-style="italic">${esc(e.label)}</text>`;
  }
  return s;
}

function render(d) {
  const { nodes, w, h } = layout(d);
  const edges = d.edges.map((e) => edgeSvg(e, nodes)).join('');
  const classes = Object.values(nodes).map(classSvg).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${FONT}" fill="#111"><rect width="100%" height="100%" fill="#fff"/>${edges}${classes}</svg>`;
  return { svg, w, h };
}

// ---------------------------------------------------------------------------------------------------------------
// Biểu đồ lớp thực thể (pha phân tích): các lớp nghiệp vụ chính và quan hệ giữa chúng, chưa có kiểu dữ liệu.
const thucThe = {
  margin: { l: 44, r: 36, t: 40, b: 12 },
  colW: [200, 200, 200, 200],
  colGap: 66,
  rowGap: [64, 86, 70],
  classes: [
    { id: 'gi', row: 0, col: 0, name: 'GlossaryItem', attrs: ['original', 'translation', 'targetLang'] },
    { id: 'gl', row: 0, col: 1, name: 'Glossary', attrs: ['name', 'sourceLang', 'isActive'] },
    { id: 'tc', row: 0, col: 2, name: 'TranslationContext', attrs: ['name', 'topic', 'hotwords', 'style'] },
    { id: 'team', row: 0, col: 3, name: 'Team', attrs: ['name'] },
    {
      id: 'conv',
      row: 1,
      col: 0,
      name: 'Conversation',
      attrs: ['languages', 'mode', 'title', 'startedAt', 'endedAt', 'audioKey'],
    },
    { id: 'user', row: 1, col: 1, name: 'User', attrs: ['email', 'passwordHash', 'googleSub', 'locale'] },
    { id: 'tm', row: 1, col: 2, name: 'TeamMember', attrs: ['role'] },
    { id: 'ti', row: 1, col: 3, name: 'TeamInvite', attrs: ['email', 'role', 'expiresAt'] },
    {
      id: 'turn',
      row: 2,
      col: 0,
      name: 'ConversationTurn',
      attrs: ['position', 'speakerLabel', 'sourceText', 'displayText', 'translations'],
    },
    {
      id: 'cp',
      row: 2,
      col: 1,
      name: 'ConferenceParticipant',
      attrs: ['displayName', 'sourceLanguage', 'joinedAt', 'leftAt'],
    },
    { id: 'conf', row: 2, col: 2, name: 'Conference', attrs: ['title', 'status', 'startedAt', 'endedAt'] },
    { id: 'lease', row: 2, col: 3, name: 'CreditLease', attrs: ['held', 'consumed', 'expiresAt', 'status'] },
    { id: 'mm', row: 3, col: 0, name: 'MeetingMinutes', attrs: ['summary', 'keyPoints', 'decisions'] },
    { id: 'ct', row: 3, col: 1, name: 'ConferenceTurn', attrs: ['sourceLanguage', 'sourceText', 'translations'] },
    { id: 'cm', row: 3, col: 2, name: 'ConferenceMessage', attrs: ['text', 'sourceLanguage'] },
    { id: 'entry', row: 3, col: 3, name: 'CreditEntry', attrs: ['kind', 'amount', 'idempotencyKey'] },
  ],
  edges: [
    { a: ['gl', 'l', 40], b: ['gi', 'r', 40], kind: 'comp', ma: '1', mb: '*' },
    { a: ['tc', 'l', 40], b: ['gl', 'r', 40], kind: 'nav', ma: '*', mb: '0..1', label: 'dùng' },
    { a: ['team', 'l', 40], b: ['tc', 'r', 40], kind: 'aggr', ma: '0..1', mb: '*' },
    { a: ['team', 't', 0.5], b: ['gl', 't', 0.5], route: 'vhv', mid: 16, kind: 'aggr', ma: '0..1', mb: '*' },
    { a: ['team', 'b', 0.5], b: ['ti', 't', 0.5], kind: 'comp', ma: '1', mb: '*' },
    { a: ['team', 'b', 0.15], b: ['tm', 't', 0.75], route: 'vhv', mid: null, kind: 'comp', ma: '1', mb: '*', maSide: 'l' },
    { a: ['user', 'r', 40], b: ['tm', 'l', 40], ma: '1', mb: '*' },
    { a: ['user', 't', 0.3], b: ['gl', 'b', 0.3], ma: '1', mb: '*', maSide: 'l', mbSide: 'l', label: 'sở hữu' },
    { a: ['user', 't', 0.8], b: ['tc', 'b', 0.35], route: 'vhv', mid: null, ma: '1', mb: '*', label: 'sở hữu' },
    { a: ['user', 'l', 40], b: ['conv', 'r', 40], ma: '1', mb: '*', label: 'sở hữu' },
    { a: ['conv', 'b', 0.5], b: ['turn', 't', 0.5], kind: 'comp', ma: '1', mb: '*' },
    { a: ['conv', 'l', 30], b: ['mm', 'l', 30], route: 'hvh', mid: 14, kind: 'comp', ma: '1', mb: '0..1', maOff: [-15, -8], mbOff: [-15, -8] },
    { a: ['user', 'b', 0.3], b: ['cp', 't', 0.3], ma: '1', mb: '*', maSide: 'l', mbSide: 'l' },
    { a: ['user', 'b', 0.65], b: ['conf', 't', 0.3], route: 'vhv', mid: null, ma: '1', mb: '*', label: 'chủ phòng' },
    { a: ['user', 'b', 0.92], b: ['lease', 't', 0.5], route: 'vhv', mid: null, ma: '1', mb: '*' },
    { a: ['conf', 'l', 40], b: ['cp', 'r', 40], kind: 'comp', ma: '1', mb: '*' },
    { a: ['conf', 'b', 0.6], b: ['cm', 't', 0.6], kind: 'comp', ma: '1', mb: '*' },
    { a: ['conf', 'b', 0.15], b: ['ct', 't', 0.7], route: 'vhv', mid: null, kind: 'comp', ma: '1', mb: '*', maSide: 'l', mbSide: 'l' },
    { a: ['cp', 'b', 0.3], b: ['ct', 't', 0.3], ma: '1', mb: '*', maSide: 'l', mbSide: 'l', label: 'nói' },
    { a: ['lease', 'b', 0.5], b: ['entry', 't', 0.5], ma: '0..1', mb: '*' },
    // Mọi bút toán đều có chủ (userId bắt buộc), kể cả bút toán cấp credit không gắn với lần giữ chỗ nào.
    { a: ['user', 'r', 113], b: ['entry', 'r', 40], route: 'hvh', mid: 1062, ma: '1', mb: '*', mbSide: 'above' },
    // Đường này buộc phải cắt đường Conference–ConferenceTurn một lần, vì hai lớp trên đều nối với cả hai lớp dưới.
    { a: ['cp', 'b', 0.92], b: ['cm', 't', 0.4], route: 'vhv', mid: null, ma: '1', mb: '*', mbSide: 'l', label: 'gửi' },
  ],
};

// Biểu đồ lớp pha thiết kế của luồng dịch (service realtime-translate và gói ai-providers).
const thietKe = {
  margin: { l: 16, r: 16, t: 14, b: 12 },
  colW: [228, 240, 254, 236],
  colGap: 52,
  rowGap: [70, 84, 56],
  classes: [
    {
      id: 'gw',
      row: 0,
      col: 0,
      name: 'TranslateGateway',
      attrs: [],
      ops: ['+ handleConnection(client)', '+ handleDisconnect(client)', '+ closeSessionsFor(userId)'],
    },
    {
      id: 'svc',
      row: 0,
      col: 1,
      name: 'TranslationSessionService',
      attrs: [],
      ops: [
        '+ start(socket, options)',
        '+ pushFrame(socket, frame)',
        '+ speculate(socket, id)',
        '+ end(socket, id)',
        '+ sweepIdleTurns()',
      ],
    },
    {
      id: 'reg',
      row: 0,
      col: 2,
      name: 'SessionRegistry',
      attrs: [],
      ops: [
        '+ open(socket, session)',
        '+ get(socket, id)',
        '+ close(socket, id)',
        '+ countForUser(userId)',
        '+ countGlobal()',
      ],
    },
    {
      id: 'turn',
      row: 0,
      col: 3,
      name: 'TurnSession',
      attrs: ['+ sessionId: string', '- phase: TurnPhase', '- speculation: TurnSpeculation', '- settled: StreamingCommitter'],
      ops: ['+ acceptFrame(frame)', '+ beginTranslating()', '+ usableSpeculation()', '+ release()'],
    },
    {
      id: 'meter',
      row: 1,
      col: 0,
      name: 'TranslationMeter',
      attrs: [],
      ops: [
        '+ attach(socket, userId)',
        '+ admit(socket, multiplier)',
        '+ onFrame(socket, id, ok)',
        '+ turnEnded(sessionId)',
        '+ detach(socket)',
      ],
    },
    {
      id: 'pipe',
      row: 1,
      col: 1,
      name: 'PipelineTranslatorService',
      attrs: ['- providers: AiProvidersFactory'],
      ops: [
        '+ transcribe(audio, opts)',
        '+ identifyLanguage(input)',
        '+ translateAll(req)',
        '+ restoreDisplay(text, opts)',
        '+ synthesizeStream(req)',
      ],
    },
    {
      id: 'pol',
      row: 1,
      col: 2,
      name: 'TurnPolisher',
      attrs: ['- polisher: TranslationPolisher'],
      ops: ['+ polish(socket, channel, input)'],
    },
    { id: 'ipol', row: 1, col: 3, stereo: 'interface', name: 'TranslationPolisher', ops: ['+ polish(req)'] },
    {
      id: 'ledger',
      row: 2,
      col: 0,
      stereo: 'interface',
      name: 'CreditLedgerClientPort',
      ops: ['+ openLease(userId, want)', '+ extendLease(id, want)', '+ settleLease(input)', '+ closeLease(id)'],
    },
    {
      id: 'stt',
      row: 2,
      col: 1,
      stereo: 'interface',
      name: 'SttProvider',
      ops: ['+ transcribe(audio, mime, opts)', '+ identify(audio, opts)'],
    },
    { id: 'mt', row: 2, col: 2, stereo: 'interface', name: 'TranslationProvider', ops: ['+ translate(req)'] },
    {
      id: 'tts',
      row: 2,
      col: 3,
      stereo: 'interface',
      name: 'TtsProvider',
      ops: ['+ synthesize(req)', '+ synthesizeStream(req, signal)'],
    },
    { id: 'http', row: 3, col: 0, name: 'HttpCreditLedger' },
    { id: 'lstt', row: 3, col: 1, name: 'LocalSpeechSttProvider' },
    { id: 'fmt', row: 3, col: 2, name: 'FailoverTranslationProvider' },
    { id: 'ltts', row: 3, col: 3, name: 'LocalSpeechTtsProvider' },
  ],
  edges: [
    { a: ['gw', 'r', 40], b: ['svc', 'l', 40], kind: 'nav' },
    { a: ['gw', 'b', 0.35], b: ['meter', 't', 0.35], kind: 'nav' },
    { a: ['svc', 'r', 40], b: ['reg', 'l', 40], kind: 'nav', mb: '1' },
    { a: ['reg', 'r', 40], b: ['turn', 'l', 40], kind: 'aggr', ma: '1', mb: '*' },
    { a: ['svc', 'b', 0.2], b: ['meter', 't', 0.8], route: 'vhv', mid: null, kind: 'nav' },
    { a: ['svc', 'b', 0.5], b: ['pipe', 't', 0.5], kind: 'nav' },
    { a: ['svc', 'b', 0.85], b: ['pol', 't', 0.5], route: 'vhv', mid: null, kind: 'nav' },
    { a: ['pol', 'r', 40], b: ['ipol', 'l', 40], kind: 'nav', mb: '0..1' },
    { a: ['meter', 'b', 0.5], b: ['ledger', 't', 0.5], kind: 'nav' },
    { a: ['pipe', 'b', 0.3], b: ['stt', 't', 0.3], kind: 'nav' },
    { a: ['pipe', 'b', 0.6], b: ['mt', 't', 0.5], route: 'vhv', mid: null, kind: 'nav' },
    { a: ['pipe', 'b', 0.88], b: ['tts', 't', 0.4], route: 'vhv', mid: null, kind: 'nav' },
    { a: ['http', 't', 0.5], b: ['ledger', 'b', 0.5], kind: 'real' },
    { a: ['lstt', 't', 0.5], b: ['stt', 'b', 0.5], kind: 'real' },
    { a: ['fmt', 't', 0.5], b: ['mt', 'b', 0.5], kind: 'real' },
    { a: ['ltts', 't', 0.5], b: ['tts', 'b', 0.5], kind: 'real' },
  ],
};

// Đường nối có mid = null đi qua khe giữa hai hàng: tính sau khi biết toạ độ hàng.
// Mỗi đường trong cùng một khe nhận một mức riêng (gapLevel, 0 = gần hàng trên) để các đoạn ngang không chồng nhau.
function resolveMids(d, levels) {
  const { nodes } = layout(d);
  for (const [i, e] of d.edges.entries()) {
    if (e.mid !== null) continue;
    // Khe giữa hai hàng của hai đầu: từ đáy lớp cao nhất của hàng trên tới đỉnh hàng dưới,
    // để đoạn ngang không cắt qua lớp nào.
    const upper = Math.min(nodes[e.a[0]].row, nodes[e.b[0]].row);
    const lv = levels[i] ?? 0.5;
    const all = Object.values(nodes);
    const rowBottom = Math.max(...all.filter((n) => n.row === upper).map((n) => n.y + n.h));
    const next = Math.min(...all.filter((n) => n.row === upper + 1).map((n) => n.y));
    e.mid = rowBottom + (next - rowBottom) * lv;
  }
}

// Mức trong khe của các đường đi vòng (chỉ số đường nối → tỉ lệ từ đáy hàng trên tới đỉnh hàng dưới).
resolveMids(thucThe, { 5: 0.62, 8: 0.36, 13: 0.62, 14: 0.34, 17: 0.28, 21: 0.6 });
resolveMids(thietKe, { 4: 0.5, 6: 0.5, 10: 0.66, 11: 0.36 });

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
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: 'inherit' });
}

const work = mkdtempSync(join(tmpdir(), 'class-diagram-'));
for (const [name, d] of [
  ['hinh-3-lop-thuc-the', thucThe],
  ['hinh-3-lop-thiet-ke-luong-dich', thietKe],
]) {
  if (process.argv[3] && !name.includes(process.argv[3])) continue;
  console.log(name);
  const { svg, w, h } = render(d);
  writeFileSync(join(outDir, `${name}.svg`), svg);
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
      `--window-size=${w},${h + 200}`,
      `--screenshot=${png}`,
      pathToFileURL(html).href,
    ],
    { stdio: 'ignore' },
  );
  cropPng(png, w * 2, h * 2);
  console.log('  Đã vẽ', png, `${w}×${h}`);
}
