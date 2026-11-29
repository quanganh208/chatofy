import {
  color,
  elevation,
  fontSize,
  fontWeight,
  motion,
  overlay,
  radius,
  space,
} from '@chatofy/ui';

/**
 * The overlay's stylesheet.
 *
 * Colours come from the shared token module, interpolated as LITERAL VALUES.
 *
 * Not as custom properties, and that is the load-bearing part. `all: initial`
 * does not reset custom properties — they cross a shadow boundary on purpose, as
 * a public styling interface — so an overlay themed with `var(--chatofy-*)` is
 * repaintable by the meeting page, including the recording indicator the page is
 * not allowed to touch. Nothing in this sheet may ever be a `var()`.
 *
 * Two values stay hardcoded here rather than joining the token module. The
 * `z-index` is overlay-specific and must not move because a web design decision
 * moved it. The font stack is set explicitly rather than inherited, because
 * inheriting the meeting page's font is one more thing the page controls.
 *
 * And no `prefers-color-scheme`, ever: inside a content script it reports the
 * OPERATING SYSTEM, not the page, so a light-mode laptop in a dark meeting would
 * get a white slab over the video.
 *
 * The `:host` reset is `!important`, because styles cross into a shadow tree in
 * one direction: normal declarations from the outer tree beat `:host`, so a page
 * could hide the indicator with one rule. Measured, the important form also
 * defeats an inline `style="display:none!important"` the page sets on the host,
 * which is the part that is not obvious.
 *
 * It closes a second route as well, though not the one it is tempting to
 * describe. A bare `transform` on the host does nothing, because `all: initial`
 * leaves the host `display: inline` and transforms do not apply to a non-replaced
 * inline box. Paired with `display: block` it does: the host becomes a containing
 * block for the fixed panel inside it, and the page can then translate the
 * overlay off screen — `filter`, `perspective` and `will-change` do the same.
 * `all` covers that whole family; an enumerated list of `display` / `visibility`
 * / `opacity` would not.
 *
 * The cost of the blanket form: a later normal `:host` declaration in this sheet
 * would lose to it, silently. There is exactly one `:host` rule, and it should
 * stay that way.
 *
 * What none of it closes, because nothing inside a shadow tree can reach an
 * ancestor: `body { display: none }`, `body { content-visibility: hidden }`, or a
 * `filter` on `html`. The last is the worst of them — the overlay is invisible
 * while still passing a hit test.
 *
 * Elevation and motion arrive the same way colour does, and with one extra rule:
 * only the DARK half may be read. This surface is permanently dark, so a
 * `light-dark()` here would make it follow the operating system — the white slab
 * on a dark call that the note above exists to prevent. `elevation.md.dark`, never
 * `elevation.md`.
 *
 * Position and size are NOT in this sheet. The panel floats where the reader
 * left it, so `overlay-panel-frame.ts` writes them as inline styles on elements
 * inside the closed root — numbers it computed, never a value the page supplied.
 *
 * The reader's display settings (`src/overlay-display.ts`) reach this sheet the
 * same way, without a custom property: the text size is a class on `.root`
 * choosing one of four literal scales below, and the panel's opacity is an inline
 * background written by `overlay.ts` from {@link panelBackground} — a number the
 * store has already clamped, never a string the page supplied.
 *
 * No backticks anywhere below — this is a template literal, and one ends it.
 */

/**
 * The transcript's three sizes at each text size: the translation, the heard
 * source, the side label. `md` is the overlay as it always was. The label never
 * drops below the 11 px uppercase step, the smallest size the product sets; the
 * translation stays the largest thing on the line at every size.
 */
const TEXT_SCALES = {
  sm: { target: fontSize.base - 1, source: fontSize.xs, who: fontSize.xs },
  md: { target: fontSize.base + 1, source: fontSize.sm, who: fontSize.xs },
  lg: { target: fontSize.md + 1, source: fontSize.base, who: fontSize.sm },
  xl: { target: fontSize.lg, source: fontSize.md, who: fontSize.sm + 1 },
} as const;

/** The panel's night ground at the reader's opacity: `overlay.bg` with its alpha replaced. */
export function panelBackground(opacity: number): string {
  const rgb = /^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),/.exec(overlay.bg);
  // The token is an rgba literal; if that ever changes this falls back to the
  // token itself rather than painting a panel with no ground.
  if (!rgb) return overlay.bg;
  return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${opacity})`;
}

const textScaleRules = (Object.keys(TEXT_SCALES) as Array<keyof typeof TEXT_SCALES>)
  .map((size) => {
    const scale = TEXT_SCALES[size];
    return [
      `.root.text-${size} .target { font-size: ${scale.target}px; }`,
      `.root.text-${size} .source { font-size: ${scale.source}px; }`,
      `.root.text-${size} .who, .root.text-${size} .at { font-size: ${scale.who}px; }`,
    ].join('\n  ');
  })
  .join('\n  ');

export const OVERLAY_STYLE = `
  :host { all: initial !important; }
  /* Both the pill and the panel anchor here, at the corner the panel was left
     nearest to, so collapsing does not move the thing being collapsed to a
     different corner of the video. The offsets are inline, from the frame. */
  .root {
    position: fixed;
    z-index: 2147483647;
    font: ${fontSize.base}px/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif;
    color: ${color.text};
    display: flex;
    flex-direction: column;
    align-items: flex-end;
  }
  .root.anchor-left { align-items: flex-start; }

  /* The collapsed state, and the default one. */
  .pill {
    display: flex;
    align-items: center;
    gap: ${space.sm}px;
    padding: 0 12px;
    height: 32px;
    font: inherit;
    font-size: ${fontSize.sm}px;
    font-weight: ${fontWeight.semibold};
    color: ${color.text};
    background: ${overlay.bg};
    border: 1px solid ${overlay.border};
    border-radius: ${radius.full}px;
    box-shadow: ${elevation.md.dark};
    cursor: pointer;
    white-space: nowrap;
    transition:
      border-color ${motion.duration.fast}ms ${motion.easing.standard},
      box-shadow ${motion.duration.fast}ms ${motion.easing.standard};
  }
  .pill:hover {
    border-color: ${color.borderStrong};
    box-shadow: ${elevation.lg.dark};
  }
  /* Capturing and collapsed. Red, and carrying the same pulsing dot as the
     indicator chip inside the panel, because collapsing must not be a way to make
     a recording look like it is not happening. */
  .pill.live {
    background: ${color.liveFill};
    border-color: ${color.liveFill};
    color: ${color.onLiveFill};
  }
  /* Idle only: overlay-pill.ts hides it while capturing, and the pulsing dot
     below takes its place. */
  .pill-mark { display: flex; flex: none; }
  .pill-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: ${color.onLiveFill};
    flex: none;
  }
  .pill.live .pill-dot { animation: pulse 1.6s ease-in-out infinite; }
  .pill-time { font-variant-numeric: tabular-nums; }
  .pill-open {
    padding-left: ${space.sm}px;
    border-left: 1px solid rgba(255, 255, 255, 0.4);
    font-weight: ${fontWeight.medium};
  }
  .chevron { font-size: 9px; opacity: 0.7; flex: none; }

  .panel {
    position: relative;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    background: ${overlay.bg};
    border: 1px solid ${overlay.border};
    border-radius: ${radius.lg}px;
    box-shadow: ${elevation.lg.dark};
    overflow: hidden;
  }

  /* The title bar is the drag handle. touch-action: none, or a finger dragging it
     scrolls the meeting page instead of moving the panel. */
  .header {
    display: flex;
    align-items: center;
    gap: ${space.sm}px;
    padding: 6px 6px 6px 4px;
    border-bottom: 1px solid ${overlay.border};
    cursor: grab;
    touch-action: none;
    user-select: none;
    flex: none;
    /* A size container, so the wordmark's text can yield below (see .title). */
    container: header / inline-size;
  }
  /* While a gesture runs the pointer is captured, so the cursor it shows is
     whatever is under it; these hold the gesture's own cursor throughout. */
  .panel.moving, .panel.moving * { cursor: grabbing; }
  .grip {
    font: inherit;
    font-size: ${fontSize.sm}px;
    line-height: 1;
    letter-spacing: -2px;
    color: ${color.textMuted};
    background: transparent;
    border: 0;
    border-radius: ${radius.sm}px;
    padding: 5px 6px 5px 4px;
    cursor: grab;
    flex: none;
  }
  .grip:hover { color: ${color.text}; background: ${color.surfaceRaised}; }
  .brand { display: flex; align-items: center; gap: 6px; flex: none; }
  .brand-mark { display: flex; }
  .title {
    font-size: ${fontSize.sm + 1}px;
    font-weight: ${fontWeight.semibold};
    letter-spacing: 0.01em;
    color: ${color.text};
  }
  .spacer { flex: 1; min-width: 0; }
  /* The capture indicator. Solid red with a pulsing dot, in the title bar, which
     never scrolls and never yields height — and there is no control on it: an
     indicator that can be dismissed is not an indicator. */
  .indicator {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 9px;
    border-radius: ${radius.full}px;
    background: ${color.liveFill};
    color: ${color.onLiveFill};
    font-size: ${fontSize.sm}px;
    font-weight: ${fontWeight.semibold};
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex: none;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: ${color.onLiveFill};
    animation: pulse 1.6s ease-in-out infinite;
    flex: none;
  }
  @keyframes pulse { 0%, 100% { opacity: 1 } 50% { opacity: 0.35 } }
  /* Collapses to the pill. Never hides the overlay: while capture runs the pill
     it collapses to is the red one above. */
  .collapse {
    font: inherit;
    font-size: ${fontSize.base}px;
    line-height: 1;
    width: 28px;
    height: 28px;
    color: ${color.textMuted};
    background: transparent;
    border: 0;
    border-radius: ${radius.sm}px;
    cursor: pointer;
    flex: none;
  }
  .collapse:hover { color: ${color.text}; background: ${color.surfaceRaised}; }
  /* "Đang ghi âm · 12:06" is the widest title-bar readout, and on a panel near
     its 300 px minimum it pushed Collapse out past the panel's edge. The
     wordmark's text yields first (the lotus stays): the recording chip is the
     disclosure and Collapse is a control, so neither may be the one to go. */
  @container header (width < 340px) {
    .title { display: none; }
  }

  /* One strip under the title bar for everything the reader should know about:
     a failing leg, the outbound state, the sign-in offer. It yields height before
     the footer does (flex-shrink, min-height: 0), so a short window still shows
     the indicator above it and Stop below it. */
  .strip {
    display: flex;
    flex-direction: column;
    flex: 0 1 auto;
    min-height: 0;
    overflow-y: auto;
    border-bottom: 1px solid ${overlay.border};
    container: strip / inline-size;
  }
  .notice {
    display: flex;
    align-items: center;
    gap: ${space.sm}px;
    padding: 7px 12px 7px 10px;
    border-left: 3px solid ${color.borderStrong};
    font-size: ${fontSize.sm}px;
    line-height: 1.4;
    color: ${color.text};
    background: ${color.accentSubtle};
  }
  .notice + .notice { border-top: 1px solid ${overlay.border}; }
  .notice.error { background: ${color.liveSubtle}; border-left-color: ${color.live}; }
  .notice.warning { background: ${color.warningSubtle}; border-left-color: ${color.warning}; }
  .notice-text { flex: 1; min-width: 0; }
  .notice-action {
    font: inherit;
    font-weight: ${fontWeight.semibold};
    color: ${color.onAccent};
    background: ${color.accent};
    border: 0;
    border-radius: ${radius.sm}px;
    padding: 5px 10px;
    cursor: pointer;
    white-space: nowrap;
    flex: none;
  }
  .notice-action:hover { background: ${color.accentHover}; }
  .notice-actions { display: flex; gap: 6px; flex: none; }
  /* An action that must not be a second accent: an outline in the body ink. */
  .notice-action.quiet {
    color: ${color.text};
    background: transparent;
    box-shadow: inset 0 0 0 1px ${color.borderControl};
  }
  .notice-action.quiet:hover { background: ${color.surfaceRaised}; }
  /* A panel narrower than 340 px (the strip is 2 px inside it) leaves a notice's
     text and its button about 10 px apart on one row, reading as one run. The
     button drops under the text instead. */
  @container strip (width < 338px) {
    .notice:has(.notice-action) { flex-wrap: wrap; }
    .notice:has(.notice-action) .notice-text { flex-basis: 100%; }
  }

  .lines {
    margin: 0;
    padding: 10px 14px 12px;
    list-style: none;
    overflow-y: auto;
    overscroll-behavior: contain;
    /* The transcript takes the leftover height, so it is the part of the panel
       that grows — and, when the reader resizes the panel, the part that grows
       with it.

       min-height is not optional here. A flex item's automatic minimum size is its
       content, so without this the list refuses to shrink below the full
       transcript, the column overflows the panel's height, and overflow: hidden
       takes the bottom off the panel — which is the row carrying Stop, on an
       overlay sitting over someone else's meeting. A hit test does not see it.

       The cap on how tall the panel gets is the panel's own max-height, written
       inline from the frame: a content-sized panel stops growing there, a resized
       one is exactly as tall as the reader made it. */
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  /* A left rule per turn and room between them, the same rhythm the web
     transcript has. */
  .line {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-left: 10px;
    border-left: 2px solid ${color.borderStrong};
  }
  /* Provisional: still being heard, and will be replaced. */
  .line.live .target { color: ${color.textSecondary}; font-style: italic; }
  /* The user's own turns, marked by side as well as by label. With both legs
     running the transcript interleaves two conversations that are translations of
     each other, and without a side the reader cannot tell which is which. */
  .line.mine { border-left-color: ${color.accent}; }
  .who {
    color: ${color.textMuted};
    font-size: ${fontSize.xs}px;
    font-weight: ${fontWeight.semibold};
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .line.mine .who { color: ${color.accentText}; }
  /* The translation is larger than what was heard, because it is the thing being
     read. Equal sizes made the eye pick a line every single turn. */
  .target {
    color: ${color.text};
    font-size: ${fontSize.base + 1}px;
    font-weight: ${fontWeight.medium};
    line-height: 1.4;
  }
  .source { color: ${color.textMuted}; font-size: ${fontSize.sm}px; }
  /* The sizes above are md. The reader's text size picks one of these. */
  ${textScaleRules}
  /* With the time shown, it and the side label share the line's first row, and
     the translation and source span the full width under them. */
  .line.timed {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: 6px;
    row-gap: 2px;
    align-items: baseline;
  }
  .line.timed > .target, .line.timed > .source { grid-column: 1 / -1; }
  .at {
    color: ${color.textMuted};
    font-size: ${fontSize.xs}px;
    font-variant-numeric: tabular-nums;
  }
  .empty { padding: 6px 0; color: ${color.textMuted}; }

  /* Never gives up height to the transcript above it: the row carrying Stop is the
     one thing on this panel that must be reachable at any viewport. */
  .controls {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: ${space.sm}px;
    padding: 10px 12px;
    border-top: 1px solid ${overlay.border};
    flex: none;
  }
  .menu-button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font: inherit;
    font-size: ${fontSize.sm}px;
    font-weight: ${fontWeight.medium};
    color: ${color.text};
    background: transparent;
    border: 1px solid ${color.borderControl};
    border-radius: ${radius.sm}px;
    padding: 5px 8px 5px 9px;
    cursor: pointer;
    white-space: nowrap;
    flex: none;
  }
  .menu-button:hover,
  .menu-button[aria-expanded='true'] { background: ${color.surfaceRaised}; }
  .menu-caret { color: ${color.textMuted}; font-size: 10px; }
  /* The call's two directions, a full-width row under the title bar that opens
     the who-speaks-what menu. A readout first and a control second: no border
     box, the panel's own hairline under it, secondary ink until hovered. Wraps
     rather than truncating — "Them: VI or EN → VI · You: not translated" is
     the longest it gets, and every word of it is the point. */
  .menu-button.directions {
    display: flex;
    justify-content: space-between;
    gap: ${space.sm}px;
    width: 100%;
    padding: 7px 12px;
    color: ${color.textSecondary};
    border: 0;
    border-bottom: 1px solid ${overlay.border};
    border-radius: 0;
    white-space: normal;
    text-align: left;
    line-height: 1.4;
    flex: none;
  }
  .menu-button.directions:hover,
  .menu-button.directions[aria-expanded='true'] { color: ${color.text}; }
  .toggle {
    font: inherit;
    font-size: ${fontSize.sm + 1}px;
    font-weight: ${fontWeight.semibold};
    color: ${color.onAccent};
    background: ${color.accent};
    border: 1px solid transparent;
    border-radius: ${radius.sm}px;
    padding: 6px 16px;
    cursor: pointer;
    margin-left: auto;
    flex: none;
  }
  .toggle:hover { background: ${color.accentHover}; }
  /* Stopping is not the same act as starting and is not painted as one. It takes
     the live colours the indicator uses, so the control that ends a recording
     looks like the recording it ends. */
  .toggle.stop {
    color: ${color.onLiveFill};
    background: ${color.liveFill};
  }
  .toggle.stop:hover { background: ${color.live}; }
  /* Translating the user's own speech: a switch, because it is an on/off mode
     and not an action. The whole row is the hit target. */
  .switch {
    display: flex;
    align-items: center;
    gap: ${space.sm}px;
    font: inherit;
    font-size: ${fontSize.sm}px;
    color: ${color.textSecondary};
    background: transparent;
    border: 0;
    border-radius: ${radius.sm}px;
    padding: 2px 4px 2px 0;
    cursor: pointer;
    text-align: left;
    flex: 1 0 100%;
  }
  .switch-track {
    position: relative;
    width: 28px;
    height: 16px;
    border-radius: ${radius.full}px;
    background: ${color.surfaceRaised};
    box-shadow: inset 0 0 0 1px ${color.borderControl};
    flex: none;
    transition: background ${motion.duration.fast}ms ${motion.easing.standard};
  }
  .switch-knob {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: ${color.textMuted};
    transition: transform ${motion.duration.fast}ms ${motion.easing.standard};
  }
  .switch[aria-checked='true'] { color: ${color.text}; }
  .switch[aria-checked='true'] .switch-track { background: ${color.accent}; box-shadow: none; }
  .switch[aria-checked='true'] .switch-knob { background: ${color.onAccent}; transform: translateX(12px); }
  .hint { color: ${color.textMuted}; font-size: ${fontSize.sm}px; flex: 1 0 100%; }

  /* The corner that resizes the panel: the one diagonally opposite the corner
     the panel is anchored to, which is the one facing open space. A button, so
     it is reachable by keyboard and takes arrow keys; drawn as the two short
     strokes a resize corner is recognised by, turned to face its corner. On a
     top corner it sits in the title bar, whose control on that side (the grip
     or the collapse button) is moved in by the handle's width so the handle
     never covers it: a press on the covered part would resize instead of
     moving or collapsing. */
  .resize {
    position: absolute;
    z-index: 1;
    width: 16px;
    height: 16px;
    padding: 0;
    background: transparent;
    border: 0;
    border-radius: ${radius.sm}px;
    touch-action: none;
  }
  .resize::before,
  .resize::after {
    content: '';
    position: absolute;
    border: 0 solid ${color.textMuted};
    opacity: 0.7;
  }
  .resize:hover::before,
  .resize:hover::after,
  .resize:focus-visible::before,
  .resize:focus-visible::after { opacity: 1; border-color: ${color.text}; }
  .resize::before { width: 8px; height: 8px; }
  .resize::after { width: 3px; height: 3px; }
  .panel[data-resize-from='bottom-right'] .resize { right: 1px; bottom: 1px; cursor: nwse-resize; }
  .panel[data-resize-from='top-left'] .resize { left: 1px; top: 1px; cursor: nwse-resize; }
  .panel[data-resize-from='bottom-left'] .resize { left: 1px; bottom: 1px; cursor: nesw-resize; }
  .panel[data-resize-from='top-right'] .resize { right: 1px; top: 1px; cursor: nesw-resize; }
  .panel[data-resize-from='top-left'] .grip { margin-left: 16px; }
  .panel[data-resize-from='top-right'] .collapse { margin-right: 14px; }
  .panel[data-resize-from$='right'] .resize::before,
  .panel[data-resize-from$='right'] .resize::after { right: 4px; border-right-width: 1.5px; }
  .panel[data-resize-from$='left'] .resize::before,
  .panel[data-resize-from$='left'] .resize::after { left: 4px; border-left-width: 1.5px; }
  .panel[data-resize-from^='bottom'] .resize::before,
  .panel[data-resize-from^='bottom'] .resize::after { bottom: 4px; border-bottom-width: 1.5px; }
  .panel[data-resize-from^='top'] .resize::before,
  .panel[data-resize-from^='top'] .resize::after { top: 4px; border-top-width: 1.5px; }

  /* The menus, drawn inside the shadow root rather than as native selects, so
     they take the night ground and cannot be styled by the page. Fixed, and
     placed beside their button by overlay-menu.ts: inside the panel they would be
     clipped by its rounded overflow. */
  .menu {
    position: fixed;
    /* Above the panel: the list is built before the panel is appended, so in
       document order the panel would paint over it. And above the quick
       settings panel, whose voice and speed lists open over it. */
    z-index: 3;
    box-sizing: border-box;
    margin: 0;
    padding: 4px;
    list-style: none;
    min-width: 180px;
    max-height: 280px;
    overflow-y: auto;
    background: ${color.surface};
    border: 1px solid ${overlay.border};
    border-radius: ${radius.md}px;
    box-shadow: ${elevation.lg.dark};
    font-size: ${fontSize.sm + 1}px;
  }
  .menu-option {
    display: flex;
    align-items: center;
    gap: ${space.sm}px;
    padding: 7px 10px 7px 8px;
    border-radius: ${radius.sm}px;
    color: ${color.text};
    cursor: pointer;
    white-space: nowrap;
  }
  .menu-option:hover { background: ${color.surfaceRaised}; }
  .menu-check { width: 12px; color: ${color.text}; flex: none; }

  /* The quick settings: drawn in the layer like the menus, and opened over the
     footer it belongs to. 264 px leaves the panel's 300 px
     minimum room on either side, and every row is label then control, so the
     longest label (Vietnamese "Đọc bản dịch") and a voice name share one line.
     Nothing in it takes the accent: Start is the overlay's one filled control,
     so the read-aloud switch shows "on" in a neutral fill. */
  .quick {
    position: fixed;
    z-index: 2;
    box-sizing: border-box;
    width: 264px;
    max-width: calc(100vw - 8px);
    padding: 8px 10px 6px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    background: ${color.surface};
    border: 1px solid ${overlay.border};
    border-radius: ${radius.md}px;
    box-shadow: ${elevation.lg.dark};
    font-size: ${fontSize.sm}px;
    color: ${color.text};
  }
  .quick-title {
    padding: 0 0 4px;
    color: ${color.textMuted};
    font-size: ${fontSize.xs}px;
    font-weight: ${fontWeight.semibold};
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .quick-row {
    display: flex;
    align-items: center;
    gap: ${space.sm}px;
    min-height: 32px;
  }
  .quick-label { flex: 1; min-width: 0; color: ${color.textSecondary}; }
  /* The read-aloud row's text in the label grey every other row uses. */
  .quick .switch {
    color: ${color.textSecondary};
    flex: none;
    flex-direction: row-reverse;
    justify-content: space-between;
    min-height: 32px;
    padding: 0;
  }
  .quick .switch[aria-checked='true'] .switch-track { background: ${color.textSecondary}; }
  .quick .switch[aria-checked='true'] .switch-knob { background: ${color.bg}; }
  /* A voice name can be long; the face yields, the full name is the button's
     accessible name and the list's option. */
  .quick .menu-button { max-width: 150px; }
  .quick .menu-button > span:first-child {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .quick-range {
    -webkit-appearance: none;
    appearance: none;
    width: 104px;
    height: 20px;
    margin: 0;
    background: transparent;
    cursor: pointer;
    flex: none;
  }
  .quick-range::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: ${radius.full}px;
    background: ${color.surfaceRaised};
    box-shadow: inset 0 0 0 1px ${color.borderControl};
  }
  .quick-range::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 14px;
    height: 14px;
    margin-top: -5px;
    border-radius: 50%;
    background: ${color.text};
    border: 0;
  }
  .quick-readout {
    width: 36px;
    text-align: right;
    color: ${color.textMuted};
    font-variant-numeric: tabular-nums;
    flex: none;
  }
  .quick-steps { display: flex; gap: 4px; flex: none; }
  .quick-step,
  .quick-link {
    font: inherit;
    color: ${color.text};
    background: transparent;
    border: 1px solid ${color.borderControl};
    border-radius: ${radius.sm}px;
    cursor: pointer;
  }
  .quick-step {
    min-width: 34px;
    padding: 4px 6px;
    font-weight: ${fontWeight.semibold};
  }
  .quick-step:disabled { color: ${color.textMuted}; border-color: ${color.borderStrong}; cursor: default; }
  .quick-link {
    margin-top: 6px;
    padding: 7px 2px 3px;
    border: 0;
    border-top: 1px solid ${overlay.border};
    border-radius: 0;
    text-align: left;
    color: ${color.textSecondary};
  }
  .quick-step:not(:disabled):hover,
  .quick-link:hover { color: ${color.text}; background: ${color.surfaceRaised}; }
  /* An icon button, 28 px square: above the 24 px least target, and the same
     height as the pair picker beside it. */
  .quick-button {
    justify-content: center;
    width: 28px;
    height: 28px;
    padding: 0;
    color: ${color.textSecondary};
  }
  .quick-button:hover,
  .quick-button[aria-expanded='true'] { color: ${color.text}; }

  /* Visible focus matters more than usual: these controls sit on someone else's
     page, where no surrounding style system guarantees one. */
  .pill:focus-visible,
  .grip:focus-visible,
  .collapse:focus-visible,
  .menu-button:focus-visible,
  .toggle:focus-visible,
  .switch:focus-visible,
  .notice-action:focus-visible,
  .resize:focus-visible,
  .quick-step:focus-visible,
  .quick-link:focus-visible,
  .quick-range:focus-visible,
  .lines:focus-visible {
    outline: 2px solid ${color.accentText};
    outline-offset: 2px;
  }
  .menu-option:focus-visible {
    outline: 2px solid ${color.accentText};
    outline-offset: -2px;
    background: ${color.surfaceRaised};
  }

  @media (prefers-reduced-motion: reduce) {
    .dot, .pill.live .pill-dot { animation: none }
    /* Every transition added with the motion scale, not only the pulses that
       were here first. The pill still lifts on hover and the switch still flips —
       they just arrive rather than travel. */
    .pill, .switch-track, .switch-knob { transition: none }
  }
  /* The browser's own hidden-attribute rule is UA-origin, and every rule above is
     an author one, so the indicator and the strip outranked it and ignored the
     property entirely. Belt and braces: last position would win the tie on its own,
     and important would win from anywhere. Everything in this tree is hidden by
     property, never by class. */
  [hidden] { display: none !important; }
`;
