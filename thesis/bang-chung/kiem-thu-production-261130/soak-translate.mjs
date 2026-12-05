// Soak test of a live conversation on production /translate/two-way with a fake microphone.
// Usage: CHATOFY_TEST_EMAIL=… CHATOFY_TEST_PASSWORD=… node soak-translate.mjs <seconds> <outDir> <wav>
// Records every WebSocket open/close, each server event's arrival time, and screenshots; writes summary.json.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire('E:/PTIT/DATN/chatofy/apps/extension/package.json');
const { chromium } = require('playwright');

const [secArg, outDir, wav] = process.argv.slice(2);
const DURATION = Number(secArg) * 1000;
const BASE = 'https://chatofy.quanganh208.dev';
const email = process.env.CHATOFY_TEST_EMAIL;
const password = process.env.CHATOFY_TEST_PASSWORD;
if (!email || !password) throw new Error('missing credentials in env');
mkdirSync(outDir, { recursive: true });

const t0 = Date.now();
const rel = () => Date.now() - t0;
const sockets = [];
const events = []; // { t, dir, type, sessionId, reason, code }

const browser = await chromium.launch({
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${wav}`,
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  locale: 'vi-VN',
  colorScheme: 'light',
  permissions: ['microphone'],
});
const page = await context.newPage();

function parse(payload) {
  if (typeof payload !== 'string') return null;
  try {
    const m = JSON.parse(payload);
    const d = m.data ?? m;
    return { type: m.event ?? d.type, sessionId: d.sessionId, reason: d.reason, code: d.code };
  } catch {
    return null;
  }
}

page.on('websocket', (ws) => {
  const s = { url: ws.url().replace(/\?.*$/, ''), openedAt: rel(), closedAt: null };
  sockets.push(s);
  ws.on('close', () => (s.closedAt = rel()));
  ws.on('framereceived', (f) => {
    const e = parse(f.payload);
    if (e?.type) events.push({ t: rel(), dir: 'in', ...e });
  });
  ws.on('framesent', (f) => {
    const e = parse(f.payload);
    if (e?.type && e.type !== 'client.audio.frame') events.push({ t: rel(), dir: 'out', ...e });
  });
});

// Sign in.
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await page.fill('input[name="email"]', email);
await page.fill('input[name="password"]', password);
await Promise.all([
  page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }),
  page.locator('form button[type="submit"]').click(),
]);

await page.goto(`${BASE}/translate/two-way`, { waitUntil: 'networkidle' });
await page.screenshot({ path: join(outDir, 'before-start.png') });
await page
  .getByRole('button', { name: /^(Bắt đầu trò chuyện|Bắt đầu dịch|Start conversation|Start translating)$/ })
  .first()
  .click();
const startedAt = rel();

const shots = [30, 120, 300, 590].filter((s) => s * 1000 < DURATION);
const perMinute = [];
let lastMinute = 0;
while (rel() - startedAt < DURATION) {
  await page.waitForTimeout(5000);
  const elapsed = (rel() - startedAt) / 1000;
  for (const s of shots) {
    if (elapsed >= s && !shots[`done${s}`]) {
      shots[`done${s}`] = true;
      await page.screenshot({ path: join(outDir, `during-${s}s.png`) });
    }
  }
  const minute = Math.floor(elapsed / 60);
  if (minute > lastMinute) {
    lastMinute = minute;
    const finals = events.filter((e) => e.type === 'server.transcript.final').length;
    const errors = events.filter((e) => e.type === 'server.error').length;
    perMinute.push({ minute, finals, errors, sockets: sockets.length });
    console.log(`minute ${minute}: finals=${finals} errors=${errors} sockets=${sockets.length}`);
  }
}

await page.screenshot({ path: join(outDir, 'before-end.png') });
await page.getByRole('button', { name: /^(Kết thúc|End)$/ }).first().click();
const endedAt = rel();
await page.waitForTimeout(8000);
await page.screenshot({ path: join(outDir, 'after-end.png') });

// History: the newest conversation should be the one just saved.
await page.goto(`${BASE}/history`, { waitUntil: 'networkidle' });
await page.waitForTimeout(3000);
await page.screenshot({ path: join(outDir, 'history.png') });

// Per-turn timings, keyed on the turn id the server assigned.
// Audio frames carry no turn id; turns are spoken one after another, so a frame belongs to the
// turn whose transcript is final and which has not ended yet.
const byTurn = new Map();
let speaking = null;
for (const e of events) {
  if (e.type === 'server.audio.frame') {
    if (speaking && speaking.firstAudio == null) speaking.firstAudio = e.t;
    continue;
  }
  if (!e.sessionId) continue;
  const t = byTurn.get(e.sessionId) ?? { partials: [] };
  if (e.type === 'server.session.ready') t.ready = e.t;
  if (e.type === 'client.session.end') t.end = e.t;
  if (e.type === 'server.transcript.partial' || e.type === 'server.transcript.delta') t.partials.push(e.t);
  if (e.type === 'server.transcript.final') {
    t.final = e.t;
    speaking = t;
  }
  if (e.type === 'server.session.ended') {
    t.ended = e.reason ?? 'unknown';
    if (speaking === t) speaking = null;
  }
  byTurn.set(e.sessionId, t);
}
const turns = [...byTurn.values()].filter((t) => t.ready != null);
const gaps = turns.flatMap((t) => t.partials.slice(1).map((p, i) => p - t.partials[i]));
const endToAudio = turns.filter((t) => t.end != null && t.firstAudio != null).map((t) => t.firstAudio - t.end);
const med = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);
const p95 = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * 0.95))] : null);
const reasons = {};
for (const t of turns) reasons[t.ended ?? 'open'] = (reasons[t.ended ?? 'open'] ?? 0) + 1;
const errorCodes = {};
for (const e of events.filter((x) => x.type === 'server.error')) errorCodes[e.code ?? '?'] = (errorCodes[e.code ?? '?'] ?? 0) + 1;

const summary = {
  startedAtIso: new Date(t0 + startedAt).toISOString(),
  durationSec: (endedAt - startedAt) / 1000,
  sockets,
  turns: turns.length,
  endReasons: reasons,
  errorCodes,
  partialGapMs: { median: med(gaps), p95: p95(gaps), n: gaps.length },
  sessionEndToFirstAudioMs: { median: med(endToAudio), p95: p95(endToAudio), n: endToAudio.length },
  firstPartialAfterReadyMs: (() => {
    const a = turns.filter((t) => t.partials.length).map((t) => t.partials[0] - t.ready);
    return { median: med(a), p95: p95(a), n: a.length };
  })(),
  eventCounts: events.reduce((c, e) => ((c[`${e.dir} ${e.type}`] = (c[`${e.dir} ${e.type}`] ?? 0) + 1), c), {}),
  perMinute,
};
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));
writeFileSync(join(outDir, 'events.json'), JSON.stringify(events));
console.log(JSON.stringify(summary, null, 2));
await browser.close();
