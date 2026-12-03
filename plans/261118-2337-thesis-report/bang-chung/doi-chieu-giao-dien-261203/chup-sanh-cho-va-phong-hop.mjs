// Capture the meeting lobby and room on production for Hình 4.8 and 4.9.
// Fake camera, silent fake microphone (no speech reaches the pipeline, so no credit is spent).
// Usage: CHATOFY_TEST_EMAIL=… CHATOFY_TEST_PASSWORD=… node capture-conference.mjs <outDir>
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire('E:/PTIT/DATN/chatofy/apps/extension/package.json');
const { chromium } = require('playwright');
const outDir = process.argv[2];
mkdirSync(outDir, { recursive: true });
const BASE = 'https://chatofy.quanganh208.dev';

// 5 s of 16-bit mono silence at 48 kHz for the fake microphone.
const rate = 48000, samples = rate * 5;
const wav = Buffer.alloc(44 + samples * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + samples * 2, 4); wav.write('WAVE', 8);
wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
const silence = join(outDir, 'silence.wav');
writeFileSync(silence, wav);

const browser = await chromium.launch({
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${silence}`],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', locale: 'vi-VN' });
await ctx.grantPermissions(['camera', 'microphone'], { origin: BASE });
const page = await ctx.newPage();
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await page.fill('input[name="email"]', process.env.CHATOFY_TEST_EMAIL);
await page.fill('input[name="password"]', process.env.CHATOFY_TEST_PASSWORD);
await Promise.all([
  page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }),
  page.locator('form button[type="submit"]').click(),
]);

await page.goto(`${BASE}/conference`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Cuộc họp mới' }).first().click();
await page.waitForURL(/\/conference\/[^/]+$/, { timeout: 30000 });
console.log('room created');
await page.getByRole('button', { name: 'Vào ngay' }).waitFor({ timeout: 20000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: join(outDir, 'anh-4-8-sanh-cho.png') });
console.log('lobby captured');

await page.getByRole('button', { name: 'Vào ngay' }).click();
await page.getByText('Đang chờ mọi người vào', { exact: false }).waitFor({ timeout: 30000 });
await page.waitForTimeout(2500);
// Blur the meeting code: the room stays reachable by its code after the capture.
await page.evaluate(() => {
  const label = [...document.querySelectorAll('span')].find((s) => s.textContent.trim() === 'Mã cuộc họp');
  const p = label?.parentElement;
  if (!p) return;
  for (const n of [...p.childNodes]) {
    if (n.nodeType === 3 && n.textContent.trim()) {
      const s = document.createElement('span');
      s.textContent = n.textContent;
      s.style.filter = 'blur(5px)';
      p.replaceChild(s, n);
    }
  }
});
await page.waitForTimeout(300);
await page.screenshot({ path: join(outDir, 'anh-4-9-phong-hop.png') });
console.log('room captured');
await ctx.close();
await browser.close();
