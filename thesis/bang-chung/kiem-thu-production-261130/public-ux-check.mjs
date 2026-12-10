// Checks production public pages: interface language per locale cookie, horizontal overflow at
// 375/768/1440 px, and axe-core colour-contrast violations in light and dark themes.
// Usage: node public-ux-check.mjs <outDir>
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire('E:/PTIT/DATN/chatofy/apps/extension/package.json');
const { chromium } = require('playwright');
const outDir = process.argv[2];
mkdirSync(outDir, { recursive: true });

const BASE = 'https://chatofy.quanganh208.dev';
const HOST = 'chatofy.quanganh208.dev';
const paths = ['/', '/pricing', '/extension', '/login', '/register'];
const locales = ['vi', 'en', 'zh'];
const widths = [
  [375, 812],
  [768, 1024],
  [1440, 900],
];
const browser = await chromium.launch();
const results = [];

for (const locale of locales) {
  for (const scheme of ['light', 'dark']) {
    for (const [w, h] of widths) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, bypassCSP: true });
      await ctx.addCookies([{ name: 'locale', value: locale, domain: HOST, path: '/' }]);
      const page = await ctx.newPage();
      for (const path of paths) {
        const res = await page.goto(BASE + path, { waitUntil: 'networkidle' });
        await page.waitForTimeout(500);
        const info = await page.evaluate(() => ({
          lang: document.documentElement.lang,
          overflowPx: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          h1: document.querySelector('h1')?.textContent?.trim().slice(0, 60) ?? null,
        }));
        let contrast = null;
        if (w === 1440 || w === 375) {
          await page.addScriptTag({ url: 'https://cdn.jsdelivr.net/npm/axe-core@4.10.2/axe.min.js' });
          contrast = await page.evaluate(async () => {
            const r = await window.axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast'] } });
            const v = r.violations[0];
            return {
              violations: v ? v.nodes.length : 0,
              passes: r.passes[0]?.nodes.length ?? 0,
              incomplete: r.incomplete[0]?.nodes.length ?? 0,
              samples: v ? v.nodes.slice(0, 3).map((n) => n.any[0]?.message?.slice(0, 160)) : [],
            };
          });
        }
        if (scheme === 'light' && locale === 'vi') {
          await page.screenshot({ path: join(outDir, `${path === '/' ? 'home' : path.slice(1)}-${w}.png`) });
        }
        results.push({ locale, scheme, width: w, path, status: res?.status(), ...info, contrast });
        console.log(locale, scheme, w, path, res?.status(), info.lang, `overflow=${info.overflowPx}`, contrast ? `contrastViol=${contrast.violations}` : '');
      }
      await ctx.close();
    }
  }
}
writeFileSync(join(outDir, 'public-ux.json'), JSON.stringify(results, null, 2));
await browser.close();
