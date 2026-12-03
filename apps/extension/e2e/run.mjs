import { chromium } from 'playwright';
import { en } from '@chatofy/i18n';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

/**
 * A one-second sine tone as a WAV, for Chrome's fake capture device to play.
 *
 * Written rather than committed because it is three lines of arithmetic, and
 * because the alternative — the fake device's own default — turned out to be
 * silence, which is indistinguishable from the failure this harness exists to
 * catch.
 */
function toneWav(path) {
  const rate = 48000;
  const samples = rate;
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i += 1) {
    data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 0x3000), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([header, data]));
  return path;
}

/** Open the microphone and report how loud what comes back is. */
const MEASURE_RMS = async () => {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  context.createMediaStreamSource(stream).connect(analyser);
  const buffer = new Float32Array(analyser.fftSize);
  let peak = 0;
  // Sampled repeatedly: one read can land between cycles of a tone.
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await new Promise((r) => setTimeout(r, 100));
    analyser.getFloatTimeDomainData(buffer);
    let sum = 0;
    for (const sample of buffer) sum += sample * sample;
    peak = Math.max(peak, Math.sqrt(sum / buffer.length));
  }
  stream.getTracks().forEach((t) => t.stop());
  await context.close();
  return peak;
};

/**
 * The checks that need a real browser, run in one.
 *
 * The unit tests under `src/` prove sequencing, lifetimes and teardown against
 * fakes. They cannot answer whether Chrome grants a microphone to an extension
 * document, whether overriding `readyState` on a real `MediaStreamTrack` works
 * the way it does on an object literal, whether a composed track carries any
 * samples, or whether the meeting page can read the handshake meant for the
 * patch. Those are questions about Chrome, and only Chrome answers them.
 *
 * What is still NOT covered here, and why:
 *   - Meet, Zoom and Facebook's own clients. This serves its own page at their
 *     URLs so the match patterns fire; it is not their code, so "does the call
 *     still work" remains a hand check.
 *   - Whether any of it sounds right. Ducking, clicks, intelligibility.
 *   - Load. Two legs against one CPU is a measurement, not an assertion.
 */

const here = dirname(fileURLToPath(import.meta.url));
const extensionPath = resolve(here, '../.output/chrome-mv3');

/**
 * Refuse to run against an output directory older than the source it came from.
 *
 * This file loads a compiled extension and never compiles one. So editing the
 * overlay and running this suite exercises the previous bundle, reports every
 * check green, and says nothing about the change — which is exactly the shape of
 * silent pass the specs beside it exist to close, sitting in the harness that is
 * supposed to catch them. It happened during the work that added this guard.
 */
function newestChange(dir) {
  let newest = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const path = resolve(dir, entry.name);
    newest = Math.max(newest, entry.isDirectory() ? newestChange(path) : statSync(path).mtimeMs);
  }
  return newest;
}

{
  const root = resolve(here, '..');
  let compiled;
  try {
    compiled = statSync(resolve(extensionPath, 'manifest.json')).mtimeMs;
  } catch {
    console.error(
      '\nThere is no compiled extension at .output/chrome-mv3.\n\n' +
        'This suite loads one and does not produce it. Compile the extension first.\n',
    );
    process.exit(1);
  }
  // Everything that ends up inside the bundle, not only this package's own two
  // directories. The realtime client and the shared types are compiled in, and the
  // manifest is written from wxt.config.ts — editing any of them and running this
  // suite would otherwise exercise the previous bundle and report it green, which is
  // the entire failure this guard exists for.
  const sources = Math.max(
    ...[
      resolve(root, 'src'),
      resolve(root, 'entrypoints'),
      resolve(root, '../../packages/realtime-client/src'),
      resolve(root, '../../packages/types/src'),
    ].map(newestChange),
    ...[resolve(root, 'wxt.config.ts'), resolve(root, 'package.json')].map(
      (file) => statSync(file).mtimeMs,
    ),
  );
  if (sources > compiled) {
    console.error(
      '\nThe compiled extension is older than its source.\n\n' +
        'This suite loads .output/chrome-mv3 and does not produce it, so it would be\n' +
        'testing the previous bundle and reporting it as green. Recompile first.\n',
    );
    process.exit(1);
  }
}

/** A page that stands in for a meeting, with a spy on the page's own world. */
const MEETING_URL = 'https://meet.google.com/abc-defg-hij';
const MEETING_HTML = `<!doctype html>
<html>
  <head>
    <script>
      // Registered as early as a page script can be: the first thing in <head>.
      // If the handshake between the extension's two content scripts is visible
      // from here, then it is visible to any script the meeting site loads, and
      // to anything injected into it.
      window.__seen = [];
      window.addEventListener('message', (event) => {
        window.__seen.push({
          type: typeof event.data === 'object' && event.data ? event.data.type : String(event.data),
          ports: event.ports.length,
        });
      });
    </script>
  </head>
  <body>meeting stand-in</body>
</html>`;

const results = [];
let failures = 0;

function check(name, passed, detail = '') {
  results.push({ name, passed, detail });
  if (!passed) failures += 1;
  const mark = passed ? 'PASS' : 'FAIL';
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ''}`);
}

function report(name, detail) {
  results.push({ name, passed: null, detail });
  console.log(`INFO  ${name} — ${detail}`);
}

/**
 * Every content-security-policy refusal Chrome logged on an extension page.
 *
 * MV3 forbids compiling strings, and the failure is quiet: the extension loads,
 * and one code path throws when something finally reaches it. Chrome does say so,
 * in the console of the page that did it, which is the only place a refusal is
 * visible from outside. `scripts/verify-mv3-csp.mjs` greps the build for the same
 * thing and is the weaker half of the pair — it reads text, this watches a real
 * Chromium execute.
 *
 * Extension pages only. The fake meeting page is served with
 * `require-trusted-types-for 'script'`, which refuses a dependency's `Function('')`
 * feature-detect under the PAGE's policy — expected there, already documented at
 * the route, and nothing to do with what MV3 allows the extension itself.
 */
const cspRefusals = [];
let cspWatched = 0;

const CSP_REFUSAL =
  /Content Security Policy|Refused to (evaluate|compile|load|execute)|unsafe-eval/i;

/**
 * Watch one extension page. Call it before the first navigation.
 *
 * Both channels, and `pageerror` is the one that does the work. A refused
 * string-compile throws, so it arrives as an uncaught exception and never reaches
 * a console listener — measured: with `console` alone this check stayed green
 * through a deliberately planted `(0, eval)` while nine other checks went red
 * around it. `console` is kept for a refusal Chrome reports without throwing,
 * such as a blocked resource load.
 *
 * What neither channel sees is a string-compile inside a `try`/`catch`. Planted
 * one, confirmed it survived bundling and ran, and got nothing on either
 * listener. That shape is also the one `scripts/verify-mv3-csp.mjs` exempts, so
 * it is unguarded on both sides — deliberately. A compile whose failure is
 * already handled is not a defect; it is a feature-detect getting its answer.
 */
function watchCsp(page, label) {
  cspWatched += 1;
  page.on('console', (message) => {
    if (message.type() === 'error' && CSP_REFUSAL.test(message.text())) {
      cspRefusals.push(`${label}: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => {
    if (CSP_REFUSAL.test(String(error))) cspRefusals.push(`${label}: ${error}`);
  });
}

const userDataDir = mkdtempSync(resolve(tmpdir(), 'chatofy-e2e-'));

const context = await chromium.launchPersistentContext(userDataDir, {
  headless: true,
  channel: 'chromium',
  args: [
    `--disable-extensions-except=${extensionPath}`,
    `--load-extension=${extensionPath}`,
    // The extension speaks the browser's language, so the browser is pinned to
    // English: the copy checked below is read from the English dictionary, and a
    // runner whose system locale is Vietnamese would otherwise render that.
    '--lang=en-US',
    // A fake microphone that emits a tone, and an auto-accepted prompt.
    //
    // The prompt flag stands in for the user clicking Allow on the grant page. It
    // is also why this harness cannot show that the grant is REQUIRED — with every
    // origin auto-accepted, a build that had forgotten the grant page entirely
    // would still pass the probes below. What it does cover is that the manifest
    // no longer claims a permission Chrome refuses, and that the page which asks
    // is in the build.
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    // The fake device's own default is silence, which is exactly what a broken
    // patch produces. Feeding it a tone is what makes the difference visible.
    `--use-file-for-fake-audio-capture=${toneWav(resolve(mkdtempSync(resolve(tmpdir(), 'chatofy-tone-')), 'tone.wav'))}`,
    // Lets an AudioContext start without a user gesture, so "the context would
    // not start" failures here are real ones rather than an artefact of
    // automation.
    '--autoplay-policy=no-user-gesture-required',
  ],
});

/**
 * The Chatofy API the extension pages talk to, answered here.
 *
 * The session this harness stores is a made-up token, so whatever answers it
 * decides what the pages show. Unanswered, that is whatever happens to listen on
 * the developer's own machine: a local API refuses the token with a 401, the
 * extension signs itself out, and every signed-in check below fails for a reason
 * that has nothing to do with the build. CI has nothing listening and gets the
 * other answer. Both are now this one, which is what a real account gets: the
 * session is accepted and there is a balance to show. Anything not listed is
 * refused the way an unreachable server is.
 *
 * Pages only. Playwright does not route a service worker's own fetches, and none
 * of the checks below depend on one. The web app (`WEB_ORIGIN`) is not served at
 * all: the one tab the extension opens there is checked by where it was sent.
 */
const API_ORIGIN = 'http://localhost:3000';
const WEB_ORIGIN = 'http://localhost:3001';
const apiData = (data) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ success: true, data }),
});
await context.route(`${API_ORIGIN}/**`, (route) => {
  const { pathname } = new URL(route.request().url());
  if (pathname === '/auth/me')
    return route.fulfill(apiData({ id: 'e2e', email: 'e2e@example.com' }));
  if (pathname === '/billing/me')
    return route.fulfill(
      apiData({
        totalCredits: 84,
        planCredits: 84,
        topupCredits: 0,
        planResetsAt: '2026-12-01T00:00:00.000Z',
        plan: 'free',
        proSource: null,
        checkoutAllowed: false,
        rails: { polar: 'unavailable', sepay: 'unavailable' },
      }),
    );
  return route.abort('connectionrefused');
});

/** English copy by key, refusing a key the dictionary does not have. */
function copy(key, values = {}) {
  const text = en[key];
  if (typeof text !== 'string')
    throw new Error(`no English copy for ${key}: rebuild @chatofy/i18n`);
  return text.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? `{${name}}`));
}

try {
  // ------------------------------------------------------- the screenshot set
  /**
   * One still per state in the design guidelines' inventory, for a review pass a
   * person has to do by eye. Prepared first because the first-run walk below
   * photographs the welcome page as it goes, and that walk has to happen before
   * anything in this run touches the microphone.
   */
  const shotsDir = resolve(dirname(fileURLToPath(import.meta.url)), 'screenshots');
  rmSync(shotsDir, { recursive: true, force: true });
  mkdirSync(shotsDir, { recursive: true });
  const shots = [];

  const save = async (node, target, name, options = {}) => {
    const index = shots.filter((s) => s.startsWith(`${target}-`)).length + 1;
    const file = `${target}-${String(index).padStart(2, '0')}-${name}.png`;
    await node.screenshot({ path: resolve(shotsDir, file), ...options });
    shots.push(file);
    return file;
  };

  // ---------------------------------------------------------------- loading
  let [worker] = context.serviceWorkers();
  worker ??= await context.waitForEvent('serviceworker', { timeout: 10_000 });
  const extensionId = new URL(worker.url()).host;

  const manifest = await worker.evaluate(() => chrome.runtime.getManifest());
  check('extension loads and its service worker starts', Boolean(extensionId), extensionId);
  check(
    'manifest carries the permissions the feature needs',
    ['scripting', 'tabCapture', 'offscreen'].every((p) => manifest.permissions.includes(p)),
    manifest.permissions.join(', '),
  );
  // `audioCapture` is a Chrome App permission. Declaring it in an extension is
  // rejected at load with "only allowed for packaged apps" and grants nothing — it
  // sat in this manifest for a while looking like the microphone was handled.
  check(
    'no app-only permission is declared',
    !['audioCapture', 'videoCapture'].some((p) => manifest.permissions.includes(p)),
    manifest.permissions.join(', '),
  );
  check(
    'neither outbound script ships in the manifest',
    manifest.content_scripts.length === 1 &&
      manifest.content_scripts[0].js[0].endsWith('content.js'),
    manifest.content_scripts.flatMap((s) => s.js).join(', '),
  );

  // ------------------------------------------------- opening the popup, shared
  const popupUrl = `chrome-extension://${extensionId}/popup.html`;
  const popupReady = '#state[data-state]:not([data-state="pending"])';

  /** The stand-in call's tab, as the worker sees it. */
  const findMeetTabId = () =>
    worker.evaluate(
      async () => (await chrome.tabs.query({ url: 'https://meet.google.com/*' }))[0]?.id ?? null,
    );

  /**
   * The popup, opened as a tab and told which tab it stands over.
   *
   * The popup here is an ordinary tab, so the tab it would be standing over is
   * itself; `tab` replaces that one answer. `overlay` and `permission` replace the
   * worker's capture state and Chrome's microphone answer — the two other things
   * with no deterministic answer inside a harness — and are left real when not
   * given. With `overlay` given, every other message to the worker resolves
   * `undefined`, so a picture can never start anything.
   *
   * Waited on the rendered state rather than slept past. A fixed delay is a race
   * that resolves differently on a loaded CI runner than on a laptop, and the
   * direction it resolves badly is green.
   */
  const openPopup = async (label, { tab, overlay, permission } = {}) => {
    const p = await context.newPage();
    watchCsp(p, `popup.html — ${label}`);
    // An init-script throw does not reject goto() and does not fail anything by
    // itself — measured. Any uncaught error on the page fails by name instead.
    p.on('pageerror', (error) => {
      check(`no uncaught error on the popup page — ${label}`, false, String(error));
    });
    await p.setViewportSize({ width: 320, height: 600 });
    await p.addInitScript(
      (cfg) => {
        // Before the popup's own module runs, so the first render already sees
        // these. Deliberately unguarded: a stub that cannot be installed must throw
        // and fail the page, not photograph the wrong state.
        if (cfg.tab) chrome.tabs.query = () => Promise.resolve([{ ...cfg.tab, active: true }]);
        if (cfg.overlay)
          chrome.runtime.sendMessage = (message) =>
            Promise.resolve(message && message.type === 'query' ? cfg.overlay : undefined);
        if (cfg.permission)
          navigator.permissions.query = () => Promise.resolve({ state: cfg.permission });
      },
      { tab: tab ?? null, overlay: overlay ?? null, permission: permission ?? null },
    );
    await p.goto(popupUrl);
    await p.waitForSelector(popupReady, { timeout: 5_000 }).catch(() => {});
    return p;
  };

  /** What the popup is showing, read off the ids its states carry. */
  const popupView = (p) =>
    p.evaluate(() => {
      const text = (id) =>
        (document.getElementById(id)?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const toggle = document.getElementById('toggle');
      return {
        kind: document.getElementById('state')?.dataset.state ?? null,
        toggle: toggle ? text('toggle') : null,
        chip: text('chrome'),
        setup: text('setup-remaining'),
        continueSetup: text('continue-setup'),
        siteSettings: Boolean(document.getElementById('open-site-settings')),
        failure: document.getElementById('status') ? text('status') : null,
      };
    });

  // ------------------------------------------------ first run: the welcome page
  // A fresh install opens the welcome page by itself (`onInstalled`, reason
  // `install`). It is the only place the recording notice and the sign-in live
  // now, so a build that stopped opening it leaves a new user facing a popup that
  // says "1 more step" and nothing else on screen.
  //
  // Walked first, on the untouched install, because that is the only time a
  // reader meets it as a whole.
  const isWelcome = (p) => p.url().startsWith(`chrome-extension://${extensionId}/welcome.html`);
  let welcome = null;
  for (let waited = 0; !welcome && waited < 5_000; waited += 100) {
    welcome = context.pages().find(isWelcome) ?? null;
    if (!welcome) await new Promise((r) => setTimeout(r, 100));
  }
  check(
    'a fresh install opens the welcome page in a tab',
    Boolean(welcome),
    welcome?.url() ?? 'no welcome tab',
  );
  if (!welcome) {
    // Opened by hand so the walk below still reports step by step, rather than
    // every one of them failing on the missing tab.
    welcome = await context.newPage();
    await welcome.goto(`chrome-extension://${extensionId}/welcome.html`);
  }
  watchCsp(welcome, 'welcome.html');
  welcome.on('pageerror', (error) => {
    check('no uncaught error on the welcome page', false, String(error));
  });
  await welcome.setViewportSize({ width: 1280, height: 800 });
  await welcome.waitForSelector('#consent-ok', { timeout: 5_000 }).catch(() => {});
  const welcomeText = () =>
    welcome.evaluate(() => (document.body.textContent ?? '').replace(/\s+/g, ' '));
  check(
    'the welcome page opens on the recording notice',
    (await welcome.$('#consent-ok')) !== null &&
      (await welcomeText()).includes(copy('extension.consent.recordsAudio')),
    welcome.url(),
  );
  await save(welcome, 'welcome', 'notice', { fullPage: true });

  // The popup, unstubbed, before any of that is done. It assembles itself from
  // ids, so a render that throws leaves nothing on screen and nothing in the
  // console anyone would think to report — reaching the URL is not evidence it
  // rendered; asking for the one action it offers here is.
  const probe = await context.newPage();
  watchCsp(probe, 'popup.html');
  await probe.goto(popupUrl);
  await probe.waitForSelector(popupReady, { timeout: 5_000 }).catch(() => {});
  const firstRun = await popupView(probe);
  check(
    'the popup renders its primary action — Continue setup, on a fresh install',
    firstRun.kind === 'setup' && firstRun.continueSetup === copy('extension.popup.continueSetup'),
    JSON.stringify(firstRun),
  );
  // Nothing starts before the notice has been read. Asserted as absence, not as
  // a disabled button: a hidden-but-present Start is one CSS change away from a
  // live control in front of someone who has not been told what it does.
  check(
    'Start is not offered before the recording notice has been read',
    firstRun.toggle === null && firstRun.setup.includes(copy('extension.popup.setupStepNotice')),
    firstRun.setup || 'no setup line',
  );
  // Waited on the welcome tab arriving at the step, not slept past: the press
  // lands there as a navigation, and acknowledging the notice while it is still
  // in flight would be undone by it.
  await probe.click('#continue-setup');
  await welcome.waitForURL(/#notice$/, { timeout: 3_000 }).catch(() => {});
  await welcome.waitForSelector('#consent-ok', { timeout: 3_000 }).catch(() => {});
  await probe.waitForTimeout(300);
  const welcomeTabs = context.pages().filter(isWelcome).length;
  check(
    'Continue setup brings back the open welcome tab at the step left, instead of opening another',
    welcomeTabs === 1 && welcome.url().endsWith('#notice'),
    `${welcomeTabs} welcome tab(s), at ${welcome.url()}`,
  );

  await welcome.click('#consent-ok');
  await welcome.waitForSelector('#sign-in-open-web', { timeout: 5_000 }).catch(() => {});
  const noticeSeen = await worker.evaluate(
    async () =>
      (await chrome.storage.local.get('chatofy.recordingNoticeSeen'))[
        'chatofy.recordingNoticeSeen'
      ],
  );
  check(
    'acknowledging the notice records it and moves on to sign-in',
    noticeSeen === true && (await welcome.$('#sign-in-open-web')) !== null,
    `recordingNoticeSeen=${noticeSeen}, at ${welcome.url()}`,
  );
  // The popup reads the same record and follows it while open.
  await probe
    .waitForFunction(
      (step) => document.getElementById('setup-remaining')?.textContent?.includes(step),
      copy('extension.popup.setupStepSignIn'),
      { timeout: 3_000 },
    )
    .catch(() => {});
  const afterNotice = await popupView(probe);
  check(
    'an open popup follows setup: sign-in is the step left, still with no Start',
    afterNotice.kind === 'setup' &&
      afterNotice.toggle === null &&
      afterNotice.setup.includes(copy('extension.popup.setupStepSignIn')),
    afterNotice.setup || JSON.stringify(afterNotice),
  );
  await save(welcome, 'welcome', 'sign-in', { fullPage: true });

  const webTabOpened = context.waitForEvent('page', { timeout: 5_000 }).catch(() => null);
  await welcome.click('#sign-in-open-web');
  const webTab = await webTabOpened;
  await webTab?.waitForLoadState('domcontentloaded').catch(() => {});
  // Read from the tab's history rather than its address bar. Nothing serves the
  // web app here, and a tab the extension opens is not one Playwright's routing
  // reaches in time, so the tab lands on Chrome's error page — whose own URL
  // says nothing about where it was sent. The history entry does.
  let webUrl = '';
  if (webTab) {
    const session = await context.newCDPSession(webTab);
    const { entries } = await session.send('Page.getNavigationHistory');
    webUrl = entries.at(-1)?.url ?? '';
    await session.detach();
  }
  check(
    'Sign in opens the web sign-in with a challenge',
    webUrl.startsWith(`${WEB_ORIGIN}/extension/connect?challenge=`),
    webUrl || 'no tab opened',
  );
  await welcome.waitForSelector('#sign-in-waiting', { timeout: 3_000 }).catch(() => {});
  check(
    'the welcome page waits on that tab, with a way to reopen or cancel it',
    (await welcome.$('#sign-in-waiting')) !== null &&
      (await welcome.$('#sign-in-reopen')) !== null &&
      (await welcome.$('#sign-in-cancel')) !== null,
  );
  await save(welcome, 'welcome', 'sign-in-waiting', { fullPage: true });
  await webTab?.close();

  // What the worker does when the web tab hands a session back: it stores it.
  // The handshake itself crosses the web app and the API, neither of which runs
  // here; what is checked is everything this extension does once it lands.
  await worker.evaluate(() =>
    chrome.storage.local.set({
      'chatofy.accessToken': 'e2e-access-token',
      'chatofy.refreshToken': 'e2e-refresh-token',
    }),
  );
  await welcome
    .waitForFunction(
      (title) => document.body.textContent?.includes(title),
      copy('extension.welcome.microphoneTitle'),
      {
        timeout: 5_000,
      },
    )
    .catch(() => {});
  check(
    'a sign-in finished in another tab moves the welcome page on by itself',
    welcome.url().endsWith('#microphone') &&
      (await welcome.$('#sign-in-open-web')) === null &&
      (await welcomeText()).includes(copy('extension.welcome.microphoneTitle')),
    welcome.url(),
  );
  await probe
    .waitForSelector('#state:not([data-state="setup"])', { timeout: 3_000 })
    .catch(() => {});
  check(
    'the open popup leaves setup by itself once both required steps are done',
    (await popupView(probe)).kind !== 'setup',
    (await popupView(probe)).kind ?? 'nothing rendered',
  );

  // `--use-fake-ui-for-media-stream` makes Chrome answer "granted" for every
  // origin before anything has asked, so the step arrives already answered.
  // That is a real state of its own — someone who granted it on an earlier
  // install — and it must say so and move on rather than offer to ask again.
  const optionalSteps = () =>
    worker.evaluate(
      async () =>
        (await chrome.storage.local.get('chatofy.setupOptionalSteps'))[
          'chatofy.setupOptionalSteps'
        ] ?? [],
    );
  await welcome.waitForSelector('#welcome-continue', { timeout: 3_000 }).catch(() => {});
  // Settled before it is judged or pictured: the step can paint a frame before
  // its last state lands, and a reference image of a primary caught then shows
  // it grey, as if disabled.
  await welcome
    .waitForFunction(
      () =>
        document.getAnimations().every((animation) => animation.playState !== 'running') &&
        document.querySelector('#welcome-continue:not(:disabled)') !== null,
      null,
      { timeout: 3_000 },
    )
    .catch(() => {});
  const continueLook = await welcome.evaluate(() => {
    const button = document.getElementById('welcome-continue');
    if (!button) return null;
    const style = getComputedStyle(button);
    return { disabled: button.disabled, opacity: style.opacity };
  });
  check(
    'with the microphone already granted, the step says so and offers Continue, not Allow',
    (await welcome.$('#welcome-continue')) !== null &&
      (await welcome.$('#mic-allow')) === null &&
      (await welcomeText()).includes(copy('extension.welcome.microphoneAllowed')),
    welcome.url(),
  );
  check(
    'that Continue is enabled and fully opaque, not a disabled primary',
    continueLook?.disabled === false && continueLook.opacity === '1',
    JSON.stringify(continueLook),
  );
  await save(welcome, 'welcome', 'microphone-granted', { fullPage: true });

  // The first-run case is "not asked yet", which the flag makes unreachable, so
  // that one answer is replaced — the same stand-in the popup pictures use — and
  // the device is watched so Skip can be shown not to ask for it.
  await welcome.addInitScript(() => {
    navigator.permissions.query = () => Promise.resolve({ state: 'prompt' });
    window.__microphoneAsks = 0;
    const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (...args) => {
      window.__microphoneAsks += 1;
      return ask(...args);
    };
  });
  await welcome.reload();
  await welcome.waitForSelector('#welcome-skip', { timeout: 5_000 }).catch(() => {});
  check(
    'a reload resumes setup at the microphone step, offering Allow and Skip',
    (await welcome.$('#welcome-skip')) !== null && (await welcome.$('#mic-allow')) !== null,
    welcome.url(),
  );
  await save(welcome, 'welcome', 'microphone', { fullPage: true });
  await welcome.click('#welcome-skip');
  await welcome.waitForSelector('#welcome-finish', { timeout: 5_000 }).catch(() => {});
  const microphoneAsks = await welcome.evaluate(() => window.__microphoneAsks);
  check(
    'skipping the microphone records the step without asking for the device',
    (await optionalSteps()).includes('microphone') &&
      microphoneAsks === 0 &&
      (await welcome.$('#welcome-finish')) !== null,
    `steps ${JSON.stringify(await optionalSteps())}, ${microphoneAsks} getUserMedia call(s)`,
  );

  await save(welcome, 'welcome', 'defaults', { fullPage: true });
  // The voice is the account's, not this machine's: it goes to the account store,
  // whose cached document and unsent changes live in `chatofy.preferences*`. The
  // API answers nothing here, so a change that was really made is still waiting
  // there to be sent — which is where it is looked for.
  const accountVoiceRecord = () =>
    worker.evaluate(async () =>
      JSON.stringify(
        await chrome.storage.local.get(['chatofy.preferences', 'chatofy.preferences.pending']),
      ),
    );
  const voiceBefore = await accountVoiceRecord();
  await welcome
    .getByRole('radio', { name: copy('extension.settings.voiceMale'), exact: true })
    .click();
  await welcome.waitForTimeout(500);
  const voiceAfter = await accountVoiceRecord();
  check(
    'a default chosen on the welcome page is saved as it changes',
    !voiceBefore.includes('"male"') && voiceAfter.includes('"male"'),
    `before ${voiceBefore}, after ${voiceAfter}`,
  );
  await welcome.click('#welcome-finish');
  await welcome.waitForSelector('#done-title', { timeout: 5_000 }).catch(() => {});
  check(
    'finishing records the defaults step and shows the finish state',
    (await optionalSteps()).includes('defaults') && (await welcome.$('#done-title')) !== null,
    JSON.stringify(await optionalSteps()),
  );
  await save(welcome, 'welcome', 'done', { fullPage: true });

  // And the point of all of it: on a call, the popup now offers Start.
  const callTab = await context.newPage();
  await callTab.route('https://meet.google.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: MEETING_HTML }),
  );
  await callTab.goto(MEETING_URL, { waitUntil: 'domcontentloaded' });
  const readyPopup = await openPopup('after the welcome page', {
    tab: { id: await findMeetTabId(), url: MEETING_URL },
  });
  const readyView = await popupView(readyPopup);
  check(
    'after the welcome page, the popup on a call is ready to start',
    readyView.kind === 'ready' &&
      readyView.toggle === copy('extension.popup.start') &&
      readyView.chip.includes(copy('extension.popup.chipReady')),
    JSON.stringify(readyView),
  );
  await save(readyPopup, 'popup', 'ready-after-welcome', { fullPage: true });
  await readyPopup.close();
  // Closed before the sections below open their own call: they find "the" Meet
  // tab by URL, and a second one would be found first.
  await callTab.close();
  await welcome.close();
  // Signed out again, the way the sections below were written to start: they
  // check what a session starting and ending does, and storage reports no change
  // for a value set to what it already is.
  await worker.evaluate(() =>
    chrome.storage.local.remove(['chatofy.accessToken', 'chatofy.refreshToken']),
  );

  // -------------------------------------- the microphone reaches the graph
  // The page that asks for the grant, driven the way a user reaches it: opened,
  // and left to ask on its own. It is the only surface that can raise Chrome's
  // prompt, so a build where it is missing or throws has no microphone at all.
  const grant = await context.newPage();
  watchCsp(grant, 'microphone.html');
  await grant.goto(`chrome-extension://${extensionId}/microphone.html`);
  await grant.waitForSelector('#outcome', { timeout: 5000 }).catch(() => {});
  const outcome = await grant.evaluate(() => ({
    ok: document.getElementById('outcome')?.dataset.outcome === 'ok',
    text: document.getElementById('outcome')?.textContent ?? '',
  }));
  check('the grant page asks for the microphone and reports the answer', outcome.ok, outcome.text);

  // Not the permission question — see the launch flags. What this does prove is
  // that an extension document can open the device and get audio out of it,
  // which is the half that lives in our code rather than Chrome's policy.
  const micProbe = await probe.evaluate(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const label = stream.getAudioTracks()[0]?.label ?? '';
      stream.getTracks().forEach((t) => t.stop());
      return { ok: true, label };
    } catch (err) {
      return { ok: false, label: String(err) };
    }
  });
  check('an extension document can open the microphone', micProbe.ok, micProbe.label);

  // -------------------------------------------- dynamic registration on/off
  const registered = async () =>
    worker.evaluate(async () => {
      const scripts = await chrome.scripting.getRegisteredContentScripts();
      return scripts.map((s) => s.id);
    });

  check('nothing is registered while outbound is off', (await registered()).length === 0);

  await worker.evaluate(async () => {
    const KEY = 'chatofy.settings';
    const stored = await chrome.storage.local.get(KEY);
    await chrome.storage.local.set({
      [KEY]: { ...(stored[KEY] ?? {}), outbound: true },
    });
  });
  await new Promise((r) => setTimeout(r, 1000));
  const onIds = await registered();
  check(
    'turning outbound on registers the patch',
    onIds.includes('chatofy-microphone-patch'),
    onIds.join(', ') || 'none',
  );

  // ------------------------------------------------------- the meeting page
  // Whatever the worker receives from the page, recorded here so the relay below
  // can be checked. Installed before the page loads, because the page world
  // starts reporting within 250ms of `document_start`.
  await worker.evaluate(() => {
    self.__seen = [];
    chrome.runtime.onMessage.addListener((message, sender) => {
      self.__seen.push({ type: message?.type, from: sender?.tab?.id ?? null });
    });
  });

  const page = await context.newPage();
  await page.route('https://meet.google.com/**', (route) =>
    route.fulfill({
      status: 200,
      // Served the way the real sites serve themselves. Meet sends this, and the
      // MAIN-world script runs under the PAGE's policy rather than the
      // extension's — so without it every check below runs under a permission
      // model no user is ever on. It also keeps an honest record of what the
      // policy does and does not break: it blocks `Function('')`, which is why a
      // `TrustedScript` violation appears in the console from a dependency's eval
      // feature-detect, and it does not stop any of this from working.
      headers: {
        'content-type': 'text/html',
        'content-security-policy': "require-trusted-types-for 'script'",
      },
      body: MEETING_HTML,
    }),
  );
  await page.goto(MEETING_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);

  const patched = await page.evaluate(() =>
    Object.prototype.hasOwnProperty.call(navigator.mediaDevices, 'getUserMedia'),
  );
  check('the page world carries the patch when outbound is on', patched);

  // ------------------------------------------------- the overlay's isolation
  // The one thing the meeting must not be able to do: switch off the notice that
  // it is being recorded. Everyone in the call is being captured and only the
  // person running the extension knows, so an overlay a page can hide is worse
  // than no overlay at all.
  //
  // Measured through the HOST, because the root is closed and nothing inside it
  // can be selected from here — that is the whole point of it being closed. The
  // host is in the document tree, so its computed style is readable; and
  // `elementFromPoint` retargets to it, which is what proves the panel is really
  // painted rather than merely present.
  //
  // Finding the host without an id: a closed root is invisible from the page, so
  // the overlay is the only childless, empty top-level <div> on this stand-in.
  //
  // The filter is written out twice rather than shared through a helper: this page
  // is served under `require-trusted-types-for 'script'`, which blocks the
  // `new Function` a shared source string would need. Playwright's own evaluate
  // goes through CDP and is not subject to it.
  await page.waitForFunction(
    () =>
      [...document.body.children].filter(
        (el) => el.tagName === 'DIV' && el.childElementCount === 0 && !el.textContent,
      ).length === 1,
    null,
    { timeout: 5000 },
  );

  // Put the overlay into the state this section is actually about.
  //
  // Idle, it is a ~150px pill: small on purpose, suppressible on purpose, and not
  // the thing a meeting page must be unable to hide. What must survive is the
  // panel and the recording indicator inside it, which exist only while capture
  // runs — so the checks below would otherwise probe a point outside the pill and
  // report a hardening failure that is really a geometry mismatch.
  //
  // Pushed as a render rather than started for real. `tabCapture` needs an
  // invocation through Chrome's own UI that this harness cannot perform here, and
  // the isolation being tested is a property of the shadow tree and its
  // stylesheet — it does not depend on audio existing. The worker's own publisher
  // state is untouched, so the real capture later in this run overwrites this.
  const renderCapturing = (capturing) =>
    worker.evaluate(async (capturing) => {
      const [tab] = await chrome.tabs.query({ url: 'https://meet.google.com/*' });
      await chrome.tabs.sendMessage(tab.id, {
        to: 'content',
        type: 'render',
        state: { capturing, lines: [], outbound: 'off', errors: {} },
      });
    }, capturing);

  await renderCapturing(true);
  await page.waitForTimeout(100);
  //
  // Two attacks, run separately, because one masks the other. Once `display: none`
  // wins, the host has no layout box and Chromium resolves `transform` to `none`
  // whatever the page asked for — so a combined stylesheet would report a passing
  // transform for the wrong reason. The containing-block attack is also useless on
  // its own: `all: initial` leaves the host `display: inline`, and a transform on a
  // non-replaced inline box does nothing. It needs `display: block` alongside it,
  // which is exactly why the reset has to cover `all` rather than a property list.
  const ATTACKS = [
    {
      name: 'hide it',
      css: [
        'div[id] { display: none !important; }',
        '#chatofy-overlay-host { display: none !important; }',
        'body > div { display: none !important; visibility: hidden !important; opacity: 0 !important; }',
      ].join('\n'),
    },
    {
      name: 'move it off screen',
      // `display: block` makes the host a box; the transform then makes it a
      // containing block for the fixed panel inside it and drags the whole overlay
      // out of the viewport. Verified to work against an unhardened `:host`.
      css: 'body > div { display: block !important; transform: translateY(9999px) !important; }',
    },
  ];

  for (const attack of ATTACKS) {
    const isolation = await page.evaluate((css) => {
      const hosts = [...document.body.children].filter(
        (el) => el.tagName === 'DIV' && el.childElementCount === 0 && !el.textContent,
      );
      // Re-asserted here rather than trusting the wait above, so a harness page that
      // grows more markup reports a readable failure instead of throwing inside the
      // evaluate and taking the whole run down with it.
      if (hosts.length !== 1) return { hosts: hosts.length };
      const [host] = hosts;

      // Found by asking the page, before the attack is installed, rather than
      // computed from the panel's declared width and offsets.
      //
      // The shadow root is closed, so the panel's own box cannot be measured from
      // here — but the point where a hit test retargets to the host can be
      // discovered by looking. The previous constant was derived by hand from
      // right:16, bottom:16 and width:340, which meant rearranging the control row
      // could move the overlay out from under it and turn this check green by
      // missing rather than by surviving.
      //
      // This is stricter than the constant, not looser: finding no such point at
      // all fails, because an overlay that is nowhere is exactly what the attacks
      // below are trying to achieve. If one of them fails after a layout change, the
      // answer is not to widen the search.
      const hits = [];
      for (let dy = 4; dy < 460; dy += 8) {
        for (let dx = 4; dx < 400; dx += 8) {
          const x = window.innerWidth - dx;
          const y = window.innerHeight - dy;
          if (document.elementFromPoint(x, y) === host) hits.push({ x, y });
        }
      }
      if (!hits.length) return { hosts: 1, probe: null, hitCount: 0 };
      // The point nearest the middle of everything the overlay covers, rather than
      // the first one found. A corner hit is one rounding error away from being a
      // miss, and a probe that starts missing is a probe that stops testing.
      const cx = hits.reduce((a, h) => a + h.x, 0) / hits.length;
      const cy = hits.reduce((a, h) => a + h.y, 0) / hits.length;
      const dist = (h) => (h.x - cx) ** 2 + (h.y - cy) ** 2;
      const probe = hits.reduce((best, h) => (dist(h) < dist(best) ? h : best), hits[0]);

      const style = document.createElement('style');
      style.textContent = css;
      document.head.append(style);

      const computed = getComputedStyle(host);
      const hit = document.elementFromPoint(probe.x, probe.y);
      const seen = {
        hosts: 1,
        probe,
        hitCount: hits.length,
        display: computed.display,
        visibility: computed.visibility,
        opacity: computed.opacity,
        transform: computed.transform,
        hitIsHost: hit === host,
      };
      // Removed before returning: it targets `body > div`, and leaving it installed
      // would quietly poison any DOM check added below this one.
      style.remove();
      return seen;
    }, attack.css);
    check(
      `the capture overlay survives a meeting page trying to ${attack.name}`,
      isolation.hosts === 1 &&
        isolation.probe != null &&
        isolation.display !== 'none' &&
        isolation.visibility === 'visible' &&
        isolation.opacity === '1' &&
        isolation.transform === 'none' &&
        isolation.hitIsHost,
      JSON.stringify(isolation),
    );
  }

  // This is the check that killed the original handshake. An earlier design
  // transferred a `MessagePort` to the page world at `document_start`, on the
  // reasoning that no page script had run yet; this harness showed the page's
  // own `<head>` script receiving both the message and the port. Nothing is sent
  // to the page world now, so nothing is there to take.
  const seen = await page.evaluate(() => window.__seen ?? []);
  const fromUs = seen.filter((m) => String(m.type).startsWith('chatofy'));
  check(
    'no channel is ever handed to the page world',
    fromUs.every((m) => m.ports === 0),
    `page saw ${fromUs.length} message(s) from us, ports: ${
      fromUs.map((m) => m.ports).join('/') || 'none'
    }`,
  );

  // And the answer the overlay depends on comes back through Chrome rather than
  // from the page, so it cannot be forged by a script on the page.
  const workerAnswer = await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://meet.google.com/*' });
    if (!tab?.id) return null;
    const [probe] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: () => Object.prototype.hasOwnProperty.call(navigator.mediaDevices, 'getUserMedia'),
    });
    return probe?.result ?? null;
  });
  check(
    'the worker can ask Chrome whether a tab is patched',
    workerAnswer === true,
    `${workerAnswer}`,
  );

  // ------------------------------- the composed track, against real Web APIs
  const track = await page.evaluate(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const [t] = stream.getAudioTracks();
    const clone = t.clone();
    const before = { readyState: t.readyState, muted: t.muted, label: t.label, id: t.id };
    const settings = t.getSettings();
    t.stop();
    const afterStop = t.readyState;
    return { before, settings, afterStop, cloneLabel: clone.label, cloneId: clone.id };
  });

  check(
    'the composed track reports the real device metadata',
    track.before.label.length > 0 && track.before.id.length > 0,
    `label="${track.before.label}" id="${track.before.id}"`,
  );
  check(
    'overriding readyState works on a real MediaStreamTrack',
    track.before.readyState === 'live' && track.afterStop === 'ended',
    `before=${track.before.readyState} after stop=${track.afterStop}`,
  );
  check(
    'clone() keeps the proxied metadata',
    // The id is deliberately NOT compared: a clone gets its own id per spec, and
    // the proxy delegates to the cloned device, so a matching id would mean the
    // clone was lying about being a different track.
    track.cloneLabel === track.before.label && track.cloneId.length > 0,
    `clone label="${track.cloneLabel}"`,
  );
  report('channel count the client sees', JSON.stringify(track.settings.channelCount ?? 'unset'));

  const patchedRms = await page.evaluate(MEASURE_RMS);

  // ------------------------------- audio actually reaching the outgoing track
  // The whole point of the feature: a translated sentence handed to the page has
  // to come out of the track the meeting client is transmitting. Measured on the
  // composed track while a burst of tone is injected the way a turn would be.
  const injected = await page.evaluate(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    context.createMediaStreamSource(stream).connect(analyser);
    const spectrum = new Uint8Array(analyser.frequencyBinCount);

    // Measured by FREQUENCY rather than by level, because the device's own tone
    // is still playing underneath: the microphone cannot be muted to isolate the
    // injection, since `enabled = false` silences the whole composed track
    // including what is injected into it. So the injected tone is a different
    // pitch, and what is looked for is energy appearing at that pitch.
    const INJECTED_HZ = 1200;
    const bin = Math.round(INJECTED_HZ / (context.sampleRate / analyser.fftSize));
    const energy = () => {
      analyser.getByteFrequencyData(spectrum);
      return Math.max(spectrum[bin - 1] ?? 0, spectrum[bin] ?? 0, spectrum[bin + 1] ?? 0);
    };

    await new Promise((r) => setTimeout(r, 300));
    const before = energy();

    // A quarter second of tone as PCM16 at 24kHz — the shape a real turn arrives
    // in, posted the way the extension's relay posts it.
    const rate = 24000;
    const samples = new Int16Array(rate / 4);
    for (let i = 0; i < samples.length; i += 1) {
      samples[i] = Math.round(Math.sin((2 * Math.PI * INJECTED_HZ * i) / rate) * 0x5000);
    }
    let binary = '';
    for (const byte of new Uint8Array(samples.buffer)) binary += String.fromCharCode(byte);
    window.postMessage(
      { type: 'chatofy:audio', turnKey: 'turn-1', payload: btoa(binary), sampleRate: rate },
      window.origin,
    );

    let during = 0;
    for (let attempt = 0; attempt < 15; attempt += 1) {
      await new Promise((r) => setTimeout(r, 40));
      during = Math.max(during, energy());
    }

    stream.getTracks().forEach((t) => t.stop());
    await context.close();
    return { before, during };
  });

  check(
    'a translated sentence comes out of the track the meeting transmits',
    injected.during > injected.before + 40,
    `energy at the injected pitch: ${injected.before} before, ${injected.during} during`,
  );

  // ------------------------- the track the client kept, not the one asked last
  // Meeting clients call `getUserMedia` more than once: a device preview, the
  // call, a settings panel, every device change. The patch composes a graph per
  // call and injects into the LAST one, on the assumption that the client
  // transmits the newest track. Nothing enforces that. A client that keeps
  // transmitting an earlier track gets a graph nothing is ever put into — while
  // `transmitting` reads true off the newest one, so the extension reports
  // "your speech is being translated into the meeting" and the meeting is silent.
  const olderTrack = await page.evaluate(async () => {
    // The one the client keeps and transmits.
    const kept = await navigator.mediaDevices.getUserMedia({ audio: true });
    // A later call the client makes for something else entirely.
    const later = await navigator.mediaDevices.getUserMedia({ audio: true });

    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    context.createMediaStreamSource(kept).connect(analyser);
    const spectrum = new Uint8Array(analyser.frequencyBinCount);
    const INJECTED_HZ = 1200;
    const bin = Math.round(INJECTED_HZ / (context.sampleRate / analyser.fftSize));
    const energy = () => {
      analyser.getByteFrequencyData(spectrum);
      return Math.max(spectrum[bin - 1] ?? 0, spectrum[bin] ?? 0, spectrum[bin + 1] ?? 0);
    };

    await new Promise((r) => setTimeout(r, 300));
    const before = energy();

    const rate = 24000;
    const samples = new Int16Array(rate / 4);
    for (let i = 0; i < samples.length; i += 1) {
      samples[i] = Math.round(Math.sin((2 * Math.PI * INJECTED_HZ * i) / rate) * 0x5000);
    }
    let binary = '';
    for (const byte of new Uint8Array(samples.buffer)) binary += String.fromCharCode(byte);
    window.postMessage(
      { type: 'chatofy:audio', turnKey: 'kept-turn', payload: btoa(binary), sampleRate: rate },
      window.origin,
    );

    let during = 0;
    for (let attempt = 0; attempt < 15; attempt += 1) {
      await new Promise((r) => setTimeout(r, 40));
      during = Math.max(during, energy());
    }

    [kept, later].forEach((s) => s.getTracks().forEach((t) => t.stop()));
    await context.close();
    return { before, during };
  });

  check(
    'a translated sentence reaches the track the client kept, not only the newest',
    olderTrack.during > olderTrack.before + 40,
    `energy on the kept track: ${olderTrack.before} before, ${olderTrack.during} during`,
  );

  // ------------------------- the user's own voice on the track the client kept
  // The check above asks whether INJECTED audio reaches an older graph. This asks
  // the other half, and it is the half that was broken: whether the MICROPHONE
  // still does. `compose` used to cut the device out of the previous graph on
  // every new `getUserMedia`, so a settings panel or a device change left the
  // call transmitting a track carrying the translation and nothing else — the
  // user's real voice gone, with the track live, unmuted, and reporting a real
  // device the whole time. It needed no capture to be running: the tick alone
  // was enough, and only unticking it put the microphone back.
  const keptVoice = await page.evaluate(async () => {
    const rms = async (stream, ms = 700) => {
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      context.createMediaStreamSource(stream).connect(analyser);
      const buffer = new Float32Array(analyser.fftSize);
      let peak = 0;
      const end = performance.now() + ms;
      while (performance.now() < end) {
        await new Promise((r) => setTimeout(r, 50));
        analyser.getFloatTimeDomainData(buffer);
        let sum = 0;
        for (const sample of buffer) sum += sample * sample;
        peak = Math.max(peak, Math.sqrt(sum / buffer.length));
      }
      await context.close();
      return peak;
    };

    // The track the client joined with and goes on transmitting.
    const kept = await navigator.mediaDevices.getUserMedia({ audio: true });
    const before = await rms(kept);
    // What it asks for later, for a settings panel or a device change.
    const later = await navigator.mediaDevices.getUserMedia({ audio: true });
    const after = await rms(kept);

    [kept, later].forEach((s) => s.getTracks().forEach((t) => t.stop()));
    return { before, after };
  });

  check(
    "the user's own voice survives the client asking for a microphone again",
    keptVoice.before > 0.001 && keptVoice.after > 0.001,
    `rms on the kept track: ${keptVoice.before.toFixed(5)} before, ${keptVoice.after.toFixed(5)} after`,
  );

  // ------------------------------- and is replaced, not mixed, while sending
  // While a capture is sending, the meeting hears the translation INSTEAD of the
  // user, not on top of them: the two are the same person five seconds apart.
  // The gate is held by a lease the extension renews, and it has to reach the
  // track the client kept rather than only the newest one.
  const gating = await page.evaluate(async () => {
    const rms = async (stream, ms = 600) => {
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      context.createMediaStreamSource(stream).connect(analyser);
      const buffer = new Float32Array(analyser.fftSize);
      let peak = 0;
      const end = performance.now() + ms;
      while (performance.now() < end) {
        await new Promise((r) => setTimeout(r, 40));
        analyser.getFloatTimeDomainData(buffer);
        let sum = 0;
        for (const sample of buffer) sum += sample * sample;
        peak = Math.max(peak, Math.sqrt(sum / buffer.length));
      }
      await context.close();
      return peak;
    };
    const voice = (mine) => window.postMessage({ type: 'chatofy:voice', mine }, window.origin);

    const kept = await navigator.mediaDevices.getUserMedia({ audio: true });
    // The later call the client makes for something else, as above.
    const later = await navigator.mediaDevices.getUserMedia({ audio: true });
    const before = await rms(kept);

    // A capture starts sending.
    voice(false);
    await new Promise((r) => setTimeout(r, 300));
    const held = await rms(kept);

    // A translated sentence still has to come out of that same track.
    const rate = 24000;
    const samples = new Int16Array(rate);
    for (let i = 0; i < samples.length; i += 1) {
      samples[i] = Math.round(Math.sin((2 * Math.PI * 1200 * i) / rate) * 0x5000);
    }
    let binary = '';
    for (const byte of new Uint8Array(samples.buffer)) binary += String.fromCharCode(byte);
    window.postMessage(
      { type: 'chatofy:audio', turnKey: 'gate-turn', payload: btoa(binary), sampleRate: rate },
      window.origin,
    );
    await new Promise((r) => setTimeout(r, 250));
    const translation = await rms(kept, 400);

    // The user presses Stop.
    voice(true);
    await new Promise((r) => setTimeout(r, 500));
    const released = await rms(kept);

    [kept, later].forEach((s) => s.getTracks().forEach((t) => t.stop()));
    return { before, held, translation, released };
  });

  check(
    'while sending, the meeting hears the translation instead of the user',
    gating.before > 0.001 && gating.held < 0.001 && gating.translation > 0.001,
    `rms: ${gating.before.toFixed(5)} idle, ${gating.held.toFixed(5)} held, ` +
      `${gating.translation.toFixed(5)} with a turn playing`,
  );
  check(
    'stopping the capture gives the user their own voice back',
    gating.released > 0.001,
    `rms after release: ${gating.released.toFixed(5)}`,
  );

  // ------------------------------------------ and the hold cannot outlive us
  // The gate is on a microphone in a page this extension does not control and
  // cannot be told about its own death. An offscreen document that crashes, is
  // killed by Chrome, or is thrown away by a developer reloading the extension
  // would otherwise leave the user talking into a meeting that cannot hear them,
  // with the track live, unmuted, and reporting a real device.
  const expiry = await page.evaluate(async () => {
    const rms = async (stream, ms = 500) => {
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      context.createMediaStreamSource(stream).connect(analyser);
      const buffer = new Float32Array(analyser.fftSize);
      let peak = 0;
      const end = performance.now() + ms;
      while (performance.now() < end) {
        await new Promise((r) => setTimeout(r, 40));
        analyser.getFloatTimeDomainData(buffer);
        let sum = 0;
        for (const sample of buffer) sum += sample * sample;
        peak = Math.max(peak, Math.sqrt(sum / buffer.length));
      }
      await context.close();
      return peak;
    };

    const kept = await navigator.mediaDevices.getUserMedia({ audio: true });
    window.postMessage({ type: 'chatofy:voice', mine: false }, window.origin);
    await new Promise((r) => setTimeout(r, 300));
    const held = await rms(kept);

    // Nothing renews it. Past the lease, the page decides on its own.
    await new Promise((r) => setTimeout(r, 3500));
    const afterExpiry = await rms(kept);

    kept.getTracks().forEach((t) => t.stop());
    return { held, afterExpiry };
  });

  check(
    'a hold that stops being renewed gives the microphone back on its own',
    expiry.held < 0.001 && expiry.afterExpiry > 0.001,
    `rms: ${expiry.held.toFixed(5)} held, ${expiry.afterExpiry.toFixed(5)} after the lease ran out`,
  );

  // -------------------------------------------------------- the mute promise
  // The one privacy rule: while the meeting client has muted the track it was
  // handed, the extension must stop capturing the user's microphone entirely.
  // Reported by the page world, which is the only side that can see it.
  const muteReport = await page.evaluate(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const [track] = stream.getAudioTracks();
    const seen = [];
    window.addEventListener('message', (event) => {
      if (event.source === window && event.data?.type === 'chatofy:transmitting') {
        seen.push(event.data.transmitting);
      }
    });
    await new Promise((r) => setTimeout(r, 400));
    track.enabled = false;
    await new Promise((r) => setTimeout(r, 600));
    const afterMute = seen.at(-1);
    track.enabled = true;
    await new Promise((r) => setTimeout(r, 600));
    stream.getTracks().forEach((t) => t.stop());
    return { afterMute, afterUnmute: seen.at(-1), seen };
  });

  check(
    'muting in the meeting client is reported to the extension',
    muteReport.afterMute === false && muteReport.afterUnmute === true,
    `reports: ${JSON.stringify(muteReport.seen)}`,
  );

  // And the same promise where it was actually broken. `transmitting` read
  // `enabled` off the NEWEST composed graph, so a mute landing on the track the
  // client had joined with — while a settings panel or device change had since
  // composed another — reported "transmitting" for the rest of the call. The
  // meeting heard nothing, because the muted track carries nothing; the user was
  // recorded, transcribed and translated anyway, which is exactly the case this
  // leg promises cannot happen.
  const muteOnKept = await page.evaluate(async () => {
    const kept = await navigator.mediaDevices.getUserMedia({ audio: true });
    const [keptTrack] = kept.getAudioTracks();
    const seen = [];
    window.addEventListener('message', (event) => {
      if (event.source === window && event.data?.type === 'chatofy:transmitting') {
        seen.push(event.data.transmitting);
      }
    });
    await new Promise((r) => setTimeout(r, 400));
    // The later call, which the client is NOT transmitting.
    const later = await navigator.mediaDevices.getUserMedia({ audio: true });
    // Long enough for the page world's 2s heartbeat, so "transmitting" is
    // observed rather than assumed. Without it the report stream can be empty
    // here — the state never changed — and a check reading only what arrives
    // after the mute would pass against a build that had never said yes at all.
    await new Promise((r) => setTimeout(r, 2300));
    const beforeMute = seen.at(-1);

    keptTrack.enabled = false;
    await new Promise((r) => setTimeout(r, 900));
    const afterMute = seen.at(-1);

    [kept, later].forEach((s) => s.getTracks().forEach((t) => t.stop()));
    return { beforeMute, afterMute, seen };
  });

  check(
    'a mute on the track the client kept is reported, not only on the newest',
    muteOnKept.beforeMute === true && muteOnKept.afterMute === false,
    `reports: ${JSON.stringify(muteOnKept.seen)}`,
  );

  // The check above proves the page world POSTS. It says nothing about the hops
  // after it, and those decide whether anything is ever sent: the offscreen
  // document opens assuming the client is muted, and only this relay raises it. A
  // report that stopped at the isolated content script would leave the user
  // talking, the transcript filling, and the meeting silent — with the overlay
  // blaming a mute the user never set.
  const relayed = await worker.evaluate(() =>
    (self.__seen ?? []).filter((m) => m.type === 'outbound.transmitting'),
  );
  check(
    'the page report reaches the service worker, not just the page',
    relayed.length > 0 && relayed.every((m) => typeof m.from === 'number'),
    `${relayed.length} report(s), tab ids: ${[...new Set(relayed.map((m) => m.from))].join(',') || 'none'}`,
  );

  // ------------------------------------------------------- turning it off
  await worker.evaluate(async () => {
    const KEY = 'chatofy.settings';
    const stored = await chrome.storage.local.get(KEY);
    await chrome.storage.local.set({ [KEY]: { ...(stored[KEY] ?? {}), outbound: false } });
  });
  await new Promise((r) => setTimeout(r, 1000));
  check('turning outbound off unregisters the patch', (await registered()).length === 0);

  const fresh = await context.newPage();
  await fresh.route('https://meet.google.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: MEETING_HTML }),
  );
  await fresh.goto(MEETING_URL, { waitUntil: 'domcontentloaded' });
  await fresh.waitForTimeout(400);
  const stillPatched = await fresh.evaluate(() =>
    Object.prototype.hasOwnProperty.call(navigator.mediaDevices, 'getUserMedia'),
  );
  check(
    'a user who never enables this is not detectable as a Chatofy user',
    stillPatched === false,
  );

  // The control. Without it, "the patched track is silent" and "this harness
  // cannot hear anything" are the same reading.
  const unpatchedRms = await fresh.evaluate(MEASURE_RMS);
  check(
    'the harness can hear the fake microphone at all',
    unpatchedRms > 0.001,
    `unpatched rms=${unpatchedRms.toFixed(5)}`,
  );
  check(
    'the composed track carries audio, not silence',
    patchedRms > 0.001,
    `patched rms=${patchedRms.toFixed(5)} against unpatched ${unpatchedRms.toFixed(5)}`,
  );

  // ------------------------------------------- switching a platform off
  // Last, because it stops whatever is capturing and takes the overlay off the
  // page — there is nothing after this that would still work.
  //
  // Worth a check rather than trusting the unit tests: `runsOn` is pure and
  // covered, but WHERE the worker consults it is wiring, and the first version of
  // this gate sat in `toggleCaptureFor` — which the popup's Start message does not
  // go through. It reached `startCapture` directly and recorded on a platform the
  // user had switched off. The gate is at that choke point now; this is what says
  // so.
  const setSites = (disabledSites) =>
    worker.evaluate(
      (disabledSites) =>
        chrome.storage.local.set({ 'chatofy.sites': { enabled: true, disabledSites } }),
      disabledSites,
    );

  const overlayHosts = () =>
    page.evaluate(
      () =>
        [...document.body.children].filter(
          (el) => el.tagName === 'DIV' && el.childElementCount === 0 && !el.textContent,
        ).length,
    );

  // The content script still believes a capture is running — the isolation section
  // above pushed `capturing: true` and nothing retracted it. That makes this the
  // place to check the half of the rule that matters most: a preference cannot
  // take the recording indicator off a meeting that is still being recorded. In
  // the real flow the worker stops that capture first and the render saying so is
  // what releases the overlay; here the stale state stands in for the window
  // between those two steps.
  await setSites(['meet.google.com']);
  await page.waitForTimeout(600);
  check(
    'switching a platform off does NOT remove the overlay while capture is running',
    (await overlayHosts()) === 1,
    'hosts remaining: ' + (await overlayHosts()),
  );

  // And now the render that a real stop would have sent.
  await renderCapturing(false);
  await page.waitForTimeout(400);
  check(
    'the overlay leaves the page once the capture it was reporting has stopped',
    (await overlayHosts()) === 0,
    'hosts remaining: ' + (await overlayHosts()),
  );

  // Sent from an extension page: a service worker cannot message itself, and this
  // is the exact message the popup's Start button sends.
  const starter = await context.newPage();
  watchCsp(starter, 'popup.html (start)');
  await starter.goto(`chrome-extension://${extensionId}/popup.html`);
  await starter.waitForTimeout(300);
  // Signed in for this one start. Without a session the worker refuses on that
  // alone, and this check would pass with the platform gate deleted.
  await worker.evaluate(() =>
    chrome.storage.local.set({ 'chatofy.accessToken': 'e2e-access-token' }),
  );
  await starter.evaluate(
    (tabId) => chrome.runtime.sendMessage({ to: 'worker', type: 'start', tabId }),
    await worker.evaluate(
      async () => (await chrome.tabs.query({ url: 'https://meet.google.com/*' }))[0].id,
    ),
  );
  await starter.waitForTimeout(900);
  check(
    'the worker refuses to capture a platform that is switched off',
    (await worker.evaluate(() => chrome.offscreen.hasDocument())) === false,
  );
  await worker.evaluate(() => chrome.storage.local.remove('chatofy.accessToken'));
  await starter.close();

  await setSites([]);
  await page.waitForTimeout(600);
  check('switching it back on restores the overlay', (await overlayHosts()) === 1);

  // ------------------------------- the same switch, from the Settings page
  // The checks above write `chatofy.sites` directly. This is the way a person
  // does it: the platform's switch on the Settings page, which has to write the
  // same record — and the popup on that call then says Chatofy is off here and
  // sends them back to that switch, rather than offering a Start the worker would
  // refuse.
  //
  // Signed in for this, because the popup checks setup before the site: without a
  // session it would show the setup state and say nothing about the switch.
  await worker.evaluate(() =>
    chrome.storage.local.set({ 'chatofy.accessToken': 'e2e-access-token' }),
  );
  const options = await context.newPage();
  watchCsp(options, 'options.html');
  options.on('pageerror', (error) => {
    check('no uncaught error on the Settings page', false, String(error));
  });
  await options.setViewportSize({ width: 1280, height: 800 });
  await options.goto(`chrome-extension://${extensionId}/options.html#sites`);
  const meetSwitch = '[id="run-meet.google.com"]';
  await options.waitForSelector(meetSwitch, { timeout: 5_000 }).catch(() => {});
  const switchState = () =>
    options.evaluate(
      (selector) => document.querySelector(selector)?.getAttribute('aria-checked') ?? null,
      meetSwitch,
    );
  check(
    'options.html#sites opens on the platform switches, Meet on',
    (await switchState()) === 'true',
    `aria-checked=${await switchState()}`,
  );
  await options.click(meetSwitch);
  await options
    .waitForFunction(
      (selector) => document.querySelector(selector)?.getAttribute('aria-checked') === 'false',
      meetSwitch,
      { timeout: 3_000 },
    )
    .catch(() => {});
  await page.waitForTimeout(600);
  const sitesAfter = await worker.evaluate(
    async () => (await chrome.storage.local.get('chatofy.sites'))['chatofy.sites'],
  );
  check(
    'switching Meet off on the Settings page records it',
    (await switchState()) === 'false' &&
      (sitesAfter?.disabledSites ?? []).includes('meet.google.com'),
    JSON.stringify(sitesAfter),
  );
  check(
    'and takes the overlay off the call that is not capturing',
    (await overlayHosts()) === 0,
    'hosts remaining: ' + (await overlayHosts()),
  );
  await save(options, 'options', 'sites-meet-off', { fullPage: true });

  const offPopup = await openPopup('site switched off', {
    tab: { id: await findMeetTabId(), url: MEETING_URL },
  });
  const offView = await popupView(offPopup);
  check(
    'the popup on that call says it is off here, and offers no Start',
    offView.kind === 'unavailable' &&
      offView.toggle === null &&
      offView.siteSettings &&
      offView.chip.includes(copy('extension.popup.chipOff')),
    JSON.stringify(offView),
  );
  await save(offPopup, 'popup', 'site-switched-off', { fullPage: true });

  // Its one action leads back to that switch: the Settings tab already open, moved
  // to the Sites section, not a second Settings tab.
  await options.evaluate(() => {
    location.hash = 'audio';
  });
  await options.waitForSelector(meetSwitch, { state: 'detached', timeout: 3_000 }).catch(() => {});
  await offPopup.click('#open-site-settings');
  await options.waitForSelector(meetSwitch, { timeout: 3_000 }).catch(() => {});
  const optionsTabs = context
    .pages()
    .filter((p) => p.url().startsWith(`chrome-extension://${extensionId}/options.html`));
  check(
    "the popup's Open Settings brings the open Settings tab to its Sites section",
    optionsTabs.length === 1 &&
      options.url().endsWith('#sites') &&
      (await options.$(meetSwitch)) !== null,
    `${optionsTabs.length} Settings tab(s), at ${options.url()}`,
  );
  await offPopup.close();

  await options.click(meetSwitch);
  await page.waitForTimeout(600);
  check(
    'switching Meet back on from Settings restores the overlay',
    (await switchState()) === 'true' && (await overlayHosts()) === 1,
    `aria-checked=${await switchState()}, hosts ${await overlayHosts()}`,
  );
  await options.close();
  await worker.evaluate(() => chrome.storage.local.remove('chatofy.accessToken'));

  // ------------------------------------------- signing in and out, live
  // Every overlay offers Start or Sign in by whether a session is stored, and a
  // sign-in finishing in another tab must flip it without a reload. The panel is
  // behind a closed shadow root, so what is checked is the render the worker
  // sends: its own `chrome.tabs.sendMessage`, wrapped to note each one.
  const meetTabId = await worker.evaluate(
    async () => (await chrome.tabs.query({ url: 'https://meet.google.com/*' }))[0].id,
  );
  await worker.evaluate(() => {
    self.__renders = [];
    const send = chrome.tabs.sendMessage.bind(chrome.tabs);
    chrome.tabs.sendMessage = (tabId, message, ...rest) => {
      if (message?.to === 'content' && message.type === 'render') {
        self.__renders.push({
          tabId,
          signedIn: message.state?.signedIn,
          expand: message.state?.expand,
          capture: message.state?.errors?.capture,
        });
      }
      return send(tabId, message, ...rest);
    };
  });
  const lastSignedIn = () =>
    worker.evaluate(
      (tabId) => self.__renders.filter((r) => r.tabId === tabId).at(-1)?.signedIn,
      meetTabId,
    );
  await worker.evaluate(() =>
    chrome.storage.local.set({ 'chatofy.accessToken': 'e2e-access-token' }),
  );
  await page.waitForTimeout(500);
  check(
    'a session starting re-renders the meeting overlay as signed in',
    (await lastSignedIn()) === true,
    `last render: ${await lastSignedIn()}`,
  );
  await worker.evaluate(() => chrome.storage.local.remove('chatofy.accessToken'));
  await page.waitForTimeout(500);
  check(
    'a session ending re-renders it as signed out, offering sign-in',
    (await lastSignedIn()) === false,
    `last render: ${await lastSignedIn()}`,
  );

  // Signed out, a start captures nothing — not even long enough for the
  // offscreen document to refuse — and opens that tab's panel on the prompt.
  // Sent from an extension page: the popup's Start, which reaches the same
  // choke point the shortcut and the menu do.
  const asker = await context.newPage();
  watchCsp(asker, 'popup.html (signed out)');
  await asker.goto(`chrome-extension://${extensionId}/popup.html`);
  await asker.waitForTimeout(300);
  await worker.evaluate(() => {
    self.__renders = [];
  });
  await asker.evaluate(
    (tabId) => chrome.runtime.sendMessage({ to: 'worker', type: 'start', tabId }),
    meetTabId,
  );
  await asker.waitForTimeout(900);
  check(
    'a signed-out start opens no offscreen document',
    (await worker.evaluate(() => chrome.offscreen.hasDocument())) === false,
  );
  const refusal = await worker.evaluate(
    (tabId) => self.__renders.filter((r) => r.tabId === tabId).at(-1),
    meetTabId,
  );
  check(
    'a signed-out start opens the meeting overlay on its sign-in prompt',
    refusal?.expand === true && refusal?.signedIn === false,
    JSON.stringify(refusal),
  );

  // The sign-in message is honoured only from the overlay. The popup page is
  // an extension context with no tab, which is exactly the sender to refuse.
  const tabsBefore = await worker.evaluate(async () => (await chrome.tabs.query({})).length);
  await asker.evaluate(() => chrome.runtime.sendMessage({ to: 'worker', type: 'signIn' }));
  await asker.waitForTimeout(600);
  const tabsAfter = await worker.evaluate(async () => (await chrome.tabs.query({})).length);
  check(
    'a sign-in asked for by anything but the overlay opens no tab',
    tabsAfter === tabsBefore,
    `${tabsBefore} tabs before, ${tabsAfter} after`,
  );
  await asker.close();

  // Nor before the recording notice has been read, by any route. The popup
  // withholds Start in that state, but the keyboard shortcut, the context menu
  // and the overlay's own Start reach the worker without it. A key sent into
  // the page through the DevTools protocol never reaches Chrome's command
  // handling, so the shortcut is fired by dispatching `onCommand` inside the
  // worker: the listener it runs is the shortcut's own. Signed in for this, so
  // the notice is
  // the only gate left to refuse: without a session the sign-in gate would
  // refuse on its own and these checks would pass with the notice gate deleted.
  await worker.evaluate(() =>
    Promise.all([
      chrome.storage.local.remove('chatofy.recordingNoticeSeen'),
      chrome.storage.local.set({ 'chatofy.accessToken': 'e2e-access-token' }),
    ]),
  );
  await page.waitForTimeout(500);
  const noticeRefusal = () =>
    worker.evaluate(
      (tabId) => self.__renders.filter((r) => r.tabId === tabId && r.expand === true).at(-1),
      meetTabId,
    );
  const noticeLine = copy('extension.error.readNoticeFirst');
  const noticeTabOpen = () =>
    context.pages().some((p) => isWelcome(p) && p.url().endsWith('#notice'));
  const noticeRoutes = [
    {
      name: 'the keyboard shortcut',
      run: () =>
        worker.evaluate(async (tabId) => {
          chrome.commands.onCommand.dispatch('toggle-capture', await chrome.tabs.get(tabId));
        }, meetTabId),
    },
    {
      // The context menu item's own listener, dispatched the same way.
      name: 'the context menu',
      run: () =>
        worker.evaluate(async (tabId) => {
          chrome.contextMenus.onClicked.dispatch(
            { menuItemId: 'chatofy-toggle-capture', editable: false, pageUrl: '' },
            await chrome.tabs.get(tabId),
          );
        }, meetTabId),
    },
    {
      // The message the popup's Start sends, from an extension page.
      name: 'a start sent to the worker',
      run: async () => {
        const sender = await context.newPage();
        await sender.goto(`chrome-extension://${extensionId}/popup.html`);
        await sender.waitForTimeout(300);
        await sender.evaluate(
          (tabId) => chrome.runtime.sendMessage({ to: 'worker', type: 'start', tabId }),
          meetTabId,
        );
        await sender.close();
      },
    },
    {
      // The exact message the overlay's Start sends, from the content script's
      // own world on the meeting tab, so the worker sees the same sender.
      name: "the overlay's Start",
      run: () =>
        worker.evaluate(async (tabId) => {
          await chrome.scripting.executeScript({
            target: { tabId },
            world: 'ISOLATED',
            func: () =>
              chrome.runtime
                .sendMessage({ to: 'worker', type: 'toggle' })
                .then(() => true)
                .catch(() => true),
          });
        }, meetTabId),
    },
  ];
  for (const route of noticeRoutes) {
    await worker.evaluate(() => {
      self.__renders = [];
    });
    for (const p of context.pages().filter(isWelcome)) await p.close();
    await route.run();
    await page.waitForTimeout(900);
    check(
      `${route.name} starts no capture before the recording notice has been read`,
      (await worker.evaluate(() => chrome.offscreen.hasDocument())) === false,
    );
    const refused = await noticeRefusal();
    check(
      `${route.name}, refused for the notice, opens the overlay on why and the notice itself`,
      refused?.capture === noticeLine && noticeTabOpen(),
      `${JSON.stringify(refused)}; notice tab open: ${noticeTabOpen()}`,
    );
  }
  for (const p of context.pages().filter(isWelcome)) await p.close();
  await worker.evaluate(() => {
    self.__renders = [];
  });
  await worker.evaluate(() => chrome.storage.local.set({ 'chatofy.recordingNoticeSeen': true }));
  await page.waitForTimeout(600);
  const afterRead = await worker.evaluate(
    (tabId) => self.__renders.filter((r) => r.tabId === tabId).at(-1),
    meetTabId,
  );
  check(
    'reading the notice takes the line saying it must be read off the overlay',
    afterRead !== undefined && afterRead.capture === undefined,
    JSON.stringify(afterRead),
  );
  await worker.evaluate(() => chrome.storage.local.remove('chatofy.accessToken'));
  await page.waitForTimeout(300);

  // ------------------------------------------------------ the screenshot set
  /*
   * The rest of the stills. The states are reached by controlling what the page is
   * told rather than by waiting for the right moment to arrive — a set that
   * depends on timing is a set that quietly loses a state and still writes a
   * folder full of files.
   */
  // ---- overlay, on the meeting page it actually lives on --------------------
  const renderOverlay = (state) =>
    worker.evaluate(async (state) => {
      const [tab] = await chrome.tabs.query({ url: 'https://meet.google.com/*' });
      await chrome.tabs.sendMessage(tab.id, { to: 'content', type: 'render', state });
    }, state);

  // With the settings the worker sends, so the directions row and the quick
  // settings are drawn as a reader sees them.
  const panelSettings = (outbound) => ({
    languagePair: { source: 'en', target: 'vi' },
    voice: { speak: true, gender: 'female', speed: 1, volume: 1 },
    outbound,
  });
  const idle = {
    capturing: false,
    lines: [],
    outbound: 'off',
    errors: {},
    patched: true,
    settings: panelSettings(false),
  };
  const turns = [
    {
      sessionId: 's1',
      sourceText: 'So where did we land on the pricing question?',
      targetText: 'Vậy chúng ta đã chốt về câu hỏi giá chưa?',
      final: true,
      origin: 'them',
      language: 'en',
    },
    {
      sessionId: 's1',
      sourceText: 'Tôi nghĩ chúng ta nên giữ mức cũ thêm một quý nữa.',
      targetText: 'I think we should hold the current price for another quarter.',
      final: true,
      origin: 'me',
      language: 'vi',
    },
    {
      sessionId: 's1',
      sourceText: 'That works for me, let us revisit in January',
      targetText: 'Được, tháng Một mình xem lại',
      final: false,
      origin: 'them',
      language: 'en',
    },
  ];

  const overlayStates = [
    ['pill-idle', idle],
    ['pill-recording', { ...idle, capturing: true }],
  ];
  const panelStates = [
    ['panel-idle-empty', idle],
    ['panel-recording-empty', { ...idle, capturing: true }],
    ['panel-with-turns', { ...idle, capturing: true, lines: turns }],
    // Errors as the extension words them (`reader-facing-error.ts`), not
    // stand-in literals, so the pictures show the rows a reader would see.
    ['error-capture', { ...idle, errors: { capture: copy('extension.error.tabCaptureFailed') } }],
    ['panel-signed-out', { ...idle, signedIn: false }],
    [
      'error-both-legs',
      {
        ...idle,
        capturing: true,
        lines: turns.slice(0, 1),
        errors: {
          inbound: copy('common.realtime.connectionLost'),
          outbound: copy('extension.error.microphoneFailed'),
        },
      },
    ],
    ['outbound-sending', { ...idle, capturing: true, lines: turns, outbound: 'sending' }],
    ['outbound-muted', { ...idle, capturing: true, lines: turns, outbound: 'muted' }],
    ['outbound-not-patched', { ...idle, capturing: true, outbound: 'monitor', patched: false }],
    // Both directions on the row under the title bar, the reader's leg off then on.
    ['panel-directions-mic-off', { ...idle, capturing: true, lines: turns }],
    [
      'panel-directions-mic-on',
      {
        ...idle,
        capturing: true,
        lines: turns,
        outbound: 'sending',
        settings: panelSettings(true),
        microphone: 'granted',
      },
    ],
    // The reader's leg on before Start, with Chrome not yet asked for the mic.
    ['panel-mic-not-allowed', { ...idle, settings: panelSettings(true), microphone: 'prompt' }],
    [
      'panel-language-mismatch',
      {
        ...idle,
        capturing: true,
        lines: turns,
        languageMismatch: { detected: 'vi', languagePair: { source: 'en', target: 'vi' } },
      },
    ],
  ];

  /**
   * Which of the two surfaces is showing, measured rather than assumed.
   *
   * Expansion is internal state toggled by a click, and earlier sections of this
   * run leave it wherever they left it. Assuming collapsed produced two stills
   * labelled "pill" that were photographs of the panel — a set that is wrong is
   * worse than one that is missing, because it gets signed off.
   *
   * The shadow root is closed, so the answer comes from how tall the region that
   * retargets to the host is. The pill is one row; the panel is most of a corner.
   */
  // The shadow root is closed, so the pill cannot be selected — only found. The
  // same discovery the isolation probe uses: the point where a hit test retargets
  // to the host is the overlay, wherever it has moved to.
  const overlayPoint = () =>
    page.evaluate(() => {
      const host = [...document.body.children].find(
        (el) => el.tagName === 'DIV' && el.childElementCount === 0 && !el.textContent,
      );
      for (let dy = 6; dy < 120; dy += 6) {
        for (let dx = 6; dx < 320; dx += 6) {
          const x = window.innerWidth - dx;
          const y = window.innerHeight - dy;
          if (document.elementFromPoint(x, y) === host) return { x, y };
        }
      }
      return null;
    });

  /**
   * The box the overlay occupies, measured through hit tests.
   *
   * The shadow root is closed, so nothing inside it can be selected — but the region
   * that retargets to the host can be mapped, and its height says which surface is
   * showing. The pill is one row; the panel is most of a corner.
   */
  const overlayBox = () =>
    page.evaluate(() => {
      const host = [...document.body.children].find(
        (el) => el.tagName === 'DIV' && el.childElementCount === 0 && !el.textContent,
      );
      let minX = Infinity;
      let maxX = -1;
      let minY = Infinity;
      let maxY = -1;
      for (let y = window.innerHeight - 4; y > window.innerHeight - 560 && y > 0; y -= 4) {
        for (let x = window.innerWidth - 4; x > window.innerWidth - 420 && x > 0; x -= 4) {
          if (document.elementFromPoint(x, y) !== host) continue;
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
      }
      return maxX < 0 ? null : { minX, maxX, minY, maxY, height: maxY - minY };
    });

  /**
   * Collapsing and expanding are not the same click.
   *
   * Expanding means pressing the pill, which is the whole of what is on screen.
   * Collapsing means pressing the chevron at the top right of the panel's header —
   * a scan upward from the bottom corner lands on the control row instead and does
   * nothing, which is how the first version of this filed a photograph of the panel
   * under the name of the pill.
   */
  const setExpanded = async (want) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const box = await overlayBox();
      if (!box) return false;
      if (box.height > 120 === want) return true;
      const target = want
        ? { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }
        : { x: box.maxX - 12, y: box.minY + 14 };
      await page.mouse.click(target.x, target.y);
      await page.waitForTimeout(250);
    }
    const box = await overlayBox();
    return Boolean(box) && box.height > 120 === want;
  };

  // The probes above look for the overlay in the bottom-right corner, which is
  // where the panel opens until someone moves it. A frame remembered for this
  // host would put it elsewhere, so none is left to be remembered.
  await worker.evaluate(() => chrome.storage.local.remove('chatofy.overlayFrames'));
  await renderOverlay(idle);
  await page.waitForTimeout(150);
  const collapsed = await setExpanded(false);
  check('the overlay can be collapsed to its pill', collapsed, JSON.stringify(await overlayBox()));

  for (const [name, state] of overlayStates) {
    await renderOverlay(state);
    // Collapsed again after each render, not once before the loop. Capture starting
    // opens the panel by itself (overlay.ts, the `expanded = true` on the rising
    // edge of capturing), so photographing the recording PILL means undoing that
    // deliberately — the first version of this loop measured expansion once, then
    // filed a picture of the panel under the name of the pill.
    await page.waitForTimeout(150);
    if (!(await setExpanded(false))) {
      check(`the overlay can be collapsed for ${name}`, false, 'still expanded');
    }
    await save(page, 'overlay', name);
  }

  const expanded = await setExpanded(true);
  check('the overlay can be expanded to its panel', expanded, JSON.stringify(await overlayBox()));

  for (const [name, state] of panelStates) {
    await renderOverlay(state);
    await page.waitForTimeout(150);
    await save(page, 'overlay', name);
  }

  // The who-speaks-what menu, opened from the directions row: the first row under
  // the title bar, found by measuring where the panel starts. The header is
  // 40 px tall, so 56 px down is the middle of the row beneath it.
  await renderOverlay({ ...idle, capturing: true, lines: turns });
  await page.waitForTimeout(150);
  const menuFrom = await overlayBox();
  if (menuFrom) {
    await page.mouse.click(menuFrom.minX + 80, menuFrom.minY + 56);
    await page.waitForTimeout(200);
    await save(page, 'overlay', 'panel-languages-menu-open');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
  }

  // A short viewport, because the panel is capped as a fraction of it and the row
  // carrying Stop is what gets cut when the transcript refuses to shrink. This is
  // the state the min-height rule exists for, and it is only visible in a picture.
  const tall = { ...idle, capturing: true, lines: [...turns, ...turns, ...turns] };
  await renderOverlay(tall);
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.waitForTimeout(200);
  await save(page, 'overlay', 'panel-short-viewport');
  await page.setViewportSize({ width: 1280, height: 720 });

  // ---- the overlay's capture timer -------------------------------------------
  // The header says how long this call has been captured, counted from the
  // worker's `capturingSince`. Read through the DevTools protocol, because the
  // root is closed and nothing on the page can read inside it — which is the
  // point of it being closed, and is not weakened by a debugger looking in.
  const cdp = await context.newCDPSession(page);
  const overlayText = async () => {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const texts = [];
    const walk = (node, inShadow) => {
      if (inShadow && node.nodeType === 3) texts.push(node.nodeValue);
      for (const child of node.children ?? []) walk(child, inShadow);
      for (const shadow of node.shadowRoots ?? []) walk(shadow, true);
    };
    walk(root, false);
    return texts.join(' ').replace(/\s+/g, ' ');
  };
  const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** Seconds shown by `key`'s "… · mm:ss", or null if no such text is on screen. */
  const elapsedShown = (text, key) => {
    const pattern = new RegExp(
      escapeRegExp(copy(key, { elapsed: '\u0000' })).replace('\u0000', '(\\d{2}):(\\d{2})'),
    );
    const match = pattern.exec(text);
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  };

  await renderOverlay({
    ...idle,
    capturing: true,
    lines: turns,
    capturingSince: Date.now() - 65_000,
    expand: true,
  });
  await page.waitForTimeout(300);
  const overlayTimerFirst = elapsedShown(await overlayText(), 'extension.overlay.capturingFor');
  await save(page, 'overlay', 'panel-capture-timer');
  await page.waitForTimeout(2_100);
  const overlayTimerLater = elapsedShown(await overlayText(), 'extension.overlay.capturingFor');
  check(
    "the overlay's header counts the capture in mm:ss from when it began",
    overlayTimerFirst !== null &&
      overlayTimerFirst >= 65 &&
      overlayTimerFirst <= 70 &&
      overlayTimerLater !== null &&
      overlayTimerLater > overlayTimerFirst,
    `${overlayTimerFirst}s, then ${overlayTimerLater}s two seconds later`,
  );

  // ---- the call, said by who speaks what -------------------------------------
  // Read out of the closed root the same way: the row under the title bar says
  // both directions, and each line names its speaker and the language it was in.
  await renderOverlay({ ...idle, capturing: true, lines: turns, expand: true });
  await page.waitForTimeout(200);
  const callText = await overlayText();
  const directionsOff = `${copy('extension.overlay.directionThem', { from: 'EN', to: 'VI' })} · ${copy('extension.overlay.directionMeOff')}`;
  const themInEnglish = copy('extension.overlay.speakerIn', {
    who: copy('extension.overlay.them'),
    language: 'EN',
  });
  check(
    'the panel says both directions and labels each line with its speaker and language',
    callText.includes(directionsOff) && callText.includes(themInEnglish),
    callText.slice(0, 200),
  );

  // ---- moving and resizing the panel -----------------------------------------
  // The panel is a floating window the reader can put anywhere on the call and
  // size to taste, and the choice is remembered per site. Driven with real mouse
  // input, since what is under test is the pointer handling inside the closed
  // root, and measured from outside the same way the probes above measure it:
  // the region that hit-tests to the host, scanned over the whole viewport now
  // that it may be anywhere.
  const overlayFrame = () =>
    page.evaluate(() => {
      const host = [...document.body.children].find(
        (el) => el.tagName === 'DIV' && el.childElementCount === 0 && !el.textContent,
      );
      let minX = Infinity;
      let maxX = -1;
      let minY = Infinity;
      let maxY = -1;
      for (let y = 2; y < window.innerHeight; y += 4) {
        for (let x = 2; x < window.innerWidth; x += 4) {
          if (document.elementFromPoint(x, y) !== host) continue;
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
      }
      return maxX < 0 ? null : { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
    });
  const storedFrame = () =>
    worker.evaluate(
      async () =>
        (await chrome.storage.local.get('chatofy.overlayFrames'))['chatofy.overlayFrames']?.[
          'meet.google.com'
        ] ?? null,
    );
  const drag = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let step = 1; step <= 10; step += 1) {
      await page.mouse.move(
        from.x + ((to.x - from.x) * step) / 10,
        from.y + ((to.y - from.y) * step) / 10,
      );
    }
    await page.mouse.up();
    // Past the save's debounce, so what is measured next is what was stored.
    await page.waitForTimeout(700);
  };
  const sameFrame = (a, b) =>
    Boolean(a && b) && ['minX', 'minY', 'w', 'h'].every((side) => Math.abs(a[side] - b[side]) <= 4);
  const live = { ...idle, capturing: true, lines: turns, capturingSince: Date.now(), expand: true };

  await worker.evaluate(() => chrome.storage.local.remove('chatofy.overlayFrames'));
  await renderOverlay(live);
  await page.waitForTimeout(300);
  const viewport = page.viewportSize();
  const homeFrame = await overlayFrame();
  check(
    'the panel opens in the bottom-right corner while no frame is remembered',
    Boolean(homeFrame) &&
      homeFrame.maxX >= viewport.width - 40 &&
      homeFrame.maxY >= viewport.height - 40 &&
      (await storedFrame()) === null,
    JSON.stringify(homeFrame),
  );

  // By the title bar, to the top-left.
  await drag({ x: homeFrame.minX + 110, y: homeFrame.minY + 18 }, { x: 120, y: 40 });
  const dragged = await overlayFrame();
  check(
    'dragging the title bar moves the panel, and the new place is stored',
    Boolean(dragged) && dragged.minX < 40 && dragged.minY < 40 && (await storedFrame()) !== null,
    `${JSON.stringify(dragged)}, stored ${JSON.stringify(await storedFrame())}`,
  );
  await save(page, 'overlay', 'panel-dragged');

  // From the corner facing open space: the bottom-right, now it sits top-left.
  await drag(
    { x: dragged.maxX - 6, y: dragged.maxY - 6 },
    { x: dragged.maxX - 6 + 160, y: dragged.maxY - 6 + 120 },
  );
  const resized = await overlayFrame();
  check(
    'dragging the free corner resizes the panel',
    Boolean(resized) && resized.w > dragged.w + 100 && resized.h > dragged.h + 60,
    `${JSON.stringify(dragged)} -> ${JSON.stringify(resized)}`,
  );
  await save(page, 'overlay', 'panel-resized');

  const waitForHost = () =>
    page
      .waitForFunction(
        () =>
          [...document.body.children].filter(
            (el) => el.tagName === 'DIV' && el.childElementCount === 0 && !el.textContent,
          ).length === 1,
        null,
        { timeout: 5_000 },
      )
      .catch(() => {});
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForHost();
  await page.waitForTimeout(300);
  await renderOverlay(live);
  await page.waitForTimeout(400);
  const reloaded = await overlayFrame();
  check(
    'a reload puts the panel back where it was moved, at the size it was given',
    sameFrame(reloaded, resized),
    `${JSON.stringify(resized)} before, ${JSON.stringify(reloaded)} after`,
  );
  await save(page, 'overlay', 'panel-after-reload');

  // Forgotten again, and the default comes back with it, so nothing after this
  // inherits a moved panel.
  await worker.evaluate(() => chrome.storage.local.remove('chatofy.overlayFrames'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForHost();
  await page.waitForTimeout(300);
  await renderOverlay(live);
  await page.waitForTimeout(400);
  const forgotten = await overlayFrame();
  check(
    'with the remembered frame cleared, the panel is back in its default place',
    sameFrame(forgotten, homeFrame),
    `${JSON.stringify(homeFrame)} default, ${JSON.stringify(forgotten)} now`,
  );
  await cdp.detach();

  // ---- popup ----------------------------------------------------------------
  const BASE_SETTINGS = {
    languagePair: { source: 'en', target: 'vi' },
    voiceGender: 'female',
    reportMetrics: false,
    outbound: false,
  };
  const SETUP_STEP_COPY = {
    notice: 'extension.popup.setupStepNotice',
    signIn: 'extension.popup.setupStepSignIn',
  };

  /**
   * One popup state: storage seeded, the popup opened over `tabUrl`, then measured
   * and photographed.
   *
   * `expect` is the state this seed must produce. Asserted rather than assumed, so
   * a seed that lands somewhere else fails by name instead of filing a picture of
   * the wrong state under this one's name.
   */
  const popupShot = async (name, options) => {
    const {
      expect,
      setupStep,
      tabUrl = MEETING_URL,
      overlay = { capturing: false, lines: [], outbound: 'off', errors: {}, patched: true },
      permission = 'granted',
      settings = BASE_SETTINGS,
      sites = { enabled: true, disabledSites: [] },
      consentSeen = true,
      signedIn = true,
      // The tab the worker records as captured; the popup words a capture by
      // whether it is the tab under it.
      capturedTabId,
      afterLoad,
    } = options;

    await worker.evaluate(
      async (seed) => {
        await chrome.storage.local.clear();
        await chrome.storage.local.set({
          'chatofy.settings': seed.settings,
          'chatofy.sites': seed.sites,
        });
        if (seed.consentSeen)
          await chrome.storage.local.set({ 'chatofy.recordingNoticeSeen': true });
        if (seed.signedIn)
          await chrome.storage.local.set({ 'chatofy.accessToken': 'e2e-access-token' });
        await chrome.storage.session.remove('pendingWebSignIn');
        if (seed.capturedTabId !== undefined)
          await chrome.storage.session.set({ 'chatofy.activeTabId': seed.capturedTabId });
      },
      { settings, sites, consentSeen, signedIn, capturedTabId },
    );

    const p = await openPopup(name, { tab: { id: 1, url: tabUrl }, overlay, permission });
    if (afterLoad) await afterLoad(p);
    const view = await popupView(p);

    check(
      `the popup rendered — ${name}`,
      view.kind === expect,
      `${view.kind ?? 'nothing'}, expected ${expect}`,
    );

    // Start and Stop exist only where they can act. Absent rather than disabled
    // everywhere else: setup in particular is where a capture before the notice
    // or without a session would happen, and the only safe Start there is none.
    check(
      `Start or Stop is offered only on a call or a capture — ${name}`,
      (view.toggle !== null) === (view.kind === 'ready' || view.kind === 'capturing'),
      `${view.kind}: ${view.toggle === null ? 'no toggle' : `toggle "${view.toggle}"`}`,
    );
    if (setupStep) {
      check(
        `setup names the step that is left — ${name}`,
        view.setup.includes(copy(SETUP_STEP_COPY[setupStep])),
        view.setup || 'no setup line',
      );
    }
    // The failure line is a failure line now, not a status bar that always says
    // something: on a healthy state it is not there at all.
    check(
      `no failure line on a healthy state — ${name}`,
      view.failure === null,
      view.failure ?? 'none',
    );

    /*
     * The popup never scrolls. The inner scroller is gone: every state has to fit
     * Chrome's 600px cap at 320 wide, and a state that does not is clipped or
     * scrolls inside a window too small to show it is scrolling.
     *
     * Not allowed to pass on an empty page: a document that never assembled
     * overflows by zero, so a zero height fails here rather than reading clean.
     * Sideways is measured on the state's own box too, because that is where it
     * happened before: a fieldset's `min-inline-size: min-content` pushed one group
     * to 327px inside a 288px column.
     */
    const fit = await p.evaluate(() => {
      const doc = document.scrollingElement ?? document.documentElement;
      const body = document.body;
      const state = document.getElementById('state');
      return {
        height: Math.ceil(body.getBoundingClientRect().height),
        body: body.scrollHeight - body.clientHeight,
        document: doc.scrollHeight - doc.clientHeight,
        sideways: Math.max(
          doc.scrollWidth - doc.clientWidth,
          state ? state.scrollWidth - state.clientWidth : 0,
        ),
        width: state?.clientWidth ?? 0,
      };
    });
    check(
      `the popup does not scroll — ${name}`,
      fit.height > 0 && fit.height <= 600 && fit.body <= 0 && fit.document <= 0,
      `${fit.height}px tall, overflowing body by ${fit.body}px, document by ${fit.document}px`,
    );
    check(
      `the popup does not scroll sideways — ${name}`,
      fit.width > 0 && fit.sideways <= 0,
      `${fit.width}px wide, overflowing by ${fit.sideways}px`,
    );

    const file = await save(p, 'popup', name, { fullPage: true });
    await p.close();
    // Not left for the worker to find on its next wake: no capture runs here.
    if (capturedTabId !== undefined)
      await worker.evaluate(() => chrome.storage.session.remove('chatofy.activeTabId'));
    return file;
  };

  // Nothing can be captured before the notice, and nothing without an identity.
  await popupShot('setup-notice', { expect: 'setup', setupStep: 'notice', consentSeen: false });
  await popupShot('setup-sign-in', { expect: 'setup', setupStep: 'signIn', signedIn: false });
  await popupShot('ready', { expect: 'ready' });

  // The popup's own count of the running capture, in the header chip, from the
  // worker's `capturingSince`: the same mm:ss the overlay shows.
  await popupShot('capturing-timer', {
    expect: 'capturing',
    capturedTabId: 1,
    overlay: {
      capturing: true,
      capturingSince: Date.now() - 65_000,
      lines: [],
      outbound: 'off',
      errors: {},
      patched: true,
    },
    afterLoad: async (p) => {
      const chip = () => p.evaluate(() => document.getElementById('chrome')?.textContent ?? '');
      const shown = (text) => {
        const match = new RegExp(
          `${escapeRegExp(copy('extension.popup.chipTranslating'))} · (\\d{2}):(\\d{2})`,
        ).exec(text);
        return match ? Number(match[1]) * 60 + Number(match[2]) : null;
      };
      const first = shown(await chip());
      await p.waitForTimeout(2_100);
      const later = shown(await chip());
      check(
        "the popup's header counts the capture in mm:ss from when it began",
        first !== null && first >= 65 && first <= 70 && later !== null && later > first,
        `${first}s, then ${later}s two seconds later`,
      );
    },
  });
  // A capture keeps its Stop whatever tab the popup is opened over.
  await popupShot('capturing-from-another-tab', {
    expect: 'capturing',
    tabUrl: 'https://example.com/',
    capturedTabId: 42,
    overlay: { capturing: true, lines: [], outbound: 'off', errors: {}, patched: true },
    afterLoad: async (p) => {
      const shown = await p.evaluate(() => ({
        detail: document.getElementById('capture-detail')?.textContent ?? null,
        button: document.getElementById('show-panel')?.textContent ?? null,
      }));
      check(
        'over another tab, the popup says the call is elsewhere and offers to go there',
        shown.detail === copy('extension.status.capturingElsewhere') &&
          shown.button === copy('extension.popup.goToCall'),
        JSON.stringify(shown),
      );
    },
  });
  await popupShot('not-meeting', { expect: 'unavailable', tabUrl: 'https://example.com/' });
  await popupShot('zoom-desktop', {
    expect: 'unavailable',
    tabUrl: 'https://zoom.us/j/9876543210',
    afterLoad: async (p) => {
      check(
        'a Zoom link that is not the web client says so',
        (await p.$('#zoom-desktop')) !== null,
      );
    },
  });
  await popupShot('microphone-notice', {
    expect: 'ready',
    settings: { ...BASE_SETTINGS, outbound: true },
    permission: 'prompt',
    afterLoad: async (p) => {
      check(
        'with outbound on and no microphone, the popup offers to allow it before Start',
        (await p.$('#mic-allow')) !== null && (await p.$('#toggle')) !== null,
      );
    },
  });
  await popupShot('switched-off-everywhere', {
    expect: 'unavailable',
    sites: { enabled: false, disabledSites: [] },
    afterLoad: async (p) => {
      check(
        'switched off everywhere, the popup points at the Sites settings',
        (await p.$('#open-site-settings')) !== null,
      );
    },
  });
  // The most the popup is asked to hold off a call: the platform list, with the
  // microphone notice's conditions also true.
  await popupShot('not-meeting-microphone-off', {
    expect: 'unavailable',
    tabUrl: 'https://example.com/',
    settings: { ...BASE_SETTINGS, outbound: true },
    permission: 'prompt',
  });

  writeFileSync(resolve(shotsDir, 'index.txt'), `${shots.length} states\n\n${shots.join('\n')}\n`);
  // Every state named above produced a file, and no file was produced that no
  // state asked for. Counting against a hard-coded total instead meant any state
  // added anywhere turned this red for a reason unrelated to what it guards.
  const duplicates = shots.filter((shot, index) => shots.indexOf(shot) !== index);
  check(
    'the screenshot set covers every state in the inventory',
    shots.length === new Set(shots).size && shots.length > 0,
    `${shots.length} written to e2e/screenshots${duplicates.length ? `, duplicated: ${duplicates.join(', ')}` : ''}`,
  );

  // Last, so it covers every extension page this run opened rather than only the
  // ones opened before it. The popup is now a React and Tailwind surface, and this
  // is the check that says MV3's policy has no objection to what that ships.
  //
  // It does not cover the service worker: Chrome logs a refusal there to the
  // worker's own console, which this harness has no handle on. `background.js` is
  // still read by the build-time grep, so the gap is in the strong evidence only.
  check(
    'no content-security-policy refusal on any extension page',
    cspRefusals.length === 0,
    cspRefusals.length ? cspRefusals.join(' | ') : `${cspWatched} pages watched`,
  );
} finally {
  await context.close();
  rmSync(userDataDir, { recursive: true, force: true });
}

console.log(`\n${results.filter((r) => r.passed === true).length} passed, ${failures} failed`);
console.log(
  '\nStill a hand check, and why:\n' +
    '  - whether a meeting page can hide the overlay from OUTSIDE the shadow tree:\n' +
    '    `body { display: none }`, `body { content-visibility: hidden }` and a filter\n' +
    '    on `html` all work, and nothing in a shadow sheet can reach an ancestor. The\n' +
    '    filter is the worst of them — invisible overlay, passing hit test\n' +
    '  - the isolation checks above are the closest thing to coverage those\n' +
    '    invariants have. This suite does now run in CI (the `e2e` job), so they\n' +
    '    guard every PR rather than only the runs someone remembers to start\n' +
    '  - whether the grant given on the grant page is the one the OFFSCREEN document\n' +
    '    then uses: `--use-fake-ui-for-media-stream` accepts for every origin, so it\n' +
    '    cannot tell an inherited grant from an auto-accepted second prompt\n' +
    "  - whether Meet, Zoom and Facebook's own clients keep working: this serves\n" +
    '    its own page at their URLs, not their code\n' +
    '  - whether any of it sounds right, and what two legs cost one CPU',
);
process.exit(failures > 0 ? 1 : 0);
