import { readdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';
import { en, vi, zh, type MessageKey, type Messages } from '@chatofy/i18n';
import { apiHostPermission } from './src/api-host-permission';
import { INVENTORY_PATH, serializeInventory } from './src/build-inventory';
import { webConnectableMatch } from './src/web-origin';

/**
 * The manifest's own words, localised the way Chrome localises a manifest: each
 * `__MSG_name__` is looked up in `_locales/<locale>/messages.json` against the
 * browser's language, falling back to `default_locale`.
 *
 * Generated from `@chatofy/i18n` at build time rather than kept as JSON under
 * `public/`, so the store listing and the extension's UI are written in one place.
 * Chrome names Simplified Chinese `zh_CN`; a bare `zh` folder is not a locale it reads.
 * `zh_TW` carries the same dictionary: the UI maps every `zh-*` browser to `zh`
 * (`src/i18n.ts`), and without its own folder Chrome would fall back to the English
 * manifest under a Chinese popup.
 */
const MANIFEST_MESSAGES = {
  extensionName: 'extension.manifest.name',
  extensionDescription: 'extension.manifest.description',
  toggleCommand: 'extension.manifest.toggleCommand',
} as const satisfies Record<string, MessageKey>;

const CHROME_LOCALES: Record<string, Messages> = { en, vi, zh_CN: zh, zh_TW: zh };

/** Base64 SubjectPublicKeyInfo (RSA-2048) behind the manifest's `key`; see below. */
const EXTENSION_PUBLIC_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA0CtI1fUeHBwnIWOxR4H//wndRZirTiXJO9zmErHzK9H6byHc4P/ZU4poAWArRbvOjC5RcOosrRKRRsNASQbLO1p35eQCiI55DpZQt4Z9t/HK61OqMRUIstqbZULILKL6bUuTwL1EA/ozU/pQ7hQp0UZ/Y+Ilcbi2tDARdCTAE2a2gCFnWxvmFnQszH9YJJq0hdn8i5IrktHnqLCoubptNh/8soH8C0exYWCPZ1hHGSe1eur2OeaLAo7L1IP8ZhiS+oEfP/mSLDSTJaZFFjhzqtfNxqJDM7qOxaTn5Y0adYZqMtXMGoqWOA1DBTW1s8AVYEOFv6m1F/2vmtra+dvguwIDAQAB';

/** Every file under `dir`, as `/`-separated paths relative to it. */
async function filesUnder(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'));
}

function manifestMessages(messages: Messages): string {
  const entries = Object.entries(MANIFEST_MESSAGES).map(([name, key]) => [
    name,
    { message: messages[key] },
  ]);
  return `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`;
}

/**
 * Chrome MV3 build for the meeting translator.
 *
 * React and Tailwind reach the popup and the extension's own tab pages — welcome,
 * options (Chrome's "Extension options", picked up from `entrypoints/options/`),
 * update and microphone — and stop there. The constraint that once kept them out of
 * the whole extension was never about those pages: it is about the overlay, which lives in a closed shadow root that a generated stylesheet does
 * not reach without being injected as a string. That surface is one status line
 * plus a transcript list, and its hand-written CSS stays hand-written.
 *
 * The boundary is not a convention. Tailwind's Preflight landing on a meeting page
 * would restyle the host's own document, and the stylesheet Chrome registers for a
 * content script is visible in `document.styleSheets` — a stable fingerprint that
 * identifies a Chatofy user to the meeting site, which is the same thing the
 * absent `web_accessible_resources` section above is protecting. So no content
 * script imports CSS, and `scripts/verify-content-script-css.mjs` reads the built
 * manifest to prove it rather than trusting the rule to hold.
 *
 * MV3's content security policy is the other constraint, and it did not go away
 * when React did — it went from "avoided by having no bundler" to "satisfied, for
 * now". `script-src 'self'` refuses `eval`, `new Function` and the string form of
 * `setTimeout`, and the refusal is quiet: the extension installs, and the one code
 * path that reaches the call throws in front of a user mid-meeting. A dependency
 * upgrade can reintroduce it without a line of this repo changing, so it is held
 * by a gate rather than by care: `scripts/verify-mv3-csp.mjs` reads every shipped
 * chunk, and `e2e/run.mjs` watches a real Chromium for the refusal itself.
 *
 * The manifest is written out here rather than left to defaults, because a missing
 * permission on this path does not fail the load — it fails at runtime, silently,
 * in the middle of a meeting.
 */
export default defineConfig({
  srcDir: '.',
  // The extension's HTML pages are the React surfaces. WXT's module rewrites the
  // Vite config for every HTML entrypoint; the content script is not one, so
  // nothing here puts React or Tailwind on a meeting page.
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  // WXT's dev server defaults to port 3000, which the api already listens on. It
  // binds the loopback address specifically, and a specific bind beats the api's
  // wildcard one, so `http://localhost:3000` from the extension reaches the dev
  // server instead of the api — a connection that fails without an error worth
  // reading. Moved off the collision rather than relying on start order.
  dev: {
    server: { port: 3010 },
  },
  hooks: {
    // The list of files this build emitted, which the updater deletes by and by nothing
    // else (`src/build-inventory.ts`). Written once everything else is in the output
    // folder, which `wxt zip` then packs whole, so the release zip carries it too.
    'build:done': async (wxt) => {
      const outDir = wxt.config.outDir;
      await writeFile(join(outDir, INVENTORY_PATH), serializeInventory(await filesUnder(outDir)));
    },
    'build:publicAssets': (_wxt, files) => {
      for (const [folder, messages] of Object.entries(CHROME_LOCALES)) {
        files.push({
          relativeDest: `_locales/${folder}/messages.json`,
          contents: manifestMessages(messages),
        });
      }
    },
  },
  // A function, not an object: WXT calls it after loading every env file it reads
  // for the bundle (`.env`, `.env.local`, `.env.[mode]`, `.env.[browser]`, and their
  // `.local` variants), so the API host granted below is the one the bundle was
  // compiled against. An object is evaluated at import, before any of those load.
  manifest: () => ({
    // The extension's id, fixed. A load-unpacked extension without a `key` takes
    // its id from the folder it was loaded from, so someone who unzips a new
    // release next to the old one instead of over it gets a NEW extension: a
    // fresh id, a fresh storage area, and with it no sign-in, no settings and no
    // recording-notice acknowledgement. Chrome derives the id from this public
    // key alone (`enpjmmejnkgfekgcbohgjcbbhckngham`), so the matching private key
    // was discarded when it was generated — it signs a CRX, and releases ship as
    // a zip because Chrome on Windows and macOS refuses self-hosted CRX installs.
    key: EXTENSION_PUBLIC_KEY,
    name: '__MSG_extensionName__',
    description: '__MSG_extensionDescription__',
    default_locale: 'en',
    permissions: [
      // Capturing the tab's audio is the entire input side.
      'tabCapture',
      // Service workers cannot hold an AudioContext, so the audio graph lives in
      // an offscreen document.
      'offscreen',
      // No `audioCapture` here, and it is not an oversight. It is a Chrome App
      // permission: an extension declaring it is rejected with "only allowed for
      // packaged apps" and granted nothing. There is no manifest permission that
      // grants an extension the microphone — the only grant is the one a user
      // gives to Chrome's prompt, which the offscreen document cannot raise
      // because it has no window. `src/microphone-permission.ts` owns the way
      // round that, and `entrypoints/microphone/` is the page that asks.
      // The language pair, voice, and the flag saying the first-run notice has been seen.
      'storage',
      // `tabCapture.getMediaStreamId` needs the extension to have been INVOKED on
      // the tab. Host permissions alone do not grant that, so this is not optional.
      'activeTab',
      // The right-click entry into capture. Independent of whether Chrome managed
      // to assign the keyboard shortcut, which is why both exist.
      'contextMenus',
      // Registers the page-world microphone patch, and only while the user has
      // the outbound leg switched on. Declaring that script in the
      // manifest instead would need no permission at all — and would run it for
      // everyone who installs this, on every meeting they open, replacing the
      // microphone of people who never asked for it and letting all three sites
      // fingerprint every user. This permission is the price of not doing that.
      'scripting',
    ],
    host_permissions: [
      'https://meet.google.com/*',
      // Zoom's web client only. The desktop app is not a tab and cannot be
      // captured; the popup says so rather than appearing to do nothing.
      'https://*.zoom.us/wc/*',
      // Where a Messenger call actually runs. messenger.com is gone — Meta closed
      // the web client — and a call started from a Facebook thread lands here. The
      // path stays narrow deliberately: this grants the call page, not facebook.com.
      'https://*.facebook.com/groupcall/*',
      // The API itself. It allows CORS for the web origin only, so without this
      // every request from the popup, worker and offscreen document is refused
      // and the popup reports an API that is up as unreachable.
      apiHostPermission(process.env.WXT_API_BASE_URL),
    ],
    // The web app, and nothing else, may message the worker — to hand over a
    // sign-in code once the person has signed in there (`src/web-sign-in.ts`).
    // Not a permission and not a prompt: it only lets that origin call
    // `chrome.runtime.sendMessage(<this id>, …)`, which is why the id is fixed by
    // `key` above. Left out, the web page's call fails as "no such extension"
    // and sign-in can never finish. Derived from `WXT_WEB_BASE_URL` like the
    // origin the worker checks, so the two always name the same site.
    externally_connectable: {
      matches: [webConnectableMatch(process.env.WXT_WEB_BASE_URL)],
    },
    // The only two ways to invoke this extension in a window that has no toolbar.
    //
    // Facebook opens a call in a `type: "popup"` window: no tab strip, no extension
    // icon, nothing to click. And `tabCapture.getMediaStreamId` needs the extension
    // to have been invoked ON THAT TAB — Chrome grants that for an action click, a
    // context-menu item, a commands shortcut, or an omnibox suggestion, and for
    // nothing else. A button drawn by our content script is a click on Facebook's
    // page, not an invocation, so it cannot be the way capture starts.
    commands: {
      'toggle-capture': {
        // One binding for every platform. Chrome maps `Alt` to Option on macOS;
        // it is `Ctrl` that silently becomes Command there (`MacCtrl` is the
        // escape hatch), so Alt avoids the ambiguity outright. Chrome may leave
        // this unassigned if it collides — the overlay reads the real binding
        // back and points at the context menu when there is none.
        suggested_key: { default: 'Alt+Shift+C' },
        description: '__MSG_toggleCommand__',
      },
    },
    // No `web_accessible_resources`. The worklet is fetched by
    // `chrome.runtime.getURL` from the offscreen document, which is an extension
    // page loading a resource from its own origin — that never needs declaring.
    // Declaring it anyway is not merely redundant: the meeting host patterns carry
    // paths, and Chrome requires the path in a web-accessible match to be exactly
    // `/*`, so `https://*.zoom.us/wc/*` fails the manifest at load time. Leaving
    // the section out also keeps the extension's id unprobeable from those origins.
    //
    // The worklet must still be emitted as its own file rather than inlined: an
    // AudioWorklet module is fetched by the audio thread, and a bundler that folded
    // it into a chunk would break `addModule`.
  }),
});
