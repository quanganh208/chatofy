// Second pass of the chapter 4 interface check: states the first pass could not reach.
import { createRequire } from 'node:module';
import { join } from 'node:path';
const require = createRequire('E:/PTIT/DATN/chatofy/apps/extension/package.json');
const { chromium } = require('playwright');
const outDir = process.argv[2];
const BASE = 'https://chatofy.quanganh208.dev';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
const page = await ctx.newPage();
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await page.fill('input[name="email"]', process.env.CHATOFY_TEST_EMAIL);
await page.fill('input[name="password"]', process.env.CHATOFY_TEST_PASSWORD);
await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.locator('form button[type="submit"]').click()]);
const shot = async (n) => { await page.waitForTimeout(1000); await page.screenshot({ path: join(outDir, `${n}.png`) }); console.log('captured', n); };

await page.goto(`${BASE}/translate/one-way`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /Tiếng Anh/ }).first().click().catch(() => page.getByRole('combobox').first().click());
await shot('one-way-source-picker');
console.log('options:', (await page.locator('[role="option"],[role="menuitemradio"],[role="menuitem"]').allInnerTexts()).join(' | '));

await page.goto(`${BASE}/glossary`, { waitUntil: 'networkidle' });
await page.getByText('IT', { exact: true }).first().click();
await shot('glossary-open');

await page.goto(`${BASE}/history`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /^Cài đặt$/ }).first().click();
await page.waitForTimeout(800);
await page.locator('[role="dialog"]').getByRole('button', { name: /^Tài khoản$/ }).first().click().catch(async () => page.locator('[role="dialog"]').getByText('Tài khoản', { exact: true }).last().click());
await shot('settings-account');
await browser.close();
