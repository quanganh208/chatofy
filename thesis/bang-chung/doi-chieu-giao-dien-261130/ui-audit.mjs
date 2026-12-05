// Captures the screens chapter 4 describes, on production, with each screen's visible text and control names,
// so every sentence of 4.4.1–4.4.8 can be checked against what the product shows today. Opens pages only:
// starts no conversation, creates no room. Usage: CHATOFY_TEST_EMAIL=… CHATOFY_TEST_PASSWORD=… node ui-audit.mjs <outDir>
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire('E:/PTIT/DATN/chatofy/apps/extension/package.json');
const { chromium } = require('playwright');
const outDir = process.argv[2];
mkdirSync(outDir, { recursive: true });
const BASE = 'https://chatofy.quanganh208.dev';
const browser = await chromium.launch();
const report = {};

async function capture(page, name) {
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(outDir, `${name}.png`) });
  report[name] = await page.evaluate(() => ({
    url: location.pathname,
    jsonLd: document.querySelectorAll('script[type="application/ld+json"]').length,
    text: document.body.innerText.replace(/\n{2,}/g, '\n').slice(0, 2500),
    controls: [...document.querySelectorAll('button,[role="tab"],[role="menuitem"],a[href]')]
      .filter((el) => el.offsetParent !== null)
      .map((el) => (el.getAttribute('aria-label') || el.innerText || '').trim().replace(/\s+/g, ' '))
      .filter(Boolean)
      .slice(0, 80),
  }));
  console.log('captured', name);
}

// Public pages, signed out.
const pub = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
await pub.addCookies([{ name: 'locale', value: 'vi', domain: 'chatofy.quanganh208.dev', path: '/' }]);
let page = await pub.newPage();
for (const [path, name] of [['/', 'home'], ['/pricing', 'pricing'], ['/extension', 'extension-page'], ['/login', 'login-1440'], ['/register', 'register-1440']]) {
  await page.goto(BASE + path, { waitUntil: 'networkidle' });
  await capture(page, name);
}
for (const path of ['/llms.txt', '/sitemap.xml', '/robots.txt']) {
  const r = await page.request.get(BASE + path);
  report[path] = { status: r.status(), head: (await r.text()).slice(0, 300) };
}
await page.setViewportSize({ width: 375, height: 812 });
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await capture(page, 'login-375');
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(`${BASE}/register`, { waitUntil: 'networkidle' });
await page.fill('input[type="password"]', 'abc');
await capture(page, 'register-typing');
await pub.close();

// Signed in.
const app = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
page = await app.newPage();
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await page.fill('input[name="email"]', process.env.CHATOFY_TEST_EMAIL);
await page.fill('input[name="password"]', process.env.CHATOFY_TEST_PASSWORD);
await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.locator('form button[type="submit"]').click()]);
for (const [path, name] of [['/translate/one-way', 'translate-one-way'], ['/translate/two-way', 'translate-two-way'], ['/history', 'history'], ['/glossary', 'glossary'], ['/conference', 'conference']]) {
  await page.goto(BASE + path, { waitUntil: 'networkidle' });
  await capture(page, name);
}
// History detail and its minutes tab.
await page.goto(`${BASE}/history`, { waitUntil: 'networkidle' });
await page.locator('a[href^="/history/"]').first().click();
await page.waitForLoadState('networkidle');
await capture(page, 'history-detail');
const minutesTab = page.getByRole('tab', { name: /Biên bản|Minutes/ });
if (await minutesTab.count()) {
  await minutesTab.first().click();
  await capture(page, 'history-detail-minutes');
}
// Settings dialog: every tab.
await page.goto(`${BASE}/history`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /^Cài đặt$|^Settings$/ }).first().click();
await capture(page, 'settings-open');
const tabs = await page.locator('[role="dialog"] [role="tab"], [role="dialog"] nav button, [role="dialog"] nav a').allInnerTexts();
report.settingsTabs = tabs.map((t) => t.trim()).filter(Boolean);
for (const label of report.settingsTabs) {
  const el = page.locator('[role="dialog"]').getByText(label, { exact: true }).first();
  if (await el.count()) {
    await el.click();
    await capture(page, `settings-${label.replace(/\s+/g, '-').toLowerCase()}`);
  }
}
await app.close();
writeFileSync(join(outDir, 'ui-audit.json'), JSON.stringify(report, null, 2));
await browser.close();
