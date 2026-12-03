# UX / AX review checklist

What a change to a public page is checked against, for people (UX) and for search
engines and AI agents (AX). The design authority is
[design-guidelines.md](./design-guidelines.md); this file is the review pass, not
the rules. First run and its evidence:
`plans/reports/enhance-ux-ax-261013-1001-chatofy-web.md`.

## Every UI change

- Screenshots at **1440×900, 768×1024 and 375×812** accompany the change. Check for
  overflow, clipped text, overlap and broken images, plus a 320px reflow check.
- The accent and elevation budgets hold (`accent-budget.spec.tsx`,
  `accent-budget-app.spec.tsx`). Layout is not gated by any spec — happy-dom has no box
  model — so the screenshots are the check.
- Reduced motion: the lotus is the only entrance, and it pairs with
  `motion-reduce:animate-none`.
- Landing copy passes `landing-copy.spec.ts` (copy register) in both locales.

## Rubric (score 0–3 with evidence)

First impression · brand recall · content punch · clarity and hierarchy · storytelling
· knowledge and trust · motion · responsive · accessibility (WCAG 2.2 AA) · performance
feel (p75 LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1, measured on a production build rather
than a dev server).

## Discovery surfaces (AX)

All of these are served by `apps/web` and built from the same dictionary and origin
as the page:

| Surface                               | Source                                                               | Kept honest by                                                                                                                                                                                                                              |
| ------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/robots.txt`                         | `app/robots.ts`                                                      | Its disallow list mirrors the gated routes in `proxy.ts`. Update both together                                                                                                                                                              |
| `/sitemap.xml`                        | `app/sitemap.ts`                                                     | Lists indexable pages only, with no `lastmod` until one is recorded truthfully                                                                                                                                                              |
| canonical, Open Graph, `twitter:card` | `app/(marketing)/page.tsx`, `pricing/page.tsx`, `extension/page.tsx` | `page-metadata.spec.ts`: a page `openGraph` object drops the file-based image unless it names it                                                                                                                                            |
| JSON-LD                               | `components/marketing/structured-data.tsx`                           | Values come from the dictionary. `offers` on `/pricing` only, read from the `Plan` rows and never on the landing page; `FAQPage` on `/` only, built from `lib/landing-faq.ts` like the FAQ section (`structured-data.spec.tsx`); no ratings |
| `noindex` on token pages              | `reset-password`, `verify-email` and `invite` `generateMetadata`     | Never add them to `robots.txt`: a disallowed page's `noindex` is never read                                                                                                                                                                 |
| `/index.md`                           | `app/index.md/route.ts`                                              | `landing-markdown.spec.ts` fails when a landing string is missing from the twin; states the Free allowance only from the `Plan` rows, like the page                                                                                         |
| `/pricing.md`                         | `app/pricing.md/route.ts`                                            | `pricing-markdown.spec.ts`; built from the same content model as `/pricing` (`src/lib/pricing-content.ts`)                                                                                                                                  |
| `/extension.md`                       | `app/extension.md/route.ts`                                          | `extension-markdown.spec.ts`; built from the same keys, permission list and GitHub release lookup as `/extension` (`src/lib/extension-page-content.ts`, `src/lib/extension-release.ts`)                                                     |
| `/llms.txt`                           | `app/llms.txt/route.ts`                                              | Links the absolute `.md` twins (`/index.md`, `/pricing.md`, `/extension.md`) and the landing's sections by anchor                                                                                                                           |
| `/opengraph-image.png`                | `app/(dev)/social-card/page.tsx` (development only)                  | Not a test: re-render it with the command in that file whenever `web.landing.heroTitle` changes                                                                                                                                             |

`/extension` reads its version from GitHub Releases (tag `extension-vX.Y.Z`), never at
build; `/extension/latest.json` (CORS `*`, polled by the extension's popup) and
`/extension/download` (302 to the zip, or back to `/extension`) and
`/extension/latest.zip` (the zip's bytes with CORS `*`, fetched by the extension's
update page) share that lookup. With
no release yet the page draws no Download button and the JSON answers 404.

`robots.ts` and `sitemap.ts` are `force-dynamic`: they read no request, so Next
would otherwise prerender them at build time, before `WEB_BASE_URL` is set. Only a
deployed build shows this; `next dev` hides it.

Run the scan against a running server. A dev server or preview needs the production
origin:

```bash
node .claude/skills/ak-enhance-ux-ax/scripts/check-discovery-surfaces.mjs \
  http://localhost:3001 --site-origin https://chatofy.quanganh208.dev
```

Expected: exit 0. The one accepted warning is `llms-full.txt`, because the site has
no long-form content beyond `/index.md`.

The AI-crawler policy is allow-all, which is what the site did before `robots.txt`
existed. Blocking any crawler is an owner decision.

## Signed-in pages

`/translate/one-way`, `/translate/two-way`, `/conference`, `/history`, `/history/[id]` and `/glossary`
are behind sign-in, and so is the Settings dialog that opens over them (`?settings=<tab>`), so the discovery surfaces don't apply. `robots.txt` disallows every
one of them, and the retired `/settings`, `/preferences` and `/account`, which now only
redirect to the dialog; and `robots-covers-signed-in-routes.spec.ts` fails when a sidebar
destination is missing — `/conference` once shipped crawlable. Review them for UX only. First run and
its evidence: `plans/reports/enhance-ux-ax-261013-1018-auth-pages.md`.

`/invite` is the exception in the other direction. It lives in the `(auth)` group and
is open in `proxy.ts`, like `/verify-email`, because its mailed link carries a live token
that a sign-in redirect would copy into `?next=`. Signed out, it shows a sign-in prompt
with Sign in and Create account. It is NOT in `robots.txt`, for the token-page rule above:
it stays crawlable so a crawler can read its `noindex`. Review its states with two
accounts, the inviter and the invitee, and reach every outcome the gate rows name
(`apps/web/src/design/accent-budget-app.spec.tsx`).

- **Use a local test account, never a real one.** Register it through
  `POST /auth/register`; with SMTP unset, the verification link is printed to the
  api console. Sign in through the real `/login` form.
- **Capture in one browser context.** Refresh tokens rotate, and replaying a saved
  session in a second context revokes the whole family halfway through a run, which
  looks like a random redirect to `/login`.
- **Check every page:** one `<h1>` (nested routes take their parent nav item's title
  through `navItemFor`), no horizontal overflow at 320px, and only expected console
  errors. The expected ones are a 404 for minutes not generated yet, and a 500 for the
  voice list when the TTS sidecar is off.
- **Auth forms read their fields from `FormData`, not from React state.** A value typed
  or autofilled before hydration exists only in the DOM. With controlled fields, the
  submit sent it empty and the reader was told their password did not match. The
  `login-form.spec.tsx` "no input event" case guards this. Forms post rather than get,
  so a submit before hydration cannot put a password in a URL.
- **Seed long turns before judging the transcript.** Two-line fixtures hide width
  problems: on phones the history transcript once read two or three words a line, and
  only real-length turns showed it. Measure the text column (≥ 260px at 375px).
- **Reviewing production is read-only.** Route every non-GET except `/api/auth/*` to
  an abort, and keep screenshots of real conversations out of the repository.
- **Review a call with two accounts, resizing one live page.** One participant hides
  the grid's layout, and resizing in place catches state chosen once at mount: the
  side column once stayed open over a phone-width grid after a desktop start. The capture script for the conference run is
  `plans/reports/enhance-ux-ax-261027-1636-conference/capture-conference.mjs`.
- **Delete the test account and its data afterwards.**
