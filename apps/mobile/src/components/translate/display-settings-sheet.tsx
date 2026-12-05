/**
 * Web's display settings, in a sheet with its three tabs: the arrangement (order,
 * free scroll, speaker labels; translation only, split or list, row or column, text
 * size), the text and colour of the page, and the captions' own look — which may
 * simply follow the page's.
 *
 * A control that does not apply is absent, not disabled, as on web: no split choice
 * while only translations show, no layout without two panes. Nothing here locks while
 * a conversation runs: it changes how the transcript is drawn, never what is sent.
 */

import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { ColorScheme } from '@chatofy/ui';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { useT } from '@/i18n/locale-provider';
import {
  DEFAULT_READING_APPEARANCE,
  pickReadingAppearance,
  type ReadingAppearance,
} from '@/translate/reading-appearance';
import { DEFAULT_STAGE_APPEARANCE, type DisplaySettings } from '@/translate/display-settings';
import { BottomSheet } from '@/ui/components/bottom-sheet';
import { AppearanceSettingsPanel } from './appearance-settings-panel';
import { SettingsSegment } from './settings-segment';
import { TextSizeField } from './text-size-field';

export type DisplayTab = 'layout' | 'appearance' | 'stage';

interface DisplaySettingsSheetProps {
  /** The tab open, or null when the sheet is closed. */
  tab: DisplayTab | null;
  onTab: (tab: DisplayTab) => void;
  onClose: () => void;
  display: DisplaySettings;
  scheme: ColorScheme;
  onChange: (patch: Partial<DisplaySettings>) => void;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-4">
      <Text className="text-sm font-medium text-muted-foreground" accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

function LayoutTab({
  display,
  onChange,
}: {
  display: DisplaySettings;
  onChange: (patch: Partial<DisplaySettings>) => void;
}) {
  const t = useT();
  return (
    <View className="gap-8">
      <Group title={t('web.translate.displayGroupTranscript')}>
        <SettingsSegment
          label={t('web.translate.transcriptOrder')}
          value={display.transcriptOrder}
          options={[
            { value: 'oldest-first', label: t('web.translate.transcriptOrderOldest') },
            { value: 'newest-first', label: t('web.translate.transcriptOrderNewest') },
          ]}
          onChange={(transcriptOrder) => onChange({ transcriptOrder })}
        />
        <Switch
          value={display.freeScroll}
          onValueChange={(freeScroll) => onChange({ freeScroll })}
          label={t('web.translate.freeScroll')}
        />
        <Switch
          value={display.speakerLabels}
          onValueChange={(speakerLabels) => onChange({ speakerLabels })}
          label={t('web.translate.speakerLabels')}
        />
      </Group>
      <Group title={t('web.translate.displayGroupPresentation')}>
        <Switch
          value={display.translationOnly}
          onValueChange={(translationOnly) => onChange({ translationOnly })}
          label={t('web.translate.translationOnly')}
        />
        {display.translationOnly ? null : (
          <SettingsSegment
            label={t('web.translate.displayMode')}
            value={display.displayMode}
            options={[
              { value: 'split', label: t('web.translate.displayModeSplit') },
              { value: 'list', label: t('web.translate.displayModeList') },
            ]}
            onChange={(displayMode) => onChange({ displayMode })}
          />
        )}
        {display.translationOnly || display.displayMode === 'list' ? null : (
          <SettingsSegment
            label={t('web.translate.paneLayout')}
            value={display.paneLayout}
            options={[
              { value: 'row', label: t('web.translate.paneLayoutRow') },
              { value: 'column', label: t('web.translate.paneLayoutColumn') },
            ]}
            onChange={(paneLayout) => onChange({ paneLayout })}
          />
        )}
        <TextSizeField
          label={t('web.translate.textSize')}
          value={display.textSize}
          onChange={(textSize) => onChange({ textSize })}
        />
      </Group>
    </View>
  );
}

function StageTab({
  display,
  scheme,
  onChange,
}: {
  display: DisplaySettings;
  scheme: ColorScheme;
  onChange: (patch: Partial<DisplaySettings>) => void;
}) {
  const t = useT();
  const { stage } = display;
  return (
    <View className="gap-6">
      <Switch
        value={stage.followPage}
        onValueChange={(followPage) => onChange({ stage: { ...stage, followPage } })}
        label={t('web.translate.stageFollowPage')}
      />
      {stage.followPage ? null : (
        <>
          <TextSizeField
            label={t('web.translate.textSize')}
            value={stage.textSize}
            onChange={(textSize) => onChange({ stage: { ...stage, textSize } })}
          />
          <AppearanceSettingsPanel
            appearance={pickReadingAppearance(stage)}
            scheme={scheme}
            onChange={(patch: Partial<ReadingAppearance>) =>
              onChange({ stage: { ...stage, ...patch } })
            }
            onReset={() =>
              onChange({ stage: { ...DEFAULT_STAGE_APPEARANCE, followPage: stage.followPage } })
            }
          />
        </>
      )}
    </View>
  );
}

const TABS: DisplayTab[] = ['layout', 'appearance', 'stage'];
const TAB_LABEL = {
  layout: 'web.translate.displayTabLayout',
  appearance: 'web.translate.displayTabAppearance',
  stage: 'web.translate.displayTabStage',
} as const;

export function DisplaySettingsSheet({
  tab,
  onTab,
  onClose,
  display,
  scheme,
  onChange,
}: DisplaySettingsSheetProps) {
  const t = useT();
  const open = tab ?? 'layout';
  return (
    <BottomSheet
      visible={tab !== null}
      title={t('web.translate.displaySettings')}
      closeLabel={t('web.chrome.close')}
      onClose={onClose}
    >
      <View className="gap-6 pt-2">
        <SettingsSegment
          label={t('web.translate.displaySettings')}
          hideLabel
          value={open}
          options={TABS.map((value) => ({ value, label: t(TAB_LABEL[value]) }))}
          onChange={onTab}
        />
        {open === 'layout' ? <LayoutTab display={display} onChange={onChange} /> : null}
        {open === 'appearance' ? (
          <AppearanceSettingsPanel
            appearance={display.appearance}
            scheme={scheme}
            onChange={(patch) => onChange({ appearance: { ...display.appearance, ...patch } })}
            onReset={() => onChange({ appearance: DEFAULT_READING_APPEARANCE })}
          />
        ) : null}
        {open === 'stage' ? (
          <StageTab display={display} scheme={scheme} onChange={onChange} />
        ) : null}
      </View>
    </BottomSheet>
  );
}
