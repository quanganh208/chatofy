import type { Locale, Translate } from '@chatofy/i18n';
import {
  EXTENSION_INSTALL_STEPS,
  EXTENSION_MANUAL_UPDATE_STEPS,
  EXTENSION_PERMISSIONS,
  EXTENSION_TROUBLE,
  EXTENSION_USE_STEPS,
  popupLabels,
  releaseMetaLine,
} from './extension-page-content';
import { EXTENSION_RELEASES_PAGE, type ExtensionReleaseLookup } from './extension-release';

/**
 * `/extension` as markdown, for agents that read `/extension.md`.
 *
 * Built from the same dictionary keys and the same release lookup the page renders, in
 * the same order, so the twin cannot offer a version or a step the page does not.
 * The popup labels the page quotes are passed in the same way the page passes them.
 * Absolute URLs throughout, as in `landing-markdown.ts`.
 */
export function extensionMarkdown(
  t: Translate,
  origin: string,
  locale: Locale,
  lookup: ExtensionReleaseLookup,
): string {
  const url = (path: string) => new URL(path, origin).toString();
  const labels = popupLabels(t);
  const numbered = (lines: string[]) => lines.map((line, i) => `${i + 1}. ${line}`);

  let release: string[];
  if (lookup.status === 'found') {
    release = [
      releaseMetaLine(t, locale, lookup.release),
      '',
      `[${t('web.extensionPage.download')}](${url('/extension/download')})`,
      `[${t('web.extensionPage.releaseNotes')}](${lookup.release.releaseUrl})`,
    ];
  } else if (lookup.status === 'none') {
    release = [t('web.extensionPage.noRelease')];
  } else {
    release = [
      t('web.extensionPage.unavailable'),
      '',
      `[${t('web.extensionPage.onGithub')}](${EXTENSION_RELEASES_PAGE})`,
    ];
  }

  const permissions = EXTENSION_PERMISSIONS.map(
    ({ topic }) =>
      `- **${t(`web.extensionPage.perm${topic}Label`)}** — ${t(`web.extensionPage.perm${topic}`, labels)}`,
  );

  const trouble = EXTENSION_TROUBLE.flatMap((topic) => [
    `### ${t(`web.extensionPage.trouble${topic}Question`)}`,
    '',
    t(`web.extensionPage.trouble${topic}Answer`, labels),
    '',
  ]);

  return [
    `# ${t('web.meta.extension')}`,
    '',
    `> ${t('web.meta.extensionDescription')}`,
    '',
    `Canonical: ${url('/extension')}`,
    '',
    `## ${t('web.extensionPage.title')}`,
    '',
    t('web.extensionPage.intro'),
    '',
    t('web.extensionPage.notInStore'),
    '',
    ...release,
    '',
    t('web.extensionPage.browsers'),
    '',
    `## ${t('web.extensionPage.installTitle')}`,
    '',
    t('web.extensionPage.installBody'),
    '',
    ...numbered(EXTENSION_INSTALL_STEPS.map((key) => t(key))),
    '',
    `## ${t('web.extensionPage.useTitle')}`,
    '',
    ...numbered(
      EXTENSION_USE_STEPS.map((key, i) =>
        i === 0
          ? `${t(key)} [${t('web.extensionPage.useNoAccount')}](${url('/register')})`
          : t(key, labels),
      ),
    ),
    '',
    t('web.extensionPage.useFacebook'),
    '',
    `### ${t('web.extensionPage.useVoiceTitle')}`,
    '',
    t('web.extensionPage.useVoiceBody', labels),
    '',
    `${t('web.extensionPage.useCredits')} [${t('web.extensionPage.usePricing')}](${url('/pricing.md')})`,
    '',
    `## ${t('web.extensionPage.updateTitle')}`,
    '',
    t('web.extensionPage.updateLead'),
    '',
    t('web.extensionPage.updateFirstVersion'),
    '',
    `### ${t('web.extensionPage.updateManualTitle')}`,
    '',
    ...numbered(EXTENSION_MANUAL_UPDATE_STEPS.map((key) => t(key))),
    '',
    t('web.extensionPage.updateSameFolder', labels),
    '',
    `## ${t('web.extensionPage.permissionsTitle')}`,
    '',
    t('web.extensionPage.permissionsBody'),
    '',
    ...permissions,
    '',
    t('web.extensionPage.permissionsOff', labels),
    '',
    `## ${t('web.extensionPage.troubleTitle')}`,
    '',
    ...trouble,
    `## ${t('web.extensionPage.privacyTitle')}`,
    '',
    t('web.extensionPage.privacyRecording'),
    '',
    t('web.extensionPage.privacySignIn'),
    '',
    `[${t('web.landing.localTitle')}](${url('/index.md')})`,
    '',
  ].join('\n');
}
