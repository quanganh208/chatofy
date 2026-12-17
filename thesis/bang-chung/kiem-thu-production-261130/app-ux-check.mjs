// Signed-in app screens on production: horizontal overflow at 375/768/1440 px and axe colour contrast,
// light and dark. Starts no conversation, so it spends no credit.
// Usage: CHATOFY_TEST_EMAIL=… CHATOFY_TEST_PASSWORD=… node app-ux-check.mjs <outDir>
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire('E:/PTIT/DATN/chatofy/apps/extension/package.json');
const { chromium } = require('playwright');
const outDir = process.argv[2];
mkdirSync(outDir, { recursive: true });
const BASE = 'https://chatofy.quanganh208.dev';
const paths = ['/translate/one-way', '/translate/two-way', '/history', '/glossary', '/conference'];
const browser = await chromium.launch();
const results = [];

for (const scheme of ['light', 'dark']) {
  for (const [w, h] of [
    [375, 812],
    [768, 1024],
    [1440, 900],
  ]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, bypassCSP: true, locale: 'vi-VN' });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
    await page.fill('input[name="email"]', process.env.CHATOFY_TEST_EMAIL);
    await page.fill('input[name="password"]', process.env.CHATOFY_TEST_PASSWORD);
    await Promise.all([
      page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }),
      page.locator('form button[type="submit"]').click(),
    ]);
    for (const path of paths) {
      const res = await page.goto(BASE + path, { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
      const overflowPx = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await page.addScriptTag({ url: 'https://cdn.jsdelivr.net/npm/axe-core@4.10.2/axe.min.js' });
      const contrast = await page.evaluate(async () => {
        const r = await window.axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast'] } });
        const v = r.violations[0];
        return {
          violations: v ? v.nodes.length : 0,
          passes: r.passes[0]?.nodes.length ?? 0,
          incomplete: r.incomplete[0]?.nodes.length ?? 0,
          samples: v ? v.nodes.slice(0, 4).map((n) => `${n.target.join(' ')} :: ${n.any[0]?.message?.slice(0, 140)}`) : [],
        };
      });
      results.push({ scheme, width: w, path, status: res?.status(), overflowPx, contrast });
      console.log(scheme, w, path, res?.status(), `overflow=${overflowPx}`, `viol=${contrast.violations} pass=${contrast.passes} inc=${contrast.incomplete}`);
    }
    await ctx.close();
  }
}
writeFileSync(join(outDir, 'app-ux.json'), JSON.stringify(results, null, 2));
await browser.close();
