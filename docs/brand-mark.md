# Brand mark

How the lotus is drawn, which version goes where, and how the platform assets are
made. Colours come from [design-guidelines.md](./design-guidelines.md#dawn); this is
the mark itself.

Lotus **5a, "Ba cánh"**: two side petals turned ±42° about a shared base, and a taller
centre petal in front. The geometry is data in `packages/ui/src/brand-mark.ts` — a
64-unit square, the two petal paths, the angle, the base, the gap widths and the
gradient stops — and every surface builds its own drawing from it: `BrandMark` in
`@chatofy/ui/react` for web, the popup and the extension pages, `createElementNS` in the overlay (which
parses no markup), the out-of-tree exporter for rasters, and `apps/web/app/icon.svg` as
inlined literals.

**The gap is cut, not painted.** A mask removes a 3-unit band (3.5 on the ink variant)
along the centre petal's outline from all three petals. A stroke in the page colour
would look identical on one ground and draw a visible outline on every other,
including a transparent PNG.

**The gap does not survive 16px, and the committed raster shows it.** The band is in
the mark's 64-unit space, so it reaches the eye as `gap / 64 × size`: at 16 that is
0.75 device px, and 0.875 even on the ink variant. Both round away. `icon/16.png` is
one solid mass across its four widest rows where 32 and 48 show three clean petals.
A live renderer can widen the gap as the mark shrinks — `lotusMark` in the overlay
does, which is what keeps the idle pill readable — but a raster is fixed at export.
The 16px icon needs a re-export with a size-aware gap, or a hand-tuned one; until
then the toolbar icon reads as a blob on a non-HiDPI display.

| Variant | Petals                                | Where                                                                                   |
| ------- | ------------------------------------- | --------------------------------------------------------------------------------------- |
| `ink`   | all three in `currentColor`           | below 32px: app sidebar (20), popup (20), auth frame and marketing footer (24), favicon |
| `dawn`  | ink side petals, dawn gradient centre | 32px and up: the marketing header (32), the Open Graph image                            |
| `full`  | every petal in a gradient             | on a night tile (toolbar, app and auth mail icons) and in the idle overlay pill         |

The size rule exists because the dawn centre petal disappears when small.

- **Wordmark.** "chatofy", lowercase, Newsreader 500. Web sets it as live text so it
  selects and scales. Surfaces without Newsreader — the popup, the extension pages, and every raster — use
  the outlined path in `packages/ui/src/brand-wordmark.ts`, generated from a sha-pinned
  Newsreader at wght 500, opsz 24. **Auth mail is the exception**: its wordmark is live
  text in Georgia (Newsreader first, for the rare reader who has it), because an image
  would disappear while images are blocked and could not follow the mail's dark palette.
- **Favicon.** `apps/web/app/icon.svg` is the ink mark with its own
  `prefers-color-scheme: dark` swap to `#F5F5F4`, so it stays visible on a dark tab
  strip. It inlines the geometry as literals, so `apps/web/src/design/brand-mark-parity.spec.ts`
  holds it to `brand-mark.ts`. `favicon.ico` is the night tile, because a browser that ignores the SVG
  cannot swap colours for a dark tab strip either.
- **Auth mail.** The HTML part of every auth mail (`apps/api/src/modules/mail/branded-mail-layout.ts`)
  leads with `apps/web/public/email/chatofy-mark@2x.png`: the `full` mark on the same
  rounded night tile as the extension icon (128×128, radius 28), shown at 36 CSS px and
  loaded from `WEB_BASE_URL` because a mail cannot inline SVG. Not `dawn`: a raster cannot
  swap its ink, and Gmail's apps darken the card but leave images alone, so ink side
  petals would vanish there. The night tile reads on light and dark grounds in every client.
- **Toolbar and app icons.** The full-dawn mark on a rounded night tile at every size.
  MV3 has no per-theme toolbar icon, and a night tile reads on light and dark toolbars.
- **Overlay.** The idle pill leads with the full-dawn mark. **While capturing, the pill
  shows the pulsing dot and no mark** — the dot is the recording indicator, and a logo
  in its place would make a live capture look idle. `overlay-pill-mark.spec.ts` holds
  both states.
- **Clear space** is half a petal's width on every side — about 10 of the mark's 64 units. **Don't** rotate the
  mark, recolour single petals, put dawn behind text or on a button, or animate the mark
  beside a translation being read.

Every raster was exported from the geometry in `packages/ui/src/brand-mark.ts` with a
one-off script that is not in the tree, so the committed files are the only record.
Changing the mark means re-exporting each raster listed above by hand and committing the
new bytes.
