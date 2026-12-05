// Capture the landing page (Hình 4.1) and the Settings dialog on its General section (Hình 4.12) on production.
// Opens pages only; starts no conversation, so it spends no credit.
// Usage: CHATOFY_TEST_EMAIL=… CHATOFY_TEST_PASSWORD=… node capture-landing-settings.mjs <outDir>
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire('E:/PTIT/DATN/chatofy/apps/extension/package.json');
const { chromium } = require('playwright');
const outDir = process.argv[2];
mkdirSync(outDir, { recursive: true });
const BASE = 'https://chatofy.quanganh208.dev';

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', locale: 'vi-VN' });
const page = await ctx.newPage();

await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500); // let the hero animation settle
await page.screenshot({ path: join(outDir, 'anh-4-1-trang-gioi-thieu.png') });
console.log('landing captured');

await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await page.fill('input[name="email"]', process.env.CHATOFY_TEST_EMAIL);
await page.fill('input[name="password"]', process.env.CHATOFY_TEST_PASSWORD);
await Promise.all([
  page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }),
  page.locator('form button[type="submit"]').click(),
]);
await page.goto(`${BASE}/translate/one-way`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /^Cài đặt$/ }).first().click();
await page.getByRole('dialog').waitFor({ timeout: 15000 });
await page.getByRole('dialog').getByText('Chung', { exact: true }).first().click();
await page.mouse.move(5, 450); // no hover state on the dialog
await page.waitForTimeout(1200);
await page.screenshot({ path: join(outDir, 'anh-4-12-cai-dat.png') });
console.log('settings captured');
await ctx.close();
await browser.close();
