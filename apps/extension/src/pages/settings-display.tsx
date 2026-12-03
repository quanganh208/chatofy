import { useEffect, useState } from 'react';
import { SegmentedControl, Slider, Switch } from '@chatofy/ui/react';
import { intlLocale, t } from '../i18n';
import {
  BACKGROUND_OPACITY_MAX,
  BACKGROUND_OPACITY_MIN,
  BACKGROUND_OPACITY_STEP,
  DEFAULT_OVERLAY_DISPLAY,
  TEXT_SIZES,
  followOverlayDisplay,
  loadOverlayDisplay,
  saveOverlayDisplay,
  type OverlayDisplay,
  type OverlayOrder,
  type OverlayTextSize,
} from '../overlay-display';
import { SettingsGroup, SettingsRow } from './settings-group';

/**
 * The size letters, each announced by its full name. A screen reader reading
 * "S, M, L, XL" says letters, not sizes. Built on render, so the words follow the
 * current interface language.
 */
function textSizeOptions() {
  return TEXT_SIZES.map((size: OverlayTextSize) => ({
    value: size,
    label: (
      <>
        <span aria-hidden="true">{t(`extension.display.textSize.${size}`)}</span>
        <span className="sr-only">{t(`extension.display.textSize.${size}Name`)}</span>
      </>
    ),
  }));
}

function orderOptions(): Array<{ value: OverlayOrder; label: string }> {
  return [
    { value: 'newestBottom', label: t('extension.display.orderBottom') },
    { value: 'newestTop', label: t('extension.display.orderTop') },
  ];
}

const SWITCHES = [
  {
    key: 'translationOnly',
    id: 'display-translation-only',
    label: 'extension.display.translationOnly',
  },
  { key: 'speakerLabels', id: 'display-speaker-labels', label: 'extension.display.speakerLabels' },
  { key: 'timestamps', id: 'display-timestamps', label: 'extension.display.timestamps' },
] as const;

/**
 * How the overlay draws the transcript on this machine: text size, translation
 * only, speaker labels, timestamps, order, background. Stored in this browser
 * only (`overlay-display.ts`), never in the account, because the same person reads
 * a laptop and an external screen differently.
 *
 * Every change is written at once, and the overlay on any open meeting tab follows
 * the key, so the call in progress changes as the reader watches. This page
 * follows it too, so the overlay's own size buttons show up here.
 *
 * The opacity slider writes on release, not on every pointer move: a drag is
 * dozens of storage writes and as many restyles of every open meeting tab, for
 * one decision. The readout beside it moves with the thumb.
 *
 * No accent fill: a checked switch and the chosen segment are readouts of a
 * state, not the screen's action.
 */
export function DisplaySection() {
  const [display, setDisplay] = useState<OverlayDisplay | null>(null);
  // The thumb's position while dragging, before it is committed.
  const [dragOpacity, setDragOpacity] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    const stop = followOverlayDisplay((next) => {
      if (live) setDisplay(next);
    });
    loadOverlayDisplay().then(
      (stored) => {
        if (live) setDisplay((current) => current ?? stored);
      },
      // A refused read leaves the page on the defaults, enabled: the first change
      // writes a whole valid value either way.
      () => {
        if (live) setDisplay((current) => current ?? DEFAULT_OVERLAY_DISPLAY);
      },
    );
    return () => {
      live = false;
      stop();
    };
  }, []);

  const shown = display ?? DEFAULT_OVERLAY_DISPLAY;
  const loading = display === null;
  const change = (patch: Partial<OverlayDisplay>) => {
    // Shown before the write lands; the follow brings back what was stored.
    setDisplay({ ...shown, ...patch });
    void saveOverlayDisplay(patch).catch(() => undefined);
  };
  const opacity = dragOpacity ?? shown.backgroundOpacity;
  const percentFormat = new Intl.NumberFormat(intlLocale, { style: 'percent' });
  const percent = percentFormat.format(opacity);
  const floorPercent = percentFormat.format(BACKGROUND_OPACITY_MIN);

  return (
    <SettingsGroup note={t('extension.display.localNote')}>
      <SettingsRow label={t('extension.display.textSize')}>
        <SegmentedControl
          label={t('extension.display.textSize')}
          labelHidden
          equalWidth
          value={shown.textSize}
          disabled={loading}
          options={textSizeOptions()}
          onChange={(textSize) => change({ textSize })}
        />
      </SettingsRow>
      {SWITCHES.map(({ key, id, label }) => (
        <SettingsRow key={key} label={t(label)} htmlFor={id}>
          <Switch
            id={id}
            checked={shown[key]}
            disabled={loading}
            onCheckedChange={(on) => change({ [key]: on })}
          />
        </SettingsRow>
      ))}
      {/* Two worded segments do not fit beside the label on a phone. */}
      <SettingsRow label={t('extension.display.order')} wide>
        <SegmentedControl
          label={t('extension.display.order')}
          labelHidden
          value={shown.order}
          disabled={loading}
          options={orderOptions()}
          onChange={(order) => change({ order })}
        />
      </SettingsRow>
      {/* The floor is a contrast floor for text over video, so the range says
          where it stops and why rather than looking like a broken slider. */}
      <SettingsRow
        label={t('extension.display.backgroundOpacity')}
        note={t('extension.display.backgroundOpacityNote', { floor: floorPercent })}
      >
        <Slider
          id="display-background-opacity"
          aria-label={t('extension.display.backgroundOpacity')}
          className="w-24 sm:w-40"
          stepped
          value={[opacity]}
          min={BACKGROUND_OPACITY_MIN}
          max={BACKGROUND_OPACITY_MAX}
          step={BACKGROUND_OPACITY_STEP}
          disabled={loading}
          onValueChange={([next]) => {
            // Radix types the payload as a possibly-empty array; a single-thumb
            // slider always reports one value.
            if (next !== undefined) setDragOpacity(next);
          }}
          onValueCommit={([next]) => {
            setDragOpacity(null);
            if (next !== undefined) change({ backgroundOpacity: next });
          }}
        />
        <span className="text-muted-foreground text-hint w-10 text-right tabular-nums">
          {percent}
        </span>
      </SettingsRow>
    </SettingsGroup>
  );
}
