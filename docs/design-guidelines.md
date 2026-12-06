# Design guidelines

What the product looks like, and why each value is the value it is. The tokens
themselves live in `packages/ui/src/tokens.ts` and are consumed by web, the
extension and mobile; this document is where the reasoning is kept, because a
hex in a TypeScript file cannot say what it is for.

## Direction: editorial, ink for action, dawn for the mark

Direction A, chosen over four review rounds: an editorial page — a light serif for
headings, generous space, warm stone neutrals — where **ink is the single action
colour** and the only colour with any saturation is the **dawn** of the lotus mark
and the landing illustration. Colour marks the brand; it never marks a control.

The theme is the reader's choice — light, dark, or whatever the machine asks for.
Web, the extension's Settings page and mobile Settings offer the three (the popup and the
other extension pages follow the stored choice); mobile applies the account's
choice in `apps/mobile/src/providers/theme-provider.tsx`. **The overlay follows nothing,
and that is the one exception worth understanding.**

The overlay renders on top of someone else's video, and inside a content script
`prefers-color-scheme` answers for the operating system rather than for the page it is
standing on. Following it would drop a white panel onto a dark call. So the overlay is
permanently dark, and it reads the dark palette (`color`) directly.

The accent appears **once per screen-state**, and a screen-state draws **at most two
elevated surfaces**. Hierarchy is carried by size, weight and space; the ink fill is
reserved for the single action a surface exists to offer, and the state colours for the
states that mean something. Both budgets are gated per screen-state by
`apps/web/src/design/accent-budget-app.spec.tsx` (counting through `accent-count.ts` and
`surface-count.ts`; its `KNOWN_VIOLATIONS` table is empty and fails a stale row), and
the landing per section by `apps/web/src/components/marketing/accent-budget.spec.tsx`.

**The landing** (`apps/web/app/(marketing)/page.tsx`, whose docblock lists the bands) holds
to the same two budgets: the hero's and the closing ask's are its only filled controls, a
scroll apart, and the hero's two-way card is its one elevated surface. Everything else —
the modes bento, the use cases, where it runs, the pricing band — is hairline tiles on the
page ground. Its product pictures are still mockups drawn from the product's tokens
(`components/marketing/mockups/`), `aria-hidden` and holding no control, so they render in
both themes and never go stale against a screenshot. The privacy band is dark in both
themes: a `reading-scheme-dark` island reading raw tokens (`var(--card)`, `var(--prose)`),
because a token resolves where it is declared and an inline `color-scheme` cannot flip it.

**The extension** holds to the same two budgets, and its gates are its own render specs
rather than web's. The popup fills one control per state — Start, Continue setup, or
Open Settings on a switched-off site — and none on a tab that is not a call or while
capturing, where Stop is the `live` fill: the recording colour, not the accent
(`apps/extension/src/popup-render.spec.tsx` counts it state by state). The extension
pages draw no card at rest; Settings groups and the update steps are hairline boxes on
`card` with no shadow (`src/pages/settings-group.tsx`), so an open Select is the only
surface they spend. `src/pages/pages-render.spec.tsx` holds the Settings sections to at
most one filled control and the welcome notice to one, and
`settings-account-render.spec.tsx` holds the shared sign-in pane to one, none while it
waits. The welcome finish state fills none on purpose, because its three platforms are
equal. The overlay has no gate. Its floating panel is its one surface (an open menu the
second), and its one accent is Start — or, signed out, the strip's "Sign in on the web",
with the footer hidden so the two never meet.

**Surfaces are separated by depth, not by rules.** White cards on a near-white ground,
divided by hairlines, read as a line drawing rather than as a product; the owner chose
depth after seeing both. What that direction was protecting is kept: the translation is
still the largest thing on a translate surface, elevation is a scale of three, and no
shadow competes with text. See [Elevation](#elevation).

Every value here is measured. `apps/web/src/design/contrast-floors.spec.ts` reads the
palettes from `tokens.ts`, holds the pairs and the floors, and fails when one slips.

## Palette

Two values per token, one meaning. `color` in the token module is the **dark** half —
the overlay imports it directly and must never see the other. `colorLight` is the light
half, and `palettes` is the pair for the surfaces that let someone choose.

### Neutrals

Warm stone, hue about 30°.

| Token           | Light     | Dark      | Where                                            |
| --------------- | --------- | --------- | ------------------------------------------------ |
| `bg`            | `#F5F5F4` | `#0C0A09` | the page itself — stone, and night               |
| `surface`       | `#FFFFFF` | `#1C1917` | cards and panels                                 |
| `surfaceRaised` | `#EDEBE9` | `#252220` | a well (track) or a control resting on a surface |

Light `surfaceRaised` is **darker** than `bg` on purpose: the C1 wells — the segmented
track, the slider track — are cut into the page, not lifted off it. A field fills with
`surface` and draws a `border` edge instead (see [Control depth](#control-depth)). In dark,
`bg` → `surface` → `surfaceRaised` step upward and stay distinct from `border`.

### Borders

| Token           | Light     | Dark      | Where                             |
| --------------- | --------- | --------- | --------------------------------- |
| `border`        | `#DDDAD7` | `#2E2A27` | the hairline between two surfaces |
| `borderStrong`  | `#A8A29E` | `#57534E` | an emphasised divider             |
| `borderControl` | `#8A837E` | `#7C756F` | a boundary that must be found     |

### Text

| Token           | Light     | Dark      | On light bg | On dark bg | Where                             |
| --------------- | --------- | --------- | ----------- | ---------- | --------------------------------- |
| `text`          | `#1C1917` | `#F5F5F4` | 16.03       | 18.11      | headings and the translation      |
| `textSecondary` | `#57534E` | `#C4BFBA` | 6.99        | 10.83      | supporting prose, the source line |
| `textMuted`     | `#6B6560` | `#A8A29E` | 5.27        | 7.83       | hints and field labels            |

### Accent

The accent is **ink**: the same hex as `text` in each scheme.

| Token          | Light     | Dark      | Where                                       |
| -------------- | --------- | --------- | ------------------------------------------- |
| `accent`       | `#1C1917` | `#F5F5F4` | the one filled action on a screen           |
| `accentHover`  | `#44403C` | `#FFFFFF` | that action, hovered                        |
| `accentText`   | `#1C1917` | `#F5F5F4` | the accent read as text, and the focus ring |
| `accentSubtle` | `#E6E1DB` | `#35302C` | a selected state's tint                     |
| `onAccent`     | `#FFFFFF` | `#0C0A09` | the label on the filled action              |

Two consequences follow from an accent that is the colour of text:

- **Colour no longer marks a link** (WCAG 1.4.1). The `link` variants of `Button` and
  `Badge` are underlined at rest, and hover thickens the line rather than revealing
  it. `packages/ui/src/react/skin-guard.spec.ts` asserts the underline.
- **The hover step is capped in dark.** Light lifts ink toward stone, 1.70:1 from the
  fill. Dark can only go lighter — `token-contrast.spec.ts` forbids a hover that loses
  contrast with its label — and `#FFFFFF` is as far as lighter goes from `#F5F5F4`:
  1.09:1. So the primary button also lifts 1px with a deeper shadow on hover, the same
  C1 gesture as the quiet button; under reduced motion the shadow change remains.

### Dawn

| Token      | Value     |
| ---------- | --------- |
| `peach`    | `#F4C5A8` |
| `lavender` | `#C8B8E0` |
| `mint`     | `#A7E5D3` |

`dawn` in `tokens.ts`. **Decorative only**: the lotus mark's centre petal, the landing
illustration, the surfaces tiles' band, the how-it-works timeline's connectors (between
the rings, never under a step's text), and the same illustration above the first step in
the translate screen's empty source pane (above the sentence, never behind it; hidden below
`sm`, where the stacked panes are too short to hold it). They measure 1.44, 1.69 and 1.30:1 on stone, so
a dawn value is **never behind text, never on a control, and never carries a state**.
It is not a palette key, and the contrast table never sees it. **One exception: the Pro
plan pill** (`layout/plan-badge.tsx`) sits on the dawn gradient with a label in the LIGHT
palette's `text` in both schemes — the stops are light in dark mode too, so a
scheme-following ink would turn near-white on a pastel. That ink clears 4.5:1 on every
stop, asserted in `plan-badge.spec.tsx`; the rail's Pro dot is the same gradient, decorative.
The illustration's two
extra stops, sky `#A8C8E8` and rose `#E8B8C4`, are local to the lotus mark data and the
landing component; nothing else reaches for them.

### State

| Token           | Light     | Dark      | Where                          |
| --------------- | --------- | --------- | ------------------------------ |
| `live`          | `#B3291D` | `#E9635A` | recording, as text or a dot    |
| `liveFill`      | `#B32E23` | `#C9433A` | the Stop button                |
| `onLiveFill`    | `#FFFFFF` | `#FFFFFF` | the label on Stop              |
| `liveSubtle`    | `#FBEAE8` | `#3A1B18` | the ground of an error notice  |
| `speaking`      | `#0F6B3E` | `#45B97C` | a translation is playing       |
| `warning`       | `#7A4E00` | `#E9A23B` | a step the reader still has    |
| `warningSubtle` | `#FBF0D8` | `#3A2A0C` | the ground of a warning notice |

Unchanged by the rollout: every floor still clears on the stone and night grounds.

### Overlay-only

| Token            | Value                       | Why it is separate                                                                                  |
| ---------------- | --------------------------- | --------------------------------------------------------------------------------------------------- |
| `overlay.bg`     | `rgba(12, 10, 9, 0.94)`     | night, translucent, so a bright video frame still reads through the panel rather than being blocked |
| `overlay.border` | `rgba(255, 255, 255, 0.12)` | the panel's edge against arbitrary video behind it                                                  |

One value each, deliberately. These belong to the surface that has no second ground.

### What the measurements say

Read from the spec run, not recomputed by hand.

Body text reads **16.03:1** on stone and **18.11:1** on night. `textSecondary` reads
6.99 and 10.83; `textMuted`, the quietest tier, 5.27 and 7.83. The label on the primary
button reads 17.49 and 18.11.

`borderControl` is solved against `surfaceRaised`, the tighter of its two grounds: 3.14
light and 3.49 dark, clearing WCAG 1.4.11's 3:1. It is the edge of the controls
listed under [Control depth](#control-depth) that must be found without hovering; a
field's resting edge is the `border` hairline, and a quiet button draws neither.

`borderStrong` is a divider, not a boundary: 2.31 and 2.59 against a floor of 2.0.
`border` is a hairline: 1.28 and 1.39 against 1.2. The focus ring, `ring-ring/50` with
no offset, measures 3.21:1 worst-case in light (ink at 50% on `surfaceRaised`) and
4.38 worst-case in dark (on `warningSubtle`; `surfaceRaised` is 4.71 there).

**The achromatic-accent exemption.** The table used to require 60° of hue between the
accent and `live`/`speaking`, so the primary action could never be mistaken for a state
beside it. Ink has no hue a reader can see — `#1C1917` measures 24° and `#F5F5F4` 60°,
which is rounding noise — and holding those rows would have meant tinting the approved
ink until the arithmetic passed. So while the accent's chroma (max − min channel) is
under 8%, those rows are replaced by a **lightness** row: accent against each state
colour at 2.0:1 or more, the table's own floor for "visible, not a boundary". Measured:
2.71 (`live`) and 2.66 (`speaking`) in light, 3.01 and 2.27 in dark. An accent that
regains a hue gets its hue rows back automatically, and `live`/`speaking`/`warning`
never leave the hue table.

`destructive` keeps its own name although it carries the same value as `live`. They mean
different things, and merging them would turn a future divergence into a rename.

## Brand mark

The lotus mark, its variants, the size rule and the asset export are in
[brand-mark.md](./brand-mark.md). In short: ink below 32px, dawn from 32px, full-dawn on
a night tile and in the idle overlay pill — and never in place of the recording dot.

## Type

Web reaches these steps through **role-named** custom properties in `@theme`, not
through the token key names:

| Property             | Step      | Size |
| -------------------- | --------- | ---- |
| `--text-label`       | `xs`      | 11   |
| `--text-hint`        | `sm`      | 12   |
| `--text-body`        | `base`    | 14   |
| `--text-translation` | `md`      | 17   |
| `--text-heading`     | `lg`      | 22   |
| `--text-title`       | `xl`      | 28   |
| `--text-display`     | `display` | 44   |

`--text-display` is the marketing pages' — the landing hero and the `/pricing` h1. No app screen sets it: an app screen's h1 is the topbar's last crumb (see
[The app frame](#the-app-frame)). It is **web-only**: the extension
has no landing, so `apps/web/src/design/token-parity.spec.ts` lists it in `SURFACE_ONLY`
rather than demanding the extension declare a size it never sets. It exists because a
marketing page needs one size above every product screen's largest, and a hero is exactly
where someone reaches for `text-5xl` — which `app-skin-guard.spec.ts` refuses along with
the rest of the size-name family. Its line height is 1.2, like `--text-title`'s: 1.05
clipped the stacked diacritics of a Vietnamese headline (`Ế`, `Ộ`) against the line above,
and Newsreader at this size was checked in both languages at 1.2.

Its step key is `display`, not a number — the only one in the table that is not part of
the `xs…xl` run, because it is not a step above `xl` so much as a different job. And it is
**flat, not a `clamp()`**: every step here is a plain number so React Native can read it
and so the parity test can assert `Npx`. A hero that needs to shrink on a narrow screen
does it with a responsive utility at the call site, which keeps the token comparable.

**The names are load-bearing, and `xs…xl` is the wrong answer.** Tailwind already
owns utilities of those names at different values — token `sm` is 12 against
Tailwind's 14, `lg` is 22 against 18, `xl` is 28 against 20 — so declaring
`--text-sm` re-typesets every existing `text-sm` in the app in one commit, silently.
Role names collide with nothing and carry the meaning this table's own Step column
already assigns. `token-parity.spec.ts` compares each against `fontSize`, and the
entries must stay inside the _first_ `@theme inline` block: that spec matches
non-greedily, so a second block renders correctly and tests as absent.

**The call sites are swept.** `apps/web/src/design/app-skin-guard.spec.ts` holds web
and the extension to role names: the whole Tailwind size-name family and `text-[Npx]`
literals are refused.

The reader's text-size control scales the transcript, not the tokens: the `text-source`
and `text-target` utilities in `apps/web/app/globals.css` multiply `--text-body` and
`--text-translation` by `--reading-scale`, and `reading-scale.spec.ts` holds their
targets to declared variables.

A related naming trap, recorded so it is not reintroduced: the supporting-prose
token is `--prose`, **not** `--text-secondary`. `--color-secondary` already exists,
so Tailwind already generates a `text-secondary` utility — and it resolves to
`surfaceRaised`, near-black on a near-black ground. Naming the prose token
`--text-secondary` would put `text-prose`'s replacement one prefix away from an
invisible utility, with nothing at a call site to tell them apart, and nothing in
the parity test either: it checks declarations, not usages.

| Step   | Size | Role                                                       |
| ------ | ---- | ---------------------------------------------------------- |
| `xs`   | 11   | uppercase labels, folios                                   |
| `sm`   | 12   | hints, secondary metadata                                  |
| `base` | 14   | body, the source transcript                                |
| `md`   | 17   | the translation — the largest thing on a translate surface |
| `lg`   | 22   | section headings                                           |
| `xl`   | 28   | page title                                                 |

Weights: `400` body, `500` emphasis and the translation, `600` labels and
buttons. Nothing heavier.

### Two families

**Be Vietnam Pro** is the body face everywhere — body, controls, labels and every
translation line. Web self-hosts it through `next/font`; the extension ships the same family
as pinned woff2 subsets (`apps/extension/scripts/build-fonts.mjs`), declared in
`entrypoints/popup/theme.css`, and `token-parity.spec.ts` holds the two to one family name.
The welcome, Settings, update and microphone pages import that same `theme.css`
(`apps/extension/src/pages/page.css`) rather than a copy, so the one checked file is the
type of every extension page.

**Newsreader** is the display face, **on web only**: `--text-display` and `--text-title`
at weight 300, `--text-heading` at 400, and the wordmark at 500 — applied with the
`font-display` utility beside the role size. It is a variable face loaded with its
optical-size axis (`opsz`), which is what makes a 44px headline and a 22px heading each
look drawn for their size, plus italic for the hero's "Be understood". Self-hosted through
`next/font`, so the landing makes no third-party request.

Where the serif is **not** used, and why:

- Body, controls and translation lines — they are read, not looked at, and Be Vietnam
  Pro is the face built for Vietnamese at text sizes.
- The popup and the extension pages — their font pipeline ships one family; the
  wordmark reaches them as an outlined SVG path (`BrandWordmark`, in the popup header and
  in `src/pages/page-frame.tsx`) instead of a second pinned subset. A page heading is
  Be Vietnam Pro at `text-heading`, semibold.
- The overlay — it loads no font at all and keeps an explicit system stack, because it
  renders inside someone else's page and every byte is injected there.
- Mobile — Be Vietnam Pro only, like the extension: the face is embedded by the
  expo-font plugin; see [Mobile](#mobile).

## Elevation

Three steps, each carrying both themes, and the two halves are **not the same shape**.

| Step | Light                               | Dark                                  | Where                                                     |
| ---- | ----------------------------------- | ------------------------------------- | --------------------------------------------------------- |
| `sm` | two tight layers at 5.5% and 4% ink | one anchor at 35% black               | a control, a selected segment — lifted just off its track |
| `md` | 5% at 4px plus 7.5% at 16px         | 42% at 14px, plus the inset highlight | a card or panel: the resting height of a surface          |
| `lg` | 5% at 8px plus 10% at 34px          | 50% at 30px, plus the inset highlight | something over the page — a dropdown, the overlay's panel |

**Dark does not use shadow for depth, because it cannot.** Black on `#0C0A09` is very
nearly invisible. Depth there comes from the luminance steps the palette already
owns — `bg` → `surface` → `surfaceRaised` — with the shadow reduced to an anchor and a
one-pixel `inset 0 1px 0` highlight standing in for the light a raised edge would
catch.

**This is why the palette did not move.** No elevation value is a palette entry: they
are translucent ink and translucent white, resolving against whatever they are laid
over. The contrast table is untouched by a change that alters how every surface reads.

`surfaceEdge.hairline` is `border` receding on a surface that a shadow now separates.
Composited on a card it measures 1.13:1 light and 1.16:1 dark — a hairline rather than
a boundary, so 1.4.11 does not reach it. `borderControl` is a different token and a real boundary —
see [What the measurements say](#what-the-measurements-say).

The scale is exercised: cards at `md` (`card.tsx` carries `shadow-elev-md` on the base),
the popover, the avatar dropdown, dialogs and toasts at `lg`, controls and the selected segment at `sm`.

### Two ways to get this wrong, both silent

**`light-dark()` must wrap each layer's COLOUR, never the whole list.** It is a
`<color>` function, so `box-shadow: light-dark(<list>, <list>)` is invalid at computed
value time and resolves to `none` — in **both** themes. Tailwind compiles it without
complaint, and a regex-based parity test cannot tell the two spellings apart. Measured
in Chromium: the layer form paints in both themes, the wrapping form paints in neither.
`token-parity.spec.ts` now has a test named for exactly this.

**Reach elevation through the `--shadow-*` namespace, never an arbitrary property.**
The namespace composes into `--tw-shadow`, which `box-shadow` reads alongside
`--tw-ring-shadow`. Writing `[box-shadow:var(--elevation-md)]` overwrites the whole
declaration and takes every focus ring on the element with it — verified: the utility
form emits a 17-layer chain with the ring still in it.

## Spacing and radius

Spacing `4 / 8 / 16 / 24 / 32 / 48 / 64`. Radius `6 / 10 / 14 / full`.

Mobile reads the same steps: its Tailwind scales are built from these tokens and
nothing else (see [Mobile](#mobile)).

## Control depth

**A field has a real edge. A button is an object sitting on the surface.**

|       | Field (`Input`, `Textarea`, `SelectTrigger`)      | Quiet button (`Button variant="outline"`) |
| ----- | ------------------------------------------------- | ----------------------------------------- |
| Fill  | `card` — lighter than the page, flush on a card   | `secondary`                               |
| Edge  | `--border` as a 1px inset ring (hairline)         | `--surface-hairline` as an inset ring     |
| Depth | `--inset-field`, a soft recess under the edge     | `--elevation-sm`, cast outward            |
| Hover | the edge turns to `primary` at 40%; nothing moves | lifts 1px to `--elevation-md`, fill steps |
| Focus | the edge turns to ink inside the 3px `ring/50`    | the 3px `ring/50`                         |
| Text  | `text-body`, and 16px under `pointer-coarse`      | `text-body`                               |

The edge is drawn with `inset-ring-*`, which composes into `box-shadow` beside the
recess and the focus ring rather than replacing either. The fill never changes on
hover: a field that greys when pointed at reads as disabled.

**16px under a touch pointer** because iOS zooms the whole page into any focused
field set smaller than that. It is keyed to `pointer-coarse`, not to a width: an iPad
zooms too, and the extension popup is narrow but never touched.

`skin-guard.spec.ts` holds the edge, the touch size and the no-fill-on-hover rule on
all three fields, plus the ink hover edge; `contrast-floors.spec.ts` holds `border` at
its 1.2 floor on `bg` and `surface` in both themes.

### Why the edge came back, and why it is not 3:1 (2026-10-27)

Direction **C1** drew no field edge: a field was told from a button by the direction
of depth alone, and its edge composited to **1.13:1** light and **1.16:1** dark,
under WCAG 1.4.11's 3:1. It was chosen over a measured alternative (C2, a real
`borderControl` edge) on the argument that depth carried the distinction.

In use it did not. The field filled with `bg`, so wherever a field stood on the page
itself — the join field on `/conference`, the search on `/history` — its fill was the
page's own colour, measured `rgb(245,245,244)` on both, and the box was findable only
by its placeholder. On a card it was a faint grey patch. Reported as "hard to see,
hard to use" and reversed to the C2 edge; the review and its before/after
screenshots are in `plans/reports/enhance-ux-ax-261027-1656-form-controls.md`.

The C2 edge in `borderControl` (3.14–3.49:1) then read as heavy in use — a dark
outline around every field. Four edges were compared on the `/translate` header
(`edge-variants/sheet.png` in that report's folder), and `borderStrong` (2.1–2.6:1)
was tried next; it still read as too dark at rest. The edge settled on the **`border`
hairline at rest, turning to `primary` at 40% on hover** — quiet until pointed at;
full ink was tried for hover and read as too dark beside the full-ink focus edge, so
hover and focus now differ by strength rather than both being ink. At rest that is **under WCAG
1.4.11's 3:1, chosen knowingly**; the `card` fill is what separates a field from the
page, and the ink hover edge and focus ring clear 3:1 by a wide margin. A later audit
that wants 3:1 at rest is choosing `borderControl` again, not tuning a value.

A borderless treatment for the `/translate` pane-header pickers was tried and
rejected: every select keeps the field edge, so the header pickers match the forms.

So no control carries a 3:1 edge at rest by default, and the focus
ring carries 1.4.11's state-indication half — `--ring` at the 50% it is drawn
at measures **3.21:1** worst case (light, on `surfaceRaised`).

One control state is still outside that floor. An `aria-invalid` control REPLACES the
ring rather than adding to it — `aria-invalid:focus-visible:ring-destructive/50` in
`input`, `select`, `textarea` and `button`; `checkbox`, `radio-group`, `toggle` and
`badge` tint it `aria-invalid:ring-destructive/20` instead. The `/50` ring measures
**2.18–2.45:1** on `bg`, `surface` and `surfaceRaised`. On a field the red 1px edge now
stays drawn underneath it at full strength, so an invalid focused field is still
bounded; the ring itself is unchanged, and closing it means raising the alpha or
moving `live`, a palette decision nobody has taken yet.

### Where `borderControl` is the edge

- **A control inside a filled notice.** `Alert`'s `live` and `warning` variants
  re-border their actions in the notice's own hue, at their own width, because the
  quiet button supplies no border. `skin-guard.spec.ts` holds both halves of it.
  The alternative — moving the hue to the fill — was rejected on measurement: the
  notice's ink on its own hue is 1.99:1 (dark `warning`), 2.43:1 (light) and
  2.71–3.01:1 on `live`, which fails 1.4.3's 4.5:1 for the LABEL of the button that
  opens the user's microphone.
- **A checkbox or radio**, whose shape _is_ its edge.
- **An invalid field or button**, where `aria-invalid` draws a 1px `destructive`
  ring — on a field, inside and outside its edge.

## Component states

Every interactive element defines all six, and none of them may be the only
signal:

- **default** — a field draws its `border` hairline; a button its elevation.
  An `accent` fill for the one primary action on a screen
- **hover** — one step up the neutral scale, or `accentHover` on an accent fill.
  A button also lifts; a field's edge turns to `primary/40` and its fill stays;
  a checkbox or radio's edge turns to `primary`
- **active** — a button presses; an accent fill, or the accent as a left rule on
  a selected row
- **disabled** — reduced opacity **and** the depth removed, so it does not read as
  merely dim on a dark background
- **focus-visible** — a 3px `ring` at 50%, composed _over_ whatever depth the
  control already has rather than replacing it
- **invalid** — driven by `aria-invalid`, so the visual state and the announced
  state cannot drift apart

The focus rule is the shipped one, `ring-[3px] ring-ring/50`, settled over an older
"2px `accentText` ring, offset 2px" that only a since-deleted app shell followed: `--ring`
carries the identification load on every quiet button, and one rule beats the better of two.

Focus-visible is mandatory in the overlay specifically, and is worth stating
separately: it sits on a page whose own styles guarantee nothing, so a control
that relies on the host page's focus treatment has none.

## Where a component lives

`@chatofy/ui/react` is rendered by `apps/web`, by the extension's **popup**, and by
its tab **pages** — welcome, Settings, update and microphone, which stand in one shared
frame (`apps/extension/src/pages/page-frame.tsx`).
It is not rendered by the extension's **overlay**, which draws itself from a
hand-written string into a closed shadow root, and it is unreachable from
`apps/mobile`, which is React Native and imports only the root token entry.

**Everything web, the popup and the extension pages render is shadcn, or is composed only from shadcn.**
Nothing hand-rolls its own structure any more.

Two kinds of thing live behind that subpath, and the difference decides who may
change one:

- **Primitives** — `Accordion`, `Alert`, `AlertDialog`, `Avatar`, `Badge`, `Breadcrumb`,
  `Button`, `Card`, `Checkbox`, `Dialog`, `DropdownMenu`, `Input`, `InputGroup`, `Label`, `Popover`, `Progress`, `RadioGroup`, `Select`,
  `Separator`, `Sheet`, `Sidebar`, `Skeleton`, `Slider`, `Spinner`, `Switch`, `Tabs`, `Textarea`,
  `Toaster` (sonner), `Toggle`, `ToggleGroup`, `Tooltip`. Generated by the shadcn CLI, then re-skinned. They carry no
  product vocabulary: a primitive that knows what a meeting is has been written in the
  wrong place.
- **Compositions** — `LanguageSelect` (on `Select`), `SegmentedControl` and
  `ThemeToggle` (on `ToggleGroup`), `StatusIndicator` (on `Badge`), and `BrandMark` /
  `BrandWordmark` (on `brand-mark.ts` / `brand-wordmark.ts`; web sets the wordmark as
  live text, so only the extension — popup and page frame — renders `BrandWordmark`). This product's
  own, and they live here for one reason only: **both DOM surfaces render them.** Not
  "it seems reusable" — two real consumers, today. A composition with one consumer
  belongs in the app that consumes it.

  `ThemeToggle` takes a `labels` prop defaulting to English. That is the arrangement a composition in
  this package must use when it says words — the package has no dictionary, so each
  consumer passes the reader's words down: web from its request locale, the extension
  from `src/i18n.ts`. A composition
  that reached for a translation itself would have to know which of two surfaces it was
  on, which is exactly what living here means it cannot know.

  The language-pair picker is the counter-example: the extension asks "You speak" /
  "They speak" with its own `speaker-language-picker.tsx`, so the two-selects-and-a-swap
  `LanguagePairPicker` has one consumer and lives in `apps/web/src/components/language/`.
  It builds on the shared `LanguageSelect`, which both apps render.

`Accordion` and `RadioGroup` ship with **no consumer** — nothing in either app or in
this package imports them. `Tabs` is rendered where its panels belong to one place: a
stored conversation's Transcript | Minutes (`history/conversation-detail-tabs.tsx`), two panels of ONE
conversation that share its URL; the reading display popover
(`translate/display-settings-popover.tsx`); and the extension Settings page's section nav
(`apps/extension/src/pages/settings-pane.tsx`), where each section is a `#hash`
(`options.html#sites`) so the popup can open the one it means. Routes stay the answer
for anything that should have a shareable URL and answer to
the back button, which is why `/translate` and `/history` are routes. Settings meets the same
need without leaving the page: its tab is a query parameter, `?settings=<tab>`
(`settings/use-settings-dialog.ts`), so a tab is still a link and Back still closes it.
Tabs is emphatically not what the segmented controls are built on — they set a value and
reveal no panel, and Tabs without a tabpanel announces "tab, 1 of 2" to a reader who then
looks for content that does not exist.

`Select` is the shape for a choice among many named things: web's voice and AI Context
pickers (`translate/voice-picker.tsx`, `translate/context-picker.tsx`) and the extension
Settings page's AI Context and voice pickers
(`apps/extension/src/pages/settings-context-row.tsx` under Translation,
`settings-voice-picker.tsx` under Audio). A choice between two named things is a
`SegmentedControl` instead — see _No longer duplicated_ below.

Its trigger **follows the field**, not the button: the same fill, edge and states as
`Input`, 40px. A select shows a chosen value, which is what a field does, and stands
in a form column beside `Input`. The chevron says it opens, so it is drawn at full
`muted-foreground` and never faded further. Rows in the open list — and in every
`DropdownMenu` — are 36px, 44px under `pointer-coarse`, and the highlighted row is
`accentSubtle`, which a reader can find on the card where `secondary` was 1.19:1.

**A control's label is `text-body` medium, sentence case** — `Label`, or the same
classes on a `<span>` that names a Select or a SegmentedControl. A per-column
sub-label (Source / Translation, the glossary's languages) is `text-hint` muted. The
11px uppercase `text-label` is for SECTION headings only: Vietnamese capitals with
their diacritics at 11px were the hardest text on the settings screens.

A field's own error message is `text-destructive` and named by the field through
`aria-describedby`; set in the hint's muted grey it read as one more piece of advice.

`sidebar.tsx` is the largest of them and ships **variants nothing renders** — the
`floating` and `inset` looks, the right-hand side, `SidebarInput`, `SidebarMenuBadge`.
Generated whole by the CLI and left whole on purpose: editing a generated primitive forks
it from the upstream the next `shadcn add` would rewrite, so the unused parts stay and the
call sites simply do not reach for them. `SidebarGroupLabel` is rendered now — the two
group captions; `nav-items.ts` says why they earned it.

None of this is reported by `knip`, and not because of an exception: they are exports of
the `./react` entry point, and knip treats a package's declared public surface as used.
So nothing mechanical will notice a consumer-less primitive appearing — this paragraph is
the only record, and it has to be updated by hand.

### The two surfaces that cannot take a shadcn component

Neither is an oversight, and both have a test that says so.

**The overlay.** `apps/extension/src/overlay-invariants.spec.ts` asserts its sheet
contains no `var(`. Every Tailwind utility emits a custom property, and `all: initial`
does **not** reset custom properties — they cross the shadow boundary deliberately, as
a public styling interface. A Tailwind-themed overlay is therefore repaintable by the
meeting page, _including the recording indicator the page must not be able to touch_.
This is a security invariant, not a styling preference. Importing a component here
"for consistency" is the specific mistake to not make.

The overlay does read `elevation` and `motion` — interpolated as literals, and only
the **dark** half. `elevation.md.dark`, never `elevation.md`: a `light-dark()` in that
sheet would make a permanently-dark surface follow the operating system.
`overlay-invariants.spec.ts` refuses `colorLight` and `palettes` in `overlay-styles.ts`,
but not a light elevation half, so that one is a rule for the person writing it.

**`apps/mobile`.** React Native, no DOM. `react/index.ts` records that it must never
resolve React, Radix, or any DOM type; the subpath split exists for this.

### A behaviour the primitive gets wrong, and where it is corrected

Radix's `ToggleGroup type="single"` renders `role="radiogroup"` with `role="radio"`
items and `aria-checked` — the same ARIA contract `SegmentedControl` had when it
wrapped `RadioGroup` directly. The move cost nothing there, which is the opposite of
what was expected when it was proposed.

The behaviour does not follow the role. Radix uses roving focus: arrows move focus and
selection waits for Enter, Space or a click, so the control announces "radio, 1 of 3"
and then ignores the arrow key that announcement invites. `segmented-control.tsx` wires
arrows back to selection rather than shipping the mismatch. That handler is the most
deletable line in the file — nothing breaks visually without it, nothing fails to
compile — so `segmented-control.spec.tsx` carries a test named for the behaviour rather
than for the key.

Compositions are **controlled**. `ThemeToggle` takes a value and reports a click;
it does not read storage. The theme is an account preference; the web reads its
cached copy (`localStorage['chatofy.preferences']`) synchronously before paint,
while the extension reads `chrome.storage` and gets an answer a tick later — no single component can own
both, so it owns neither. `value` may be `undefined`, which is the hydration-safe
state: one frame showing no selection beats one frame showing the wrong one.

### Re-skinning a generated component

The CLI writes stock shadcn. Four things in its output are wrong here, and **all four
are banned** by `packages/ui/src/react/skin-guard.spec.ts`; `app-skin-guard.spec.ts`
repeats the size-name and `bg-primary/\d` bans for the apps, and `dark:` for the
extension. The `bg-primary/\d` ban caught a violation shipping in `badge.tsx` — the
argument for turning a review rule into a spec whenever it can be written as one.

The full `FORBIDDEN` list is `dark:`, `bg-accent`, `text-accent-foreground`,
`bg-popover` / `text-popover-foreground`, `border-input`, `text-sm` / `text-xs`,
`bg-primary/\d`, and the `@/lib/utils` alias.

The same spec also holds two rules that are the opposite shape — things a component
must **carry**, which a ban cannot express:

- a filled `Alert` re-borders its actions in the notice's own hue
  (`[&_[data-slot=button]]:border-live` / `border-warning`). Against the previous
  palette `borderControl` on `warningSubtle` / `liveSubtle` fell under 1.4.11's floor;
  the stone palette lifts it to 3.05–3.43:1, so the hue border is now margin rather
  than rescue. `contrast-floors.spec.ts` cannot hold it either way, because it
  measures token pairs rather than which token a component asks for
- anything using `transition-*` or `animate-*` carries a `motion-reduce:` escape.
  The CLI writes neither, so a generated component moves for a reader who asked
  the operating system for stillness, and nothing else fails

| Stock shadcn                          | This project                           | Why                                                                                                                                                          |
| ------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `hover:bg-primary/90`                 | `hover:bg-accent-hover`                | fading a filled button on a dark ground reads as disabled, not as hovered. Banned as `bg-primary/\d` in both guards                                          |
| `bg-accent`, `text-accent-foreground` | `bg-secondary`, `bg-muted`             | shadcn's `--accent` is a pale grey hover surface; here the accent is _the_ accent, and a screen gets one accent-filled control                               |
| `dark:` variants                      | `light-dark()` tokens                  | the palette is one declaration carrying both halves, and "follow the machine" carries no class — a `dark:` utility never fires while every token still flips |
| `text-sm`, `text-xs`                  | `text-body`, `text-hint`, `text-label` | the scale is by role, not by size; see [Type](#type)                                                                                                         |

Also `bg-popover` and `border-input`, which name tokens this palette does not
define. And imports must be relative: the `@/lib/utils` alias the CLI writes
resolves for the bundlers but not for `rollup-plugin-dts`, so it breaks only the
type build.

### No longer duplicated

**Voice was two different controls, and now is one.** The web rendered a
`SegmentedControl` and the popup a Radix `Select`, recorded here as a deliberate
limit of the consolidation: the popup is 320px wide, and two segments were held to
cost a row the pane did not have.

Both halves of that turned out to be wrong.

The row is the same height either way — the label sits above the control in both
treatments, and the measured difference was about three pixels. And a dropdown
inside an extension popup is a portal inside a 320×600 window, where
`--radix-select-content-available-height` leaves almost nothing to open into: it
flashed open and closed again. A choice between two named things does not need a
menu, and the popup then rendered `LanguagePairPicker` directly above it with the
same uppercase label and the same segmented shape. The popup's languages are now the
extension's own `SpeakerLanguagePicker` (`apps/extension/src/pages/speaker-language-picker.tsx`):
"You speak" and "They speak", a swap, and the two directions spelled out under them.

The popup no longer carries the voice at all. It moved with the other settings to the
Settings page's Audio section, where each language has its named voice, speed and volume
like web (`apps/extension/src/pages/settings-voice-group.tsx`), the welcome page's
defaults step, a `SegmentedControl` (`entrypoints/welcome/welcome-optional-steps.tsx`),
and mid-call to the overlay's quick settings panel
(`entrypoints/content/overlay-quick-settings.ts`). What is left in the 320px popup is what
starting on this tab needs, one job per state, and it never scrolls. happy-dom has no box
model to assert that with, so the gate is the e2e harness: `apps/extension/e2e/run.mjs:2302`
fails any popup state that scrolls, and `:2307` any that scrolls sideways, on the built extension in a real Chrome.
The measured worst case is 560px in vi and en with every notice a state can carry, under
Chrome's 600px cap (recorded in `entrypoints/popup/style.css`).

## Mobile

`apps/mobile` is styled with **NativeWind** (Tailwind 3 classes on React Native) and
**React Native Reusables**, the shadcn port. What holds it to the rules above:

- **Colour is runtime variables.** `src/ui/theme-variables.ts` maps each shadcn name
  (`background`, `primary`, `muted-foreground`, …) to a `palettes` key — the same
  mapping web's `globals.css` declares — and `ThemeProvider` sets the values on the
  root view with `vars()`. `global.css` declares no palette, so there is no second copy.
- **The theme is the account's `theme` preference** (`light` / `dark` / `system`),
  the field web reads, chosen in Settings and applied with `Appearance.setColorScheme`.
  The phone remembers the theme it last applied and applies it before the first
  render, so a cold start does not paint the system scheme while the account loads.
  On Android the choice is also handed to the system through the local
  `modules/app-night-mode` (`UiModeManager.setApplicationNightMode`, API 31+), which
  Android keeps per app: the native splash and the system bars of the next cold start
  are drawn in it before any JS runs. The open window's status-bar icons and
  navigation-bar buttons are restyled for the scheme drawn now, since they were set
  when the window was created (on Android 10+ the buttons also pick the contrast scrim
  behind three-button navigation; below it the bar's opaque colour is repainted).
  Below API 31 the splash follows the phone.
  A class never writes `dark:`: the variables change instead.
- **Every scale is a token.** `tailwind.config.js` replaces, not extends, colour,
  radius, type, weight and spacing, so `rounded-xl`, `text-2xl` or `p-3` style
  nothing. Width and height keep the full scale (a 48px target is a size).
- **Depth is `boxShadow`, not `shadow-*`.** `useElevation(step)` and
  `useFieldRecess()` in `src/ui/elevation.ts` return the per-theme layers; NativeWind's
  `shadow-*` writes the old iOS props, which cannot carry them.
- **The face is Be Vietnam Pro** at 400/500/600, embedded by the expo-font config
  plugin (`app.json`). Android gets one XML font family, `BeVietnamPro`, so
  `fontWeight` picks the file; iOS matches the family name. `font-sans` names it, and
  `components/ui/text.tsx` carries it at 14px, React Native's own default size.
  The family sits in `extend.fontFamily`, because `nativewind/preset` sets
  `extend.fontFamily.sans` to Android's `san-serif` and would otherwise win.
- **Headers and the tab bar** take their colours and fonts from
  `src/ui/navigation-colors.ts`, through `expo-router/react-navigation`'s
  `ThemeProvider`. expo-router vendors React Navigation, so one imported from
  `@react-navigation/native` reaches no navigator.

**The interface language** is the account's `User.locale`, the field web writes, read
from `/auth/me` by `src/i18n/locale-provider.tsx` so a choice made on web is followed here;
before it answers, the language this phone last showed, then the phone's own, then English.
Every string goes through `useT()`; the style gate refuses a `createTranslator()` call
anywhere else, because a screen that builds its own translator reads one fixed language.

**Where the phone differs from web, and why.** The brand, the tokens and both budgets are
web's. What changes is the shape of the frame, because a thumb is not a pointer:

- **Five tabs instead of a sidebar** — Home, Translate, Meetings, Library, More. Library
  is web's sidebar group; More is web's own phone tab. The selected tab is weight and
  ink, never the accent. A running conversation or a meeting room hides the bar
  (`useImmersiveChrome`), as web does.
- **A Home tab**, which web has no need of: it answers "how do I start?" and "where was
  I?" in one screen — the ways in as one hairline group of large rows, then the latest
  conversations. It spends no accent: Home is where a task is chosen, and the accent
  belongs to the one action inside the screen a row opens.
- **Sheets instead of dialogs and popovers.** `BottomSheet` is the elevated surface (`lg`)
  for a short task or a choice, over a scrim that dims in both themes (`scrim` in
  `src/ui/elevation.ts`, the one colour a class cannot hold because it must not follow
  the theme).
- **Haptics** mark a selection change and the start or end of something; they live in
  `src/native/optional-native.ts`, which loads them so a development client built
  without the module still starts.
- **Greetings use the whole name.** A first word is a family name in Vietnamese and
  Chinese, so Home never greets with one.
- **A workspace pill instead of the sidebar's switcher.** Personal or a team, on Home,
  Library and AI Contexts; drawn only for someone in a team. Glossaries and AI Contexts
  follow it; history, meetings and credits never do.
- **Under a native header, scroll views inset themselves.** iOS 26 draws the stack's
  bar as translucent glass and lays the page out beneath it, so every `ScrollView` or
  `FlatList` under a native-stack header sets `contentInsetAdjustmentBehavior="automatic"`;
  without it the first rows sit under the title. A screen's titles live in the
  navigator's `screenOptions`, which follow a change of interface language at once.
- **Confirmations are sheets.** `ConfirmSheet` replaces web's `AlertDialog`; its confirm is
  `live-fill` for what cannot be undone, never the accent. The system alert is not used,
  because it drops the app's face for the one moment that most needs reading.
- **Outcomes are inline, not toasts.** A save, copy or refusal is an `InlineNotice` where it
  happened; the phone has no toast layer yet, so there is no Undo on a saved setting.
- **Over live video** a label or caption sits on `overVideo` with `onVideoText`
  (`src/ui/elevation.ts`): the shared dark `overlay` in both themes, like `scrim`, because
  the picture is never the theme's. A VietQR code sits on `scanGround`, light in both themes,
  so a camera can read it.
- **A live line types itself in** with web's engine (`@chatofy/realtime-client`'s
  `smooth-text-reveal`), driven by `requestAnimationFrame`, instant under reduced motion
  and when the app goes to the background (`src/translate/use-smooth-text-reveal.ts`).

**Adding a component.** Generate it — `npx @react-native-reusables/cli@0.7.1 add <name>`
from `apps/mobile`, declining any overwrite of an existing `components/ui` file — then
re-skin it in place: tokens only, no `dark:`, no colour opacity modifier (the
variables hold hex, so `bg-primary/90` has nothing to fade), no `shadow-*`, 48px touch
sizes, and `bg-accent` / `text-accent-foreground` replaced as in the
[re-skin table](#re-skinning-a-generated-component). Record every deviation in the
file's docblock, so the next `--overwrite` diff reads. A selected state is a readout
(`toggle-group.tsx`: a `card` segment lifted at `sm`), never the accent.

**The gate.** `src/design/style-gate.test.ts` scans `app/` and `src/` (the theme,
navigation-colour and elevation modules excepted) and fails on a raw colour literal, a
`dark:` or colour opacity modifier in a class string, a vector-icon font import, and
more than one accent-filled control per screen state in any file under `app/` or
`src/components/`. A state is the nearest `return` (or arrow body) around the
element, read statically: there is no React Native renderer in `node --test`, so this
stands in for web's rendered per-screen-state gate. A `.map` callback or render prop
counts with the element it draws into, and JSX hoisted into a variable with every
return of its component. An accent is a default-variant `<Button>`, `AuthSubmit`,
`AuthNextStep`, `PrimaryButton`, a literal `bg-primary` class, or a legacy `style`
filling `backgroundColor` from the theme's `primary`; a computed `variant` or a class
string held in a variable is not seen. Screens
still on `StyleSheet`, `useTheme()` colours or palette values imported from
`@chatofy/ui` are listed in `LEGACY_STYLE_FILES`, enforced in both directions like
web's `KNOWN_VIOLATIONS` — a file that moves to `className` must delete its row, and
no row is ever added. The list is empty: every screen is on `className`.

## The app frame

Rebuilt after the owner found the sidebar, headers, notices and `/preferences` hard to
use, and every screen made of cards. `layout/nav-items.ts` is the one list the sidebar,
breadcrumb and tab bar read.

- **Sidebar** — two captioned groups: Translate (One-way, Two-way, Meetings) for a
  conversation about to happen, Library (History, Glossary) for past ones. Settings
  sits in the footer beside who you are, over the credit line, as a button that opens
  the Settings dialog rather than a destination; its meter is dropped
  when the balance read fails, because Billing is where a failure is explained.
  A plan pill follows the name — Free as a muted outline, Pro on the dawn — and opens
  Settings › Billing. It is a sibling of the account menu's trigger, not inside it (a
  button in a button is invalid): the trigger is the row's hit area underneath, the name,
  pill and credit line a `pointer-events-none` layer over it that only the pill opts out
  of. Nothing renders while the balance loads or after it fails, and the pill is shorter
  than the name's line so its arrival does not move the footer. On the icon rail Pro is
  a dawn dot on the avatar and the trigger's name carries the plan ("Account, Pro plan");
  in the More sheet the pill is text inside the identity row, which already opens Billing.
  Neither treatment is `bg-primary`: the pill is a readout and spends no accent.
- **Topbar** — a breadcrumb whose last crumb is the page's `<h1>`, so the heading a
  screen reader jumps to is in the sidebar's words; there is no display-face page
  header. A page adds its own name (`TopbarCrumb`) and actions (`TopbarActions`) through
  `layout/chrome-slots.tsx`. Actions stay in the content only when they ARE the page,
  as on the meetings lobby. Locale and theme live in Settings › General.
- **Tab bar** (below `md`) — Translate, Meetings, History, More; hidden in a meeting
  room and while a screen holds `useImmersiveChrome(true)`, as a running conversation does.

**No card on an app screen.** Regions sit on the page ground between hairlines; a
collection is rows with the dawn bar on the selected one, beside the open item where a
container query finds room. Only what is over the page spends an elevated surface — a
dialog, menu, popover or toast; `design/surface-count.ts` counts the toast too.

| Shape         | For                                                                                                                   | Owner                                                   |
| ------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Toast         | the outcome of what you just did: saved, copied, renamed, failed                                                      | `lib/notify.ts`                                         |
| Inline        | a state that holds while true: readiness, credits, mic paused, a load failure                                         | the screen                                              |
| `Dialog`      | a short task: rename, new glossary, a term, photo, password, join by code; and Settings, the one large dialog (below) | the feature; Settings is `settings/settings-dialog.tsx` |
| `AlertDialog` | what cannot be taken back or ends the session: delete, sign out                                                       | `layout/confirm-delete-button.tsx`                      |

An error toast stays until dismissed: one that leaves on its own goes unseen. A refusal
inside an open dialog stays inline there, since pressing again is the retry.

**Settings** (`settings/settings-dialog.tsx`) is one large dialog over whatever page is
open, mounted once in `layout/app-chrome.tsx`. It used to be seven `/settings/*` pages,
and opening any of them left the page the reader was working on — a running
conversation included. The address is still the state: `?settings=<tab>` names the tab
(`settings/settings-tab-ids.ts`: General, Translation and AI Context under Personal,
Account and Billing under Account), opening it pushes a history entry so Back closes it,
and switching tabs replaces that entry so Back does not walk through every tab viewed.
Opening uses the native history API rather than `router.push`, so the page underneath is
not refetched or remounted. Closing returns focus to the entry point that opened it.
The old addresses redirect onto their tab over `/translate/one-way`, keeping their query
(`settings/legacy-settings-redirects.ts`).

- **From `sm`** — a centred dialog: the grouped tab list on the left, the open tab's pane
  scrolling on its own on the right.
- **Below `sm`** — it fills the screen and shows one of the two at a time:
  `?settings=menu` is the list of tabs, each with a chevron, and a tab has a back button
  to the list. A wide screen given `menu` shows General and rewrites the address to it.
- **Surfaces** — the dialog is the one elevated surface. Inside it, settings are groups
  with a small heading over a hairline box with no shadow (`settings/settings-section.tsx`),
  not cards; the photo, password and sign-out dialogs layered over it are the second.
  The active tab is a quiet ground, never `bg-primary`. The theme is picked from visual
  tiles.
- **Accent** — most tabs spend none. Billing fills Upgrade by card only for a Free
  account while checkout is open (VietQR when card is unavailable); a Pro account fills
  nothing, and a closed checkout shows every Upgrade and Buy outlined and disabled, since
  a disabled filled button reads as available. AI Context fills Save only while its
  editor is open.
- **Billing** (`settings/credits-section.tsx`) — four groups. The balance (with its dawn
  split bar) and Usage are hairline boxes like every other group. Plan and Buy credits
  are not boxed: their content is already hairline regions, and a box around them drew
  every edge twice, so they sit on the pane ground under their heading. Plan is Free
  beside Pro (stacked on a phone), both columns built the same way — price on top, a
  check-list of what you get, actions pinned under Pro — at the numbers `/billing/plans`
  answers; the current plan is marked "Your plan" and a `border-strong` edge, never a
  fill. Buy credits is a payment-method `SegmentedControl` chosen once (a rail reported
  unavailable is a disabled segment) over one tile per top-up pack. Usage is grouped
  under Today, Yesterday or the date, an icon per kind, a spend in the plain foreground
  with a true minus (U+2212, `formatSignedCredits`) and an addition `+` in `speaking`
  green — spending is never drawn as an error. Why buying is closed, or which rail is in
  test mode, is one muted line under the plans; the VietQR panel opens as a hairline
  region under whichever group's button made the order.
- **A running conversation** — while one runs, the Translation tab freezes the language
  pairs, the default AI context and the voice controls except volume, as the voice popover on `/translate`
  does. Settings opens over the conversation, so a change there would otherwise reach
  it while it runs. Volume stays live and is heard at once: the running page pushes
  a volume moved in Settings into its playback (`translate/cascade-panel.tsx`).

A change saves as made and toasts once per setting, with Undo back to before the burst.
While Settings is open its toasts go to a host of its own inside the dialog
(`layout/app-toaster.tsx` with `host="settings"`, routed by `lib/notify.ts`), so Undo
is inside the focus trap and reachable by Tab and Alt+T as well as by a pointer. It sits
at the window's bottom-right from `md` like the page's, and bottom-centre on a phone,
clear of the dialog's back button and ✕. A toast belongs to one host at a time: closing
Settings takes its saved and note toasts with it, so an Undo never reappears on the page,
and moves an error still showing to the page's host, Retry and all — an error raised by
the page underneath while Settings was open (a conversation that failed) is not lost. A failure
inside a dialog opened from Settings (photo, password, sign-out) stays inline in that
dialog, never a toast — a toast there would be a third surface.

## The auth frame

`/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email` and
`/invite` share `layout/auth-frame.tsx`. It keeps what the old single column guaranteed —
the brand as a way home, the theme toggle, and no navigation or session control on any of
these routes — and fills the half of the screen that column left empty.

- **From `lg` up, two columns.** Left: a brand panel on `muted`, separated by a hairline
  and carrying no shadow, so it is a region, not an elevated surface. It holds the
  32px mark, the lotus illustration, a `text-display` tagline and three benefits in
  `prose` (4.5:1+ on `muted` in both schemes). Right: the page's form, centred in
  a `max-w-md` column. The form's card stays the screen's one elevated surface, and its
  submit stays the one accent.
- **Below `lg`, the form alone.** The panel is hidden (`display: none`, still in the
  HTML), so a phone never scrolls past a picture to reach a field; the header's mark
  carries the brand. The illustration still appears once per page, so its fixed
  gradient ids are never duplicated.
- **Dawn only in the illustration**, which stands above the tagline and never behind it.
- **Fields** are `AuthField` over `InputGroup`: a leading icon, and on a password
  field the screen opts into a show/hide button (`aria-pressed`, `aria-controls`) that
  leaves the field `type="password"` until it is pressed. A new password (register,
  reset) shows its requirement under the field, read from `AUTH_LIMITS`, and ticks it
  once the length is met; sign in shows none, because a rule there tells someone with
  a password how long it is. The Settings dialog's password fields reuse `AuthField`
  without icons or the reveal button.
- **Submitting** puts a `Spinner` before the button's own "…ing" label. The spinner is
  `aria-hidden`; the label already says what is happening.

## Reader appearance

On `/translate` the reader can restyle the transcript itself. There are two profiles: one for the
page, and one for the stage, which is what fullscreen and the floating caption window draw. They
live in `apps/web/src/lib/reading-appearance.ts`, and the controls sit in the display popover's
"Text & color" and "Captions" tabs.

- **Applied as variables, on one element.** `readingStyle` writes `--reading-*` next to
  `--reading-scale`. The `reading-*` utilities and `text-source` / `text-target` in
  `globals.css` read them, and every fallback is the old look. The default appearance writes
  no variable at all, which is why `/history` (same transcript, no variables) is unchanged.
  `reading-scale.spec.ts` holds each fallback.
- **Raw tokens, not `--color-*` aliases.** The reading utilities read `--foreground`,
  `--prose` and `--muted-foreground` directly. The aliases are declared on `:root` and
  arrive already resolved, so they would carry the page's scheme into a forced ground.
- **A ground can force a scheme.** A fixed ground forces its scheme from its own luminance:
  black, navy, white, or a custom hex. It adds `reading-scheme-dark` / `reading-scheme-light`,
  and the token block is declared on those two classes as well as on `:root`. The build
  compiles `light-dark()` into a toggle that resolves where a token is declared, so a token
  declared only on the root could never flip inside the island.
- **Presets are held to 4.5:1. Custom colours are measured, never refused.** Every ink preset
  clears 4.5:1 on `surface` and on every ground preset of its scheme. Every ground clears
  4.5:1 against the default text, secondary and muted inks (`reading-appearance.spec.ts`).
  A custom hex shows its ratio against the drawn ground, which is composited at its opacity.
  It warns in words when it falls under the floor, or when it fails in the theme not on
  screen.
- **Fullscreen is the page, bigger.** It keeps the page's arrangement (split or list, row or
  column) in the stage look. Headers name the pair as text, and speaker names are copies.
  A bar in a row of its own at the foot carries the status, Start / Pause / End, the display
  gear and the exit, so it covers neither the pane headers nor the newest line. It hides
  after 3 s alone by fading, keeping its row so the transcript never moves, and returns on
  any pointer move, tap or key. It stays up while it holds keyboard focus or while the
  gear's panel is open, but not for a pointer resting on it: after a click on Start that
  pointer stays put, and the bar never hid. The panel is portalled into the fullscreen
  element (`PopoverContent`'s `container`), because the browser draws nothing outside it.
  The dock is `inert` meanwhile and does not render its Start (`fullscreen-stage.tsx`).
- **The caption window is captions, not a page.** It shows one stream with no pane headers,
  pickers or attribution control. The session stays on the page.
- **The stage look.** By default it uses a black ground, a bold translation and text size
  6/10, and "Same as page" mirrors the page profile instead.
- **One accent.** The fullscreen and caption-window buttons are outline controls in the dock.
  In fullscreen, Start (or Resume) in the bar is the one filled control, the gear is outline
  and the exit is ghost. A chosen swatch shows a ring, never a fill.

## Motion

**Never in the way of reading a translation.** That invariant is the whole of what
survives from the previous rule, and it still decides every case: no continuous motion
beside transcript text, no animating a line while it is being read beyond the bounded
text morph below, and an entrance for a settled line that is transform and opacity only.

**Transcript text is the one exception: every change to it is typed.** The live line was
the user's decision (02/11/2026); the rest followed (03/11/2026). The server delivers the
sentence still being spoken in jumps of one to three words every ~300ms, and a new
provisional translation used to blank its line and regrow it, which read as the screen
jumping rather than as speech arriving. The line is now revealed one grapheme at a time
(`packages/realtime-client/src/display/smooth-text-reveal.ts`, shared with the phone), so each frame changes less than a jump did. When
it falls behind it types faster, at most three graphemes per 60 Hz frame (scaled for slower
windows) on the source and four on the translation, and never shows the rest at once.

A revised word is erased where it stands and its replacement typed in its place; the words
around it do not move (`text-morph-diff.ts`). Text that goes away is erased. A finished
turn starts from the words its live line was showing and morphs into the final rendering,
and slides from the live line's position into its own — one transform, `duration.slow` on
`easing.enter`. A finished line also morphs when it changes later: its polished
translation, or the block it joined being retranslated about a second after it finished.
That is a deliberate exception to "no animating a line while it is being read", chosen by
the user, and bounded: each change to a finished line completes within 800ms, typing faster
than the live ceiling if it has to. A transcript's first render, and an item that remounts
with text already on screen, are drawn whole.

None of it is CSS motion except the slide, so the reduced-motion check below cannot see it:
the hook gates reduced motion in JavaScript, and `use-smooth-text-reveal.spec.tsx` asserts
that the line is drawn whole under it. The slide is skipped under reduced motion as well.

What replaced the rest was a whitelist of four permitted motions. It was not a scale —
there were no duration or easing tokens at all, so everything animated ran on Tailwind's
default 150ms because no call site had anything else to ask for, and nothing was in step
with anything. `tokens.ts` now carries `motion`:

| Token             | Value                        | Where                                                                       |
| ----------------- | ---------------------------- | --------------------------------------------------------------------------- |
| `duration.fast`   | 120ms                        | hover, focus, press — a response, not an animation                          |
| `duration.base`   | 200ms                        | a notice arriving, a control changing state, the segmented thumb travelling |
| `duration.slow`   | 320ms                        | a status colour crossfading, a settled transcript line entering             |
| `easing.standard` | `cubic-bezier(0.2, 0, 0, 1)` | the default                                                                 |
| `easing.enter`    | `cubic-bezier(0, 0, 0, 1)`   | entering — decelerating into place                                          |
| `easing.exit`     | `cubic-bezier(0.3, 0, 1, 1)` | leaving — no lingering                                                      |

**`--ease-*` is a Tailwind theme namespace and `--duration-*` is not.** Declaring
`--duration-fast` in `@theme` mints no utility — no error, no warning, nothing. The
surfaces define role-named `@utility` rules over plain `:root` properties instead.
Measured against the installed Tailwind rather than inferred from the two names looking
alike.

Everything is behind `prefers-reduced-motion: reduce`, and that is verified rather than
asserted: a Chromium context with `reducedMotion: 'reduce'` finds zero elements
transitioning or animating on `/translate`. When checking this yourself, read
`transitionProperty` and `animationName` — **not duration**. `transition-none` sets
`transition-property: none` and leaves the duration declared but inert, so a
duration-based check reports every correctly guarded element as still moving.

**One entrance, on the landing only: the lotus opening.** The hero's five petals start
upright and turn out to their resting angles once on load — 1000ms on `easing.enter`
(`--animate-lotus-bloom` in `globals.css`) — and then stay still. No loop, nothing
reacts to the pointer, and it is marketing-only: no product screen carries it, and it
never runs beside a translation. Every petal pairs it with `motion-reduce:animate-none`,
which leaves the resting angle (an inline transform) in place from the first frame;
`lotus-illustration.spec.tsx` asserts the pairing, and the Chromium check above finds
zero animating elements on `/` under reduced motion.

**One response on `/translate`: the language swap.** The two sheets — the side you
speak into on `card`, the side you read on `muted` — trade places like cards when the
swap is pressed: one lifts over, the other dips under, each sheet's ground eases into
the colour of the side it lands on, and the round swap, which stays above both sheets, spins half a turn. FLIP on the Web
Animations API, `duration.slow` on `easing.standard` (`translate/language-shuffle.ts`).
It never runs beside a translation being read, because the swap is disabled while a
conversation runs, and it is skipped under reduced motion (`language-shuffle.spec.ts`).

## Copy register

What the product may say out loud. The rule: **name the wait, the outcome, or the
next step — never the pipeline.** The exemplar came from the popup's mode note,
which was deleted along with the selector it explained — so this is now the only
place it survives, which is why it was copied here before the deletion:

> "Waits for a sentence to finish before answering." — and its comment notes the
> line used to describe its pipeline ("recognise, translate, speak"), "which is a
> fact about the implementation, not about the wait."

That is the whole principle. The paired live line —
"Answers about three seconds behind and talks over pauses — wear headphones." —
names a consequence the reader can act on.

How copy sounds in each locale, and the one word each concept takes in en, vi and zh,
is fixed in [copy-voice-and-terminology.md](./copy-voice-and-terminology.md).

Backend names, measurement instruments and mechanism explanations are therefore
not user-facing vocabulary. Identifiers are exempt: `CascadePanel` is a component
name, not a word the product says. Only rendered strings are in scope.

Every string this rule once flagged is gone from the product: the `Cascade` / `Live`
mode choice (web and popup), the `Turn-based baseline` route name, the
`heard during playback` counter and its barge-in tooltip, the live panel's
pipeline-and-latency copy, and the popup's `Report timings for measurement` checkbox
(the `reportMetrics` flag and its code path are kept).

**Language codes are never user-facing.** Codes still enter the app as data — a
language pair is `{ source: 'vi', target: 'en' }` — and become words only through the language registry
(`packages/types/src/domain/languages.ts`) or the dictionary's `common.languageName.<code>`
keys.

**Exempt, with reasons.** Safety text keeps its meaning even when its register
changes: the recording disclosure, now the welcome page's notice step
(`extension/entrypoints/welcome/welcome-required-steps.tsx:14`, the same `extension.consent.*`
keys the popup's first-run panel carried, with no Skip and no Back), and the overlay's
reload-recovery instruction (`extension/entrypoints/content/overlay-notices.ts:31`),
which is two steps because reloading discards the
`activeTab` grant `tabCapture` needs — saying only "reload" walks the reader into a
trap. It also says to rejoin the call "if it drops you": the code documents that a
reload drops the reader from the call, but not per platform, so the instruction is
worded to be true on Meet, Zoom's web client and Facebook alike. The disclosure says
what the other people are not told ("Chatofy is recording"), that the microphone is sent
too while "Translate what you say into the call" is on, and that the reader should tell them. Shorten either at your peril; a reviewer who cannot restate the consequence
after reading the new copy has found the line that must not change.

### Under three languages

Every user-facing string on web now lives in `packages/i18n`, in `en.ts`, `vi.ts` and
`zh.ts` (Simplified Chinese, declared `lang="zh-CN"`), and four rules follow from that.

**The register governs each locale independently.** Review a Vietnamese string against
the rule above, never against fidelity to the English. English is the reference for
MEANING, not for structure — and a natural Vietnamese rendering of a wait description is
exactly where the banned copy creeps back, because "nhận dạng rồi dịch rồi đọc" reads
perfectly well and says the wrong kind of thing.

**The reviewer test generalises.** Someone who cannot restate the consequence FROM THE
VIETNAMESE ALONE has found a bad translation, not a stylistic quibble. That is the same
test the exemptions above use, applied one locale at a time.

**Language names are locale-dependent**, where codes were merely banned.
`LanguagePairPicker` defaults to the registry's English interface name (`label`:
"Chinese"), which only a consumer that passes nothing still sees; the extension's
`SpeakerLanguagePicker` names every language with `common.languageName.<code>` in its own
locale (`src/pages/capture-choice-labels.ts`). Everywhere on web — the
pickers (`languageNamer` in `apps/web/src/i18n/language-pair-labels.ts`), history rows and
glossary columns — a language is the interface locale's `common.languageName.<code>`.
Not the language's own name: "简体中文" is unreadable to most of the readers choosing it.

**One written exception to "codes are never user-facing": the in-call panel's directions row.**
It reads "Them: EN → VI · You: VI → EN" (`compactDirectionsOf`,
`extension/src/speaker-languages.ts:177`), in the short names `web.languageShort.*`, and so
do the speaker labels on the lines ("Them · EN", `extension.overlay.speakerIn`). The panel
is 300 px wide at its narrowest and one row carries both directions. The short names are not the only statement of the pair: the button's
accessible name says it in full (`overlay-menu.ts:255`), and the menu it opens lists every
option by who speaks what in full names (`speakerSummaryOf`, `:198`). Nothing else in the
extension may print a bare code.

**The register of address is neutral "bạn"**, everywhere. Not "quý
khách", which is the register of a bank and wrong for a tool used daily, and not
pronoun-avoidance, which is harder to keep consistent than it looks and drifts into
passive constructions. Chinese takes the same line: "你", not "您", with full-width
punctuation.

A mechanical half exists: `apps/web/src/components/marketing/landing-copy.spec.ts` runs
the ban list — pipeline vocabulary, component and engine names, measurement instruments,
language codes — against the landing dictionary of every locale in `LOCALES`. Engine names, component acronyms,
architecture words and language codes are shared; the pipeline vocabulary is listed per
locale in a `Record<Locale, …>`, so a locale added without a list fails `tsc`.

**Mail copy is not in this dictionary**, and that is deliberate:
`apps/api/src/libs/mail/interfaces/mail-sender.interface.ts` owns all four templates
in every locale, keyed purpose-first so `tsc` names a purpose added in one locale
only. Nothing there is ever rendered in a browser, and putting it in the web app's
dictionary would put mail copy on a surface that does not send mail.

## State inventory

Every state a surface can be in, and where it renders. An entry is either a
`file:line` or an explicit "not applicable, because …". A blank is a defect — this
table is what catches a surface that looks unfinished because nobody drew its empty
or error case.

**Popup** (`extension/entrypoints/popup/`)

Which state is one pure function, `popup-view.ts`, and its order is the rule: a running
capture outranks setup and the tab, so Stop is never hidden; nothing is drawn until the
worker and storage have answered, so Start is never offered to someone who has not read
the recording notice.

| State                                  | Renders at                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pending — worker or storage unanswered | `popup-view.ts:65,73,80`; `popup.tsx:57` `#state` with no body, no chip (`:105`), no footer (`:74`)                                                                                                                                                                                                                                                                                                                                                              |
| setup — a required step open           | `popup-view.ts:74`; `popup-guidance-states.tsx:129` `SetupState` — a warning naming the step ("Before you can start: …", no count), Continue setup the one accent (opens `welcome.html#<step>`), no Start, no footer                                                                                                                                                                                                                                             |
| ready — a meeting tab                  | `popup-view.ts:99`; `popup-meeting-states.tsx:45` `ReadyState` — site and URL on one line (`:32`), `SpeakerLanguagePicker` at `sm` (You speak / They speak, swap, two direction lines) on the room's remembered pair (one picked on that room; a plain Start remembers nothing), else the account's, with `#room-hint` when the room remembers one (`:59`); the outbound switch `#outbound` (`:72`); Start `#toggle` the one accent; chip Ready (`popup.tsx:86`) |
| capturing — over the captured tab      | `popup-view.ts:80`; `popup-meeting-states.tsx:98` — the call's name and URL (`:102`), a line only when the outbound leg has one (`popup-status.ts:32`), outline Show translation panel (sends `expand`), Stop in `live`, no accent; chip "Translating · mm:ss" (`popup.tsx:26,88`)                                                                                                                                                                               |
| capturing — over another tab           | `use-popup.ts:58` compares the active tab with `chatofy.activeTabId`; "Translating a call in another tab." (or its for-you-only form), outline "Go to the call tab", Stop in `live`; never "this call"                                                                                                                                                                                                                                                           |
| capturing, start unknown               | same chip with no time: `capturingSince` is undefined after a worker restart                                                                                                                                                                                                                                                                                                                                                                                     |
| not a call                             | `popup-view.ts:91`; `popup-guidance-states.tsx:35` `UnavailableState` — "Open a call to start" and `#platforms`, one ghost Open per `SUPPORTED_MEETINGS` row; no accent                                                                                                                                                                                                                                                                                          |
| Zoom-desktop tab                       | `popup-guidance-states.tsx:77` — the `#zoom-desktop` warning in place of the body line                                                                                                                                                                                                                                                                                                                                                                           |
| site switched off                      | `popup-view.ts:85`, ahead of Zoom-desktop; `popup-guidance-states.tsx:42` — Open Settings the one accent, to `options.html#sites`                                                                                                                                                                                                                                                                                                                                |
| a leg failing, or Start finding no tab | `popup-status.ts:12` `firstFailure` — capture, meeting audio, microphone, relay; `popup.tsx:68` `#status`, one destructive line with `role=alert`                                                                                                                                                                                                                                                                                                                |
| microphone needed                      | `popup-meeting-states.tsx:147` — the outbound switch on and the microphone not granted: a warning with an outline Allow `#mic-allow`, in ready and capturing                                                                                                                                                                                                                                                                                                     |
| update available                       | `update-notice.tsx:26` — a hairline band under the header in every state, two ghost actions (Update, See how to update); Restart Chatofy is in Settings › About only                                                                                                                                                                                                                                                                                             |
| credits, or credits failed             | `popup-footer.tsx:17` — `#credits` readout, or "Couldn't load credits" in muted text (`:39`), the full sentence in its title; ghost Settings to `options.html`                                                                                                                                                                                                                                                                                                   |

**Overlay** (`extension/entrypoints/content/`)

The in-meeting control centre: a floating panel the reader drags by the title bar,
resizes from a corner and collapses to a pill. `overlay.ts` only composes the modules
below; the geometry is pure and tested in `src/overlay-position.ts`.

| State                                 | Renders at                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pill, idle                            | `overlay-pill.ts:49` `update` — the lotus, "Chatofy", a chevron; part chosen at `overlay.ts:305` by `visibleOverlayPart` (`src/site-enablement.ts:99`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| pill, capturing                       | `overlay-pill.ts:49` — `.pill.live`, red-filled (`overlay-styles.ts:152`), the pulsing dot, "Recording · mm:ss" and Open; the undismissable signal while collapsed                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| panel, idle, empty                    | `overlay-transcript.ts:95` "Not translating"; the footer's Start the one accent, the first-start hint under it (the toolbar icon, then the shortcut or the menu), and the "Translate what you say into the call" switch (`overlay-controls.ts:136`)                                                                                                                                                                                                                                                                                                                                                                                             |
| panel, capturing, empty               | `overlay-transcript.ts:94` "Listening…"; the header chip shown (`overlay.ts:326`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| header chip                           | `overlay.ts:165`, in the title bar that never scrolls or yields; `:348` writes "Recording · mm:ss" from `capturingSince`, "Recording" alone when the start is unknown; under 340 px the wordmark's text yields so the chip and Collapse both fit (`overlay-styles.ts`, `@container header`)                                                                                                                                                                                                                                                                                                                                                     |
| directions row                        | `overlay-controls.ts:118` — a full-width row under the title bar (`overlay.ts:210`, `overlay-styles.ts:447`), "Them: EN → VI · You: VI → EN" or "You: not translated" with the outbound switch off (`src/speaker-languages.ts:177`); shows the running capture's pair, else the room's remembered one, else the account's (`:182`), the room read off the page's URL at every render, on opening and on in-page navigation, so Meet moving from its landing page into a call shows that call's pair (`overlay.ts:253`); hidden until there is a pair and while signed out (`:203`); opens the languages menu, options worded by who speaks what |
| panel with turns, `.mine` and `.live` | `overlay-transcript.ts:106,118` — You / Them label, with the language once known ("Them · EN", `extension.overlay.speakerIn`), translation above source, text nodes only; follows only while the reader is at the bottom                                                                                                                                                                                                                                                                                                                                                                                                                        |
| panel, signed out                     | `overlay-notices.ts:154` — the strip's prompt, "Sign in on the web" the one accent, wrapped under the prompt below 340 px (`overlay-styles.ts:331`); `overlay-controls.ts:201` hides the footer and the directions row; never while capturing (`src/overlay-sign-in.ts:25`)                                                                                                                                                                                                                                                                                                                                                                     |
| strip — capture / inbound / outbound  | `overlay-notices.ts:163,166,175` — one row per failing leg, `relay` its own row, errors `role=alert` (`:127`); rebuilt only when its content changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| microphone needed                     | `overlay-notices.ts:195` — the outbound switch on and the microphone not granted, idle or capturing: a warning with a quiet Allow, as the popup says it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| language mismatch                     | `overlay-notices.ts:222` — only while capturing, from the server's `server.language.mismatch` hint: "They seem to be speaking …" with Switch the one accent (theirs to auto-detect where the reader's language allows it, else to the detected language; remembered for the room like a menu pick) and a quiet Dismiss for this pair for the rest of the capture                                                                                                                                                                                                                                                                                |
| outbound `sending`                    | `overlay-notices.ts:59`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| outbound `muted`                      | `overlay-notices.ts:62` — fixed in the meeting's own controls, so no button                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| outbound `patched: false`             | `overlay-notices.ts:64` — the reload instruction ("reload this page and rejoin the call if it drops you", then start again), and no reload button: reloading can drop the reader from the call                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| outbound for you only                 | `overlay-notices.ts:72`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| capturing footer                      | `overlay-controls.ts:209` Stop in `liveFill` (`overlay-styles.ts:481`), not the accent; the hint hidden (`:215`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| language or voice menu open           | `overlay-menu.ts:138` — a listbox inside the shadow root, the panel's second surface; closes on a press outside, a window resize, a drag                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| moved, resized, reloaded              | `overlay-panel-frame.ts:88` loads the frame saved per host (`chatofy.overlayFrames`), clamped into the viewport before it is drawn; the handle on `resizeCorner` (`:117`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

**Two deliberate deviations from the design preview.** The resize handle sits on the
corner diagonally opposite the one the panel is anchored to (`resizeCorner`,
`src/overlay-position.ts:184`), so top-left on the default bottom-right panel. The preview
drew it bottom-right, where a panel parked bottom-right has one 8px margin past its
corner and can barely grow; the handle moves when the anchor does. The capturing pill
stays red-filled with a white pulsing dot, where the preview drew a night pill with a red
dot: collapsed, the pill IS the recording indicator, and a neutral pill over a recorded
call is the dismissable indicator this overlay is not allowed to have.

**Extension pages** (`extension/entrypoints/<page>/`, shared parts in `extension/src/pages/`)

All four stand in `src/pages/page-frame.tsx` — a header with the mark, the wordmark and
the page's name over one column on the page ground — and are mounted by
`src/pages/mount-page.tsx`, which localizes and applies the stored theme before the first
render.

**Welcome** (`entrypoints/welcome/`) — opened on install (`entrypoints/background.ts:579`)
and by the popup at any open step. Progress is `src/setup-progress.ts`: the notice and
the sign-in are required (`canStart`), the microphone and the defaults are offers. The
bar fills completed steps only, on the hairline track (`welcome-page.tsx:124`). Every
step's actions sit in one footer row (`step-layout.tsx:45`): Back left, the secondary
action, the primary right; below 420 px the primary takes the first row full width and
Back and the secondary share the second.

| State                               | Renders at                                                                                                                                                                                                                                                                               |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| setup not yet read                  | `welcome-page.tsx:44` — `view` undefined: the frame and the progress bar, no step                                                                                                                                                                                                        |
| 1 · notice (required)               | `welcome-required-steps.tsx:14` — the `extension.consent.*` text, the loudspeaker warning, `#consent-ok` the one accent; no Skip, no Back                                                                                                                                                |
| 2 · sign-in, signed out             | `welcome-required-steps.tsx:72` → `src/pages/sign-in-pane.tsx:74` "Sign in on the web" the one accent, in the footer row                                                                                                                                                                 |
| 2 · sign-in, waiting on the web tab | `src/pages/sign-in-pane.tsx:31` — an announced wait; outline Reopen, ghost Cancel, no Back (`welcome-required-steps.tsx:64`), no accent; moves on by itself (`welcome-page.tsx:101`)                                                                                                     |
| 2 · sign-in, already signed in      | `welcome-required-steps.tsx:66` — a status line, Continue the one accent                                                                                                                                                                                                                 |
| 3 · microphone, not asked or asking | `welcome-optional-steps.tsx:89` — Allow the one accent (disabled while asking), ghost Skip                                                                                                                                                                                               |
| 3 · microphone, granted             | `welcome-optional-steps.tsx:95` — a `speaking` status, Continue                                                                                                                                                                                                                          |
| 3 · microphone, refused             | `welcome-optional-steps.tsx:101` — a warning, "You can allow it later in Settings.", Allow the one accent again, ghost Skip                                                                                                                                                              |
| 3 · microphone, blocked             | `welcome-optional-steps.tsx:57,67` — the `chrome://` path (`:108`); Continue the one accent, no Allow and no Skip: Chrome will not ask again                                                                                                                                             |
| 4 · defaults                        | `welcome-optional-steps.tsx:130` — `SpeakerLanguagePicker` asked as two stacked questions ("What language do you speak?", then theirs), opening on the interface language's pair (`src/speaker-languages.ts:111`), and voice; saved to the account as they change; Finish the one accent |
| done                                | `welcome-optional-steps.tsx:190` — the toolbar icon and how to pin it, three outline platform buttons, ghost Open Settings; no accent                                                                                                                                                    |
| hash past an open required step     | `src/pages/welcome-step.ts:31` lands on that step; `welcome-page.tsx:91` returns there when a required step comes undone                                                                                                                                                                 |

**Settings** (`entrypoints/options/main.tsx`, body in `src/pages/`) — the options page,
one section per `#hash`.

| State                              | Renders at                                                                                                                                                                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| section from the hash              | `settings-pane.tsx:61` `sectionFromHash` (`settings-sections.ts`), unknown → Translation; `:100` a vertical `Tabs`, only the open section in the DOM; the active bar on the label's left edge (`:116`)                                           |
| Translation, contexts listed       | `settings-context-row.tsx:50` — the AI Context `Select`, a link to create or edit contexts on web under it                                                                                                                                       |
| Translation, no contexts           | `settings-context-row.tsx:32` — the row's note in place of an empty control, with the link to web; signed out, a link to `#account` (`:40`)                                                                                                      |
| Translation, languages             | `settings-translation-section.tsx:29` — `SpeakerLanguagePicker`, the account's default for rooms with no memory of their own; "Auto-detect" offered for theirs only when yours is vi or en (`canDetectOtherFor`, `src/speaker-languages.ts:100`) |
| Translation, outbound switch       | `settings-translation-section.tsx:40` — "Translate what you say into the call", under the picker because it decides its second direction line                                                                                                    |
| Translation, microphone needed     | `settings-translation-section.tsx:48` — a warning with an outline Allow, which opens the microphone page                                                                                                                                         |
| Audio, voice per language          | `settings-voice-group.tsx` — speak switch, named voice `Select`, outline sample button, speed (hidden on explicit `speedAdjustable: false`), volume; signed out disabled (`:72`)                                                                 |
| Audio, outbound on                 | `settings-audio-section.tsx:98` — a second voice group for the language the other people hear: voice and speed, no volume                                                                                                                        |
| Display                            | `settings-display.tsx:107` — text size, translation only, speaker labels, timestamps, order, background opacity; stored on this device only, said in the group's note                                                                            |
| Sites, Chatofy off everywhere      | `settings-sites-appearance.tsx:63` — the platform switches disabled under the master                                                                                                                                                             |
| Appearance, interface language     | `settings-interface-language.tsx:41` — outline `Select` of en/vi/zh in their own names, writes the account; signed out disabled with a note; a failure in `role=alert` (`:32`)                                                                   |
| Account, not yet read              | `settings-account-about.tsx:27` — nothing                                                                                                                                                                                                        |
| Account, signed out                | `settings-account-about.tsx:28` — the shared `SignInPane` and its one accent                                                                                                                                                                     |
| Account, credits loading or failed | `credits-pane.tsx:65,66` — the failure sentence with its next step, no status code                                                                                                                                                               |
| Account, signed in                 | `settings-account-about.tsx:44` — "Signed in" with no note (the extension does not hold the email), ghost Sign out                                                                                                                               |
| Account, checkout closed           | `credits-pane.tsx:61` — the group's note                                                                                                                                                                                                         |
| Account, no usage yet              | `credits-pane.tsx:106`                                                                                                                                                                                                                           |
| Account, checkout open             | `credits-pane.tsx:129` — an outline Top up that opens billing on web                                                                                                                                                                             |
| On the web                         | `settings-on-the-web.tsx:28` — one row per web destination (AI Context, glossary, history, team, billing, profile), an outline Open each; no accent                                                                                              |
| About, checking / current / update | `settings-account-about.tsx:86` the status note; `:88` Update the one accent, only while a release is waiting                                                                                                                                    |

**Update** (`entrypoints/update/update-page.tsx`, the changing part in `update-action-panel.tsx`)

Where the page starts is `updateEntry` (`src/pages/update-steps.ts:25`). Exactly one
`#primary` in any state with a decision, none while a run is under way or done.

| State                                                   | Renders at                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| nothing newer                                           | `:61` — the eyebrow and heading name the running version only                                                                                                                                                                                                                          |
| first run, no folder chosen                             | `update-action-panel.tsx:28` `FirstRunGuide` — which folder and where Chrome shows it, why, what Chrome's prompt will ask; `#primary` Choose folder, ghost `#open-extensions`                                                                                                          |
| folder remembered                                       | `update-action-panel.tsx:71` `SavedFolder` — `#saved-folder`, `#permission-hint` when Chrome will ask again; `#primary` Install now, ghost `#other-folder`                                                                                                                             |
| opened at `#start`, folder writable                     | `src/pages/update-steps.ts:41` `auto-start` — the popup's Update click was the decision, so the run starts on arrival (`use-update-run.ts:134`)                                                                                                                                        |
| choosing, checking, downloading, installing, restarting | `update-action-panel.tsx:108` `RunProgress` — a `Progress` bar over the three steps (`src/pages/update-steps.ts:62`) and "Step n of 3" with what it is doing in `#status`; no buttons                                                                                                  |
| failed                                                  | `update-action-panel.tsx:130` `RunFailure` — `#problem`, one sentence for what happened; `#primary` the one way past it, retry, choose the folder again or update by hand (`src/update-failure-view.ts:24`), and ghost `#manual` unless that is already the primary                    |
| nothing newer to install                                | `update-action-panel.tsx:150` — a run whose release was not newer (`not-newer`) is news, not a failure: "You’re on the latest version." as `#problem-text` (`role=status`) on the page ground, no `#primary` (Retry would ask the same server the same question), ghost `#manual` only |
| package missing (`no-release`, a 404)                   | `update-failure-view.ts` — a release without its package is a stop, not news that this copy is current: the cause line and Update by hand as the one filled step                                                                                                                       |
| what's new                                              | `update-release-notes-view.tsx:15` — `#whats-new` under the action when `latest.json` carries `notes`, plain text only (`src/update-release-notes.ts:46`); nothing when the release has no what's-new section                                                                          |

**Microphone** (`entrypoints/microphone/microphone-page.tsx`)

| State                       | Renders at                                                                                                              |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| asking                      | `:43` asks on open; `#ask` disabled (`:93`)                                                                             |
| granted, or already granted | `:70` `#outcome[data-outcome="ok"]`                                                                                     |
| dismissed                   | `:79` `data-outcome="bad"` — a warning; `#ask` the one accent, to retry                                                 |
| blocked                     | `:87` — the `chrome://settings/content/microphone` path to open in a new tab; `#ask` reads Try again (`:97`), not Allow |

**Web** (`apps/web/`)

Every row below was verified against source when it was written. Add none you have not
opened — a wrong address is worse than a missing one, because it looks checked.

**Locale does not multiply this table.** Each surface has one set of states, rendered in
whichever language the request resolved to; there is no Vietnamese-only state and no
English-only one. What WOULD be a defect is a state whose copy exists in one locale and
not the other, and for dictionary strings that cannot happen: `packages/i18n/src/vi.ts`
and `zh.ts` are typed `Messages`, so a key present in `en` and missing in either fails
`tsc` by name.
That guarantee is exactly as strong as the number of strings living outside the
dictionary, which is the argument for keeping that number at zero.

| State                                                  | Renders at                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/` signed out                                         | `layout/marketing-header.tsx` — "Sign in" ghost, "Get started" quiet (outline); the header spends no accent, gated at 0 by `accent-budget.spec.tsx`, because the hero's one filled button shares its viewport                                                                                                                                                                                                                                                                                                                                                                            |
| `/` signed in                                          | same line, the other branch: one "Open Chatofy" at `/translate`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| landing, mobile nav closed / open                      | `layout/marketing-menu.tsx:47` — the sheet; the desktop nav is hidden below `lg`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `/translate` mic refused                               | `translate/readiness-banner.tsx` `microphoneFault` — the banner speaks, otherwise silent                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/translate` mic not asked / unknown                   | same function — and neither is a fault, so neither renders anything                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/translate` mic absent                                | same function — no `audioinput` device; a refused permission still wins over it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/translate` service reachable                         | nothing renders; a probe still in flight is not a problem to report                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/translate` service unreachable                       | `translate/readiness-banner.tsx` — a failed `GET /health`, and a hung one after 5s                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| sidebar expanded / rail                                | `layout/app-chrome.tsx` — the reader's last toggle, from the `sidebar_state` cookie; only the conference room opens as a rail                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| sidebar mobile sheet                                   | `packages/ui/src/react/sidebar.tsx:171` — the primitive swaps to a `Sheet` below `md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| session menu loading                                   | `layout/session-menu.tsx` — a `Skeleton` at the avatar's size, never `null`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| topbar breadcrumb                                      | `layout/app-topbar.tsx` — group › item, the last crumb the page's `<h1>`; below `sm` only that crumb; a page adds its own through `layout/chrome-slots.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                              |
| tab bar, below `md`                                    | `layout/mobile-tab-bar.tsx` — Translate, Meetings, History, More (`layout/more-sheet.tsx`); not drawn in a meeting room or while `useImmersiveChrome(true)`                                                                                                                                                                                                                                                                                                                                                                                                                              |
| toast                                                  | `layout/app-toaster.tsx` — bottom-right from `md`, top-centre below (inside Settings: its own host in the dialog, bottom-centre on a phone); success 4s, error until dismissed; raised by `lib/notify.ts`                                                                                                                                                                                                                                                                                                                                                                                |
| delete confirm                                         | `layout/confirm-delete-button.tsx` — an `AlertDialog`, focus on Cancel, not dismissable while the delete is in flight, a failure shown inside it                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `/translate` idle                                      | `translate/session-controls.tsx` `STATUS_KEY.idle`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| connecting                                             | `STATUS_KEY.connecting`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| listening / hearing speech                             | `STATUS_KEY.listening`, `'hearing-speech'`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| translating                                            | `STATUS_KEY.translating`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| playing                                                | `STATUS_KEY.playing`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| display popover closed / open                          | `translate/display-settings-popover.tsx` — the gear at the end of the dock; non-modal, so the transcript stays readable                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| voice popover closed / open                            | `translate/voice-settings-popover.tsx` — the speaker in each pane header, beside the language it speaks for, glyph swapped on `voiceOutput`; also non-modal                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `/translate` panel headers, idle / running             | `translate/panel-headers.tsx` — the language pair, named permanently in each sheet's own header; the topbar carries only the breadcrumb; the swap goes dead mid-conversation                                                                                                                                                                                                                                                                                                                                                                                                             |
| voice popover open mid-conversation                    | `translate/voice-settings-panel.tsx` `disabled={running}` — everything but volume is frozen; the language pair with it, in `translate/panel-headers.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| transcript empty                                       | `translate/conversation-transcript.tsx:347` — copy differs on `running`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| running with turns                                     | same component, the turn list; Display › Transcript order › Newest first puts the live line and newest turn on top and follows the top instead of the bottom (`translate/transcript-scroller.tsx`); `/history` always reads oldest first                                                                                                                                                                                                                                                                                                                                                 |
| error notice                                           | `translate/use-error-toast.ts` — a conversation, save, upload or caption-window failure is an error toast, with Retry where retrying can help; the readiness, credits and mic-paused lines stay inline because they describe a state                                                                                                                                                                                                                                                                                                                                                     |
| `/translate` the pair as two sheets                    | `translate/transcript-panes.tsx` — each side its own hairline sheet, source on `card`, translation on `muted`, `--reading-bg` overriding both; no shadow, so neither counts as an elevated surface; the swap a 44px control on `card` at the centre of the gap, so the sheets have room to fly through each other (`language-shuffle.ts`); inset on the page ground by `cascade-panel.tsx`; side by side from a 36rem container (`@xl`), not a viewport breakpoint; one sheet in `list`; `translate/translate-skeleton.tsx` draws the same boxes; guarded by `transcript-panes.spec.tsx` |
| `/translate` dock                                      | `translate/cascade-panel.tsx` — one hairline bar: status left, Start/Pause/End centre, outline setup buttons right (Full screen, Captions, Display — `translate/dock-action-button.tsx`; ghost icons read as disabled); nothing renders after it while a conversation runs                                                                                                                                                                                                                                                                                                               |
| `/translate` first run, source pane empty              | `translate/conversation-transcript.tsx:344` `web.translate.panelSourceEmpty` — names the Start button and the microphone prompt; gone once a turn exists                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/translate` dock buttons below a 72rem column         | `translate/dock-action-button.tsx` — icon-only, the word moves to a shadcn tooltip on hover and focus; the accessible name contains the visible word; the fullscreen bar keeps `title`, because a portalled tooltip is not drawn over a fullscreen element                                                                                                                                                                                                                                                                                                                               |
| history row / transcript with an unbroken string       | `history/conversation-meta-line.tsx:54` and `history/history-transcript.tsx:110,121,124` — `wrap-anywhere` keeps one long token from widening the page                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| topbar controls on a touch screen                      | `ui/src/react/sidebar.tsx` — the sidebar trigger takes `pointer-coarse:size-11`, a 44px hit area; the tab bar's tabs are 56px (`layout/tab-bar-styles.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                               |
| conference tile, no picture (audio only or camera off) | `app/(app)/conference/[roomId]/components/video-grid.tsx:98` — dawn-ringed initials, the lobby look; guarded by `video-grid.spec.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| conference grid on a wide stage                        | `app/(app)/conference/[roomId]/components/video-grid.tsx:73,175` — 16:9 tiles, rows centred from 42rem; narrower stages fill as before                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| conference lobby on a phone                            | `app/(app)/conference/[roomId]/components/pre-join-panel.tsx` — tighter padding and gap below `lg` so Join now is on the first screen                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/glossary` list failed to load                        | `glossary/glossary-list-panel.tsx` — `role="alert"` plus Try again, wired to `use-glossaries.ts` `retry`; the list stands alone at full width                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `/glossary` list empty                                 | `glossary/glossary-list-panel.tsx` `data-slot="glossary-empty"` — icon, bold title, one sentence on what a glossary is for, the same shape as History; the list stands alone at full width                                                                                                                                                                                                                                                                                                                                                                                               |
| `/translate` empty panes                               | `translate/conversation-transcript.tsx:326` — one sentence per pane and nothing to press; the dock's Start is the only way to begin; guarded by `conversation-transcript.spec.tsx`                                                                                                                                                                                                                                                                                                                                                                                                       |
| content page, measure                                  | `layout/measures.ts` `page` (`max-w-6xl`) for `/glossary` and `/conference`; the translator and a stored conversation keep their own                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `/history` from a 64rem content width                  | `history/history-master-detail.tsx` — list pane (360px default, resizable 280–480, remembered) beside the open conversation, each scrolling on its own; `@5xl` container query, not a viewport breakpoint, so a collapsed sidebar counts; `/history` opens the newest without changing the URL; rows on the page ground, selected row muted with the sidebar's dawn bar; below 64rem the two routes are two pages                                                                                                                                                                        |
| `/history` conversation actions                        | `history/conversation-actions-menu.tsx` `ConversationActions`, portalled into the topbar by `history/conversation-detail.tsx` — Rename and Download ▾ (32px icons below `lg`) and `⋯` (Copy transcript, Delete…); every row keeps its own `⋯`, revealed on hover/focus, always shown under `pointer-coarse` and below `sm`. Rename is `history/conversation-rename-dialog.tsx`, Delete `history/conversation-delete-dialog.tsx`; outcomes are toasts, failures with Retry                                                                                                                |
| `/glossary` list beside the open glossary              | `glossary/glossary-page-content.tsx` — list and detail split by a hairline from a 48rem container (`@3xl`); below it one pane at a time with an "All glossaries" back button; guarded by `glossary-layout.spec.ts`                                                                                                                                                                                                                                                                                                                                                                       |
| `/glossary` dialogs                                    | `glossary/glossary-create-dialog.tsx`, `glossary/glossary-term-dialog.tsx` (add and edit) — a refusal stays inline in the open dialog                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Settings dialog from `sm` / below                      | `settings/settings-dialog.tsx` — from `sm` a centred dialog, grouped tab list beside the open tab's pane; below `sm` full screen, `?settings=menu` the list and each tab with a back button to it; 1 elevated surface (the dialog), groups in hairline boxes with no shadow (`settings/settings-section.tsx`)                                                                                                                                                                                                                                                                            |
| Settings dialog open / tab switched / closed           | `settings/use-settings-dialog.ts` — opening pushes `?settings=<tab>`, a tab switch replaces it, Back, Esc or ✕ closes — Esc, a press beside it, a tab switch and a phone's back-to-list are held (with a toast saying why) while an AI Context draft is unsaved (`hooks/use-unsaved-settings-draft.ts`), and a press on a toast is not a press beside it; focus returns to the entry point (`hooks/use-return-focus.ts`)                                                                                                                                                                 |
| Settings a change saved                                | `settings/use-setting-saver.ts` — one toast per setting, Undo back to before the burst; a failed write is an error toast with Retry                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Settings › Account dialogs                             | `settings/change-photo-dialog.tsx`, `settings/change-password-form.tsx` in a `Dialog`; sign out through an `AlertDialog` (`settings/security-section.tsx`); each layers over Settings as the second surface                                                                                                                                                                                                                                                                                                                                                                              |
| `/conference` lobby                                    | `app/(app)/conference/page.tsx` — one left-aligned `max-w-2xl` column: heading, New meeting (the accent), Join with a code (outline, opens `components/join-by-code-dialog.tsx`); a failed create is an error toast with Retry                                                                                                                                                                                                                                                                                                                                                           |
| `/conference/[roomId]/ended`                           | `app/(app)/conference/[roomId]/ended/` — `MeetingSummary` as hairline rows, no card; a Generate the reader started ends in a toast                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| sidebar width handle                                   | `layout/app-sidebar.tsx:110` `ResizeHandle` — 200 to 360px, remembered, only on an open desktop sidebar (not the rail, not the phone sheet)                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| call chat panel width handle                           | `app/(app)/conference/[roomId]/page.tsx:379` — 240px up to half the window, remembered, from `md` where the panel sits beside the video                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| in a call, captions and sound                          | `app/(app)/conference/[roomId]/components/listening-menu.tsx` — outline icon button beside the camera; captions on or off, size S to XL, original voices volume; local and remembered (`hooks/use-call-preferences.ts`)                                                                                                                                                                                                                                                                                                                                                                  |
| in a call, invite by QR code                           | `app/(app)/conference/[roomId]/components/invite-qr.tsx` — ghost icon button beside Copy invite link; popover with a black-on-white QR (the one deliberate pure-white square, for scanners), a line on what to do and the address; the address is read when it opens                                                                                                                                                                                                                                                                                                                     |
| any route, error boundary                              | `app/(app)/error.tsx`, `app/(auth)/error.tsx`, `app/(marketing)/error.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| any address that is not a route                        | `app/not-found.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

**Teams (web)** (`apps/web/src/components/`)

One row per gate row in `apps/web/src/design/accent-budget-app.spec.tsx`, named the same; that spec's
`TEAM_SCREENS`, `INVITE_SCREENS` and the glossary, Settings and translate rows mount each one. Add
a state here only with its gate row.

| State (gate row)                                            | Renders at                                                                                                        |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `sidebar › workspace switcher open`                         | `workspace/workspace-switcher.tsx:143` — the menu (tile, name and role per row), from `layout/app-sidebar.tsx:78` |
| `topbar › workspace chip menu open`                         | `workspace/workspace-switcher.tsx:143` — the same menu, from the chip below `md` at `layout/app-topbar.tsx:111`   |
| `settings dialog › team — personal, no teams`               | `settings/team/team-overview-section.tsx:47` — outline New team                                                   |
| `settings dialog › team — personal, teams listed`           | `settings/team/team-overview-section.tsx:31` — one hairline row per team                                          |
| `settings dialog › team — creating a team`                  | `settings/team/team-create-form.tsx:45` — the name field; Create is the one accent                                |
| `settings dialog › team — personal, create requested`       | `settings/team/team-tab-content.tsx:49` — switcher › Create team: a headed create form; Create is the one accent  |
| `settings dialog › team — team workspace, create requested` | `settings/team/team-tab-content.tsx:49` — the same form inside a team; nothing switches until it is created       |
| `settings dialog › team — failed to load`                   | `settings/team/team-tab-content.tsx:24` — `role="alert"` plus Retry                                               |
| `settings dialog › team — as owner`                         | `settings/team/team-invites-section.tsx:31` — invite rows; members at `team-member-row.tsx:53`                    |
| `settings dialog › team — as admin`                         | `settings/team/team-invites-section.tsx:31` — the same, without owner-only controls                               |
| `settings dialog › team — as member`                        | `settings/team/team-member-row.tsx:53` — members only; no invites section (`team-tab-content.tsx:50`)             |
| `settings dialog › team — confirming a member removal`      | `settings/team/team-members-section.tsx:93` — an `AlertDialog`                                                    |
| `settings dialog › team — confirming team delete`           | `settings/team/team-manage-section.tsx:143` — type the team name, `:158`                                          |
| `settings dialog › team — confirming leave`                 | `settings/team/team-manage-section.tsx:47` — `team-confirm-dialog.tsx:64`                                         |
| `/invite — signed out`                                      | `team/invite-accept-client.tsx:100` — Sign in and Create account, both outline                                    |
| `/invite — pending`                                         | `team/invite-accept-client.tsx:158` — team name as plain text, Join at `:175`                                     |
| `/invite — joined`                                          | `team/invite-outcome.tsx:46` — outcome `joined`, outline link to `/glossary`                                      |
| `/invite — already a member`                                | `team/invite-outcome.tsx:46` — `already-member`                                                                   |
| `/invite — already used`                                    | `team/invite-outcome.tsx:46` — `accepted`                                                                         |
| `/invite — withdrawn`                                       | `team/invite-outcome.tsx:46` — `revoked`                                                                          |
| `/invite — expired`                                         | `team/invite-outcome.tsx:46` — `expired`                                                                          |
| `/invite — sent to another address`                         | `team/invite-outcome.tsx:46` — `wrong-account`, outline Sign out at `:55`                                         |
| `/invite — team limit reached`                              | `team/invite-outcome.tsx:46` — `team-cap`                                                                         |
| `/invite — team is full`                                    | `team/invite-outcome.tsx:46` — `team-full`                                                                        |
| `/invite — link not valid`                                  | `team/invite-accept-client.tsx:97` — outcome `invalid`                                                            |
| `/invite — failed to load`                                  | `team/invite-accept-client.tsx:116` — `role="alert"` plus Retry                                                   |
| `/glossary — team scope, glossaries listed`                 | `glossary/glossary-page-content.tsx:137` — the team header (tile, Team glossaries, who shares it) above the list  |
| `/glossary — team scope, a view-only glossary open`         | `glossary/glossary-detail-header.tsx:53` — a secondary View only badge in place of the controls                   |
| `settings dialog › ai-context — team scope`                 | `settings/ai-context-section.tsx:151` — the team header under Team contexts; View only badge                      |
| `/translate/one-way — personal and team contexts`           | `translate/context-picker.tsx:129` — one `SelectGroup` per scope                                                  |

**Mobile app** (`apps/mobile/`)

The style gate reads states statically, so this table is the review list for screenshots.

| State                                                  | Renders at                                                                                                                                               |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| cold start, session loading                            | `app/index.tsx` — the lotus and a spinner                                                                                                                |
| a link to no screen                                    | `app/+not-found.tsx` — lotus, words, Go home                                                                                                             |
| sign-in / sign-up, signed in already                   | `src/auth/use-leave-when-signed-in.ts` — leaves for `next`, else a held invite once (taking it parks it), else Home                                      |
| sign-in, after verify / reset / from an invite         | `app/(auth)/sign-in.tsx` — `noticeVerified`, `noticeReset` or `invite.signInPrompt`                                                                      |
| verify email, waiting / redeeming / account exists     | `app/(auth)/verify-email.tsx` — body and button; redeems on tap                                                                                          |
| auth screen crashed                                    | `app/(auth)/_layout.tsx` — `ErrorBoundary` with `web.error.*` and Retry                                                                                  |
| Home, no conversations / loaded / error                | `app/(app)/home.tsx` — empty line, three latest rows, `InlineNotice`                                                                                     |
| Translate, loading settings                            | `components/translate/translate-skeleton.tsx` — quiet blocks, hidden from screen readers                                                                 |
| Translate, idle / running / paused                     | `app/(app)/translate.tsx` — dock: microphone (the accent), End in `live-fill`, Pause/Resume                                                              |
| Translate, context loading / unavailable               | `components/translate/translate-controls.tsx` — Start held, or hint under the dock                                                                       |
| Translate, not ready to start                          | `components/translate/readiness-notice.tsx` — one warning `Alert`, a line per fault                                                                      |
| Translate, split / list / translation only             | `components/translate/transcript-view.tsx` — panes, per-side empty words                                                                                 |
| Translate, mic paused / save or recording failed       | `components/translate/status-strip.tsx` — notices; retry when it can work                                                                                |
| Translate, after stop                                  | `components/translate/after-stop-panel.tsx` — stats line; minutes (Generate quiet)                                                                       |
| Translate, voice / display / speaker sheets            | `voice-settings-sheet.tsx`, `display-settings-sheet.tsx`, `speaker-sheet.tsx`                                                                            |
| Translate, captions full screen                        | `components/translate/caption-view.tsx` — latest turn, captions look, may turn landscape                                                                 |
| History, loading / empty / no match                    | `components/library/history-list-states.tsx` — skeleton rows, icon, Clear search                                                                         |
| History, a page failed                                 | `components/library/history-list.tsx` — Load more kept, its failure above it                                                                             |
| conversation, transcript / minutes                     | `app/(app)/history/[conversationId].tsx` — facts line, Play (outline), segmented panes, turn times                                                       |
| minutes none / generating / failed                     | `components/minutes/minutes-panel.tsx` — Generate (accent unless `quiet`)                                                                                |
| glossaries, empty / at the ceiling                     | `components/library/glossary-list.tsx` — icon and words; New (outline) hidden                                                                            |
| glossary, view only                                    | `app/(app)/history/glossary/[glossaryId].tsx` — View only mark, no controls                                                                              |
| More, signed in                                        | `app/(app)/settings/index.tsx` — identity with plan pill, credit line with meter, groups, sign out                                                       |
| Settings, saved / syncing / reset                      | `components/settings/preferences-sync-note.tsx`, `use-transient-notice.ts` — `web.settings.saved`, sync line, reset done                                 |
| Settings › General, language refused                   | `app/(app)/settings/general.tsx` — previous language back, error `InlineNotice` `common.preferences.saveRefused`; a new pick retries                     |
| Settings › Translation, voice per language             | `components/settings/voice-defaults-group.tsx` — each row folds `LanguageVoicePanel` (speak, voice, speed, volume); all but volume locked while running  |
| AI Context, new / editing / view only / at the ceiling | `app/(app)/settings/ai-context/[contextId].tsx` — Save is the accent, Cancel ghost; leaving unsaved refused with `unsavedDraft`; Save off at the ceiling |
| AI Contexts, saved / deleted                           | `app/(app)/settings/ai-context/index.tsx` — `InlineNotice` on the list                                                                                   |
| Account, photo unavailable                             | `app/(app)/settings/account.tsx` — `mobile.settings.photoUnavailable` on an older client                                                                 |
| Billing, Free / Pro / checkout closed                  | `components/billing/plan-comparison.tsx` — first upgrade filled only on Free while open                                                                  |
| Billing, VietQR waiting / paid / expired               | `components/billing/vietqr-sheet.tsx` — status line from the order poll                                                                                  |
| Billing, card return / stale balance                   | `app/(app)/settings/billing.tsx` — `checkoutReturned` when the balance grew; last figures kept with `loadFailed`                                         |
| Team, owner / admin / member / just created            | `app/(app)/settings/team/[teamId].tsx` — controls by `src/teams/team-permissions.ts`; created notice                                                     |
| Teams, failed / left / deleted                         | `app/(app)/settings/team/index.tsx` — `loadFailed` + Retry; `leftToast` / `deletedToast` inline                                                          |
| invite, every outcome                                  | `app/invite.tsx` — outcome only once refused; wrong account offers Sign out; team-cap/full park the invite                                               |
| meeting lobby, scanner denied / missing                | `components/conference/qr-scanner.tsx` — `InlineNotice`; typing the code still works                                                                     |
| meeting, pre-join (lobby or a link)                    | `components/conference/pre-join-stage.tsx` — preview, meter, settings rows, Join now (accent)                                                            |
| meeting, connecting / alone / in call                  | `components/conference/call-view.tsx` — banner, grid by `src/conference/grid-shape.ts`, Leave                                                            |
| meeting, captions and sound / invite QR                | `listening-sheet.tsx`, `invite-qr-sheet.tsx` — sheets; Leave stays the one accent                                                                        |
| meeting, dead end                                      | `components/conference/call-dead-end.tsx` — reason, hint, Back to lobby (accent)                                                                         |
| meeting ended / loading / not found                    | `app/(app)/conference/ended.tsx` — Back to lobby (accent), hairline rows, Generate outline                                                               |

`/history`, `/history/[conversationId]` and the AI Context states on `/translate` are
enumerated as the `SCREENS` rows of `apps/web/src/design/accent-budget-app.spec.tsx`,
which mounts each one.

Not reachable without a backend or a forced value: `connecting`, `translating`, and
the readiness banner's `unreachable`. There is no Playwright in `apps/web` and none is
being added, so those are reviewed against a temporarily forced value — stated here so
a screenshot set is not mistaken for a harness.
