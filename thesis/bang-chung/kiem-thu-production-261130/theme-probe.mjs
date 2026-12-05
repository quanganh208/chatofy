// Which theme actually rendered under prefers-color-scheme: dark, on a public page and a signed-in one.
import { createRequire } from 'node:module';
const require = createRequire('E:/PTIT/DATN/chatofy/apps/extension/package.json');
const { chromium } = require('playwright');
const BASE = 'https://chatofy.quanganh208.dev';
const browser = await chromium.launch();
for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
  const page = await ctx.newPage();
  const probe = async (label) => {
    const r = await page.evaluate(() => ({
      cls: document.documentElement.className.slice(0, 80),
      dataTheme: document.documentElement.dataset.theme ?? null,
      bg: getComputedStyle(document.body).backgroundColor,
    }));
    console.log(scheme, label, JSON.stringify(r));
  };
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await probe('/login');
  await page.fill('input[name="email"]', process.env.CHATOFY_TEST_EMAIL);
  await page.fill('input[name="password"]', process.env.CHATOFY_TEST_PASSWORD);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.locator('form button[type="submit"]').click()]);
  await page.goto(`${BASE}/history`, { waitUntil: 'networkidle' });
  await probe('/history');
  await ctx.close();
}
await browser.close();
